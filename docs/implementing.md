# Implementing `dsh.dataDirs` in Your Tool

**English** · [简体中文](./implementing.zh-CN.md)

This guide is for maintainers of backup, migration, sync, or audit tools who want to support `dsh.dataDirs` independently of `dsh-config-manager`.

## 1. Three-Layer Implementation Architecture

1. **Static Schema Layer**: Validate each plugin's `package.json` `dsh` object against [`schema/dsh-object.schema.json`](../schema/dsh-object.schema.json) (or validate the `dataDirs` array fragment via [`schema/data-dirs.schema.json`](../schema/data-dirs.schema.json)).
2. **Offline Semantic Layer**: Enforce rules JSON Schema cannot express — tree-wide `id` uniqueness (explicit & derived), max nesting depth (`5`), `child-excluded-by-parent`, case-insensitive `$DSH_HOME` forbidden claims, per-package caps, and `DataDirDiagnostic` machine codes (see [`SPECIFICATION.md`](../SPECIFICATION.md) §5.11).
3. **Runtime Safety Layer**: Implement `env` → `resolve` → `path` position resolution (including v3 host-proxied `resolve.fromSetting` namespace isolation and `consistency: "sqlite-wal"` online snapshots/stale sidecar cleanup), forbidden-path refusal, symlink/junction protection, parent-child deduction & scan pruning, non-parent overlap detection, local allowlist enforcement on restore, and cross-machine mismatch refusal (see the [Security Model](./security.md)).

## 2. Verifying Conformance in Any Language

Use [`conformance/`](../conformance/README.md) — pure JSON suites validated by `conformance/suite.schema.json`:

- **`01-schema/`**: Run directly with any Draft 2020-12 JSON Schema library.
- **`02-static-semantics/`**: Feed `case.input` to your static validator and verify `offlineValid`, `validAreaCount`, and `diagnostics.requiredCodes`.
- **`03-resolution-and-safety/`**: Map `case.context` (`platform`, `osHome`, `dshHome`, `env`, `resolveFiles`, `virtualFs`) into a thin test adapter. Run `requiresFs: true` cases against real OS filesystems in integration tests.

## 3. Vendoring Recommendations for Consumers

Consumers that want offline, deterministic builds should:

1. Vendor **machine artifacts only** (`schema/*.json` and `conformance/`), locked to a specific immutable Git tag (do **not** vendor Markdown specs; link to the tagged release instead).
2. Track `repo`, `tag`, `commit`, `supportedProtocolVersions`, and per-file `sha256` hashes in a lockfile (e.g., `dsh-data-dirs.upstream.json`).
3. Update via explicit, manually reviewed Sync PRs whenever adopting a new upstream tag, running your conformance suite and SHA256 checks in CI.

## 4. Reference Consumer Implementation #1

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) is **Reference Consumer Implementation #1** of `dsh.dataDirs` (supporting wire versions `1`, `2`, and `3` as of `v0.18.1`).
Its implementation is a reference for consumers, **not** the protocol arbiter: any disagreement is resolved against [`SPECIFICATION.md`](../SPECIFICATION.md) and [`conformance/`](../conformance/README.md) per [`GOVERNANCE.md`](../GOVERNANCE.md).

### Note on Reference Consumer Private Extensions

- `dsh-config-manager`'s local `customData` feature allows direct absolute paths in user-authored local rules stored in `custom-data.json`. That extension is **private** to `dsh-config-manager` and is **not** part of the public `dsh.dataDirs` protocol.
- Archive layouts (`pluginData` / `pluginAssets` sections, `@$/` and `//` bundle prefixes, `manifest.areas[]`), drift ledgers, and snapshot/rollback mechanics are likewise consumer-specific choices; other tools are free to design their own archive formats while preserving root semantics, identity rules, and security invariants.

---

[← Back to Documentation](../README.md)
