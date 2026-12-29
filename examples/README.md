# Declaration Examples

Every JSON file in this directory represents the `dsh` object of a plugin's `package.json` and is automatically validated by `npm test` against both [`schema/dsh-object.schema.json`](../schema/dsh-object.schema.json) and [`schema/data-dirs.schema.json`](../schema/data-dirs.schema.json).

## Wire Protocol v1

- [`v1/minimal.json`](./v1/minimal.json) — Simplest single-directory asset declaration (Example A in `SPECIFICATION.md`).
- [`v1/env-exclude.json`](./v1/env-exclude.json) — Environment variable override with exact, wildcard, directory, and glob exclusions (Example B).
- [`v1/nested-children.json`](./v1/nested-children.json) — Nested `children` with `resolve`, `allowOutsideHome`, and automatic parent-child deduction (Example C).

## Wire Protocol v2

- [`v2/dsh-home-root.json`](./v2/dsh-home-root.json) — Minimal `root: "dshHome"` declaration under `$DSH_HOME` (§2.13).
- [`v2/full-coverage.json`](./v2/full-coverage.json) — Complete v2 coverage across all 13 area fields (17 areas, including nested children, localized labels, `include`/`exclude`, `env`, `resolve`, `allowOutsideHome`, inherited `dshHome`, and explicit cross-root detachment).

## Wire Protocol v3

- [`v3/full-coverage-v3.json`](./v3/full-coverage-v3.json) — Wire `v3` example combining `root: "dshHome"`, `resolve.fromSetting`, `consistency: "sqlite-wal"`, `allowOutsideHome`, nested `children`, and `--strict` credential exclusions.
