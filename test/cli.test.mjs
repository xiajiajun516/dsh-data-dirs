import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as api from '../src/index.mjs';
import { findDuplicateJsonKeys } from '../conformance/run-schema-suite.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'dsh-data-dirs.mjs');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const tmpDirs = [];
function makeTmpFile(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-data-dirs-cli-'));
  tmpDirs.push(dir);
  const full = path.join(dir, name);
  fs.writeFileSync(full, content, 'utf8');
  return full;
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [BIN, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status ?? -1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

after(() => {
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('dsh-data-dirs CLI', () => {
  it('prints help with exit 0', () => {
    const res = runCli(['--help']);
    assert.equal(res.status, 0);
    assert.match(res.stdout, /dsh-data-dirs validate/);
    assert.match(res.stdout, /--max-bytes/);
  });

  it('prints version matching package.json with exit 0', () => {
    const res = runCli(['--version']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout.trim(), PKG.version);
  });

  it('validates a valid v1 package.json', () => {
    const file = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'my-v1-plugin',
        dsh: {
          dataDirsVersion: 1,
          dataDirs: [{ path: '.my-v1-plugin', id: 'main', role: 'config' }],
        },
      }),
    );
    const res = runCli(['validate', file]);
    assert.equal(res.status, 0);
    assert.match(res.stdout, /OK .* 1 valid area\(s\) \(wire v1\)/);
  });

  it('validates a valid v2 package.json via shorthand and --json', () => {
    const file = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'my-v2-plugin',
        dsh: {
          dataDirsVersion: 2,
          dataDirs: [{ path: 'my-v2', root: 'dshHome', id: 'main', role: 'config' }],
        },
      }),
    );
    const res = runCli([file, '--json']);
    assert.equal(res.status, 0);
    const body = JSON.parse(res.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.protocolVersion, 2);
    assert.equal(body.areas, 1);
    assert.equal(body.errors.length, 0);
  });

  it('validates standalone dsh object example with --dsh-only', () => {
    const res = runCli(['validate', path.join(ROOT, 'examples/v2/full-coverage.json'), '--dsh-only', '--json']);
    assert.equal(res.status, 0);
    const body = JSON.parse(res.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.areas, 17);
  });

  it('fails with exit 1 on unknown key typo, v1 root, v2 absolute path, and forbidden dshHome path', () => {
    const cases = [
      {
        dsh: { dataDirs: [{ path: '.a', exculde: ['tmp'] }] },
        code: 'declaration.unknown-key',
      },
      {
        dsh: { dataDirsVersion: 1, dataDirs: [{ path: 'a', root: 'dshHome' }] },
        code: 'root-requires-v2',
      },
      {
        dsh: { dataDirsVersion: 2, dataDirs: [{ path: '/opt/plugin', id: 'main', allowOutsideHome: true }] },
        code: 'invalid-path',
      },
      {
        dsh: { dataDirsVersion: 2, dataDirs: [{ path: 'Profiles/web', root: 'dshHome' }] },
        code: 'reserved-dsh-path',
      },
    ];

    for (const tc of cases) {
      const file = makeTmpFile('package.json', JSON.stringify({ name: 'bad-pkg', dsh: tc.dsh }));
      const res = runCli(['validate', file, '--json']);
      assert.equal(res.status, 1, `expected exit 1 for ${tc.code}`);
      const body = JSON.parse(res.stdout);
      assert.equal(body.ok, false);
      assert.ok(
        body.diagnostics.some((d) => d.code === tc.code && d.severity === 'error'),
        `expected error diagnostic ${tc.code}, got ${JSON.stringify(body.diagnostics)}`,
      );
    }
  });

  it('allows warnings by default and fails on warnings with --strict', () => {
    const file = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'warn-pkg',
        dsh: {
          dataDirs: [{ path: '.a', id: 'main', allowOutsideHome: true }],
        },
      }),
    );

    const normal = runCli(['validate', file, '--json']);
    assert.equal(normal.status, 0);
    const normalBody = JSON.parse(normal.stdout);
    assert.equal(normalBody.ok, true);
    assert.ok(normalBody.warnings.some((w) => w.code === 'declaration.unused-field'));

    const strict = runCli(['validate', file, '--strict', '--json']);
    assert.equal(strict.status, 1);
    const strictBody = JSON.parse(strict.stdout);
    assert.equal(strictBody.ok, false);
  });

  it('warns in --strict mode when config area has no include whitelist and no sensitive exclude', () => {
    const file = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'broad-config-pkg',
        dsh: {
          dataDirsVersion: 3,
          dataDirs: [{ path: 'broad-cfg', root: 'dshHome', role: 'config' }],
        },
      }),
    );

    const normal = runCli(['validate', file, '--json']);
    assert.equal(normal.status, 0);
    const normalBody = JSON.parse(normal.stdout);
    assert.equal(normalBody.warnings.length, 0);

    const strict = runCli(['validate', file, '--strict', '--json']);
    assert.equal(strict.status, 1);
    const strictBody = JSON.parse(strict.stdout);
    assert.ok(strictBody.warnings.some((w) => w.code === 'declaration.missing-sensitive-exclude'));

    const lockOnlyFile = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'lock-only-pkg',
        dsh: {
          dataDirsVersion: 3,
          dataDirs: [{ path: 'lock-cfg', root: 'dshHome', role: 'config', exclude: ['*.lock', '*.tmp'] }],
        },
      }),
    );
    const lockOnlyStrict = runCli(['validate', lockOnlyFile, '--strict', '--json']);
    assert.equal(lockOnlyStrict.status, 1);
    const lockOnlyBody = JSON.parse(lockOnlyStrict.stdout);
    assert.ok(lockOnlyBody.warnings.some((w) => w.code === 'declaration.missing-sensitive-exclude'));

    const safeFile = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'safe-config-pkg',
        dsh: {
          dataDirsVersion: 3,
          dataDirs: [
            {
              path: 'safe-cfg',
              root: 'dshHome',
              role: 'config',
              exclude: ['*credential*', '*.lock'],
              consistency: 'sqlite-wal',
              resolve: { fromSetting: 'localStoragePath' },
            },
          ],
        },
      }),
    );
    const safeStrict = runCli(['validate', safeFile, '--strict', '--json']);
    assert.equal(safeStrict.status, 0);

    const singleFile = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'single-file-pkg',
        dsh: {
          dataDirsVersion: 3,
          dataDirs: [{ path: '.myplugin.json', root: 'osHome', role: 'config' }],
        },
      }),
    );
    assert.equal(runCli(['validate', singleFile, '--strict', '--json']).status, 0);

    const cacheSqliteFile = makeTmpFile(
      'package.json',
      JSON.stringify({
        name: 'cache-sqlite-pkg',
        dsh: {
          dataDirsVersion: 3,
          dataDirs: [{ path: 'tmp-db', root: 'dshHome', role: 'cache', consistency: 'sqlite-wal' }],
        },
      }),
    );
    const cacheWarn = JSON.parse(runCli(['validate', cacheSqliteFile, '--json']).stdout);
    assert.ok(cacheWarn.warnings.some((w) => w.code === 'declaration.unused-field' && w.field === 'consistency'));
  });

  it('exits with 2 for missing file, invalid JSON, and unknown flag', () => {
    assert.equal(runCli(['validate', path.join(ROOT, 'does-not-exist.json')]).status, 2);

    const badJson = makeTmpFile('bad.json', '{not valid json');
    assert.equal(runCli(['validate', badJson]).status, 2);

    assert.equal(runCli(['--no-such-flag']).status, 2);
  });

  it('enforces default 1 MiB limit and configurable --max-bytes (1..16777216)', () => {
    const oversized = makeTmpFile(
      'huge.json',
      JSON.stringify({
        name: 'huge-pkg',
        pad: 'x'.repeat(1024 * 1024),
        dsh: { dataDirs: [{ path: '.huge' }] },
      }),
    );

    const rejected = runCli(['validate', oversized, '--json']);
    assert.equal(rejected.status, 2);
    const rejectedBody = JSON.parse(rejected.stdout);
    assert.equal(rejectedBody.ok, false);
    assert.equal(rejectedBody.errors[0].code, 'file-too-large');

    const allowed = runCli(['validate', oversized, '--max-bytes', '2097152', '--json']);
    assert.equal(allowed.status, 0);
    assert.equal(JSON.parse(allowed.stdout).ok, true);

    const allowedEq = runCli(['validate', oversized, '--max-bytes=2097152', '--json']);
    assert.equal(allowedEq.status, 0);

    const allowedMax = runCli(['validate', oversized, '--max-bytes', '16777216', '--json']);
    assert.equal(allowedMax.status, 0);
    assert.equal(JSON.parse(allowedMax.stdout).ok, true);

    const smallFile = makeTmpFile(
      'small.json',
      JSON.stringify({ name: 'small-pkg', dsh: { dataDirs: [{ path: '.small' }] } }),
    );
    const rejectedMin = runCli(['validate', smallFile, '--max-bytes', '1', '--json']);
    assert.equal(rejectedMin.status, 2);
    const rejectedMinBody = JSON.parse(rejectedMin.stdout);
    assert.equal(rejectedMinBody.ok, false);
    assert.equal(rejectedMinBody.errors[0].code, 'file-too-large');

    for (const badArgs of [
      ['validate', oversized, '--max-bytes', '0'],
      ['validate', oversized, '--max-bytes', '-1'],
      ['validate', oversized, '--max-bytes', '16777217'],
      ['validate', oversized, '--max-bytes', 'abc'],
      ['validate', oversized, '--max-bytes'],
    ]) {
      assert.equal(runCli(badArgs).status, 2, `expected exit 2 for ${badArgs.join(' ')}`);
    }
  });
});

