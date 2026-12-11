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
 * Pack（複数の Extension をまとめて入れる入れ物）も同じ手順で載る。manifest の `type` が "meta-pack"（`dependsOn` に並べた Extension を
 * 一覧から入れる。.wce の中身は manifest だけでよい）か "bundle"（`bundles` に書いた .wce を中に持つ）のもの。
 * 一覧には種類をそのまま載せ、バンドル Pack は中身の id と版を `contains` に載せる（アプリが、入れる前に何が入るかを出す）。
 *
 * 作者が読むメッセージ（例外の文言）は英語にしている（PR のチェックや Issue のコメントで外部の作者に見えるため）。
 *
 * 前に取り込んだものと同じファイル（GitHub が Release のファイルに付ける sha256 が同じ）は落とし直さない。最新の版も、
 * 名前・アイコンなど .wce から読んだ値は前の結果（resolved/<id>.json）に入っているので、それを使う。
 * 落とすと Release のダウンロード数に数えられ、利用者がどれだけ入れたかが分からなくなるため（6 時間ごとに最新の版を全部落としていた）。
 * このスクリプトの中身が変わったら（.wce から作る値の作り方が変わったかもしれない）、1 回だけ全部を読み直す
 * （resolved/_resolver.txt に、最後に全部を読み直せたときのスクリプトの sha256）。
 * 一覧に載せない古い版（KEEP_VERSIONS より前）も、読んだ結果を resolved/_all/<id>.json に覚えておく
 * （覚えていないと、一覧から外した古い版を毎回落としていた）。
 *
 * 環境変数 GH_TOKEN（か GITHUB_TOKEN）があれば GitHub API に付ける（公開リポジトリだけなら無くても動くが、回数の上限が低い）。
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import semver from 'semver'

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
// このスクリプトの指紋。改行は LF にそろえる（Windows の手元で CRLF に変わっても同じ値に）
const SCRIPT_SHA = sha256(readFileSync(fileURLToPath(import.meta.url), 'utf8').replaceAll('\r\n', '\n'))
const RESOLVER_MARK = '_resolver.txt'
const ALL_VERSIONS_DIR = '_all'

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
 * Whether a string is a semver version (`1.2.0`, `1.2.0-beta.1`, `1.2.0+build`). WhiteCanvas (the Rust `semver` crate) installs nothing else.
 * npm's `semver` accepts a leading `v` or surrounding spaces and drops build metadata, so a version only counts when
 * rebuilding it from the parsed result gives back exactly the same string (the same decision as WhiteCanvas).
 */
function isSemver(v) {
  if (typeof v !== 'string') return false
  const p = semver.parse(v)
  return p !== null && v === p.version + (p.build.length > 0 ? `+${p.build.join('.')}` : '')
}

/**
 * Version order: semver 2.0 precedence (npm's `semver`; WhiteCanvas uses the Rust `semver` crate and the same npm package).
 * `1.1.0-beta.1` < `1.1.0` < `1.1.1`, and build metadata after `+` is ignored. Unreadable versions sort before readable ones.
 */
function compareVersion(a, b) {
  const [va, vb] = [isSemver(String(a)), isSemver(String(b))]
  if (va && vb) return semver.compare(String(a), String(b))
  if (va !== vb) return va ? 1 : -1
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
}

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

const PACK_TYPES = ['bundle', 'meta-pack']

/** 一覧に載せる種類。Pack は種類をそのまま載せる */
/**
 * manifest の nameKey / descriptionKey の訳を言語ごとに集める（T339）。一覧の `i18n` に載せ、アプリが表示言語のものを出す。
 * read は locales に書いたパス → ファイルの中身（無ければ null）。訳が 1 つも無ければ空のオブジェクト。
 * 同じ決まりが本体（WhiteCanvas）の scripts/publish-extensions.mjs と回帰の registry-mock.mjs にある（直すときは 3 つとも）
 */
function entryI18n(m, read) {
  const out = {}
  if (!m.locales || typeof m.locales !== 'object') return out
  for (const [lang, file] of Object.entries(m.locales).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!/^[A-Za-z]{2,3}(-[A-Za-z]{2,8})?$/.test(lang) || typeof file !== 'string') continue
    let dict = null
    try { dict = JSON.parse(read(file) ?? 'null') } catch { continue }
    if (!dict || typeof dict !== 'object') continue
    const text = {}
    const name = typeof m.nameKey === 'string' ? dict[m.nameKey] : undefined
    const description = typeof m.descriptionKey === 'string' ? dict[m.descriptionKey] : undefined
    if (typeof name === 'string' && name.trim() !== '') text.name = name
    if (typeof description === 'string' && description.trim() !== '') text.description = description
    if (Object.keys(text).length > 0) out[lang] = text
  }
  return out
}

