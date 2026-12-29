# Contributing to `dsh-data-dirs`

Thank you for helping maintain an open, safe, and portable `dsh.dataDirs` protocol.

Before submitting a PR, please read [`GOVERNANCE.md`](./GOVERNANCE.md) and ensure local checks pass:

```bash
npm ci
npm test
```

## Types of Contributions

### 1. Editorial Fixes
Typos, formatting, broken links, or synchronization fixes between `SPECIFICATION.md` and `SPECIFICATION.zh-CN.md` (remember: `SPECIFICATION.md` is normative; keep translations accurate and aligned). Submit a PR directly.

### 2. Conformance Vectors & Examples
New test cases covering edge cases in `conformance/01-schema/`, `02-static-semantics/`, or `03-resolution-and-safety/` are very welcome:
- Follow [`conformance/README.md`](./conformance/README.md) and validate against `conformance/suite.schema.json`.
- Use globally unique case `id` values.
- Ensure `npm test` passes.

### 3. Plugin Registration (`ecosystem/compatible-plugins.md`)
We only list plugins with **verifiable public repository evidence**. Your PR should specify:
- Repository and package name.
- `dataDirsVersion` (`1`, `2`, or `3`, or note that it is omitted and defaults to `1`).
- Exact status: **Released** (tag/release/npm version containing the declaration), **Merged** (default branch commit containing the declaration, no release yet), or **In Progress** (public open Issue or PR).
- Links to the PR/commit and first release tag/version, plus verification date.
- Confirmation that the plugin's `dsh` block passes `npx dsh-data-dirs validate` and validates against [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json).

### 4. Protocol Changes (RFC)
Open a GitHub Issue titled `[RFC] <title>` describing motivation, affected wire version, security implications, backward compatibility, and proposed conformance vectors before opening an implementation PR. See [`GOVERNANCE.md`](./GOVERNANCE.md).

## License

By contributing, you agree that your contributions will be licensed under the repository's [MIT License](./LICENSE).
