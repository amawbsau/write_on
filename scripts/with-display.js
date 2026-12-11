'use strict';

// Run a command with a display: on Linux without one, under xvfb-run (Electron needs a display).
var spawnSync = require('child_process').spawnSync;

var args = process.argv.slice(2);
if (!args.length) {
  console.error('usage: node scripts/with-display.js <command> [args...]');
  process.exit(2);
}
if (process.platform === 'linux' && !process.env.DISPLAY) {
  args = ['-a'].concat(args);
  args.unshift('xvfb-run');
}
var result = spawnSync(args[0], args.slice(1), { stdio: 'inherit' });
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
