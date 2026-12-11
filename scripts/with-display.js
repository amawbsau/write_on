'use strict';

// Run a command with a display: on Linux without one, under xvfb-run (Electron needs a display).
// Leading NAME=value arguments are set in the command's environment, on every platform.
var spawnSync = require('child_process').spawnSync;

var args = process.argv.slice(2);
var env = Object.assign({}, process.env);
while (args.length && /^[A-Z_][A-Z0-9_]*=/.test(args[0])) {
  var pair = args.shift();
  env[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1);
}
if (!args.length) {
  console.error('usage: node scripts/with-display.js [NAME=value...] <command> [args...]');
  process.exit(2);
}
if (process.platform === 'linux' && !env.DISPLAY) {
  args = ['-a'].concat(args);
  args.unshift('xvfb-run');
}
var result = spawnSync(args[0], args.slice(1), { stdio: 'inherit', env: env });
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
