# Security Model & Cross-Platform Boundaries

**English** · [简体中文](./security.zh-CN.md)

> **Passing JSON Schema or offline validation never equals security.**
> Every consumer that reads, collects, archives, or restores plugin data directories **must** independently enforce all security boundaries below at runtime.

## 1. Four Security Invariants (Normative)

1. **Declaring a directory ≠ granting file access**: `dsh.dataDirs` in `package.json` is metadata only. During restore/import, consumers must validate every target against the target machine's local declaration allowlist and user confirmation. Paths inside an archive never grant write permission.
2. **Discovering a directory ≠ auto-collecting data**: Consumers must not silently include declared plugin directories in automatic/scheduled backups without explicit user selection or consent.
3. **Collecting data ≠ uploading data**: This protocol grants zero permission for network sync, telemetry, or external transmission.
4. **Independent consumer enforcement**: Each consumer must perform its own forbidden-path rejection, sensitive-file filtering, symlink/junction checks, and restore target fencing.

## 2. Arbitrary Path Defenses

### 2.1 Strictly Relative `path` Values

In wire `v1`, `v2`, and `v3`, `package.json` `path` fields must be safe relative paths (no leading `/`, `\`, drive letters `C:`, UNC paths `\\server\share`, `~`, `.`, `..`, repeated `//`, trailing `/`, control characters/NUL, or reserved `@$` prefix).
Direct absolute paths in `package.json` are forbidden in the public protocol.

### 2.2 Forbidden Outside-Home Absolute Directories

When `allowOutsideHome: true` (paired with `id` and `env`/`resolve`) resolves outside the user's home directory, consumers must reject drive roots, the user home directory itself, ancestors of user home, and OS/system directories (first path segment, case-insensitive comparison):

- **Windows**: `windows`, `program files`, `program files (x86)`, `programdata`, `$recycle.bin`, `system volume information`, `users` (including other users' homes), `system32`.
- **POSIX (Linux / macOS)**: `etc`, `usr`, `var`, `bin`, `sbin`, `boot`, `dev`, `proc`, `sys`, `root`, `home` (including other users' homes), `lib`, `lib32`, `lib64`, `libx32`, `libexec`.

*(Note: `system32`, `libx32`, `libexec`, and `users` reflect the verified rules of the reference consumer implementation `dsh-config-manager@v0.18.0`.)*

### 2.3 Forbidden `$DSH_HOME` Claims (Wire v2+)

When a declaration targets `root: "dshHome"` — or targets `$DSH_HOME` through an `osHome` path when `$DSH_HOME` resides inside user home (default `~/.dsh`) — consumers must reject full-segment, case-insensitive matches against host control-plane and noise paths (see [`SPECIFICATION.md`](../SPECIFICATION.md) §5.13):

- Control-plane files: `settings.yaml`, `cordis.patch.yml`, `AGENTS.md`, `.credentials.yaml`.
- Control-plane directories: `profiles`, `sessions`, `credentials`, `storages`, `attachments`, `skills`, `.agent-presets`.
- Consumer control plane & reserved root: `dsh-config-manager`, `sync`, `market`, `exports`, `plugin-data`.
- Structural noise: `node_modules`, `.git`, `cache`, `logs`, `tmp`, `.tmp`.

Segment boundaries apply: `storages` and `storages/foo` are forbidden; `storages-extra` is allowed.

## 3. Cross-Platform Path & Environment Boundaries

- **Separators and drive letters**: Backslashes are normalized to `/` before validation; Windows drive letters are normalized to uppercase for comparison.
- **Environment variable names**: On Windows, environment variable **names** are case-insensitive; on POSIX (Linux/macOS), they are case-sensitive. Consumers must follow host OS conventions and never assume uniform casing.
- **Path case sensitivity**: Windows paths compare case-insensitively; POSIX paths compare case-sensitively.
  - **Known boundary (macOS APFS)**: Default macOS APFS is case-insensitive while currently treated as POSIX in reference rules. This is documented as an explicit boundary and deferred for future RFC review.
- **Known boundary (macOS system paths)**: Directories such as `/System`, `/Library`, `/Applications`, `/private`, and `/opt` are not currently listed in the v1/v2 forbidden segment list above. Consumers running on macOS may apply stricter host-level refusals and a future RFC may standardize them.

## 4. Symlinks, Junctions, `resolve`, and TOCTOU

- **`resolve.from`**: Reads a single regular JSON file (≤ 64 KiB, one top-level key). Before reading, consumers must verify every segment via `lstat` + realpath fence inside user home. Any symlink, Windows junction/reparse point, escape, or unverifiable object **must** emit `resolve.unsafe-path` and skip the area **without** falling back to `path`.
- **`resolve.fromSetting` (Wire v3)**: Proxied strictly by the host against **only the declaring plugin's own setting namespace** (never exposing raw `settings.yaml`, host settings, or other plugins' namespaces), and must reject prototype-pollution segments (`__proto__`, `constructor`, `prototype`). Resolved paths still undergo full root classification, forbidden-path rejection, and symlink/junction checks.
- **SQLite WAL Snapshot & Restore (`consistency: "sqlite-wal"`, Wire v3)**: Consumers must open source databases read-only via an online backup API (skipping bare `-wal`/`-shm` sidecars) and, on restore, clean up stale `-wal`/`-shm` sidecars at the target prefix to prevent frame replay corruption.
- **Directory scanning**: Consumers must not follow symlinks, Windows NTFS junctions, or directory reparse points (roots, ancestors, or subdirectories).
- **Restore fencing**: Restore writes must re-verify target containment and reject symlink/junction traversal, as well as conflicting duplicate writes targeting the same physical path (`target-conflict`).
- **Residual TOCTOU risk**: Single-shot `lstat`/`realpath` checks followed by `open`/`write` retain a classic time-of-check-to-time-of-use (TOCTOU) window. Handle-pinned traversal (`openat`/`O_NOFOLLOW`) is deferred as a future improvement.

## 5. Independent Sensitive-File Filtering

Even when a plugin omits sensitive files from `exclude`, consumers should independently filter known credential/secret shapes (e.g., `.credentials.yaml`, `secrets.*`, `.env*`, private keys, token files).
Declarations never bypass a consumer's own secret-redaction policy.

---

[← Back to Documentation](../README.md)
