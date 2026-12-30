#!/usr/bin/env node
/**
 * Zero-runtime-dependency local sync & static validation engine for `registry/plugins.json`.
 *
 * Security & correctness invariants:
 *  - Read-only HTTP fetches only: never clones repos, never runs npm install, never executes third-party code.
 *  - Enforces streaming byte limits (256 KiB per package.json, 50 MiB per upstream catalog).
 *  - Computes `manifestSha256` and `manifestBytes` on untouched raw bytes before any BOM handling or sanitization.
 *  - Rejects NUL bytes; allows legitimate zero-width Unicode characters in manifests (cleaned only in display fields).
 *  - Enforces strict 4-state FSM (`discovered` / `verified` / `rejected` / `stale`) and immutable `lastVerified`.
 *  - Stores transient cache/retry state (`etag`, `lastModified`, `consecutiveFailures`) outside `registry/plugins.json`.
 *  - Validates generated `plugins.json` against `registry/plugins.schema.json` before atomic same-dir rename write.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest } from '../src/index.mjs';
import { findDuplicateJsonKeys } from '../conformance/run-schema-suite.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SOURCES_PATH = path.join(ROOT, 'registry', 'sources.json');
const DEFAULT_PLUGINS_PATH = path.join(ROOT, 'registry', 'plugins.json');
const DEFAULT_PLUGINS_SCHEMA_PATH = path.join(ROOT, 'registry', 'plugins.schema.json');
const DEFAULT_STATE_PATH = path.join(os.tmpdir(), 'dsh-data-dirs-sync-state.json');

export const MAX_MANIFEST_BYTES = 256 * 1024;
export const MAX_CATALOG_BYTES = 50 * 1024 * 1024;
export const MAX_JSON_NESTING_DEPTH = 64;
export const MAX_CONSECUTIVE_FAILURES = 3;
export const MAX_STORED_ERRORS = 20;
export const MAX_CODE_SEARCH_PAGES = 5;
export const MAX_CATALOG_SCAN_PER_RUN = 5000;
export const MAX_CATALOG_SCAN_LIMIT = 10000;
export const RAW_MANIFEST_CONCURRENCY = 6;
export const MAX_CATALOG_SCAN_TRANSIENT_FAILURES = 25;

const PARSE_LEVEL_MANIFEST_ERROR_CODES = new Set([
  'manifest-too-large',
  'invalid-manifest-control-char',
  'duplicate-json-key',
  'json-too-deep',
  'parse-failed',
]);

const REPO_SLUG_RE = /^(?!\.{1,2}\/)(?!.*\/\.{1,2}$)[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const MANIFEST_PATH_RE =
  /^(?!\s)(?!\/)(?!.*\\)(?!.*\/\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*(?:^|\/)\.(?:\/|$))(?!.*\s$)(?:[^\u0000-\u001f\u007f?#]+\/)*package\.json$/;
const VALID_GITHUB_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/.*)?$/;
const HTML_TAG_RE = /<[^>]*>/g;
const ZERO_WIDTH_AND_BIDI_RE = /[\u200B\u200C\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const SOURCE_PRIORITY = Object.freeze({
  seed: 4,
  community: 3,
  'awesome-dsh-plugin': 2,
  'github-search': 1,
});
const ROLES = new Set(['config', 'assets', 'cache']);
const ROOTS = new Set(['osHome', 'dshHome']);

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function isValidRepoSlug(repo) {
  if (typeof repo !== 'string' || repo.length < 3 || repo.length > 200) return false;
  return REPO_SLUG_RE.test(repo);
}

export function isValidManifestPath(manifestPath) {
  if (typeof manifestPath !== 'string' || manifestPath.length < 12 || manifestPath.length > 256) return false;
  return MANIFEST_PATH_RE.test(manifestPath);
}

export function encodePathSegments(relPath) {
  return relPath.split('/').map(encodeURIComponent).join('/');
}

export function canonicalPluginId(repo, manifestPath = 'package.json') {
  const lowerRepo = repo.toLowerCase();
  return manifestPath === 'package.json' ? lowerRepo : `${lowerRepo}:${manifestPath}`;
}

export function buildPinnedManifestUrl(repo, commitSha, manifestPath) {
  if (!isValidRepoSlug(repo) || typeof commitSha !== 'string' || !/^[a-f0-9]{40}$/.test(commitSha)) {
    return null;
  }
  if (!isValidManifestPath(manifestPath)) return null;
  return `https://github.com/${repo}/blob/${commitSha}/${encodePathSegments(manifestPath)}`;
}

/**
 * Cleans untrusted remote strings strictly for display fields (never alters raw bytes or SHA-256).
 */
