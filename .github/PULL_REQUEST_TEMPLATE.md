## Summary

<!-- What does this PR change, and why? -->

## Protocol impact

- [ ] No wire-protocol change (docs, tooling, registry data, or community templates)
- [ ] Wire protocol / schema / semantics changed — affected `dsh.dataDirsVersion` (`1` / `2` / `3`), backward compatibility, and conformance vectors added:

## Registry source (for plugin listing changes)

<!-- Fill in when this PR adds or changes a plugin listing; otherwise write N/A. -->

- Repository:
- Package / manifest path:
- `dataDirsVersion` (or "omitted", defaults to 1):
- Evidence (merged PR or commit, release tag / npm version, verification date):
- Registry source (upstream catalog `awesome-dsh-plugin`, seed entry in `registry/sources.json`, or GitHub Code Search discovery):

## Static-only declaration

- [ ] I understand a listing means **static validation only**; it does not certify end-to-end backup, restore, or runtime safety.
- [ ] The change contains no secrets, credentials, or personal data.
- [ ] I did **not** hand-edit generated files: `registry/plugins.json`, `ecosystem/compatible-plugins.md`, `ecosystem/compatible-plugins.zh-CN.md`, and the `REGISTRY` blocks in `README.md` / `README.zh-CN.md` are produced by the `Registry Sync` workflow.

## Verification

<!-- Run locally and report results. -->

- [ ] `npm ci`
- [ ] `npm test`
- [ ] `npm run registry:check` (when registry inputs or the renderer change)
- [ ] `npx dsh-data-dirs validate` (when the PR includes a `dsh.dataDirs` declaration)

Notes / output:
