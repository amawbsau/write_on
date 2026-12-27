'use strict';

// The hosted app's server has its own package and lockfile (docs/adr/0006). Its tests run from
// the root (npm run check, the proof), so the root installs the server's dependencies too: on
// `npm ci` (postinstall), and before the tests whenever server/node_modules is missing or older
// than server/package-lock.json.
var fs = require('fs');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

var SERVER = path.resolve(__dirname, '..', 'server');

/** Whether a server folder's dependencies are missing, or older than its lockfile. */
function stale(server) {
  var installed = path.join(server, 'node_modules', '.package-lock.json');
  if (!fs.existsSync(installed)) return true;
  return fs.statSync(path.join(server, 'package-lock.json')).mtimeMs > fs.statSync(installed).mtimeMs;
}

/** Installs the server's dependencies from its lockfile if they aren't already; the exit status. */
function ensureServerDeps(force) {
  if (!force && !stale(SERVER)) return 0;
  var npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  var r = spawnSync(npm, ['ci', '--prefix', SERVER, '--no-audit', '--no-fund'], { stdio: 'inherit', shell: process.platform === 'win32' });
  return r.status === null ? 1 : r.status;
}

if (require.main === module) process.exit(ensureServerDeps(process.argv.indexOf('--force') !== -1));

module.exports = { ensureServerDeps: ensureServerDeps, stale: stale };
