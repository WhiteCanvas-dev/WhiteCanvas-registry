# WhiteCanvas-registry

**English** | [日本語](README.ja.md)

The index of WhiteCanvas extensions and skins. The app reads a single file: [`index.json`](index.json).

WhiteCanvas reads this file to find out which extensions can be installed and whether updates are available. For a list meant for people, see the README of [WhiteCanvas-extensions](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions).

| I want to | Go to |
|---|---|
| See which extensions and skins exist | [The WhiteCanvas-extensions README](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions#readme) |
| Download a `.wce` | The download links in [the WhiteCanvas-extensions README](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions#readme) (core extensions are in that repository's Releases; the others are in each extension's own repository) |
| Read the source | Core extensions: `core/` in [WhiteCanvas-extensions](https://github.com/WhiteCanvas-dev/WhiteCanvas-extensions). Others: each extension's own repository |
| Understand the index format | This page |

## Files

| File | Contents | Written by |
|---|---|---|
| [`index.json`](index.json) | The index the app reads. The two below, merged | This repository's Actions ([`scripts/build-index.mjs`](scripts/build-index.mjs)) |
| [`official.json`](official.json) | Core extensions (the ones built into WhiteCanvas) | Automatically, from the WhiteCanvas repository |
| `sources/official/<id>.json`<br>`sources/community/<id>.json` | Where each registered repository is. Contains only `{ "repo": "owner/name" }` | A pull request the bot opens from a registration issue |
| `resolved/<id>.json` | What was picked up from a registered repository's Releases | This repository's Actions ([`scripts/resolve-sources.mjs`](scripts/resolve-sources.mjs)) |

Entries in `official.json` and `resolved/` have the same shape as entries in `index.json`.

## Listing your extension

You register only once. After that, every Release you create in your own repository shows up in the index as a new version. For the full guide (`.wceignore`, writing the README, Native code, troubleshooting), see [Distributing → List it in the index](https://whitecanvas-dev.github.io/WhiteCanvas-site/en/develop/distribute.html#publish) on the official site.

### What can be listed

The index lists only extensions and skins that **anyone can install and use for free**. The `.wce` in your Release must work without a purchase, a license key, or a subscription to unlock it.

- Fine: a link for donations or sponsorship, paid support, and features that use the user's own account or API key for an outside service (such as an AI provider).
- Not listed: extensions that are sold, or that need a purchase from you to work. You may still sell them yourself and distribute them elsewhere (users can install them with **Add from file** or **Add from GitHub**); the WhiteCanvas terms allow it.

### Packs

A pack installs several extensions together (like an extension pack in VS Code). It is listed the same way as an extension: a repository, a Release with a `.wce`, and one registration issue.

- **Meta pack** — `manifest.json` has `"type": "meta-pack"` and `"dependsOn": ["<id>", ...]`. The `.wce` needs nothing but the manifest. WhiteCanvas installs the listed extensions from the index, so they must be listed here too. You can list other authors' extensions.
- **Bundle pack** — `manifest.json` has `"type": "bundle"` and `"bundles": [{ "file": "bundles/<name>.wce" }, ...]`, and the `.wce` files are committed at those paths. A bundle pack cannot contain another bundle pack.

A pack has no code of its own and requests no permissions. Before installing, WhiteCanvas shows each extension inside with its permissions. The installed pack stays in the user's extension list, and removing it can remove its extensions together. To add an extension to a pack later, raise the pack's `version` and create a new Release.

### 1. Set up a repository

Use one public repository per extension (the index can't read private repositories), with `manifest.json` at the top level.

Set `id` in `manifest.json` to **the repository owner (your GitHub user or organization name) + `.` + a name** (for example `alice.photo-tagger` for the repository `alice/photo-tagger`). GitHub names are unique, so your `id` won't clash with other authors' without you having to search the index. Case doesn't matter. The `id` is also where settings and saved data are kept, so don't change it after you publish.

```text
my-extension/
├── manifest.json
├── README.md            Your main README (shown in the app's detail view)
├── README.ja.md         Other languages (optional)
├── docs/screenshot.webp Images for the README (optional; keep them in the same repository)
└── .github/
    ├── workflows/release.yml
    └── scripts/pack-wce.mjs
```

You can copy the two files under `.github/` as they are from any official extension repository (for example [WhiteCanvas-skin-coverflow](https://github.com/WhiteCanvas-dev/WhiteCanvas-skin-coverflow)).

### 2. Create a Release

Bump `version` in `manifest.json`, commit, then tag the commit as `v<version>` and push the tag.

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow builds the `.wce` and attaches it to a Release. If the tag and the `version` in `manifest.json` differ, no Release is created.

### 3. Send a registration issue

Open the [registration issue form](https://github.com/WhiteCanvas-dev/WhiteCanvas-registry/issues/new?template=register.yml), enter your repository (`alice/photo-tagger` or its GitHub URL), and submit. No fork or pull request needed.

Within a few minutes, a bot checks that:

- The repository is public and has a Release with a `.wce` attached
- The `version` in `manifest.json` matches the Release tag
- The `id` starts with the repository owner's name + `.`
- The `id` isn't already taken

You don't need to enter the `id`; it is read from `manifest.json` in your Release's `.wce`. If the checks pass, the bot opens a pull request that adds `sources/community/<id>.json`, and your extension is listed once a maintainer merges it. If not, the bot comments on the issue with what to fix. Fix your repository, then edit the issue to run the check again.

Registrations are accepted only through this issue form. Pull requests from outside contributors are closed automatically with a pointer to the form (registration pull requests are opened by the bot and add only the registration file).

### 4. From then on, just create Releases

Every 6 hours, the index visits the Releases of every registered repository. It reads the version, the WhiteCanvas versions supported, the hash, the icon, and where the README is from the `.wce` and the repository. The only thing written into the index by hand is where the repository is.

`sources/official/` holds the extensions made by WhiteCanvas. Which folder an entry is in decides its `source` in the index (`official` or `community`).

## URL to fetch

```text
https://raw.githubusercontent.com/WhiteCanvas-dev/WhiteCanvas-registry/main/index.json
```

## Overall shape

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

| Field | Type | Description |
|---|---|---|
| `version` | number | The version of this format. Currently `1`. Raised only for incompatible changes |
| `updated_at` | string | When the contents last changed (UTC, ISO 8601) |
| `extensions` | array | Extensions and skins, one entry each |

## Shape of one extension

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

`version`, `url`, `sha256`, `size`, `minAppVersion`, and `maxAppVersion` describe the latest version. They match the first item in `versions`.

### Always present

| Field | Type | Description |
|---|---|---|
| `id` | string | The extension's ID. Same as `id` in `manifest.json` |
| `name` | string | Display name |
| `author` | string | Author |
| `description` | string | Description |
| `version` | string | The latest version |
| `url` | string | A direct download URL for the latest version's `.wce` |
| `homepage` | string | Where the source is |
| `type` | string | `extension`, `skin`, or a pack: `meta-pack` / `bundle` (see [Packs](#packs)) |
| `category` | string | `core`, `bundled`, `extras`, or `skins` for official entries. Empty for community entries |
| `sha256` | string | SHA-256 of the latest version's `.wce` (lowercase hex) |
| `size` | number | Size in bytes of the latest version's `.wce` |
| `contentSha256` | string | A fingerprint computed from the contents only, so it stays the same when the same files are zipped again. The scripts that build this index use it to tell whether the contents changed |
| `versions` | array | The versions available, newest first |
| `source` | string | `official` or `community`. Decided by where the entry is registered; authors can't change it |

### Present only when applicable

| Field | Type | Description |
|---|---|---|
| `minAppVersion` | string | The oldest WhiteCanvas version the latest version works with |
| `maxAppVersion` | string | The newest WhiteCanvas version the latest version works with. Only for extensions that set an upper limit |
| `runtime` | string | `quickjs` (JS only), `native` (executable only), or `hybrid` (both). Not set for skins |
| `platforms` | array | Only for extensions that include an executable. The supported OSes; currently `["windows"]` |
| `dependsOn` | array | IDs of extensions that must already be installed. For a `meta-pack`, the extensions the pack installs |
| `contains` | array | Only for a `bundle` pack: the extensions inside its latest version, as `{ "id", "version" }` |
| `permissions` | array | The permissions the latest version requests (`permissions` in `manifest.json`). Only for extensions; an empty array means none. Show them before installing |
| `repo` | string | The registered repository (`owner/name`). Only for entries picked up from a registered repository |
| `icon` | string | The icon, as an SVG string (up to 96 KB). Sanitize it before showing it |
| `readmeLocales` | array | Languages that have a `README.<language>.md` (for example `["ja"]`), in the same folder as `readme`. Show the one that matches the display language, or `readme` if none does |
| `i18n` | object | The name and description per language, keyed by language code (for example `{ "en": { "name": "…", "description": "…" } }`). Taken from the manifest's `nameKey` / `descriptionKey` and its `locales` files. Show the one that matches the display language, or `name` / `description` if none does |
| `readme` | string | URL of the main README (`README.md`; the author chooses its language). Images in it are read by paths relative to this URL. Sanitize it before showing it |

### One item in `versions`

| Field | Type | Description |
|---|---|---|
| `version` | string | The version |
| `url` | string | URL of that version's `.wce`. Each version has its own URL, and its contents never change |
| `sha256` | string | SHA-256 of that version's `.wce` |
| `size` | number | Size in bytes of that version's `.wce` |
| `minAppVersion` | string | The oldest WhiteCanvas version that version works with (when set) |
| `maxAppVersion` | string | The newest WhiteCanvas version that version works with (when set) |

## Rules for readers

1. **Choosing a version to install**: Go through `versions` from the top and pick the first one where your WhiteCanvas version is at least `minAppVersion` and, when set, at most `maxAppVersion`. If none fits, treat the extension as having no installable version.
2. **Checking the download**: Make sure the SHA-256 of the downloaded `.wce` matches `sha256`. If it doesn't, don't install it.
3. **Spotting executables**: If `platforms` is present, the extension includes an executable. If your OS isn't listed, it can't be installed.
4. **Permissions**: Show `permissions` before installing an extension that is not from the official list, and let the user decide. When it is missing (an index made before this field existed), read the permissions from the downloaded `.wce`.
5. **Unknown fields**: Ignore them. More fields may be added in the future.
6. **When `versions` is missing**: Treat the outer `version`, `url`, and `sha256` as the only version.
7. **Format version**: If the top-level `version` has a value you don't know, show a warning and read what you can.

## Versions kept

For each extension, `versions` keeps:

- The 3 newest versions
- The last version for each WhiteCanvas version required (`minAppVersion`)

Older versions drop out. Core extensions also have those older files removed from their Releases. For extensions in their own repositories, the author manages the Releases; the index just stops listing old versions and never deletes anything.

Because of the second rule, even after the latest version starts requiring a newer WhiteCanvas, at least one version that installs on older WhiteCanvas versions remains.

## How the index is kept up to date

`index.json` is kept in sync through two paths.

**Core extensions** (`official.json`): Updated automatically from the WhiteCanvas repository. When an extension's version goes up, the new `.wce` is added to the Releases first, then `official.json` and `index.json` are updated, and finally the old versions that are no longer kept are removed.

**Registered repositories** (`sources/` → `resolved/`): Every 6 hours, and whenever `sources/` changes, the index visits their Releases and picks up what's new. If something can't be picked up (for example, a repository is temporarily unreachable), what was picked up before is kept.A `.wce` that was picked up before is not downloaded again (older versions left out of the index are recorded in `resolved/_all/`), so apart from one download when a new version is released, a Release's `.wce` download count roughly shows how many times people installed or updated it.

Either way, every URL in `index.json` can be downloaded at any time.

Editing `official.json`, `resolved/`, or `index.json` directly is overwritten by the next update. Only edit `sources/` by hand.

## License

The scripts and data in this repository are under the [MIT License](LICENSE). Each extension listed in the index has its own license, set by its author.
