# `dsh-data-dirs`

> **English** | [中文](./README.zh-CN.md)

The canonical, tool-independent specification, JSON Schemas, and language-agnostic conformance test suite for the **`dsh.dataDirs`** plugin data directory declaration protocol used in the DeepSeek Harness (DSH) ecosystem.

## Versioning (Strictly Decoupled)

| Track | Current Value | Meaning |
|---|---|---|
| **Specification Release (Repo SemVer)** | `v1.1.1` | Git tag version for this repository's spec, schemas, CLI, and conformance suite |
| **Wire Protocol (`dsh.dataDirsVersion`)** | `1`, `2` | Integer written inside a plugin's `package.json` under `dsh` |

> Do **not** put this repository's SemVer tag into `dsh.dataDirsVersion`. Valid wire values are currently `1` (default when omitted) and `2` (adds `root: "osHome" | "dshHome"`). See [Compatibility Policy](./docs/compatibility.md).

## Three-Minute Quick Start (Plugin Authors)

Add `dsh.dataDirs` to your plugin's `package.json`:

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
        "label": { "zh": "插件配置", "en": "Plugin Config" },
        "exclude": ["*.log", "cache"]
      }
    ]
  }
}
```

Use [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) to validate the `dsh` object (including `dataDirsVersion` ↔ `root` linkage), or [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json) when validating only the `dataDirs` array.

## Offline CLI & Programmatic Validator

`dsh-data-dirs` ships a **zero-runtime-dependency** CLI covering both Layer 1 (JSON Schema structure & version linkage) and Layer 2 (static semantics, `$DSH_HOME` reserved paths, nesting depth, duplicate IDs, parent `exclude` conflicts, and area cap):

```bash
# Validate ./package.json
npx dsh-data-dirs validate

# Validate a specific plugin manifest with strict warnings and JSON output
npx dsh-data-dirs validate path/to/package.json --strict --json

# Validate a standalone "dsh" object file
npx dsh-data-dirs validate examples/v2/full-coverage.json --dsh-only
```

Exit codes: `0` valid, `1` invalid declaration (or warnings with `--strict`), `2` CLI argument / file I/O / JSON parse error.

Programmatic usage (ESM + TypeScript declarations):

```js
import { validateManifest, validateDshObject } from 'dsh-data-dirs';
import dshObjectSchema from 'dsh-data-dirs/schema/dsh-object.schema.json' with { type: 'json' };
```

## Security Invariants

1. **Declaring a directory ≠ granting file access**: consumers must enforce local allowlists and user confirmation on restore.
2. **Discovering a directory ≠ auto-collecting data**: consumers must not silently collect plugin data without user consent.
3. **Collecting data ≠ uploading data**: this protocol grants no sync, telemetry, or network permission.
4. **Passing JSON Schema ≠ safe**: every consumer must independently enforce forbidden paths, sensitive-file filters, symlink/junction refusal, and target fences.

See [Security Model](./docs/security.md) for full details.

## Repository Map

| Path | Description |
|---|---|
| [`SPECIFICATION.md`](./SPECIFICATION.md) | **Normative** protocol specification (English, canonical) |
| [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md) | Official synchronized Chinese translation |
| [`bin/dsh-data-dirs.mjs`](./bin/dsh-data-dirs.mjs) | Zero-dependency offline CLI validator (`npx dsh-data-dirs validate`) |
| [`src/`](./src/index.mjs) | Zero-dependency validator core (`validateManifest`, `validateDshObject`) |
| [`types/index.d.ts`](./types/index.d.ts) | TypeScript type declarations for programmatic API |
| [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) | Draft 2020-12 Schema for the `dsh` object (`dataDirsVersion` + `dataDirs`) |
| [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json) | Draft 2020-12 Schema for the `dataDirs` array |
| [`examples/`](./examples/README.md) | Validated v1 and v2 declaration examples |
| [`conformance/`](./conformance/README.md) | Language-agnostic conformance test suite (`01-schema`, `02-static-semantics`, `03-resolution-and-safety`) |
| [`docs/security.md`](./docs/security.md) | Threat model, forbidden paths, cross-platform rules, and TOCTOU disclosure |
| [`docs/compatibility.md`](./docs/compatibility.md) | Decoupled versioning, compatibility policy, unknown-field rules, legacy `$id` alias |
| [`docs/implementing.md`](./docs/implementing.md) | Guide for backup, migration, and sync tools implementing `dsh.dataDirs` |
| [`docs/history.md`](./docs/history.md) | Protocol evolution history and provenance links to `dsh-config-manager` |
| [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md) | Public registry of plugins with verifiable adoption evidence |
| [`GOVERNANCE.md`](./GOVERNANCE.md) | RFC process, lifecycle, release policy, security disclosure, dispute resolution |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | How to contribute edits, conformance vectors, plugin registrations, or RFCs |
| [`SECURITY.md`](./SECURITY.md) | Vulnerability reporting channel |
| [`CHANGELOG.md`](./CHANGELOG.md) | Repository release changelog |

## Local Verification

```bash
npm ci
npm test
```

`npm test` compiles both JSON Schemas and the conformance meta-schema with Ajv (Draft 2020-12), cross-checks Layer 1 (`01-schema/`) against the zero-dependency validator, executes Layer 2 (`02-static-semantics/`) and `examples/`, runs CLI tests (`test/cli.test.mjs`), and checks relative Markdown links.

## Reference Consumer

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) is **Reference Consumer Implementation #1** of this protocol. Discrepancies between any consumer implementation and this repository are resolved in favor of `SPECIFICATION.md` and `conformance/` (see [`GOVERNANCE.md`](./GOVERNANCE.md)).

## License

[MIT](./LICENSE) © 2026 xiajiajun516
