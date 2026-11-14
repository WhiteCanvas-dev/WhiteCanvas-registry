/**
 * 登録されたリポジトリ（sources/）を見に行き、Release の .wce から一覧の 1 件（resolved/<id>.json）を作る。
 *
 *   node scripts/resolve-sources.mjs           # resolved/ を書き換える（変わらなければ触らない）
 *   node scripts/resolve-sources.mjs --check   # 書き換えずに、登録の内容が正しいかだけ確かめる（PR 用。問題があれば失敗）
 *
 * 登録は 1 回だけ:  sources/official/<id>.json か sources/community/<id>.json に { "repo": "owner/name" } を置く。
 * 以後は、そのリポジトリで Release（.wce を 1 つ添付）を作るたびに、ここが取り込む。
 * 版・対応する WhiteCanvas・ハッシュ・アイコン・README の場所は、.wce とリポジトリから読み取る
 * （作者が一覧に手で書くものは、リポジトリの場所だけ）。
 *
 * official / community のどちらに置いたかで、一覧の `source` が決まる（作者は自分で「公式」を名乗れない）。
 *
 * community の id は「repo の持ち主 + .」で始める（例: repo が alice/photo-tagger なら alice.photo-tagger）。
 * GitHub の名前は 1 つしか無いので、作者は一覧の中を探さなくても、ほかの作者と重ならない id を付けられる。
 * 比べるのは登録に書いた repo の文字列（GitHub の今の持ち主ではない）なので、あとでリポジトリを移しても、
 * 登録を書き換えない限り結果は変わらない。official（公式）は対象外。
 *
 * 作者が読むメッセージ（例外の文言）は英語にしている（PR のチェックや Issue のコメントで外部の作者に見えるため）。
 *
 * 環境変数 GH_TOKEN（か GITHUB_TOKEN）があれば GitHub API に付ける（公開リポジトリだけなら無くても動くが、回数の上限が低い）。
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || ''
const KINDS = ['official', 'community']
// 一覧に残す版の数。これに加えて、対応する WhiteCanvas（minAppVersion）ごとに最後の版は残す
const KEEP_VERSIONS = 3
const MAX_WCE_BYTES = 512 * 1024 * 1024
const MAX_ICON_BYTES = 96 * 1024
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/
const README_LOCALE_RE = /^README\.([A-Za-z]{2,3}(?:-[A-Za-z]{2,8})?)\.md$/

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

export async function api(path, { raw = false } = {}) {
  const headers = { 'User-Agent': 'WhiteCanvas-registry', 'X-GitHub-Api-Version': '2022-11-28', Accept: raw ? 'application/octet-stream' : 'application/vnd.github+json' }
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`
  const res = await fetch(path.startsWith('http') ? path : `https://api.github.com${path}`, { headers, redirect: 'follow' })
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${path}`)
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json()
}

/** .wce（ZIP）の中身を { パス: Buffer } で読む */
export function readZip(buf) {
  let eocd = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a valid ZIP file')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = {}
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('the ZIP directory is broken')
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8').replaceAll('\\', '/')
    p += 46 + nameLen + extraLen + commentLen
    if (name.endsWith('/')) continue
    const dataStart = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28)
    const raw = buf.subarray(dataStart, dataStart + compSize)
    if (method === 0) files[name] = raw
    else if (method === 8) files[name] = inflateRawSync(raw)
    else throw new Error(`unsupported compression method ${method}: ${name}`)
  }
  return files
}

/** ZIP の詰め直しでは変わらない、中身だけの指紋（official.json と同じ決まり） */
function contentDigest(files) {
  const h = createHash('sha256')
  for (const name of Object.keys(files).sort()) h.update(`${name}\0${sha256(files[name])}\n`)
  return h.digest('hex')
}

/**
 * Version order (the same rule as WhiteCanvas: src-tauri/src/version.rs and scripts/publish-extensions.mjs; change all three together).
 * Build metadata after `+` is ignored. Everything after the first `-` marks a pre-release. The release part is compared
 * number by number (missing parts are 0). With the same release part, a pre-release comes first (`1.1.0-beta.1` < `1.1.0`),
 * and pre-releases follow semver 2.0 (`alpha` < `alpha.1` < `alpha.beta` < `beta` < `beta.2` < `beta.11` < `rc.1`).
 */
function compareVersion(a, b) {
  const split = (v) => {
    const s = String(v).trim().split('+')[0]
    const i = s.indexOf('-')
    return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1)]
  }
  const [ca, pa] = split(a)
  const [cb, pb] = split(b)
  const na = ca.split('.').map((x) => parseInt(x, 10) || 0)
  const nb = cb.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? 0) - (nb[i] ?? 0)
    if (d !== 0) return Math.sign(d)
  }
  if (pa === null || pb === null) return pa === pb ? 0 : pa === null ? 1 : -1
  const ia = pa.split('.')
  const ib = pb.split('.')
  for (let i = 0; i < Math.min(ia.length, ib.length); i++) {
    const [x, y] = [ia[i], ib[i]]
    const [nx, ny] = [/^\d+$/.test(x), /^\d+$/.test(y)]
    let d
    if (nx && ny) d = Math.sign(Number(x) - Number(y))
    else if (nx !== ny) d = nx ? -1 : 1 // numeric identifiers come before alphanumeric ones
    else d = x < y ? -1 : x > y ? 1 : 0
    if (d !== 0) return d
  }
  return Math.sign(ia.length - ib.length)
}

