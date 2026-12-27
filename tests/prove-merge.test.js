'use strict';

// The merge behind `npm run prove` (scripts/prove.js --merge-main, docs/adr/0018), on a real
// throw-away git repository: the branch and its working tree are never touched.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawnSync = require('node:child_process').spawnSync;
var Prove = require('../scripts/prove.js');
var serverDeps = require('../scripts/server-deps.js');

function sh(dir, args) {
  var r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false'].concat(args),
    { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}

function write(dir, file, text) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

/** A repository with main and a branch "slice" off it, checked out on the branch. */
function repo() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-merge-'));
  sh(dir, ['init', '-q', '-b', 'main']);
  write(dir, 'a.txt', 'one\n');
  write(dir, 'b.txt', 'one\n');
  sh(dir, ['add', '.']);
  sh(dir, ['commit', '-q', '-m', 'start']);
  sh(dir, ['checkout', '-q', '-b', 'slice']);
  write(dir, 'a.txt', 'slice\n');
  sh(dir, ['commit', '-q', '-am', 'slice']);
  return dir;
}

function onMain(dir, file, text) {
  sh(dir, ['checkout', '-q', 'main']);
  write(dir, file, text);
  sh(dir, ['commit', '-q', '-am', 'main moves']);
  sh(dir, ['checkout', '-q', 'slice']);
  return sh(dir, ['rev-parse', 'main']);
}

test('a head that already contains main merges nothing: an ordinary proof', function () {
  var dir = repo();
  var m = Prove.mergeMain(dir, 'main');
  assert.equal(m.contained, true);
  assert.equal(m.dir, undefined);
});

test('a head behind main is merged in a detached worktree; the branch stays where it was', function () {
  var dir = repo();
  var main = onMain(dir, 'b.txt', 'main\n');
  var head = sh(dir, ['rev-parse', 'HEAD']);
  var m = Prove.mergeMain(dir, 'main');
  try {
    assert.equal(m.main, main);
    assert.notEqual(m.dir, dir);
    assert.equal(fs.readFileSync(path.join(m.dir, 'a.txt'), 'utf8'), 'slice\n');
    assert.equal(fs.readFileSync(path.join(m.dir, 'b.txt'), 'utf8'), 'main\n');
    assert.equal(m.tree, sh(m.dir, ['rev-parse', 'HEAD^{tree}']));
    assert.equal(sh(m.dir, ['log', '-1', '--format=%an %P']), 'Write_On proof ' + head + ' ' + main, 'a --no-ff merge with a fixed identity');
    assert.equal(sh(dir, ['rev-parse', 'HEAD']), head, 'the branch has not moved');
    assert.equal(sh(dir, ['status', '--porcelain']), '', 'the working tree is untouched');
    assert.equal(fs.statSync(m.dir).mode & 0o055, 0o055, 'others may read it: run as root, the LaTeX tests compile as nobody there');
  } finally {
    Prove.removeWorktree(dir, m.dir);
  }
  assert.equal(fs.existsSync(m.dir), false, 'the worktree is removed');
});

test('a conflict aborts the merge, names the files and leaves no worktree', function () {
  var dir = repo();
  var main = onMain(dir, 'a.txt', 'main\n');
  var m = Prove.mergeMain(dir, 'main');
  assert.equal(m.main, main);
  assert.deepEqual(m.conflicts, ['a.txt']);
  assert.equal(m.dir, undefined);
  assert.equal(sh(dir, ['worktree', 'list']).split('\n').length, 1, 'no worktree left behind');
});

/* The merged worktree borrows the checkout's installed dependencies --------------------------------- */

/** A repository behind main whose checkout has the server's dependencies, installed `age` seconds after its lockfile. */
function installedRepo(age) {
  var dir = repo();
  write(dir, 'server/package-lock.json', '{}\n');
  sh(dir, ['add', 'server/package-lock.json']);
  sh(dir, ['commit', '-q', '-m', 'a server']);
  onMain(dir, 'b.txt', 'main\n');
  write(dir, 'server/node_modules/.package-lock.json', '{}\n');
  var locked = new Date(Date.now() - 3600 * 1000); // long before the merged copy's files are written
  var installed = new Date(locked.getTime() + age * 1000);
  fs.utimesSync(path.join(dir, 'server/package-lock.json'), locked, locked);
  fs.utimesSync(path.join(dir, 'server/node_modules/.package-lock.json'), installed, installed);
  return dir;
}

test('the merged worktree takes the checkout\'s server install as current, so no check reinstalls it through the link', function () {
  var dir = installedRepo(60);
  var m = Prove.mergeMain(dir, 'main');
  try {
    assert.equal(Prove.install(m.dir, dir), true);
    assert.equal(fs.realpathSync(path.join(m.dir, 'server/node_modules')), fs.realpathSync(path.join(dir, 'server/node_modules')));
    assert.equal(serverDeps.stale(path.join(m.dir, 'server')), false, '`npm ci` here would empty the checkout\'s server/node_modules');
    assert.equal(sh(m.dir, ['diff', '--name-only']), '', 'only the lockfile\'s date changed');
  } finally {
    Prove.removeWorktree(dir, m.dir);
  }
  assert.equal(fs.existsSync(path.join(dir, 'server/node_modules/.package-lock.json')), true, 'the checkout keeps its install');
});

test('a server install older than the checkout\'s lockfile is not borrowed: the worktree installs its own', function () {
  var dir = installedRepo(-60);
  var m = Prove.mergeMain(dir, 'main');
  try {
    Prove.install(m.dir, dir);
    assert.equal(fs.existsSync(path.join(m.dir, 'server/node_modules')), false);
    assert.equal(serverDeps.stale(path.join(m.dir, 'server')), true);
  } finally {
    Prove.removeWorktree(dir, m.dir);
  }
});
