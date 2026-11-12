/**
 * 登録の Issue（.github/ISSUE_TEMPLATE/register.yml）の中身を確かめ、通れば sources/community/<id>.json を書く。
 * PR を作る・Issue にコメントするのはワークフロー（.github/workflows/register.yml）で、このスクリプトはその材料を作る。
 *
 *   ISSUE_BODY=... ISSUE_AUTHOR=... ISSUE_NUMBER=... node scripts/register-from-issue.mjs --out <フォルダ>
 *
 * <フォルダ> に書くもの:
 *   result.json  { ok, id, repo, verifiedOwner }（ワークフローが分岐に使う）
 *   comment.md   Issue に付けるコメント（通ったとき・失敗したときの両方）
 *   pr.md        PR の本文（通ったときだけ）
 *
 * 確かめるのは PR のチェック（resolve-sources.mjs --check）と同じ内容（Release・id・版・持ち主の名前の頭・重なり）。
 * id は作者に書かせず、最新の Release の .wce の manifest.json から読む（書き間違いが起きないように）。
 * Issue を出した人がリポジトリの持ち主（か、持ち主の組織の公開メンバー）かも確かめるが、確かめられなくても
 * 失敗にはせず、PR に「要確認」と書く（組織のメンバーを非公開にしている人がいるため。マージするのは管理者）。
 *
 * Issue の本文は外部の人が書くものなので、シェルには渡さず、環境変数からこのスクリプトだけが読む。
 * 作者に見えるメッセージは英語と日本語で書く。
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { api, listSources, officialIds, readZip, resolveSource } from './resolve-sources.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/
const SITE_GUIDE = 'https://whitecanvas-dev.github.io/WhiteCanvas-site/en/develop/build-and-distribute.html#publish'

/** 作者のミス（直せば通るもの）。メッセージをそのまま Issue に出す */
class RegistrationError extends Error {}

/** Issue の本文から owner/name を取り出す。フォームの「Repository」欄か、本文の最初の GitHub の URL */
export function parseRepository(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n')
  const section = /^###\s*Repository[^\n]*\n+([^\n]+)/im.exec(text)?.[1]?.trim()
  const candidates = [section, /https?:\/\/github\.com\/[^\s)>\]]+/i.exec(text)?.[0]].filter(Boolean)
  for (const raw of candidates) {
    const value = raw
      .replace(/^`|`$/g, '')
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/[?#].*$/, '')
      .split('/')
      .slice(0, 2)
      .join('/')
    if (REPO_RE.test(value)) return value
  }
  return null
}

/** Issue を出した人が、リポジトリの持ち主か、持ち主の組織の公開メンバーか */
async function isOwner(repoInfo, author) {
  const owner = repoInfo.owner?.login ?? ''
  if (owner.toLowerCase() === String(author).toLowerCase()) return true
  if (repoInfo.owner?.type !== 'Organization') return false
  // 公開メンバーなら 204、そうでなければ 404（非公開のメンバーは見えない）
  const res = await fetch(`https://api.github.com/orgs/${owner}/public_members/${encodeURIComponent(author)}`, {
    headers: { 'User-Agent': 'WhiteCanvas-registry', 'X-GitHub-Api-Version': '2022-11-28' },
  })
  return res.status === 204
}

