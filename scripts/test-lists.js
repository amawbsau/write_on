'use strict';

// Which test files each kind of run takes (docs/QUALITY.md, "The checks"). One list, so the
// npm scripts, coverage and the proof can't drift apart.
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');

// The files in a directory (relative to the repo root) whose names match, sorted, as
// repo-relative paths with forward slashes.
function inDir(dir, pattern) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter(function (entry) { return entry.isFile() && pattern.test(entry.name); })
    .map(function (entry) { return dir + '/' + entry.name; })
    .sort();
}

// A test file's suffix says its kind (docs/QUALITY.md): *.e2e.test.js is a jsdom journey,
// *.journey.test.js a Chromium or Electron journey, and every other *.test.js is a unit test.
// These files are singles with their own runs, named here; nothing else is listed by hand, so
// a new test file runs the moment it exists.
var SMOKE = ['tests/built-page.smoke.test.js'];
var ELECTRON = ['tests/electron.journey.test.js', 'tests/electron-hardening.journey.test.js', 'tests/electron-windows.journey.test.js'];
var PACKAGE = ['tests/package.test.js'];
var VISUAL = ['tests/visual.playwright.test.js'];
// The zips people download, on Windows itself (.github/workflows/windows.yml).
var WINDOWS = inDir('tests', /^windows-.*\.journey\.test\.js$/);
var SINGLES = SMOKE.concat(ELECTRON, PACKAGE, VISUAL, WINDOWS);

function isSingle(file) { return SINGLES.indexOf(file) !== -1; }
function isNotSingle(file) { return !isSingle(file); }

var TESTS = inDir('tests', /\.test\.js$/);
var DOM = TESTS.filter(function (file) { return /\.e2e\.test\.js$/.test(file); });
var BROWSER = TESTS.filter(function (file) { return /\.journey\.test\.js$/.test(file); }).filter(isNotSingle);
var UNIT = TESTS
  .filter(function (file) { return !/\.(e2e|journey)\.test\.js$/.test(file); })
  .filter(isNotSingle)
  .concat(inDir('server/test', /\.test\.js$/), inDir('tools', /\.test\.mjs$/));

module.exports = {
  UNIT: UNIT,
  DOM: DOM,
  COVERED: UNIT.concat(DOM),
  // The built write_on.html in jsdom (npm run test:dom): a short smoke set, not the journeys again
  // (docs/adr/0007-run-each-check-once.md).
  SMOKE: SMOKE,
  BROWSER: BROWSER,
  ELECTRON: ELECTRON,
  PACKAGE: PACKAGE,
  VISUAL: VISUAL,
  WINDOWS: WINDOWS
};
