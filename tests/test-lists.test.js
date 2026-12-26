'use strict';

// Which suites run where (docs/adr/0007-run-each-check-once.md): every jsdom journey runs once,
// under coverage on the source files; the built write_on.html gets a short smoke set; Checks runs
// once per pull request head.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var lists = require('../scripts/test-lists.js');

var ROOT = path.resolve(__dirname, '..');
var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function onDisk() {
  var found = [];
  [['tests', /\.test\.js$/], ['server/test', /\.test\.js$/], ['tools', /\.test\.mjs$/]].forEach(function (spec) {
    fs.readdirSync(path.join(ROOT, spec[0]), { withFileTypes: true }).forEach(function (entry) {
      if (entry.isFile() && spec[1].test(entry.name)) found.push(spec[0] + '/' + entry.name);
    });
  });
  return found.sort();
}

test('every test file on disk falls in exactly one kind', function () {
  var kinds = ['UNIT', 'DOM', 'SMOKE', 'BROWSER', 'ELECTRON', 'PACKAGE', 'VISUAL', 'WINDOWS'];
  kinds.forEach(function (kind) {
    assert.ok(Array.isArray(lists[kind]) && lists[kind].length > 0, kind + ' lists files');
  });
  onDisk().forEach(function (file) {
    var in_ = kinds.filter(function (kind) { return lists[kind].indexOf(file) !== -1; });
    assert.equal(in_.length, 1, file + ' is in exactly one kind, found: ' + in_.join(', '));
  });
  kinds.forEach(function (kind) {
    lists[kind].forEach(function (file) {
      assert.ok(onDisk().indexOf(file) !== -1, kind + ': ' + file + ' exists');
    });
  });
});

test('the suffix says the kind', function () {
  lists.DOM.forEach(function (file) { assert.match(file, /\.e2e\.test\.js$/); });
  lists.BROWSER.forEach(function (file) { assert.match(file, /\.journey\.test\.js$/); });
  assert.ok(lists.DOM.indexOf('tests/markdown-formats.e2e.test.js') !== -1, 'the M2-M4 journeys run');
});

test('every jsdom journey runs under coverage on the source files', function () {
  lists.DOM.forEach(function (file) {
    assert.ok(lists.COVERED.indexOf(file) !== -1, file + ' is covered');
  });
});

test('the built page gets the smoke set, not the jsdom journeys a second time', function () {
  lists.SMOKE.forEach(function (file) {
    assert.equal(lists.DOM.indexOf(file), -1, file + ' is not also a journey');
    assert.equal(lists.COVERED.indexOf(file), -1, file + ' runs on the built page, not under coverage');
  });
  assert.equal(pkg.scripts['test:dom'], 'node scripts/build-single-html.js && node scripts/run-tests.js smoke');
  assert.match(pkg.scripts.check, /npm run test:dom$/, 'npm run check ends with the smoke run');
});

test('Checks runs once per pull request head: not again on ready_for_review', function () {
  var yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'checks.yml'), 'utf8');
  var types = /pull_request:\s*\n\s*types:\s*\[([^\]]*)\]/.exec(yml);
  assert.ok(types, 'checks.yml names its pull_request types');
  assert.deepEqual(types[1].split(',').map(function (t) { return t.trim(); }), ['opened', 'synchronize', 'reopened']);
  assert.match(yml, /push:\s*\n\s*branches:\s*\[main\]/, 'and still runs on main');
});

// The steps of each job in checks.yml, by job name. Enough YAML for this one file: jobs are the
// two-space keys under `jobs:`, and every command is a one-line `run:`.
function checksJobs() {
  var yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'checks.yml'), 'utf8');
  var jobs = {};
  var name = null;
  yml.slice(yml.indexOf('\njobs:\n')).split('\n').forEach(function (line) {
    var job = /^ {2}([\w-]+):$/.exec(line);
    if (job) { name = job[1]; jobs[name] = { text: '', runs: [] }; return; }
    if (!name || /^\s*#/.test(line)) return;
    jobs[name].text += line + '\n';
    var run = /^\s*(?:- )?run: (.*)$/.exec(line);
    if (run) jobs[name].runs.push(run[1]);
  });
  return jobs;
}