/** A semver version (`1.2.0`, `1.2.0-beta.1`, `1.2.0+build`). WhiteCanvas does not install a version in any other form */
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/

function keptVersions(versions) {
  const sorted = [...versions].sort((a, b) => compareVersion(b.version, a.version))
  const seenMin = new Set()
  return sorted.filter((v, i) => {
    const firstOfMin = !seenMin.has(v.minAppVersion ?? '')
    seenMin.add(v.minAppVersion ?? '')
    return i < KEEP_VERSIONS || firstOfMin
  })
}

/** manifest の icon（SVG の文字列か、.wce の中の .svg / .png のパス）を、一覧に載せる SVG の文字列にする */
function resolveIcon(files, icon) {
  if (typeof icon !== 'string' || icon === '') return null
  let svg = null
  if (icon.trimStart().startsWith('<')) svg = icon
  else {
    const data = files[icon.replaceAll('\\', '/')]
    if (data && /\.svg$/i.test(icon)) svg = data.toString('utf8')
    else if (data && /\.png$/i.test(icon)) {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><image href="data:image/png;base64,${data.toString('base64')}" width="128" height="128" preserveAspectRatio="xMidYMid meet"/></svg>`
    }
  }
  return svg && svg.length <= MAX_ICON_BYTES ? svg : null
}

export function listSources() {
  const out = []
  for (const kind of KINDS) {
    const dir = join(root, 'sources', kind)
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      out.push({ kind, id: file.slice(0, -'.json'.length), path: join(dir, file), rel: `sources/${kind}/${file}` })
    }
  }
  return out
}

/**
 * 登録 1 件を取り込む。戻り値: 一覧の 1 件。問題があれば例外（メッセージに理由）。
 * def は登録の中身（{ repo }）。省略時は src.path から読む（Issue からの登録は、ファイルを書く前に確かめるため渡す）
 */
export async function resolveSource(src, previous, def = readJson(src.path)) {
  if (!ID_RE.test(src.id)) throw new Error('the id in the file name (<id>.json) has characters that are not allowed (use letters, digits, ".", "_" and "-", up to 64)')
  if (typeof def.repo !== 'string' || !REPO_RE.test(def.repo)) throw new Error('"repo" must be in the form "owner/name"')
  if (src.kind === 'community') {
    // GitHub の名前は大文字と小文字を区別しないので、小文字にそろえて比べる
    const prefix = `${def.repo.split('/')[0].toLowerCase()}.`
    if (!src.id.toLowerCase().startsWith(prefix) || src.id.length === prefix.length) {
      throw new Error(`the id must start with the repository owner's name and a dot (for example ${prefix}my-extension)`)
    }
  }

  const repo = await api(`/repos/${def.repo}`)
  const releases = (await api(`/repos/${def.repo}/releases?per_page=30`)).filter((r) => !r.draft && !r.prerelease)
  const prevByVersion = new Map((previous?.versions ?? []).map((v) => [v.version, v]))

  const versions = []
  let latest = null
  for (const rel of releases) {
    const asset = rel.assets.find((a) => a.name.toLowerCase().endsWith('.wce'))
    if (!asset) continue
    const tagVersion = String(rel.tag_name).replace(/^v/, '')
    const digest = typeof asset.digest === 'string' && asset.digest.startsWith('sha256:') ? asset.digest.slice(7) : null
    const cached = prevByVersion.get(tagVersion)
    // 前に取り込んだものと同じファイルなら、落とし直さない（最新版は名前やアイコンを読むので毎回見る）
    const isNewest = versions.length === 0
    if (cached && digest && cached.sha256 === digest && !isNewest) {
      versions.push(cached)
      continue
    }
    if (asset.size > MAX_WCE_BYTES) throw new Error(`${rel.tag_name}: the .wce is too large`)
    const wce = await api(asset.url, { raw: true })
    const files = readZip(wce)
    if (!files['manifest.json']) throw new Error(`${rel.tag_name}: there is no manifest.json in the .wce`)
    const manifest = JSON.parse(files['manifest.json'].toString('utf8'))
    if (manifest.id !== src.id) throw new Error(`${rel.tag_name}: the id in manifest.json (${manifest.id}) is not the registered id (${src.id})`)
    if (manifest.version !== tagVersion) throw new Error(`${rel.tag_name}: the version in manifest.json (${manifest.version}) does not match the tag`)
    for (const key of ['version', 'minAppVersion', 'maxAppVersion']) {
      if (manifest[key] !== undefined && !SEMVER_RE.test(String(manifest[key]))) {
        throw new Error(`${rel.tag_name}: ${key} in manifest.json (${manifest[key]}) is not a semver version (for example 1.2.0, or 1.2.0-beta.1 for a pre-release)`)
      }
    }
    const info = { version: manifest.version, url: asset.browser_download_url, sha256: sha256(wce), size: wce.length }
    if (manifest.minAppVersion) info.minAppVersion = manifest.minAppVersion
    if (manifest.maxAppVersion) info.maxAppVersion = manifest.maxAppVersion
    versions.push(info)
    if (!latest || compareVersion(manifest.version, latest.manifest.version) > 0) latest = { manifest, files, info }
  }
  if (versions.length === 0 || !latest) throw new Error('no Release with a .wce attached (drafts and pre-releases are not counted)')

  // README はリポジトリの直下（既定のブランチ）。README.md が標準、README.<言語>.md が追加の言語
  const rootFiles = (await api(`/repos/${def.repo}/contents?ref=${encodeURIComponent(repo.default_branch)}`)).filter((f) => f.type === 'file').map((f) => f.name)
  const rawBase = `https://raw.githubusercontent.com/${def.repo}/${repo.default_branch}`
  const locales = rootFiles.map((n) => README_LOCALE_RE.exec(n)?.[1]).filter(Boolean).sort()

  const m = latest.manifest
  const entry = {
    id: src.id,
    name: m.name ?? src.id,
    author: m.author ?? '',
    description: m.description ?? '',
    ...latest.info,
    homepage: repo.html_url,
    repo: def.repo,
    type: m.type === 'skin' ? 'skin' : 'extension',
    category: src.kind === 'official' && typeof def.category === 'string' ? def.category : '',
    source: src.kind,
    contentSha256: contentDigest(latest.files),
  }
  if (m.runtime) entry.runtime = m.runtime
  if (m.nativeEntry && typeof m.nativeEntry === 'object') entry.platforms = Object.keys(m.nativeEntry).sort()
  if (Array.isArray(m.dependsOn) && m.dependsOn.length > 0) entry.dependsOn = m.dependsOn
  const icon = resolveIcon(latest.files, m.icon)
  if (icon) entry.icon = icon
  if (rootFiles.includes('README.md')) {
    entry.readme = `${rawBase}/README.md`
    if (locales.length > 0) entry.readmeLocales = locales
  }
  entry.versions = keptVersions(versions)
  return entry
}

