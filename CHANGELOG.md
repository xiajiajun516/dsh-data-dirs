# Changelog

All notable changes to the `dsh-data-dirs` specification repository will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this repository adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) **decoupled** from the wire protocol field `dsh.dataDirsVersion`.

Every release entry explicitly states: `Protocol impact: none | schema-clarification | new dataDirsVersion N`.

## [Unreleased]

- Pending finalization of `v1.0.0` after cross-repository verification with `dsh-config-manager`.

## [1.0.0-rc.1] - 2026-12-25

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
- **Versioning**: repository SemVer (`v1.0.0-rc.1`) is formally decoupled from wire `dsh.dataDirsVersion` (`1` and `2`).