export function sanitizeDisplayText(value, maxLen = 120) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(ZERO_WIDTH_AND_BIDI_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

export function sanitizeSummary(rawSummary) {
  if (!rawSummary || typeof rawSummary !== 'object' || Array.isArray(rawSummary)) return null;
  const out = {};
  if (Object.hasOwn(rawSummary, 'en')) {
    const en = sanitizeDisplayText(rawSummary.en, 120);
    if (en) out.en = en;
  }
  if (Object.hasOwn(rawSummary, 'zh')) {
    const zh = sanitizeDisplayText(rawSummary.zh, 120);
    if (zh) out.zh = zh;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Parses an `awesome-dsh-plugin` catalog entry URL into safe `{ repo, manifestPath }`.
 */
export function parseAwesomeCatalogEntry(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.url !== 'string') return null;
  if (!VALID_GITHUB_URL_RE.test(entry.url)) return null;
  const rest = entry.url.slice('https://github.com/'.length).replace(/\/+$/, '');
  const parts = rest.split('/');
  if (parts.length < 2) return null;
  const repo = `${parts[0]}/${parts[1]}`;
  if (!isValidRepoSlug(repo)) return null;

  let manifestPath = 'package.json';
  if (parts[2] === 'tree' && parts.length >= 5) {
    let decodedSubdir;
    try {
      decodedSubdir = parts.slice(4).map(decodeURIComponent).join('/');
    } catch {
      return null;
    }
    const candidate = `${decodedSubdir}/package.json`;
    if (!isValidManifestPath(candidate)) return null;
    manifestPath = candidate;
  } else if (parts.length > 2) {
    return null;
  }

  return {
    id: canonicalPluginId(repo, manifestPath),
    repo,
    manifestPath,
    source: 'awesome-dsh-plugin',
    upstreamCategory: sanitizeDisplayText(entry.category, 40),
    summary: sanitizeSummary(entry.description),
    added: typeof entry.added === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.added) ? entry.added : null,
  };
}

function summarizeDeclaredDirs(dsh) {
  if (!dsh || typeof dsh !== 'object' || !Array.isArray(dsh.dataDirs)) return [];
  const out = [];
  for (const item of dsh.dataDirs) {
    if (!item || typeof item !== 'object' || typeof item.path !== 'string') continue;
    const p = sanitizeDisplayText(item.path, 256);
    if (!p) continue;
    const root = dsh.dataDirsVersion >= 2 && ROOTS.has(item.root) ? item.root : 'osHome';
    const role = ROLES.has(item.role) ? item.role : 'config';
    const childCount = Array.isArray(item.children) ? item.children.length : 0;
    out.push({ path: p, root, role, childCount });
  }
  return out;
}

function capErrorList(issues) {
  return issues.slice(0, MAX_STORED_ERRORS).map((item) => ({
    code: sanitizeDisplayText(item.code, 64) ?? 'unknown-error',
    field: sanitizeDisplayText(item.field, 64) ?? '$',
    path: sanitizeDisplayText(item.path, 256) ?? '',
  }));
}

/**
 * Evaluates raw downloaded `package.json` bytes without mutating SHA-256 evidence.
 *  - Rejects >256 KiB and NUL bytes (`0x00`).
 *  - Allows legitimate zero-width Unicode characters; strips only a leading UTF-8 BOM for parsing.
 *  - Enforces 64-level nesting depth and duplicate-key rejection.
 *  - Distinguishes E1 (no `dsh.dataDirs`), E2 (valid), and E3 (invalid).
 */
export function evaluateRawManifestBuffer(rawBuf, { validatorVersion, maxBytes = MAX_MANIFEST_BYTES } = {}) {
  const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
  const manifestSha256 = sha256Hex(buf);
  const manifestBytes = buf.length;
  const baseMeta = { manifestSha256, manifestBytes, validatorVersion };

  if (manifestBytes > maxBytes) {
    return {
      event: 'E3',
      ...baseMeta,
      packageName: null,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [{ code: 'manifest-too-large', field: '$', path: '' }],
    };
  }

  if (buf.includes(0x00)) {
    return {
      event: 'E3',
      ...baseMeta,
      packageName: null,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [{ code: 'invalid-manifest-control-char', field: '$', path: '' }],
    };
  }

  const rawText = buf.toString('utf8');
  const parseText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

  let dupKeys;
  try {
    dupKeys = findDuplicateJsonKeys(parseText, { maxDepth: MAX_JSON_NESTING_DEPTH });
  } catch (err) {
    const code = err && err.code === 'json-too-deep' ? 'json-too-deep' : 'parse-failed';
    return {
      event: 'E3',
      ...baseMeta,
      packageName: null,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [{ code, field: '$', path: '' }],
    };
  }

  if (dupKeys.length > 0) {
    return {
      event: 'E3',
      ...baseMeta,
      packageName: null,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: dupKeys.slice(0, MAX_STORED_ERRORS).map((p) => ({
        code: 'duplicate-json-key',
        field: sanitizeDisplayText(p, 64) ?? '$',
        path: '',
      })),
    };
  }

  let pkg;
  try {
    pkg = JSON.parse(parseText);
  } catch {
    return {
      event: 'E3',
      ...baseMeta,
      packageName: null,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [{ code: 'parse-failed', field: '$', path: '' }],
    };
  }

  const packageName =
    pkg && typeof pkg === 'object' && !Array.isArray(pkg) && typeof pkg.name === 'string'
      ? sanitizeDisplayText(pkg.name, 214)
      : null;

  const hasDataDirs = Boolean(
    pkg &&
      typeof pkg === 'object' &&
      !Array.isArray(pkg) &&
      Object.hasOwn(pkg, 'dsh') &&
      pkg.dsh &&
      typeof pkg.dsh === 'object' &&
      !Array.isArray(pkg.dsh) &&
      Object.hasOwn(pkg.dsh, 'dataDirs'),
  );

  if (!hasDataDirs) {
    return {
      event: 'E1',
      ...baseMeta,
      packageName,
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [],
    };
  }

  const defaultRes = validateManifest(pkg);
  const strictRes = validateManifest(pkg, { strict: true });

  if (!defaultRes.ok) {
    return {
      event: 'E3',
      ...baseMeta,
      packageName,
      protocolVersion: [1, 2, 3].includes(defaultRes.protocolVersion) ? defaultRes.protocolVersion : null,
      declaredDirs: summarizeDeclaredDirs(pkg.dsh),
      areaCount: defaultRes.areas,
      strictPassed: false,
      warningCount: defaultRes.warnings.length,
      strictWarningCount: strictRes.warnings.length,
      errors: capErrorList(defaultRes.errors),
    };
  }

  return {
    event: 'E2',
    ...baseMeta,
    packageName,
    protocolVersion: defaultRes.protocolVersion,
    declaredDirs: summarizeDeclaredDirs(pkg.dsh),
    areaCount: defaultRes.areas,
    strictPassed: strictRes.ok,
    warningCount: defaultRes.warnings.length,
    strictWarningCount: strictRes.warnings.length,
    errors: [],
  };
}

/**
 * Pure 4-state FSM transition function enforcing immutable `lastVerified`.
 * ONLY `E2` writes or updates `lastVerified`.
 */
export function transitionPluginRecord({
  prevRecord = null,
  candidate,
  event,
  evalResult = null,
  repoMeta = null,
  staleReason = null,
  validatorVersion,
  nowIso,
}) {
  const prevStatus = prevRecord ? prevRecord.status : 'new';
  const prevLastVerified = prevRecord ? prevRecord.lastVerified : null;
  const repo = repoMeta?.repo ?? candidate.repo;
  const manifestPath = candidate.manifestPath;
  const defaultBranch = repoMeta?.defaultBranch ?? prevRecord?.evidence?.defaultBranch ?? null;
  const commitSha = repoMeta?.commitSha ?? prevRecord?.evidence?.commitSha ?? null;
  const latestTag = repoMeta?.latestTag ?? prevRecord?.evidence?.latestTag ?? null;
  const trackingUrl = candidate.trackingUrl ?? prevRecord?.evidence?.trackingUrl ?? null;

  const baseRecord = {
    id: candidate.id,
    repo,
    repoUrl: `https://github.com/${repo}`,
    packageName: prevRecord?.packageName ?? null,
    status: prevStatus === 'new' ? 'discovered' : prevStatus,
    verificationLevel: 'none',
    endToEndTested: false,
    protocolVersion: prevRecord?.protocolVersion ?? null,
    declaredDirs: prevRecord?.declaredDirs ?? [],
    areaCount: prevRecord?.areaCount ?? 0,
    strictPassed: prevRecord?.strictPassed ?? false,
    warningCount: prevRecord?.warningCount ?? 0,
    strictWarningCount: prevRecord?.strictWarningCount ?? 0,
    errors: prevRecord?.errors ?? [],
    staleReason: null,
    source: candidate.source ?? prevRecord?.source ?? 'seed',
    discoveredBy: Array.from(new Set([...(prevRecord?.discoveredBy ?? []), ...(candidate.discoveredBy ?? [candidate.source ?? 'seed'])])),
    upstreamCategory: candidate.upstreamCategory ?? prevRecord?.upstreamCategory ?? null,
    summary: candidate.summary ?? prevRecord?.summary ?? null,
    evidence: {
      repo,
      defaultBranch,
      commitSha,
      manifestPath,
      manifestUrl: commitSha ? buildPinnedManifestUrl(repo, commitSha, manifestPath) : (prevRecord?.evidence?.manifestUrl ?? null),
      manifestSha256: prevRecord?.evidence?.manifestSha256 ?? null,
      manifestBytes: prevRecord?.evidence?.manifestBytes ?? null,
      latestTag,
      validatorVersion,
      verifiedAt: prevRecord?.evidence?.verifiedAt ?? null,
      trackingUrl,
    },
    lastVerified: prevLastVerified,
  };

  if (event === 'E6') {
    if (!prevRecord) throw new Error(`Invalid transition: E6 on new plugin ${candidate.id}`);
    return {
      ...prevRecord,
      source: candidate.source ?? prevRecord.source,
      discoveredBy: baseRecord.discoveredBy,
      upstreamCategory: baseRecord.upstreamCategory,
      summary: baseRecord.summary,
      evidence: {
        ...prevRecord.evidence,
        trackingUrl,
      },
      lastVerified: prevLastVerified,
    };
  }

  if (event === 'E4') {
    // Transient failure: preserve previous public record and immutable lastVerified.
    return prevRecord
      ? { ...prevRecord, discoveredBy: baseRecord.discoveredBy, lastVerified: prevLastVerified }
      : {
          ...baseRecord,
          status: 'discovered',
          verificationLevel: 'none',
          staleReason: null,
          lastVerified: null,
        };
  }

  if (event === 'E5') {
    const resolvedReason = staleReason ?? 'fetch-unreachable';
    if (prevLastVerified !== null) {
      return {
        ...prevRecord,
        status: 'stale',
        verificationLevel: 'none',
        staleReason: resolvedReason,
        discoveredBy: baseRecord.discoveredBy,
        lastVerified: prevLastVerified,
      };
    }
    if (prevStatus === 'rejected') {
      return {
        ...prevRecord,
        status: 'rejected',
        verificationLevel: 'none',
        staleReason: null,
        discoveredBy: baseRecord.discoveredBy,
        lastVerified: null,
      };
    }
    return {
      ...baseRecord,
      status: 'discovered',
      verificationLevel: 'none',
      staleReason: null,
      lastVerified: null,
    };
  }

  if (event === 'E1') {
    const evidence = {
      ...baseRecord.evidence,
      manifestSha256: evalResult.manifestSha256,
      manifestBytes: evalResult.manifestBytes,
      verifiedAt: nowIso,
    };
    if (prevStatus === 'verified' || prevStatus === 'stale' || (prevStatus === 'rejected' && prevLastVerified !== null)) {
      return {
        ...baseRecord,
        packageName: evalResult.packageName ?? baseRecord.packageName,
        status: 'rejected',
        verificationLevel: 'none',
        protocolVersion: null,
        declaredDirs: [],
        areaCount: 0,
        strictPassed: false,
        warningCount: 0,
        strictWarningCount: 0,
        errors: [{ code: 'missing-data-dirs', field: 'dsh.dataDirs', path: '' }],
        staleReason: null,
        evidence,
        lastVerified: prevLastVerified,
      };
    }
    return {
      ...baseRecord,
      packageName: evalResult.packageName ?? baseRecord.packageName,
      status: 'discovered',
      verificationLevel: 'none',
      protocolVersion: null,
      declaredDirs: [],
      areaCount: 0,
      strictPassed: false,
      warningCount: 0,
      strictWarningCount: 0,
      errors: [],
      staleReason: null,
      evidence,
      lastVerified: null,
    };
  }

  if (event === 'E3') {
    return {
      ...baseRecord,
      packageName: evalResult.packageName ?? baseRecord.packageName,
      status: 'rejected',
      verificationLevel: 'none',
      protocolVersion: evalResult.protocolVersion,
      declaredDirs: evalResult.declaredDirs,
      areaCount: evalResult.areaCount,
      strictPassed: false,
      warningCount: evalResult.warningCount,
      strictWarningCount: evalResult.strictWarningCount,
      errors: evalResult.errors,
      staleReason: null,
      evidence: {
        ...baseRecord.evidence,
        manifestSha256: evalResult.manifestSha256,
        manifestBytes: evalResult.manifestBytes,
        verifiedAt: nowIso,
      },
      lastVerified: prevLastVerified,
    };
  }

  if (event === 'E2') {
    const newSnapshot = {
      commitSha,
      manifestPath,
      manifestSha256: evalResult.manifestSha256,
      protocolVersion: evalResult.protocolVersion,
      areaCount: evalResult.areaCount,
      validatorVersion,
      verifiedAt: nowIso,
    };
    return {
      ...baseRecord,
      packageName: evalResult.packageName ?? baseRecord.packageName,
      status: 'verified',
      verificationLevel: 'static-only',
      protocolVersion: evalResult.protocolVersion,
      declaredDirs: evalResult.declaredDirs,
      areaCount: evalResult.areaCount,
      strictPassed: evalResult.strictPassed,
      warningCount: evalResult.warningCount,
      strictWarningCount: evalResult.strictWarningCount,
      errors: [],
      staleReason: null,
      evidence: {
        ...baseRecord.evidence,
        manifestSha256: evalResult.manifestSha256,
        manifestBytes: evalResult.manifestBytes,
        verifiedAt: nowIso,
      },
      lastVerified: newSnapshot,
    };
  }

  throw new Error(`Unknown FSM event: ${event}`);
}

/**
 * Merges candidates from multiple sources with deterministic priority and deduplication.
 */
export function mergeDiscoverySources(sourcesLists, ignoreRepos = []) {
  const ignored = new Set(ignoreRepos.map((r) => r.toLowerCase()));
  const merged = new Map();

  for (const list of sourcesLists) {
    for (const item of list) {
      if (!item || !isValidRepoSlug(item.repo) || !isValidManifestPath(item.manifestPath)) continue;
      if (ignored.has(item.repo.toLowerCase())) continue;
      const id = canonicalPluginId(item.repo, item.manifestPath);
      const priority = SOURCE_PRIORITY[item.source] ?? 0;

      if (!merged.has(id)) {
        merged.set(id, {
          id,
          repo: item.repo,
          manifestPath: item.manifestPath,
          source: item.source,
          discoveredBy: [item.source],
          trackingUrl: item.trackingUrl ?? null,
          upstreamCategory: item.upstreamCategory ?? null,
          summary: sanitizeSummary(item.summary),
          _priority: priority,
        });
        continue;
      }

      const existing = merged.get(id);
      if (!existing.discoveredBy.includes(item.source)) {
        existing.discoveredBy.push(item.source);
      }
      if (priority > existing._priority) {
        existing.repo = item.repo;
        existing.manifestPath = item.manifestPath;
        existing.source = item.source;
        existing._priority = priority;
        if (item.trackingUrl) existing.trackingUrl = item.trackingUrl;
        if (item.summary) existing.summary = sanitizeSummary(item.summary) ?? existing.summary;
      } else {
        if (!existing.trackingUrl && item.trackingUrl) existing.trackingUrl = item.trackingUrl;
        if (!existing.summary && item.summary) existing.summary = sanitizeSummary(item.summary);
      }
      if (!existing.upstreamCategory && item.upstreamCategory) {
        existing.upstreamCategory = sanitizeDisplayText(item.upstreamCategory, 40);
      }
    }
  }

  return [...merged.values()]
    .map(({ _priority, ...rest }) => ({
      ...rest,
      discoveredBy: [...rest.discoveredBy].sort(),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Streaming fetch with hard byte limit, timeout, and bounded retry/backoff.
 */
export async function fetchBufferWithLimit(
  url,
  {
    fetchImpl = fetch,
    headers = {},
    maxBytes = MAX_MANIFEST_BYTES,
    timeoutMs = 10_000,
    maxRetries = 2,
    sleepImpl = defaultSleep,
  } = {},
) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);
    try {
      const res = await fetchImpl(url, { headers, signal: controller.signal });

      if (res.status === 304) {
        return { ok: true, status: 304, buffer: null, headers: res.headers };
      }

      if ((res.status === 403 || res.status === 429) && attempt < 1) {
        const retryAfter = Number(res.headers?.get?.('retry-after') ?? 0);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : 1000;
        await sleepImpl(waitMs);
        continue;
      }

      if (res.status >= 500 && attempt < maxRetries) {
        await sleepImpl(500 * (attempt === 0 ? 1 : 3));
        continue;
      }

      if (!res.ok) {
        return { ok: false, status: res.status, buffer: null, headers: res.headers, errorCode: `http-${res.status}` };
      }

      const contentLen = Number(res.headers?.get?.('content-length') ?? 0);
      if (Number.isFinite(contentLen) && contentLen > maxBytes) {
        controller.abort();
        return { ok: false, status: res.status, buffer: null, headers: res.headers, errorCode: 'response-too-large' };
      }

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          total += chunk.length;
          if (total > maxBytes) {
            controller.abort();
            return { ok: false, status: res.status, buffer: null, headers: res.headers, errorCode: 'response-too-large' };
          }
          chunks.push(chunk);
        }
        return { ok: true, status: res.status, buffer: Buffer.concat(chunks), headers: res.headers };
      }

      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) {
        return { ok: false, status: res.status, buffer: null, headers: res.headers, errorCode: 'response-too-large' };
      }
      return { ok: true, status: res.status, buffer: buf, headers: res.headers };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await sleepImpl(500 * (attempt === 0 ? 1 : 3));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    ok: false,
    status: 0,
    buffer: null,
    headers: null,
    errorCode: 'network-error',
    message: lastErr instanceof Error ? lastErr.message : String(lastErr),
  };
}

