# Contributing to `dsh-data-dirs`

Thank you for helping maintain an open, safe, and portable `dsh.dataDirs` protocol.

Before submitting a PR, please read [`GOVERNANCE.md`](./GOVERNANCE.md) and the [Plugin Developer Guide](./docs/plugin-guide.md) (or its [简体中文版](./docs/plugin-guide.zh-CN.md)), and ensure local checks pass:

```bash
npm ci
npm test
```

All changes land through a pull request that passes the required `validate` CI check and is merged manually by a maintainer. There is no auto-merge; no separate independent approval is required (required approvals = 0), and the merge decision is still a human one.

For plugin listings, use the [Plugin submission](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) issue form. For code, documentation, or tooling changes, the PR will be pre-filled from [`PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md); fill in protocol impact, verification commands, and the static-only declaration.

## Types of Contributions

### 1. Editorial Fixes
Typos, formatting, broken links, or synchronization fixes between `SPECIFICATION.md` and `SPECIFICATION.zh-CN.md` (remember: `SPECIFICATION.md` is normative; keep translations accurate and aligned). Submit a PR directly.

### 2. Conformance Vectors & Examples
New test cases covering edge cases in `conformance/01-schema/`, `02-static-semantics/`, or `03-resolution-and-safety/` are very welcome:
- Follow [`conformance/README.md`](./conformance/README.md) and validate against `conformance/suite.schema.json`.
- Use globally unique case `id` values.
- Ensure `npm test` passes.

### 3. Plugin Registration (`ecosystem/compatible-plugins.md`)
We only list plugins with **verifiable public repository evidence**. Open the [Plugin submission](https://github.com/xiajiajun516/dsh-data-dirs/issues/new?template=plugin-submission.yml) issue form and provide:
- Repository and npm package name.
- Path to the `package.json` that contains the `dsh` declaration.
- `dataDirsVersion` (`1`, `2`, or `3`, or note that it is omitted and defaults to `1`).
- Exact status: **Released** (tag/release/npm version containing the declaration), **Merged** (default branch commit containing the declaration, no release yet), or **In Progress** (public open Issue or PR).
- Links to the PR/commit and first release tag/version, plus verification date.
- Confirmation that the plugin's `dsh` block passes `npx dsh-data-dirs validate` and validates against [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json), contains no secrets, credentials, or personal data, and that listing means **static validation only** (it does not certify end-to-end backup, restore, or runtime safety).

The registry itself is updated by the `Registry Sync` workflow, never by hand-editing generated files. It runs daily (`0 3 * * *` UTC — 04:00 Europe/Berlin in winter; GitHub Actions cron does not follow DST) and on manual `workflow_dispatch`; candidate sources are seed entries in [`registry/sources.json`](./registry/sources.json), GitHub Code Search hits (including forks via `fork:only`) that also exist in the upstream catalog (scheduled runs, or `discover_search=true` on manual runs; uses the optional read-only `REGISTRY_SYNC_SEARCH_TOKEN` secret and falls back to `GITHUB_TOKEN`), and a bounded daily sweep of upstream catalog entries — newest first, 5,000 entries per run by default (`CATALOG_SCAN_LIMIT`). Only repositories whose manifest actually declares `dsh.dataDirs` are added to the registry; entries without a declaration are skipped and not listed. When output changed, it pushes the fixed `automation/registry-sync` branch and the GitHub App `dsh-data-dirs-registry-sync` creates or updates a single pull request. A maintainer then merges that pull request manually after `validate` passes.

**Do not hand-edit generated files**: [`registry/plugins.json`](./registry/plugins.json), [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md), [`ecosystem/compatible-plugins.zh-CN.md`](./ecosystem/compatible-plugins.zh-CN.md), and the `REGISTRY` blocks in [`README.md`](./README.md) / [`README.zh-CN.md`](./README.zh-CN.md). They are produced by the workflow; a PR that edits them directly will not be accepted.

### 4. Protocol Changes (RFC)
Open a GitHub Issue titled `[RFC] <title>` describing motivation, affected wire version, security implications, backward compatibility, and proposed conformance vectors before opening an implementation PR. See [`GOVERNANCE.md`](./GOVERNANCE.md).

## License

By contributing, you agree that your contributions will be licensed under the repository's [MIT License](./LICENSE).
