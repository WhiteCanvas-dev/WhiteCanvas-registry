# WhiteCanvas-registry

WhiteCanvas の Extension・Skin の一覧です。アプリはこの `index.json` を見て、入れられるものと更新の有無を調べます。

`index.json` は WhiteCanvas 本体のリポジトリから自動で書き換えています。

## 形式

```json
{
  "version": 1,
  "updated_at": "2026-11-11T00:00:00.000Z",
  "extensions": [ { "id": "…", "version": "…", "url": "…", "sha256": "…" } ]
}
```

| フィールド | 説明 |
|---|---|
| `id` / `name` / `author` / `description` | manifest と同じ |
| `version` | 公開中のバージョン |
| `url` | `.wce` の直接 URL |
| `sha256` / `size` | `.wce` のハッシュと大きさ（ダウンロード後の照合用） |
| `contentSha256` | 中身だけの指紋（ZIP の詰め直しでは変わらない） |
| `homepage` | ソースの場所 |
| `type` | `extension` / `skin` |
| `category` | `core` / `bundled` / `extras` / `skins` |
| `minAppVersion` | 動作する最小のアプリバージョン |
| `runtime` | manifest の `runtime` |
| `platforms` | Native を含むものだけ。対応 OS |
| `dependsOn` | 先に必要な Extension |
| `versions` | 入手できる版（新しい順）。各要素は `version` / `url` / `sha256` / `size` / `minAppVersion` / `maxAppVersion` |

一番外側のフィールド（`version`・`url` など）は最新版です。アプリは `versions` の中から、自分のバージョンが `minAppVersion`〜`maxAppVersion` に入る一番新しい版を選びます。

ファイルの先頭の `version` は形式の版です。知らないフィールドは無視してください。