/**
 * Syncs `awesome-dsh-plugin` catalog with two-stage `catalogSha` + `pluginsJsonSha256` short-circuiting,
 * version-locked jsDelivr primary URL, GitHub Pages fallback, and ETag/Last-Modified 304 handling.
 */
export async function syncAwesomeCatalog({
  feed,
  prevCatalogState = { catalogVersion: null, catalogSha: null, pluginsJsonSha256: null },
  ephemeralFeedState = {},
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
  requireEntries = false,
}) {
  let metaVersion = null;
  let metaSha = null;
  let metaUnavailable = false;

  if (feed.metaUrl) {
    const metaRes = await fetchBufferWithLimit(feed.metaUrl, {
      fetchImpl,
      maxBytes: 256 * 1024,
      timeoutMs: 10_000,
      sleepImpl,
    });
    if (metaRes.ok && metaRes.buffer) {
      try {
        const meta = JSON.parse(metaRes.buffer.toString('utf8'));
        if (typeof meta.version === 'string' && meta.version.trim() !== '') {
          metaVersion = meta.version.trim();
        }
        if (typeof meta.catalogSha === 'string' && /^[a-f0-9]{64}$/.test(meta.catalogSha)) {
          metaSha = meta.catalogSha;
        }
      } catch {
        metaUnavailable = true;
      }
    } else {
      metaUnavailable = true;
    }
  }

  if (!requireEntries && metaSha && prevCatalogState.catalogSha === metaSha) {
    return {
      status: 'unchanged-meta',
      catalogState: prevCatalogState,
      ephemeralFeedState,
      entries: [],
      warning: null,
    };
  }

  const candidateUrls = [];
  if (metaVersion && feed.versionedUrlTemplate) {
    candidateUrls.push(feed.versionedUrlTemplate.replace('{version}', encodeURIComponent(metaVersion)));
  }
  for (const url of feed.urls ?? []) {
    if (!candidateUrls.includes(url)) candidateUrls.push(url);
  }

  const condHeaders = {};
  if (!requireEntries) {
    if (ephemeralFeedState.etag) condHeaders['If-None-Match'] = ephemeralFeedState.etag;
    if (ephemeralFeedState.lastModified) condHeaders['If-Modified-Since'] = ephemeralFeedState.lastModified;
  }

  let lastError = null;
  for (const url of candidateUrls) {
    const res = await fetchBufferWithLimit(url, {
      fetchImpl,
      headers: condHeaders,
      maxBytes: MAX_CATALOG_BYTES,
      timeoutMs: 30_000,
      sleepImpl,
    });
    if (res.ok && res.status === 304) {
      if (requireEntries) {
        lastError = 'catalog-not-modified-without-entries';
        continue;
      }
      return {
        status: 'not-modified',
        catalogState: {
          catalogVersion: metaVersion ?? prevCatalogState.catalogVersion,
          catalogSha: metaSha ?? prevCatalogState.catalogSha,
          pluginsJsonSha256: prevCatalogState.pluginsJsonSha256,
        },
        ephemeralFeedState: { ...ephemeralFeedState, lastError: null },
        entries: [],
        warning: metaUnavailable ? 'meta-unavailable-used-conditional-get' : null,
      };
    }
    if (res.ok && res.buffer) {
      const pluginsJsonSha256 = sha256Hex(res.buffer);
      const nextEphemeral = {
        etag: res.headers?.get?.('etag') ?? ephemeralFeedState.etag ?? null,
        lastModified: res.headers?.get?.('last-modified') ?? ephemeralFeedState.lastModified ?? null,
        lastError: null,
      };
      const nextCatalogState = {
        catalogVersion: metaVersion ?? prevCatalogState.catalogVersion,
        catalogSha: metaSha ?? prevCatalogState.catalogSha,
        pluginsJsonSha256,
      };

      if (!requireEntries && prevCatalogState.pluginsJsonSha256 === pluginsJsonSha256) {
        return {
          status: 'unchanged-content',
          catalogState: nextCatalogState,
          ephemeralFeedState: nextEphemeral,
          entries: [],
          warning: metaUnavailable ? 'meta-unavailable-used-fallback' : null,
        };
      }

      try {
        const catalogText = res.buffer.toString('utf8');
        const duplicateKeys = findDuplicateJsonKeys(catalogText, { maxDepth: MAX_JSON_NESTING_DEPTH });
        if (duplicateKeys.length > 0) {
          lastError = 'catalog-duplicate-json-keys';
          continue;
        }
        const doc = JSON.parse(catalogText);
        const list = Array.isArray(doc?.plugins) ? doc.plugins : [];
        const entries = list.map(parseAwesomeCatalogEntry).filter(Boolean);
        return {
          status: 'updated',
          catalogState: nextCatalogState,
          ephemeralFeedState: nextEphemeral,
          entries,
          warning: metaUnavailable ? 'meta-unavailable-used-fallback' : null,
        };
      } catch {
        lastError = 'catalog-parse-failed';
        continue;
      }
    }
    lastError = res.errorCode ?? 'fetch-failed';
  }

  return {
    status: 'error',
    catalogState: prevCatalogState,
    ephemeralFeedState: { ...ephemeralFeedState, lastError: lastError ?? 'all-urls-failed' },
    entries: [],
    warning: lastError ?? 'all-urls-failed',
  };
}

