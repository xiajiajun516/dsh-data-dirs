#!/usr/bin/env node
/**
 * CI validator for dsh-data-dirs:
 *  1. Compiles schema/data-dirs.schema.json, schema/dsh-object.schema.json, and conformance/suite.schema.json
 *     under JSON Schema Draft 2020-12 and checks for zero-width characters.
 *  2. Validates every JSON file in conformance/{01-schema,02-static-semantics,03-resolution-and-safety}/
 *     against conformance/suite.schema.json and checks global uniqueness of test case IDs.
 *  3. Executes every test case in conformance/01-schema/*.json against schema/dsh-object.schema.json
 *     (and schema/data-dirs.schema.json when expect.arraySchemaValid is specified).
 *  4. Validates all examples/{v1,v2}/*.json against BOTH dsh-object.schema.json and data-dirs.schema.json.
 *  5. Checks that all relative Markdown links across the repository resolve to existing files.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZERO_WIDTH_RE = /[\u200B\u200C\u200D\u2060\uFEFF]/;
const LAYERS = ['01-schema', '02-static-semantics', '03-resolution-and-safety'];

async function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  const raw = await fs.readFile(full, 'utf8');
  if (ZERO_WIDTH_RE.test(raw)) {
    throw new Error(`${relPath}: contains forbidden zero-width characters`);
  }
  return JSON.parse(raw);
}

async function listJsonFiles(relDir) {
  const full = path.join(ROOT, relDir);
  const entries = await fs.readdir(full, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => path.join(relDir, e.name))
    .sort();
}

async function listMarkdownFiles(dir = ROOT, relPrefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const rel = relPrefix ? path.join(relPrefix, entry.name) : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listMarkdownFiles(full, rel)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(rel);
    }
  }
  return results.sort();
}

function formatErrors(errors) {
  return (errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');
}

async function main() {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const failures = [];

  const dataDirsSchema = await readJson('schema/data-dirs.schema.json');
  const dshObjectSchema = await readJson('schema/dsh-object.schema.json');
  const suiteSchema = await readJson('conformance/suite.schema.json');

  const validateDataDirs = ajv.compile(dataDirsSchema);
  const validateDshObject = ajv.compile(dshObjectSchema);
  const validateSuite = ajv.compile(suiteSchema);

  const seenIds = new Set();
  let totalSuites = 0;
  let totalCases = 0;
  let schemaCasesRun = 0;

  for (const layer of LAYERS) {
    const files = await listJsonFiles(path.join('conformance', layer));
    for (const file of files) {
      totalSuites += 1;
      const suite = await readJson(file);
      if (!validateSuite(suite)) {
        failures.push(`Suite meta-schema failed (${file}): ${formatErrors(validateSuite.errors)}`);
        continue;
      }
      if (suite.layer !== layer) {
        failures.push(`Suite layer mismatch (${file}): expected ${layer}, got ${suite.layer}`);
      }
      for (const tc of suite.cases) {
        totalCases += 1;
        if (seenIds.has(tc.id)) {
          failures.push(`Duplicate test case id "${tc.id}" in ${file}`);
        }
        seenIds.add(tc.id);

        if (layer === '01-schema') {
          schemaCasesRun += 1;
          if (typeof tc.expect.schemaValid === 'boolean') {
            const actual = Boolean(validateDshObject(tc.input.dsh));
            if (actual !== tc.expect.schemaValid) {
              failures.push(
                `[${file} :: ${tc.id}] dsh-object schemaValid expected ${tc.expect.schemaValid}, got ${actual}` +
                  (actual ? '' : ` (${formatErrors(validateDshObject.errors)})`),
              );
            }
          }
          if (typeof tc.expect.arraySchemaValid === 'boolean') {
            const arr = tc.input.dsh && typeof tc.input.dsh === 'object' ? tc.input.dsh.dataDirs : undefined;
            const actual = Boolean(validateDataDirs(arr));
            if (actual !== tc.expect.arraySchemaValid) {
              failures.push(
                `[${file} :: ${tc.id}] data-dirs arraySchemaValid expected ${tc.expect.arraySchemaValid}, got ${actual}` +
                  (actual ? '' : ` (${formatErrors(validateDataDirs.errors)})`),
              );
            }
          }
        }
      }
    }
  }

  let examplesRun = 0;
  for (const sub of ['examples/v1', 'examples/v2']) {
    const files = await listJsonFiles(sub);
    for (const file of files) {
      examplesRun += 1;
      const doc = await readJson(file);
      if (!validateDshObject(doc)) {
        failures.push(`Example failed dsh-object schema (${file}): ${formatErrors(validateDshObject.errors)}`);
      }
      if (!validateDataDirs(doc.dataDirs)) {
        failures.push(`Example failed data-dirs schema (${file}): ${formatErrors(validateDataDirs.errors)}`);
      }
    }
  }

  const mdFiles = await listMarkdownFiles();
  let linksChecked = 0;
  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  for (const relMd of mdFiles) {
    const content = await fs.readFile(path.join(ROOT, relMd), 'utf8');
    // Strip fenced code blocks so illustrative snippets are not treated as real links.
    const withoutFences = content.replace(/```[\s\S]*?```/g, '');
    let match;
    while ((match = linkRe.exec(withoutFences)) !== null) {
      const targetRaw = match[1].trim();
      if (
        targetRaw.startsWith('http://') ||
        targetRaw.startsWith('https://') ||
        targetRaw.startsWith('mailto:') ||
        targetRaw.startsWith('#')
      ) {
        continue;
      }
      const targetPath = targetRaw.split('#')[0];
      if (!targetPath) continue;
      linksChecked += 1;
      const resolved = path.resolve(path.dirname(path.join(ROOT, relMd)), targetPath);
      try {
        await fs.access(resolved);
      } catch {
        failures.push(`Broken relative link in ${relMd}: ${targetRaw}`);
      }
    }
  }

  if (failures.length > 0) {
    for (const f of failures) {
      process.stderr.write(`FAIL: ${f}\n`);
    }
    process.stderr.write(`\nSummary: ${failures.length} failure(s).\n`);
    process.exit(1);
  }

  process.stdout.write(
    `OK: 3 schemas compiled; ${totalSuites} suites (${totalCases} cases, ${schemaCasesRun} executed via Ajv); ${examplesRun} examples validated; ${linksChecked} relative Markdown links checked across ${mdFiles.length} files.\n`,
  );
}

await main();
