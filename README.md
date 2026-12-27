# 📦 dsh-data-dirs

[![npm version](https://img.shields.io/npm/v/dsh-data-dirs?label=npm)](https://www.npmjs.com/package/dsh-data-dirs)
[![npm downloads](https://img.shields.io/npm/dm/dsh-data-dirs?label=downloads%2Fmonth)](https://www.npmjs.com/package/dsh-data-dirs)
[![CI](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml/badge.svg)](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/xiajiajun516/dsh-data-dirs?label=release)](https://github.com/xiajiajun516/dsh-data-dirs/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![JSON Schema](https://img.shields.io/badge/JSON%20Schema-Draft%202020--12-blueviolet)](./schema/dsh-object.schema.json)

**Declarative Plugin Data Directory Protocol for the DeepSeek Harness (DSH) Ecosystem.**

Canonical specification, Draft 2020-12 JSON Schemas, language-agnostic conformance test suite, and zero-dependency offline CLI validator for **`dsh.dataDirs`** — enabling backup, migration, and sync tools to safely discover plugin data without runtime coupling.

- 📜 **Canonical Spec** in normative English ([`SPECIFICATION.md`](./SPECIFICATION.md)) + synchronized Chinese ([`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md))
- 📐 **Dual JSON Schemas** for the full `dsh` object (`dataDirsVersion` ↔ `root` linkage) and standalone `dataDirs` array
- ⚡ **Zero-Dependency CLI** (`npx dsh-data-dirs validate`) covering structural + static semantic checks in CI or locally
- 🧪 **3-Layer Conformance Suite** (`65` test vectors) usable from Rust, Go, Python, TypeScript, or any language
- 🔒 **Security by Design** with strict relative paths, `$DSH_HOME` control-plane protection, and explicit user-consent boundaries

[English](README.md) · [简体中文](README.zh-CN.md)

---

## What is this? 🤔

DSH plugins store configs, media libraries, and caches across `~/.<plugin>/`, `~/.dsh/<plugin>/`, or `$DSH_HOME/<plugin>/`. Without a standard declaration, backup and migration tools have to hardcode brittle per-plugin paths. **`dsh.dataDirs` lets each plugin declare its own data layout as static metadata in `package.json`**:

```mermaid
flowchart LR
  P["Plugin package.json<br/>dsh.dataDirs (v1 / v2)"] --> CLI["npx dsh-data-dirs validate<br/>Schema + Static Semantics"]
  S["dsh-data-dirs<br/>Spec · Schemas · Conformance"] -.-> CLI
  P --> C1["dsh-config-manager<br/>Reference Consumer #1"]
  P --> C2["Other DSH Backup / Sync Tools"]
  S -.-> C1
  S -.-> C2
```

> ⚠️ **Security first**: declaring a directory **never** grants file write access, **never** triggers silent auto-backup, and **never** authorizes network upload. See [Security Invariants](#-security-invariants).

---

## ✨ Highlights

| Icon | Feature | In one line |
|:---:|---|---|
| 📜 | **Tool-Independent Spec** | Normative rules decoupled from any specific backup tool ([`SPECIFICATION.md`](./SPECIFICATION.md)) |
| 🔀 | **Decoupled Versioning** | Wire protocol (`1`, `2`, `3`) is strictly independent from repo SemVer (`v1.2.0`) |
| 📐 | **Dual Draft 2020-12 Schemas** | Validates full `dsh` object (`dataDirsVersion` ↔ `root`/`fromSetting`/`consistency`) or standalone `dataDirs` array |
| ⚡ | **Zero-Dependency CLI** | `npx dsh-data-dirs validate` runs offline with 0 runtime dependencies & CI `--strict`/`--json` modes |
| 🌳 | **Nested Areas & Deduction** | `children[]` up to 5 levels deep with automatic parent-child deduction to prevent double packaging |
| 🌍 | **Dynamic Paths (`env` / `resolve`)** | Supports env-var overrides and plugin config JSON lookup with `allowOutsideHome` + stable `id` |
| 🛡️ | **`$DSH_HOME` Control-Plane Guard** | Wire `v2` adds `root: "dshHome"` while blocking 22 reserved host paths case-insensitively |
| 🧪 | **Language-Agnostic Suite** | `65` vectors across Schema, Static Semantics, and Resolution & Safety for any language |

---

## 🔀 Versioning (Strictly Decoupled)

| Track | Current Value | Meaning |
|---|---|---|
| **Specification & Package (SemVer)** | `v1.2.0` | Git tag & npm release version for specs, schemas, CLI, and conformance suite |
| **Wire Protocol (`dsh.dataDirsVersion`)** | `1`, `2`, `3` | Integer written inside a plugin's `package.json` under `dsh` |

> ⚠️ Do **not** put this repository's SemVer tag (e.g. `1.2.0`) into `dsh.dataDirsVersion`. Valid wire values are **`1`** (default when omitted), **`2`** (adds `root: "osHome" | "dshHome"`), and **`3`** (adds `resolve.fromSetting` and `consistency: "default" | "sqlite-wal"`). See [Compatibility Policy](./docs/compatibility.md).

---

## 🚀 Quick Start (3 minutes)

### 1. Declare in `package.json`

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
        "label": { "zh": "插件配置", "en": "Plugin Config" },
        "exclude": ["*.log", "cache"]
      }
    ]
  }
}
```

Targeting `$DSH_HOME/<plugin>`? Use wire **`v2`** with `"root": "dshHome"` (see [`examples/v2/`](./examples/v2/dsh-home-root.json)):

```json
{
  "dsh": {
    "dataDirsVersion": 2,
    "dataDirs": [
      {
        "path": "my-dsh-plugin",
        "root": "dshHome",
        "id": "main",
        "role": "config"
      }
    ]
  }
}
```

### 2. Validate Offline with the CLI

Run directly with `npx` (Node.js `>= 20`, **zero runtime dependencies**):

```bash
# Validate ./package.json in the current directory
npx dsh-data-dirs validate

# CI strict mode with machine-readable JSON output
npx dsh-data-dirs validate path/to/package.json --strict --json

# Validate a standalone "dsh" object JSON file
npx dsh-data-dirs validate examples/v2/full-coverage.json --dsh-only
```

| Exit Code | Meaning |
|:---:|---|
| `0` | Valid declaration |
| `1` | Invalid declaration (or warnings present when `--strict` is set) |
| `2` | CLI argument, file read, or JSON parse error |

### 3. Programmatic API & Schemas (ESM + TypeScript)

```bash
npm install -D dsh-data-dirs
```

```js
import { validateManifest, validateDshObject } from 'dsh-data-dirs';
import dshObjectSchema from 'dsh-data-dirs/schema/dsh-object.schema.json' with { type: 'json' };
```

---

## 🔒 Security Invariants

| # | Invariant | Enforcement |
|:---:|---|---|
| **1** | **Declaring a directory ≠ granting file access** | Consumers must enforce local installed-plugin allowlists and user confirmation on restore |
| **2** | **Discovering a directory ≠ auto-collecting data** | Consumers must not silently collect plugin data without explicit user opt-in |
| **3** | **Collecting data ≠ uploading data** | This protocol grants no sync, telemetry, or network permission |
| **4** | **Passing JSON Schema ≠ safe** | Consumers must enforce forbidden paths, sensitive-file filters, symlink/junction refusal, and target fences |

See [Security Model](./docs/security.md) for the full threat model and cross-platform path rules.

---

## 🧪 Conformance & Local Development

```bash
npm ci
npm test
```

`npm test` runs the full repository verification pipeline:

| Layer / Check | Scope | Runner |
|---|---|---|
| [`conformance/01-schema/`](./conformance/01-schema/) | Full `dsh` object & `dataDirs` array structure (`31` cases) | Ajv (Draft 2020-12) + zero-dep cross-check |
| [`conformance/02-static-semantics/`](./conformance/02-static-semantics/) | ID uniqueness, depth ≤ 5, parent `exclude` conflicts, `$DSH_HOME` guards, 100-area cap (`22` cases) | Zero-dependency validator |
| [`conformance/03-resolution-and-safety/`](./conformance/03-resolution-and-safety/) | `env` / `resolve` precedence, pattern matching, overlaps, symlink/junction refusal (`12` cases) | Consumer test harnesses |
| CLI & Link Checks | `test/cli.test.mjs` (`9` tests), `examples/` (`5` files), and relative Markdown links | `node --test` + `run-schema-suite.mjs` |

---

## 🗺️ Repository Map

| Path | Description |
|---|---|
| [`SPECIFICATION.md`](./SPECIFICATION.md) | **Normative** protocol specification (English, canonical) |
| [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md) | Official synchronized Chinese translation |
| [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) | Draft 2020-12 Schema for the `dsh` object (`dataDirsVersion` + `dataDirs`) |
| [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json) | Draft 2020-12 Schema for the `dataDirs` array |
| [`bin/dsh-data-dirs.mjs`](./bin/dsh-data-dirs.mjs) | Zero-dependency offline CLI validator (`npx dsh-data-dirs validate`) |
| [`src/`](./src/index.mjs) | Zero-dependency validator core (`validateManifest`, `validateDshObject`) |
| [`types/index.d.ts`](./types/index.d.ts) | TypeScript type declarations for programmatic API |
| [`examples/`](./examples/README.md) | Validated v1 and v2 declaration examples |
| [`conformance/`](./conformance/README.md) | Language-agnostic 3-layer conformance test suite (`65` vectors) |
| [`docs/security.md`](./docs/security.md) | Threat model, forbidden paths, cross-platform rules, and TOCTOU disclosure |
| [`docs/compatibility.md`](./docs/compatibility.md) | Decoupled versioning, compatibility policy, unknown-field rules, legacy `$id` alias |
| [`docs/implementing.md`](./docs/implementing.md) | Guide for backup, migration, and sync tools implementing `dsh.dataDirs` |
| [`docs/history.md`](./docs/history.md) | Protocol evolution history and provenance links to `dsh-config-manager` |
| [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md) | Public registry of plugins with verifiable adoption evidence |
| [`GOVERNANCE.md`](./GOVERNANCE.md) | RFC process, lifecycle, release policy, security disclosure, dispute resolution |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | How to contribute edits, conformance vectors, plugin registrations, or RFCs |
| [`SECURITY.md`](./SECURITY.md) | Vulnerability reporting channel |
| [`CHANGELOG.md`](./CHANGELOG.md) | Repository release changelog |

---

## 🌐 Ecosystem & Contributing

- **Reference Consumer #1**: [`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) — discrepancies between any consumer and this repo are resolved in favor of [`SPECIFICATION.md`](./SPECIFICATION.md) and [`conformance/`](./conformance/README.md) (see [`GOVERNANCE.md`](./GOVERNANCE.md)).
- **Compatible Plugins**: See [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md) for released plugins (`dsh-wallpaper-engine`, `dsh-mnemon`, `dsh-warp-prism`) and how to register yours via PR.
- **Contributing**: See [`CONTRIBUTING.md`](./CONTRIBUTING.md) to submit conformance vectors, spec clarifications, or RFCs.

## 📄 License

[MIT](./LICENSE) © 2026 xiajiajun516
