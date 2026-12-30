# Frequently Asked Questions (FAQ)

**English** · [简体中文](./faq.zh-CN.md)

## 1. For Plugin Authors

### 1.1 Why can't `path` in `package.json` be an absolute path? How do I support external disks?

`path` in `package.json` is strictly relative across wire versions `1`, `2`, and `3` to prevent arbitrary host path claims.
To support user-selected external directories, combine a safe relative fallback `path` with a stable `id`, `env` or `resolve` (`resolve.from` or v3 `resolve.fromSetting`), and `"allowOutsideHome": true`.
See [`SPECIFICATION.md`](../SPECIFICATION.md) §2.12 and the [Security Model](./security.md).

### 1.2 Does passing `npx dsh-data-dirs validate` mean my plugin is tested for real backup and restore?

No.
Passing the CLI validator proves only that your static declaration satisfies the JSON Schema and Layer 2 static rules.
It does not execute your plugin, inspect live user files, or certify end-to-end backup/restore correctness.

### 1.3 My plugin already uses `dataDirsVersion: 1`. Do I need to upgrade to `2` or `3`?

No.
Wire versions `1`, `2`, and `3` are all **Active**.
Upgrade to `2` only if you need `root: "dshHome"`, and upgrade to `3` only if you need `resolve.fromSetting` or `consistency: "sqlite-wal"`.

### 1.4 What is the difference between `dsh.dataDirsVersion` and package version `v1.2.0`?

`dsh.dataDirsVersion` is the integer wire protocol version (`1`, `2`, or `3`) written in plugin manifests.
`v1.2.0` is the SemVer release tag of this repository and npm package (covering specs, schemas, CLI, and conformance tests).
The two tracks are strictly decoupled — see the [Compatibility Policy & Versioning](./compatibility.md).

### 1.5 Why shouldn't I list a `children` directory inside the parent's `exclude`?

Parent-child ownership deduction is a fixed protocol semantic (cannot be turned off): every child area under `children` is automatically carved out of its parent and pruned during scanning.
Listing a child's path in the parent's literal `exclude` triggers a `child-excluded-by-parent` conflict error.

### 1.6 Why does `--strict` warn `declaration.missing-sensitive-exclude`? Does it affect single config files?

In `--strict` mode, directory-level `role: "config"` areas with effective `backup: "take"` and no `include` whitelist emit a reminder if `exclude` lacks common credential patterns (such as `*credential*`, `*secret*`, `*token*`, `*.key`, `*.pem`).
Single config files matching common extensions (e.g. `.json`, `.yaml`, `.toml`) do **not** trigger this warning.

## 2. For Tool Implementers

### 2.1 Does implementing `dsh.dataDirs` require depending on `dsh-config-manager` or Node.js?

No.
`dsh-data-dirs` is an independent open protocol.
Any tool written in Rust, Go, Python, TypeScript, or another language can consume `schema/*.json` and verify against the JSON vectors in [`conformance/`](../conformance/README.md) without depending on `dsh-config-manager` or Node.js.

### 2.2 Is JSON Schema validation sufficient for security?

Never.
Standard Draft 2020-12 JSON Schema checks static structure only.
Consumers must also enforce Layer 2 static semantics (such as tree-wide `id` uniqueness and `$DSH_HOME` reserved claims) and Layer 3 runtime safety (symlink/junction refusal, forbidden outside-home paths, sensitive-file filtering, and restore target fencing).
See the [Security Model](./security.md).

### 2.3 How should a tool handle an unknown `dataDirsVersion` or misspelled area keys?

Unknown `dsh.dataDirsVersion` values (e.g., `4` or `"1"`) must reject the entire declaration fail-closed with `unsupported-protocol-version`.
Unknown keys (e.g., `exculde`) fail offline validation and must never be silently ignored at runtime — see the [Compatibility Policy & Versioning](./compatibility.md) §3.

### 2.4 How can non-JavaScript tools (Rust, Go, Python) verify conformance?

Follow [Implementing `dsh.dataDirs` in Your Tool](./implementing.md) §2: run `conformance/01-schema/` with any Draft 2020-12 validator, feed `02-static-semantics/` to your static checker, and map `03-resolution-and-safety/` contexts onto a thin virtual FS/env adapter (running `requiresFs: true` cases on real OS filesystems).

### 2.5 Must backup tools use `dsh-config-manager`'s archive format (`@$/`, `pluginData`)?

No.
Archive encodings, section names, and snapshot/rollback designs are consumer-specific choices.
Any format is compliant as long as it preserves root semantics (`osHome`, `dshHome`, `absolute`), stable identity rules, cross-machine verification, and normative security invariants.

---

[← Back to Documentation](../README.md)
