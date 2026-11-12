# WhiteCanvas-registry

WhiteCanvas の Extension と Skin の一覧です。アプリが読むのは [`index.json`](index.json) の 1 ファイルだけです。

WhiteCanvas はこのファイルを読んで、入れられる Extension と、更新の有無を調べます。人が読むための一覧は [WhiteCanvas-extensions](https://github.com/dolphinNa-lab/WhiteCanvas-extensions) の README にあります。

| 知りたいこと | 見る場所 |
|---|---|
| どんな Extension・Skin があるか | [WhiteCanvas-extensions の README](https://github.com/dolphinNa-lab/WhiteCanvas-extensions#readme) |
| `.wce` をダウンロードしたい | [WhiteCanvas-extensions の Releases](https://github.com/dolphinNa-lab/WhiteCanvas-extensions/releases) |
| ソースを読みたい | [WhiteCanvas-extensions](https://github.com/dolphinNa-lab/WhiteCanvas-extensions) の各フォルダ |
| 一覧の形式を知りたい | このページ |

## ファイル

| ファイル | 中身 | 書く人 |
|---|---|---|
| [`index.json`](index.json) | アプリが読む一覧。下の 2 つを合わせたもの | このリポジトリの Actions（[`scripts/build-index.mjs`](scripts/build-index.mjs)） |
| [`official.json`](official.json) | 公式の Extension と Skin | WhiteCanvas 本体のリポジトリからの自動反映 |
| `community/<id>.json` | 公式以外の Extension。1 つにつき 1 ファイル | （受付はまだ始めていません） |

`official.json` と `community/` の 1 件の形は、`index.json` の 1 件と同じです（`source` だけは合成のときに付きます）。

## 取得する URL

```text
https://raw.githubusercontent.com/dolphinNa-lab/WhiteCanvas-registry/main/index.json
```

## 全体の形

```json
{
  "version": 1,
  "updated_at": "2026-11-11T09:39:52.439Z",
  "extensions": [
    { "id": "folder-tree", "…": "…" },
    { "id": "wd.tagger", "…": "…" }
  ]
}
```

| フィールド | 型 | 説明 |
|---|---|---|
| `version` | 数値 | この形式の版。今は `1`。互換性のない変更をしたときに上げます |
| `updated_at` | 文字列 | 最後に中身が変わった日時（UTC、ISO 8601） |
| `extensions` | 配列 | Extension と Skin。1 つにつき 1 件 |

## Extension 1 件の形

```json
{
  "id": "wd.tagger",
  "name": "WD Tagger v3",
  "author": "WhiteCanvas Dev",
  "description": "…",
  "version": "0.1.1",
  "url": "https://github.com/dolphinNa-lab/WhiteCanvas-extensions/releases/download/wd.tagger/wd.tagger-0.1.1.wce",
  "homepage": "https://github.com/dolphinNa-lab/WhiteCanvas-extensions/tree/main/bundled/wd.tagger",
  "type": "extension",
  "category": "bundled",
  "source": "official",
  "sha256": "30723a82f7ad66c620338a7cc986f894d968a7783cf54cdbd229dbe7d04688df",
  "size": 1790588,
  "contentSha256": "0575e5ce73246f23367c034e6cdb5dde4fbee284c4c99c7f1dd3c2cf843f6f70",
  "minAppVersion": "0.1.0",
  "runtime": "hybrid",
  "platforms": ["windows"],
  "dependsOn": ["ai-tagger"],
  "versions": [
    {
      "version": "0.1.1",
      "url": "https://github.com/dolphinNa-lab/WhiteCanvas-extensions/releases/download/wd.tagger/wd.tagger-0.1.1.wce",
      "sha256": "30723a82f7ad66c620338a7cc986f894d968a7783cf54cdbd229dbe7d04688df",
      "size": 1790588,
      "minAppVersion": "0.1.0"
    }
  ]
}
```

`version`・`url`・`sha256`・`size`・`minAppVersion`・`maxAppVersion` は、最新版の値です。`versions` の先頭と同じ内容になります。

### いつもあるフィールド

| フィールド | 型 | 説明 |
|---|---|---|
| `id` | 文字列 | Extension の ID。`manifest.json` の `id` と同じ |
| `name` | 文字列 | 表示名 |
| `author` | 文字列 | 作者 |
| `description` | 文字列 | 説明文 |
| `version` | 文字列 | 最新版のバージョン |
| `url` | 文字列 | 最新版の `.wce` を直接ダウンロードできる URL |
| `homepage` | 文字列 | ソースのある場所 |
| `type` | 文字列 | `extension` か `skin` |
| `category` | 文字列 | `core`（コア）・`bundled`（同梱）・`extras`（追加）・`skins` のどれか |
| `sha256` | 文字列 | 最新版の `.wce` の SHA-256（16 進の小文字） |
| `size` | 数値 | 最新版の `.wce` のバイト数 |
| `contentSha256` | 文字列 | 中身だけから計算した指紋。同じ中身を ZIP に詰め直しても変わりません。この一覧を作るスクリプトが、中身が変わったかどうかの判定に使います |
| `versions` | 配列 | 入手できる版。新しい順 |
| `source` | 文字列 | `official`（公式）か `community`（公式以外）。どのファイルから来たかで決まり、書き換えられません |

### あるときだけ入るフィールド

| フィールド | 型 | 説明 |
|---|---|---|
| `minAppVersion` | 文字列 | 最新版が動く、最も古い WhiteCanvas のバージョン |
| `maxAppVersion` | 文字列 | 最新版が動く、最も新しい WhiteCanvas のバージョン。上限を決めている Extension だけ |
| `runtime` | 文字列 | `quickjs`（JS だけ）・`native`（実行ファイルだけ）・`hybrid`（両方）。Skin には入りません |
| `platforms` | 配列 | 実行ファイルを含む Extension だけ。対応する OS。今は `["windows"]` |
| `dependsOn` | 配列 | 先に入っている必要がある Extension の ID |
| `icon` | 文字列 | アイコン。SVG の文字列（96 KB まで）。画面に出す前に無害化してください |
| `readmeLocales` | 配列 | `README.<言語>.md` がある言語（例: `["ja"]`）。`readme` と同じフォルダにあります。表示言語に合うものがあればそれを、無ければ `readme` を出します |
| `readme` | 文字列 | 標準の README（`README.md`。何語で書くかは作者が決めます）の URL。中の画像は、この URL と同じフォルダからの相対パスで読みます。画面に出す前に無害化してください |

### `versions` の 1 件

| フィールド | 型 | 説明 |
|---|---|---|
| `version` | 文字列 | バージョン |
| `url` | 文字列 | その版の `.wce` の URL。版ごとに別の URL で、中身が入れ替わることはありません |
| `sha256` | 文字列 | その版の `.wce` の SHA-256 |
| `size` | 数値 | その版の `.wce` のバイト数 |
| `minAppVersion` | 文字列 | その版が動く、最も古い WhiteCanvas のバージョン（あるときだけ） |
| `maxAppVersion` | 文字列 | その版が動く、最も新しい WhiteCanvas のバージョン（あるときだけ） |

## 読む側の決まり

1. **入れる版の選び方**: `versions` を先頭から順に見て、自分の WhiteCanvas のバージョンが `minAppVersion` 以上、`maxAppVersion` 以下（あるときだけ）に入る最初の版を選びます。1 つも合わなければ、その Extension は「入れられる版なし」として扱います。
2. **ダウンロード後の照合**: 落とした `.wce` の SHA-256 が `sha256` と一致することを確かめます。一致しなければインストールしません。
3. **実行ファイルを含むものの見分け方**: `platforms` があれば、実行ファイルを含みます。自分の OS が入っていなければ入れられません。
4. **知らないフィールド**: 無視します。フィールドは今後も増えることがあります。
5. **`versions` が無い場合**: 外側の `version`・`url`・`sha256` の 1 版だけがあるものとして扱います。
6. **形式の版**: 先頭の `version` が知らない値のときは、警告を出したうえで、分かる範囲で読みます。

## 残している版

Extension ごとに、次の版を `versions` と Releases に残しています。それより古い版は消えます。

- 新しい順に 3 版
- 対応する WhiteCanvas のバージョン（`minAppVersion`）ごとに、最後の版

2 つ目の決まりがあるので、最新版が新しい WhiteCanvas を要求するようになっても、古い WhiteCanvas で入れられる版が 1 つは残ります。

## 更新のしくみ

公式の分は WhiteCanvas 本体のリポジトリから自動で書き換えています。Extension のバージョンが上がると、次の順で反映されます。

1. ソースを WhiteCanvas-extensions に反映する
2. 新しい版の `.wce` を Releases に足す
3. `official.json` を書き換え、同じコミットで `index.json` を作り直す
4. 残さない古い版の `.wce` を Releases から消す

この順番なので、`index.json` に載っている URL は、いつでもダウンロードできます。

`official.json` と `index.json` を直接書き換えても、次の反映で上書きされます。直接の編集はしないでください。

`index.json` を作り直すときの決まり:

- 公式と同じ `id` は `community/` に置けません（合成がエラーになります）
- `community/` のファイル名は `<id>.json` にします
- `id`・`name`・`author`・`description`・`version`・`url`・`sha256` が無いものは載りません
