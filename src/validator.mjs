/**
 * Zero-dependency offline validator for the `dsh.dataDirs` protocol (wire v1, v2 & v3).
 *
 * Covers:
 *  - Layer 1 (structural): types, required fields, enums, formats, lengths, unknown keys,
 *    and `dataDirsVersion` <-> `root` linkage matching `schema/dsh-object.schema.json`.
 *  - Layer 2 (static semantics): tree-wide `id` uniqueness, nesting depth <= 5, parent
 *    literal `exclude` conflicts, `@$` reserved prefix, direct absolute path refusal,
 *    `$DSH_HOME` forbidden control-plane claims, and per-package 100-area cap.
 *
 * Runtime filesystem checks (real paths, symlinks/junctions, physical overlap, restore
 * allowlists) are intentionally outside offline validation; see docs/security.md.
 */

export const SUPPORTED_DATA_DIRS_VERSIONS = Object.freeze([1, 2, 3]);
export const MAX_DECLARED_AREAS_PER_PACKAGE = 100;
export const MAX_DECLARED_NESTING_DEPTH = 5;

export const KNOWN_DECLARED_AREA_KEYS = new Set([
  'path',
  'role',
  'backup',
  'id',
  'children',
  'include',
  'exclude',
  'env',
  'required',
  'label',
  'resolve',
  'allowOutsideHome',
  'root',
  'consistency',
]);

export const FORBIDDEN_DSH_HOME_PATHS = Object.freeze([
  'settings.yaml',
  'cordis.patch.yml',
  'AGENTS.md',
  '.credentials.yaml',
  'profiles',
  'sessions',
  'credentials',
  'storages',
  'attachments',
  'skills',
  '.agent-presets',
  'dsh-config-manager',
  'sync',
  'market',
  'exports',
  'plugin-data',
  'node_modules',
  '.git',
  'cache',
  'logs',
  'tmp',
  '.tmp',
]);

const ROLE_VALUES = new Set(['config', 'assets', 'cache']);
const BACKUP_VALUES = new Set(['take', 'skip']);
const ROOT_VALUES = new Set(['osHome', 'dshHome']);
const CONSISTENCY_VALUES = new Set(['default', 'sqlite-wal']);
const FROM_SETTING_RE = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const FORBIDDEN_SETTING_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const CREDENTIAL_EXCLUDE_RE = /(?:credential|secret|token|auth|\.key$|\.pem$)/i;
const SINGLE_CONFIG_FILE_RE = /\.(?:json|ya?ml|toml|ini|conf|rc)$/i;

const MAX_AREA_LABEL_CHARS = 40;
const MAX_AREA_LABEL_LOCALES = 20;
const LOCALE_KEY_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
// eslint-disable-next-line no-control-regex
const LABEL_TEXT_RE = /^(?=.*\S)[^\u0000-\u001f\u007f]+$/;
const AREA_ID_RE = /^[a-z0-9][a-z0-9._-]*$/;
const ENV_NAME_RE = /^\S.*$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001f]/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function describeValue(value) {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  try {
    return String(value);
  } catch {
    return '';
  }
}

export function isSupportedDataDirsVersion(version) {
  return version === 1 || version === 2 || version === 3;
}

/**
 * Strict POSIX relative path normalization matching `RelativeHomePath` in JSON Schema.
 * Rejects backslashes, control chars, leading/trailing `/`, drive letters, empty/`.`/`..`/`~` segments.
 * Returns normalized string or `null`.
 */
export function normalizeDeclaredRel(value) {
  if (typeof value !== 'string') return null;
  if (value.includes('\\') || CONTROL_CHAR_RE.test(value)) return null;
  if (value !== value.trim()) return null;
  if (value === '' || value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.endsWith('/')) return null;
  for (const part of value.split('/')) {
    if (part === '' || part === '.' || part === '..' || part === '~') return null;
  }
  return value;
}

export function hasUnsupportedGlobSyntax(pattern) {
  return pattern.startsWith('!') || /[?[\]{}]/.test(pattern);
}

