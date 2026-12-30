import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import {
  findDuplicateJsonKeys,
  hasLanguageSwitcherLink,
} from '../conformance/run-schema-suite.mjs';
import {
  MAX_MANIFEST_BYTES,
  MAX_CATALOG_SCAN_PER_RUN,
  isValidRepoSlug,
  isValidManifestPath,
  encodePathSegments,
  canonicalPluginId,
  parseAwesomeCatalogEntry,
  sanitizeDisplayText,
  evaluateRawManifestBuffer,
  transitionPluginRecord,
  mergeDiscoverySources,
  fetchBufferWithLimit,
  syncAwesomeCatalog,
  fetchGitHubPluginData,
  searchGitHubCandidates,
  scanCatalogCandidates,
  runSync,
} from '../scripts/sync-registry.mjs';
import {
  assertSafeGitHubUrl,
  escapeMarkdownCell,
  renderCompatiblePluginsPage,
  renderReadmeRegistryBlock,
  replaceReadmeRegistrySection,
  applyRenderedOutputs,
  runRender,
} from '../scripts/render-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHA40_A = 'a'.repeat(40);
const SHA40_B = 'b'.repeat(40);
const SHA64_1 = '1'.repeat(64);
const SHA64_2 = '2'.repeat(64);
const NOW_ISO = '2026-12-29T12:00:00Z';

const tmpDirs = [];
function makeTmpDir(prefix = 'dsh-reg-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeResponse(body, { status = 200, headers = {} } = {}) {
  const hdrs = new Headers(headers);
  const buf = body === null || body === undefined
    ? null
    : Buffer.isBuffer(body)
      ? body
      : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: hdrs,
    async arrayBuffer() {
      return buf ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : new ArrayBuffer(0);
    },
    body: buf
      ? new ReadableStream({
          start(controller) {
            controller.enqueue(buf);
            controller.close();
          },
        })
      : null,
  };
}

function loadSchemaValidators() {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  const sourcesSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/sources.schema.json'), 'utf8'));
  const pluginsSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/plugins.schema.json'), 'utf8'));
  return {
    validateSources: ajv.compile(sourcesSchema),
    validatePlugins: ajv.compile(pluginsSchema),
  };
}

function makeSampleVerified({ id = 'owner/pkg', repo = 'owner/pkg', manifestPath = 'package.json', packageName = 'pkg', areaCount = 2, protocolVersion = 2 } = {}) {
  return {
    id,
    repo,
    repoUrl: `https://github.com/${repo}`,
    packageName,
    status: 'verified',
    verificationLevel: 'static-only',
    endToEndTested: false,
    protocolVersion,
    declaredDirs: [{ path: 'data', root: 'dshHome', role: 'config', childCount: Math.max(0, areaCount - 1) }],
    areaCount,
    strictPassed: true,
    warningCount: 0,
    strictWarningCount: 0,
    errors: [],
    staleReason: null,
    source: 'seed',
    discoveredBy: ['seed'],
    upstreamCategory: 'tools',
    summary: { en: 'Sample plugin', zh: '示例插件' },
    evidence: {
      repo,
      defaultBranch: 'main',
      commitSha: SHA40_A,
      manifestPath,
      manifestUrl: `https://github.com/${repo}/blob/${SHA40_A}/${encodePathSegments(manifestPath)}`,
      manifestSha256: SHA64_1,
      manifestBytes: 1200,
      latestTag: 'v1.0.0',
      validatorVersion: '1.2.0',
      verifiedAt: NOW_ISO,
      trackingUrl: null,
    },
    lastVerified: {
      commitSha: SHA40_A,
      manifestPath,
      manifestSha256: SHA64_1,
      protocolVersion,
      areaCount,
      validatorVersion: '1.2.0',
      verifiedAt: NOW_ISO,
    },
  };
}

after(() => {
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Registry Schemas (sources.schema.json & plugins.schema.json)', () => {
  it('compiles both schemas cleanly with zero duplicate JSON keys and validates sources.json', () => {
    for (const rel of ['registry/sources.schema.json', 'registry/plugins.schema.json', 'registry/sources.json']) {
      const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.deepEqual(findDuplicateJsonKeys(raw), [], `duplicate keys in ${rel}`);
    }
    const { validateSources } = loadSchemaValidators();
    const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/sources.json'), 'utf8'));
    assert.equal(sources.$schema, './sources.schema.json');
    assert.equal(Boolean(validateSources(sources)), true, JSON.stringify(validateSources.errors));
    assert.equal(sources.plugins.length, 9);
    assert.equal(new Set(sources.plugins.map((p) => p.id)).size, 9);
  });

  it('compiles both registry schemas under Ajv strict: true and validates registry/plugins.json', () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    const sourcesSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/sources.schema.json'), 'utf8'));
    const pluginsSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/plugins.schema.json'), 'utf8'));
    assert.doesNotThrow(() => ajv.compile(sourcesSchema));
    const validatePlugins = ajv.compile(pluginsSchema);

    const raw = fs.readFileSync(path.join(ROOT, 'registry/plugins.json'), 'utf8');
    assert.deepEqual(findDuplicateJsonKeys(raw), [], 'duplicate keys in registry/plugins.json');
    const pluginsDoc = JSON.parse(raw);
    assert.equal(Boolean(validatePlugins(pluginsDoc)), true, JSON.stringify(validatePlugins.errors));
    assert.equal(pluginsDoc.$schema, './plugins.schema.json');
    const pluginIds = pluginsDoc.plugins.map((p) => p.id);
    assert.ok(pluginsDoc.plugins.length >= 9, 'registry must contain at least the seed plugins');
    assert.equal(new Set(pluginIds).size, pluginIds.length, 'plugin ids must be unique');
    assert.equal(pluginsDoc.plugins.every((p) => p.endToEndTested === false), true);
  });

  it('accepts valid 4-state records and rejects invalid invariants/transient fields', () => {
    const { validatePlugins } = loadSchemaValidators();
    const verified = makeSampleVerified();
    const wrap = (plugin) => ({
      $schema: './plugins.schema.json',
      schemaVersion: 1,
      validatorVersion: '1.2.0',
      upstreamCatalogs: {},
      plugins: [plugin],
    });

    assert.equal(Boolean(validatePlugins(wrap(verified))), true);
    assert.equal(Boolean(validatePlugins(wrap({
      ...verified,
      status: 'discovered',
      verificationLevel: 'none',
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      lastVerified: null,
    }))), true);
    assert.equal(Boolean(validatePlugins(wrap({
      ...verified,
      status: 'rejected',
      errors: [{ code: 'invalid-path', field: 'path', path: '../x' }],
    }))), true);
    assert.equal(Boolean(validatePlugins(wrap({
      ...verified,
      status: 'stale',
      staleReason: 'repo-not-found',
    }))), true);

    assert.equal(Boolean(validatePlugins(wrap({ ...verified, endToEndTested: true }))), false);
    assert.equal(Boolean(validatePlugins(wrap({ ...verified, consecutiveFailures: 1 }))), false);
    assert.equal(Boolean(validatePlugins(wrap({ ...verified, lastVerified: null }))), false);
    assert.equal(Boolean(validatePlugins(wrap({ ...verified, status: 'stale', staleReason: null }))), false);
    assert.equal(Boolean(validatePlugins(wrap({
      ...verified,
      status: 'discovered',
      verificationLevel: 'none',
      lastVerified: verified.lastVerified,
    }))), false);
    assert.equal(Boolean(validatePlugins(wrap({
      ...verified,
      evidence: { ...verified.evidence, manifestPath: '../evil/package.json' },
    }))), false);
  });
});

