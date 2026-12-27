'use strict';

// `node scripts/run-tests.js <kind> [<kind>...]`: node --test over the files scripts/test-lists.js
// names for each kind (unit, dom, browser, electron, package, visual, windows).
var path = require('path');
var spawnSync = require('child_process').spawnSync;
var lists = require('./test-lists.js');

var kinds = process.argv.slice(2);
var files = [];
kinds.forEach(function (kind) {
  var list = lists[kind.toUpperCase()];
  if (!list) {
    console.error('unknown kind of test: ' + kind);
    process.exit(2);
  }
  files = files.concat(list);
});
// The server's tests and the journeys against it need its dependencies (docs/adr/0006).
if (require('./server-deps.js').ensureServerDeps() !== 0) process.exit(1);
// Electron is downloaded when it is first asked for: once here, not by several test files at the same moment.
if (kinds.indexOf('electron') !== -1) require('electron');
var result = spawnSync(process.execPath, ['--test'].concat(files), {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit'
});
process.exit(result.status === null ? 1 : result.status);