/** 本体が直接載せている（official.json の）id */
export function officialIds() {
  const path = join(root, 'official.json')
  return existsSync(path) ? new Set(readJson(path).extensions.map((e) => e.id)) : new Set()
}

async function main() {
  const check = process.argv.includes('--check')
  const sources = listSources()
  const official = officialIds()
  const resolvedDir = join(root, 'resolved')
  if (!check) mkdirSync(resolvedDir, { recursive: true })

  const seen = new Set()
  let failed = 0
  let changed = 0
  for (const src of sources) {
    const outPath = join(resolvedDir, `${src.id}.json`)
    const previous = existsSync(outPath) ? readJson(outPath) : null
    try {
      // 同じ id を 2 か所に登録できない。本体が直接載せているもの（official.json）とも重ねられない
      if (seen.has(src.id) || official.has(src.id)) throw new Error(`the id "${src.id}" is already taken`)
      seen.add(src.id)
      const entry = await resolveSource(src, previous)
      if (JSON.stringify(entry) !== JSON.stringify(previous)) {
        changed++
        if (!check) writeFileSync(outPath, JSON.stringify(entry, null, 2) + '\n')
        console.log(`${check ? 'ok' : 'update'}: ${src.id} ${previous ? previous.version + ' → ' : ''}${entry.version}（${src.kind}）`)
      } else {
        console.log(`same: ${src.id} ${entry.version}`)
      }
    } catch (e) {
      // 取り込めなかったときは、前に取り込んだ内容を残す（一時的な失敗で一覧から消さない）
      failed++
      console.error(`error: ${src.rel}: ${e.message}`)
    }
  }

  // 登録が外されたものは、取り込んだ内容も消す
  if (!check && existsSync(resolvedDir)) {
    const ids = new Set(sources.map((s) => s.id))
    for (const file of readdirSync(resolvedDir).filter((f) => f.endsWith('.json'))) {
      if (!ids.has(file.slice(0, -'.json'.length))) {
        rmSync(join(resolvedDir, file))
        changed++
        console.log(`remove: ${file}`)
      }
    }
  }
  console.log(`登録 ${sources.length} 件 / 変更 ${changed} 件 / 失敗 ${failed} 件`)
  if (check && failed > 0) process.exit(1)
}

// import されたとき（Issue からの登録の register-from-issue.mjs）は実行しない
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`error: ${e.message}`)
    process.exit(1)
  })
}
