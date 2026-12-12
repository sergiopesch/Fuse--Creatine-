const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

// The CLI resolves its workspace relative to the executable, not the calling shell.
function workspace(t) {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'fuse-ceo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.resolve(__dirname, '../dist'), path.join(root, 'cli/dist'), { recursive: true });
  fs.mkdirSync(path.join(root, 'queue'));
  const env = {
    ...process.env,
    NODE_PATH: [path.resolve(__dirname, '../node_modules'), path.resolve(__dirname, '../../node_modules')].join(path.delimiter)
  };
  const run = (...args) => spawnSync(process.execPath, ['cli/dist/index.js', ...args], {
    cwd: root, env, encoding: 'utf8'
  });
  const ok = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const fails = (pattern, ...args) => {
    const result = run(...args);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
  };
  return { ok, fails, root, env };
}

test('a team can pick its highest-priority task, complete it, and inspect the filtered queue', t => {
  const { ok, fails } = workspace(t);
  ok('task', 'DEV', 'Deferred', '-p', 'low');
  ok('task', 'developers', 'First', '-p', 'high');
  ok('task', 'DEV', 'Second', '-p', 'high');
  ok('task', 'Marketing', 'Campaign', '-p', 'critical');
  ok('queue', 'next', '--team', 'dev');
  const queue = JSON.parse(ok('queue', 'list', '--team', 'DEV', '--json'));
  assert.deepEqual(queue.pending.map(task => task.description), ['Second', 'Deferred']);
  assert.equal(queue.active[0].description, 'First');
  const { id } = queue.active[0];
  ok('queue', 'done', id, 'Tests', 'passed');
  fails(/not found/, 'queue', 'done', id);
  const all = JSON.parse(ok('queue', 'list', '--json'));
  assert.equal(all.completed[0].outcome, 'Tests passed');
  assert.equal(all.active.length, 0);
  assert.equal(all.pending[0].description, 'Campaign');
});

test('invalid or ambiguous task requests leave the queue untouched', t => {
  const { fails, root } = workspace(t);
  fails(/too many arguments/, 'queue', 'clear', 'DEV');
  fails(/Ambiguous team/, 'task', 'd', 'Who owns this?');
  fails(/Unknown team/, 'queue', 'next', '--team', 'unknown');
  fails(/blank/, 'task', 'developers', ' ');
  fails(/Invalid priority/, 'task', 'prd', 'Test', '--priority', 'unknown');
  assert.deepEqual(fs.readdirSync(path.join(root, 'queue')), []);
});

test('bad destination data or a concurrent update never discards the source task', t => {
  const { root, ok, fails } = workspace(t);
  ok('task', 'DEV', 'Keep me');
  const pending = path.join(root, 'queue/pending.json');
  const original = fs.readFileSync(pending, 'utf8');
  const active = path.join(root, 'queue/active.json');
  for (const content of ['[', '{}', '[{}]', original]) {
    fs.writeFileSync(active, content);
    fails(/active\.json/, 'queue', 'next');
    assert.equal(fs.readFileSync(active, 'utf8'), content);
    assert.equal(fs.readFileSync(pending, 'utf8'), original);
  }
  fs.writeFileSync(active, '[]');
  fs.mkdirSync(path.join(root, 'queue/.write-lock'));
  fails(/busy/, 'queue', 'next');
  assert.equal(fs.readFileSync(pending, 'utf8'), original);
});

test('a failed move restores the previous destination and allows a clean retry', t => {
  const { root, env, ok, fails } = workspace(t);
  ok('task', 'DEV', 'Already active');
  ok('queue', 'next');
  ok('task', 'DEV', 'Next', 'job');
  const before = ok('queue', 'list', '--json');
  fs.writeFileSync(path.join(root, 'fail-rename.cjs'), `
    const fs = require('node:fs');
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (to.endsWith('pending.json')) throw Error('Could not replace pending.json');
      rename(from, to);
    };
  `);
  env.NODE_OPTIONS = '--require ./fail-rename.cjs';
  fails(/Could not replace/, 'queue', 'next');
  delete env.NODE_OPTIONS;
  assert.equal(ok('queue', 'list', '--json'), before);
  ok('queue', 'next');
  const result = JSON.parse(ok('queue', 'list', '--json'));
  assert.deepEqual(result.active.map(t => t.description), ['Already active', 'Next job']);
  assert.deepEqual(result.pending, []);
});

test('team status omits checked work and includes plain-text blockers', t => {
  const { ok, root } = workspace(t);
  const dir = path.join(root, 'teams/developers');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'context.md'),
    '## Active Work\n- [x] Done\n- [ ] Open\n\n## Blockers\n- Needs review\n');
  const { teams } = JSON.parse(ok('status', 'DEV', '--json'));
  assert.deepEqual(teams[0].activeWork, ['Open']);
  assert.deepEqual(teams[0].blockers, ['Needs review']);
});

test('daily and weekly reports only include completions in their UTC interval', t => {
  const { ok, root, env } = workspace(t);
  // Monday 00:30 UTC, still Sunday locally, at an ISO week-year boundary.
  const clock = path.join(root, 'clock.cjs');
  fs.writeFileSync(clock, "global.Date = class extends Date { constructor(v = '2024-12-30T00:30:00Z') { super(v); } };");
  env.NODE_OPTIONS = '--require ./clock.cjs';
  env.TZ = 'America/New_York';
  const task = { team: 'product', priority: 'high', createdAt: '2024-12-20T00:00:00Z' };
  fs.writeFileSync(path.join(root, 'queue/completed.json'), JSON.stringify([
    { ...task, id: 'a', description: 'Old', completedAt: '2024-12-29T23:59:59Z' },
    { ...task, id: 'b', description: 'New', outcome: 'Reviewed', completedAt: '2024-12-29T19:01:00-05:00' }
  ]));
  for (const interval of ['daily', 'weekly']) {
    const report = ok('report', interval);
    assert.match(report, /New → Reviewed/);
    assert.doesNotMatch(report, /Old/);
    if (interval === 'weekly') assert.match(report, /2025-W01/);
  }
});

test('sync stops before push when the commit fails', { skip: process.platform === 'win32' }, t => {
  const { root, env, fails } = workspace(t);
  const fakeGit = path.join(root, 'git');
  fs.writeFileSync(fakeGit, '#!/bin/sh\necho "$1" >> calls\necho changed\nif [ "$1" = "commit" ]; then exit 1; fi\n', { mode: 0o700 });
  env.PATH = root;
  fails(/commit/, 'sync');
  assert.equal(fs.readFileSync(path.join(root, 'calls'), 'utf8'), 'status\nadd\ncommit\n');
});

test('sync --no-push keeps a successful commit local', { skip: process.platform === 'win32' }, t => {
  const { root, env, ok } = workspace(t);
  const fakeGit = path.join(root, 'git');
  fs.writeFileSync(fakeGit, '#!/bin/sh\necho "$1" >> calls\necho changed\n', { mode: 0o700 });
  env.PATH = root;
  ok('sync', '--no-push', '-m', 'Local change');
  assert.equal(fs.readFileSync(path.join(root, 'calls'), 'utf8'), 'status\nadd\ncommit\n');
});

test('multiword research queries show the matched phrase even late in a paragraph', t => {
  const { root, ok } = workspace(t);
  const folder = path.join(root, 'research/science');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'notes.md'), '# Notes\n' + 'Background '.repeat(20) + 'Cup quality');
  const output = ok('research', 'cup', 'quality');
  assert.match(output, /L2: .*Cup quality/);
});
