/**
 * official.json（本体が直接載せる分。コア Extension）と resolved/*.json（登録されたリポジトリから取り込んだ分）を
 * 合わせて index.json を作る。
 *
 *   node scripts/build-index.mjs            # index.json を書き換える（変わらなければ触らない）
 *   node scripts/build-index.mjs --check    # 書き換えずに、合成できるか・index.json が最新かだけ確かめる
 *
 * 呼ぶのは 2 か所:
 *   - WhiteCanvas 本体の反映スクリプト（official.json を書いたのと同じコミットで index.json もそろえる）
 *   - このリポジトリの Actions（resolve-sources.mjs が resolved/ を書き換えたあと。official.json だけが変わったときは差分なしで終わる）
 *
 * アプリが読むのは index.json だけ。official.json と resolved/ は置き場所で、形式は同じ。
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

  // 登録されたリポジトリから取り込んだもの（resolve-sources.mjs が作る。1 つにつき 1 ファイル）。
  // source（official / community）は取り込みのときに、sources/ のどちらに置かれていたかで決まっている
  const resolvedDir = join(root, 'resolved')
  const files = existsSync(resolvedDir) ? readdirSync(resolvedDir).filter((f) => f.endsWith('.json')).sort() : []
  for (const file of files) {
    let entry
    try {
      entry = readJson(join(resolvedDir, file))
    } catch (e) {
      errors.push(`resolved/${file}: JSON として読めません（${e.message}）`)
      continue
    }
    const missing = REQUIRED.filter((k) => typeof entry[k] !== 'string' || entry[k] === '')
    if (missing.length > 0) {
      errors.push(`resolved/${file}: 必須のフィールドがありません: ${missing.join(', ')}`)
      continue
    }
    if (file !== `${entry.id}.json`) {
      errors.push(`resolved/${file}: ファイル名は ${entry.id}.json にしてください`)
      continue
    }
    // 本体が直接載せているもの（official.json）と同じ id は載せない
    if (ids.has(entry.id)) {
      errors.push(`resolved/${file}: id "${entry.id}" はすでに使われています`)
      continue
    }
    if (entry.source !== 'official' && entry.source !== 'community') {
      errors.push(`resolved/${file}: source が official / community のどちらでもありません`)
      continue
    }
    ids.add(entry.id)
    entries.push(entry)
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
  const count = `公式 ${entries.filter((e) => e.source === 'official').length} 件 / 公式以外 ${entries.filter((e) => e.source === 'community').length} 件`
  if (unchanged) {
    console.log(`index.json は最新です（${count}）`)
    return
  }
  if (check) {
    console.error(`error: index.json が official.json・resolved/ と合っていません（${count}）`)
    process.exit(1)
  }
  // 中身が変わったときだけ日時を進める（何度流しても同じ結果になるように）
  const index = { version: INDEX_FORMAT_VERSION, updated_at: new Date().toISOString(), extensions: entries }
  writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n')
  console.log(`index.json を書き換えました（${count}）`)
}

main()
