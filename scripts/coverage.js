'use strict';

// `npm run coverage`: the unit, tool and jsdom tests under V8's coverage, with the jsdom tests running
// each source file under its own path (tests/helpers/app-dom.js), so coverage/coverage-final.json maps
// to src/, electron/, server/ and tools/. The gates read it (docs/QUALITY.md).
//
//   node scripts/coverage.js              # every file, then the report
//   node scripts/coverage.js --part 2/3   # one part's files, recorded in coverage/part-2/; no report
//   node scripts/coverage.js --merge      # the report from every coverage/part-*/
var path = require('path');
var fs = require('fs');
var os = require('os');
var spawnSync = require('child_process').spawnSync;
var parts = require('./coverage-parts.js');

var ROOT = path.resolve(__dirname, '..');
var DIR = path.join(ROOT, 'coverage');
var TESTS = require('./test-lists.js').COVERED;

// Half as many files again as there are cores: a jsdom journey spends about a third of its time
// waiting for the app's own timers. Six files at once on four cores use about 4 GB.
var AT_ONCE = Math.ceil(os.availableParallelism() * 1.5);

/** Run test files, each process leaving its coverage in `raw`; the exit status. */
function run(files, raw) {
  // The server's tests need its dependencies (docs/adr/0006).
  if (require('./server-deps.js').ensureServerDeps() !== 0) return 1;
  var result = spawnSync(process.execPath, ['--test', '--test-concurrency=' + AT_ONCE].concat(files), {
    cwd: ROOT,
    stdio: 'inherit',
    env: Object.assign({}, process.env, { WRITE_ON_SOURCE_SCRIPTS: '1', NODE_V8_COVERAGE: raw })
  });
  return result.status === null ? 1 : result.status;
}

/** coverage/coverage-final.json and the summary, from every report in `raw`. */
function report(raw) {
  var result = spawnSync(process.execPath, [
    require.resolve('c8/bin/c8.js'),
    'report',
    '--temp-directory=' + raw,
    '--reporter=json',
    '--reporter=text-summary',
    '--report-dir=coverage',
    '--include=src/*.js',
    '--include=electron/*.js',
    '--include=server/*.js',
    '--include=server/lib/*.js',
    '--include=tools/*.mjs',
    '--exclude=tools/*.test.mjs',
    '--all'
  ], { cwd: ROOT, stdio: 'inherit' });
  return result.status === null ? 1 : result.status;
}

function whole() {
  fs.rmSync(DIR, { recursive: true, force: true });
  var raw = path.join(DIR, 'tmp');
  return run(TESTS, raw) || report(raw);
}

/** One part. It says which files it ran only once they have all passed. */
function onePart(which) {
  var dir = path.join(DIR, 'part-' + which.part);
  fs.rmSync(dir, { recursive: true, force: true });
  var files = parts.split(TESTS, which.of)[which.part - 1];
  console.log('Part ' + which.part + ' of ' + which.of + ': ' + files.length + ' of ' + TESTS.length + ' test files');
  var status = run(files, path.join(dir, 'tmp'));
  if (status === 0) fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify(files, null, 2) + '\n');
  return status;
}

/** Bring the parts' reports together, under names no two parts share. Refused unless they are the whole. */
function merge() {
  var raw = path.join(DIR, 'tmp');
  fs.rmSync(raw, { recursive: true, force: true });
  fs.mkdirSync(raw, { recursive: true });
  var records = fs.readdirSync(DIR).filter(function (name) { return /^part-\d+$/.test(name); }).map(function (name) {
    var dir = path.join(DIR, name);
    var reports = fs.readdirSync(path.join(dir, 'tmp'));
    reports.forEach(function (file) { fs.copyFileSync(path.join(dir, 'tmp', file), path.join(raw, name + '-' + file)); });
    return { files: JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8')), reports: reports.length };
  });
  var wrong = parts.problems(records, TESTS);
  wrong.forEach(function (problem) { console.error('Coverage: ' + problem); });
  return wrong.length ? 1 : report(raw);
}

function main(argv) {
  if (argv[0] === '--part') return onePart(parts.parsePart(argv[1]));
  if (argv[0] === '--merge') return merge();
  if (argv.length) throw new Error('unknown argument: ' + argv[0]);
  return whole();
}

process.exit(main(process.argv.slice(2)));
