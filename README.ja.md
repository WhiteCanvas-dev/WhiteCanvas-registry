# WhiteCanvas-registry

[English](README.md) | **日本語**

WhiteCanvas の Extension と Skin の一覧です。アプリが読むのは [`index.json`](index.json) の 1 ファイルだけです。

WhiteCanvas はこのファイルを読んで、入れられる Extension と、更新の有無を調べます。人が読むための一覧は [WhiteCanvas-extensions](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions) の README にあります。

| 知りたいこと | 見る場所 |
|---|---|
| どんな Extension・Skin があるか | [WhiteCanvas-extensions の README](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions#readme) |
| `.wce` をダウンロードしたい | [WhiteCanvas-extensions の README](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions#readme) の「入手」のリンク（コア Extension はそのリポジトリの Releases、それ以外は Extension ごとのリポジトリの Releases） |
| ソースを読みたい | コア Extension は [WhiteCanvas-extensions](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions) の `core/`、それ以外は Extension ごとのリポジトリ |
| 一覧の形式を知りたい | このページ |

## ファイル

| ファイル | 中身 | 書く人 |
|---|---|---|
| [`index.json`](index.json) | アプリが読む一覧。下の 2 つを合わせたもの | このリポジトリの Actions（[`scripts/build-index.mjs`](scripts/build-index.mjs)） |
| [`official.json`](official.json) | コア Extension（WhiteCanvas 本体と一体のもの） | WhiteCanvas 本体のリポジトリからの自動反映 |
| `sources/official/<id>.json`<br>`sources/community/<id>.json` | 登録されたリポジトリの場所。中身は `{ "repo": "owner/name" }` だけ | 登録の Issue からボットが作る PR |
| `resolved/<id>.json` | 登録されたリポジトリの Release から取り込んだ内容 | このリポジトリの Actions（[`scripts/resolve-sources.mjs`](scripts/resolve-sources.mjs)） |

`official.json` と `resolved/` の 1 件の形は、`index.json` の 1 件と同じです。

## 自分の Extension を載せる

登録は最初の 1 回だけです。以後は、自分のリポジトリで Release を作るだけで、新しい版が一覧に入ります。詳しい手順（`.wceignore`・README の書き方・Native を含む場合・うまくいかないとき）は、公式サイトの[配布する → 一覧に載せる](https://whitecanvas-dev.github.io/WhiteCanvas-site/develop/distribute.html#publish)にあります。

### 載せられるもの

一覧に載せるのは、**誰でも無料で入れて使える** Extension・Skin だけです。Release の `.wce` が、購入・ライセンスキー・定期の支払いなしで使えることが条件です。

- よいもの: 寄付・支援の案内、有料のサポート、外部のサービス（AI のサービスなど）を利用者自身のアカウントや API キーで使う機能。
- 載せないもの: 売っている Extension、作者からの購入が無いと動かない Extension。自分で売って、ほかの場所で配るのは自由です（利用者は **ファイルから追加**・**GitHub から追加** で入れられます。WhiteCanvas の利用規約で認めています）。

### Pack

Pack は、複数の Extension をまとめて入れるためのものです（VS Code の拡張機能パックと同じ考え方）。載せ方は Extension と同じで、リポジトリ・`.wce` を添えた Release・登録の Issue 1 回です。

- **メタ Pack** — `manifest.json` に `"type": "meta-pack"` と `"dependsOn": ["<id>", ...]` を書きます。`.wce` の中身は manifest だけで構いません。WhiteCanvas は並べた Extension をこの一覧から入れるので、中身もこの一覧に載っている必要があります。ほかの作者の Extension を並べても構いません。
- **バンドル Pack** — `manifest.json` に `"type": "bundle"` と `"bundles": [{ "file": "bundles/<名前>.wce" }, ...]` を書き、その場所に `.wce` をコミットします。バンドル Pack の中にバンドル Pack は入れられません。

Pack 自体はコードを持たず、権限も求めません。WhiteCanvas は入れる前に、中の Extension と、それぞれの権限を見せます。入れた Pack は利用者の Extension の一覧に残り、外すときに中の Extension もまとめて外せます。あとから Pack に Extension を足すときは、Pack の `version` を上げて新しい Release を作ります。

### 1. リポジトリを用意する

1 つの Extension につき 1 つの公開リポジトリにします（非公開のリポジトリは一覧から読めません）。直下に `manifest.json` を置きます。

`manifest.json` の `id` は、**リポジトリの持ち主（GitHub のユーザー名か組織名）+ `.` + 名前** にします（例: リポジトリが `alice/photo-tagger` なら `alice.photo-tagger`）。GitHub の名前はほかの人と重ならないので、一覧の中を探さなくても、ほかの作者と重ならない `id` になります。大文字と小文字は区別しません。`id` は設定や保存データの置き場所にも使われるので、公開した後は変えないでください。

```text
my-extension/
├── manifest.json
├── README.md            標準の README（アプリの詳細画面に出ます）
├── README.ja.md         ほかの言語（任意）
├── docs/screenshot.webp README の画像（任意。同じリポジトリの中に置きます）
└── .github/
    ├── workflows/release.yml
    └── scripts/pack-wce.mjs
```

`.github/` の 2 つのファイルは、公式の Extension のリポジトリ（例: [WhiteCanvas-skin-coverflow](https://github.com/WhiteCanvas-dev/WhiteCanvas-skin-coverflow)）からそのまま写せます。

### 2. Release を作る

`manifest.json` の `version` を上げてコミットし、`v<version>` のタグを付けて push します。

```bash
git tag v1.0.0
git push origin v1.0.0
```

ワークフローが `.wce` を作り、Release に載せます。タグと `manifest.json` の `version` が違うと、Release は作られません。

### 3. 登録の Issue を送る

[登録の Issue のフォーム](https://github.com/WhiteCanvas-dev/WhiteCanvas-registry/issues/new?template=register.yml)を開き、リポジトリ（`alice/photo-tagger` か GitHub の URL）を書いて送ります。フォークや PR は要りません。

数分でボットが次のことを確かめます。`id` は Release の `.wce` の `manifest.json` から読むので、書く必要はありません。

- リポジトリが公開されていて、`.wce` を添付した Release があること
- `manifest.json` の `version` が、Release のタグと同じであること
- `id` がリポジトリの持ち主の名前 + `.` で始まること
- 同じ `id` がすでに使われていないこと

通れば、ボットが `sources/community/<id>.json` を足す PR を作り、管理者がマージすると一覧に載ります。通らなければ、直すところを Issue にコメントします。リポジトリを直してから Issue を編集すると、もう一度確かめます。

登録は、この Issue のフォームからだけ受け付けます。外部の方からの PR は、フォームへの案内を付けて自動で閉じます（登録の PR は、ボットが登録ファイルだけを足す形で作るため）。

### 4. あとは Release を作るだけ

一覧は 6 時間ごとに、登録されたリポジトリの Release を見に行きます。版・対応する WhiteCanvas・ハッシュ・アイコン・README の場所は、`.wce` とリポジトリから読み取ります。一覧に手で書くものは、リポジトリの場所だけです。

`sources/official/` は WhiteCanvas が作った Extension の置き場所です。どちらに置かれているかで、一覧の `source`（`official` / `community`）が決まります。

## 取得する URL

```text
https://raw.githubusercontent.com/WhiteCanvas-dev/WhiteCanvas-registry/main/index.json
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
  "url": "https://github.com/WhiteCanvas-dev/WhiteCanvas-ext-wd.tagger/releases/download/v0.1.1/wd.tagger-0.1.1.wce",
  "homepage": "https://github.com/WhiteCanvas-dev/WhiteCanvas-ext-wd.tagger",
  "repo": "WhiteCanvas-dev/WhiteCanvas-ext-wd.tagger",
  "type": "extension",
  "category": "bundled",
  "source": "official",
  "sha256": "68a3e8dbce01f1598d9588d07c2cd2dfb6e2327a75621e52fcef923ebe5878d8",
  "size": 1833934,
  "contentSha256": "0575e5ce73246f23367c034e6cdb5dde4fbee284c4c99c7f1dd3c2cf843f6f70",
  "minAppVersion": "0.1.0",
  "runtime": "hybrid",
  "platforms": ["windows"],
  "dependsOn": ["ai-tagger"],
  "permissions": ["metadata:write"],
  "versions": [
    {
      "version": "0.1.1",
      "url": "https://github.com/WhiteCanvas-dev/WhiteCanvas-ext-wd.tagger/releases/download/v0.1.1/wd.tagger-0.1.1.wce",
      "sha256": "68a3e8dbce01f1598d9588d07c2cd2dfb6e2327a75621e52fcef923ebe5878d8",
      "size": 1833934,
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
| `type` | 文字列 | `extension` か `skin`。Pack は `meta-pack` / `bundle`（[Pack](#pack) を参照） |
| `category` | 文字列 | 公式のものは `core`（コア）・`bundled`（同梱）・`extras`（追加）・`skins` のどれか。公式以外は空 |
| `sha256` | 文字列 | 最新版の `.wce` の SHA-256（16 進の小文字） |
| `size` | 数値 | 最新版の `.wce` のバイト数 |
| `contentSha256` | 文字列 | 中身だけから計算した指紋。同じ中身を ZIP に詰め直しても変わりません。この一覧を作るスクリプトが、中身が変わったかどうかの判定に使います |
| `versions` | 配列 | 入手できる版。新しい順 |
| `source` | 文字列 | `official`（公式）か `community`（公式以外）。どこに登録されているかで決まり、作者は書き換えられません |

### あるときだけ入るフィールド

| フィールド | 型 | 説明 |
|---|---|---|
| `minAppVersion` | 文字列 | 最新版が動く、最も古い WhiteCanvas のバージョン |
| `maxAppVersion` | 文字列 | 最新版が動く、最も新しい WhiteCanvas のバージョン。上限を決めている Extension だけ |
| `runtime` | 文字列 | `quickjs`（JS だけ）・`native`（実行ファイルだけ）・`hybrid`（両方）。Skin には入りません |
| `platforms` | 配列 | 実行ファイルを含む Extension だけ。対応する OS。今は `["windows"]` |
| `dependsOn` | 配列 | 先に入っている必要がある Extension の ID。`meta-pack` では、その Pack が入れる Extension |
| `contains` | 配列 | `bundle` の Pack だけ: 最新の版の中に入っている Extension（`{ "id", "version" }`） |
| `permissions` | 配列 | 最新の版が求める権限（`manifest.json` の `permissions`）。Extension だけ。空の配列なら求めない。入れる前に見せる |
| `repo` | 文字列 | 登録されたリポジトリ（`owner/name`）。登録されたリポジトリから取り込んだものだけ |
| `icon` | 文字列 | アイコン。SVG の文字列（96 KB まで）。画面に出す前に無害化してください |
| `readmeLocales` | 配列 | `README.<言語>.md` がある言語（例: `["ja"]`）。`readme` と同じフォルダにあります。表示言語に合うものがあればそれを、無ければ `readme` を出します |
| `i18n` | オブジェクト | 言語ごとの名前と説明。キーは言語のコード（例: `{ "en": { "name": "…", "description": "…" } }`）。manifest の `nameKey` / `descriptionKey` と `locales` のファイルから取ります。表示言語に合うものがあればそれを、無ければ `name` / `description` を出します |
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
4. **権限**: 公式の一覧のものでない Extension を入れる前に `permissions` を見せ、入れるかどうかを利用者に決めてもらいます。無いとき（この項目ができる前の一覧）は、落とした `.wce` の中の権限を読みます。
5. **知らないフィールド**: 無視します。フィールドは今後も増えることがあります。
6. **`versions` が無い場合**: 外側の `version`・`url`・`sha256` の 1 版だけがあるものとして扱います。
7. **形式の版**: 先頭の `version` が知らない値のときは、警告を出したうえで、分かる範囲で読みます。

## 残している版

Extension ごとに、次の版を `versions` に残しています（コア Extension は Releases からも、それより古い版を消します。Extension ごとのリポジトリの Releases は作者が管理し、一覧に載せないだけで消しません）。

- 新しい順に 3 版
- 対応する WhiteCanvas のバージョン（`minAppVersion`）ごとに、最後の版

2 つ目の決まりがあるので、最新版が新しい WhiteCanvas を要求するようになっても、古い WhiteCanvas で入れられる版が 1 つは残ります。

## 更新のしくみ

`index.json` は、次の 2 つの経路でそろえています。

**コア Extension**（`official.json`）: WhiteCanvas 本体のリポジトリから自動で書き換えます。Extension のバージョンが上がると、新しい版の `.wce` を Releases に足してから `official.json` と `index.json` を書き換え、最後に残さない古い版を消します。

**登録されたリポジトリ**（`sources/` → `resolved/`）: 6 時間ごとと、`sources/` が変わったときに、Release を見に行って取り込みます。取り込めなかったとき（リポジトリが一時的に読めないなど）は、前に取り込んだ内容を残します。前に取り込んだものと同じ `.wce` は落とし直しません（一覧に載せない古い版の記録は `resolved/_all/`）。なので、Release の `.wce` のダウンロード数は、新しい版を出したときの 1 回を除けば、利用者のインストールと更新の数の目安になります。

どちらの場合も、`index.json` に載っている URL は、いつでもダウンロードできる状態にしています。

`official.json`・`resolved/`・`index.json` を直接書き換えても、次の反映で上書きされます。手で書き換えるのは `sources/` だけにしてください。

## ライセンス

このリポジトリのスクリプトとデータは [MIT License](LICENSE) です。一覧に載っている各 Extension のライセンスは、それぞれの作者が決めたものです。