/**
 * Fetches GitHub repo metadata, lightweight default-branch ref SHA, latest tag, and raw `package.json`.
 */
export async function fetchGitHubPluginData({
  candidate,
  prevRecord = null,
  validatorVersion,
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
}) {
  if (!isValidRepoSlug(candidate.repo) || !isValidManifestPath(candidate.manifestPath)) {
    return { kind: 'error', event: 'E5', staleReason: 'manifest-not-found', errorCode: 'invalid-target' };
  }
  const [owner, name] = candidate.repo.split('/');
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dsh-data-dirs-registry-sync',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const repoRes = await fetchBufferWithLimit(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    { fetchImpl, headers, maxBytes: 1024 * 1024, sleepImpl },
  );
  if (!repoRes.ok) {
    if (repoRes.status === 404 || repoRes.status === 410) {
      return { kind: 'missing', event: 'E5', staleReason: 'repo-not-found', errorCode: `http-${repoRes.status}` };
    }
    return { kind: 'transient', event: 'E4', errorCode: repoRes.errorCode };
  }

  let repoInfo;
  try {
    repoInfo = JSON.parse(repoRes.buffer.toString('utf8'));
  } catch {
    return { kind: 'transient', event: 'E4', errorCode: 'repo-parse-failed' };
  }

  const canonicalRepo = isValidRepoSlug(repoInfo.full_name) ? repoInfo.full_name : candidate.repo;
  const defaultBranch = typeof repoInfo.default_branch === 'string' && repoInfo.default_branch.trim() !== ''
    ? repoInfo.default_branch.trim()
    : 'main';
  const encodedBranch = encodePathSegments(defaultBranch);

  const [cOwner, cName] = canonicalRepo.split('/');
  const refRes = await fetchBufferWithLimit(
    `https://api.github.com/repos/${encodeURIComponent(cOwner)}/${encodeURIComponent(cName)}/git/ref/heads/${encodedBranch}`,
    { fetchImpl, headers, maxBytes: 256 * 1024, sleepImpl },
  );
  if (!refRes.ok) {
    if (refRes.status === 404 || refRes.status === 410) {
      return { kind: 'missing', event: 'E5', staleReason: 'repo-not-found', errorCode: `http-${refRes.status}` };
    }
    return { kind: 'transient', event: 'E4', errorCode: refRes.errorCode };
  }

  let commitSha;
  try {
    const refData = JSON.parse(refRes.buffer.toString('utf8'));
    commitSha = typeof refData?.object?.sha === 'string' && /^[a-f0-9]{40}$/.test(refData.object.sha)
      ? refData.object.sha
      : null;
  } catch {
    commitSha = null;
  }
  if (!commitSha) {
    return { kind: 'transient', event: 'E4', errorCode: 'invalid-ref-sha' };
  }

  let latestTag = null;
  const tagRes = await fetchBufferWithLimit(
    `https://api.github.com/repos/${encodeURIComponent(cOwner)}/${encodeURIComponent(cName)}/tags?per_page=1`,
    { fetchImpl, headers, maxBytes: 256 * 1024, sleepImpl },
  );
  if (tagRes.ok && tagRes.buffer) {
    try {
      const tags = JSON.parse(tagRes.buffer.toString('utf8'));
      if (Array.isArray(tags) && typeof tags[0]?.name === 'string') {
        latestTag = sanitizeDisplayText(tags[0].name, 64);
      }
    } catch {
      latestTag = null;
    }
  }

  const repoMeta = { repo: canonicalRepo, defaultBranch, commitSha, latestTag };

  if (
    prevRecord &&
    prevRecord.evidence?.commitSha === commitSha &&
    prevRecord.evidence?.defaultBranch === defaultBranch &&
    prevRecord.evidence?.manifestPath === candidate.manifestPath &&
    prevRecord.evidence?.latestTag === latestTag &&
    prevRecord.evidence?.validatorVersion === validatorVersion
  ) {
    return { kind: 'unchanged', event: 'E6', repoMeta };
  }

  const rawHeaders = {
    ...headers,
    Accept: 'application/vnd.github.raw+json',
  };
  const encodedManifest = encodePathSegments(candidate.manifestPath);
  const manifestRes = await fetchBufferWithLimit(
    `https://api.github.com/repos/${encodeURIComponent(cOwner)}/${encodeURIComponent(cName)}/contents/${encodedManifest}?ref=${encodeURIComponent(commitSha)}`,
    { fetchImpl, headers: rawHeaders, maxBytes: MAX_MANIFEST_BYTES, sleepImpl },
  );
  if (!manifestRes.ok) {
    if (manifestRes.errorCode === 'response-too-large') {
      return {
        kind: 'evaluated',
        event: 'E3',
        repoMeta,
        evalResult: {
          event: 'E3',
          manifestSha256: null,
          manifestBytes: MAX_MANIFEST_BYTES + 1,
          validatorVersion,
          packageName: null,
          protocolVersion: null,
          declaredDirs: [],
          areaCount: 0,
          strictPassed: false,
          warningCount: 0,
          strictWarningCount: 0,
          errors: [{ code: 'manifest-too-large', field: '$', path: '' }],
        },
      };
    }
    if (manifestRes.status === 404 || manifestRes.status === 410) {
      return { kind: 'missing', event: 'E5', staleReason: 'manifest-not-found', repoMeta, errorCode: `http-${manifestRes.status}` };
    }
    return { kind: 'transient', event: 'E4', repoMeta, errorCode: manifestRes.errorCode };
  }

  const evalResult = evaluateRawManifestBuffer(manifestRes.buffer, { validatorVersion });
  return { kind: 'evaluated', event: evalResult.event, repoMeta, evalResult };
}