export function normalizeAreaId(value) {
  if (typeof value !== 'string') return null;
  if (value.length === 0 || value.length > 40) return null;
  return AREA_ID_RE.test(value) ? value : null;
}

function normalizeLabelText(value) {
  if (typeof value !== 'string') return undefined;
  if (value.length === 0 || value.length > MAX_AREA_LABEL_CHARS) return undefined;
  if (!LABEL_TEXT_RE.test(value)) return undefined;
  return value;
}

export function normalizeAreaLabel(value) {
  if (typeof value === 'string') return normalizeLabelText(value);
  if (!isPlainObject(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length === 0 || entries.length > MAX_AREA_LABEL_LOCALES) return undefined;
  const out = {};
  for (const [k, v] of entries) {
    if (!LOCALE_KEY_RE.test(k)) return undefined;
    const text = normalizeLabelText(v);
    if (text === undefined) return undefined;
    out[k] = text;
  }
  return out;
}

export function normalizeResolveFrom(value) {
  if (typeof value !== 'string') return null;
  if (value.includes('\\') || CONTROL_CHAR_RE.test(value)) return null;
  if (value === '' || value.trim() === '') return null;
  if (value.startsWith('//') || /^[A-Za-z]:/.test(value) || value.startsWith('/')) return null;
  if (value.startsWith('~/')) {
    const rest = value.slice(2);
    if (rest.startsWith('@$') || rest.startsWith('~')) return null;
    const norm = normalizeDeclaredRel(rest);
    return norm === null ? null : `~/${norm}`;
  }
  if (value.startsWith('@$') || value.startsWith('~')) return null;
  return normalizeDeclaredRel(value);
}

function isValidResolveKey(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 64 &&
    value.trim() !== '' &&
    !value.includes('.') &&
    !CONTROL_CHAR_RE.test(value)
  );
}

export function isValidFromSettingKey(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 64) return false;
  if (!FROM_SETTING_RE.test(value)) return false;
  return !value.split('.').some((seg) => FORBIDDEN_SETTING_SEGMENTS.has(seg));
}

export function isForbiddenDshHomeRel(relPath) {
  const norm = normalizeDeclaredRel(relPath);
  if (norm === null) return false;
  const lower = norm.toLowerCase();
  return FORBIDDEN_DSH_HOME_PATHS.some((prefix) => {
    const p = prefix.toLowerCase();
    return lower === p || lower.startsWith(`${p}/`);
  });
}

function countSubtreeNodes(node, depth) {
  let total = 1;
  if (depth < MAX_DECLARED_NESTING_DEPTH && isPlainObject(node) && Array.isArray(node.children)) {
    for (const child of node.children) {
      total += countSubtreeNodes(child, depth + 1);
    }
  }
  return total;
}

/**
 * Validate a standalone `dsh` object (containing `dataDirs` and optional `dataDirsVersion`).
 *
 * @param {unknown} dsh
 * @param {{ packageName?: string, strict?: boolean }} [options]
 */
