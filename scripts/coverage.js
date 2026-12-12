'use strict';

// `npm run coverage`: the unit, tool and jsdom tests under c8, with the jsdom tests running each
// source file under its own path (tests/helpers/app-dom.js), so coverage/coverage-final.json maps
// to src/, electron/, server/ and tools/. The gates read it (docs/QUALITY.md).
var path = require('path');
var fs = require('fs');
var spawnSync = require('child_process').spawnSync;

var ROOT = path.resolve(__dirname, '..');
var TESTS = require('./test-lists.js').COVERED;

// The server's tests need its dependencies (docs/adr/0006).
if (require('./server-deps.js').ensureServerDeps() !== 0) process.exit(1);

fs.rmSync(path.join(ROOT, 'coverage'), { recursive: true, force: true });
var c8 = require.resolve('c8/bin/c8.js');
var args = [
  c8,
  '--reporter=json',
  '--reporter=text-summary',
  '--report-dir=coverage',
  '--include=src/*.js',
  '--include=electron/*.js',
  '--include=server/*.js',
  '--include=server/lib/*.js',
  '--include=tools/*.mjs',
  '--exclude=tools/*.test.mjs',
  '--all',
  process.execPath,
  '--test'
].concat(TESTS);
var result = spawnSync(process.execPath, args, {
  cwd: ROOT,
  stdio: 'inherit',
  env: Object.assign({}, process.env, { WRITE_ON_SOURCE_SCRIPTS: '1' })
});
process.exit(result.status === null ? 1 : result.status);
