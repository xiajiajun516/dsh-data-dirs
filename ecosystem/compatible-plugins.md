# Compatible Plugins Registry

This public registry records DSH plugins with **verifiable public repository evidence** of `dsh.dataDirs` adoption.

**Strict status definitions** (merged PRs are never listed as released):
- **Released**: A published Git tag, GitHub Release, or npm version contains the valid declaration and users can install it today.
- **Merged**: The declaration is merged into the default branch, but no release/tag includes it yet.
- **In Progress**: An active public Issue or open Pull Request is discussing or implementing adoption.

> Prospective outreach candidates with no public discussion or adoption evidence are intentionally **not** listed in this public registry.

*Last verified: 2026-12-25.*

## 1. Released (3 verified)

| Repository | Package | Wire Version | First Supporting Version | Latest Verified Version | Evidence |
|---|---|---|---|---|---|
| [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine) | `dsh-wallpaper-engine` *(GitHub Releases; npm unpublished)* | `1` | `v1.5.3` (2026-12-10) | `v1.5.5` (2026-12-24) | [PR #512](https://github.com/elysia395/dsh-wallpaper-engine/pull/512) (merged 2026-12-07, `9e262ee3`); verbatim block validated in `conformance/01-schema/ecosystem-released-v1.json` |
| [`omdsh-dev/dsh-mnemon`](https://github.com/omdsh-dev/dsh-mnemon) | `dsh-mnemon` | `1` | `v0.5.70` (2026-12-16) | `v1.0.5` (2026-12-24, GitHub Release & npm `1.0.5`) | [PR #852](https://github.com/omdsh-dev/dsh-mnemon/pull/852) (merged 2026-12-16, `760f87fc`); verbatim block validated in `conformance/01-schema/ecosystem-released-v1.json` |
| [`kamasylvia/dsh-warp-prism`](https://github.com/kamasylvia/dsh-warp-prism) | `dsh-warp-prism` | omitted (`1`) | `v0.8.1` (Git tag) | `v0.11.2` (2026-12-22, Git tag & npm `0.11.2`) | Commit `1e2a290c` (2026-12-15, [Issue #16](https://github.com/kamasylvia/dsh-warp-prism/issues/16)); verbatim block validated in `conformance/01-schema/ecosystem-released-v1.json` |

## 2. Merged (Not Yet Released)

*None currently verified.*

## 3. In Progress (2 verified)

| Repository | Status & Evidence | Notes |
|---|---|---|
| [`Fei-Craft/DS-Bot`](https://github.com/Fei-Craft/DS-Bot) | [Issue #4061](https://github.com/Fei-Craft/DS-Bot/issues/4061) (open), [PR #4332](https://github.com/Fei-Craft/DS-Bot/pull/4332) (open; patch adds `dataDirsVersion: 1` block to `ds-bot/package.json`) | Default branch does not yet include `dsh.dataDirs`. |
| [`dickpy/dsh-imagegen`](https://github.com/dickpy/dsh-imagegen) | [Issue #127](https://github.com/dickpy/dsh-imagegen/issues/127) (open) | Default branch does not yet include `dsh.dataDirs`. |

## Registering Your Plugin

Open a PR adding a row under the matching status section above following [`CONTRIBUTING.md`](../CONTRIBUTING.md). Include direct links to the PR/commit and first release tag/version containing the declaration, and confirm the `dsh` object passes [`schema/dsh-object.schema.json`](../schema/dsh-object.schema.json).
