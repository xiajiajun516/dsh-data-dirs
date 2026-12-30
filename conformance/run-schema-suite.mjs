#!/usr/bin/env node
/**
 * CI validator for dsh-data-dirs:
 *  1. Compiles schema/data-dirs.schema.json, schema/dsh-object.schema.json, and conformance/suite.schema.json
 *     under JSON Schema Draft 2020-12 (strict: false), compiles registry/{sources,plugins}.schema.json
 *     under strict: true, and checks for zero-width characters and duplicate JSON keys.
 *  2. Validates every JSON file in conformance/{01-schema,02-static-semantics,03-resolution-and-safety}/
 *     against conformance/suite.schema.json and checks global uniqueness of test case IDs.
 *  3. Executes every test case in conformance/01-schema/*.json against schema/dsh-object.schema.json
 *     (and schema/data-dirs.schema.json when expect.arraySchemaValid is specified).
 *  4. Validates all examples/{v1,v2,v3}/*.json against BOTH dsh-object.schema.json and data-dirs.schema.json.
 *  5. Validates registry/sources.json and registry/plugins.json against their strict-compiled schemas and
 *     checks uniqueness of plugin IDs.
 *  6. Checks bilingual doc pairs (including ecosystem/compatible-plugins) and verifies that all relative
 *     Markdown links across the repository resolve to existing files.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { SUPPORTED_DATA_DIRS_VERSIONS, validateDshObject as validateDshOffline } from '../src/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZERO_WIDTH_RE = /[\u200B\u200C\u200D\u2060\uFEFF]/;
const LAYERS = ['01-schema', '02-static-semantics', '03-resolution-and-safety'];
const BILINGUAL_DOC_PAIRS = [
  ['README.md', 'README.zh-CN.md'],
  ['SPECIFICATION.md', 'SPECIFICATION.zh-CN.md'],
  ['docs/plugin-guide.md', 'docs/plugin-guide.zh-CN.md'],
  ['docs/implementing.md', 'docs/implementing.zh-CN.md'],
  ['docs/security.md', 'docs/security.zh-CN.md'],
  ['docs/compatibility.md', 'docs/compatibility.zh-CN.md'],
  ['docs/faq.md', 'docs/faq.zh-CN.md'],
  ['docs/registry-automation.md', 'docs/registry-automation.zh-CN.md'],
  ['ecosystem/compatible-plugins.md', 'ecosystem/compatible-plugins.zh-CN.md'],
];

function stripFencedCodeBlocks(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, '');
}

function extractHeadingStructure(markdown) {
  const withoutFences = stripFencedCodeBlocks(markdown);
  const headings = [];
  for (const line of withoutFences.split(/\r?\n/)) {
    const match = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const level = match[1].length;
    const numMatch = /^(\d+(?:\.\d+)*)\b/.exec(match[2]);
    headings.push({ level, number: numMatch ? numMatch[1] : null });
  }
  return headings;
}

function countFencedCodeBlocks(markdown) {
  const matches = markdown.match(/^```/gm);
  return matches ? Math.floor(matches.length / 2) : 0;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function hasPackageVersionRef(markdown, pkgVersion) {
  const prose = stripFencedCodeBlocks(markdown);
  const re = new RegExp(`v${escapeRegExp(pkgVersion)}(?![0-9A-Za-z-]|\\.[0-9A-Za-z])`);
  return re.test(prose);
}

export function hasWireVersionRef(markdown, wireVersion) {
  const prose = stripFencedCodeBlocks(markdown)
    .replace(/\bv?\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?\b/g, ' ')
    .replace(/\bv\d+\.\d+\b/g, ' ');
  const w = escapeRegExp(String(wireVersion));
  const strictRe = new RegExp(`(?<![\\d.])\`${w}\`(?!\\d)|\\bv${w}(?!\\d|\\.\\d)\\b`);
  return strictRe.test(prose);
}

export function validateRegistryMarkers(markdown) {
  const prose = stripFencedCodeBlocks(markdown);
  const startToken = '<!-- REGISTRY:START -->';
  const endToken = '<!-- REGISTRY:END -->';
  const countToken = (text, token) => {
    let count = 0;
    let pos = 0;
    while ((pos = text.indexOf(token, pos)) !== -1) {
      count += 1;
      pos += token.length;
    }
    return count;
  };
  const startCount = countToken(prose, startToken);
  const endCount = countToken(prose, endToken);
  if (startCount === 0) return `missing ${startToken}`;
  if (endCount === 0) return `missing ${endToken}`;
  if (startCount > 1) return `duplicate ${startToken} (${startCount} found)`;
  if (endCount > 1) return `duplicate ${endToken} (${endCount} found)`;
  if (prose.indexOf(endToken) <= prose.indexOf(startToken)) {
    return `${endToken} appears before ${startToken}`;
  }
  return null;
}

export function hasLanguageSwitcherLink(markdown, targetBasename) {
  const prose = stripFencedCodeBlocks(markdown);
  const re = new RegExp(`\\[[^\\]]+\\]\\((?:\\.\\/)?${escapeRegExp(targetBasename)}(?:#[^)]*)?\\)`);
  return re.test(prose);
}

/**
 * Strict RFC 8259 duplicate-key scanner for JSON text.
 * Unlike `JSON.parse()` (which silently keeps the last key), this reports every
 * duplicate object key path found within the same object scope.
 *
 * @param {string} raw
 * @param {{ maxDepth?: number }} [options]
 * @returns {string[]}
 */