function parseCatalogScanLimit(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return MAX_CATALOG_SCAN_PER_RUN;
  const value = Number(String(raw).trim());
  if (!Number.isInteger(value) || value < 0) return MAX_CATALOG_SCAN_PER_RUN;
  return Math.min(value, MAX_CATALOG_SCAN_LIMIT);
}

/**
 * True when a manifest declares `dsh.dataDirs` (valid E2, or E3 with a declaration-level error).
 * Parse-level failures (unreadable JSON, duplicate keys, oversize) are not declarations.
 */
export function manifestDeclaresDataDirs(evalResult) {
  if (!evalResult) return false;
  if (evalResult.event === 'E2') return true;
  if (evalResult.event !== 'E3') return false;
  const errors = Array.isArray(evalResult.errors) ? evalResult.errors : [];
  return errors.length > 0 && !errors.some((e) => PARSE_LEVEL_MANIFEST_ERROR_CODES.has(e?.code));
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const size = Math.max(1, Math.min(Number.isInteger(concurrency) && concurrency > 0 ? concurrency : 1, items.length || 1));
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    for (;;) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) break;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Bounded incremental sweep of upstream catalog entries. Newest `added` entries are scanned first.
 * Only manifests that declare `dsh.dataDirs` become candidates; undeclared entries are marked
 * scanned in the ephemeral state so the registry does not grow with non-declaring repositories.
 */
