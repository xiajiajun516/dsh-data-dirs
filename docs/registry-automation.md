# Registry Automation

**English** · [简体中文](./registry-automation.zh-CN.md)

This page is the detailed reference for how the [compatible plugins list](../ecosystem/compatible-plugins.md) is built and updated.
For submission requirements, see [`CONTRIBUTING.md`](../CONTRIBUTING.md); for validation commands, see the [Plugin Developer Guide](./plugin-guide.md).

## 1. Schedule and Inputs

The `Registry Sync` workflow runs daily at `0 3 * * *` UTC and on manual `workflow_dispatch`.
GitHub Actions cron does not follow daylight saving time, so the run lands at 04:00 Europe/Berlin in winter and 05:00 in summer.

Candidate plugins come from three sources:

1. **Configured seeds**: entries in [`registry/sources.json`](../registry/sources.json).
2. **GitHub Code Search**: hits (including forks via `fork:only`) that also exist in the upstream catalog. This source runs on scheduled runs, or on manual runs with `discover_search=true`. It uses the optional read-only `REGISTRY_SYNC_SEARCH_TOKEN` secret when set and falls back to `GITHUB_TOKEN`.
3. **Bounded catalog sweep**: a daily sweep of upstream catalog entries, newest first, 5,000 entries per run by default (`CATALOG_SCAN_LIMIT`).

Only repositories whose manifest actually declares `dsh.dataDirs` are added to the registry; entries without a declaration are skipped and not listed.
The workflow regenerates [`registry/plugins.json`](../registry/plugins.json) and the rendered compatibility lists, then runs the full test suite.

## 2. Pull Requests and Merge Policy

When output changes, the workflow pushes the fixed `automation/registry-sync` branch.
The GitHub App `dsh-data-dirs-registry-sync` creates or updates a single pull request; it never auto-merges, force-pushes `main`, or writes to `main` directly.

A maintainer merges the pull request manually after the required `validate` CI check passes.
No separate independent approval is required (required approvals = 0); merging is always a human decision.

## 3. Generated Files

Do not hand-edit these files:

- [`registry/plugins.json`](../registry/plugins.json)
- [`ecosystem/compatible-plugins.md`](../ecosystem/compatible-plugins.md) and [`ecosystem/compatible-plugins.zh-CN.md`](../ecosystem/compatible-plugins.zh-CN.md)
- the `REGISTRY` blocks in [`README.md`](../README.md) and [`README.zh-CN.md`](../README.zh-CN.md)

They are produced by the workflow; a pull request that edits them directly will not be accepted.

---

[← Back to Documentation](../README.md)
