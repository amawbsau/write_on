'use strict';

// Restores an encrypted backup into the data directory (deploy/RUNBOOK.md, "Restoring"):
//   node server/restore.js <backup file> [--replace]
//   node server/restore.js <backup file> --check
// Stop the server first. It reads the same settings as the server and WRITE_ON_BACKUP_KEYS. An
// existing database is replaced only with --replace, and is then kept beside the restored one.
// The drafts inside stay sealed: start the server with the drafts keys the backup was made with.
// With --check it only opens the backup and checks it as a restore would, replacing nothing, so
// it may run while the server runs (deploy/deploy.sh checks each backup it makes this way).
var path = require('node:path');
var loadConfig = require('./lib/config.js').loadConfig;
var backup = require('./lib/backup.js');

function checkOnly(config, keys, file, write) {
  var checked = backup.verify({ config: config, keys: keys, file: path.resolve(file) });
  write(path.basename(file) + ' opens with backup key "' + checked.keyId + '" and is a sound database (schema ' + checked.schema + '). Nothing was replaced.\n');
  return checked;
}

function run(env, args, write, now) {
  var file = args.filter(function (a) { return a !== '--replace' && a !== '--check'; })[0];
  if (!file) throw new Error('Usage: node restore.js <backup file> [--replace] (stop the server first), or <backup file> --check to check it opens');
  var config = loadConfig(env);
  var keys = backup.backupKeys(env.WRITE_ON_BACKUP_KEYS, config.draftKeys, config.aiKeys);
  if (args.indexOf('--check') !== -1) return checkOnly(config, keys, file, write);
  var done = backup.restore({ config: config, keys: keys, file: path.resolve(file), replace: args.indexOf('--replace') !== -1, now: now || new Date() });
  var kept = done.replaced ? '; the database it replaced is kept as ' + path.basename(done.replaced) : '';
  write('Restored ' + done.file + ' from ' + path.basename(file) + kept + '. Start the server with the same drafts keys.\n');
  return done;
}

if (require.main === module) {
  try {
    run(process.env, process.argv.slice(2), function (text) { process.stdout.write(text); });
  } catch (err) {
    process.stderr.write(err.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { run: run };