export function validateDshObject(dsh, options = {}) {
  const packageName =
    typeof options.packageName === 'string' && options.packageName.trim() !== ''
      ? options.packageName.trim()
      : 'unknown-package';

  const errors = [];
  const warnings = [];
  const diagnostics = [];

  const pushError = (code, field, entryPath, message) => {
    errors.push({ code, field, path: entryPath, message });
    diagnostics.push({ code, severity: 'error', packageName, field, path: entryPath, message });
  };

  const pushWarning = (code, field, entryPath, message) => {
    warnings.push({ code, field, path: entryPath, message });
    diagnostics.push({ code, severity: 'warning', packageName, field, path: entryPath, message });
  };

  if (!isPlainObject(dsh)) {
    pushError('invalid-data-dirs', 'dsh.dataDirs', '', 'dsh must be a JSON object containing a non-empty dataDirs array');
    return {
      ok: false,
      protocolVersion: 1,
      areas: 0,
      areasTruncated: 0,
      errors,
      warnings,
      diagnostics,
    };
  }

  if (dsh.dataDirsVersion !== undefined && !isSupportedDataDirsVersion(dsh.dataDirsVersion)) {
    pushError(
      'unsupported-protocol-version',
      'dsh.dataDirsVersion',
      '',
      `Unsupported dsh.dataDirsVersion (${JSON.stringify(dsh.dataDirsVersion)}); supported versions are ${SUPPORTED_DATA_DIRS_VERSIONS.join(', ')}`,
    );
    return {
      ok: false,
      protocolVersion: typeof dsh.dataDirsVersion === 'number' ? dsh.dataDirsVersion : 1,
      areas: 0,
      areasTruncated: 0,
      errors,
      warnings,
      diagnostics,
    };
  }

  const protocolVersion = dsh.dataDirsVersion === undefined ? 1 : dsh.dataDirsVersion;

  if (!Array.isArray(dsh.dataDirs) || dsh.dataDirs.length === 0) {
    pushError('invalid-data-dirs', 'dsh.dataDirs', '', 'dsh.dataDirs must be a non-empty array');
    return {
      ok: false,
      protocolVersion,
      areas: 0,
      areasTruncated: 0,
      errors,
      warnings,
      diagnostics,
    };
  }

  const seenIds = new Set();
  let visitedNodes = 0;
  let areasTruncated = 0;
  let validAreaCount = 0;

  const visitList = (list, depth, parent, locPrefix) => {
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (visitedNodes >= MAX_DECLARED_AREAS_PER_PACKAGE) {
        areasTruncated += countSubtreeNodes(item, depth);
        continue;
      }
      visitedNodes += 1;
      const loc = `${locPrefix}[${i}]`;

      if (depth > MAX_DECLARED_NESTING_DEPTH) {
        const rawPath = isPlainObject(item) ? describeValue(item.path) : '';
        pushError(
          'max-depth-exceeded',
          'children',
          rawPath !== '' ? rawPath : loc,
          `Nesting depth exceeds maximum of ${MAX_DECLARED_NESTING_DEPTH} levels`,
        );
        continue;
      }

      if (!isPlainObject(item)) {
        pushError('not-an-object', '$', loc, 'Each dataDirs entry must be a JSON object');
        continue;
      }

      const rawPathStr = typeof item.path === 'string' ? item.path : '';
      const entryLabel = rawPathStr !== '' ? rawPathStr : loc;
      let dropped = false;

      for (const key of Object.keys(item)) {
        if (!KNOWN_DECLARED_AREA_KEYS.has(key)) {
          pushError(
            'declaration.unknown-key',
            key,
            entryLabel,
            `Unknown field "${key}" (additionalProperties: false)`,
          );
        }
      }

      let relSeg = null;
      if (!Object.hasOwn(item, 'path') || typeof item.path !== 'string' || item.path.trim() === '') {
        pushError('missing-path', 'path', loc, 'Missing required non-empty string field "path"');
        dropped = true;
      } else if (item.path.trim().startsWith('@$')) {
        pushError('reserved-prefix', 'path', item.path, `Path "${item.path}" uses reserved prefix "@$"`);
        dropped = true;
      } else {
        relSeg = normalizeDeclaredRel(item.path);
        if (relSeg === null) {
          pushError(
            'invalid-path',
            'path',
            item.path,
            `Path "${item.path}" must be a relative POSIX path without backslashes, "..", ".", "~", or trailing "/"`,
          );
          dropped = true;
        }
      }

      let root = protocolVersion === 1 ? 'osHome' : parent !== null ? parent.root : 'osHome';
      if (item.root !== undefined) {
        if (protocolVersion < 2) {
          pushError('root-requires-v2', 'root', entryLabel, 'Field "root" requires dsh.dataDirsVersion: 2');
        } else if (!ROOT_VALUES.has(item.root)) {
          pushError(
            'invalid-root',
            'root',
            entryLabel,
            `Invalid root "${describeValue(item.root)}"; allowed values are "osHome" and "dshHome"`,
          );
          dropped = true;
        } else {
          root = item.root;
        }
      }

      if (item.consistency !== undefined) {
        if (protocolVersion < 3) {
          pushError(
            'consistency-requires-v3',
            'consistency',
            entryLabel,
            'Field "consistency" requires dsh.dataDirsVersion: 3',
          );
        } else if (!CONSISTENCY_VALUES.has(item.consistency)) {
          pushError(
            'declaration.field-ignored',
            'consistency',
            entryLabel,
            `Invalid consistency "${describeValue(item.consistency)}"; allowed values are "default" and "sqlite-wal"`,
          );
        }
      }

      if (item.role !== undefined && !ROLE_VALUES.has(item.role)) {
        pushError(
          'declaration.field-ignored',
          'role',
          entryLabel,
          `Invalid role "${describeValue(item.role)}"; allowed values are "config", "assets", and "cache"`,
        );
      }

      if (item.backup !== undefined && !BACKUP_VALUES.has(item.backup)) {
        pushError(
          'declaration.field-ignored',
          'backup',
          entryLabel,
          `Invalid backup "${describeValue(item.backup)}"; allowed values are "take" and "skip"`,
        );
      }

      if (item.required !== undefined && typeof item.required !== 'boolean') {
        pushError('declaration.field-ignored', 'required', entryLabel, 'Field "required" must be a boolean');
      }

      if (item.allowOutsideHome !== undefined && typeof item.allowOutsideHome !== 'boolean') {
        pushError(
          'declaration.field-ignored',
          'allowOutsideHome',
          entryLabel,
          'Field "allowOutsideHome" must be a boolean',
        );
      }

      if (item.label !== undefined && normalizeAreaLabel(item.label) === undefined) {
        pushError(
          'declaration.field-ignored',
          'label',
          entryLabel,
          'Field "label" must be a 1..40 char string without control chars or a localized object (1..20 BCP-47 keys)',
        );
      }

      const validExcludes = [];
      for (const patField of ['include', 'exclude']) {
        const rawList = item[patField];
        if (rawList === undefined) continue;
        if (!Array.isArray(rawList)) {
          pushError('declaration.pattern-ignored', patField, entryLabel, `Field "${patField}" must be an array of strings`);
          continue;
        }
        for (const pat of rawList) {
          const norm = normalizeDeclaredRel(pat);
          if (norm === null || norm.startsWith('@$') || hasUnsupportedGlobSyntax(norm)) {
            pushError(
              'declaration.pattern-ignored',
              patField,
              entryLabel,
              `Invalid ${patField} pattern "${describeValue(pat)}" (must be relative POSIX path without "@$", "\\", "?", "[...]", "{a,b}", or leading "!")`,
            );
          } else if (patField === 'exclude') {
            validExcludes.push(norm);
          }
        }
      }

      if (item.env !== undefined) {
        if (!Array.isArray(item.env)) {
          pushError('declaration.pattern-ignored', 'env', entryLabel, 'Field "env" must be an array of non-empty strings');
        } else {
          for (const envName of item.env) {
            if (typeof envName !== 'string' || !ENV_NAME_RE.test(envName)) {
              pushError(
                'declaration.pattern-ignored',
                'env',
                entryLabel,
                `Invalid env name "${describeValue(envName)}" (must be a non-empty string without leading whitespace)`,
              );
            }
          }
        }
      }

      if (item.resolve !== undefined) {
        if (!isPlainObject(item.resolve)) {
          pushError(
            'declaration.field-ignored',
            'resolve',
            entryLabel,
            'Field "resolve" must be an object with ("from" and "key") or "fromSetting"',
          );
        } else {
          for (const rKey of Object.keys(item.resolve)) {
            if (rKey !== 'from' && rKey !== 'key' && rKey !== 'fromSetting') {
              pushError(
                'declaration.unknown-key',
                `resolve.${rKey}`,
                entryLabel,
                `Unknown field "resolve.${rKey}" (additionalProperties: false)`,
              );
            }
          }
          const hasFromSetting = Object.hasOwn(item.resolve, 'fromSetting');
          const hasFromOrKey = Object.hasOwn(item.resolve, 'from') || Object.hasOwn(item.resolve, 'key');
          if (hasFromSetting) {
            if (protocolVersion < 3) {
              pushError(
                'from-setting-requires-v3',
                'resolve.fromSetting',
                entryLabel,
                'Field "resolve.fromSetting" requires dsh.dataDirsVersion: 3',
              );
            }
            if (hasFromOrKey) {
              pushError(
                'declaration.field-ignored',
                'resolve',
                entryLabel,
                'Field "resolve.fromSetting" cannot be combined with "from" or "key"',
              );
            }
            if (!isValidFromSettingKey(item.resolve.fromSetting)) {
              pushError(
                'declaration.field-ignored',
                'resolve.fromSetting',
                entryLabel,
                'Field "resolve.fromSetting" must be a 1..64 char key or dot-path using [A-Za-z0-9_-] segments',
              );
            }
          } else {
            if (normalizeResolveFrom(item.resolve.from) === null) {
              pushError(
                'declaration.field-ignored',
                'resolve.from',
                entryLabel,
                'Field "resolve.from" must be a safe home-relative path (optional "~/" prefix)',
              );
            }
            if (!isValidResolveKey(item.resolve.key)) {
              pushError(
                'declaration.field-ignored',
                'resolve.key',
                entryLabel,
                'Field "resolve.key" must be a 1..64 char top-level key without "." or control chars',
              );
            }
          }
        }
      }

      let declaredId = null;
      if (item.id !== undefined) {
        declaredId = normalizeAreaId(item.id);
        if (declaredId === null) {
          pushError(
            'invalid-id',
            'id',
            entryLabel,
            `Invalid id "${describeValue(item.id)}" (must match ^[a-z0-9][a-z0-9._-]{0,39}$)`,
          );
          dropped = true;
        } else if (seenIds.has(declaredId)) {
          pushError('duplicate-id', 'id', entryLabel, `Duplicate area id "${declaredId}" within declaration tree`);
          dropped = true;
        }
      }

      const detached = parent !== null && root !== parent.root;
      const fullRelPath = relSeg !== null ? (parent !== null && !detached ? `${parent.relPath}/${relSeg}` : relSeg) : entryLabel;

      if (relSeg !== null && parent !== null && !detached) {
        const excludedByParent = parent.literalExcludes.some((ex) => ex === relSeg || relSeg.startsWith(`${ex}/`));
        if (excludedByParent) {
          pushError(
            'child-excluded-by-parent',
            'path',
            fullRelPath,
            `Child path "${relSeg}" is covered by parent's literal exclude rule`,
          );
          dropped = true;
        }
      }

      if (relSeg !== null && root === 'dshHome' && isForbiddenDshHomeRel(fullRelPath)) {
        pushError(
          'reserved-dsh-path',
          'path',
          fullRelPath,
          `Path "${fullRelPath}" under root "dshHome" claims a reserved $DSH_HOME control-plane location`,
        );
        dropped = true;
      }

      const derivedId = parent?.areaId !== undefined && relSeg !== null ? `${parent.areaId}/${relSeg}` : undefined;
      const areaId = declaredId ?? derivedId;

      if (declaredId === null && derivedId !== undefined && seenIds.has(derivedId)) {
        pushError(
          'duplicate-id',
          'id',
          fullRelPath,
          `Duplicate derived area id "${derivedId}" within declaration tree`,
        );
        dropped = true;
      }

      if (item.allowOutsideHome === true) {
        if (areaId === undefined) {
          pushError(
            'id-required',
            'id',
            fullRelPath,
            'allowOutsideHome: true requires an explicit "id" (or an ancestor with a stable "id")',
          );
          dropped = true;
        } else if (item.env === undefined && item.resolve === undefined && relSeg !== null) {
          pushWarning(
            'declaration.unused-field',
            'allowOutsideHome',
            fullRelPath,
            'allowOutsideHome: true has no effect without "env" or "resolve"',
          );
        }
      }

      if (item.children !== undefined && (!Array.isArray(item.children) || item.children.length === 0)) {
        pushError('invalid-children', 'children', fullRelPath, 'Field "children" must be a non-empty array');
        dropped = true;
      }

      if (dropped) continue;

      const effectiveRole = ROLE_VALUES.has(item.role) ? item.role : 'config';
      const effectiveBackup = BACKUP_VALUES.has(item.backup)
        ? item.backup
        : effectiveRole === 'cache'
          ? 'skip'
          : 'take';

      if (protocolVersion >= 3 && item.consistency === 'sqlite-wal' && effectiveBackup === 'skip') {
        pushWarning(
          'declaration.unused-field',
          'consistency',
          fullRelPath,
          'consistency: "sqlite-wal" has no effect when effective backup is "skip"',
        );
      }

      if (options.strict === true) {
        const hasInclude = Array.isArray(item.include) && item.include.length > 0;
        const hasCredentialExclude = validExcludes.some((pat) => CREDENTIAL_EXCLUDE_RE.test(pat));
        const isSingleConfigFile = relSeg !== null && SINGLE_CONFIG_FILE_RE.test(relSeg);
        if (effectiveRole === 'config' && effectiveBackup === 'take' && !hasInclude && !hasCredentialExclude && !isSingleConfigFile) {
          pushWarning(
            'declaration.missing-sensitive-exclude',
            'exclude',
            fullRelPath,
            'Area with role "config" and no "include" whitelist should exclude sensitive credential patterns (e.g. "*credential*", "*secret*", "*token*", "*.key", "*.pem")',
          );
        }
      }

      if (areaId !== undefined) seenIds.add(areaId);
      validAreaCount += 1;

      if (Array.isArray(item.children) && item.children.length > 0) {
        const literalExcludes = validExcludes.filter((p) => !p.includes('*'));
        visitList(
          item.children,
          depth + 1,
          {
            relPath: fullRelPath,
            root,
            areaId,
            literalExcludes,
          },
          `${loc}.children`,
        );
      }
    }
  };

  visitList(dsh.dataDirs, 1, null, 'dataDirs');

  if (areasTruncated > 0) {
    pushError(
      'declaration.area-cap-exceeded',
      'dsh.dataDirs',
      '',
      `Total declared areas exceed per-package limit of ${MAX_DECLARED_AREAS_PER_PACKAGE} (${areasTruncated} truncated)`,
    );
  }

  return {
    ok: errors.length === 0 && (options.strict !== true || warnings.length === 0),
    protocolVersion,
    areas: validAreaCount,
    areasTruncated,
    errors,
    warnings,
    diagnostics,
  };
}

