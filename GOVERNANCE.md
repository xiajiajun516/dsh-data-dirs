# Governance

This repository (`xiajiajun516/dsh-data-dirs`) is the canonical source of truth for the `dsh.dataDirs` protocol. During the initial standalone phase it is maintained by `@xiajiajun516`, while following open processes designed for multi-consumer interoperability.

## 1. Authority & Language

- **Normative source**: [`SPECIFICATION.md`](./SPECIFICATION.md) (English), together with [`schema/`](./schema/) and [`conformance/`](./conformance/).
- **Official translation**: [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md) is maintained in sync with `SPECIFICATION.md`. If a wording discrepancy arises, `SPECIFICATION.md` governs while the translation is updated.
- **Consumer neutrality**: No single backup, migration, or sync tool (including `dsh-config-manager`, Reference Consumer #1) can unilaterally redefine protocol semantics.

## 2. RFC Submission Process

Any change that alters fields, enums, path validation, security boundaries, diagnostic codes, or compatibility rules requires a GitHub Issue titled `[RFC] <concise title>` containing:

1. **Motivation** and concrete plugin/consumer use cases.
2. **Affected wire version(s)** (`dsh.dataDirsVersion`) — new security- or scope-affecting fields require incrementing `dsh.dataDirsVersion`.
3. **Security analysis** (arbitrary paths, symlink/junction traversal, env var differences, fail-open vs. fail-closed impact).
4. **Backward compatibility & migration** for existing published plugins and older consumers.
5. **Proposed conformance vectors** across `01-schema`, `02-static-semantics`, and `03-resolution-and-safety`.

## 3. Protocol Change Lifecycle

1. **Draft**: RFC opened and discussed; PRs may land in a draft section or pre-release tag (`-rc.N`).
2. **Candidate**: Specification text, dual JSON Schemas, and conformance vectors are complete and published for at least **14 days** of public review.
3. **Stable**: At least **one** consumer implementation passes the complete conformance suite for the target wire version, and a tagged release is published.

Editorial fixes (typos, links, clarifying prose that does not alter behavior) do not require an RFC.

## 4. Release & Versioning Policy

- **Repository SemVer (`vMAJOR.MINOR.PATCH`)** is strictly decoupled from **wire `dsh.dataDirsVersion`** (integer `1`, `2`, ...).
  - `MAJOR`: breaking changes to repository schema contracts, conformance suite format, or removal of a supported wire version.
  - `MINOR`: adding a new wire version (while retaining previous active versions), new schemas, examples, or conformance vectors.
  - `PATCH`: editorial corrections, link fixes, and non-behavioral clarifications.
- Releases use **annotated Git tags** on `main` only. Published tags are immutable and are never moved or deleted; defects are fixed in a subsequent release.
- Every [`CHANGELOG.md`](./CHANGELOG.md) entry explicitly states `Protocol impact: none | schema-clarification | new dataDirsVersion N`.

## 5. Security Disclosure

Security vulnerabilities in the specification, schemas, or default security guidance must be reported privately per [`SECURITY.md`](./SECURITY.md). Coordinated disclosure will notify known consumer maintainers before publishing advisories when a specification flaw affects runtime safety.

## 6. Compatibility Dispute Resolution

When two consumers disagree on the interpretation of a valid or invalid declaration:

1. Check [`SPECIFICATION.md`](./SPECIFICATION.md), [`schema/`](./schema/), and [`conformance/`](./conformance/).
2. If an existing vector already decides the case, the non-conforming consumer must align.
3. If the spec is ambiguous or contradictory, open an `[RFC]` issue, freeze the disputed behavior in a clarifying note without silently changing frozen wire versions, and resolve via explicit spec update plus a new conformance vector.

## 7. Contributor Pathway

Contributors who consistently submit high-quality RFCs, conformance vectors, documentation improvements, or verified consumer integrations may be invited as repository collaborators as the ecosystem grows. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) to get started.
