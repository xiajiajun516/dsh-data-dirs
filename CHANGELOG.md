# Changelog

All notable changes to the `dsh-data-dirs` specification repository will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this repository adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) **decoupled** from the wire protocol field `dsh.dataDirsVersion`.

Every release entry explicitly states: `Protocol impact: none | schema-clarification | new dataDirsVersion N`.

## [Unreleased]

- **Protocol impact**: `none` (wire `dsh.dataDirsVersion` remains `[1, 2, 3]`; no wire semantics changed).

### Fixed

- Removed duplicate `DataDirAreaV3` and `ChildDataDirAreaV3` definitions in `schema/dsh-object.schema.json` (RFC 8259 compliance for strict JSON parsers).
- Aligned `SPECIFICATION.md` and `SPECIFICATION.zh-CN.md` with wire `v3` across intro, §1, §2.0, §4, §5.1, §5.11, and §7; added missing diagnostic codes in §5.11; cleaned residual consumer-specific wording in §5.11 and §5.13; fixed Chinese typo (`两权重合` → `两根重合`).
- Tightened `RelativeHomePath` in both JSON Schemas and `normalizeDeclaredRel()` in `src/validator.mjs` to consistently reject whitespace-only and leading/trailing-whitespace paths while preserving internal spaces.

### Changed

- Unified strict-mode `ok` contract across the programmatic API (`validateDshObject` / `validateManifest` with `{ strict: true }`) and CLI (`--strict`): warnings now cause `ok: false` in both surfaces. Default non-strict mode remains unchanged (`ok` reflects errors only). See `docs/compatibility.md` §5.
- Updated `src/validator.mjs` to use `Object.hasOwn()` for manifest/area/resolve property checks.
- **Docs**: Clarified in `SPECIFICATION.md` / `SPECIFICATION.zh-CN.md` §2.5 and both plugin guides that `children` should only split areas with an independent select/export/restore lifecycle, and that mutually dependent configuration-and-asset sets should be declared as a single area. Added a `node:assert/strict` example for `validateManifest` and the path-pinning caveat to both plugin guides (no wire semantics changed).
- **Docs**: Unified bilingual navigation and terminology; simplified the specification header and §3 combination matrix; added tables of contents, grouped diagnostic codes, one-sentence-per-line prose, and a text summary of the README diagram; consolidated Registry Sync details into [`docs/registry-automation.md`](./docs/registry-automation.md) / [`docs/registry-automation.zh-CN.md`](./docs/registry-automation.zh-CN.md); and added `markdownlint-cli2` with an `npm run lint:md` check (no wire semantics changed).

### Added

- Strict RFC 8259 duplicate JSON key scanner (`findDuplicateJsonKeys`) in `conformance/run-schema-suite.mjs`, enforced on all `schema/*.json` and `conformance/**/*.json` files.
- Derived `id` uniqueness check (`duplicate-id`) in `src/validator.mjs` alongside explicit `id` uniqueness.
- CLI input size limit defaulting to 1 MiB with configurable `--max-bytes <1..16777216>` (rejecting oversized files with exit code `2` and error code `file-too-large`).
- Positive and negative conformance vectors and unit tests covering whitespace paths, derived `id` uniqueness, strict API parity, `--max-bytes` / `file-too-large`, and duplicate JSON key detection.

## [1.2.0] - 2026-12-27

- **Protocol impact**: `new dataDirsVersion 3` (wire `dsh.dataDirsVersion` supports `[1, 2, 3]`; `1` and `2` remain unchanged).

### Added