describe('Sync Engine: path safety, dedup, Unicode/NUL & raw SHA-256', () => {
  it('validates repo slugs, manifest paths, segment encoding, and awesome-dsh-plugin URLs', () => {
    assert.equal(isValidRepoSlug('PC2005-cloud/dsh-pet'), true);
    assert.equal(isValidRepoSlug('../evil'), false);
    assert.equal(isValidRepoSlug('owner/..'), false);
    assert.equal(isValidRepoSlug('owner/repo/extra'), false);

    assert.equal(isValidManifestPath('package.json'), true);
    assert.equal(isValidManifestPath('packages/dsh-pet/package.json'), true);
    assert.equal(isValidManifestPath('../package.json'), false);
    assert.equal(isValidManifestPath('/package.json'), false);
    assert.equal(isValidManifestPath('dir\\package.json'), false);
    assert.equal(isValidManifestPath('dir/other.json'), false);
    assert.equal(isValidManifestPath('dir?x=1/package.json'), false);
    assert.equal(isValidManifestPath(' pkg/package.json'), false);

    assert.equal(encodePathSegments('release/v1.0#beta'), 'release/v1.0%23beta');
    assert.equal(canonicalPluginId('PC2005-cloud/dsh-pet', 'dsh-pet/package.json'), 'pc2005-cloud/dsh-pet:dsh-pet/package.json');

    const rootEntry = parseAwesomeCatalogEntry({ url: 'https://github.com/o/r', category: 'tools', description: { en: 'Tool', zh: '工具' } });
    assert.equal(rootEntry.manifestPath, 'package.json');
    const subEntry = parseAwesomeCatalogEntry({ url: 'https://github.com/PC2005-cloud/dsh-pet/tree/main/dsh-pet', category: 'fun' });
    assert.equal(subEntry.manifestPath, 'dsh-pet/package.json');
    assert.equal(parseAwesomeCatalogEntry({ url: 'https://evil.com/o/r' }), null);
    assert.equal(parseAwesomeCatalogEntry({ url: 'https://github.com/o/r/tree/main/../secret' }), null);
  });

  it('merges discovery sources by priority, deduplicates case-insensitively, and filters ignoreRepos', () => {
    const merged = mergeDiscoverySources(
      [
        [{ repo: 'Owner/Pkg', manifestPath: 'package.json', source: 'github-search' }],
        [{ repo: 'owner/pkg', manifestPath: 'package.json', source: 'awesome-dsh-plugin', upstreamCategory: 'memory', summary: { en: 'Upstream' } }],
        [{ repo: 'owner/pkg', manifestPath: 'package.json', source: 'seed', summary: { en: 'Seed override' }, trackingUrl: 'https://github.com/owner/pkg/pull/1' }],
        [{ repo: 'owner/pkg', manifestPath: 'sub/package.json', source: 'seed' }],
        [{ repo: 'Ignored/Repo', manifestPath: 'package.json', source: 'seed' }],
      ],
      ['ignored/repo'],
    );
    assert.equal(merged.length, 2);
    assert.equal(merged[0].id, 'owner/pkg');
    assert.equal(merged[0].source, 'seed');
    assert.equal(merged[0].summary.en, 'Seed override');
    assert.equal(merged[0].upstreamCategory, 'memory');
    assert.deepEqual(merged[0].discoveredBy, ['awesome-dsh-plugin', 'github-search', 'seed']);
    assert.equal(merged[1].id, 'owner/pkg:sub/package.json');
  });

  it('handles normal Unicode, zero-width chars, UTF-8 BOM, NUL bytes, raw SHA-256, duplicate keys, depth, and size limits', () => {
    const normalBuf = Buffer.from(JSON.stringify({
      name: 'unicode-plugin',
      description: '中文插件 🚀',
      dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.unicode', role: 'config' }] },
    }), 'utf8');
    const normal = evaluateRawManifestBuffer(normalBuf, { validatorVersion: '1.2.0' });
    assert.equal(normal.event, 'E2');
    assert.equal(normal.manifestSha256, sha256(normalBuf));

    const zwBuf = Buffer.from(`\uFEFF${JSON.stringify({
      name: 'zw\u200B-plugin',
      description: 'Family 👨‍👩‍👧\u200D test\u2060',
      dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.zw', role: 'assets' }] },
    })}`, 'utf8');
    const zw = evaluateRawManifestBuffer(zwBuf, { validatorVersion: '1.2.0' });
    assert.equal(zw.event, 'E2');
    assert.equal(zw.manifestSha256, sha256(zwBuf));
    assert.equal(zw.manifestBytes, zwBuf.length);
    assert.equal(zw.packageName, 'zw-plugin');
    assert.equal(sanitizeDisplayText('A\u200BB\u202EC<img src=x>\nD'), 'ABC D');

    const nulBuf = Buffer.from('{"name":"nul\u0000bad","dsh":{"dataDirs":[{"path":".a"}]}}', 'utf8');
    const nul = evaluateRawManifestBuffer(nulBuf, { validatorVersion: '1.2.0' });
    assert.equal(nul.event, 'E3');
    assert.equal(nul.manifestSha256, sha256(nulBuf));
    assert.equal(nul.errors[0].code, 'invalid-manifest-control-char');

    const dupBuf = Buffer.from('{"name":"dup","dsh":{"dataDirs":[{"path":".a"},{"path":".b"}],"dataDirs":[{"path":".c"}]}}', 'utf8');
    const dup = evaluateRawManifestBuffer(dupBuf, { validatorVersion: '1.2.0' });
    assert.equal(dup.event, 'E3');
    assert.equal(dup.errors[0].code, 'duplicate-json-key');

    const deepBuf = Buffer.from(`${'['.repeat(65)}${']'.repeat(65)}`, 'utf8');
    const deep = evaluateRawManifestBuffer(deepBuf, { validatorVersion: '1.2.0' });
    assert.equal(deep.event, 'E3');
    assert.equal(deep.errors[0].code, 'json-too-deep');
    assert.deepEqual(findDuplicateJsonKeys(`${'['.repeat(64)}${']'.repeat(64)}`, { maxDepth: 64 }), []);

    const bigBuf = Buffer.alloc(MAX_MANIFEST_BYTES + 1, 0x20);
    const big = evaluateRawManifestBuffer(bigBuf, { validatorVersion: '1.2.0' });
    assert.equal(big.event, 'E3');
    assert.equal(big.manifestSha256, sha256(bigBuf));
    assert.equal(big.errors[0].code, 'manifest-too-large');

    const noDeclBuf = Buffer.from(JSON.stringify({ name: 'plain', dsh: { bundle: { patch: './x.yml' } } }), 'utf8');
    assert.equal(evaluateRawManifestBuffer(noDeclBuf, { validatorVersion: '1.2.0' }).event, 'E1');
  });
});

