# dsh-data-dirs

[![npm version](https://img.shields.io/npm/v/dsh-data-dirs?label=npm)](https://www.npmjs.com/package/dsh-data-dirs)
[![CI](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml/badge.svg)](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

**An independent open protocol for declaring DeepSeek Harness (DSH) plugin data directories in `package.json`.**

**English** · [简体中文](README.zh-CN.md)

Package release **`v1.2.0`** (SemVer) · Wire protocol **`dsh.dataDirsVersion`**: `1`, `2`, `3` (strictly decoupled; see [Compatibility Policy](./docs/compatibility.md)).

## Why dsh-data-dirs?

DSH plugins store configs, media libraries, and caches outside their install directory (for example under `~/.<plugin>/`, `$DSH_HOME/<plugin>/`, or user-chosen folders). Without a standard declaration, backup, migration, and sync tools must guess or hardcode per-plugin paths.

`dsh-data-dirs` provides a tool-independent metadata contract, Draft 2020-12 JSON Schemas, a zero-dependency offline CLI validator, and a language-agnostic conformance suite.

## How It Works

```mermaid
flowchart LR
  P["Plugin package.json<br/>dsh.dataDirs (v1 / v2 / v3)"] --> V["Offline Validator / CI<br/>Schema + Static Rules"]
  P --> T["Compatible Tools<br/>Backup · Migration · Sync"]
  T --> D["Safe Data Discovery"]
```

> Declaring a directory **never** grants write access, triggers silent auto-backup, or authorizes network upload. Consumers must enforce all runtime defenses in [Security Model](./docs/security.md).

## Quick Start

Add `dsh.dataDirs` to your plugin's `package.json` (no runtime dependency required):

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
        "exclude": ["*credential*", "*.log", "cache"]
      }
    ]
  }
}
```

Validate offline with Node.js `>= 20`:

```bash
npx dsh-data-dirs validate
```

For wire `v2` (`root: "dshHome"`), `v3` (`resolve.fromSetting`, `consistency: "sqlite-wal"`), CI `--strict` flags, and programmatic API usage, see the [Plugin Developer Guide](./docs/plugin-guide.md) and [`examples/`](./examples/README.md).

## Compatible Plugins

<!-- REGISTRY:START -->
> Static validation checks `package.json` syntax and static protocol rules only. It does **not** certify end-to-end backup, restore, or runtime safety testing.

| Plugin | Repository | Protocol | Areas | Status |
|---|---|---|---:|---|
| `@dickpy/dsh-imagegen` | [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | `v2` | 10 | Static Verified |
| `dsh-plugin-wallpaper-engine` | [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `v1` | 11 | Static Verified |
| `dsh-warp-prism` | [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `v1` | 1 | Static Verified |
| `dsh-mnemon` | [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `v1` | 5 | Static Verified |
| `dsh-pet` | [`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet) | `v2` | 1 | Static Verified |
| `dsh-mobile` | [`saya-ch/dsh-mobile`](https://github.com/saya-ch/dsh-mobile) | `v2` | 1 | Static Verified |
| `@modusensus/dsh-mneme` | [`slow-stack/mneme`](https://github.com/slow-stack/mneme) | `v3` | 7 | Static Verified |
| `dsh-computer-use-win` | [`Yu-tao-Li/dsh-computer-use-win`](https://github.com/Yu-tao-Li/dsh-computer-use-win) | `v2` | 2 | Static Verified |

**8** statically verified plugin(s); see full list and evidence in [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md).
<!-- REGISTRY:END -->

## Documentation

| Document | Audience & Purpose |
|---|---|
| [Specification (`SPECIFICATION.md`)](./SPECIFICATION.md) | Normative canonical protocol rules and diagnostic codes |
| [Plugin Developer Guide](./docs/plugin-guide.md) | Step-by-step guide for declaring, validating, and registering plugins |
| [Tool Implementing Guide](./docs/implementing.md) | Implementing `dsh.dataDirs` in backup, migration, and sync tools |
| [Security Model](./docs/security.md) | Threat model, forbidden paths, link refusal, and TOCTOU notes |
| [Compatibility & Versioning](./docs/compatibility.md) | Decoupled versions, unknown-field rules, and strict API contract |
| [FAQ](./docs/faq.md) | Common questions for plugin authors and tool implementers |
| [Examples](./examples/README.md) & [Conformance Suite](./conformance/README.md) | Validated `v1`/`v2`/`v3` samples and language-agnostic vectors |

## Related Projects

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) is Reference Consumer Implementation #1, supporting wire versions `1`, `2`, and `3`. `dsh-data-dirs` is governed independently: any discrepancy between a consumer and this repository is resolved in favor of [`SPECIFICATION.md`](./SPECIFICATION.md) and [`conformance/`](./conformance/README.md) per [`GOVERNANCE.md`](./GOVERNANCE.md).

## Contributing & License

- **Adopt & register a plugin**: Validate with `npx dsh-data-dirs validate` and open a PR per [`CONTRIBUTING.md`](./CONTRIBUTING.md).
- **Contribute vectors or fixes**: Run `npm ci && npm test` locally before submitting a PR.
- **Propose protocol changes**: Open a GitHub Issue titled `[RFC] <title>` per [`GOVERNANCE.md`](./GOVERNANCE.md).

[MIT](./LICENSE) © 2026 xiajiajun516