function entryType(manifest) {
  if (manifest.type === 'skin') return 'skin'
  return PACK_TYPES.includes(manifest.type) ? manifest.type : 'extension'
}

/**
 * Pack の中身を確かめる。バンドル Pack は中身の id と版（一覧の `contains`）を返す。問題があれば例外。
 * WhiteCanvas は、`bundles` に書いた .wce が無い Pack・バンドル Pack の中のバンドル Pack を入れない
 */
export function packContents(tag, manifest, files) {
  if (manifest.type === 'meta-pack') {
    const deps = Array.isArray(manifest.dependsOn) ? manifest.dependsOn.filter((d) => typeof d === 'string' && d !== '') : []
    if (deps.length === 0) throw new Error(`${tag}: a meta pack needs at least one extension id in "dependsOn"`)
    if (deps.includes(manifest.id)) throw new Error(`${tag}: "dependsOn" must not contain the pack's own id`)
    return null
  }
  const bundles = Array.isArray(manifest.bundles) ? manifest.bundles : []
  if (bundles.length === 0) throw new Error(`${tag}: a bundle pack needs at least one entry in "bundles"`)
  const contains = []
  for (const b of bundles) {
    const rel = typeof b?.file === 'string' ? b.file.replaceAll('\\', '/').replace(/^\.\//, '') : ''
    if (!/\.wce$/i.test(rel) || rel.startsWith('/') || rel.includes(':') || rel.split('/').some((p) => p === '' || p === '.' || p === '..')) {
      throw new Error(`${tag}: "bundles" has a path that is not allowed (${b?.file}). Use a relative path to a .wce inside the pack`)
    }
    if (!files[rel]) throw new Error(`${tag}: the pack does not contain ${rel} (listed in "bundles")`)
    const inner = readZip(files[rel])
    if (!inner['manifest.json']) throw new Error(`${tag}: ${rel} has no manifest.json`)
    const m = JSON.parse(inner['manifest.json'].toString('utf8'))
    if (m.type === 'bundle') throw new Error(`${tag}: ${rel} is a bundle pack. A bundle pack cannot contain another bundle pack`)
    // 中のメタ Pack は、アプリが中身を一覧から取る。一覧の contains には、そのまま入る Extension だけを載せる
    if (m.type === 'meta-pack') continue
    if (typeof m.id !== 'string' || !isSemver(m.version)) throw new Error(`${tag}: ${rel} has no valid id / version in manifest.json`)
    contains.push({ id: m.id, version: m.version })
  }
  return contains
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
export async function resolveSource(src, previous, def = readJson(src.path), { reuse = true, known = [], onVersions = null } = {}) {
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
  // 前に読んだ版（一覧に載せた版と、載せなかった古い版）
  const prevByVersion = new Map([...known, ...(previous?.versions ?? [])].map((v) => [v.version, v]))

  const versions = []
  let latest = null
  for (const rel of releases) {
    const asset = rel.assets.find((a) => a.name.toLowerCase().endsWith('.wce'))
    if (!asset) continue
    const tagVersion = String(rel.tag_name).replace(/^v/, '')
    const digest = typeof asset.digest === 'string' && asset.digest.startsWith('sha256:') ? asset.digest.slice(7) : null
    const cached = prevByVersion.get(tagVersion)
    // 前に取り込んだものと同じファイルなら、落とし直さない。最新の版は、前の結果の最新の版と同じファイルのときだけ
    // （名前・アイコンなど .wce から読んだ値を前の結果から使う）
    const isNewest = versions.length === 0
    if (cached && digest && cached.sha256 === digest && (!isNewest || (reuse && previous.version === tagVersion && previous.sha256 === digest))) {
      versions.push(cached)
      if (isNewest) latest = { version: tagVersion, info: cached, reused: true }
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
      if (manifest[key] !== undefined && !isSemver(manifest[key])) {
        throw new Error(`${rel.tag_name}: ${key} in manifest.json (${manifest[key]}) is not a semver version (for example 1.2.0, or 1.2.0-beta.1 for a pre-release)`)
      }
    }
    const info = { version: manifest.version, url: asset.browser_download_url, sha256: sha256(wce), size: wce.length }
    if (manifest.minAppVersion) info.minAppVersion = manifest.minAppVersion
    if (manifest.maxAppVersion) info.maxAppVersion = manifest.maxAppVersion
    versions.push(info)
    if (!latest || compareVersion(manifest.version, latest.version) > 0) latest = { version: manifest.version, manifest, files, info }
  }
  if (versions.length === 0 || !latest) throw new Error('no Release with a .wce attached (drafts and pre-releases are not counted)')

  // README はリポジトリの直下（既定のブランチ）。README.md が標準、README.<言語>.md が追加の言語
  const rootFiles = (await api(`/repos/${def.repo}/contents?ref=${encodeURIComponent(repo.default_branch)}`)).filter((f) => f.type === 'file').map((f) => f.name)
  const rawBase = `https://raw.githubusercontent.com/${def.repo}/${repo.default_branch}`
  const locales = rootFiles.map((n) => README_LOCALE_RE.exec(n)?.[1]).filter(Boolean).sort()

  const mf = latest.reused ? fromPrevious(previous) : fromManifest(latest.manifest, latest.files)
  const entry = {
    id: src.id,
    name: mf.name ?? src.id,
    author: mf.author,
    description: mf.description,
    ...latest.info,
    homepage: repo.html_url,
    repo: def.repo,
    type: mf.type,
    category: src.kind === 'official' && typeof def.category === 'string' ? def.category : '',
    source: src.kind,
    contentSha256: mf.contentSha256,
  }
  for (const key of MANIFEST_OPTIONAL) if (mf[key] !== undefined) entry[key] = mf[key]
  if (rootFiles.includes('README.md')) {
    entry.readme = `${rawBase}/README.md`
    if (locales.length > 0) entry.readmeLocales = locales
  }
  entry.versions = keptVersions(versions)
  if (onVersions) onVersions(versions)
  return entry
}

// 一覧の 1 件のうち、最新の版の .wce から読む値で、無いこともあるもの（この順で一覧に書く）
const MANIFEST_OPTIONAL = ['runtime', 'platforms', 'dependsOn', 'contains', 'permissions', 'icon', 'i18n']

/** 最新の版の .wce から、一覧の 1 件に載せる値を読む */
function fromManifest(m, files) {
  const type = entryType(m)
  const mf = { name: m.name, author: m.author ?? '', description: m.description ?? '', type, contentSha256: contentDigest(files) }
  if (m.runtime) mf.runtime = m.runtime
  if (m.nativeEntry && typeof m.nativeEntry === 'object') mf.platforms = Object.keys(m.nativeEntry).sort()
  if (Array.isArray(m.dependsOn) && m.dependsOn.length > 0) mf.dependsOn = m.dependsOn
  // バンドル Pack の中身の id と版（最新の版のもの）。メタ Pack の中身は dependsOn
  if (PACK_TYPES.includes(type)) {
    const contains = packContents(`v${m.version}`, m, files)
    if (contains) mf.contains = contains
  }
  // 最新の版の権限。アプリが入れる前の確認と詳細画面に出す（T46）。Skin には無い
  if (type === 'extension') mf.permissions = Array.isArray(m.permissions) ? m.permissions.filter((p) => typeof p === 'string') : []
  const icon = resolveIcon(files, m.icon)
  if (icon) mf.icon = icon
  const i18n = entryI18n(m, (file) => files[file.replaceAll('\\', '/')]?.toString('utf8') ?? null)
  if (Object.keys(i18n).length > 0) mf.i18n = i18n
  return mf
}

/** 最新の版が前と同じファイルのとき、.wce から読んだ値を前の結果から取る（.wce を落とさない） */
function fromPrevious(p) {
  const mf = { name: p.name, author: p.author, description: p.description, type: p.type, contentSha256: p.contentSha256 }
  for (const key of MANIFEST_OPTIONAL) if (p[key] !== undefined) mf[key] = p[key]
  return mf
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

  // スクリプトが、前に全部を読み直せたときと違えば、今回は前の結果を使わずに全部を読み直す
  const markPath = join(resolvedDir, RESOLVER_MARK)
  const reuse = existsSync(markPath) && readFileSync(markPath, 'utf8').trim() === SCRIPT_SHA
  if (!reuse) console.log('the script changed (or first run): reading the newest .wce of every source again')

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
      const allPath = join(resolvedDir, ALL_VERSIONS_DIR, `${src.id}.json`)
      const known = existsSync(allPath) ? readJson(allPath) : []
      let all = null
      const entry = await resolveSource(src, previous, undefined, { reuse, known, onVersions: (v) => { all = v } })
      if (!check && all && JSON.stringify(all) !== JSON.stringify(known)) {
        mkdirSync(dirname(allPath), { recursive: true })
        writeFileSync(allPath, JSON.stringify(all, null, 2) + '\n')
      }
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
        rmSync(join(resolvedDir, ALL_VERSIONS_DIR, file), { force: true })
        changed++
        console.log(`remove: ${file}`)
      }
    }
  }
  // 全部を読み直せたときだけ印を書く（失敗したものは前の結果のままなので、次の回にもう一度読み直す）
  if (!check && !reuse && failed === 0) writeFileSync(markPath, SCRIPT_SHA + '\n')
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