describe('Sync Engine: 4-state FSM & immutable lastVerified', () => {
  it('covers all key state transitions while never corrupting lastVerified on non-E2 events', () => {
    const candidate = { id: 'o/p', repo: 'o/p', manifestPath: 'package.json', source: 'seed', discoveredBy: ['seed'] };
    const meta1 = { repo: 'o/p', defaultBranch: 'main', commitSha: SHA40_A, latestTag: 'v1.0.0' };
    const meta2 = { repo: 'o/p', defaultBranch: 'main', commitSha: SHA40_B, latestTag: 'v1.1.0' };
    const evalOk = evaluateRawManifestBuffer(Buffer.from(JSON.stringify({
      name: 'p',
      dsh: { dataDirsVersion: 2, dataDirs: [{ path: 'p', root: 'dshHome', exclude: ['*secret*'] }] },
    })), { validatorVersion: '1.2.0' });
    const evalFail = evaluateRawManifestBuffer(Buffer.from(JSON.stringify({
      name: 'p',
      dsh: { dataDirsVersion: 1, dataDirs: [{ path: '/bad' }] },
    })), { validatorVersion: '1.2.0' });
    const evalNone = { manifestSha256: SHA64_2, manifestBytes: 24, packageName: 'p' };

    const fromNewE1 = transitionPluginRecord({ prevRecord: null, candidate, event: 'E1', evalResult: evalNone, repoMeta: meta1, validatorVersion: '1.2.0', nowIso: NOW_ISO });
    assert.equal(fromNewE1.status, 'discovered');
    assert.equal(fromNewE1.lastVerified, null);

    const fromNewE3 = transitionPluginRecord({ prevRecord: null, candidate, event: 'E3', evalResult: evalFail, repoMeta: meta1, validatorVersion: '1.2.0', nowIso: NOW_ISO });
    assert.equal(fromNewE3.status, 'rejected');
    assert.equal(fromNewE3.lastVerified, null);

    // rejected without lastVerified + E1 -> discovered
    const rejToDisc = transitionPluginRecord({ prevRecord: fromNewE3, candidate, event: 'E1', evalResult: evalNone, repoMeta: meta2, validatorVersion: '1.2.0', nowIso: NOW_ISO });
    assert.equal(rejToDisc.status, 'discovered');
    assert.equal(rejToDisc.lastVerified, null);

    // discovered + E5 -> stays discovered
    const discE5 = transitionPluginRecord({ prevRecord: fromNewE1, candidate, event: 'E5', staleReason: 'repo-not-found', validatorVersion: '1.2.0', nowIso: NOW_ISO });
    assert.equal(discE5.status, 'discovered');
    assert.equal(discE5.lastVerified, null);

    // discovered + E2 -> verified (creates lastVerified)
    const verified = transitionPluginRecord({ prevRecord: fromNewE1, candidate, event: 'E2', evalResult: evalOk, repoMeta: meta1, validatorVersion: '1.2.0', nowIso: NOW_ISO });
    assert.equal(verified.status, 'verified');
    assert.equal(verified.verificationLevel, 'static-only');
    assert.equal(verified.endToEndTested, false);
    const savedSnapshot = structuredClone(verified.lastVerified);

    // Non-E2 events on verified MUST preserve lastVerified byte-for-byte
    const verE4 = transitionPluginRecord({ prevRecord: verified, candidate, event: 'E4', validatorVersion: '1.2.0', nowIso: '2026-12-30T00:00:00Z' });
    assert.equal(verE4.status, 'verified');
    assert.deepEqual(verE4.lastVerified, savedSnapshot);

    const verE6 = transitionPluginRecord({ prevRecord: verified, candidate, event: 'E6', repoMeta: meta1, validatorVersion: '1.2.0', nowIso: '2026-12-30T00:00:00Z' });
    assert.deepEqual(verE6.lastVerified, savedSnapshot);

    const verE5 = transitionPluginRecord({ prevRecord: verified, candidate, event: 'E5', staleReason: 'fetch-unreachable', validatorVersion: '1.2.0', nowIso: '2026-12-30T00:00:00Z' });
    assert.equal(verE5.status, 'stale');
    assert.equal(verE5.staleReason, 'fetch-unreachable');
    assert.deepEqual(verE5.lastVerified, savedSnapshot);

    const verE3 = transitionPluginRecord({ prevRecord: verified, candidate, event: 'E3', evalResult: evalFail, repoMeta: meta2, validatorVersion: '1.2.0', nowIso: '2026-12-30T00:00:00Z' });
    assert.equal(verE3.status, 'rejected');
    assert.deepEqual(verE3.lastVerified, savedSnapshot);

    const verE1 = transitionPluginRecord({ prevRecord: verified, candidate, event: 'E1', evalResult: evalNone, repoMeta: meta2, validatorVersion: '1.2.0', nowIso: '2026-12-30T00:00:00Z' });
    assert.equal(verE1.status, 'rejected');
    assert.equal(verE1.errors[0].code, 'missing-data-dirs');
    assert.deepEqual(verE1.lastVerified, savedSnapshot);

    // rejected WITH lastVerified + E5 -> stale preserving lastVerified
    const rejToStale = transitionPluginRecord({ prevRecord: verE3, candidate, event: 'E5', staleReason: 'manifest-not-found', validatorVersion: '1.2.0', nowIso: '2026-12-31T00:00:00Z' });
    assert.equal(rejToStale.status, 'stale');
    assert.equal(rejToStale.staleReason, 'manifest-not-found');
    assert.deepEqual(rejToStale.lastVerified, savedSnapshot);

    // Only E2 updates lastVerified
    const recovered = transitionPluginRecord({ prevRecord: verE5, candidate, event: 'E2', evalResult: evalOk, repoMeta: meta2, validatorVersion: '1.2.0', nowIso: '2026-12-31T01:00:00Z' });
    assert.equal(recovered.status, 'verified');
    assert.equal(recovered.staleReason, null);
    assert.equal(recovered.lastVerified.commitSha, SHA40_B);
    assert.equal(recovered.lastVerified.verifiedAt, '2026-12-31T01:00:00Z');
  });
});