export async function scanCatalogCandidates({
  catalogEntries = [],
  scannedIds = [],
  skipIds = [],
  ignoreRepos = [],
  limit = MAX_CATALOG_SCAN_PER_RUN,
  validatorVersion,
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
  concurrency = RAW_MANIFEST_CONCURRENCY,
  maxTransientFailures = MAX_CATALOG_SCAN_TRANSIENT_FAILURES,
} = {}) {
  const scanned = new Set(Array.isArray(scannedIds) ? scannedIds : []);
  const skip = new Set(Array.isArray(skipIds) ? skipIds : []);
  const ignored = new Set((ignoreRepos ?? []).map((repo) => String(repo).toLowerCase()));
  const pending = catalogEntries
    .filter(
      (entry) =>
        entry &&
        typeof entry.id === 'string' &&
        !scanned.has(entry.id) &&
        !skip.has(entry.id) &&
        !ignored.has(String(entry.repo).toLowerCase()),
    )
    .sort((a, b) => {
      const addedA = typeof a.added === 'string' ? a.added : '';
      const addedB = typeof b.added === 'string' ? b.added : '';
      if (addedA !== addedB) return addedA < addedB ? 1 : -1;
      return a.id.localeCompare(b.id);
    });
  const budget = Number.isInteger(limit) && limit > 0 ? limit : 0;
  const batch = pending.slice(0, budget);
  const warningCounts = new Map();
  const guard = { aborted: false, transientFailures: 0 };
  const outcomes = await runWithConcurrency(batch, concurrency, async (entry) => {
    if (guard.aborted) return { entry, scanned: false, candidate: null, warning: null, skipped: true };
    const url = `https://raw.githubusercontent.com/${entry.repo}/HEAD/${encodePathSegments(entry.manifestPath)}`;
    const res = await fetchBufferWithLimit(url, {
      fetchImpl,
      maxBytes: MAX_MANIFEST_BYTES,
      timeoutMs: 10_000,
      sleepImpl,
    });
    if (!res.ok) {
      const code = res.errorCode ?? `http-${res.status}`;
      const definitive = res.status === 404 || res.status === 410 || code === 'response-too-large';
      if (!definitive) {
        guard.transientFailures += 1;
        if (
          code === 'http-429' ||
          code === 'http-403' ||
          guard.transientFailures >= maxTransientFailures
        ) {
          guard.aborted = true;
        }
      }
      return { entry, scanned: definitive, candidate: null, warning: definitive ? null : code, skipped: false };
    }
    const evalResult = evaluateRawManifestBuffer(res.buffer, { validatorVersion });
    const declares = manifestDeclaresDataDirs(evalResult);
    return { entry, scanned: true, candidate: declares ? entry : null, warning: null, skipped: false };
  });
  const candidates = [];
  const newlyScanned = [];
  let checked = 0;
  for (const outcome of outcomes) {
    if (outcome.skipped) continue;
    checked += 1;
    if (outcome.scanned) newlyScanned.push(outcome.entry.id);
    if (outcome.candidate) candidates.push(outcome.candidate);
    if (outcome.warning) {
      warningCounts.set(outcome.warning, (warningCounts.get(outcome.warning) ?? 0) + 1);
    }
  }
  const warnings = [...warningCounts.entries()].map(([code, count]) => `catalog-scan-${code} (${count})`);
  if (guard.aborted) warnings.push('catalog-scan-stopped-early');
  return {
    candidates,
    scannedIds: newlyScanned,
    warnings,
    checked,
    remaining: pending.length - checked,
  };
}

