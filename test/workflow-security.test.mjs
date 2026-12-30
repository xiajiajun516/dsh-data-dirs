import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// Static hardening checks for GitHub Actions workflows. These tests read the
// workflow YAML as text on purpose: the project has no YAML dependency, and the
// checks below only need a small, predictable subset of the format.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOWS_DIR = path.join(ROOT, '.github', 'workflows');

const CI_FILE = 'ci.yml';
const PUBLISH_FILE = 'publish.yml';
const REGISTRY_SYNC_FILE = 'registry-sync.yml';
const WORKFLOW_FILES = [CI_FILE, PUBLISH_FILE, REGISTRY_SYNC_FILE];

// actions/<name>@<40 hex> only: tags and branches are mutable and not allowed.
const PINNED_USE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}$/;

// Automation that would merge, approve, review, close, or reopen a pull
// request must never appear in these workflows.
const FORBIDDEN_AUTOMATION = [
  ['gh pr merge / review / close / reopen', /\bgh\s+pr\s+(?:merge|review|close|reopen)\b/],
  ['GraphQL mergePullRequest', /\bmergePullRequest\b/],
  ['GraphQL addPullRequestReview', /\baddPullRequestReview\b/],
  ['GraphQL approvePullRequest', /\bapprovePullRequest\b/],
  ['GraphQL enablePullRequestAutoMerge', /\benablePullRequestAutoMerge\b/],
  ['GraphQL closePullRequest', /\bclosePullRequest\b/],
  ['REST pull merge endpoint', /\bpulls\/[^\s"'`]*\/merge\b/],
];

function readWorkflow(name) {
  return fs.readFileSync(path.join(WORKFLOWS_DIR, name), 'utf8').replace(/\r\n/g, '\n');
}

const workflows = Object.fromEntries(WORKFLOW_FILES.map((name) => [name, readWorkflow(name)]));

// Remove full-line and trailing YAML comments so that prose comments cannot
// satisfy or violate a security assertion.
function stripComments(text) {
  return text
    .split('\n')
    .map((line) => (/^\s*#/.test(line) ? '' : line.replace(/\s+#.*$/, '')))
    .join('\n');
}

// Blocks whose key starts in column 0.
function topLevelBlocks(text) {
  const blocks = new Map();
  let current = null;
  for (const line of stripComments(text).split('\n')) {
    const match = /^([A-Za-z_][A-Za-z0-9_-]*):(.*)$/.exec(line);
    if (match) {
      current = match[1];
      blocks.set(current, { inline: match[2].trim(), lines: [] });
    } else if (current !== null) {
      blocks.get(current).lines.push(line);
    }
  }
  return blocks;
}

// Map of keys that appear at exactly `indent` spaces, each carrying its
// indented body lines. Used for jobs (indent 2) and job fields (indent 4).
function childBlocks(lines, indent) {
  const result = new Map();
  let current = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const leading = line.length - line.trimStart().length;
    const match = /^([A-Za-z_][A-Za-z0-9_-]*):(.*)$/.exec(line.slice(leading));
    if (leading === indent && match) {
      current = match[1];
      result.set(current, { inline: match[2].trim(), lines: [] });
    } else if (leading > indent && current !== null) {
      result.get(current).lines.push(line);
    } else if (leading < indent) {
      current = null;
    }
  }
  return result;
}

function parseJobs(text) {
  const jobsBlock = topLevelBlocks(text).get('jobs');
  assert.ok(jobsBlock, 'workflow must define jobs');
  return childBlocks(jobsBlock.lines, 2);
}

function jobSteps(job) {
  const { lines } = job;
  const start = lines.findIndex((line) => /^ {4}steps:\s*$/.test(line));
  if (start === -1) return [];
  const steps = [];
  let current = null;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) {
      if (current) current.lines.push(line);
      continue;
    }
    const leading = line.length - line.trimStart().length;
    if (leading <= 4) break;
    if (leading === 6 && /^ {6}- /.test(line)) {
      current = { lines: [line] };
      steps.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return steps;
}

function stepUses(step) {
  const match = /^\s+(?:-\s+)?uses:\s*(\S+)\s*$/m.exec(step.lines.join('\n'));
  return match ? match[1] : null;
}

function allUsesRefs(text) {
  const refs = [];
  for (const line of stripComments(text).split('\n')) {
    const match = /^\s+(?:-\s+)?uses:\s*(\S+)\s*$/.exec(line);
    if (match) refs.push(match[1]);
  }
  return refs;
}

function parsePermissions(job, indent) {
  const permissionBlock = childBlocks(job.lines, indent).get('permissions');
  if (!permissionBlock) return null;
  const entries = [];
  if (permissionBlock.inline) {
    const body = permissionBlock.inline.replace(/^\{/, '').replace(/\}$/, '').trim();
    if (body) entries.push(...body.split(','));
  }
  entries.push(...permissionBlock.lines.filter((line) => line.trim()));
  const parsed = {};
  for (const entry of entries) {
    const match = /^\s*([A-Za-z0-9_-]+)\s*:\s*(\S+)\s*$/.exec(entry);
    assert.ok(match, `unparseable permissions entry: ${entry}`);
    parsed[match[1]] = match[2];
  }
  return parsed;
}

function checkoutSteps(text) {
  const result = [];
  for (const [jobId, job] of parseJobs(text)) {
    for (const step of jobSteps(job)) {
      const uses = stepUses(step);
      if (uses && uses.startsWith('actions/checkout@')) {
        result.push({ jobId, step });
      }
    }
  }
  return result;
}

function normalizeIf(value) {
  return value
    .trim()
    .replace(/^\$\{\{\s*/, '')
    .replace(/\s*\}\}$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function assertNoUnsafeTriggers(name, stripped) {
  assert.doesNotMatch(stripped, /\bpull_request_target\b/, `${name} must not use pull_request_target`);
  assert.doesNotMatch(stripped, /\bworkflow_run\b/, `${name} must not use workflow_run`);
}

function assertNoForbiddenAutomation(name, stripped) {
  for (const [label, pattern] of FORBIDDEN_AUTOMATION) {
    assert.doesNotMatch(stripped, pattern, `${name} must not contain ${label}`);
  }
}

function assertPinnedUses(name, text, minimum) {
  const refs = allUsesRefs(text);
  assert.ok(refs.length >= minimum, `${name} should use at least ${minimum} pinned action(s)`);
  for (const ref of refs) {
    assert.match(ref, PINNED_USE, `${name} must pin every action to a 40-character commit SHA, got ${ref}`);
  }
}

function assertNoEnvironmentOrSecrets(name, stripped) {
  assert.doesNotMatch(stripped, /^\s*environment:/m, `${name} must not reference a GitHub Environment`);
  assert.doesNotMatch(stripped, /\bsecrets\s*(?:\.|\[)/, `${name} must not reference secrets`);
  assert.doesNotMatch(stripped, /\bsecrets\s*:/, `${name} must not declare secrets`);
}

function assertPositiveTimeout(job) {
  const value = childBlocks(job.lines, 4).get('timeout-minutes')?.inline;
  assert.ok(value, 'job must set timeout-minutes');
  assert.match(value, /^[1-9][0-9]*$/, `timeout-minutes must be a positive integer, got ${value}`);
  return Number(value);
}

function assertConcurrency(blocks, name) {
  const concurrency = blocks.get('concurrency');
  assert.ok(concurrency, `${name} must define concurrency`);
  const body = concurrency.lines.join('\n');
  assert.match(body, /^\s+group:\s*\S/m, `${name} concurrency must define a group`);
  assert.match(body, /^\s+cancel-in-progress:\s*(?:true|false)\s*$/m, `${name} concurrency must set cancel-in-progress`);
}

// ---------------------------------------------------------------------------
// Shared checks across every workflow that exists at this stage
// ---------------------------------------------------------------------------

for (const name of WORKFLOW_FILES) {
  describe(`workflow security (${name})`, () => {
    const text = workflows[name];
    const stripped = stripComments(text);

    it('does not use privileged or untrusted trigger events', () => {
      assertNoUnsafeTriggers(name, stripped);
    });

    it('does not automate merge, approve, or review actions', () => {
      assertNoForbiddenAutomation(name, stripped);
    });

    it('pins every action to a full 40-character commit SHA', () => {
      assertPinnedUses(name, text, 2);
    });

    it('disables persisted checkout credentials on every checkout step', () => {
      const checkouts = checkoutSteps(text);
      assert.ok(checkouts.length >= 1, `${name} must contain at least one actions/checkout step`);
      for (const { jobId, step } of checkouts) {
        assert.match(
          step.lines.join('\n'),
          /^\s+persist-credentials:\s*false\s*$/m,
          `${name} job ${jobId} checkout must set persist-credentials: false`,
        );
      }
    });
  });
}

// ---------------------------------------------------------------------------
// CI workflow
// ---------------------------------------------------------------------------

describe('workflow security (ci.yml hardening)', () => {
  const text = workflows[CI_FILE];
  const stripped = stripComments(text);
  const blocks = topLevelBlocks(text);
  const jobs = parseJobs(text);

  it('keeps the CI name, validate job id/name, and unfiltered triggers', () => {
    assert.equal(blocks.get('name')?.inline, 'CI');
    const onBlock = blocks.get('on');
    assert.ok(onBlock, 'ci.yml must define on');
    const triggers = childBlocks(onBlock.lines, 2);
    assert.deepEqual([...triggers.keys()].sort(), ['pull_request', 'push', 'workflow_dispatch']);
    assert.equal(triggers.get('pull_request').lines.join('').trim(), '', 'pull_request must not be filtered');
    const push = triggers.get('push').lines.join('\n');
    assert.match(push, /^\s+branches:\s*$/m);
    assert.match(push, /^\s+-\s+main\s*$/m);
    assert.doesNotMatch(stripped, /\bpaths(?:-ignore)?\s*:/, 'ci.yml must not add path filters');
    assert.deepEqual([...jobs.keys()], ['validate']);
    const jobKeys = childBlocks(jobs.get('validate').lines, 4);
    assert.equal(jobKeys.get('name')?.inline, 'validate');
  });

  it('declares contents: read only and references no Environment or secrets', () => {
    assertNoEnvironmentOrSecrets('ci.yml', stripped);
    assert.deepEqual(parsePermissions(jobs.get('validate'), 4), { contents: 'read' });
    assert.doesNotMatch(stripped, /:\s*write\s*$/m, 'ci.yml must not grant any write permission');
  });

  it('sets concurrency and a job timeout', () => {
    assertConcurrency(blocks, 'ci.yml');
    assertPositiveTimeout(jobs.get('validate'));
  });

  it('keeps Node 22, npm ci, npm test, and npm pack --dry-run', () => {
    const job = jobs.get('validate');
    const setup = jobSteps(job).find((step) => (stepUses(step) ?? '').startsWith('actions/setup-node@'));
    assert.ok(setup, 'ci.yml must set up Node.js');
    const version = /^\s+node-version:\s*['"]?([^'"\s#]+)['"]?\s*$/m.exec(setup.lines.join('\n'))?.[1];
    assert.equal(version, '22');
    assert.match(stripped, /^\s+run:\s*npm ci\s*$/m);
    assert.match(stripped, /^\s+run:\s*npm test\s*$/m);
    assert.match(stripped, /^\s+run:\s*npm pack --dry-run\s*$/m);
  });
});

// ---------------------------------------------------------------------------
// Publish workflow
// ---------------------------------------------------------------------------

describe('workflow security (publish.yml hardening)', () => {
  const text = workflows[PUBLISH_FILE];
  const stripped = stripComments(text);
  const blocks = topLevelBlocks(text);
  const jobs = parseJobs(text);

  it('keeps tag pushes and limits workflow_dispatch to main', () => {
    const onBlock = blocks.get('on');
    assert.ok(onBlock, 'publish.yml must define on');
    const triggers = childBlocks(onBlock.lines, 2);
    assert.deepEqual([...triggers.keys()].sort(), ['push', 'workflow_dispatch']);
    const push = triggers.get('push').lines.join('\n');
    assert.match(push, /^\s+tags:\s*$/m);
    assert.match(push, /^\s+-\s+'?v\*'?\s*$/m);
    assert.deepEqual([...jobs.keys()], ['publish']);
    const jobKeys = childBlocks(jobs.get('publish').lines, 4);
    assert.equal(
      normalizeIf(jobKeys.get('if')?.inline ?? ''),
      "github.event_name != 'workflow_dispatch' || github.ref == 'refs/heads/main'",
    );
  });

  it('pins npm instead of installing npm@latest', () => {
    assert.doesNotMatch(stripped, /npm@latest/);
    const install = /npm install -g npm@(\S+)/.exec(stripped);
    assert.ok(install, 'publish.yml must install a pinned npm version');
    assert.match(install[1], /^\d+\.\d+\.\d+$/, `npm version must be an exact semver, got ${install[1]}`);
    assert.equal(install[1], '11.19.0');
  });

  it('keeps publish permissions independent and unchanged', () => {
    assert.deepEqual(parsePermissions(jobs.get('publish'), 4), {
      contents: 'write',
      'id-token': 'write',
    });
    assert.equal(blocks.has('permissions'), false, 'publish permissions must stay scoped to the publish job');
  });

  it('sets a job timeout and references no Environment or registry-sync secrets', () => {
    assertPositiveTimeout(jobs.get('publish'));
    assert.doesNotMatch(stripped, /^\s*environment:/m);
    assert.doesNotMatch(stripped, /REGISTRY_SYNC_/);
  });

  it('keeps the existing publish and release steps', () => {
    assert.match(stripped, /npm publish --access public/);
    assert.match(stripped, /gh release create/);
  });
});

// ---------------------------------------------------------------------------
// Registry Sync workflow — Step 4.3b full Job A / Job B / Job C checks
// ---------------------------------------------------------------------------

const NODE_PIN = '24.13.0';
const ALLOWED_GENERATED_PATHS = [
  'registry/plugins.json',
  'ecosystem/compatible-plugins.md',
  'ecosystem/compatible-plugins.zh-CN.md',
  'README.md',
  'README.zh-CN.md',
];

function workflowDispatchInputs(text) {
  const onBlock = topLevelBlocks(text).get('on');
  assert.ok(onBlock, 'workflow must define on');
  const dispatch = childBlocks(onBlock.lines, 2).get('workflow_dispatch');
  assert.ok(dispatch, 'workflow must define workflow_dispatch');
  const inputs = childBlocks(dispatch.lines, 4).get('inputs');
  if (!inputs) return new Map();
  return childBlocks(inputs.lines, 6);
}

function stepById(job, id) {
  const pattern = new RegExp(`^\\s+id:\\s*${id}\\s*$`, 'm');
  return jobSteps(job).find((step) => pattern.test(step.lines.join('\n')));
}

describe('workflow security (registry-sync.yml, full Job A/B/C)', () => {
  const text = workflows[REGISTRY_SYNC_FILE];
  const stripped = stripComments(text);
  const blocks = topLevelBlocks(text);
  const jobs = parseJobs(text);
  const job = jobs.get('jobA');
  const jobA = job;
  const jobB = jobs.get('jobB');
  const jobC = jobs.get('jobC');
  const jobAText = jobA ? jobA.lines.join('\n') : '';
  const jobBText = jobB ? jobB.lines.join('\n') : '';
  const jobCText = jobC ? jobC.lines.join('\n') : '';

  it('is triggered only by the daily schedule and workflow_dispatch', () => {
    const onBlock = blocks.get('on');
    assert.ok(onBlock, 'registry-sync.yml must define on');
    const triggers = childBlocks(onBlock.lines, 2);
    assert.deepEqual([...triggers.keys()].sort(), ['schedule', 'workflow_dispatch']);
    assert.match(
      triggers.get('schedule').lines.join('\n'),
      /^\s+-\s+cron:\s*['"]0 3 \* \* \*['"]\s*$/m,
      'schedule must be the 0 3 * * * UTC cron (04:00 Europe/Berlin in winter)',
    );
    const inputs = workflowDispatchInputs(text);
    assert.deepEqual([...inputs.keys()].sort(), ['discover_search', 'dry_run']);
    for (const [inputName, input] of inputs) {
      const fields = childBlocks(input.lines, 8);
      assert.equal(fields.get('default')?.inline, 'false', `${inputName} must default to false`);
      assert.equal(fields.get('type')?.inline, 'boolean', `${inputName} must be a boolean input`);
    }
  });

  it('defines Job A with an explicit job name', () => {
    assert.ok(job, 'Job A must exist with id jobA');
    assert.ok(childBlocks(job.lines, 4).get('name')?.inline, 'Job A must have an explicit name');
  });

  it('runs only on main and never selects pull request refs', () => {
    const jobKeys = childBlocks(job.lines, 4);
    assert.equal(normalizeIf(jobKeys.get('if')?.inline ?? ''), "github.ref == 'refs/heads/main'");
    assert.doesNotMatch(stripped, /\bpull_request\b/);
    assert.doesNotMatch(stripped, /\bhead_ref\b/);
    const checkouts = checkoutSteps(text);
    assert.deepEqual(checkouts.map(({ jobId }) => jobId).sort(), ['jobA', 'jobB']);
    for (const { jobId, step } of checkouts) {
      assert.doesNotMatch(step.lines.join('\n'), /^\s+ref:\s*\S/m, `${jobId} checkout must not set ref`);
    }
  });

  it('keeps Job A read-only with no Environment and only the optional search-token secret', () => {
    assert.ok(jobA, 'Job A must exist');
    assert.doesNotMatch(jobAText, /^\s+environment:/m, 'Job A must not reference an Environment');
    assert.deepEqual(
      secretRefs(jobAText),
      ['REGISTRY_SYNC_SEARCH_TOKEN'],
      'Job A may read only the optional low-privilege search token',
    );
    assert.equal(
      [...jobAText.matchAll(/secrets\.REGISTRY_SYNC_SEARCH_TOKEN/g)].length,
      1,
      'the optional search token must be referenced exactly once in Job A',
    );
    assert.deepEqual(parsePermissions(job, 4), { contents: 'read' });
    assert.doesNotMatch(jobAText, /:\s*write\s*$/m, 'Job A must not grant write permissions');
    assert.doesNotMatch(jobAText, /\bREGISTRY_SYNC_(?:DEPLOY_KEY|APP_[A-Z_]+)\b/);
    assert.doesNotMatch(jobAText, /\bcreate-github-app-token\b/);
    assert.doesNotMatch(jobAText, /\bdeploy[_ -]?key\b/i);
    assert.doesNotMatch(jobAText, /\bgit\s+push\b/);
    assert.doesNotMatch(jobAText, /\bgh\s+pr\b/);
    assert.doesNotMatch(jobAText, /--force(?:-with-lease)?\b/);
    assert.doesNotMatch(jobAText, /--auto\b/);
    assert.equal(
      [...jobAText.matchAll(/\bgithub\.token\b/g)].length,
      1,
      'github.token must be passed exactly once in Job A',
    );
    const syncStep = jobSteps(job).find((step) => /npm run registry:sync/.test(step.lines.join('\n')));
    assert.ok(syncStep, 'Job A must run npm run registry:sync');
    const syncText = syncStep.lines.join('\n');
    assert.match(
      syncText,
      /^\s+GITHUB_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}\s*$/m,
      'the read-only GITHUB_TOKEN must be passed to the sync step only',
    );
    assert.match(
      syncText,
      /^\s+REGISTRY_SYNC_SEARCH_TOKEN:\s*\$\{\{\s*secrets\.REGISTRY_SYNC_SEARCH_TOKEN\s*\}\}\s*$/m,
      'the optional search token must be passed to the sync step only',
    );
    const tokenSteps = jobSteps(job).filter((step) => stepEnvVars(step).has('REGISTRY_SYNC_SEARCH_TOKEN'));
    assert.equal(tokenSteps.length, 1, 'the search token must be scoped to exactly one Job A step');
  });

  it('bounds runtime with concurrency and timeout, and keeps cache optional', () => {
    assertConcurrency(blocks, REGISTRY_SYNC_FILE);
    assertPositiveTimeout(job);
    const cacheStep = jobSteps(job).find((step) => (stepUses(step) ?? '').startsWith('actions/cache@'));
    assert.ok(cacheStep, 'Job A should cache sync state with the pinned actions/cache action');
    assert.match(cacheStep.lines.join('\n'), /^\s+continue-on-error:\s*true\s*$/m);
  });

  it('installs the pinned Node 24 patch and runs registry sync, render, and tests', () => {
    const setup = jobSteps(job).find((step) => (stepUses(step) ?? '').startsWith('actions/setup-node@'));
    assert.ok(setup, 'Job A must set up Node.js');
    const version = /^\s+node-version:\s*['"]?([^'"\s#]+)['"]?\s*$/m.exec(setup.lines.join('\n'))?.[1];
    assert.equal(version, NODE_PIN);
    assert.match(jobAText, /^\s+run:\s*npm ci\s*$/m);
    assert.match(jobAText, /^\s+run:\s*npm run registry:render\s*$/m);
    assert.match(jobAText, /^\s+run:\s*npm test\s*$/m);
    const syncStep = jobSteps(job).find((step) => /npm run registry:sync/.test(step.lines.join('\n')));
    assert.ok(syncStep, 'Job A must run npm run registry:sync');
    const syncText = syncStep.lines.join('\n');
    assert.match(syncText, /--state-file/);
    assert.match(syncText, /\$RUNNER_TEMP\/registry-sync-state\.json/);
    assert.match(syncText, /--discover-search/);
    assert.match(syncText, /inputs\.discover_search/);
    assert.match(
      syncText,
      /^\s+DISCOVER_SEARCH:\s*\$\{\{\s*github\.event_name == 'schedule' \|\| inputs\.discover_search\s*\}\}\s*$/m,
      'scheduled runs must enable discovery search while manual dispatch remains opt-in',
    );
    assert.match(syncText, /^\s+CATALOG_SCAN_LIMIT:\s*['"]5000['"]\s*$/m, 'catalog scan budget must be bounded and explicit');
  });

  it('validates changed paths against the fixed whitelist and outputs has_changes', () => {
    const jobKeys = childBlocks(job.lines, 4);
    const outputs = childBlocks(jobKeys.get('outputs').lines, 6);
    assert.equal(outputs.get('has_changes')?.inline, '${{ steps.diff.outputs.has_changes }}');
    const diffStep = stepById(job, 'diff');
    assert.ok(diffStep, 'Job A must expose a step with id diff');
    const diffText = diffStep.lines.join('\n');
    assert.match(diffText, /git\s+(?:-c\s+\S+\s+)?diff\s+--name-only/);
    assert.match(diffText, /git\s+(?:-c\s+\S+\s+)?ls-files\s+--others\s+--exclude-standard/);
    assert.match(diffText, /has_changes=true/);
    assert.match(diffText, /has_changes=false/);
    assert.match(diffText, /GITHUB_OUTPUT/);
    assert.match(diffText, /exit 1/);
    for (const file of ALLOWED_GENERATED_PATHS) {
      assert.ok(diffText.includes(`"${file}"`), `whitelist must include ${file}`);
    }
  });

  it('builds a SHA256 manifest and uploads a run-bound artifact', () => {
    const manifestStep = jobSteps(job).find((step) => /SHA256SUMS/.test(step.lines.join('\n')));
    assert.ok(manifestStep, 'Job A must build a SHA256SUMS manifest');
    const manifestText = manifestStep.lines.join('\n');
    assert.match(manifestText, /\bsha256sum\b/);
    assert.match(
      manifestText,
      /^\s+if:\s*steps\.diff\.outputs\.has_changes == 'true' && inputs\.dry_run != true\s*$/m,
    );
    const uploadStep = jobSteps(job).find((step) => (stepUses(step) ?? '').startsWith('actions/upload-artifact@'));
    assert.ok(uploadStep, 'Job A must upload the generated artifact');
    const uploadText = uploadStep.lines.join('\n');
    assert.match(
      uploadText,
      /^\s+if:\s*steps\.diff\.outputs\.has_changes == 'true' && inputs\.dry_run != true\s*$/m,
    );
    assert.match(
      uploadText,
      /name:\s*registry-sync-\$\{\{\s*github\.run_id\s*\}\}-\$\{\{\s*github\.run_attempt\s*\}\}/,
    );
    assert.match(uploadText, /path:\s*\$\{\{\s*runner\.temp\s*\}\}\/registry-sync-artifact/);
    assert.doesNotMatch(jobAText, /download-artifact/);
  });

  it('writes the step summary and records dry_run without write credentials', () => {
    assert.match(jobAText, /GITHUB_STEP_SUMMARY/);
    assert.match(jobAText, /inputs\.dry_run/);
  });
});

// ---------------------------------------------------------------------------
// Registry Sync workflow — Step 4.3b: Job B, Job C, and the full 20-item matrix
// ---------------------------------------------------------------------------

function jobText(job) {
  return job ? job.lines.join('\n') : '';
}

function jobIf(job) {
  return normalizeIf(childBlocks(job.lines, 4).get('if')?.inline ?? '');
}

function jobEnvironment(job) {
  return childBlocks(job.lines, 4).get('environment')?.inline ?? null;
}

function jobNeeds(job) {
  const value = childBlocks(job.lines, 4).get('needs')?.inline ?? '';
  return value
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .sort();
}

function jobOutput(job, key) {
  const outputs = childBlocks(job.lines, 4).get('outputs');
  if (!outputs) return null;
  return childBlocks(outputs.lines, 6).get(key)?.inline ?? null;
}

function stepMap(step, key) {
  const lines = step.lines;
  const start = lines.findIndex((line) => new RegExp(`^\\s+${key}:\\s*$`).test(line));
  if (start === -1) return new Map();
  const baseIndent = lines[start].length - lines[start].trimStart().length;
  const map = new Map();
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const leading = line.length - line.trimStart().length;
    if (leading <= baseIndent) break;
    const match = /^([A-Za-z0-9_-]+):(.*)$/.exec(line.slice(leading));
    if (leading === baseIndent + 2 && match) map.set(match[1], match[2].trim());
  }
  return map;
}

function stepInputs(step) {
  return stepMap(step, 'with');
}

function stepEnvVars(step) {
  return stepMap(step, 'env');
}

function secretRefs(text) {
  return [...text.matchAll(/\bsecrets\.([A-Z0-9_]+)\b/g)].map((match) => match[1]);
}

describe('workflow security (registry-sync.yml, Job B/C and full matrix)', () => {
  const text = workflows[REGISTRY_SYNC_FILE];
  const stripped = stripComments(text);
  const blocks = topLevelBlocks(text);
  const jobs = parseJobs(text);
  const jobA = jobs.get('jobA');
  const jobB = jobs.get('jobB');
  const jobC = jobs.get('jobC');
  const jobAText = jobText(jobA);
  const jobBText = jobText(jobB);
  const jobCText = jobText(jobC);

  it('defines exactly jobA -> jobB -> jobC with main-only, non-dry-run conditions', () => {
    assert.deepEqual([...jobs.keys()], ['jobA', 'jobB', 'jobC']);
    assert.ok(jobA && jobB && jobC, 'all three jobs must exist');
    for (const job of [jobA, jobB, jobC]) {
      assert.ok(childBlocks(job.lines, 4).get('name')?.inline, 'each job must have an explicit name');
    }
    assert.deepEqual(jobNeeds(jobA), []);
    assert.deepEqual(jobNeeds(jobB), ['jobA']);
    assert.deepEqual(jobNeeds(jobC), ['jobA', 'jobB']);
    assert.equal(jobIf(jobA), "github.ref == 'refs/heads/main'");
    for (const [label, job] of [['jobB', jobB], ['jobC', jobC]]) {
      const condition = jobIf(job);
      assert.match(condition, /needs\.jobA\.result == 'success'/, `${label} must require Job A success`);
      assert.match(condition, /needs\.jobA\.outputs\.has_changes == 'true'/, `${label} must require changes`);
      assert.match(condition, /github\.ref == 'refs\/heads\/main'/, `${label} must be main-only`);
      assert.match(condition, /inputs\.dry_run != true/, `${label} must skip dry_run`);
    }
    assert.match(jobIf(jobC), /needs\.jobB\.result == 'success'/);
  });

  it('binds registry-sync-push to Job B and registry-sync-pr to Job C only', () => {
    assert.ok(jobA && jobB && jobC);
    assert.equal(jobEnvironment(jobA), null);
    assert.equal(jobEnvironment(jobB), 'registry-sync-push');
    assert.equal(jobEnvironment(jobC), 'registry-sync-pr');
    assert.doesNotMatch(stripped, /^\s+environment:\s*registry-sync\s*$/m);
    assert.equal([...stripped.matchAll(/^\s+environment:\s*registry-sync-push\s*$/gm)].length, 1);
    assert.equal([...stripped.matchAll(/^\s+environment:\s*registry-sync-pr\s*$/gm)].length, 1);
    assert.doesNotMatch(jobAText, /^\s+environment:/m);
  });

  it('grants least-privilege permissions and no write scopes to any job', () => {
    assert.ok(jobA && jobB && jobC);
    assert.deepEqual(parsePermissions(jobA, 4), { contents: 'read' });
    assert.deepEqual(parsePermissions(jobB, 4), { contents: 'read', 'pull-requests': 'read' });
    assert.deepEqual(parsePermissions(jobC, 4), { contents: 'read' });
    for (const [jobId, job] of jobs) {
      for (const [key, value] of Object.entries(parsePermissions(job, 4) ?? {})) {
        assert.notEqual(value, 'write', `${jobId} must not grant ${key}: write`);
      }
    }
    assert.equal(blocks.has('permissions'), false, 'permissions must be job-scoped');
    assert.ok(!Object.prototype.hasOwnProperty.call(parsePermissions(jobB, 4), 'actions'));
  });

  it('scopes Deploy Key to Job B and App credentials to Job C with no cross-use', () => {
    assert.ok(jobA && jobB && jobC);
    assert.deepEqual(secretRefs(jobAText), ['REGISTRY_SYNC_SEARCH_TOKEN']);
    assert.deepEqual(secretRefs(jobBText), ['REGISTRY_SYNC_DEPLOY_KEY']);
    assert.deepEqual(secretRefs(jobCText).sort(), [
      'REGISTRY_SYNC_APP_CLIENT_ID',
      'REGISTRY_SYNC_APP_PRIVATE_KEY',
    ]);
    assert.doesNotMatch(jobAText, /\bREGISTRY_SYNC_(?:DEPLOY_KEY|APP_[A-Z_]+)\b/);
    assert.doesNotMatch(jobAText, /create-github-app-token/);
    assert.doesNotMatch(jobBText, /REGISTRY_SYNC_APP_/);
    assert.doesNotMatch(jobCText, /REGISTRY_SYNC_DEPLOY_KEY/);
    assert.doesNotMatch(jobBText, /create-github-app-token/);
    const deploySecretSteps = jobSteps(jobB).filter((step) => stepEnvVars(step).has('REGISTRY_SYNC_DEPLOY_KEY'));
    assert.equal(deploySecretSteps.length, 1, 'the Deploy Key secret must be passed to exactly one Job B step');
    const tokenSteps = jobSteps(jobC).filter((step) =>
      (stepUses(step) ?? '').startsWith('actions/create-github-app-token@'),
    );
    assert.equal(tokenSteps.length, 1, 'Job C must create the App token exactly once');
  });

  it('passes github.token only to the read-only steps that need it', () => {
    assert.ok(jobA && jobB && jobC);
    assert.equal([...jobAText.matchAll(/\bgithub\.token\b/g)].length, 1);
    assert.equal([...jobBText.matchAll(/\bgithub\.token\b/g)].length, 1);
    assert.equal([...jobCText.matchAll(/\bgithub\.token\b/g)].length, 0);
    const inspectStep = jobSteps(jobB).find((step) => /gh pr list/.test(step.lines.join('\n')));
    assert.ok(inspectStep, 'Job B must inspect PR state with gh pr list');
    assert.equal(stepEnvVars(inspectStep).get('GH_TOKEN'), '${{ github.token }}');
  });

  it('downloads the exact current-run artifact with only name and path', () => {
    assert.ok(jobB);
    const download = jobSteps(jobB).find((step) => (stepUses(step) ?? '').startsWith('actions/download-artifact@'));
    assert.ok(download, 'Job B must download the Job A artifact');
    const inputs = stepInputs(download);
    assert.deepEqual([...inputs.keys()].sort(), ['name', 'path']);
    assert.equal(inputs.get('name'), 'registry-sync-${{ github.run_id }}-${{ github.run_attempt }}');
    assert.equal(inputs.get('path'), '${{ runner.temp }}/registry-sync-artifact');
    assert.doesNotMatch(jobBText, /\/actions\/(?:runs|artifacts)\b/);
    assert.doesNotMatch(jobBText, /github-token|merge-multiple|pattern:|run-id:|repository:/);
  });

  it('verifies artifact manifest, whitelist, symlinks, and exact file set before use', () => {
    assert.ok(jobB);
    assert.match(jobBText, /SHA256SUMS/);
    assert.match(jobBText, /sha256sum -c --strict SHA256SUMS/);
    assert.match(jobBText, /find \. -type l/);
    assert.match(jobBText, /find \. -type f/);
    assert.match(jobBText, /duplicate manifest path/i);
    assert.match(jobBText, /outside whitelist/i);
    assert.match(jobBText, /file set does not match/i);
    for (const file of ALLOWED_GENERATED_PATHS) {
      assert.ok(jobBText.includes(`"${file}"`), `Job B whitelist must include ${file}`);
    }
    assert.match(jobBText, /git diff --cached --name-only/);
    assert.match(jobBText, /git diff --name-only/);
    assert.match(jobBText, /git merge-base --is-ancestor/);
  });

  it('checks run context, open PR, manual commits, and fast-forward without force', () => {
    assert.ok(jobB);
    assert.match(jobBText, /WORKFLOW_NAME:/);
    assert.match(jobBText, /\[ "\$WORKFLOW_NAME" = "Registry Sync" \]/);
    assert.match(jobBText, /\[ "\$REF_NAME" = "refs\/heads\/main" \]/);
    assert.match(jobBText, /schedule\|workflow_dispatch/);
    assert.match(jobBText, /gh pr list/);
    assert.match(jobBText, /--state open/);
    assert.match(jobBText, /open PR count/i);
    assert.match(jobBText, /refusing to modify branch/i);
    assert.match(jobBText, /git rev-list/);
    assert.match(jobBText, /--format=%ae/);
    assert.match(jobBText, /--format=%B/);
    assert.match(jobBText, /Automated-By: dsh-data-dirs-registry-sync/);
    assert.match(jobBText, /git merge-base --is-ancestor/);
    assert.doesNotMatch(jobBText, /--force(?:-with-lease)?\b/);
    assert.doesNotMatch(jobBText, /\bpush\s+-f\b/);
    const ghPrSubcommands = [
      ...new Set([...jobBText.matchAll(/\bgh\s+pr\s+([a-z-]+)/g)].map((match) => match[1])),
    ];
    assert.deepEqual(ghPrSubcommands, ['list'], 'Job B may only read PR metadata');
  });

  it('pushes only the fixed automation branch and never runs project scripts', () => {
    assert.ok(jobB && jobC);
    const pushStep = jobSteps(jobB).find((step) => /\bgit push\b/.test(step.lines.join('\n')));
    assert.ok(pushStep, 'Job B must push');
    const pushText = pushStep.lines.join('\n');
    assert.match(pushText, /HEAD:refs\/heads\/automation\/registry-sync/);
    assert.doesNotMatch(pushText, /refs\/heads\/main/);
    assert.doesNotMatch(pushText, /--force|-f\b/);
    assert.doesNotMatch(jobBText, /\bnpm\b|node\s+scripts\/|npm\s+ci|npm\s+test/);
    assert.doesNotMatch(jobCText, /\bnpm\b|node\s+scripts\//);
    assert.doesNotMatch(jobBText + '\n' + jobCText, /upload-artifact/);
    assert.doesNotMatch(jobBText + '\n' + jobCText, /\bsource\s+["']?\$artifact|\bchmod\s+\+x\b/);
  });

  it('uses fixed known_hosts, strict host checking, and always cleans up SSH files', () => {
    assert.ok(jobB);
    assert.match(jobBText, /-o IdentitiesOnly=yes/);
    assert.match(jobBText, /-o UserKnownHostsFile=/);
    assert.match(jobBText, /-o StrictHostKeyChecking=yes/);
    assert.ok(
      jobBText.includes('github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'),
      'Job B must embed the fixed GitHub ED25519 host key',
    );
    assert.doesNotMatch(jobBText, /ssh-keyscan/);
    assert.doesNotMatch(jobBText, /StrictHostKeyChecking=no/);
    const cleanup = jobSteps(jobB).find((step) => /rm -f .*registry-sync-deploy-key/.test(step.lines.join('\n')));
    assert.ok(cleanup, 'Job B must remove temporary SSH material');
    assert.match(cleanup.lines.join('\n'), /^\s+if:\s*always\(\)\s*$/m);
  });

  it('requests a minimal App token using client-id with read-only contents', () => {
    assert.ok(jobC);
    const tokenStep = jobSteps(jobC).find((step) =>
      (stepUses(step) ?? '').startsWith('actions/create-github-app-token@'),
    );
    assert.ok(tokenStep, 'Job C must use actions/create-github-app-token');
    const inputs = stepInputs(tokenStep);
    assert.equal(inputs.get('client-id'), '${{ secrets.REGISTRY_SYNC_APP_CLIENT_ID }}');
    assert.equal(inputs.get('private-key'), '${{ secrets.REGISTRY_SYNC_APP_PRIVATE_KEY }}');
    assert.equal(inputs.get('permission-contents'), 'read');
    assert.equal(inputs.get('permission-pull-requests'), 'write');
    assert.equal(inputs.get('skip-token-revoke'), 'false');
    assert.ok(!inputs.has('app-id'), 'client-id must be preferred over app-id');
    assert.deepEqual(
      [...inputs.keys()].filter((key) => key.startsWith('permission-')).sort(),
      ['permission-contents', 'permission-pull-requests'],
    );
  });

  it('creates or updates only its own PR and never merges, reviews, or closes', () => {
    assert.ok(jobC);
    const subcommands = [
      ...new Set([...jobCText.matchAll(/\bgh\s+pr\s+([a-z-]+)/g)].map((match) => match[1])),
    ].sort();
    assert.deepEqual(subcommands, ['create', 'edit', 'list', 'view']);
    assert.match(jobCText, /steps\.app-token\.outputs\.app-slug/);
    assert.match(jobCText, /actor_bot="\$\{APP_SLUG\}\[bot\]"/);
    assert.match(jobCText, /actor_app="app\/\$\{APP_SLUG\}"/);
    assert.match(
      jobCText,
      /\[ "\$pr_author" != "\$actor_bot" \] && \[ "\$pr_author" != "\$actor_app" \]/,
    );
    assert.match(jobCText, /HEAD_SHA/);
    assert.match(jobCText, /--base main/);
    assert.match(jobCText, /--head "\$BRANCH"|--head \$BRANCH|--head "\$\{BRANCH\}"/);
    assert.doesNotMatch(jobCText, /--auto\b/);
    assert.doesNotMatch(jobCText, /download-artifact/);
    assert.ok(!jobSteps(jobC).some((step) => (stepUses(step) ?? '').startsWith('actions/checkout@')));
    const prSteps = jobSteps(jobC).filter((step) => /gh pr (?:list|create|edit|view)/.test(step.lines.join('\n')));
    assert.ok(prSteps.length >= 1);
    for (const step of prSteps) {
      assert.equal(stepEnvVars(step).get('GH_TOKEN'), '${{ steps.app-token.outputs.token }}');
      assert.deepEqual(secretRefs(step.lines.join('\n')), []);
    }
    assert.equal(
      [...jobCText.matchAll(/steps\.app-token\.outputs\.token/g)].length,
      1,
      'the App token must only be passed to the PR step',
    );
  });

  it('wires Job B head_sha into Job C and keeps outputs minimal', () => {
    assert.ok(jobA && jobB && jobC);
    assert.equal(jobOutput(jobB, 'head_sha'), '${{ steps.prepare.outputs.head_sha }}');
    assert.ok(jobOutput(jobA, 'has_changes'));
    const prepareStep = stepById(jobB, 'prepare');
    assert.ok(prepareStep, 'Job B must expose a step with id prepare');
    const prepareText = prepareStep.lines.join('\n');
    assert.match(prepareText, /head_sha=\$head_sha/);
    assert.match(prepareText, /GITHUB_OUTPUT/);
    assert.match(jobCText, /needs\.jobB\.outputs\.head_sha/);
  });
});
