'use strict';

// The desktop and package steps are asked of a tree that has the desktop app, and of no other
// (scripts/prove.js; the cut, P3). The tree says which, so both cases run here on a throw-away
// repository: `npm run prove` itself, and the Proof check reading the block it wrote.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawnSync = require('node:child_process').spawnSync;
var Prove = require('../scripts/prove.js');

var SCRIPTS = path.join(__dirname, '..', 'scripts');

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

function commit(dir, message) {
  sh(dir, ['add', '-A']);
  sh(dir, ['commit', '-q', '-m', message]);
}

/** A package.json whose every step passes at once. */
function packageJson(devDependencies) {
  var scripts = {};
  Prove.STEPS.forEach(function (step) { scripts[step.cmd[step.cmd.length - 1]] = 'node -e 0'; });
  return JSON.stringify({ name: 'proved', version: '1.0.0', scripts: scripts, devDependencies: devDependencies }, null, 2) + '\n';
}

/** A repository holding the proof's own script, with the desktop app. */
function repo() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-desktop-'));
  sh(dir, ['init', '-q', '-b', 'main']);
  ['prove.js', 'server-deps.js'].forEach(function (name) {
    write(dir, 'scripts/' + name, fs.readFileSync(path.join(SCRIPTS, name), 'utf8'));
  });
  write(dir, 'package.json', packageJson({ electron: '1.0.0' }));
  write(dir, 'electron/main.js', '// the window\n');
  write(dir, '.gitignore', 'body.md\nevent.json\n');
  commit(dir, 'with the desktop app');
  return dir;
}

function removeDesktop(dir) {
  fs.rmSync(path.join(dir, 'electron'), { recursive: true });
  write(dir, 'package.json', packageJson({}));
  commit(dir, 'cut: the desktop app');
}

function prove(dir, args) {
  return spawnSync(process.execPath, ['scripts/prove.js', '--body', 'body.md'].concat(args || []), { cwd: dir, encoding: 'utf8' });
}

/** What the Proof check says of a pull request with this body, at the repository's head. */
function check(dir, body) {
  write(dir, 'event.json', JSON.stringify({ pull_request: { body: body, head: { sha: sh(dir, ['rev-parse', 'HEAD']) } } }));
  return spawnSync(process.execPath, [path.join(SCRIPTS, 'prove.js'), '--verify-event', path.join(dir, 'event.json'), '--repo', dir],
    { encoding: 'utf8' });
}

function body(dir) { return fs.readFileSync(path.join(dir, 'body.md'), 'utf8'); }

function without(text, step) { return text.replace(new RegExp('^\\| ' + step + ' \\|.*\\n', 'm'), ''); }

test('a tree with the desktop app is proved with the desktop and package steps, and judged by them', function () {
  var dir = repo();
  var run = prove(dir);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  var proof = body(dir);
  assert.match(proof, /^\| electron \| pass \|/m);
  assert.match(proof, /^\| package \| pass \|/m);
  assert.equal(check(dir, proof).status, 0);

  ['electron', 'package'].forEach(function (step) {
    var missing = check(dir, without(proof, step));
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, new RegExp('step ' + step + ' is missing'));
    var skipped = check(dir, proof.replace(new RegExp('^\\| ' + step + ' \\| pass \\| \\d+ s \\|', 'm'), '| ' + step + ' | skipped | |'));
    assert.match(skipped.stdout, new RegExp('step ' + step + ' was skipped; it is required'));
    var failed = check(dir, proof.replace('| ' + step + ' | pass |', '| ' + step + ' | **FAIL** |'));
    assert.match(failed.stdout, new RegExp('step ' + step + ' failed'));
  });
});

test('a tree without the desktop app is proved, and passes the check, with neither step', function () {
  var dir = repo();
  removeDesktop(dir);
  var run = prove(dir);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  var proof = body(dir);
  assert.doesNotMatch(proof, /^\| (electron|package) \|/m);
  assert.match(proof, /^\| browser \| pass \|/m);
  var judged = check(dir, proof);
  assert.equal(judged.status, 0, judged.stdout);

  assert.match(check(dir, without(proof, 'browser')).stdout, /step browser is missing/, 'the other steps are still required');
  assert.match(check(dir, proof.replace('| lint | pass |', '| lint | **FAIL** |')).stdout, /step lint failed/);
});

test('the description cannot say the desktop app is gone: the check asks the tree', function () {
  var dir = repo();
  prove(dir);
  var bare = without(without(body(dir), 'electron'), 'package');
  var judged = check(dir, 'This pull request removes the desktop app.\n\n' + bare);
  assert.equal(judged.status, 1);
  assert.match(judged.stdout, /step electron is missing/);
  assert.match(judged.stdout, /step package is missing/);
});

test('either electron/ or the electron dependency is enough to still have the desktop app', function () {
  var dir = repo();
  assert.equal(Prove.hasDesktopApp('HEAD', dir), true);
  write(dir, 'package.json', packageJson({}));
  commit(dir, 'no dependency, the folder stays');
  assert.equal(Prove.hasDesktopApp('HEAD', dir), true);
  fs.rmSync(path.join(dir, 'electron'), { recursive: true });
  write(dir, 'package.json', packageJson({ electron: '1.0.0' }));
  commit(dir, 'no folder, the dependency stays');
  assert.equal(Prove.hasDesktopApp('HEAD', dir), true);
  write(dir, 'package.json', packageJson(undefined));
  commit(dir, 'neither');
  assert.equal(Prove.hasDesktopApp('HEAD', dir), false);
});

test('a failed desktop step is refused even where the step is not asked for', function () {
  var tree = 'a'.repeat(40);
  var results = Prove.stepsFor(true).filter(function (s) { return !s.optional; })
    .map(function (s) { return { name: s.name, ok: s.name !== 'electron', seconds: 1 }; });
  var proof = Prove.block(tree, 'b'.repeat(40), results, ['visual']);
  assert.deepEqual(Prove.proofProblems(proof, tree, undefined, false), ['step electron failed']);
});

test('a head that keeps the desktop app after main removed it is told to merge main', function () {
  var dir = repo();
  sh(dir, ['checkout', '-q', '-b', 'slice']);
  write(dir, 'a.txt', 'slice\n');
  commit(dir, 'slice');
  sh(dir, ['checkout', '-q', 'main']);
  removeDesktop(dir);
  sh(dir, ['checkout', '-q', 'slice']);
  var run = prove(dir, ['--merge-main', '--main', 'main']);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /main has removed the desktop app: merge main, commit and prove again/);
  assert.match(body(dir), /^\| merge-main \| \*\*FAIL\*\* \|/m);
});