- Wire protocol `v3` (`dsh.dataDirsVersion: 3`):
  - `resolve.fromSetting`: host-proxied plugin setting key lookup (`1..64` char key or restricted dot-path, strictly scoped to the declaring plugin's own namespace, mutually exclusive with `from`/`key`).
  - `consistency`: `"default" | "sqlite-wal"` for online consistent SQLite snapshots during export and stale `-wal`/`-shm` cleanup on restore.
- CLI `--strict` credential exclusion heuristic (`declaration.missing-sensitive-exclude`) for directory-level `role: "config"` areas without an `include` whitelist.
- `examples/v3/full-coverage-v3.json` and v3 conformance vectors across `01-schema`, `02-static-semantics`, and `03-resolution-and-safety`.
- Automated version/protocol consistency check in `conformance/run-schema-suite.mjs`.

## [1.1.1] - 2026-12-27

- **Protocol impact**: `none` (wire `dsh.dataDirsVersion` remains `[1, 2]`).

### Changed

- Published via GitHub Actions OIDC Trusted Publishing with npm provenance attestation (`--provenance`) and attached release tarball.

## [1.1.0] - 2026-12-27

- **Protocol impact**: `none` (wire `dsh.dataDirsVersion` remains `[1, 2]`; no schema semantics changed).

### Added

- Zero-runtime-dependency offline validator core (`src/validator.mjs`, `src/index.mjs`) with TypeScript declarations (`types/index.d.ts`), implementing both Layer 1 structural validation and Layer 2 static semantics (`id` uniqueness, nesting depth ≤ 5, parent literal `exclude` conflicts, `@$` reserved prefix, direct absolute path refusal, `$DSH_HOME` forbidden control-plane claims, and per-package 100-area cap).
- Standalone npm CLI binary `bin/dsh-data-dirs.mjs` (`npx dsh-data-dirs validate [file] [--json] [--strict] [--dsh-only]`) with exit codes `0` (valid), `1` (invalid / strict warning), and `2` (CLI / I/O / parse error).
- Subpath exports for `./schema/dsh-object.schema.json` and `./schema/data-dirs.schema.json`.
- CLI and API unit tests (`test/cli.test.mjs`).
- GitHub Actions release workflow (`.github/workflows/publish.yml`) supporting npm Trusted Publishing (OIDC) with optional `NPM_TOKEN` fallback, tag/CHANGELOG guards, and GitHub Release creation.

### Changed

- Conformance runner (`conformance/run-schema-suite.mjs`) now cross-checks Layer 1 (`01-schema/`) against the zero-dependency validator, executes all Layer 2 (`02-static-semantics/`) test cases directly, and validates `examples/` with zero warnings.
- CI workflow (`.github/workflows/ci.yml`) now also runs `npm pack --dry-run`.
- Removed `"private": true` from `package.json` to enable npm publishing.

## [1.0.0] - 2026-12-25

- **Protocol impact**: `none` (initial standalone extraction from `xiajiajun516/dsh-config-manager@5eaac9b2` / `v0.18.0`; wire `dsh.dataDirsVersion` remains `[1, 2]`).

### Added

- Canonical English specification [`SPECIFICATION.md`](./SPECIFICATION.md) and official synchronized Chinese translation [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md), clearly separating normative protocol rules from consumer-specific reference notes.
- Dual Draft 2020-12 JSON Schemas under `schema/`:
  - `schema/data-dirs.schema.json` (array schema, compatible with the prior single-schema shape).
  - `schema/dsh-object.schema.json` (`dsh` object schema enforcing `dataDirsVersion` ↔ `root` linkage via `if/then/else` while allowing sibling keys such as `bundle` and `client`).
- Language-agnostic three-layer conformance test suite under `conformance/` (`suite.schema.json`, `01-schema/`, `02-static-semantics/`, `03-resolution-and-safety/`, `run-schema-suite.mjs`).
- Validated declaration examples under `examples/v1/` and `examples/v2/` (including `full-coverage.json` covering all 13 fields and 17 areas).
- Governance, security, compatibility, implementation, history, and ecosystem registry documentation (`GOVERNANCE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/security.md`, `docs/compatibility.md`, `docs/implementing.md`, `docs/history.md`, `ecosystem/compatible-plugins.md`).
- GitHub Actions CI workflow validating schemas, conformance suites, examples, and relative Markdown links.

### Changed

- **Schema `$id` namespace**: updated from the deprecated non-owned URI `https://dsh.deepseek.com/schemas/plugin-data-declaration.schema.json` to repository-owned stable HTTPS URIs:
  - `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/data-dirs.schema.json`
  - `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/dsh-object.schema.json`
  The legacy URI is preserved as a deprecated alias note in [`docs/compatibility.md`](./docs/compatibility.md).
- **Removed consumer-specific direct absolute path note**: removed the contradictory `customData` / "Direct absolute paths (v2)" header note imported from `dsh-config-manager@v0.18.0`. Public `dsh.dataDirs` `path` values are strictly relative in both v1 and v2; `allowOutsideHome: true` remains normative when used with `env`/`resolve` and `id`.
- **Versioning**: repository SemVer (`v1.0.0`) is formally decoupled from wire `dsh.dataDirsVersion` (`1` and `2`).