/**
 * Validate a plugin `package.json` manifest containing `dsh.dataDirs`.
 *
 * @param {unknown} manifest
 */
export function validateManifest(manifest, options = {}) {
  if (!isPlainObject(manifest)) {
    const msg = 'package.json root must be a JSON object';
    return {
      ok: false,
      protocolVersion: 1,
      areas: 0,
      areasTruncated: 0,
      errors: [{ code: 'invalid-manifest', field: '$', path: '', message: msg }],
      warnings: [],
      diagnostics: [{ code: 'invalid-manifest', severity: 'error', packageName: 'unknown-package', field: '$', path: '', message: msg }],
    };
  }
  const packageName =
    typeof manifest.name === 'string' && manifest.name.trim() !== ''
      ? manifest.name.trim()
      : 'unknown-package';
  if (!Object.hasOwn(manifest, 'dsh') || manifest.dsh === undefined) {
    const msg = 'Manifest does not declare dsh.dataDirs';
    return {
      ok: false,
      protocolVersion: 1,
      areas: 0,
      areasTruncated: 0,
      errors: [{ code: 'missing-data-dirs', field: 'dsh.dataDirs', path: '', message: msg }],
      warnings: [],
      diagnostics: [{ code: 'missing-data-dirs', severity: 'error', packageName, field: 'dsh.dataDirs', path: '', message: msg }],
    };
  }
  return validateDshObject(manifest.dsh, { ...options, packageName });
}