export function findDuplicateJsonKeys(raw, { maxDepth = 64 } = {}) {
  let i = 0;
  const len = raw.length;
  const duplicates = [];

  const checkDepth = (nextDepth) => {
    if (nextDepth > maxDepth) {
      const err = new Error(`JSON nesting depth exceeds maximum of ${maxDepth}`);
      err.code = 'json-too-deep';
      throw err;
    }
  };

  const skipWs = () => {
    while (i < len) {
      const ch = raw.charCodeAt(i);
      if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) i += 1;
      else break;
    }
  };

  const readString = () => {
    const start = i;
    if (raw[i] !== '"') {
      throw new Error(`Expected '"' at offset ${i}`);
    }
    i += 1;
    while (i < len) {
      const ch = raw[i];
      if (ch === '\\') {
        i += 2;
      } else if (ch === '"') {
        i += 1;
        return JSON.parse(raw.slice(start, i));
      } else {
        i += 1;
      }
    }
    throw new Error(`Unterminated string starting at offset ${start}`);
  };

  const parseValue = (jsonPath, depth = 0) => {
    skipWs();
    if (i >= len) throw new Error(`Unexpected end of JSON at offset ${i}`);
    const ch = raw[i];
    if (ch === '{') {
      checkDepth(depth + 1);
      i += 1;
      skipWs();
      const seen = new Set();
      if (raw[i] === '}') {
        i += 1;
        return;
      }
      while (i < len) {
        skipWs();
        const key = readString();
        const childPath = jsonPath ? `${jsonPath}.${key}` : key;
        if (seen.has(key)) {
          duplicates.push(childPath);
        } else {
          seen.add(key);
        }
        skipWs();
        if (raw[i] !== ':') throw new Error(`Expected ':' at offset ${i}`);
        i += 1;
        parseValue(childPath, depth + 1);
        skipWs();
        if (raw[i] === ',') {
          i += 1;
        } else if (raw[i] === '}') {
          i += 1;
          return;
        } else {
          throw new Error(`Expected ',' or '}' at offset ${i}`);
        }
      }
      throw new Error(`Unterminated object at ${jsonPath || '$'}`);
    }
    if (ch === '[') {
      checkDepth(depth + 1);
      i += 1;
      skipWs();
      if (raw[i] === ']') {
        i += 1;
        return;
      }
      let idx = 0;
      while (i < len) {
        parseValue(`${jsonPath}[${idx}]`, depth + 1);
        idx += 1;
        skipWs();
        if (raw[i] === ',') {
          i += 1;
        } else if (raw[i] === ']') {
          i += 1;
          return;
        } else {
          throw new Error(`Expected ',' or ']' at offset ${i}`);
        }
      }
      throw new Error(`Unterminated array at ${jsonPath || '$'}`);
    }
    if (ch === '"') {
      readString();
      return;
    }
    if (raw.startsWith('true', i)) {
      i += 4;
      return;
    }
    if (raw.startsWith('false', i)) {
      i += 5;
      return;
    }
    if (raw.startsWith('null', i)) {
      i += 4;
      return;
    }
    const numMatch = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(raw.slice(i));
    if (numMatch) {
      i += numMatch[0].length;
      return;
    }
    throw new Error(`Unexpected token '${ch}' at offset ${i}`);
  };

  parseValue('');
  skipWs();
  if (i !== len) {
    throw new Error(`Unexpected trailing content at offset ${i}`);
  }
  return duplicates;
}