describe('dsh-data-dirs programmatic API', () => {
  it('exports validator functions and constants', () => {
    assert.deepEqual(api.SUPPORTED_DATA_DIRS_VERSIONS, [1, 2, 3]);
    assert.equal(typeof api.validateManifest, 'function');
    assert.equal(typeof api.validateDshObject, 'function');
    assert.equal(api.isForbiddenDshHomeRel('Profiles/web'), true);
    assert.equal(api.isForbiddenDshHomeRel('storages-extra'), false);

    const missing = api.validateManifest({ name: 'no-dsh' });
    assert.equal(missing.ok, false);
    assert.equal(missing.errors[0].code, 'missing-data-dirs');
  });

  it('unifies strict: true ok contract between API and CLI', () => {
    const warnManifest = {
      name: 'strict-api-pkg',
      dsh: {
        dataDirs: [{ path: '.a', id: 'main', allowOutsideHome: true }],
      },
    };
    const nonStrict = api.validateManifest(warnManifest);
    assert.equal(nonStrict.ok, true);
    assert.ok(nonStrict.warnings.length > 0);

    const strictApi = api.validateManifest(warnManifest, { strict: true });
    assert.equal(strictApi.ok, false);
    assert.ok(strictApi.warnings.length > 0);

    const strictDsh = api.validateDshObject(warnManifest.dsh, { strict: true });
    assert.equal(strictDsh.ok, false);

    const cleanDsh = { dataDirs: [{ path: '.a', role: 'assets' }] };
    assert.equal(api.validateDshObject(cleanDsh, { strict: true }).ok, true);

    const tmpFile = makeTmpFile('package.json', JSON.stringify(warnManifest));
    const cliStrict = JSON.parse(runCli(['validate', tmpFile, '--strict', '--json']).stdout);
    assert.equal(strictApi.ok, cliStrict.ok);
  });

  it('detects duplicate derived ids while allowing unique derived ids', () => {
    const unique = api.validateDshObject({
      dataDirs: [
        {
          path: '.app',
          id: 'main',
          children: [
            { path: 'alpha', role: 'config' },
            { path: 'beta', role: 'assets' },
          ],
        },
      ],
    });
    assert.equal(unique.ok, true);
    assert.equal(unique.areas, 3);

    const dup = api.validateDshObject({
      dataDirs: [
        {
          path: '.app',
          id: 'main',
          children: [
            { path: 'sub', role: 'config' },
            { path: 'sub', role: 'assets' },
          ],
        },
      ],
    });
    assert.equal(dup.ok, false);
    assert.ok(dup.errors.some((e) => e.code === 'duplicate-id'));
  });
});

describe('strict JSON duplicate key scanner', () => {
  it('detects root and nested duplicate keys while allowing distinct sibling scopes', () => {
    assert.deepEqual(findDuplicateJsonKeys('{"a": 1, "b": 2, "nested": {"a": 3}}'), []);
    assert.deepEqual(findDuplicateJsonKeys('{"note": "a \\"quoted\\" key", "ok": true}'), []);
    assert.deepEqual(findDuplicateJsonKeys('{"a": 1, "a": 2}'), ['a']);
    assert.deepEqual(findDuplicateJsonKeys('{"$defs": {"V3": {}, "V3": {}, "ok": {"x": 1, "x": 2}}}'), [
      '$defs.V3',
      '$defs.ok.x',
    ]);
    assert.deepEqual(findDuplicateJsonKeys('{"\\u0061": 1, "a": 2}'), ['a']);
    assert.deepEqual(findDuplicateJsonKeys('[{"x": 1, "x": 2}, {"x": 3}]'), ['[0].x']);
    for (const bad of [
      '{"a": "unterminated',
      '{"a": 1,}',
      '{"a": "\\x"}',
      '{} extra',
    ]) {
      assert.throws(() => findDuplicateJsonKeys(bad), `expected throw for ${bad}`);
    }
  });
});