/**
 * Best-effort GitHub Code Search discovery feeder (requires token; skips gracefully on failure/rate limit).
 */
export async function searchGitHubCandidates({
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
  maxPages = MAX_CODE_SEARCH_PAGES,
} = {}) {
  if (!token) {
    return { candidates: [], warning: 'code-search-skipped-no-token' };
  }
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'dsh-data-dirs-registry-sync',
  };
  const queries = [
    '"dataDirs" filename:package.json',
    '"dataDirsVersion" filename:package.json',
    '"dataDirs" filename:package.json fork:only',
    '"dataDirsVersion" filename:package.json fork:only',
  ];
  const found = [];

  for (const q of queries) {
    for (let page = 1; page <= maxPages; page += 1) {
      const url = `https://api.github.com/search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`;
      const res = await fetchBufferWithLimit(url, { fetchImpl, headers, maxBytes: 5 * 1024 * 1024, sleepImpl });
      if (!res.ok) {
        return { candidates: found, warning: `code-search-${res.errorCode}` };
      }
      let data;
      try {
        data = JSON.parse(res.buffer.toString('utf8'));
      } catch {
        return { candidates: found, warning: 'code-search-parse-failed' };
      }
      const items = Array.isArray(data?.items) ? data.items : [];
      for (const item of items) {
        const repo = item?.repository?.full_name;
        const manifestPath = item?.path;
        if (isValidRepoSlug(repo) && isValidManifestPath(manifestPath)) {
          found.push({
            id: canonicalPluginId(repo, manifestPath),
            repo,
            manifestPath,
            source: 'github-search',
          });
        }
      }
      if (items.length < 100) break;
    }
  }
  return { candidates: found, warning: null };
}

