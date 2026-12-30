# Protocol Evolution & Provenance History

**Language**: English only.

`dsh-data-dirs` was extracted as a standalone specification repository from [`xiajiajun516/dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) at commit [`5eaac9b2`](https://github.com/xiajiajun516/dsh-config-manager/commit/5eaac9b2) (latest release `v0.18.0`, 2026-12-25).

Rather than importing noisy repository-wide checkpoint and revert commits, this repository starts with a clean baseline snapshot and links back to every historical milestone in the origin repository below.

## Origin Milestone Commits

| Date | Origin Commit | Milestone | First `dsh-config-manager` Release |
|---|---|---|---|
| 2026-10-14 | [`1bdda06b`](https://github.com/xiajiajun516/dsh-config-manager/commit/1bdda06b) | Initial unversioned `dsh.dataDirs` draft (paths relative to user home) | `v0.1.73` (2026-10-15) |
| 2026-10-14 | [`944f20f4`](https://github.com/xiajiajun516/dsh-config-manager/commit/944f20f4) | Clarified path root as OS user home rather than `$DSH_HOME` | `v0.1.73` (2026-10-15) |
| 2026-11-29 | [`ed3fd11d`](https://github.com/xiajiajun516/dsh-config-manager/commit/ed3fd11d) | Dual-root collection, snapshot/rollback per root, and reserved-root contract | `v0.13.0` (2026-11-29) |
| 2026-11-30 | [`cffa02b1`](https://github.com/xiajiajun516/dsh-config-manager/commit/cffa02b1), [`6d621acc`](https://github.com/xiajiajun516/dsh-config-manager/commit/6d621acc), [`03025831`](https://github.com/xiajiajun516/dsh-config-manager/commit/03025831) | Converged classification to `role` (`config`/`assets`/`cache`); added `id`, `backup`, `include`, `required`, `label`, and drift tracking | — |
| 2026-12-03 | [`14b51a27`](https://github.com/xiajiajun516/dsh-config-manager/commit/14b51a27) | Document revision "v2" promoted as active draft (**doc revision number, not `dsh.dataDirsVersion`**) | — |
| 2026-12-05 | [`150cf8d5`](https://github.com/xiajiajun516/dsh-config-manager/commit/150cf8d5) | First Draft 2020-12 JSON Schema and offline declaration validator script | — |
| 2026-12-06 | [`a5c96e89`](https://github.com/xiajiajun516/dsh-config-manager/commit/a5c96e89), [`9c2b16db`](https://github.com/xiajiajun516/dsh-config-manager/commit/9c2b16db), [`b74df4a1`](https://github.com/xiajiajun516/dsh-config-manager/commit/b74df4a1), [`be8590fc`](https://github.com/xiajiajun516/dsh-config-manager/commit/be8590fc) | **Wire protocol `dsh.dataDirsVersion: 1` frozen**: bilingual spec, `dsh.dataDirsVersion`, nested `children` (replacing flat `parent`), localized `label` objects | `v0.15.0` (2026-12-14) |
| 2026-12-16 | [`fa999f6d`](https://github.com/xiajiajun516/dsh-config-manager/commit/fa999f6d), [`cbbffa63`](https://github.com/xiajiajun516/dsh-config-manager/commit/cbbffa63) | **Wire protocol `dsh.dataDirsVersion: 2`**: added `root: "osHome" \| "dshHome"`, v2 physical-containment root classification, `$DSH_HOME` forbidden claim list, full v2 probe fixture | `v0.17.0` (2026-12-18) |
| 2026-12-24 | [`5bb8e984`](https://github.com/xiajiajun516/dsh-config-manager/commit/5bb8e984) | `dsh-config-manager` `customData` (issue #179) reused the declaration parser and relaxed top-level v2 direct absolute paths inside that shared parser | `v0.18.0` (2026-12-25) |
| 2026-12-25 | [`d320395d`](https://github.com/xiajiajun516/dsh-config-manager/commit/d320395d) | Multi-rule `customData` note added to the Chinese contract file only (removed during standalone extraction; not part of the public protocol) | `v0.18.0` (2026-12-25) |

## Note on Historical Naming

In earlier `dsh-config-manager` comments and internal plan folders (for example `data-dirs-v3-migration` or comments referencing `v2 §5.6`), version labels referred to **internal documentation/refactoring revisions**, not to the wire field `dsh.dataDirsVersion`.

From this repository onward:

- **`dsh.dataDirsVersion`** refers exclusively to the integer wire protocol version (`1`, `2`, ...).
- **Git tags (`v1.0.0-rc.1`, `v1.0.0`, ...)** refer exclusively to this repository's specification release version (SemVer).

See [`docs/compatibility.md`](./compatibility.md) for the full versioning policy.

## Standalone Extraction Decisions (2026-12-25)

1. Public protocol `path` values remain strictly relative in both wire v1 and v2; the `dsh-config-manager` `customData` direct-absolute-path relaxation is kept private to that consumer.
2. English ([`SPECIFICATION.md`](../SPECIFICATION.md)) is the normative canonical text; Chinese ([`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md)) is the official synchronized translation.
3. Dual Draft 2020-12 JSON Schemas (`data-dirs.schema.json` and `dsh-object.schema.json`) use repository-owned stable HTTPS `$id` URIs; the legacy `dsh.deepseek.com` URI is recorded as deprecated.
4. All conformance suites are language-agnostic JSON vectors validated via `conformance/suite.schema.json`.

## Standalone Repository Releases

| Date | Tag | Milestone | Protocol Impact |
|---|---|---|---|
| 2026-12-25 | `v1.0.0` | Initial standalone release: canonical bilingual spec, dual Draft 2020-12 JSON Schemas, 3-layer conformance suite, governance docs, and CI workflow | `none` (wire `[1, 2]`) |
| 2026-12-27 | `v1.1.0` | Zero-runtime-dependency offline validator core (`src/validator.mjs`), TypeScript declarations, and standalone CLI (`npx dsh-data-dirs validate`) | `none` (wire `[1, 2]`) |
| 2026-12-27 | `v1.1.1` | Published to npm via GitHub Actions OIDC Trusted Publishing with provenance attestation | `none` (wire `[1, 2]`) |
| 2026-12-27 | `v1.2.0` | Wire protocol `v3` (`resolve.fromSetting` and `consistency: "sqlite-wal"`), `--strict` credential exclusion heuristic, and v3 examples/vectors | `new dataDirsVersion 3` (wire `[1, 2, 3]`) |

---

[← Back to Documentation](../README.md)
