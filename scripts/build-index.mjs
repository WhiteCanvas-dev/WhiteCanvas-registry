/**
 * official.json（公式の分）と community/*.json（外部の作者の分）を合わせて index.json を作る。
 *
 *   node scripts/build-index.mjs            # index.json を書き換える（変わらなければ触らない）
 *   node scripts/build-index.mjs --check    # 書き換えずに、合成できるか・index.json が最新かだけ確かめる
 *
 * 呼ぶのは 2 か所:
 *   - WhiteCanvas 本体の反映スクリプト（official.json を書いたのと同じコミットで index.json もそろえる）
 *   - このリポジトリの Actions（community/ が変わったとき。official.json だけが変わったときは差分なしで終わる）
 *
 * アプリが読むのは index.json だけ。official.json と community/ は置き場所で、形式は同じ。
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const INDEX_FORMAT_VERSION = 1
// 一覧に載せるのに最低限必要なもの（これが無いとアプリは入れられない）
const REQUIRED = ['id', 'name', 'author', 'description', 'version', 'url', 'sha256']

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

function build() {
  const errors = []
  const officialPath = join(root, 'official.json')
  const official = existsSync(officialPath) ? readJson(officialPath).extensions : []
  const entries = official.map((e) => ({ ...e, source: 'official' }))
  const ids = new Set(official.map((e) => e.id))

  const communityDir = join(root, 'community')
  const files = existsSync(communityDir) ? readdirSync(communityDir).filter((f) => f.endsWith('.json')).sort() : []
  for (const file of files) {
    let entry
    try {
      entry = readJson(join(communityDir, file))
    } catch (e) {
      errors.push(`community/${file}: JSON として読めません（${e.message}）`)
      continue
    }
    const missing = REQUIRED.filter((k) => typeof entry[k] !== 'string' || entry[k] === '')
    if (missing.length > 0) {
      errors.push(`community/${file}: 必須のフィールドがありません: ${missing.join(', ')}`)
      continue
    }
    // ファイル名と id をそろえる（1 つの Extension が 2 つのファイルに分かれないように）
    if (file !== `${entry.id}.json`) {
      errors.push(`community/${file}: ファイル名は ${entry.id}.json にしてください`)
      continue
    }
    // 公式と同じ id は載せない（公式の Extension を別のファイルで置き換えられないように）
    if (ids.has(entry.id)) {
      errors.push(`community/${file}: id "${entry.id}" はすでに使われています`)
      continue
    }
    ids.add(entry.id)
    entries.push({ ...entry, source: 'community' })
  }
  return { entries, errors }
}

function main() {
  const check = process.argv.includes('--check')
  const { entries, errors } = build()
  if (errors.length > 0) {
    for (const e of errors) console.error(`error: ${e}`)
    process.exit(1)
  }

  const indexPath = join(root, 'index.json')
  const old = existsSync(indexPath) ? readJson(indexPath) : null
  const unchanged = old && old.version === INDEX_FORMAT_VERSION && JSON.stringify(old.extensions) === JSON.stringify(entries)
  const count = `公式 ${entries.filter((e) => e.source === 'official').length} 件 / 外部 ${entries.filter((e) => e.source === 'community').length} 件`
  if (unchanged) {
    console.log(`index.json は最新です（${count}）`)
    return
  }
  if (check) {
    console.error(`error: index.json が official.json・community/ と合っていません（${count}）`)
    process.exit(1)
  }
  // 中身が変わったときだけ日時を進める（何度流しても同じ結果になるように）
  const index = { version: INDEX_FORMAT_VERSION, updated_at: new Date().toISOString(), extensions: entries }
  writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n')
  console.log(`index.json を書き換えました（${count}）`)
}

main()
