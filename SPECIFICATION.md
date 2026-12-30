# Plugin Data Directories Declaration `dsh.dataDirs`

> **Language**: **English (Normative)** | [中文（官方同步翻译）](./SPECIFICATION.zh-CN.md)
>
> **Authority**: This English document, together with [`schema/`](./schema/) and [`conformance/`](./conformance/), is the normative canonical specification for `dsh.dataDirs`.
> In case of ambiguity or translation discrepancy, `SPECIFICATION.md` governs.
> Notes labeled **Informative (Reference Consumer Note — `dsh-config-manager`)** describe behaviors of the reference consumer [`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) and are not mandatory for other tools.
>
> **Protocol versions: `dsh.dataDirsVersion = 1`, `2`, and `3` are supported.**
> The wire protocol version is governed independently from consumer software versions and this repository's SemVer tags (see [`docs/compatibility.md`](./docs/compatibility.md)).
> Omitting `dsh.dataDirsVersion` defaults to `1`; unknown versions are rejected with `unsupported-protocol-version`.
> See §2.0 for what each version adds.
>
> This document is written for **plugin authors editing `package.json`** and **tool implementers**: how to declare each field, what happens when something is wrong, and which rule wins when multiple fields interact.

## Contents

- [1. Three-Minute Quick Start](#1-three-minute-quick-start)
- [2. Field Reference](#2-field-reference)
- [3. Quick Combination Matrix](#3-quick-combination-matrix)
- [4. Failure Modes](#4-failure-modes)
- [5. Normative Specification](#5-normative-specification)
- [6. Glossary](#6-glossary)
- [7. Protocol Feature Tiers and Reference Consumer Matrix](#7-protocol-feature-tiers-and-reference-consumer-matrix)
- [8. Deferred Capabilities](#8-deferred-capabilities)

## 1. Three-Minute Quick Start

Declarations live in `dsh.dataDirs` inside your plugin's `package.json`.
It is an array where each element describes **one directory or file area**, alongside an optional sibling field `dsh.dataDirsVersion` (versions `1`, `2`, and `3` are supported; omitting it defaults to `1`).
Paths are relative to the user's home directory by default (`C:/Users/<you>` on Windows, `/Users/<you>` on macOS) and use `/` as the separator; in v2, `"root": "dshHome"` on an area makes `path` relative to the DSH home (`$DSH_HOME`, usually `~/.dsh`).

In all three examples below, paste the `dsh` object into the top level of your `package.json` (JSON does not allow comments, so explanations follow each block).

### Example A: Simplest Single Directory

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Local/MyPlugin/themes",
        "label": "Themes",
        "role": "assets"
      }
    ]
  }
}
```

**What happens**: During a **manual user export** or when explicitly selected in **scheduled backup settings**, DSH collects only files under `~/AppData/Local/MyPlugin/themes` (recursively) into the "Plugin Assets" (`pluginAssets`) section, displayed as "Themes" in the UI and export report.
Automatic/scheduled backups do not include plugin data sections by default; users can pick whole sections or individual plugin data areas in the scheduled backup tree picker.
Restore writes files back to the same location.
If the directory does not exist and `required: true` is not set, it is silently skipped without error.

### Example B: Directory Relocated by an Environment Variable, with Exclusions

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Roaming/MyPlugin",
        "label": "MyPlugin",
        "role": "config",
        "env": ["MYPLUGIN_HOME"],
        "exclude": ["workshop-credentials.json", "*.log", "diag", "**/tmp/**"]
      }
    ]
  }
}
```

**What happens**: DSH first checks whether `MYPLUGIN_HOME` is set and non-empty — if so, it collects from that directory instead of `path`.
`workshop-credentials.json` (a plain name without wildcards) matches the exact path relative to the area root and is excluded (to match files of that name at any depth, write `**/workshop-credentials.json`); `*.log` (no `/` and contains a wildcard) matches by filename at any depth; `diag` at the area root excludes the entire `diag` directory and its subtree (without affecting `nested/diag`); `**/tmp/**` excludes any `tmp` directory and its subtree at any depth.
If the environment variable is set to a non-existent directory, the area is skipped for this run (DSH does not fall back to `path`).

### Example C: One Large Directory with Subdirectories Classified Separately (Nested `children`)

```json
{
  "dsh": {
    "dataDirsVersion": 1,
    "dataDirs": [
      {
        "path": "AppData/Roaming/wallpaper-engine",
        "label": "Wallpaper Engine",
        "role": "config",
        "id": "main",
        "children": [
          {
            "path": "projects",
            "label": "Workshop Projects",
            "role": "assets"
          },
          {
            "path": "media",
            "label": "Media Library",
            "role": "assets",
            "id": "media",
            "resolve": { "from": "AppData/Roaming/wallpaper-engine/config.json", "key": "mediaPath" },
            "allowOutsideHome": true
          },
          {
            "path": "cache",
            "label": "Cache",
            "role": "cache"
          }
        ]
      }
    ]
  }
}
```

**What happens**: The parent `wallpaper-engine` directory is collected as `config`; `projects` and `media` are collected separately as `assets` and can be toggled individually in the UI; `cache` is declared as cache and **does not enter config/asset backups**.
**Parent-child ownership deduction is a fixed v1 protocol semantic (cannot be turned off)**: the parent area automatically skips all `children` subtrees (`projects`, `media`, `cache`, and any `backup: "skip"` child) and prunes them during directory scanning without manually listing them in `exclude`, preventing duplicate traversal or backups across sections (see §5.3/§5.4).
**Location follows parent, policies stay independent**: parent `role`, `backup`, `include`, `exclude`, and `required` apply only to the parent's own files (after deducting children) and never cascade downward — so a parent can use `include: ["config.json"]` to exclude unknown caches by default while children apply independent policies.
`media` uses `resolve` to read `mediaPath`; if `mediaPath` points outside the parent (e.g. another drive) and satisfies `allowOutsideHome` and security checks, it detaches as an independent area while keeping its explicit `id` for stable selection.

**Three rules to remember**: paths are relative to the user's home directory by default (absolute paths require `allowOutsideHome`); `role` determines the category (`config` / `assets` / `cache`); place subdirectories in `children` to carve them out of a parent area (location follows parent, policies stay independent).

> **Outside-home paths**: `path` values in `package.json` are **strictly relative** in v1, v2, and v3.
> When `allowOutsideHome: true` is paired with `id` and `env`/`resolve` resolves to a valid, non-forbidden directory outside the user's home, consumers that support outside-home areas construct a per-area confined file channel strictly scoped to that directory, supporting export, restore, and safety checks.
> Forbidden system paths, drive roots, home ancestors, and symlink/junction roots are refused; cross-machine restores refuse with 0 bytes written if the target machine resolves to a different absolute path.
> Consumers without outside-home support must safely skip the area with an explicit diagnostic and never fall back to the home directory.
>
> **Version evolution principle**: Future protocol versions aim to keep existing field semantics stable.
> If security, correctness, or architectural evolution requires a breaking change, it must be declared under a new `dsh.dataDirsVersion` with explicit migration rules and compatibility behavior.
> This specification makes no specific compatibility promises about undesigned future versions.

## 2. Field Reference

Each field is documented in four parts: **What it is**, **When to use it**, **Minimal example**, and **Interactions** (including precedence when fields conflict).

### 2.0 `dsh.dataDirsVersion` (top-level, optional)

**What it is**: An integer protocol version field placed directly under `dsh` as a sibling of `dataDirs`, decoupling the `dsh.dataDirs` protocol version from the DSH software version.
The supported values are `1` (original protocol), `2` (adds the area field `root`, see §2.13), and `3` (adds `resolve.fromSetting` and `consistency`, see §2.14–§2.15); v1 and v2 declarations behave exactly as before.

**When to use it**: Recommended on new declarations; existing v1/v2 declarations keep working unchanged.
You must set `"dataDirsVersion": 2` (or `3`) to use `root`, and `"dataDirsVersion": 3` to use `resolve.fromSetting` or `consistency`.

**Minimal example**:

```json
{ "dsh": { "dataDirsVersion": 1, "dataDirs": [{ "path": ".config/my-plugin", "role": "config" }] } }
```

**Interactions**: Evaluated first before any area entry (see §5.1).
Any value other than integer `1`, `2`, or `3` (such as `4`, `"1"`, or `0`) rejects the entire declaration with `unsupported-protocol-version` in both runtime and offline validators, preventing an older host from misinterpreting a future protocol.
Place it under `dsh`, **not** inside individual area objects (where it would be flagged as an unknown key).

### 2.1 `path` (required)

**What it is**: The directory location relative to the chosen root, separated by `/` (for example `AppData/Roaming/MyPlugin`).
Top-level areas default to the user home (`root: "osHome"`); in v2, `"root": "dshHome"` resolves `path` relative to the DSH home (`$DSH_HOME`, see §2.13).
Inside a parent area's `children` that inherits the parent's root, `path` is relative to the parent area instead (see §2.5).

**When to use it**: Always required.
Missing or invalid `path` causes the entire entry to be dropped (DSH never guesses a path).
Do not write absolute paths, `~`, `.`, `..`, backslashes, duplicate `//`, or a trailing `/` — all are rejected as `invalid-path`.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": ".config/my-plugin", "role": "config" }] } }
```

**Interactions**: When `env` is set and non-empty, `path` is only the fallback; when `resolve` succeeds, `path` is also only the fallback.
Precedence is **`env` > `resolve` > `path`**.
Counter-example: combining `env`, `resolve`, and an absolute `path` — an invalid `path` drops the entire entry before `env` or `resolve` are evaluated.
For paths outside home, use `allowOutsideHome` (see §2.12).

### 2.2 `role`

**What it is**: The data category — `"config"` (configuration, default), `"assets"` (media, resources, large binaries), or `"cache"` (rebuildable cache).

**When to use it**: Use `"assets"` for large user files (images, audio, models) so they go to `pluginAssets`; use `"cache"` for rebuildable caches so they stay out of backups and are deducted from parent areas.
Omit for `"config"`.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": "AppData/Local/MyPlugin/cache", "role": "cache" }] } }
```

**Interactions**: `role` and `backup` together decide whether and where an area is packed — `role: "cache"` defaults to `backup: "skip"`, even under a backed-up parent; `role: "assets"` goes to `pluginAssets` instead of `pluginData`.
Counter-example: `role: "cache"` combined with explicit `backup: "take"` is collected as `pluginAssets` (not silently ignored).
**Precedence: `role` chooses the category; `backup` only toggles inclusion.**

### 2.3 `label`

**What it is**: Human-readable display name shown in the UI (for example `"Themes"`, `"Media Library"`).
Supports two forms:

- **Plain string**: 1–40 non-empty characters without control characters (shown as-is in all languages);
- **Localized object**: A map keyed by DSH language codes (recommended `"zh"` / `"en"`, also accepting standard BCP-47 tags such as `"zh-CN"` / `"en-US"` / `"ja"`), 1–20 entries, each value 1–40 non-empty characters without control characters.

**When to use it**: Whenever you want a friendly name in the UI; if omitted, the directory name is displayed.
Use `{ "zh": "...", "en": "..." }` for bilingual plugins.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Local/MyPlugin/themes",
        "label": { "zh": "主题", "en": "Themes" }
      }
    ]
  }
}
```

**Interactions**: Localized objects resolve dynamically against the active UI locale in the order **exact match → primary language prefix (`zh-CN` ↔ `zh`) → `en` → `zh` → first entry**.
`label` affects display only — it is not part of area identity, is not written into the backup bundle, and does not affect deduplication.
Two areas may share the same `label`.
**Precedence: identity is determined by `id` and path; `label` is display-only.**

### 2.4 `id`

**What it is**: A stable identifier for the area, anchoring user selection state.

**When to use it**: Recommended whenever `env` or `resolve` may relocate the directory; **required** when `allowOutsideHome: true`.
Other areas (including parents with `children`) may omit `id`.
Format: lowercase letters, digits, `.`, `_`, `-`, starting with a letter or digit, max 40 characters (`^[a-z0-9][a-z0-9._-]{0,39}$`).
**Must be unique across the entire `dataDirs` tree.**

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": ".config/my-plugin", "id": "main" }] } }
```

**Interactions**: Two different plugins can both use `id: "main"` without colliding because area identities are namespaced by package name (`<section>:id:<pkg>/<id>`).
Child areas in `children` may omit `id`: if the parent has an `id`, the child derives `<parentId>/<relativeSegment>`; otherwise identity falls back to the expanded path (see §2.5).
Counter-example: `allowOutsideHome: true` without an explicit or derived `id` is dropped (`id-required`).
**Precedence: missing `id` invalidates `allowOutsideHome: true` entries; otherwise identity falls back to parent id or path.**

### 2.5 `children`

**What it is**: A non-empty nested array of child area objects carved out of the parent directory.
Maximum nesting depth is **5 levels** (top-level entries are depth 1).

**When to use it**: When a subdirectory needs a different `role` or independent selection, or when the parent uses an `include` whitelist or `backup: "skip"` container to ignore many cache/temp directories while backing up specific child directories.
Parents do **not** need an explicit `id` to have `children`, and `backup: "skip"` / `role: "cache"` parents are allowed as path/`env` containers.
Child `path` is written relative to the parent (e.g. `"media"` or `"media/assets"`).

**Consistency note (non-normative)**: Split subdirectories into `children` only when each area can be selected, exported, and restored independently.
Consumers may let users pick parent and child areas separately, so do not split a configuration-and-assets set that must travel together (for example, a state file and the asset files it references, which a garbage collector may delete when they are no longer referenced) into separate parent/child areas: a partial restore could leave dangling references or lose data.
Declare such a set as a single area (one `role`, typically `config`) instead.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Roaming/my-plugin",
        "include": ["config.json"],
        "children": [
          { "path": "media", "role": "assets" }
        ]
      }
    ]
  }
}
```

The parent backs up only `config.json` (all other unmentioned caches/temp dirs are excluded by default), while `media` is carved out and backed up independently as `assets`.

**Interactions (location follows parent, policies stay independent)**:

- **Location follows parent**: Children without their own `env`/`resolve` automatically rebase when the parent relocates. In v2 a child that omits `root` inherits its parent's root, while an explicit different `root` immediately detaches the child (`path` resolves against its own root, no longer deducted from the parent). A child with its own `env`/`resolve` that resolves outside the parent (or across roots) detaches as an independent area (subject to `allowOutsideHome` and overlap checks) instead of being dropped.
- **Policies stay independent**: Parent `role`, `backup`, `include`, `exclude`, and `required` apply only to the parent's own files and **never inherit** into `children`.
- **Conflict check**: If a parent's static literal `exclude` directly covers a `child.path` (e.g. parent `exclude: ["media"]` with child `path: "media"`), validators and runtime reject the conflicting child with `child-excluded-by-parent`.
- **Non-empty**: `children` must be a non-empty array when present (`invalid-children`). **Precedence: ownership deduction happens before parent filtering; static literal `exclude` colliding with a child path is an error.**

### 2.6 `env`

**What it is**: An array of environment variable names that can override the directory location.

**When to use it**: When an installer or user may relocate plugin data (multi-drive setups, portable installs).

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": "AppData/Roaming/my-plugin", "env": ["MYPLUGIN_HOME", "MYPLUGIN_DIR"] }] } }
```

**Interactions**: `env` has the highest priority and is checked in array order:

- Omitted `env` or empty array `env: []`: no override; proceed to `resolve` (or `path` if no `resolve`).
- Non-string elements: skipped with `declaration.pattern-ignored`, without blocking valid elements.
- Unset or whitespace-only variables: continue to the next variable; if all are unset or blank, proceed to `resolve` (or `path`).
- **The first non-empty variable** is treated as an explicit user-supplied location: if normalization fails (`position.env-invalid`), is unauthorized (`position.not-allowed` / `position.forbidden`), or violates security rules, the **entire area is skipped** with a diagnostic naming that variable (**later variables are not tried, and DSH does not fall back to `resolve` or `path`**).

**Path base and normalization rules**:

- `path`: relative to user home for top-level areas; relative to the parent area inside `children`.
- `env`: absolute paths follow authorization rules; **relative paths and `~/` are always resolved relative to user home** (never changing when nested in `children`, and plugin declarations may not use `$DSH_HOME` to bypass home boundaries).
- `resolve`: both `from` and a resolved relative directory path are relative to user home.
- `~`: only a leading `~/` is expanded (bare `~` and `~user` are rejected).
- Normalization: `\` is folded to `/` and trailing `/` is stripped; `..`, `.`, empty segments (`//`), NUL, UNC (`\\server\share` / `//server/share`), Windows drive-relative paths (`D:folder`), bare `~`, drive roots, or filesystem roots fail normalization with `position.env-invalid` (naming the variable) and **safely skip the area**.
- Equivalence comparison: follows target-platform case sensitivity (case-insensitive on Windows, case-sensitive on POSIX); if normalized path equals the default path, it is treated as not overridden. Cross-volume/mount-point or non-standard case-sensitivity equivalence is outside v1 guarantees.

With `allowOutsideHome`: pointing outside home requires `allowOutsideHome: true`, otherwise the area collects 0 files with `position.not-allowed` / `position.forbidden` naming the variable.
**Precedence: `env` wins over everything; the first non-empty variable decides the outcome.**

### 2.7 `resolve`

**What it is**: Instructs DSH to read one of the plugin's own JSON config files and use a top-level key's string value as the directory path: `{ "from": "<relative-path>", "key": "<top-level-key>" }`.
`from` is relative to user home and allows only an optional leading `~/` (bare `~` and `~user` are rejected).
`path` never allows `~/`.

**When to use it**: When the plugin stores its data directory location inside its own configuration file.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Roaming/wallpaper-engine/media",
        "id": "media",
        "resolve": { "from": "AppData/Roaming/wallpaper-engine/config.json", "key": "mediaPath" }
      }
    ]
  }
}
```

**Interactions**: Precedence is `env` > `resolve` > `path`.
`resolve` reads **one** regular JSON file (max 64 KiB) and **one top-level key** (`a.b` is unsupported).
Failures are strictly split into two classes (see §5.6): **normal read failures** (`missing`, `unreadable`, `too-large`, `not-regular`, `bad-json`, `key-absent`, `empty`, `invalid-value`) fall back to `path` with a warning; **security boundary failures** (symlink file, symlink ancestor directory, Windows junction/reparse point, path escape, absolute path, invalid path segments, unverifiable security object) emit `resolve.unsafe-path`, **refuse to read, and skip the area without falling back to `path`**.
Inside `children`, if `resolve` relocates a child outside its parent (with `allowOutsideHome` when outside home), the child detaches as an independent area; outside-home targets without opt-in or in forbidden system directories collect 0 files without falling back to `path`.
**Precedence: `env` beats `resolve`; normal failures fall back to `path`; security failures and unauthorized targets skip without fallback.**

### 2.8 `exclude`

**What it is**: Exclusion blacklist array; each entry is relative to the **area's own root** (child areas are relative to the child root, not the parent root).

**When to use it**: To exclude sensitive files (credentials, tokens), logs, temporary files, or specific subdirectories from backups.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": "AppData/Roaming/my-plugin", "exclude": ["workshop-credentials.json", "*.log", "diag", "**/tmp/**"] }] } }
```

**Interactions**: `include` and `exclude` share the exact same matching semantics (see §5.5): plain names without wildcards match exact paths relative to the area root (and do not match `nested/diag`); patterns without `/` that contain wildcards (such as `*.log`) match by filename at any depth; patterns containing `/` match relative to the area root; `*` never crosses `/`; `**` crosses any depth and as a full segment matches the directory itself and its entire subtree.
`exclude` is a **hard exclusion** that `include` can never override.

**Every item is validated as a relative path**: trailing `/`, leading `/`, `~` segments, `.`, `..`, or empty segments are rejected, dropped from the rule list, and reported in warnings and `report.diagnostics` (up to 20 expanded warnings plus `+N` overflow).
Write `diag`, not `diag/`.
The same validation applies to `include` and `env`.

Counter-example: `exclude: ["diag/**"]` excludes all of `diag`; `exclude: ["diag/*"]` excludes only direct children of `diag`, leaving deeper files collected.
Parent `exclude` does not inherit into `children`, but a parent's static literal `exclude` covering a `child.path` is rejected as `child-excluded-by-parent`.
**Precedence: within an area `exclude` always beats `include`; across parent/child boundaries policies are independent and static literal conflicts are errors.**

### 2.9 `include`

**What it is**: Inclusion whitelist array; only matching files are collected.
Omitting `include` collects everything (subject to `exclude`).

**When to use it**: When a directory contains mostly unrelated files and you only want specific subpaths or file patterns.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": "AppData/Roaming/my-plugin", "include": ["themes/**", "settings.json"] }] } }
```

**Interactions**: Uses the exact same syntax and directory rules as `exclude` (see §5.5).
When both `include` and `exclude` are present, `exclude` always wins.
With `children`, a parent's `include` filters only the parent's own files (unmentioned cache/temp dirs are excluded by default), while `children` apply their own independent policies.
Counter-example: `include: ["themes/**"]` will not include `settings.json` — anything outside the whitelist is omitted.
**Precedence: within an area `exclude` always wins; children are independent of parent `include`.**

### 2.10 `required`

**What it is**: Boolean flag indicating that the directory must exist (default `false`).

**When to use it**: When a missing directory indicates a broken user environment that should be surfaced as a warning/diagnostic (`area.required-missing`) rather than silently skipped.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": ".config/my-plugin", "required": true }] } }
```

**Interactions**: With `env`/`resolve`, a missing resolved directory is still reported rather than falling back.
**Precedence: `required` only controls missing-directory reporting, not collection scope.**

### 2.11 `backup`

**What it is**: Controls whether the area is included in backups: `"take"` or `"skip"`.

**Unified default (single rule across all components)**:

```ts
effectiveBackup = explicitBackup ?? (role === "cache" ? "skip" : "take");
```

**When to use it**: Write `"skip"` for large rebuildable directories; write `"take"` on a `role: "cache"` area if you explicitly want it backed up as an asset.

**Minimal example**:

```json
{ "dsh": { "dataDirs": [{ "path": "AppData/Roaming/my-plugin/logs", "backup": "skip" }] } }
```

**Interactions**: `backup` controls inclusion while `role` controls section assignment.
`role: "cache"` defaults to `"skip"`, and explicit `backup: "take"` routes it to `pluginAssets` (without punching a cache hole).
With `children`, a `backup: "skip"` or `role: "cache"` parent can serve as a path/`env` container while children independently use `take`, and a `skip` child is still deducted from its parent.
**Precedence: explicit `backup` overrides the default; `"skip"` never enters the bundle; parent and child `backup` are independent.**

### 2.12 `allowOutsideHome`

**What it is**: Boolean opt-in allowing `env` or `resolve` to resolve this area outside the user's home directory (external drives, secondary disks).
Default `false`.

**When to use it**: When `env` or `resolve` may point outside home.
Declarations with only `path` cannot leave home and do not use this flag.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirs": [
      {
        "path": "AppData/Roaming/my-plugin",
        "id": "main",
        "env": ["MYPLUGIN_DATA"],
        "allowOutsideHome": true
      }
    ]
  }
}
```

**Interactions**: Only takes effect when `env`/`resolve` resolves outside home; **requires explicit `id`**.
Any target landing in forbidden system paths or equal to / an ancestor of the home directory is rejected (`position.forbidden`):

- Windows: drive roots (`C:/`, `D:/`, …), `X:/Windows`, `X:/Program Files`, `X:/Program Files (x86)`, `X:/ProgramData`, `X:/Users`, `X:/Users/<other-user>`, `$Recycle.Bin`, `System Volume Information`.
- macOS / Linux: `/`, `/etc`, `/usr`, `/var`, `/bin`, `/sbin`, `/lib` (and `lib32`/`lib64`), `/boot`, `/dev`, `/proc`, `/sys`, `/root`, `/home`, `/home/<other-user>`.

**Current host status**: Without `allowOutsideHome: true` or when targeting a forbidden directory, the area collects **0 files** with a warning and hint (never falling back to `path`).
With `allowOutsideHome: true` and an explicit `id` resolving to a non-forbidden external directory, the host creates a per-area confined file channel scoped strictly to that directory, supporting export, restore, pre-import snapshots, and rollback.
Symlink/junction area roots are refused with `scan.unsafe-path`, cross-machine path mismatches are refused with 0 bytes written, and older hosts without `absoluteFsOf` safely skip with a notice.
**Precedence: off by default; unauthorized or forbidden targets collect 0 files without fallback.**

### 2.13 `root` (new in protocol v2, optional)

**What it is**: The base root for the area path: `"osHome"` (user home, default) or `"dshHome"` (the DSH home `$DSH_HOME`, usually `~/.dsh`).
Valid when `dsh.dataDirsVersion >= 2`.

**When to use it**: When plugin data lives under `$DSH_HOME/<plugin-dir>/` (for example `$DSH_HOME/dsh-pet`) rather than at the top level of the user home.
Top-level areas default to `osHome`; inside `children`, an omitted `root` inherits the parent's root.

**Minimal example**:

```json
{ "dsh": { "dataDirsVersion": 2, "dataDirs": [{ "path": "dsh-pet", "root": "dshHome", "role": "config" }] } }
```

This represents `$DSH_HOME/dsh-pet`.

**Interactions**:

- `path` resolves against the chosen root; `path` still must not start with `@$` (`reserved-prefix`).
- A child that explicitly declares a different `root` than its parent detaches from the parent: its `path` resolves against its own root, it is not joined to the parent path, it is no longer deducted from the parent, and it still goes through non-parent-child overlap checks.
- **`env` / `resolve` (v2+)**: resolve to a physical location first and then classify it — inside `$DSH_HOME` ⇒ `dshHome`; otherwise inside the user home ⇒ `osHome`; outside both ⇒ `absolute` (requiring `allowOutsideHome: true` and `id` per §2.12). Relative values resolve against the declared `root` base; when `$DSH_HOME` is nested inside the user home the more specific `$DSH_HOME` wins; when both roots coincide the result is `dshHome`. v1 declarations keep the old rule (physically inside `$DSH_HOME` still records `osHome`).
- A `dshHome` area (and, with the default `$DSH_HOME=~/.dsh`, an `osHome` declaration whose path maps into `$DSH_HOME`) must not claim host control-plane or noise paths; the complete list is in 5.13.
- `root` requires v2+: in a v1 declaration it is reported as an unknown key and ignored by runtime (the area still resolves under `osHome`), while offline validators (such as `npx dsh-data-dirs validate`) report `root-requires-v2`; a v2/v3 value other than `osHome` / `dshHome` drops the entry with `invalid-root`.
- **Identity and bundle representation**: reuses the existing built-in `dshHome` encoding — unit key `@$dsh-pet`, bundle ref `@$/dsh-pet/...`, `manifest.areas[].root = dshHome`. Cross-machine restore recomputes against the target machine's current `$DSH_HOME` and never records the source machine's absolute path (selection identity follows `id` or declaration path per §2.4).

### 2.14 `resolve.fromSetting` (new in protocol v3, optional)

**What it is**: An alternative `resolve` shape `{ "fromSetting": "<setting-key>" }` that asks the host to read a path value from **this plugin's own namespace in the host `settings.yaml`**, without exposing `settings.yaml` to the plugin or other plugins.
Valid only with `dsh.dataDirsVersion: 3`, and mutually exclusive with `{ "from", "key" }`.

**When to use it**: When a plugin stores its user-configured directory (e.g. `localStoragePath`, `memoryDir`, `vaultDir`) in DSH host settings rather than a separate JSON file.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirsVersion": 3,
    "dataDirs": [
      {
        "path": "imagegen",
        "root": "dshHome",
        "id": "images",
        "role": "assets",
        "resolve": { "fromSetting": "localStoragePath" },
        "allowOutsideHome": true
      }
    ]
  }
}
```

**Interactions**: Precedence remains `env` > `resolve` > `path`.
`fromSetting` accepts 1..64 char keys or restricted dot-paths (`^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$`, forbidding `__proto__`, `constructor`, `prototype`).
Relative paths returned by `fromSetting` resolve against the area's declared `root`, and physical placement follows the same `dshHome` / `osHome` / `absolute` classification rules as §2.13 (requiring `allowOutsideHome: true` and `id` when outside home).
In v1/v2 declarations, `fromSetting` is rejected with `from-setting-requires-v3`.

### 2.15 `consistency` (new in protocol v3, optional)

**What it is**: Snapshot consistency mode for an area during export: `"default"` (standard file copy) or `"sqlite-wal"` (capture `.sqlite` / `.db` files via an online consistent SQLite snapshot and skip bare `-wal` / `-shm` sidecars).
Valid only with `dsh.dataDirsVersion: 3`.

**When to use it**: When an area contains SQLite databases in WAL mode that may be written concurrently during backup/export.

**Minimal example**:

```json
{
  "dsh": {
    "dataDirsVersion": 3,
    "dataDirs": [
      {
        "path": "memory",
        "root": "dshHome",
        "role": "assets",
        "consistency": "sqlite-wal"
      }
    ]
  }
}
```

**Interactions**:

- **Export**: Consumers supporting `sqlite-wal` capture `.sqlite` / `.sqlite3` / `.db` files via an online consistent snapshot (e.g. SQLite Online Backup API) and skip bare `-wal` / `-shm` sidecar files.
- **Restore**: When restoring a `.sqlite` / `.sqlite3` / `.db` file in a `sqlite-wal` area, consumers **must** remove or clean up any stale `-wal` / `-shm` sidecar files at the same target prefix so SQLite does not replay stale WAL frames onto the restored database.
- **Validation**: In v1/v2 declarations, `consistency` is rejected with `consistency-requires-v3`. Setting `consistency: "sqlite-wal"` on an area whose effective `backup` is `"skip"` emits `declaration.unused-field`. In `--strict` validation mode, `role: "config"` areas without an `include` whitelist and without credential-related `exclude` patterns emit a `declaration.missing-sensitive-exclude` warning.

## 3. Quick Combination Matrix

Look up your scenario; the **Declaration** column lists the relevant keys.

| Scenario | Declaration | Result |
|---|---|---|
| Back up config only | `path`: config dir; `role: "config"`; `backup`: default | Whole directory (recursive) goes to `pluginData` |
| Exclude sensitive files | `path`: config dir; `role: "config"`; `exclude: ["*-credentials.json","*.log"]`; `backup`: default | Matching files excluded at any depth; rest collected |
| Many caches, keep select config + assets | `path`: parent dir; `role: "config"`; `children: [{ path: "uploads", role: "assets" }]`; `include: ["config.json"]`; `backup`: default | Parent takes only `config.json` (other caches excluded by default); `uploads` collected independently as `assets` |
| Carve assets out of parent | `path`: parent dir; `role: "config"`; `children: [{ path: "media", role: "assets" }]`; `backup`: default | Child files deducted from parent and pruned during scan, collected separately in `pluginAssets` |
| Root as container only | `path`: root dir; `role`: omitted; `children: [{ path: "presets", role: "config" }]`; `env: ["MYPLUGIN_HOME"]`; `backup: "skip"` | Root itself not backed up; children rebase with `MYPLUGIN_HOME` |
| Relocatable directory via env | `path`: default path; `role: "assets"`; `env: ["MYPLUGIN_DATA"]`; `backup`: default | Uses env target when set; otherwise default path |
| Directory outside home | `path`: default path; `role`: any; `env` or `resolve` (optional); `allowOutsideHome: true`; `id`: present; `backup`: default | Requires `allowOutsideHome: true` + `id`; unauthorized skips with 0 files; authorized non-forbidden paths export, restore, and roll back via a per-area confined channel (cross-machine path mismatch refused) |
| Exclude cache from backup | `path`: cache dir; `role: "cache"` | Skipped by default and deducted from parent |
| Plugin data under `$DSH_HOME` (protocol v2) | `path`: plugin's own dir name; `role: "config"`; `root: "dshHome"`; `dataDirsVersion: 2`; `backup`: default | Represents `$DSH_HOME/<path>`, bundle ref `@$/...`, restored under the target `$DSH_HOME`; path must not hit the §5.13 forbidden list |

## 4. Failure Modes

Most declaration errors drop only the offending entry while keeping valid entries intact, reporting a diagnostic in the export report.

| Symptom | Cause | Fix |
|---|---|---|
| Entry is not an object | Array contains string, number, or `null` | Write each element as `{ ... }` |
| Reserved path prefix | `path` starts with `@$` | `@$` / `@$/` is reserved for DSH built-in areas and forbidden in `dsh.dataDirs` |
| Invalid path | Empty string, absolute path, drive letter, `~`, `.`, `..`, trailing `/`, `//` | Use a relative path inside home separated by `/` |
| Invalid `id` | Uppercase, non-ASCII, starts with symbol, or > 40 chars | Use `^[a-z0-9][a-z0-9._-]{0,39}$` |
| Duplicate `id` | Two entries in the same `dataDirs` share an `id` | Assign a unique `id` to each area |
| `id` required | `allowOutsideHome: true` without `id` | Add an explicit `id` |
| Forbidden path | Resolved target hits a system directory, another user's home, or an ancestor of home | Point to a normal data directory (e.g. `D:/MyData/...`) |
| Config read failed | `resolve` hit a normal failure (missing, unreadable, > 64 KiB, non-regular such as directory, bad JSON, missing key, empty/invalid value) or a security failure (symlink/junction/escape/unverifiable) | Normal failures fall back to `path` with reason code; security failures emit `resolve.unsafe-path`, refuse read, and skip the area without fallback |
| Invalid `children` | `children` is not an array or is empty | Remove empty `children` or provide at least one child area object |
| Nesting too deep | `children` depth exceeds 5 levels | Collapse deep segments (e.g. `"a/b/c"`) to stay within 5 levels |
| Child excluded by parent | Parent static literal `exclude` covers `child.path` | Remove the conflicting parent `exclude` (children are deducted automatically) or remove the child |
| Invalid optional field or unknown key | Structural fields (`path`/`id`/`children`) drop the entry; invalid optional fields or unknown keys warn and fall back to defaults while keeping the area | Fix typos and invalid values; offline validators reject them as errors |
| Outside home without opt-in | Path resolved outside home without `allowOutsideHome: true` | Add `allowOutsideHome: true` and `id`; unauthorized areas collect 0 files without fallback |
| Path mismatch on target machine | Bundle recorded an absolute path that differs on the target machine | Expected: refused with 0 bytes written to prevent writing to the wrong path |
| Host absolute-path channel unavailable | Outside home with `allowOutsideHome: true` | Only occurs on older hosts that do not provide the confined `absoluteFsOf` channel; safely skips without falling back to home |
| Invalid `include`/`exclude` item | Trailing `/`, leading `/`, `~`, `.`, `..`, or empty segment | Item is dropped and reported; write `diag` instead of `diag/` |
| Unsupported protocol version | `dataDirsVersion` is not 1, 2, or 3 (or not an integer) | Set it to 1, 2, or 3, or omit it (interpreted as v1) |
| `root` requires v2 | `root` appears in a v1 declaration | Set `"dataDirsVersion": 2` (or `3`) and use `osHome` / `dshHome` |
| `resolve.fromSetting` requires v3 | `resolve.fromSetting` appears in a v1/v2 declaration | Set `"dataDirsVersion": 3` and do not combine with `from`/`key` |
| `consistency` requires v3 | `consistency` appears in a v1/v2 declaration | Set `"dataDirsVersion": 3` and use `"default"` or `"sqlite-wal"` |
| Invalid `root` | v2 `root` is neither `osHome` nor `dshHome` | Use one of those two values |
| Path cannot be claimed (`reserved-dsh-path`) | A `dshHome` path hits the §5.13 list (e.g. `profiles`, `sessions`, `credentials`, `settings.yaml`, `.credentials.yaml`, `storages`, `plugin-data`, `dsh-config-manager`, `cache`) | Declare a normal directory such as `$DSH_HOME/<your-plugin-dir>` |

## 5. Normative Specification

### 5.1 Evaluation Order

When multiple fields are present, evaluation proceeds in this fixed order (earlier rejections are never undone by later steps):

1. **Protocol version (`dsh.dataDirsVersion`)**: Optional integer; omitted equals `1`; `1`, `2`, and `3` are accepted and any other value (including non-integers) rejects the entire declaration with `unsupported-protocol-version`. `root` is legal in `2` and `3` (in `1` it is reported as an unknown key and ignored at runtime, while offline validators report `root-requires-v2`); `resolve.fromSetting` and `consistency` are legal only in `3` (in v1/v2 offline validators report `from-setting-requires-v3` and `consistency-requires-v3` respectively).
2. **Entry shape**: Each element must be a JSON object (`not-an-object`).
3. **Field types, unknown keys, and defaults**: Offline Schemas and semantic validators report errors on unknown keys and invalid fields. At runtime, consumers **must not** silently ignore unknown keys or malformed scope-narrowing fields (`backup`, `exclude`, `include`): they must emit structured diagnostics (`declaration.unknown-key` / `declaration.field-ignored`) and independently enforce sensitive-file filters. Failing closed (skipping the affected area) is recommended for new/strict runtime consumers; legacy v1/v2 warn-and-keep behavior is documented in [`docs/compatibility.md`](./docs/compatibility.md). Unified defaults: `role = "config"`, `effectiveBackup = explicitBackup ?? (role === "cache" ? "skip" : "take")`, `allowOutsideHome = false`, `required = false`, `root = parent?.root ?? "osHome"` (top-level defaults to `osHome`; children inherit the parent's root). Invalid structural fields (`path`, `id`, `children`, `allowOutsideHome` without `id`, invalid `root`) **must** drop the affected entry.
4. **`id`, `children` depth, and static conflict checks**: Valid `id` format, unique across the entire tree; `children` must be a non-empty array with nesting depth ≤ 5 (`max-depth-exceeded`); parent static literal `exclude` must not cover a `child.path` (`child-excluded-by-parent`).
5. **`path` validation**: Rejects empty string, absolute paths (`/` or `X:` / `X:/`), UNC (`\\server\share` / `//server/share`), `~`, `.`, `..`, `//`, trailing `/`, and NUL (`invalid-path`). Leading `@$` is dropped as `reserved-prefix`. Base: chosen `root` (default `osHome`) for top-level areas; inside `children`, the parent area when inheriting its root, otherwise the child's own root.
6. **Position resolution and parent-child rebasing**: `env` (first non-empty variable; invalid/unauthorized skips entire area) → `resolve` (security failure skips area; normal failure falls back) → `path`. Children without their own `env`/`resolve` rebase under the parent's new location (or drop with `position.parent-unavailable` if the parent is unavailable). Children with their own `env`/`resolve` that resolve outside the parent or across roots detach as independent areas (subject to `allowOutsideHome` and overlap checks). In v2+, the resolved physical location is then classified by containment: inside `$DSH_HOME` ⇒ `dshHome`; otherwise inside the user home ⇒ `osHome`; outside both ⇒ `absolute`. Relative values resolve against the declared `root`; when both roots coincide the result is `dshHome`. v1 keeps the old rule.
7. **Root and authorization**: Inside `osHome` or `dshHome` → normal collection; outside both → without `allowOutsideHome: true` or in forbidden paths collects 0 files without fallback; with `allowOutsideHome: true` + `id` marks `absolute` root and uses a per-area confined host channel for export/restore/snapshot/rollback (safely skipped on older hosts without that channel). A `dshHome` area hitting the §5.13 forbidden list is dropped with `reserved-dsh-path` before collection/import.
8. **Parent-child deduction and scan pruning**: Fixed v1 semantic (cannot be disabled): child subtrees remaining inside the parent (`config`, `assets`, `cache`, `backup: "skip"`) are deducted from the parent area and pruned during directory scanning.
9. **`exclude` / `include`**: Evaluated per collected file path; `exclude` always overrides `include`.
10. **`role` and `backup`**: Unified `effectiveBackup` formula; `skip` is excluded, `config` → `pluginData`, `assets` and `cache + take` → `pluginAssets`.
11. **Non-parent-child overlap and restore conflicts**: Non-parent-child areas overlapping across any sections (`config`/`assets`/`cache`) are skipped on both sides with `overlap.conflict`; restore plans with multiple writes to the same physical target are blocked at plan time with `target-conflict`.

### 5.2 Roots and Addressing

- **User home (`osHome`, default)**: Default base for top-level `path`; absolute `env`/`resolve` results are classified by containment in v2 (v1 keeps the old inside/outside-user-home rule). Relative values resolve against the user home in v1 and with `root: "osHome"`. Windows: `C:/Users/<user>`; macOS: `/Users/<user>`.
- **DSH home (`dshHome`, protocol v2 declarations)**: A v2 area may set `"root": "dshHome"`, making `path` relative to `$DSH_HOME` (e.g. `"dsh-pet"` ⇒ `$DSH_HOME/dsh-pet`). The area is then isomorphic with built-in `dshHome` areas: bundle ref `@$/dsh-pet/...`, unit key `@$dsh-pet`, and cross-machine restore recomputes against the target machine's current `$DSH_HOME`. Plugin `path` values still must never start with `@$` (`reserved-prefix`); `@$/...` is only the internal/bundle encoding.
- **Absolute path (`absolute`)**: Produced when `env`/`resolve` resolves outside home with `allowOutsideHome: true`. Encoded in bundles with a `//` prefix (e.g. `//D:/GameData/media` or `//home/other/media`). `//` is a bundle-internal encoding only and is illegal in `package.json` `path`.

### 5.3 Parent-Child Ownership Deduction and Policy Isolation

Deducting `children` subtrees that remain inside their parent/ancestor area is a **fixed v1 protocol semantic and cannot be turned off**: the parent automatically skips all child subtrees (`config`, `assets`, `cache`, and `backup: "skip"`) and prunes them during directory scanning without manual `exclude` entries.
Up to 5 nesting levels (`MAX_DECLARED_NESTING_DEPTH = 5`) are supported.

**Location follows parent, policies stay independent**:

- Child `path` is resolved relative to the parent; in v2 a child that omits `root` inherits the parent's root, while an explicit different `root` detaches it (`path` resolves against its own root, no longer deducted from the parent). Children without their own `env`/`resolve` rebase with the parent. A child with its own `env`/`resolve` that resolves outside the parent or across roots detaches as an independent area (no longer deducted from the parent, still subject to `allowOutsideHome` and overlap checks).
- Parent `role`, `backup`, `include`, `exclude`, and `required` apply only to the parent's own files and never cascade into `children`. A parent static literal `exclude` covering a `child.path` is rejected with `child-excluded-by-parent`.

### 5.4 `role` and `cache`

`config` (`pluginData`) and `assets` (`pluginAssets`) both default to `effectiveBackup = "take"`.
`cache` represents rebuildable data: it defaults to `effectiveBackup = "skip"` (excluded from backups and deducted from any parent), and explicit `backup: "take"` routes it into `pluginAssets`.

### 5.5 `include` / `exclude` Matching Semantics (File Matching, Directory Hits, and Scan Pruning)

To eliminate ambiguity, the protocol separates three concepts:

- **File matching**: Both `include` and `exclude` are evaluated symmetrically against **file paths relative to the area root** produced by the scanner.
- **Scan pruning**: The directory scanner **does not prune directories based on `include`/`exclude` globs** (it only skips `node_modules` and symlinks/junctions). Therefore `diag/*` never accidentally prunes descendants of a direct subdirectory such as `diag/nested`.
- **Whether directory hits recurse** is determined strictly by pattern shape:
  1. **Plain names without wildcards** (e.g. `diag`, `workshop-credentials.json`): exact path match relative to the area root; matching a directory **recursively covers that directory and its entire subtree** (`exclude: ["diag"]` excludes the subtree, `include: ["diag"]` includes the subtree; neither matches `nested/diag`).
  2. **Patterns without `/` containing wildcards** (e.g. `*.log`): **match by filename (basename) only**, across all depths.
  3. **Single-level wildcard patterns containing `/`** (e.g. `diag/*`): `*` never crosses `/` and **matches direct child files only**, without recursing into subdirectories (for `diag/root.txt` + `diag/nested/child.txt`, `exclude: ["diag/*"]` excludes only `diag/root.txt` and keeps `diag/nested/child.txt`; `include: ["diag/*"]` includes only `diag/root.txt`).
  4. **Multi-level `**` patterns**: `**` matches zero or more path segments; as a full segment it matches the directory itself and all descendants (`diag/**` covers the whole `diag` subtree; `**/tmp/**` covers any `tmp` directory and subtree at any depth).
  5. `?`, `[...]`, `{a,b}`, and `!` negation are not supported.
  6. `exclude` always overrides `include`: `include` can never restore excluded files.

### 5.6 `resolve` File-Read Security Boundary and Failure Policy

`resolve.from` is a host file-read boundary and must satisfy all security rules:

- Non-empty string, valid relative path, **only optional leading `~/` expansion** (bare `~` and `~user` are rejected); rejects `.`, `..`, `//`, `\`, NUL, UNC, drive-relative paths, `@$`, and absolute paths.
- Must resolve inside user home; before reading, every path segment is checked with `lstat` + realpath safety fence to **reject symlink files, symlink ancestor directories, Windows junctions/reparse points, and unverifiable security objects**.
- Reads a single regular file up to 64 KiB and extracts one top-level JSON key (no `a.b`).

Failures are strictly divided into two classes (each emits `resolve.<reason>`):

- **Security boundary failures (refuse read, skip area, never fall back to `path`)**: `resolve.unsafe-path` (symlink file, symlink ancestor, Windows junction/reparse point, path escape, absolute path, invalid path segments, unverifiable security object).
- **Normal read failures (fall back to `path` with reason code)**: `missing`, `unreadable`, `too-large`, `not-regular` (regular non-link objects such as directories), `bad-json`, `key-absent`, `empty`, `invalid-value`.

### 5.7 Import-Side Path Verification

When restoring to another machine, `osHome` paths are recomputed against the target machine's user home and `dshHome` paths (bundle refs prefixed with `@$/`) against the target machine's current `$DSH_HOME`.
Absolute paths are compared strictly after normalization (`/` separators, no trailing `/`, uppercase Windows drive letter):

- Exact match ⇒ normal conflict/create planning;
- Mismatch ⇒ refused for the entire area (**0 bytes written**, no guessing);
- Import writes must still pass the local declaration whitelist (exact `(root, rel)` match, see §5.9 and §5.13), sensitive-file checks, and forbidden-claim checks. A `@$/profiles/...` path in a bundle **does not grant permission**; without a valid local declaration it is rejected item by item with zero bytes written.
- Missing host absolute channel or unauthorized ⇒ safely skipped with a notice.

### 5.8 Non-Parent-Child Area Overlap Handling

Parent-child areas follow fixed deduction (§5.3).
For any two areas **without a valid parent-child relationship** (across **all sections** `config` / `assets` / `cache` — changing `role` cannot bypass overlap checks), v1 runs a deterministic three-stage check and skips all conflicting areas without picking a winner:

1. **Stage 1 (Lexical check)**: Platform-normalized comparison in deterministic order detects identical paths (`same-path`) and unlinked nesting without a `children` relationship (`unlinked-nesting`), independent of declaration or load order.
2. **Stage 2 (Realpath check)**: Runs `realpath` on existing directories to detect identical or nested real directories reached via symlinks/junctions (`realpath-overlap`).
3. **Stage 3 (Error handling & conflict chains)**: `ENOENT` is treated as non-existent (handled by `required`); any other unverifiable filesystem error (e.g. `EACCES`) is flagged `realpath-unverifiable` and safely skipped (never assumed conflict-free). Conflict chains (`A-B`, `B-C`) deterministically skip all participating areas regardless of declaration order.

Built-in sources still shadow declared areas on the same path (`overlap.shadowed`, see §5.9).
Automatic priority arbitration across plugins is paused in v1 (see §8).

### 5.9 Declaration Discovery and Deterministic Scale Caps

> **Informative (Reference Consumer Note — `dsh-config-manager`)**: The specific section names (`pluginData` / `pluginAssets`), scheduled-backup opt-in picker, drift ledger, built-in shadowing rules, and concrete scale thresholds (500 global areas, 300 scanned packages, 20 expanded human-readable hints) below describe the reference consumer's implementation.
> Other consumers may define their own storage layouts and limits, provided that any cap is deterministic and emits the required truncation diagnostics rather than silently dropping entries.

- Read only from **installed plugins** (`profiles/<profile>/node_modules/<pkg>/package.json`).
- **Uninstalled residue visibility**: Previously declared areas are tracked in the local drift ledger; if a plugin is uninstalled while its data directory remains on disk, export reports surface it instead of silently losing track.
- **Manual vs automatic backup boundary**: Both `dsh.dataDirs` declarations and built-in plugin data areas are excluded from automatic/scheduled backups by default; users can explicitly select `pluginData` / `pluginAssets` or specific areas under them in manual exports or the scheduled backup tree picker.
- **Deterministic area count caps and truncation order**:
  1. Plugins are sorted in code-point lexicographic order by `packageName` (independent of `dependencies` key order, filesystem traversal, or concurrency).
  2. Within each plugin, the original `dataDirs` array order is strictly preserved.
  3. Apply the per-plugin cap (**100** areas) first, then the global cap (**500** areas) in the deterministic order above.
  4. Truncated entries are excluded from runtime processing, and each truncated plugin emits a structured `declaration.area-cap-exceeded` diagnostic with `packageName` and `truncated` count.
- **Installed-package scan cap**: A single scan reads at most **300** installed plugin `package.json` files, ordered by code point over the current profile's `dependencies` keys (`MAX_DECLARED_PACKAGES`); packages beyond the cap are not scanned, and a structured `declaration.package-cap-exceeded` diagnostic (with the `truncatedPackages` count) is emitted — never a silent truncation.
- **Warning display cap**: Human-readable hints are expanded up to **20** entries per declaration (`MAX_DECLARED_WARNINGS`); any excess is counted and reported through the `declaration.warnings-truncated` diagnostic, while structured per-area drop diagnostics are never lost to this display cap.
- **Built-in precedence**: Declared areas falling inside built-in `config`/`assets` directories are dropped with `overlap.shadowed` (including `shadowedBy` details); built-in `cache` areas do not shadow declarations. Declarations must not claim the `$DSH_HOME` control-plane/noise paths listed in §5.13 (dropped with `reserved-dsh-path`).
- Missing directories are silently skipped unless `required: true`.
- Declarations describe data locations only and **do not grant write permissions** outside backup/restore operations.

### 5.10 Bundle Representation

> **Informative (Reference Consumer Note — `dsh-config-manager`)**: Bundle encodings (`@$/...`, `//...`), section routing (`pluginData` / `pluginAssets`), and `manifest.areas[]` belong to the consumer's archive format (`bundle-format-v1.md` in `dsh-config-manager`).
> Other backup/sync tools may use any archive encoding as long as they preserve the normative root distinction (`osHome`, `dshHome`, `absolute`), stable identity semantics, and cross-machine verification rules in 5.7.

- `config` areas go to `pluginData`; `assets` (and `cache + backup: "take"`) go to `pluginAssets`, grouped by area for per-area selection and diffing.
- `osHome` paths are stored relative to the user home; `dshHome` paths are stored as `@$/<root-relative path>` (unit key `@$<root-relative path>`) and restored against the target's current `$DSH_HOME`; absolute paths are stored with a `//` prefix for §5.7 verification. `manifest.areas[]` records `root: "dshHome"` for `dshHome` areas.
- `label` is display-only and not written into the bundle.

### 5.11 Responsibility Boundaries (Schema / Offline Validator / Runtime) and Diagnostics

Validation and enforcement are divided into three clear layers (the JSON Schema uses **standard Draft 2020-12 only, with no custom extensions**, covering static structure and recursive `children` shape, while cross-element uniqueness and semantic checks belong to the offline validator):

1. **JSON Schemas ([`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) and [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json), standard Draft 2020-12)**:
   - Static structural validation: field types, required fields (`path`, and `id` when `allowOutsideHome: true`), recursive non-empty `children` arrays, enums (`role`, `backup`, `root`, `consistency`), string formats and lengths, `additionalProperties: false` (unknown keys), and `dataDirsVersion` (`1` | `2` | `3`). `dsh-object.schema.json` validates the `dsh` object (allowing sibling keys such as `bundle` and `client`) and enforces `dataDirsVersion` ↔ `root` / `resolve.fromSetting` / `consistency` linkage via standard `if/then`. `data-dirs.schema.json` validates the `dataDirs` array standalone when only the array fragment is available.
2. **Offline Semantic Validator (e.g., the official zero-dependency CLI `npx dsh-data-dirs validate` in this repository, or consumer-bundled validators)**:
   - Cross-field and cross-element semantic checks beyond standard JSON Schema: tree-wide `id` uniqueness (including derived `id`s), max nesting depth (≤ 5), parent static literal `exclude` conflicts with `children`, reserved `@$` prefix, `dsh.dataDirsVersion` validation, `root`/`fromSetting`/`consistency` version linkage (`root-requires-v2`, `from-setting-requires-v3`, `consistency-requires-v3`), and forbidden `$DSH_HOME` claims (`reserved-dsh-path`).
   - **Pre-release declarations must pass both Schema and offline semantic validation**; runtime tolerance never makes an invalid declaration compliant.
3. **Runtime (Consumer Engine)**:
   - Runtime safety: dynamic path resolution (`env`/`resolve`), filesystem object checks, symlink and Windows junction protection, parent-child rebasing and independent child detachment, scan-time `deductedRel` directory pruning, non-parent-child physical overlap detection, restore target safety fences, and host capability limits.
   - Non-security optional fields (`label`, `required`, unknown keys) may degrade with mandatory structured diagnostics (never silent); security-relevant invalid fields (`path`, `id`, `children`, `allowOutsideHome` without `id`, invalid `env`, unsafe `resolve.from`) **must reject or skip the affected area**.

All three layers emit the unified machine-readable diagnostic shape (`DataDirDiagnostic`); consumers should match on stable `code` rather than prose `message`:

```ts
interface DataDirDiagnostic {
  code: string;
  severity: "error" | "warning" | "info";
  packageName?: string;
  areaId?: string;
  field?: string;
  message: string;
}
```

Stable diagnostic codes (match on the stable `code` string):

- **Declaration and version checks**: `unsupported-protocol-version`, `root-requires-v2`, `from-setting-requires-v3`, `consistency-requires-v3`, `invalid-root`, `reserved-dsh-path`, `not-an-object`, `reserved-prefix`, `missing-path`, `invalid-path`, `invalid-id`, `duplicate-id`, `invalid-children`, `max-depth-exceeded`, `child-excluded-by-parent`, `id-required`, `invalid-manifest`, `missing-data-dirs`, `invalid-data-dirs`.
- **Declaration warnings and caps**: `declaration.unknown-key`, `declaration.field-ignored`, `declaration.pattern-ignored`, `declaration.unused-field`, `declaration.missing-sensitive-exclude`, `declaration.area-cap-exceeded`, `declaration.package-cap-exceeded`, `declaration.warnings-truncated`.
- **Resolution (`resolve` and position)**: `resolve.unsafe-path`, `resolve.invalid-value`, `resolve.missing`, `resolve.unreadable`, `resolve.too-large`, `resolve.not-regular`, `resolve.bad-json`, `resolve.key-absent`, `resolve.empty`, `position.env-invalid`, `position.not-allowed`, `position.forbidden`, `position.parent-unavailable`, `position.absolute-unsupported`.
- **Overlap, scan, and import**: `overlap.shadowed`, `overlap.conflict`, `scan.unsafe-path`, `scan.unreadable`, `area.required-missing`, `target-fence:*`, `target-conflict:*`.

> **Public fields vs. internal host strategies**: `package.json` supports only the public fields defined in §2 and the JSON Schema.
> Internal host implementation options (such as internal identity-migration toggles) are not public protocol fields and must not be placed in `package.json`.

### 5.12 Filesystem Security and Restore Guarantees

> **Normative Security Boundary**: Regardless of backup engine design, consumers **must** enforce conservative symlink/junction refusal during scanning and restoring, local allowlist verification on import, and target-conflict checks; passing JSON Schema never grants filesystem safety.
> The specific snapshot/rollback mechanism noted below is an **Informative (Reference Consumer Note — `dsh-config-manager`)** example.

- **Conservative link policy during scans (Stable)**: Current wire versions **do not follow** symlinks, Windows NTFS junctions, or directory reparse points (area roots, ancestor segments, and subdirectories are checked with `lstat`); encountered links and unverifiable filesystem objects are safely skipped and reported.
- **Restore safety defenses (Stable)**: Before writing, restore enforces local declaration whitelisting, cross-section/area duplicate target blocking (`target-conflict`), and realpath target fences (`createTargetSafetyChecker` + `writeFile(..., { symlink: 'reject' })`).
- **Rollback boundary (Limited)**: Reuses pre-import snapshots (`createSnapshot`), staging, and `rollbackOnError` (enabled by default). Write failures trigger reverse compensation and report `ok: false` (never reporting partial success as full success). **Does not guarantee** cross-filesystem atomic transactions or power-loss crash recovery.
- **Residual risks (explicitly disclosed)**: A classic TOCTOU window remains between `lstat`/`realpath` checks and subsequent `open`/`write` calls; non-symlink platform reparse points (such as some cloud-storage placeholders) fall back to `realpath` boundary checks if not flagged by `lstat`.

### 5.13 Forbidden `$DSH_HOME` claims (protocol v2+)

Plugin declarations (`dsh.dataDirs`) must not claim the host control plane, reference consumer control-plane and reserved directories, or noise entries under `$DSH_HOME`.
Matching is segment-aware and case-insensitive (case-folding also folds `.`/`..` before comparison so Windows case-insensitive filesystems cannot bypass it).
A hit drops the whole area with `reserved-dsh-path` — the same predicate is used by export, offline collection, import whitelisting, and offline validators:

- **Host/control-plane files**: `settings.yaml`, `cordis.patch.yml`, `AGENTS.md`, `.credentials.yaml`;
- **Host/control-plane directories**: `profiles`, `sessions`, `credentials`, `storages`, `attachments`, `skills`, `.agent-presets`;
- **Reference consumer control-plane and reserved directories**: `dsh-config-manager` (including its internal `snapshots` / `transactions` / `locks` / `safe-mode` / `recovery-history` / `migration-history` / `vault` / `sync` subdirectories), `sync`, `market`, `exports`, `plugin-data`;
- **Structural noise**: `node_modules`, `.git`, `cache`, `logs`, `tmp`, `.tmp`.

Rules:

1. Prefixes match on full segment boundaries: `storages` and everything under it are forbidden, while `storages-extra` is not; the same applies to `profiles-notes`.
2. Only plugin declarations are restricted: built-in sources (such as `dsh-storages` and ds-bot's `bot`) and the reserved root `plugin-data/<pkg>` may still claim their own paths. Other paths claimed by built-ins continue to be handled by built-in precedence shadowing (§5.9).
3. `osHome` declarations are subject to the same rule: when `$DSH_HOME` is nested inside the user home (the default `$DSH_HOME=~/.dsh`), declaring `.dsh/profiles` physically targets `$DSH_HOME/profiles`; runtime maps and rejects it, and offline collection/import whitelisting use the same rule.
4. When `env` / `resolve` dynamically resolves to a forbidden path, the final `(root, relPath)` is checked again after position resolution; the area is dropped with a diagnostic, never written or bundled.
5. Sensitive-file predicates (`.credentials.yaml` / `credentials*` / `secrets.*` / `.env*` / token shapes / private keys) and the `isReservedInternalRel` gate remain unchanged as independent defenses; forbidden claims do not replace them.
6. Import side: `@$/...` bundle paths must match the target machine's local declaration or built-in whitelist by exact `(root, rel)`. Even a mis-declared forbidden path is filtered out before joining the whitelist; unknown/unauthorized paths are rejected item by item with zero bytes written.

## 6. Glossary

| Term | Meaning |
|---|---|
| User home / home | Current user's home directory (`C:/Users/<you>` on Windows, `/Users/<you>` on macOS) |
| DSH home | DSH's own data directory (`$DSH_HOME`); v2 declarations can use `root: "dshHome"` to address plugin directories inside it, while `path` still must not start with `@$/` (`@$/` is only bundle/internal identity encoding) |
| Area | One element of `dataDirs`, describing one directory |
| `id` | Stable area identifier used for selection anchoring across path relocations |
| Root | Path base: user home (`osHome`), DSH home (`dshHome`, v2 declarations), or `absolute`; `@$` is the bundle/identity marker for `dshHome` |
| Hard exclusion | Files matched by `exclude` never enter the bundle and cannot be restored by `include` |
| Parent-child deduction | Subtrees owned by child areas are automatically carved out of their parent area |
| `config` / `assets` / `cache` | The three `role` values controlling section routing and default inclusion |

## 7. Protocol Feature Tiers and Reference Consumer Matrix

> **Capability labels**: This section strictly distinguishes **Stable** (normatively defined and supported in the reference consumer), **Limited** (defined with explicit operational bounds), and **Future** (deferred and not part of the current wire versions); §8 lists the deferred capabilities.
>
> **Normative rule**: Consumers that do not implement an optional or higher-version capability **must** fail closed (skip the affected area and emit a structured diagnostic) rather than falling back to a default path or silently collecting unauthorized data.
>
> **Informative (Reference Consumer Note — `dsh-config-manager`)**: Status notes below reflect the reference implementation (`dsh-config-manager@v0.18.1`); see [`docs/implementing.md`](./docs/implementing.md) for implementing these capabilities in other tools.

| Capability | Status | Notes & Limitations |
|---|---|---|
| Basic area declarations (`path` / `role` / `label` / `id` / `required`, plus v2 `root`) | **Stable** | Safe relative paths inside the chosen root (`osHome` by default; v2 may choose `dshHome`) |
| Unified `backup` default (`cache` → `skip`, others → `take`, explicit override) | **Stable** | `cache + take` routes to `pluginAssets` |
| Parent-child ownership deduction (`children`) | **Stable** | Fixed v1 semantic (cannot be turned off); deducts `config`/`assets`/`cache`/`backup: "skip"`; up to 5 nesting levels with scan-time pruning |
| Non-parent-child overlap protection (across all sections) | **Stable** | Covers identical paths, unlinked nesting, symlink realpath overlaps, and unverifiable errors; skips with `overlap.conflict` |
| `include` / `exclude` (`*` and `**`) | **Stable** | Does not support `?`, `[...]`, `{a,b}`, or `!` |
| `env` / `resolve` dynamic paths (inside home) | **Stable** | Invalid `env` emits `position.env-invalid` and skips; `resolve` reads 1 regular file ≤ 64 KiB, 1 top-level key |
| Scan & restore link/junction protection + restore target-conflict blocking | **Stable** | Does not follow directory links/junctions; classic TOCTOU window remains |
| Protocol versioning (`dsh.dataDirsVersion = 1 / 2 / 3`) & `DataDirDiagnostic` | **Stable** | Omitted defaults to `1`; 2 adds `root`; 3 adds `resolve.fromSetting` and `consistency`; unknown versions rejected with `unsupported-protocol-version`; higher-version fields in lower versions report version-gating error codes |
| `root: "dshHome"` declarations (protocol v2+) | **Stable** | Isomorphic with built-in `dshHome` areas: bundle ref `@$/...`, unit key `@$...`, restore against target `$DSH_HOME`; forbidden claims report `reserved-dsh-path` |
| `env` / `resolve` containment classification (protocol v2+) | **Stable** | Inside `$DSH_HOME` ⇒ `dshHome`; else inside user home ⇒ `osHome`; outside both ⇒ `absolute`; coinciding roots pick `dshHome`; v1 keeps the old rule |
| `resolve.fromSetting` host-proxied setting lookup (protocol v3) | **Stable** | Scoped strictly to the declaring plugin's own setting namespace; blocks `__proto__` / `constructor` / `prototype`; mutually exclusive with `from`/`key` |
| `consistency: "sqlite-wal"` snapshot consistency (protocol v3) | **Stable** | Export captures `.sqlite` / `.sqlite3` / `.db` via online consistent snapshot and skips bare `-wal`/`-shm`; restore cleans stale `-wal`/`-shm` sidecars |
| Offline validation (dual Schemas / reference consumer offline validators) | **Stable** | Strictly validates declaration compliance; does not replace runtime FS safety |
| `allowOutsideHome` outside-home absolute paths | **Stable** | Per-area confined absolute-path channel supports export, restore, snapshot, and rollback; refuses forbidden paths/symlink roots and cross-machine mismatches (safely skipped on older hosts) |
| Restore rollback protection | **Limited** | Reuses pre-import snapshots and `rollbackOnError`; no cross-FS atomic transactions or crash recovery |

## 8. Deferred Capabilities

The following advanced capabilities are explicitly **out of scope for the current wire versions (v1–v3)**:

1. General multi-layer cross-package/cross-root ownership graph engine — **Future**.
2. Automatic priority arbitration and cross-plugin ownership convergence — **Future**.
3. Full TOCTOU protection framework (`openat` / `O_NOFOLLOW` handle pinning) — **Future**.
4. Hard-link preservation and restoration — **Future**.
5. Full file permissions, ACL, and extended attributes (`xattr`) migration — **Future**.
6. Cross-filesystem atomic transaction system — **Future**.
7. Power-loss and full crash recovery system — **Future**.
8. Automatic resolution of all case-sensitivity conflicts across filesystems — **Future**.
9. Large-scale change detection and incremental scanning — **Future**.
10. Automatic multi-version protocol migration framework — **Future**.
11. Third-party protocol certification or registry — **Future**.
12. Distributed backup and multi-remote coordination — **Future**.
