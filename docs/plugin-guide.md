# Plugin Developer Guide

**English** · [简体中文](./plugin-guide.zh-CN.md)

This task-oriented guide walks plugin authors through declaring `dsh.dataDirs` in `package.json`, validating declarations offline, and registering plugins.
For normative rules, field details, and the full `$DSH_HOME` reserved list, see [`SPECIFICATION.md`](../SPECIFICATION.md).

## 1. Choosing a Wire Protocol Version

Set `dsh.dataDirsVersion` inside your `package.json`'s `dsh` object (do **not** use this repository's npm SemVer such as `1.2.0`):

| Wire Version | Choose When | Key Capability |
|---|---|---|
| `1` *(or omitted)* | Data lives under OS user home (`~/.<plugin>` or `AppData/...`) | Relative paths, `role`, `backup`, `id`, `children`, `env`, `resolve.from`, `allowOutsideHome` |
| `2` | Data lives under `$DSH_HOME/<plugin>` | Adds `root: "osHome" \| "dshHome"` and v2+ containment classification |
| `3` | User path is stored in DSH host plugin settings or area contains WAL-mode SQLite DBs | Adds `resolve.fromSetting` and `consistency: "sqlite-wal"` |

## 2. Declaring Data Directories in `package.json`

No runtime dependency is required.
Start with the smallest declaration that matches your layout:

### 2.1 Minimal v1 (OS User Home)

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 1,
    "dataDirs": [
      {
        "path": ".my-dsh-plugin",
        "id": "main",
        "role": "config",
        "label": { "en": "Plugin Config", "zh": "插件配置" },
        "exclude": ["*credential*", "*.log", "cache"]
      }
    ]
  }
}
```

### 2.2 Wire v2 (`$DSH_HOME` Root)

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 2,
    "dataDirs": [
      {
        "path": "my-dsh-plugin",
        "root": "dshHome",
        "id": "main",
        "role": "config",
        "exclude": ["*credential*", "*.log"]
      }
    ]
  }
}
```

### 2.3 Wire v3 (`resolve.fromSetting` and `consistency: "sqlite-wal"`)

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 3,
    "dataDirs": [
      {
        "path": "memory",
        "root": "dshHome",
        "id": "memory-db",
        "role": "assets",
        "resolve": { "fromSetting": "memoryDir" },
        "consistency": "sqlite-wal",
        "allowOutsideHome": true
      }
    ]
  }
}
```

Explore validated examples in [`examples/README.md`](../examples/README.md), including nested `children`, `env` overrides, and full v2/v3 coverage.

**Keep mutually dependent data in one area**: `children` are independently selectable and restorable.
If a configuration file references asset files and both must travel together (for example, state whose garbage collector deletes unreferenced assets), do not split them into parent/child areas; declare the directory as a single area so a partial restore cannot leave dangling references.
Reserve `children` for subdirectories with a genuinely independent backup/restore lifecycle.

## 3. Validating Locally and in CI

Run the zero-dependency offline CLI (Node.js `>= 20`):

```bash
# Validate ./package.json
npx dsh-data-dirs validate

# Strict CI mode with machine-readable JSON output
npx dsh-data-dirs validate path/to/package.json --strict --json

# Validate a standalone "dsh" object file
npx dsh-data-dirs validate examples/v3/full-coverage-v3.json --dsh-only

# Override default 1 MiB input size limit (1..16777216 bytes)
npx dsh-data-dirs validate path/to/package.json --max-bytes 2097152
```

| Exit Code | Meaning |
|:---:|---|
| `0` | Valid declaration |
| `1` | Invalid declaration (or warnings present when `--strict` is enabled) |
| `2` | CLI argument, file I/O, `file-too-large`, or JSON parse error |

For JavaScript/TypeScript tooling or tests:

```bash
npm install -D dsh-data-dirs
```

```js
import { validateManifest } from 'dsh-data-dirs';
import manifest from './package.json' with { type: 'json' };

const result = validateManifest(manifest, { strict: true });
if (!result.ok) {
  console.error(result.diagnostics);
  process.exit(1);
}
```

For unit tests, assert on the result directly:

```js
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { validateManifest } from 'dsh-data-dirs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')); // point at the manifest being declared
const result = validateManifest(pkg, { strict: true });
assert.ok(result.ok, result.diagnostics.map(d => d.message).join('\n'));
```

`validateManifest` validates the declaration only; it does not know how your plugin resolves directories at runtime.
Keep a separate test pinning `dataDirs[].path` to your runtime path logic (for example, `dataDirForProfile()`).

## 4. Security Self-Check Before Release

- Keep every `path` strictly relative POSIX (no leading `/`, `~`, `..`, backslashes, trailing `/`, leading/trailing spaces, or `@$`).
- Exclude credentials, tokens, keys, and rebuildable caches (or declare cache subdirectories as `role: "cache"` inside `children`).
- When using `allowOutsideHome: true` with `env` or `resolve`, always provide a stable `id`.
- Avoid claiming reserved `$DSH_HOME` control-plane or noise paths (see [`SPECIFICATION.md`](../SPECIFICATION.md) §5.13).
- Review the full threat model in the [Security Model](./security.md).

## 5. Submitting Your Plugin to the Ecosystem Registry

Once a release or commit containing a valid declaration is public, open the [Plugin submission](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) issue form with the repository, manifest path, `dataDirsVersion`, evidence links (merged PR or commit, release tag or npm version, verification date), and the requested confirmations.
Keep the declaration and evidence free of secrets, credentials, and personal data; [`CONTRIBUTING.md`](../CONTRIBUTING.md) describes the full contribution rules.

Accepted plugins enter the registry through the discovery sources configured for the `Registry Sync` workflow; only repositories whose manifest actually declares `dsh.dataDirs` are added.
The workflow regenerates the registry files and opens a single pull request, which a maintainer merges manually after the required `validate` CI check passes.
Do **not** hand-edit `registry/plugins.json`, `ecosystem/compatible-plugins.md`, `ecosystem/compatible-plugins.zh-CN.md`, or the `REGISTRY` blocks in the READMEs.
See [Registry Automation](./registry-automation.md) for candidate sources, schedule, token behavior, and scan limits.

> Static validation confirms only that your `package.json` declaration follows protocol syntax and static rules.
> It does **not** certify end-to-end backup, restore, or runtime safety behavior.

---

[← Back to Documentation](../README.md)
