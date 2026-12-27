import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as api from '../src/index.mjs';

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
});
