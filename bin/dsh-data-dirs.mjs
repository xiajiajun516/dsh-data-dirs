#!/usr/bin/env node
/**
 * Standalone zero-dependency offline CLI validator for `dsh.dataDirs`.
 *
 * Usage:
 *   dsh-data-dirs validate [file] [--json] [--strict] [--dsh-only]
 *   dsh-data-dirs [file] [--json] [--strict] [--dsh-only]
 *
 * Exit codes:
 *   0  Validation passed
 *   1  Validation failed (or warnings present with --strict)
 *   2  CLI argument, file read, or JSON parse error
 */
import fs from 'node:fs';
import path from 'node:path';
import { validateDshObject, validateManifest } from '../src/index.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function printHelp() {
  process.stdout.write(`dsh-data-dirs v${pkg.version} — Offline validator for dsh.dataDirs declarations

Usage:
  dsh-data-dirs validate [file] [options]
  dsh-data-dirs [file] [options]

Arguments:
  file          Path to package.json (default: ./package.json)

Options:
  --json        Emit machine-readable JSON output to stdout
  --strict      Treat warnings as errors (exit code 1)
  --dsh-only    Validate a standalone "dsh" object JSON file instead of package.json
  -h, --help    Show this help message
  -v, --version Show version number

Exit codes:
  0  Valid
  1  Invalid declaration (or warnings with --strict)
  2  Argument, file I/O, or JSON parse error

Examples:
  npx dsh-data-dirs validate
  npx dsh-data-dirs validate path/to/package.json --strict
  npx dsh-data-dirs validate examples/v2/full-coverage.json --dsh-only --json
`);
}

function parseArgs(argv) {
  let json = false;
  let strict = false;
  let dshOnly = false;
  let help = false;
  let version = false;
  const positional = [];

  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '-v' || arg === '--version') {
      version = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--dsh-only') {
      dshOnly = true;
    } else if (arg.startsWith('-')) {
      return { error: `Unknown option: ${arg}` };
    } else {
      positional.push(arg);
    }
  }

  let fileArg = null;
  if (positional.length === 0) {
    fileArg = 'package.json';
  } else if (positional[0] === 'validate') {
    if (positional.length > 2) {
      return { error: `Unexpected extra argument: ${positional[2]}` };
    }
    fileArg = positional[1] ?? 'package.json';
  } else if (positional.length === 1) {
    fileArg = positional[0];
  } else {
    return { error: `Unknown command: ${positional[0]} (expected "validate")` };
  }

  return { json, strict, dshOnly, help, version, fileArg };
}

function emitIoError(code, file, message, asJson) {
  const payload = {
    ok: false,
    file,
    areas: 0,
    areasTruncated: 0,
    errors: [{ code, field: '$', path: '', message }],
    warnings: [],
    diagnostics: [{ code, severity: 'error', packageName: 'unknown-package', field: '$', path: '', message }],
  };
  if (asJson) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stderr.write(`ERROR ${file}: ${message}\n`);
  }
  process.exit(2);
}

function formatIssue(severity, issue) {
  const loc = issue.path ? `${issue.field} @ ${issue.path}` : issue.field;
  return `[${severity}] ${issue.code} (${loc}): ${issue.message}`;
}

function main() {
  const parsedArgs = parseArgs(process.argv.slice(2));
  if (parsedArgs.error) {
    process.stderr.write(`ERROR: ${parsedArgs.error}\nRun "dsh-data-dirs --help" for usage.\n`);
    process.exit(2);
  }
  if (parsedArgs.help) {
    printHelp();
    process.exit(0);
  }
  if (parsedArgs.version) {
    process.stdout.write(`${pkg.version}\n`);
    process.exit(0);
  }

  const absFile = path.resolve(parsedArgs.fileArg);
  let raw;
  try {
    raw = fs.readFileSync(absFile, 'utf8');
  } catch (err) {
    emitIoError('read-failed', absFile, err instanceof Error ? err.message : String(err), parsedArgs.json);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    emitIoError('parse-failed', absFile, err instanceof Error ? err.message : String(err), parsedArgs.json);
  }

  const result = parsedArgs.dshOnly
    ? validateDshObject(data, { strict: parsedArgs.strict })
    : validateManifest(data, { strict: parsedArgs.strict });
  const passed = result.ok && (!parsedArgs.strict || result.warnings.length === 0);

  if (parsedArgs.json) {
    process.stdout.write(`${JSON.stringify({ ...result, ok: passed, file: absFile }, null, 2)}\n`);
  } else if (passed) {
    process.stdout.write(`OK ${absFile}: ${result.areas} valid area(s) (wire v${result.protocolVersion})\n`);
    for (const warn of result.warnings) {
      process.stderr.write(`${formatIssue('warning', warn)}\n`);
    }
  } else {
    for (const err of result.errors) {
      process.stderr.write(`${formatIssue('error', err)}\n`);
    }
    for (const warn of result.warnings) {
      process.stderr.write(`${formatIssue('warning', warn)}\n`);
    }
    if (result.ok && parsedArgs.strict && result.warnings.length > 0) {
      process.stderr.write(`FAIL ${absFile}: ${result.warnings.length} warning(s) treated as error (--strict)\n`);
    }
  }

  process.exit(passed ? 0 : 1);
}

main();
