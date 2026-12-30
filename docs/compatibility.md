# Compatibility Policy & Versioning

**English** · [简体中文](./compatibility.zh-CN.md)

## 1. Three-Track Decoupled Versioning

| Track | Carrier | Current Value | Upgrade Rules |
|---|---|---|---|
| **Wire Protocol Version** | `dsh.dataDirsVersion` in plugin `package.json` | **`1`**, **`2`**, **`3`** | Integer incremented whenever fields, enums, security boundaries, or field semantics change |
| **Specification Repository Version** | Git tags in `dsh-data-dirs` (SemVer) | **`v1.2.0`** | `MAJOR`: breaking repo schema/suite format or removal of an active wire version; `MINOR`: adding a new wire version (keeping old active versions), schemas, examples, or vectors; `PATCH`: editorial corrections & non-behavioral clarifications |
| **Consumer Supported Versions** | Declared by each consumer tool | e.g., `dsh-config-manager`: `[1, 2, 3]` | A consumer should only advertise support for a wire version after passing all normative conformance cases for that version |

> Do not write this repository's SemVer tag (e.g., `v1.0.0`) into `dsh.dataDirsVersion`.

For protocol evolution milestones and provenance from `dsh-config-manager`, see [Protocol Evolution & Provenance History](./history.md).

## 2. Formal Compatibility Policy

1. **Must new consumers support v1, v2, and v3?** Not strictly mandated for all historical versions, but supporting `1`, `2`, and `3` is currently **strongly recommended** because released external plugins declare `v1` and newer plugins adopt `v2`/`v3`. Every consumer **must** explicitly declare which `dataDirsVersion` integers it supports and reject unsupported versions with `unsupported-protocol-version` (fail-closed).
2. **How must a v3 consumer handle v1 and v2 declarations?** Strictly under each declaration's own version semantics:
   - **v1** (or omitted `dataDirsVersion`): `root`, `resolve.fromSetting`, and `consistency` are illegal offline (`root-requires-v2`, `from-setting-requires-v3`, `consistency-requires-v3`); dynamic `env`/`resolve` results do **not** apply v2+ `dshHome` physical-containment reclassification.
   - **v2**: `root` and v2+ `dshHome` physical-containment reclassification are enabled; `resolve.fromSetting` and `consistency` are illegal offline (`from-setting-requires-v3`, `consistency-requires-v3`).
3. **May a single plugin declare multiple protocol versions simultaneously?** **No.** A `package.json` `dsh` object carries at most one integer `dataDirsVersion`.
4. **How do optional fields remain forward-compatible?** Any new field that affects security boundaries, path roots, or collection/exclusion scope **must** increment `dsh.dataDirsVersion` so older consumers fail closed instead of mis-collecting data. Non-security advisory metadata should live in a future RFC-defined extension namespace (e.g., `x-*` or `extensions`), not as arbitrary top-level area keys.
5. **How are fields deprecated?** Three stages: mark `Deprecated` (keep parsing and vectors) → retain across at least one subsequent `dataDirsVersion` transition window → remove only in a new `dataDirsVersion`. Frozen wire versions never remove fields retroactively.
6. **When does an old wire version reach End-of-Life (EOL)?** Only after active published plugins no longer depend on it and following a public RFC period, marked EOL in a repository `MAJOR` release. Wire **`v1`**, **`v2`**, and **`v3`** are currently **Active**.
7. **Is there a minimum consumer version?** The protocol imposes no single tool version; plugins should state the minimum required wire version (for `dsh-config-manager` users, wire `v1` requires `>= 0.15.0`, wire `v2` requires `>= 0.17.0`, and wire `v3` requires `>= 0.18.1`).

## 3. Unknown Versions & Unknown Fields Policy

| Case | Offline Schema / Validator | Runtime Consumer |
|---|---|---|
| Unknown `dsh.dataDirsVersion` (e.g. `4`, `"1"`, `0`) | **MUST reject entire declaration** (`unsupported-protocol-version`) | **MUST reject entire declaration** (fail-closed; never guess) |
| Invalid structural or security-boundary field (`path`, `root`, `id`, `children`, `allowOutsideHome` missing `id`, unsafe `resolve.from`, invalid/unauthorized `env`) | **MUST report `error`** | **MUST skip affected area** (fail-closed) |
| Unknown area key (e.g. typo `exculde`) or invalid scope-narrowing field (`backup`, `exclude`, `include`) | **MUST report `error`** (`additionalProperties: false`) | **MUST NOT silently ignore**: must emit structured diagnostics and independently apply built-in sensitive-file filters. Skipping the affected area (fail-closed) is **recommended** for new/strict consumers. *(Legacy compatibility note: `dsh-config-manager` currently preserves its existing v1/v2 warn-and-keep runtime behavior, which carries a known typo fail-open risk tracked separately from this extraction.)* |
| Invalid display-only field (`label`) | **MUST report `error`** | May warn and fall back to directory basename |

## 4. Deprecated Legacy JSON Schema `$id` Alias

Prior to standalone extraction, the single array schema in `dsh-config-manager` used:

- **Deprecated legacy `$id`**: `https://dsh.deepseek.com/schemas/plugin-data-declaration.schema.json`

That URI is retired because `dsh.deepseek.com` is not controlled by this repository.
It is replaced by repository-owned, version-stable HTTPS identity URIs (which are logical identifiers, **not** required to serve raw files directly — fetch schemas from Git tags/releases):

- `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/data-dirs.schema.json`
- `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/dsh-object.schema.json`

## 5. Validator API & CLI Strict Mode Contract

Starting after `v1.2.0` (`Protocol impact: none`), the programmatic API (`validateDshObject` and `validateManifest`) and the CLI (`dsh-data-dirs validate --strict`) share a single strict-mode contract:

- **Default mode (`strict` omitted or `false`)**: `ok` is `errors.length === 0`. Warnings are returned in `warnings` and `diagnostics` without failing validation (100% backward compatible).
- **Strict mode (`strict: true` / `--strict`)**: `ok` is `errors.length === 0 && warnings.length === 0`. Any warning causes `ok: false` (and CLI exit code `1`).

*(In `v1.2.0`, passing `{ strict: true }` to the programmatic API enabled strict-only warning checks such as `declaration.missing-sensitive-exclude` while leaving `ok: true` when `errors` was empty; callers that previously checked `warnings.length === 0` manually remain compatible.)*

---

[← Back to Documentation](../README.md)
