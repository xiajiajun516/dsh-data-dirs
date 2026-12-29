# Security Policy

## Reporting a Vulnerability

If you discover a security flaw in the `dsh.dataDirs` specification, JSON Schemas, path-safety rules, or conformance vectors (for example, a path-traversal bypass, a missing forbidden-path boundary, or a misleading security invariant):

1. **Please do not open a public issue** for exploitable vulnerabilities.
2. Report it privately using GitHub **Private Vulnerability Reporting** on this repository (`Security` → `Report a vulnerability`), or contact the maintainer (`@xiajiajun516`).
3. Include a minimal reproducing declaration, the affected protocol version (`1`, `2`, or `3`), and the expected vs. actual security outcome.

## Response & Coordination

- **Initial acknowledgment**: within **7 days**.
- **Assessment & coordination**: if a specification flaw also affects known consumer implementations (such as `dsh-config-manager`), we will coordinate disclosure with those maintainers before publishing a public advisory or spec patch.
- **Public release**: security fixes are documented clearly under `Security` in [`CHANGELOG.md`](./CHANGELOG.md) with explicit `Protocol impact` notes.

## Scope Reminder

JSON Schema validation is **never** a complete security boundary. Runtime consumers must independently enforce all requirements in [`docs/security.md`](./docs/security.md).