export function writeFileAtomically(filePath, contentBuffer) {
  const buf = Buffer.isBuffer(contentBuffer) ? contentBuffer : Buffer.from(contentBuffer, 'utf8');
  if (fs.existsSync(filePath)) {
    const existing = fs.readFileSync(filePath);
    if (existing.equals(buf)) return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

async function validateAgainstPluginsSchema(pluginsDoc, schemaPath = DEFAULT_PLUGINS_SCHEMA_PATH) {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const validate = ajv.compile(schema);
  if (!validate(pluginsDoc)) {
    const msg = (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');
    throw new Error(`Generated plugins.json failed schema validation: ${msg}`);
  }
}

export async function runSync({
  sourcesPath = DEFAULT_SOURCES_PATH,
  pluginsPath = DEFAULT_PLUGINS_PATH,
  pluginsSchemaPath = DEFAULT_PLUGINS_SCHEMA_PATH,
  statePath = DEFAULT_STATE_PATH,
  discoverSearch = false,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  searchToken = process.env.REGISTRY_SYNC_SEARCH_TOKEN || '',
  catalogScanLimit = parseCatalogScanLimit(process.env.CATALOG_SCAN_LIMIT),
} = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const validatorVersion = pkg.version;
  const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
  const prevPlugins = fs.existsSync(pluginsPath)
    ? JSON.parse(fs.readFileSync(pluginsPath, 'utf8'))
    : { schemaVersion: 1, validatorVersion, upstreamCatalogs: {}, plugins: [] };
  const state = fs.existsSync(statePath)
    ? JSON.parse(fs.readFileSync(statePath, 'utf8'))
    : { feeds: {}, failures: {}, catalogScan: { scannedIds: [] } };

  const nextUpstreamCatalogs = { ...(prevPlugins.upstreamCatalogs ?? {}) };
  const nextFeedState = { ...(state.feeds ?? {}) };
  const catalogEntriesById = new Map();
  const warnings = [];
  const discoveryEnabled = discoverSearch || catalogScanLimit > 0;

  for (const feed of sources.feeds ?? []) {
    if (!feed.enabled) continue;
    const syncRes = await syncAwesomeCatalog({
      feed,
      prevCatalogState: prevPlugins.upstreamCatalogs?.[feed.id] ?? {
        catalogVersion: null,
        catalogSha: null,
        pluginsJsonSha256: null,
      },
      ephemeralFeedState: state.feeds?.[feed.id] ?? {},
      fetchImpl,
      requireEntries: discoveryEnabled,
    });
    nextUpstreamCatalogs[feed.id] = syncRes.catalogState;
    nextFeedState[feed.id] = syncRes.ephemeralFeedState;
    if (syncRes.warning) warnings.push(`${feed.id}: ${syncRes.warning}`);
    for (const entry of syncRes.entries) {
      catalogEntriesById.set(entry.id, entry);
    }
  }

  let searchCandidates = [];
  if (discoverSearch) {
    const effectiveSearchToken = searchToken || token;
    const searchRes = await searchGitHubCandidates({ token: effectiveSearchToken, fetchImpl });
    if (searchRes.warning) warnings.push(searchRes.warning);
    // Intersect Code Search hits with upstream catalog to avoid false positives.
    searchCandidates = searchRes.candidates.filter((c) => catalogEntriesById.has(c.id));
  }

  const enrichedSeedEntries = (sources.plugins ?? []).map((p) => {
    const id = canonicalPluginId(p.repo, p.manifestPath);
    const up = catalogEntriesById.get(id);
    return {
      ...p,
      upstreamCategory: up?.upstreamCategory ?? null,
      summary: p.summary ?? up?.summary ?? null,
    };
  });

  const prevPluginCandidates = (prevPlugins.plugins ?? []).map((p) => ({
    id: p.id,
    repo: p.repo,
    manifestPath: p.evidence?.manifestPath ?? 'package.json',
    source: p.source ?? 'seed',
    trackingUrl: p.evidence?.trackingUrl ?? null,
    upstreamCategory: p.upstreamCategory ?? null,
    summary: p.summary ?? null,
  }));
  const prevIds = new Set(prevPluginCandidates.map((p) => p.id));
  const seedIds = new Set(enrichedSeedEntries.map((p) => canonicalPluginId(p.repo, p.manifestPath)));
  const searchIds = new Set(searchCandidates.map((p) => p.id));
  const prevScannedIds = Array.isArray(state.catalogScan?.scannedIds) ? state.catalogScan.scannedIds : [];
  let catalogScan = { candidates: [], scannedIds: [], warnings: [], checked: 0, declared: 0, remaining: 0 };
  if (catalogScanLimit > 0) {
    const scanRes = await scanCatalogCandidates({
      catalogEntries: [...catalogEntriesById.values()],
      scannedIds: prevScannedIds,
      skipIds: [...prevIds, ...seedIds, ...searchIds],
      ignoreRepos: sources.ignoreRepos ?? [],
      limit: catalogScanLimit,
      validatorVersion,
      fetchImpl,
    });
    catalogScan = {
      candidates: scanRes.candidates,
      scannedIds: scanRes.scannedIds,
      warnings: scanRes.warnings,
      checked: scanRes.checked,
      declared: scanRes.candidates.length,
      remaining: scanRes.remaining,
    };
    warnings.push(...catalogScan.warnings);
  }
  const scannedIdSet = new Set([...prevScannedIds, ...catalogScan.scannedIds]);
  const catalogIdSet = new Set(catalogEntriesById.keys());
  const nextCatalogScannedIds =
    catalogIdSet.size > 0
      ? [...scannedIdSet].filter((id) => catalogIdSet.has(id) || prevIds.has(id)).sort()
      : [...scannedIdSet].sort();

  const candidates = mergeDiscoverySources(
    [prevPluginCandidates, enrichedSeedEntries, searchCandidates, catalogScan.candidates],
    sources.ignoreRepos ?? [],
  );

  // Merge upstream `discoveredBy` for already-tracked plugins found in catalog.
  for (const c of candidates) {
    if (catalogEntriesById.has(c.id) && !c.discoveredBy.includes('awesome-dsh-plugin')) {
      c.discoveredBy.push('awesome-dsh-plugin');
      c.discoveredBy.sort();
    }
  }

  const prevById = new Map((prevPlugins.plugins ?? []).map((p) => [p.id, p]));
  const nextFailures = { ...(state.failures ?? {}) };
  const nextRecords = [];
  let succeededFetches = 0;
  let transientCount = 0;
  const nowIso = now();

  for (const candidate of candidates) {
    const prevRecord = prevById.get(candidate.id) ?? null;
    const fetched = await fetchGitHubPluginData({
      candidate,
      prevRecord,
      validatorVersion,
      token,
      fetchImpl,
    });

    if (fetched.kind === 'transient') {
      transientCount += 1;
      const failCount = (nextFailures[candidate.id] ?? 0) + 1;
      nextFailures[candidate.id] = failCount;
      const event = failCount >= MAX_CONSECUTIVE_FAILURES ? 'E5' : 'E4';
      warnings.push(`${candidate.id}: ${fetched.errorCode} (${failCount}/${MAX_CONSECUTIVE_FAILURES})`);
      nextRecords.push(
        transitionPluginRecord({
          prevRecord,
          candidate,
          event,
          repoMeta: fetched.repoMeta ?? null,
          staleReason: event === 'E5' ? 'fetch-unreachable' : null,
          validatorVersion,
          nowIso,
        }),
      );
      continue;
    }

    succeededFetches += 1;
    delete nextFailures[candidate.id];
    nextRecords.push(
      transitionPluginRecord({
        prevRecord,
        candidate,
        event: fetched.event,
        evalResult: fetched.evalResult ?? null,
        repoMeta: fetched.repoMeta ?? null,
        staleReason: fetched.staleReason ?? null,
        validatorVersion,
        nowIso,
      }),
    );
  }

  if (candidates.length > 0 && succeededFetches === 0 && transientCount === candidates.length) {
    throw new Error('Global network outage detected (0 plugins fetched successfully); aborting without overwriting plugins.json');
  }

  const nextDoc = {
    $schema: './plugins.schema.json',
    schemaVersion: 1,
    validatorVersion,
    upstreamCatalogs: nextUpstreamCatalogs,
    plugins: nextRecords.sort((a, b) => a.id.localeCompare(b.id)),
  };

  const serialized = `${JSON.stringify(nextDoc, null, 2)}\n`;
  const dups = findDuplicateJsonKeys(serialized, { maxDepth: MAX_JSON_NESTING_DEPTH });
  if (dups.length > 0) {
    throw new Error(`Generated plugins.json contains duplicate keys: ${dups.join(', ')}`);
  }
  await validateAgainstPluginsSchema(nextDoc, pluginsSchemaPath);

  const wrotePlugins = writeFileAtomically(pluginsPath, serialized);
  writeFileAtomically(
    statePath,
    `${JSON.stringify(
      { feeds: nextFeedState, failures: nextFailures, catalogScan: { scannedIds: nextCatalogScannedIds } },
      null,
      2,
    )}\n`,
  );

  return {
    wrotePlugins,
    count: nextRecords.length,
    warnings,
    pluginsDoc: nextDoc,
    catalogScan: { checked: catalogScan.checked, declared: catalogScan.declared, remaining: catalogScan.remaining },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const discoverSearch = args.includes('--discover-search');
  const stateIdx = args.indexOf('--state-file');
  const statePath = stateIdx !== -1 && args[stateIdx + 1] ? path.resolve(args[stateIdx + 1]) : DEFAULT_STATE_PATH;
  const res = await runSync({ discoverSearch, statePath });
  for (const w of res.warnings) {
    process.stderr.write(`WARN: ${w}\n`);
  }
  process.stdout.write(`OK: synced ${res.count} plugin(s) (updated=${res.wrotePlugins})\n`);
  process.stdout.write(
    `Catalog scan: checked=${res.catalogScan.checked} declared=${res.catalogScan.declared} remaining=${res.catalogScan.remaining}\n`,
  );
}