async function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  const raw = await fs.readFile(full, 'utf8');
  if (ZERO_WIDTH_RE.test(raw)) {
    throw new Error(`${relPath}: contains forbidden zero-width characters`);
  }
  const dupKeys = findDuplicateJsonKeys(raw);
  if (dupKeys.length > 0) {
    throw new Error(`${relPath}: contains duplicate JSON key(s): ${dupKeys.join(', ')}`);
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

  const ajvStrict = new Ajv2020({ strict: true, allErrors: true });
  const registrySourcesSchema = await readJson('registry/sources.schema.json');
  const registryPluginsSchema = await readJson('registry/plugins.schema.json');
  const validateRegistrySources = ajvStrict.compile(registrySourcesSchema);
  const validateRegistryPlugins = ajvStrict.compile(registryPluginsSchema);

  const registryChecks = [
    ['registry/sources.json', validateRegistrySources],
    ['registry/plugins.json', validateRegistryPlugins],
  ];
  let registryFilesValidated = 0;
  for (const [regFile, validateReg] of registryChecks) {
    registryFilesValidated += 1;
    const regDoc = await readJson(regFile);
    if (!validateReg(regDoc)) {
      failures.push(`Registry schema failed (${regFile}): ${formatErrors(validateReg.errors)}`);
      continue;
    }
    const seenRegIds = new Set();
    for (const entry of regDoc.plugins ?? []) {
      if (seenRegIds.has(entry.id)) {
        failures.push(`Duplicate plugin id "${entry.id}" in ${regFile}`);
      }
      seenRegIds.add(entry.id);
    }
  }

  const seenIds = new Set();
  let totalSuites = 0;
  let totalCases = 0;
  let schemaCasesRun = 0;
  let semanticCasesRun = 0;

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
            const validatorRes = validateDshOffline(tc.input.dsh, { packageName: tc.input.packageName });
            if (validatorRes.ok !== tc.expect.schemaValid) {
              failures.push(
                `[${file} :: ${tc.id}] zero-dep validator ok expected ${tc.expect.schemaValid}, got ${validatorRes.ok}` +
                  (validatorRes.ok ? '' : ` (${validatorRes.errors.map((e) => `${e.code}:${e.field}`).join('; ')})`),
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

        if (layer === '02-static-semantics') {
          semanticCasesRun += 1;
          const res = validateDshOffline(tc.input.dsh, { packageName: tc.input.packageName });
          if (typeof tc.expect.offlineValid === 'boolean' && res.ok !== tc.expect.offlineValid) {
            failures.push(
              `[${file} :: ${tc.id}] offlineValid expected ${tc.expect.offlineValid}, got ${res.ok}` +
                ` (diags: ${res.diagnostics.map((d) => `${d.severity}:${d.code}`).join(', ') || 'none'})`,
            );
          }
          if (typeof tc.expect.validAreaCount === 'number' && res.areas !== tc.expect.validAreaCount) {
            failures.push(
              `[${file} :: ${tc.id}] validAreaCount expected ${tc.expect.validAreaCount}, got ${res.areas}`,
            );
          }
          if (typeof tc.expect.areasTruncated === 'number' && res.areasTruncated !== tc.expect.areasTruncated) {
            failures.push(
              `[${file} :: ${tc.id}] areasTruncated expected ${tc.expect.areasTruncated}, got ${res.areasTruncated}`,
            );
          }
          const diagSpec = tc.expect.diagnostics;
          if (diagSpec) {
            const minSev = diagSpec.minSeverity;
            const matchesSeverity = (sev) => {
              if (!minSev || minSev === 'warning') return sev === 'warning' || sev === 'error';
              return sev === 'error';
            };
            for (const reqCode of diagSpec.requiredCodes ?? []) {
              const found = res.diagnostics.some((d) => d.code === reqCode && matchesSeverity(d.severity));
              if (!found) {
                failures.push(
                  `[${file} :: ${tc.id}] missing required diagnostic "${reqCode}" (minSeverity=${minSev ?? 'warning'}); ` +
                    `got [${res.diagnostics.map((d) => `${d.severity}:${d.code}`).join(', ')}]`,
                );
              }
            }
            for (const forbCode of diagSpec.forbiddenCodes ?? []) {
              if (res.diagnostics.some((d) => d.code === forbCode)) {
                failures.push(`[${file} :: ${tc.id}] unexpected forbidden diagnostic "${forbCode}"`);
              }
            }
          }
        }
      }
    }
  }

  let examplesRun = 0;
  for (const sub of ['examples/v1', 'examples/v2', 'examples/v3']) {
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
      const res = validateDshOffline(doc, sub === 'examples/v3' ? { strict: true } : undefined);
      if (!res.ok || res.warnings.length > 0) {
        failures.push(
          `Example failed zero-dep validator (${file}): ${res.diagnostics.map((d) => `${d.severity}:${d.code}:${d.field}`).join('; ')}`,
        );
      }
    }
  }

  const warnings = [];
  const pkg = await readJson('package.json');
  const changelog = await fs.readFile(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  if (!changelog.includes(`## [${pkg.version}]`)) {
    failures.push(`CHANGELOG.md missing release section "## [${pkg.version}]"`);
  }

  // Separate checks: npm package SemVer vs. Protocol wire versions.
  const versionDocs = ['README.md', 'README.zh-CN.md', 'docs/compatibility.md', 'docs/compatibility.zh-CN.md'];
  for (const docFile of versionDocs) {
    let text;
    try {
      text = await fs.readFile(path.join(ROOT, docFile), 'utf8');
    } catch {
      failures.push(`Missing version-tracked doc: ${docFile}`);
      continue;
    }
    if (!hasPackageVersionRef(text, pkg.version)) {
      failures.push(`${docFile} does not reference current npm package version v${pkg.version}`);
    }
    for (const v of SUPPORTED_DATA_DIRS_VERSIONS) {
      if (!hasWireVersionRef(text, v)) {
        failures.push(`${docFile} does not explicitly reference supported protocol wire version ${v}`);
      }
    }
  }

  // Reserved Registry placeholder markers in bilingual READMEs.
  for (const readmeFile of ['README.md', 'README.zh-CN.md']) {
    const text = await fs.readFile(path.join(ROOT, readmeFile), 'utf8');
    const markerError = validateRegistryMarkers(text);
    if (markerError !== null) {
      failures.push(`${readmeFile} invalid Registry markers: ${markerError}`);
    }
  }

  // Bilingual pair existence, mutual language links, heading alignment, and code-block warning check.
  let bilingualPairsChecked = 0;
  for (const [enRel, zhRel] of BILINGUAL_DOC_PAIRS) {
    bilingualPairsChecked += 1;
    let enText;
    let zhText;
    try {
      enText = await fs.readFile(path.join(ROOT, enRel), 'utf8');
    } catch {
      failures.push(`Missing English doc in bilingual pair: ${enRel}`);
      continue;
    }
    try {
      zhText = await fs.readFile(path.join(ROOT, zhRel), 'utf8');
    } catch {
      failures.push(`Missing Chinese doc in bilingual pair: ${zhRel}`);
      continue;
    }
    const enBase = path.basename(enRel);
    const zhBase = path.basename(zhRel);
    if (!hasLanguageSwitcherLink(enText, zhBase)) {
      failures.push(`${enRel} missing Markdown language switcher link to ${zhBase}`);
    }
    if (!hasLanguageSwitcherLink(zhText, enBase)) {
      failures.push(`${zhRel} missing Markdown language switcher link to ${enBase}`);
    }
    const enHeadings = extractHeadingStructure(enText);
    const zhHeadings = extractHeadingStructure(zhText);
    if (enHeadings.length !== zhHeadings.length) {
      failures.push(
        `Bilingual heading count mismatch (${enRel}: ${enHeadings.length} vs ${zhRel}: ${zhHeadings.length})`,
      );
    } else {
      for (let i = 0; i < enHeadings.length; i += 1) {
        const eh = enHeadings[i];
        const zh = zhHeadings[i];
        if (eh.level !== zh.level || eh.number !== zh.number) {
          failures.push(
            `Bilingual heading mismatch at index ${i} (${enRel}: H${eh.level} ${eh.number ?? '-'} vs ${zhRel}: H${zh.level} ${zh.number ?? '-'})`,
          );
          break;
        }
      }
    }
    const enBlocks = countFencedCodeBlocks(enText);
    const zhBlocks = countFencedCodeBlocks(zhText);
    if (enBlocks !== zhBlocks) {
      warnings.push(
        `Bilingual fenced code-block count mismatch (${enRel}: ${enBlocks} vs ${zhRel}: ${zhBlocks})`,
      );
    }
  }

  const mdFiles = await listMarkdownFiles();
  let linksChecked = 0;
  const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  for (const relMd of mdFiles) {
    const content = await fs.readFile(path.join(ROOT, relMd), 'utf8');
    // Strip fenced code blocks so illustrative snippets are not treated as real links.
    const withoutFences = stripFencedCodeBlocks(content);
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

  for (const w of warnings) {
    process.stderr.write(`WARN: ${w}\n`);
  }

  if (failures.length > 0) {
    for (const f of failures) {
      process.stderr.write(`FAIL: ${f}\n`);
    }
    process.stderr.write(`\nSummary: ${failures.length} failure(s), ${warnings.length} warning(s).\n`);
    process.exit(1);
  }

  process.stdout.write(
    `OK: 5 schemas compiled (3 protocol/suite + 2 registry strict); ${totalSuites} suites (${totalCases} cases, ${schemaCasesRun} schema via Ajv + zero-dep cross-check, ${semanticCasesRun} static-semantic executed); ${examplesRun} examples validated; ${registryFilesValidated} registry files validated; ${bilingualPairsChecked} bilingual doc pairs checked (${warnings.length} warning(s)); ${linksChecked} relative Markdown links checked across ${mdFiles.length} files.\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
