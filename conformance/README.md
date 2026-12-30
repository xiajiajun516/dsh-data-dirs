# Language-Independent Conformance Test Suite

This directory provides a tool- and language-independent conformance test suite for `dsh.dataDirs`.
Implementers in **Rust, Go, Python, TypeScript, or any other language** can validate their parser, validator, and runtime safety logic without installing Node.js or depending on `dsh-config-manager`.

## Layers

| Directory | Environment Needed | Scope | CI Status in This Repo |
|---|---|---|---|
| [`01-schema/`](./01-schema/) | JSON Schema Draft 2020-12 only | `dsh-object.schema.json` (incl. `dataDirsVersion` ↔ `root` linkage & sibling keys) and `data-dirs.schema.json` | Executed directly by `ajv` on every CI run |
| [`02-static-semantics/`](./02-static-semantics/) | None (pure declaration input) | Tree-wide `id` uniqueness, nesting depth ≤ 5, parent literal `exclude` conflicts, `$DSH_HOME` forbidden claims, caps, diagnostic codes | Executed directly by the zero-dependency validator on every CI run |
| [`03-resolution-and-safety/`](./03-resolution-and-safety/) | Declarative virtual `context` (real OS links marked `requiresFs: true`) | `env` precedence & failure strategies, `resolve` normal vs. security failures, glob matching, parent deduction, overlap detection, forbidden paths, symlink/junction guards | Validated against `suite.schema.json`; executed by each consumer |

## Suite File Format

Every `.json` file under the three layer directories conforms to [`suite.schema.json`](./suite.schema.json):

```json
{
  "$schema": "../suite.schema.json",
  "suiteId": "example-suite",
  "layer": "03-resolution-and-safety",
  "cases": [
    {
      "id": "unique-case-id",
      "description": "What rule this case verifies",
      "target": "protocol-normative",
      "protocolVersion": 2,
      "requiresFs": false,
      "input": { "packageName": "example-plugin", "dsh": { ... } },
      "context": {
        "platform": "linux",
        "caseSensitive": true,
        "osHome": "/home/alice",
        "dshHome": "/opt/dsh",
        "env": {},
        "resolveFiles": {},
        "virtualFs": { "dirs": [], "files": [], "symlinks": [] }
      },
      "expect": {
        "schemaValid": true,
        "offlineValid": true,
        "runtimeAreas": [],
        "diagnostics": {
          "requiredCodes": [],
          "forbiddenCodes": []
        }
      }
    }
  ]
}
```

## Implementing a Runner in Any Language

A minimal harness is typically 50–150 lines of code:

1. **Layer 1 (`01-schema/`)**: Validate `case.input.dsh` against `schema/dsh-object.schema.json` and assert equality with `case.expect.schemaValid`.
2. **Layer 2 (`02-static-semantics/`)**: Feed `case.input` to your offline declaration validator; assert `offlineValid` and verify all `expect.diagnostics.requiredCodes` are present and `forbiddenCodes` are absent.
3. **Layer 3 (`03-resolution-and-safety/`)**: Map `case.context` onto a virtual filesystem/env adapter (skip cases with `requiresFs: true` only when running purely virtual unit tests, and run them in integration tests on real OS filesystems). Assert `runtimeAreas` (if specified), `matchedFiles` (if specified), and diagnostic codes.

## Target Labels

- `protocol-normative`: **Every** compliant consumer supporting `case.protocolVersion` must pass.
- `consumer-recommended`: Recommended best practice or reference-consumer behavior.