describe('Sync Engine: upstream catalog, network error matrix & offline runSync', () => {
  it('supports catalogSha short-circuit, pluginsJsonSha256 dedup, version-locked jsDelivr, 304 fallback, and outage safety', async () => {
    const feed = {
      id: 'awesome-dsh-plugin',
      type: 'awesome-dsh-plugin-catalog',
      enabled: true,
      metaUrl: 'https://registry.npmjs.org/dsh-plugin-catalog/latest',
      versionedUrlTemplate: 'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog@{version}/plugins.json',
      urls: [
        'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/plugins.json',
        'https://awesome-dsh-plugin.com/plugins.json',
      ],
    };
    const catalogJson = JSON.stringify({ plugins: [{ url: 'https://github.com/o/p', category: 'tools', description: { en: 'Hi' } }] });
    const catalogSha = SHA64_1;
    const pluginsSha = sha256(Buffer.from(catalogJson, 'utf8'));
    const noSleep = async () => {};

    // 1. catalogSha match short-circuits without fetching plugins.json
    const calls1 = [];
    const r1 = await syncAwesomeCatalog({
      feed,
      prevCatalogState: { catalogVersion: '2026.1229.1', catalogSha, pluginsJsonSha256: pluginsSha },
      fetchImpl: async (u) => {
        calls1.push(u);
        return makeResponse({ version: '2026.1229.1', catalogSha });
      },
      sleepImpl: noSleep,
    });
    assert.equal(r1.status, 'unchanged-meta');
    assert.equal(calls1.length, 1);

    // 2. catalogSha changed but plugins.json identical -> unchanged-content
    const calls2 = [];
    const r2 = await syncAwesomeCatalog({
      feed,
      prevCatalogState: { catalogVersion: '2026.1229.1', catalogSha: SHA64_1, pluginsJsonSha256: pluginsSha },
      fetchImpl: async (u) => {
        calls2.push(u);
        if (u === feed.metaUrl) return makeResponse({ version: '2026.1229.2', catalogSha: SHA64_2 });
        return makeResponse(catalogJson, { headers: { etag: 'W/"abc"' } });
      },
      sleepImpl: noSleep,
    });
    assert.equal(r2.status, 'unchanged-content');
    assert.ok(calls2[1].includes('@2026.1229.2/plugins.json'));
    assert.equal(r2.ephemeralFeedState.etag, 'W/"abc"');

    // 3. meta down + jsDelivr down -> GitHub Pages fallback sends If-None-Match & handles 304
    const seenHeaders = {};
    const r3 = await syncAwesomeCatalog({
      feed,
      prevCatalogState: { catalogVersion: '2026.1229.1', catalogSha, pluginsJsonSha256: pluginsSha },
      ephemeralFeedState: { etag: 'W/"etag1"', lastModified: 'Tue, 29 Dec 2026 00:00:00 GMT' },
      fetchImpl: async (u, opts) => {
        if (u === feed.metaUrl) return makeResponse('err', { status: 503 });
        if (u.includes('cdn.jsdelivr.net')) return makeResponse('err', { status: 502 });
        seenHeaders.ifNoneMatch = opts.headers['If-None-Match'];
        seenHeaders.ifModifiedSince = opts.headers['If-Modified-Since'];
        return makeResponse(null, { status: 304 });
      },
      sleepImpl: noSleep,
    });
    assert.equal(r3.status, 'not-modified');
    assert.equal(seenHeaders.ifNoneMatch, 'W/"etag1"');
    assert.equal(seenHeaders.ifModifiedSince, 'Tue, 29 Dec 2026 00:00:00 GMT');

    // 4. Total outage preserves prevCatalogState
    const r4 = await syncAwesomeCatalog({
      feed,
      prevCatalogState: { catalogVersion: '2026.1229.1', catalogSha, pluginsJsonSha256: pluginsSha },
      fetchImpl: async () => { throw new Error('offline'); },
      sleepImpl: noSleep,
    });
    assert.equal(r4.status, 'error');
    assert.deepEqual(r4.catalogState, { catalogVersion: '2026.1229.1', catalogSha, pluginsJsonSha256: pluginsSha });
  });

  it('rejects upstream catalog JSON containing duplicate keys and falls back safely', async () => {
    const feed = {
      id: 'awesome-dsh-plugin',
      type: 'awesome-dsh-plugin-catalog',
      enabled: true,
      metaUrl: 'https://registry.npmjs.org/dsh-plugin-catalog/latest',
      versionedUrlTemplate: 'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog@{version}/plugins.json',
      urls: [
        'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/plugins.json',
        'https://awesome-dsh-plugin.com/plugins.json',
      ],
    };
    const noSleep = async () => {};
    const prevCatalogState = {
      catalogVersion: '2026.1229.1',
      catalogSha: SHA64_1,
      pluginsJsonSha256: sha256(Buffer.from('previous catalog', 'utf8')),
    };
    const validCatalog = JSON.stringify({
      plugins: [{ url: 'https://github.com/o/p', category: 'tools', description: { en: 'Hi' } }],
    });
    const duplicateTopLevel = '{"plugins":[],"plugins":[{"url":"https://github.com/o/p","category":"tools","description":{"en":"Hi"}}]}';
    const duplicateNested = '{"plugins":[{"url":"https://github.com/o/p","url":"https://github.com/o/p2","category":"tools","description":{"en":"Hi"}}]}';

    // 1. Every catalog URL contains duplicate keys -> rejected, state preserved, no entries
    const r1 = await syncAwesomeCatalog({
      feed,
      prevCatalogState,
      fetchImpl: async (u) => {
        if (u === feed.metaUrl) return makeResponse({ version: '2026.1229.2', catalogSha: SHA64_2 });
        return makeResponse(duplicateTopLevel);
      },
      sleepImpl: noSleep,
    });
    assert.equal(r1.status, 'error');
    assert.deepEqual(r1.entries, []);
    assert.equal(r1.warning, 'catalog-duplicate-json-keys');
    assert.deepEqual(r1.catalogState, prevCatalogState);
    assert.equal(r1.ephemeralFeedState.lastError, 'catalog-duplicate-json-keys');

    // 2. Duplicate keys nested inside a catalog entry are also rejected
    const r2 = await syncAwesomeCatalog({
      feed,
      prevCatalogState,
      fetchImpl: async (u) => {
        if (u === feed.metaUrl) return makeResponse({ version: '2026.1229.2', catalogSha: SHA64_2 });
        return makeResponse(duplicateNested);
      },
      sleepImpl: noSleep,
    });
    assert.equal(r2.status, 'error');
    assert.equal(r2.warning, 'catalog-duplicate-json-keys');

    // 3. Primary URL has duplicate keys but the GitHub Pages fallback is clean -> updated from fallback
    const r3 = await syncAwesomeCatalog({
      feed,
      prevCatalogState,
      fetchImpl: async (u) => {
        if (u === feed.metaUrl) return makeResponse({ version: '2026.1229.2', catalogSha: SHA64_2 });
        if (u.includes('cdn.jsdelivr.net')) return makeResponse(duplicateTopLevel);
        return makeResponse(validCatalog);
      },
      sleepImpl: noSleep,
    });
    assert.equal(r3.status, 'updated');
    assert.equal(r3.warning, null);
    assert.equal(r3.entries.length, 1);
    assert.equal(r3.entries[0].repo, 'o/p');
  });

  it('handles streaming byte limits, retries, 404/410, default branch changes, and Code Search degradation', async () => {
    const noSleep = async () => {};

    // Streaming oversize abort
    const oversizeStream = makeResponse(Buffer.alloc(200, 0x61));
    const overRes = await fetchBufferWithLimit('https://example.com/big', {
      maxBytes: 100,
      fetchImpl: async () => oversizeStream,
      sleepImpl: noSleep,
    });
    assert.equal(overRes.ok, false);
    assert.equal(overRes.errorCode, 'response-too-large');

    // 503 then 200 retry
    let attempts5xx = 0;
    const okAfter5xx = await fetchBufferWithLimit('https://example.com/flaky', {
      fetchImpl: async () => {
        attempts5xx += 1;
        return attempts5xx === 1 ? makeResponse('down', { status: 503 }) : makeResponse('ok');
      },
      sleepImpl: noSleep,
    });
    assert.equal(okAfter5xx.ok, true);
    assert.equal(attempts5xx, 2);

    // 429 bounded retry
    let attempts429 = 0;
    const rlRes = await fetchBufferWithLimit('https://example.com/rl', {
      fetchImpl: async () => {
        attempts429 += 1;
        return makeResponse('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      },
      sleepImpl: noSleep,
    });
    assert.equal(rlRes.ok, false);
    assert.equal(rlRes.errorCode, 'http-429');
    assert.equal(attempts429, 2);

    // 404 repo vs manifest
    const cand = { id: 'o/r', repo: 'o/r', manifestPath: 'package.json', source: 'seed' };
    const repo404 = await fetchGitHubPluginData({
      candidate: cand,
      validatorVersion: '1.2.0',
      fetchImpl: async () => makeResponse('nf', { status: 404 }),
      sleepImpl: noSleep,
    });
    assert.equal(repo404.event, 'E5');
    assert.equal(repo404.staleReason, 'repo-not-found');

    const manifest404 = await fetchGitHubPluginData({
      candidate: cand,
      validatorVersion: '1.2.0',
      fetchImpl: async (u) => {
        if (u.endsWith('/repos/o/r')) return makeResponse({ full_name: 'o/r', default_branch: 'main' });
        if (u.includes('/git/ref/heads/main')) return makeResponse({ object: { sha: SHA40_A } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v1.0.0' }]);
        return makeResponse('nf', { status: 404 });
      },
      sleepImpl: noSleep,
    });
    assert.equal(manifest404.event, 'E5');
    assert.equal(manifest404.staleReason, 'manifest-not-found');

    // Default branch change master -> main triggers re-evaluation
    const prev = makeSampleVerified({ id: 'o/r', repo: 'o/r' });
    prev.evidence.defaultBranch = 'master';
    const branchChanged = await fetchGitHubPluginData({
      candidate: cand,
      prevRecord: prev,
      validatorVersion: '1.2.0',
      fetchImpl: async (u) => {
        if (u.endsWith('/repos/o/r')) return makeResponse({ full_name: 'o/r', default_branch: 'main' });
        if (u.includes('/git/ref/heads/main')) return makeResponse({ object: { sha: SHA40_A } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v1.0.0' }]);
        return makeResponse({ name: 'r', dsh: { dataDirsVersion: 2, dataDirs: [{ path: 'r', root: 'dshHome' }] } });
      },
      sleepImpl: noSleep,
    });
    assert.equal(branchChanged.event, 'E2');
    assert.equal(branchChanged.repoMeta.defaultBranch, 'main');

    // Code Search skips cleanly without token and degrades gracefully on 403
    assert.equal((await searchGitHubCandidates({ token: '' })).warning, 'code-search-skipped-no-token');
    const cs403 = await searchGitHubCandidates({
      token: 'fake',
      fetchImpl: async () => makeResponse('forbidden', { status: 403 }),
      sleepImpl: noSleep,
    });
    assert.match(cs403.warning, /code-search-http-403/);
  });

  it('runs full offline runSync with idempotency, ephemeral retry counter, stale transition, and global outage protection', async () => {
    const dir = makeTmpDir();
    const sourcesPath = path.join(dir, 'sources.json');
    const pluginsPath = path.join(dir, 'plugins.json');
    const statePath = path.join(dir, 'state.json');
    const pluginsSchemaPath = path.join(ROOT, 'registry/plugins.schema.json');

    fs.writeFileSync(sourcesPath, JSON.stringify({
      $schema: './sources.schema.json',
      schemaVersion: 1,
      feeds: [],
      ignoreRepos: [],
      plugins: [
        { id: 'o/a', repo: 'o/a', manifestPath: 'package.json', source: 'seed', addedAt: '2026-12-29' },
        { id: 'o/b', repo: 'o/b', manifestPath: 'package.json', source: 'seed', addedAt: '2026-12-29' },
      ],
    }));

    let failA = false;
    let failAll = false;
    const mockFetch = async (u) => {
      if (failAll) throw new Error('network down');
      if (failA && u.includes('/o/a')) return makeResponse('err', { status: 503 });
      if (u.includes('/repos/o/a')) {
        if (u.includes('/git/ref/')) return makeResponse({ object: { sha: SHA40_A } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v1.0.0' }]);
        if (u.includes('/contents/')) return makeResponse({ name: 'a', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.a', exclude: ['*secret*'] }] } });
        return makeResponse({ full_name: 'o/a', default_branch: 'main' });
      }
      if (u.includes('/repos/o/b')) {
        if (u.includes('/git/ref/')) return makeResponse({ object: { sha: SHA40_B } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v2.0.0' }]);
        if (u.includes('/contents/')) return makeResponse({ name: 'b', dsh: { dataDirsVersion: 2, dataDirs: [{ path: 'b', root: 'dshHome', exclude: ['*token*'] }] } });
        return makeResponse({ full_name: 'o/b', default_branch: 'main' });
      }
      return makeResponse('nf', { status: 404 });
    };

    const run1 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => NOW_ISO });
    assert.equal(run1.wrotePlugins, true);
    assert.equal(run1.count, 2);
    const savedRaw = fs.readFileSync(pluginsPath, 'utf8');
    assert.ok(!savedRaw.includes('consecutiveFailures'), 'transient counter must not leak into plugins.json');

    // Second identical run is zero-diff
    const run2 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T00:00:00Z' });
    assert.equal(run2.wrotePlugins, false);

    // 2 transient failures on o/a keep it verified while preserving lastVerified
    failA = true;
    await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T01:00:00Z' });
    const after2 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T02:00:00Z' });
    assert.equal(after2.pluginsDoc.plugins[0].status, 'verified');

    // 3rd transient failure transitions o/a to stale with lastVerified preserved
    const savedLV = structuredClone(after2.pluginsDoc.plugins[0].lastVerified);
    const after3 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T03:00:00Z' });
    assert.equal(after3.pluginsDoc.plugins[0].status, 'stale');
    assert.equal(after3.pluginsDoc.plugins[0].staleReason, 'fetch-unreachable');
    assert.deepEqual(after3.pluginsDoc.plugins[0].lastVerified, savedLV);

    // Global network outage aborts without overwriting plugins.json
    const beforeOutage = fs.readFileSync(pluginsPath, 'utf8');
    failAll = true;
    await assert.rejects(
      () => runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch }),
      /Global network outage/,
    );
    assert.equal(fs.readFileSync(pluginsPath, 'utf8'), beforeOutage);
  });

  it('scans unscanned catalog entries newest-first with a bounded budget and records progress', async () => {
    const noSleep = async () => {};
    const base = (repo, added) => ({
      id: repo.toLowerCase(),
      repo,
      manifestPath: 'package.json',
      source: 'awesome-dsh-plugin',
      added,
    });
    const entries = [
      base('o/old', '2026-08-01'),
      base('o/decl', '2026-12-28'),
      base('o/transient', '2026-11-01'),
      base('o/new', '2026-12-29'),
      base('o/mid', '2026-10-01'),
      base('o/scanned', '2026-12-30'),
      base('o/skip', '2026-12-31'),
    ];
    const calls = [];
    const fetchImpl = async (u) => {
      calls.push(u);
      if (u.includes('/o/transient/')) return makeResponse('down', { status: 503 });
      if (u.includes('/o/decl/')) {
        return makeResponse({ name: 'decl', dsh: { dataDirsVersion: 2, dataDirs: [{ path: 'decl', root: 'dshHome' }] } });
      }
      return makeResponse({ name: 'plain' });
    };
    const res = await scanCatalogCandidates({
      catalogEntries: entries,
      scannedIds: ['o/scanned'],
      skipIds: ['o/skip'],
      limit: 3,
      validatorVersion: '1.2.0',
      fetchImpl,
      sleepImpl: noSleep,
      concurrency: 2,
    });
    assert.equal(MAX_CATALOG_SCAN_PER_RUN, 5000);
    assert.equal(res.checked, 3);
    assert.equal(res.remaining, 2);
    assert.deepEqual(res.candidates.map((c) => c.id), ['o/decl']);
    assert.equal(res.candidates[0].source, 'awesome-dsh-plugin');
    assert.deepEqual([...res.scannedIds].sort(), ['o/decl', 'o/new']);
    assert.equal(res.warnings.length, 1);
    assert.match(res.warnings[0], /catalog-scan-http-503/);
    assert.equal(calls.some((u) => u.includes('/o/scanned/') || u.includes('/o/skip/')), false);
    assert.ok(calls.every((u) => u.startsWith('https://raw.githubusercontent.com/')));
  });

  it('treats only manifests that declare dsh.dataDirs as catalog candidates and marks definitive misses as scanned', async () => {
    const noSleep = async () => {};
    const entry = (id) => ({ id, repo: id, manifestPath: 'package.json', source: 'awesome-dsh-plugin', added: '2026-12-29' });
    const fetchImpl = async (u) => {
      if (u.includes('/o/valid/')) {
        return makeResponse({ name: 'valid', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.valid', exclude: ['*secret*'] }] } });
      }
      if (u.includes('/o/invalid/')) {
        return makeResponse({ name: 'invalid', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '../escape' }] } });
      }
      if (u.includes('/o/dup/')) return makeResponse('{"name":"dup","dsh":{"dataDirs":[],"dataDirs":[]}}');
      if (u.includes('/o/undeclared/')) return makeResponse({ name: 'plain', dsh: { other: true } });
      return makeResponse('nf', { status: 404 });
    };
    const res = await scanCatalogCandidates({
      catalogEntries: ['o/valid', 'o/invalid', 'o/dup', 'o/undeclared', 'o/missing'].map(entry),
      scannedIds: [],
      limit: 10,
      validatorVersion: '1.2.0',
      fetchImpl,
      sleepImpl: noSleep,
    });
    assert.deepEqual(res.candidates.map((c) => c.id).sort(), ['o/invalid', 'o/valid']);
    assert.deepEqual([...res.scannedIds].sort(), ['o/dup', 'o/invalid', 'o/missing', 'o/undeclared', 'o/valid']);
    assert.equal(res.remaining, 0);
    assert.deepEqual(res.warnings, []);
  });

  it('discovers declared plugins from the upstream catalog scan and keeps them across runs', async () => {
    const dir = makeTmpDir();
    const sourcesPath = path.join(dir, 'sources.json');
    const pluginsPath = path.join(dir, 'plugins.json');
    const statePath = path.join(dir, 'state.json');
    const pluginsSchemaPath = path.join(ROOT, 'registry/plugins.schema.json');
    fs.writeFileSync(sourcesPath, JSON.stringify({
      $schema: './sources.schema.json',
      schemaVersion: 1,
      feeds: [
        {
          id: 'awesome-dsh-plugin',
          type: 'awesome-dsh-plugin-catalog',
          enabled: true,
          urls: ['https://catalog.example/plugins.json'],
        },
      ],
      ignoreRepos: [],
      plugins: [],
    }));
    const catalog = {
      plugins: [
        { url: 'https://github.com/o/cat', category: 'tools', description: { en: 'Cat' }, added: '2026-12-29' },
        { url: 'https://github.com/o/nodata', category: 'tools', description: { en: 'No' }, added: '2026-12-28' },
      ],
    };
    let catRawCalls = 0;
    let nodataRawCalls = 0;
    const mockFetch = async (u) => {
      if (u === 'https://catalog.example/plugins.json') return makeResponse(catalog);
      if (u.includes('raw.githubusercontent.com/o/cat/HEAD/package.json')) {
        catRawCalls += 1;
        return makeResponse({ name: 'cat', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.cat', exclude: ['*secret*'] }] } });
      }
      if (u.includes('raw.githubusercontent.com/o/nodata/HEAD/package.json')) {
        nodataRawCalls += 1;
        return makeResponse({ name: 'nodata' });
      }
      if (u.includes('/repos/o/cat')) {
        if (u.includes('/git/ref/')) return makeResponse({ object: { sha: SHA40_A } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v1.0.0' }]);
        if (u.includes('/contents/')) return makeResponse({ name: 'cat', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.cat', exclude: ['*secret*'] }] } });
        return makeResponse({ full_name: 'o/cat', default_branch: 'main' });
      }
      throw new Error(`unexpected fetch: ${u}`);
    };

    const run1 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => NOW_ISO });
    assert.equal(run1.count, 1);
    assert.equal(run1.pluginsDoc.plugins[0].id, 'o/cat');
    assert.equal(run1.pluginsDoc.plugins[0].status, 'verified');
    assert.equal(run1.pluginsDoc.plugins[0].source, 'awesome-dsh-plugin');
    assert.ok(run1.pluginsDoc.plugins[0].discoveredBy.includes('awesome-dsh-plugin'));
    assert.equal(run1.pluginsDoc.plugins.some((p) => p.id === 'o/nodata'), false);
    assert.equal(catRawCalls, 1);
    assert.equal(nodataRawCalls, 1);
    const state1 = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.deepEqual([...state1.catalogScan.scannedIds].sort(), ['o/cat', 'o/nodata']);
    assert.equal(run1.catalogScan.checked, 2);
    assert.equal(run1.catalogScan.declared, 1);

    const run2 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T00:00:00Z' });
    assert.equal(run2.count, 1);
    assert.equal(run2.pluginsDoc.plugins[0].id, 'o/cat');
    assert.equal(run2.pluginsDoc.plugins[0].status, 'verified');
    assert.equal(catRawCalls, 1, 'already-scanned catalog entries must not be fetched again');
    assert.equal(nodataRawCalls, 1);
  });

  it('keeps scanning the catalog backlog when catalog content is unchanged between runs', async () => {
    const dir = makeTmpDir();
    const sourcesPath = path.join(dir, 'sources.json');
    const pluginsPath = path.join(dir, 'plugins.json');
    const statePath = path.join(dir, 'state.json');
    const pluginsSchemaPath = path.join(ROOT, 'registry/plugins.schema.json');
    fs.writeFileSync(sourcesPath, JSON.stringify({
      $schema: './sources.schema.json',
      schemaVersion: 1,
      feeds: [{ id: 'awesome-dsh-plugin', type: 'awesome-dsh-plugin-catalog', enabled: true, urls: ['https://catalog.example/plugins.json'] }],
      ignoreRepos: [],
      plugins: [],
    }));
    const catalog = {
      plugins: [
        { url: 'https://github.com/o/a', category: 'tools', added: '2026-12-29' },
        { url: 'https://github.com/o/c', category: 'tools', added: '2026-12-28' },
      ],
    };
    let cRawCalls = 0;
    const mockFetch = async (u) => {
      if (u === 'https://catalog.example/plugins.json') return makeResponse(catalog);
      if (u.includes('raw.githubusercontent.com/o/a/HEAD/package.json')) return makeResponse({ name: 'a' });
      if (u.includes('raw.githubusercontent.com/o/c/HEAD/package.json')) {
        cRawCalls += 1;
        return makeResponse({ name: 'c', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.c', exclude: ['*secret*'] }] } });
      }
      if (u.includes('/repos/o/c')) {
        if (u.includes('/git/ref/')) return makeResponse({ object: { sha: SHA40_A } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v1.0.0' }]);
        if (u.includes('/contents/')) return makeResponse({ name: 'c', dsh: { dataDirsVersion: 1, dataDirs: [{ path: '.c', exclude: ['*secret*'] }] } });
        return makeResponse({ full_name: 'o/c', default_branch: 'main' });
      }
      throw new Error(`unexpected fetch: ${u}`);
    };

    const run1 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => NOW_ISO, catalogScanLimit: 1 });
    assert.equal(run1.count, 0);
    assert.equal(run1.catalogScan.checked, 1);
    assert.equal(run1.catalogScan.remaining, 1);
    const state1 = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.deepEqual(state1.catalogScan.scannedIds, ['o/a']);

    const run2 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T00:00:00Z', catalogScanLimit: 1 });
    assert.equal(run2.catalogScan.checked, 1, 'unchanged catalog content must not skip the pending backlog scan');
    assert.equal(run2.count, 1);
    assert.equal(run2.pluginsDoc.plugins[0].id, 'o/c');
    assert.equal(run2.pluginsDoc.plugins[0].status, 'verified');
    assert.equal(cRawCalls, 1);
  });

  it('uses search hits with unchanged catalog content', async () => {
    const dir = makeTmpDir();
    const sourcesPath = path.join(dir, 'sources.json');
    const pluginsPath = path.join(dir, 'plugins.json');
    const statePath = path.join(dir, 'state.json');
    const pluginsSchemaPath = path.join(ROOT, 'registry/plugins.schema.json');
    fs.writeFileSync(sourcesPath, JSON.stringify({
      $schema: './sources.schema.json',
      schemaVersion: 1,
      feeds: [{ id: 'awesome-dsh-plugin', type: 'awesome-dsh-plugin-catalog', enabled: true, urls: ['https://catalog.example/plugins.json'] }],
      ignoreRepos: [],
      plugins: [],
    }));
    const catalog = { plugins: [{ url: 'https://github.com/o/s', category: 'tools', added: '2026-12-29' }] };
    const searchAuth = [];
    const mockFetch = async (u, opts) => {
      if (u === 'https://catalog.example/plugins.json') return makeResponse(catalog);
      if (u.startsWith('https://api.github.com/search/code')) {
        searchAuth.push(opts?.headers?.Authorization ?? '');
        return makeResponse({ total_count: 1, items: [{ repository: { full_name: 'o/s' }, path: 'package.json' }] });
      }
      if (u.includes('/repos/o/s')) {
        if (u.includes('/git/ref/')) return makeResponse({ object: { sha: SHA40_B } });
        if (u.includes('/tags?')) return makeResponse([{ name: 'v2.0.0' }]);
        if (u.includes('/contents/')) return makeResponse({ name: 's', dsh: { dataDirsVersion: 2, dataDirs: [{ path: 's', root: 'dshHome' }] } });
        return makeResponse({ full_name: 'o/s', default_branch: 'main' });
      }
      throw new Error(`unexpected fetch: ${u}`);
    };

    const run1 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => NOW_ISO, catalogScanLimit: 0 });
    assert.equal(run1.count, 0);

    const run2 = await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, fetchImpl: mockFetch, now: () => '2026-12-30T00:00:00Z', discoverSearch: true, searchToken: 'search-pat', token: 'gh-token', catalogScanLimit: 0 });
    assert.equal(run2.count, 1);
    assert.equal(run2.pluginsDoc.plugins[0].id, 'o/s');
    assert.equal(run2.pluginsDoc.plugins[0].status, 'verified');
    assert.equal(run2.pluginsDoc.plugins[0].source, 'github-search');
    assert.ok(searchAuth.length >= 2);
    assert.ok(searchAuth.every((value) => value === 'Bearer search-pat'));
  });

  it('uses the dedicated search token when provided and falls back to the GitHub token', async () => {
    const dir = makeTmpDir();
    const sourcesPath = path.join(dir, 'sources.json');
    const pluginsPath = path.join(dir, 'plugins.json');
    const statePath = path.join(dir, 'state.json');
    const pluginsSchemaPath = path.join(ROOT, 'registry/plugins.schema.json');
    fs.writeFileSync(sourcesPath, JSON.stringify({
      $schema: './sources.schema.json',
      schemaVersion: 1,
      feeds: [],
      ignoreRepos: [],
      plugins: [],
    }));
    const seenAuth = [];
    const seenUrls = [];
    const mockFetch = async (u, opts) => {
      if (u.startsWith('https://api.github.com/search/code')) {
        seenAuth.push(opts?.headers?.Authorization ?? '');
        seenUrls.push(u);
        return makeResponse({ total_count: 0, items: [] });
      }
      throw new Error(`unexpected fetch: ${u}`);
    };
    await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, discoverSearch: true, token: 'gh-token', searchToken: 'search-pat', fetchImpl: mockFetch, now: () => NOW_ISO, catalogScanLimit: 0 });
    await runSync({ sourcesPath, pluginsPath, pluginsSchemaPath, statePath, discoverSearch: true, token: 'gh-token', searchToken: '', fetchImpl: mockFetch, now: () => NOW_ISO, catalogScanLimit: 0 });
    assert.equal(seenAuth.length, 8);
    assert.ok(seenAuth.slice(0, 4).every((value) => value === 'Bearer search-pat'));
    assert.ok(seenAuth.slice(4).every((value) => value === 'Bearer gh-token'));
    const decoded = seenUrls.map((u) => decodeURIComponent(u));
    assert.equal(decoded.length, 8);
    assert.ok(decoded.some((u) => u.includes('"dataDirs" filename:package.json') && !u.includes('fork:only')));
    assert.ok(decoded.some((u) => u.includes('"dataDirsVersion" filename:package.json') && !u.includes('fork:only')));
    assert.ok(decoded.some((u) => u.includes('"dataDirs" filename:package.json fork:only')));
    assert.ok(decoded.some((u) => u.includes('"dataDirsVersion" filename:package.json fork:only')));
  });

  it('stops the catalog sweep early on rate-limit responses without marking entries scanned', async () => {
    const noSleep = async () => {};
    const entry = (id) => ({ id, repo: id, manifestPath: 'package.json', source: 'awesome-dsh-plugin', added: '2026-12-29' });
    const calls = [];
    const fetchImpl = async (u) => {
      calls.push(u);
      return makeResponse('rate limited', { status: 429, headers: { 'retry-after': '0' } });
    };
    const res = await scanCatalogCandidates({
      catalogEntries: [entry('o/a'), entry('o/b'), entry('o/c')],
      scannedIds: [],
      limit: 10,
      validatorVersion: '1.2.0',
      fetchImpl,
      sleepImpl: noSleep,
      concurrency: 1,
    });
    assert.equal(res.checked, 1);
    assert.equal(res.remaining, 2);
    assert.deepEqual(res.scannedIds, []);
    assert.deepEqual(res.candidates, []);
    assert.ok(res.warnings.some((w) => w.includes('catalog-scan-http-429')));
    assert.ok(res.warnings.includes('catalog-scan-stopped-early'));
    assert.ok(calls.every((u) => u.includes('/o/a/')), 'entries after the rate limit must not be fetched');
  });
});

describe('Renderer: injection defense, bilingual parity, README markers, idempotency & rollback', () => {
  it('escapes Markdown/HTML injection, strips zero-width/BiDi chars, and enforces GitHub URL allowlist', () => {
    const escaped = escapeMarkdownCell('pkg\u200B\u202E | [evil](http://x) <img src=x>\n## Fake');
    assert.ok(!escaped.includes('\n'));
    assert.ok(!escaped.includes('\u200B'));
    assert.ok(!escaped.includes('\u202E'));
    assert.ok(!escaped.includes('<img'));
    assert.ok(escaped.includes('\\|'));
    assert.ok(escaped.includes('\\[evil\\]'));

    assert.equal(assertSafeGitHubUrl('https://github.com/owner/repo/blob/' + SHA40_A + '/package.json').startsWith('https://github.com/'), true);
    assert.throws(() => assertSafeGitHubUrl('javascript:alert(1)'));
    assert.throws(() => assertSafeGitHubUrl('https://evil.example/owner/repo'));
  });

  it('renders symmetric bilingual pages separating verified from discovered/rejected/stale', () => {
    const ver = makeSampleVerified({ packageName: 'evil|name<script>x</script>' });
    const disc = { ...makeSampleVerified({ id: 'o/disc', repo: 'o/disc' }), status: 'discovered', verificationLevel: 'none', protocolVersion: null, declaredDirs: [], areaCount: 0, strictPassed: false, lastVerified: null, evidence: { ...ver.evidence, repo: 'o/disc', trackingUrl: 'https://github.com/o/disc/pull/10' } };
    const rej = { ...makeSampleVerified({ id: 'o/rej', repo: 'o/rej' }), status: 'rejected', verificationLevel: 'none', errors: [{ code: 'invalid-path', field: 'path', path: '../x' }] };
    const stale = { ...makeSampleVerified({ id: 'o/stale', repo: 'o/stale' }), status: 'stale', verificationLevel: 'none', staleReason: 'repo-not-found' };
    const doc = { schemaVersion: 1, validatorVersion: '1.2.0', upstreamCatalogs: {}, plugins: [ver, disc, rej, stale] };

    const enPage = renderCompatiblePluginsPage(doc, 'en');
    const zhPage = renderCompatiblePluginsPage(doc, 'zh');
    assert.equal(hasLanguageSwitcherLink(enPage, 'compatible-plugins.zh-CN.md'), true);
    assert.equal(hasLanguageSwitcherLink(zhPage, 'compatible-plugins.md'), true);
    assert.ok(!enPage.includes('<script>'));
    assert.ok(enPage.includes('evil\\|name'));
    assert.match(enPage, /Verified — Static Only \(1\)/);
    assert.match(enPage, /Discovered \/ Pending Adoption \(1\)/);
    assert.match(enPage, /Rejected — Validation Failed \(1\)/);
    assert.match(enPage, /Stale \/ Unverifiable \(1\)/);
    assert.match(enPage, /endToEndTested: false/);

    const block = renderReadmeRegistryBlock(doc, 'en');
    assert.ok(block.includes('evil\\|name'));
    assert.ok(!block.includes('o/disc'), 'README summary must include only verified plugins');
    assert.ok(!block.includes('o/rej'));
    assert.ok(!block.includes('o/stale'));
  });

  it('protects README content outside markers, renders idempotently, and detects drift via --check', () => {
    const dir = makeTmpDir();
    const targets = {
      enCatalog: path.join(dir, 'compatible-plugins.md'),
      zhCatalog: path.join(dir, 'compatible-plugins.zh-CN.md'),
      enReadme: path.join(dir, 'README.md'),
      zhReadme: path.join(dir, 'README.zh-CN.md'),
    };
    const pluginsPath = path.join(dir, 'plugins.json');
    fs.writeFileSync(pluginsPath, JSON.stringify({
      schemaVersion: 1,
      validatorVersion: '1.2.0',
      upstreamCatalogs: {},
      plugins: [makeSampleVerified()],
    }));
    const header = '# Title\n\nKeep me byte-for-byte.\n\n';
    const footer = '\n\n## Footer\n\nUntouched.\n';
    fs.writeFileSync(targets.enReadme, `${header}<!-- REGISTRY:START -->\nold\n<!-- REGISTRY:END -->${footer}`);
    fs.writeFileSync(targets.zhReadme, `${header}<!-- REGISTRY:START -->\n旧\n<!-- REGISTRY:END -->${footer}`);

    assert.throws(() => replaceReadmeRegistrySection('# no markers', '<!-- REGISTRY:START -->\n<!-- REGISTRY:END -->'));
    assert.throws(() => replaceReadmeRegistrySection('<!-- REGISTRY:START -->\n<!-- REGISTRY:START -->\n<!-- REGISTRY:END -->', 'x'));

    const first = runRender({ pluginsPath, targets });
    assert.equal(first.updated.length, 4);
    assert.ok(fs.readFileSync(targets.enReadme, 'utf8').startsWith(header));
    assert.ok(fs.readFileSync(targets.enReadme, 'utf8').endsWith(footer));

    // Second run is zero-diff idempotent
    const second = runRender({ pluginsPath, targets });
    assert.equal(second.updated.length, 0);
    assert.equal(second.skipped.length, 4);

    // --check passes then detects drift
    assert.equal(runRender({ pluginsPath, targets, check: true }).ok, true);
    fs.appendFileSync(targets.enCatalog, '\n');
    const drifted = runRender({ pluginsPath, targets, check: true });
    assert.equal(drifted.ok, false);
    assert.deepEqual(drifted.drifted, [targets.enCatalog]);
  });

  it('performs best-effort multi-file rollback, reports manual recovery, and cleans up failed .rollback temp files', () => {
    const dir = makeTmpDir();
    const f1 = path.join(dir, 'a.md');
    const f2 = path.join(dir, 'b.md'); // new file
    const f3 = path.join(dir, 'c.md');
    fs.writeFileSync(f1, 'orig-a');
    fs.writeFileSync(f3, 'orig-c');
    const outputs = [
      { path: f1, content: Buffer.from('new-a') },
      { path: f2, content: Buffer.from('new-b') },
      { path: f3, content: Buffer.from('new-c') },
    ];

    // Scenario A: write fails on f3 -> f1 restored, f2 removed, 0 leftover temp files
    const fsFailA = {
      existsSync: (p) => fs.existsSync(p),
      readFileSync: (p) => fs.readFileSync(p),
      mkdirSync: (p, o) => fs.mkdirSync(p, o),
      writeFileSync: (p, d) => fs.writeFileSync(p, d),
      unlinkSync: (p) => fs.unlinkSync(p),
      renameSync: (src, dst) => {
        if (dst === f3) throw new Error('disk-full');
        fs.renameSync(src, dst);
      },
    };
    assert.throws(
      () => applyRenderedOutputs(outputs, { fsOps: fsFailA }),
      (err) => err.rollbackFailures.length === 0 && /rolled back/.test(err.message),
    );
    assert.equal(fs.readFileSync(f1, 'utf8'), 'orig-a');
    assert.equal(fs.existsSync(f2), false);
    assert.equal(fs.readFileSync(f3, 'utf8'), 'orig-c');
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp.') || n.includes('.rollback.')), []);

    // Scenario B: write fails on f3 AND rollback rename fails on f1 -> reports f1 for manual recovery, deletes f2, cleans rbTmp
    const fsFailB = {
      ...fsFailA,
      renameSync: (src, dst) => {
        if (dst === f3) throw new Error('disk-full');
        if (dst === f1 && src.includes('.rollback.')) throw new Error('perm-denied');
        fs.renameSync(src, dst);
      },
    };
    assert.throws(
      () => applyRenderedOutputs(outputs, { fsOps: fsFailB }),
      (err) =>
        err.rollbackFailures.length === 1 &&
        err.rollbackFailures[0].path === f1 &&
        /Manual recovery required/.test(err.message),
    );
    assert.equal(fs.existsSync(f2), false);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp.') || n.includes('.rollback.')), []);
  });
});