test('each command of Checks runs in exactly one job', function () {
  var jobs = checksJobs();
  // Each job installs for itself; everything else runs once, in this order.
  assert.deepEqual(jobs.coverage.runs, [
    'npm ci',
    'npm run coverage -- --part ${{ matrix.part }}/${{ strategy.job-total }}'
  ]);
  assert.deepEqual(jobs.checks.runs, [
    "test '${{ needs.coverage.result }}' = success",
    'npm ci',
    'npm ci --prefix server && npm audit --prefix server --audit-level=moderate',
    'npm run lint',
    'npm run coverage -- --merge',
    'npm run gates',
    'npm run baseline',
    'npm run test:dom'
  ]);
  assert.deepEqual(jobs.journeys.runs, [
    'npm ci',
    'npx playwright install --with-deps chromium',
    'npm run test:browser',
    'sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0',
    'npm run test:electron'
  ]);
  assert.deepEqual(Object.keys(jobs), ['coverage', 'checks', 'journeys', 'deploy']);
});

test('coverage runs as every part of the whole, and checks fails, never skips, unless each part passed', function () {
  var jobs = checksJobs();
  // Parts 1 to n, the matrix alone: strategy.job-total is then n, and the merge refuses any other whole.
  assert.match(jobs.coverage.text, /\n {6}matrix:\n {8}part: \[1, 2, 3\]\n {4}steps:/);
  assert.match(jobs.coverage.text, /name: coverage-part-\$\{\{ matrix\.part \}\}\n\s*path: coverage\/\n\s*if-no-files-found: error/);
  // A skipped job counts as a passed check on GitHub, so this one always runs and says it itself, first.
  assert.match(jobs.checks.text, /\n {4}needs: coverage\n(.*\n)?.*if: \$\{\{ always\(\) \}\}\n {4}steps:\n {6}- name: [^\n]*\n {8}run: test '\$\{\{ needs\.coverage\.result \}\}' = success\n/);
  assert.equal(jobs.checks.text.match(/\bif:/g).length, 1, 'no step of it is conditional');
  assert.equal(jobs.checks.text.match(/\bneeds:/g).length, 1);
});

test('the Checks jobs run side by side, and none can skip or forgive a step', function () {
  var jobs = checksJobs();
  ['coverage', 'journeys', 'deploy'].forEach(function (name) {
    assert.doesNotMatch(jobs[name].text, /^\s*(?:- )?(needs|if):/m, name);
  });
  ['coverage', 'checks', 'journeys'].forEach(function (name) {
    var text = jobs[name].text;
    assert.doesNotMatch(text, /continue-on-error/, name);
    assert.match(text, /uses: actions\/checkout@/, name + ' checks out');
    assert.match(text, /uses: actions\/setup-node@[^\n]*\n\s*with:\n\s*node-version-file: \.node-version/, name + ' sets up Node');
  });
});

test('the Windows workflow reads the code and nothing else, runs its steps on every head it is about, and forgives none', function () {
  var yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'windows.yml'), 'utf8');
  assert.match(yml, /\npermissions:\n {2}contents: read\n\njobs:/);
  assert.doesNotMatch(yml, /secrets\.|continue-on-error|pull_request_target/);
  assert.match(yml, /runs-on: windows-latest\n {4}timeout-minutes: \d+/);
  ['electron/**', 'scripts/build-win.js', 'scripts/fuses.js', 'Start_Write_On_Browser.bat', 'package.json', 'package-lock.json', '.github/workflows/windows.yml'].forEach(function (file) {
    assert.ok(yml.includes('\n      - ' + file + '\n'), file);
  });
  ['build:all', 'run-tests.js windows', 'run-tests.js package', 'run-tests.js electron', 'local-builds.test.js'].forEach(function (run) { assert.ok(yml.includes(run), run); });
});
