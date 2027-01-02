# dsh-data-dirs

[![npm version](https://img.shields.io/npm/v/dsh-data-dirs?label=npm)](https://www.npmjs.com/package/dsh-data-dirs) [![CI](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml/badge.svg)](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

**An independent open protocol for declaring DeepSeek Harness (DSH) plugin data directories in `package.json`.**

**English** · [简体中文](README.zh-CN.md)

Repository release **`v1.2.0`** (SemVer) · Wire protocol **`dsh.dataDirsVersion`**: `1`, `2`, `3` (strictly decoupled; see [Compatibility Policy](./docs/compatibility.md)).

## Why dsh-data-dirs?

DSH plugins store configs, media libraries, and caches outside their install directory (for example under `~/.<plugin>/`, `$DSH_HOME/<plugin>/`, or user-chosen folders).
Without a standard declaration, backup, migration, and sync tools must guess or hardcode per-plugin paths.

`dsh-data-dirs` provides a tool-independent metadata contract, Draft 2020-12 JSON Schemas, a zero-dependency offline CLI validator, and a language-agnostic conformance suite.

## How It Works

```mermaid
flowchart LR
  P["Plugin package.json<br/>dsh.dataDirs (v1 / v2 / v3)"] --> V["Offline Validator / CI<br/>Schema + Static Rules"]
  P --> T["Compatible Tools<br/>Backup · Migration · Sync"]
  T --> D["Safe Data Discovery"]
```

In short: a plugin declares `dsh.dataDirs` in its `package.json`; an offline validator or CI checks it against the schema and static rules; compatible backup, migration, and sync tools can then discover the declared data directories safely.

> Declaring a directory **never** grants write access, triggers silent auto-backup, or authorizes network upload.
> Consumers must enforce all runtime defenses in [Security Model](./docs/security.md).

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

The list below is rendered from [`registry/plugins.json`](./registry/plugins.json) by the `Registry Sync` workflow.
To get a plugin listed, open the [Plugin submission](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) issue form; never hand-edit generated files.

<!-- REGISTRY:START -->
> Static validation checks `package.json` syntax and static protocol rules only. It does **not** certify end-to-end backup, restore, or runtime safety testing.

| Plugin | Repository | Protocol | Areas | Status |
|---|---|---|---:|---|
| `@ash-qw/dsh-theme-prts` | [`ash-qw/dsh-theme-prts`](https://github.com/ash-qw/dsh-theme-prts) | `v2` | 3 | Static Verified |
| `dsh-auto-memory` | [`AskTheWay/dsh-auto-memory`](https://github.com/AskTheWay/dsh-auto-memory) | `v2` | 1 | Static Verified |
| `@dickpy/dsh-imagegen` | [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | `v2` | 10 | Static Verified |
| `dsh-plugin-wallpaper-engine` | [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `v1` | 11 | Static Verified |
| `@escapekarma49/dsh-memory-evolve` | [`EscapeKarma/dsh-memory-evolve`](https://github.com/EscapeKarma/dsh-memory-evolve) | `v3` | 1 | Static Verified |
| `@mengbot/mem` | [`EternalNight996/memory-eternal`](https://github.com/EternalNight996/memory-eternal) | `v3` | 7 | Static Verified |
| `sage-mem` | [`gezi-wen/sage-mem`](https://github.com/gezi-wen/sage-mem) | `v2` | 2 | Static Verified |
| `dsh-background-by-model` | [`HarmlessFunny/dsh-background-by-model`](https://github.com/HarmlessFunny/dsh-background-by-model) | `v2` | 2 | Static Verified |
| `@iasiv5/dsh-skins` | [`iasiv5/dsh-skins`](https://github.com/iasiv5/dsh-skins) | `v2` | 2 | Static Verified |
| `dsh-warp-prism` | [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `v1` | 1 | Static Verified |
| `dsh-plastic-memory` | [`KKL08/dsh-plastic-memory`](https://github.com/KKL08/dsh-plastic-memory) | `v1` | 1 | Static Verified |
| `dsh-memory-palace` | [`lovezi0/dsh-memory-palace`](https://github.com/lovezi0/dsh-memory-palace) | `v2` | 1 | Static Verified |
| `dsh-whale-widget` | [`MeteorNOX/DeepSeek-Balance-Whale-Widget`](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget) | `v2` | 12 | Static Verified |
| `dsh-mnemon` | [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `v1` | 5 | Static Verified |
| `dsh-pet` | [`PC2005-cloud/dsh-pet`](https://github.com/PC2005-cloud/dsh-pet) | `v2` | 1 | Static Verified |
| `@q253595422/dsh-imagegen-video` | [`q253595422/dsh-imagegen-video`](https://github.com/q253595422/dsh-imagegen-video) | `v3` | 14 | Static Verified |
| `dsh-mobile` | [`saya-ch/dsh-mobile`](https://github.com/saya-ch/dsh-mobile) | `v2` | 1 | Static Verified |
| `@modusensus/dsh-mneme` | [`slow-stack/mneme`](https://github.com/slow-stack/mneme) | `v3` | 7 | Static Verified |
| `dsh-minecraft-ui` | [`TFboy1/dsh-minecraft-ui`](https://github.com/TFboy1/dsh-minecraft-ui) | `v2` | 1 | Static Verified |
| `dsh-any-background` | [`Tkingxiao/dsh-any-background`](https://github.com/Tkingxiao/dsh-any-background) | `v2` | 1 | Static Verified |
| `dsh-computer-use-win` | [`Yu-tao-Li/dsh-computer-use-win`](https://github.com/Yu-tao-Li/dsh-computer-use-win) | `v2` | 2 | Static Verified |
| `dsh-zhuoer-theme` | [`zuoyunlai/dsh-zhuoer-theme`](https://github.com/zuoyunlai/dsh-zhuoer-theme) | `v2` | 3 | Static Verified |

**22** statically verified plugin(s); see full list and evidence in [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md).
<!-- REGISTRY:END -->

### How the Registry Is Maintained

- The `Registry Sync` workflow runs daily (`0 3 * * *` UTC) and on manual `workflow_dispatch`. It discovers candidate plugins from configured seeds, GitHub Code Search, and a bounded upstream-catalog sweep, then re-renders the compatibility lists and runs the full test suite.
- When data changes, it pushes the fixed `automation/registry-sync` branch and the GitHub App `dsh-data-dirs-registry-sync` creates or updates a single pull request. A maintainer merges that pull request **manually** after the required `validate` CI check passes — there is no auto-merge and no separate independent approval requirement (required approvals = 0).
- See [Registry Automation](./docs/registry-automation.md) for schedule details, token behavior, scan limits, and merge policy.
- Do not hand-edit the generated files: [`registry/plugins.json`](./registry/plugins.json), [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md), [`ecosystem/compatible-plugins.zh-CN.md`](./ecosystem/compatible-plugins.zh-CN.md), and the `REGISTRY` blocks in [`README.md`](./README.md) / [`README.zh-CN.md`](./README.zh-CN.md).

## Documentation

| Document | Audience & Purpose |
|---|---|
| [Specification (`SPECIFICATION.md`)](./SPECIFICATION.md) | Normative canonical protocol rules and diagnostic codes |
| [Plugin Developer Guide](./docs/plugin-guide.md) | Step-by-step guide for declaring, validating, and registering plugins |
| [Implementing `dsh.dataDirs` in Your Tool](./docs/implementing.md) | Guidance for backup, migration, sync, and audit tools |
| [Security Model](./docs/security.md) | Threat model, forbidden paths, link refusal, and TOCTOU notes |
| [Security Policy (`SECURITY.md`)](./SECURITY.md) | Vulnerability reporting and coordinated disclosure |
| [Compatibility & Versioning](./docs/compatibility.md) | Decoupled versions, unknown-field rules, and strict API contract |
| [Protocol Evolution & Provenance (`docs/history.md`)](./docs/history.md) | Milestones, origin commits, and release history |
| [FAQ](./docs/faq.md) | Common questions for plugin authors and tool implementers |
| [Registry Automation](./docs/registry-automation.md) | Discovery sources, schedule, merge policy, and generated files for the plugin registry |
| [Contributing](./CONTRIBUTING.md) & [Governance](./GOVERNANCE.md) | Community entry, registry automation flow, and maintenance process |
| [Examples](./examples/README.md) & [Conformance Suite](./conformance/README.md) | Validated `v1`/`v2`/`v3` samples and language-agnostic vectors |

## Related Projects

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) is Reference Consumer Implementation #1, supporting wire versions `1`, `2`, and `3`.
`dsh-data-dirs` is governed independently: any discrepancy between a consumer and this repository is resolved in favor of [`SPECIFICATION.md`](./SPECIFICATION.md) and [`conformance/`](./conformance/README.md) per [`GOVERNANCE.md`](./GOVERNANCE.md).

## Contributing & License

- **Adopt & register a plugin**: Validate with `npx dsh-data-dirs validate`, then open the [Plugin submission](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) form; a bot-maintained pull request is created or updated by `Registry Sync` and merged manually by a maintainer after `validate` passes. Do not hand-edit the generated registry files.
- **Contribute vectors, fixes, or docs**: Run `npm ci && npm test` locally, then open a PR following [`CONTRIBUTING.md`](./CONTRIBUTING.md) and the [PR template](./.github/PULL_REQUEST_TEMPLATE.md).
- **Propose protocol changes**: Open a GitHub Issue titled `[RFC] <title>` per [`GOVERNANCE.md`](./GOVERNANCE.md).
- **Merge policy**: Every change lands through a pull request that passes the required `validate` check and is merged manually by a maintainer; nothing auto-merges, and no separate independent approval is required (required approvals = 0).

[MIT](./LICENSE) © 2026 xiajiajun516
