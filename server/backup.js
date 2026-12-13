'use strict';

// Makes an encrypted backup of the database (deploy/RUNBOOK.md, "Backups"):
//   node server/backup.js
// It reads the same settings as the server, and WRITE_ON_BACKUP_KEYS (keys of their own, never
// a drafts key), WRITE_ON_BACKUP_DIR (by default `backups` beside the data directory) and
// WRITE_ON_BACKUP_KEEP (how many to keep, 14 by default; 0 keeps every one). It may run while
// the server runs. It prints where the backup went; never a key or a row.
var path = require('node:path');
var loadConfig = require('./lib/config.js').loadConfig;
var backup = require('./lib/backup.js');

/** How many backups to keep: a whole number, 14 unless set. */
function keepCount(raw) {
  var text = raw === undefined || raw === '' ? '14' : String(raw);
  if (!/^\d{1,5}$/.test(text)) throw new Error('WRITE_ON_BACKUP_KEEP must be a whole number (0 keeps every backup), not "' + text + '"');
  return Number(text);
}

function backupDir(env, config) {
  return env.WRITE_ON_BACKUP_DIR ? path.resolve(env.WRITE_ON_BACKUP_DIR) : path.join(path.dirname(config.dataDir), 'backups');
}

function run(env, write, now) {
  var config = loadConfig(env);
  var keys = backup.backupKeys(env.WRITE_ON_BACKUP_KEYS, config.draftKeys, config.aiKeys);
  var keep = keepCount(env.WRITE_ON_BACKUP_KEEP);
  var dir = backupDir(env, config);
  var made = backup.make({ config: config, keys: keys, dir: dir, now: now || new Date() });
  var removed = backup.prune(dir, keep);
  var pruned = removed.length ? ' Removed ' + removed.length + ' older backup' + (removed.length === 1 ? '' : 's') + '.' : '';
  write('Backed up to ' + made.file + ' (' + made.bytes + ' bytes, key "' + keys.current + '").' + pruned + '\n');
  return made;
}

if (require.main === module) {
  try {
    run(process.env, function (text) { process.stdout.write(text); });
  } catch (err) {
    process.stderr.write(err.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { run: run };
