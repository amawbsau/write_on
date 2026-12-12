'use strict';

// Reseals every draft version under the current drafts key, after a rotation (server/README.md,
// "Rotating the drafts key"):
//   WRITE_ON_DRAFT_KEYS="<new id>:<new key>,<old id>:<old key>" node server/rekey.js
// It reads the same settings as the server, works in batches (each its own transaction, so it
// can be stopped and run again), and prints how many versions it resealed; never a key or text.
// Once it reports none left, the old key can be dropped from WRITE_ON_DRAFT_KEYS.
var loadConfig = require('./lib/config.js').loadConfig;
var db = require('./lib/db.js');
var encryption = require('./lib/encryption.js');
var createDrafts = require('./lib/drafts.js').createDrafts;

function run(env, write) {
  var config = loadConfig(env);
  var keys = encryption.keysFor(config);
  var store = db.openDatabase(db.databaseFile(config));
  var total = 0;
  try {
    var drafts = createDrafts({ db: store, keys: keys });
    var step;
    do {
      step = drafts.reseal();
      total += step.resealed;
    } while (step.remaining > 0 && step.resealed > 0);
  } finally {
    store.close();
  }
  write('Resealed ' + total + ' version' + (total === 1 ? '' : 's') + ' under key "' + keys.current + '"; none is left under an older key.\n');
  return { resealed: total, keyId: keys.current };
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