async function check({ body, author }) {
  const repoArg = parseRepository(body)
  if (!repoArg) throw new RegistrationError('Could not find a repository. Write it as `owner/name` or as the GitHub URL. / リポジトリが見つかりません。`owner/name` か GitHub の URL で書いてください。')

  let repoInfo
  try {
    repoInfo = await api(`/repos/${repoArg}`)
  } catch {
    throw new RegistrationError(`Repository \`${repoArg}\` was not found. It must be public. / リポジトリ \`${repoArg}\` が見つかりません。公開リポジトリにしてください。`)
  }
  if (repoInfo.private) throw new RegistrationError(`\`${repoArg}\` is private. The index can only read public repositories. / \`${repoArg}\` は非公開です。一覧が読めるのは公開リポジトリだけです。`)
  const repo = repoInfo.full_name

  // id は最新の .wce の manifest.json から読む（作者に書かせない）
  const releases = (await api(`/repos/${repo}/releases?per_page=30`)).filter((r) => !r.draft && !r.prerelease)
  const rel = releases.find((r) => r.assets.some((a) => a.name.toLowerCase().endsWith('.wce')))
  if (!rel) throw new RegistrationError('There is no Release with a `.wce` attached (drafts and pre-releases are not counted). Push a `v<version>` tag to create one. / `.wce` を添付した Release がありません（下書き・プレリリースは数えません）。タグ `v<version>` を push して作ってください。')
  const asset = rel.assets.find((a) => a.name.toLowerCase().endsWith('.wce'))
  const files = readZip(await api(asset.url, { raw: true }))
  if (!files['manifest.json']) throw new RegistrationError(`\`${asset.name}\` in ${rel.tag_name} has no manifest.json at the top level. / ${rel.tag_name} の \`${asset.name}\` の直下に manifest.json がありません。`)
  const id = JSON.parse(files['manifest.json'].toString('utf8')).id
  if (typeof id !== 'string' || id === '') throw new RegistrationError('manifest.json has no `id`. / manifest.json に `id` がありません。')

  // すでに登録されていないか（同じリポジトリの登録し直しも、ここで止める）
  const existing = listSources().find((s) => s.id.toLowerCase() === id.toLowerCase())
  if (existing || officialIds().has(id)) {
    throw new RegistrationError(`The id \`${id}\` is already registered${existing ? ` (\`${existing.rel}\`)` : ''}. If it is yours, there is nothing more to do: new Releases are picked up automatically. / id \`${id}\` はすでに登録されています。あなたのものなら、これ以上の手続きは要りません（新しい Release は自動で取り込まれます）。`)
  }

  // 残りは PR のチェックと同じ（持ち主の名前の頭・Release ごとの id と版）
  const src = { kind: 'community', id, path: null, rel: `sources/community/${id}.json` }
  try {
    await resolveSource(src, null, { repo })
  } catch (e) {
    throw new RegistrationError(`${e.message}\n\nFix it in your repository (create a new Release if needed), then edit this issue to run the check again. / リポジトリを直して（必要なら Release を作り直して）から、この Issue を編集すると、もう一度確かめます。`)
  }

  return { id, repo, verifiedOwner: await isOwner(repoInfo, author), version: rel.tag_name }
}

async function main() {
  const outIdx = process.argv.indexOf('--out')
  const out = resolve(outIdx >= 0 ? process.argv[outIdx + 1] : '.')
  mkdirSync(out, { recursive: true })
  const body = process.env.ISSUE_BODY ?? ''
  const author = process.env.ISSUE_AUTHOR ?? ''
  const issue = process.env.ISSUE_NUMBER ?? ''

  try {
    const r = await check({ body, author })
    const path = join(root, 'sources', 'community', `${r.id}.json`)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify({ repo: r.repo }, null, 2) + '\n')
    writeFileSync(join(out, 'result.json'), JSON.stringify({ ok: true, ...r }) + '\n')
    writeFileSync(
      join(out, 'pr.md'),
      [
        // 出した人は @ を付けずに書く（メンションすると、Issue へのコメントと合わせて 2 通のメールが届くため）
        `Registers \`${r.id}\` from [${r.repo}](https://github.com/${r.repo}) (requested in #${issue} by \`${author}\`).`,
        '',
        `- Latest release: ${r.version}`,
        `- Owner check: ${r.verifiedOwner ? 'the requester owns the repository' : '**needs a look** — the requester is not the owner or a public member of the owning organization'}`,
        '- The same checks as the registration PR check passed (Release, id, version, owner prefix, no duplicates).',
        '',
        `Closes #${issue}`,
      ].join('\n') + '\n',
    )
    writeFileSync(
      join(out, 'comment.md'),
      [
        `✅ The check passed for \`${r.id}\` (${r.repo}). A pull request to register it has been opened; it will be listed once a maintainer merges it. You don't need to do anything else.`,
        '',
        `✅ \`${r.id}\`（${r.repo}）のチェックが通りました。登録の PR を作ったので、管理者がマージすると一覧に載ります。ほかに必要な作業はありません。`,
      ].join('\n') + '\n',
    )
    console.log(`ok: ${r.id} (${r.repo}) verifiedOwner=${r.verifiedOwner}`)
  } catch (e) {
    if (!(e instanceof RegistrationError)) {
      // こちら側の失敗（GitHub API の一時的なエラーなど）。作者のせいにしない
      console.error(e)
      e = new RegistrationError(`The check could not finish because of an error on our side (${e.message}). A maintainer will look into it; you can also edit this issue to try again. / こちら側のエラーでチェックが終わりませんでした（${e.message}）。管理者が確認します。この Issue を編集すると、もう一度試せます。`)
    }
    writeFileSync(join(out, 'result.json'), JSON.stringify({ ok: false }) + '\n')
    writeFileSync(
      join(out, 'comment.md'),
      ['❌ The registration check found a problem. / 登録のチェックで問題が見つかりました。', '', e.message, '', `Guide / 手順: ${SITE_GUIDE}`].join('\n') + '\n',
    )
    console.log(`error: ${e.message}`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
