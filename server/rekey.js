'use strict';

// Reseals every draft version, every person's shelves, goals and writing logs under the current drafts key, and every
// stored AI key under the current AI keys key, after a rotation (server/README.md, "Rotating the drafts key"):
//   WRITE_ON_DRAFT_KEYS="<new id>:<new key>,<old id>:<old key>" node server/rekey.js
// It reads the same settings as the server, works in batches (each its own transaction, so it
// can be stopped and run again), and prints how many versions it resealed; never a key or text.
// Once it reports none left, the old key can be dropped from WRITE_ON_DRAFT_KEYS (or
// WRITE_ON_AI_KEYS, rotated the same way).
var loadConfig = require('./lib/config.js').loadConfig;
var db = require('./lib/db.js');
var encryption = require('./lib/encryption.js');
var createDrafts = require('./lib/drafts.js').createDrafts;
var createAiKeys = require('./lib/ai-keys.js').createAiKeys;
var createShelves = require('./lib/shelves.js').createShelves;
var createGoals = require('./lib/goals.js').createGoals;
var createWritingLogs = require('./lib/writing-logs.js').createWritingLogs;

/** Reseals in batches until nothing is left under an older key: the number resealed. */
function resealAll(sealable) {
  var total = 0;
  var step;
  do {
    step = sealable.reseal();
    total += step.resealed;
  } while (step.remaining > 0 && step.resealed > 0);
  return total;
}

function plural(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

function run(env, write) {
  var config = loadConfig(env);
  var keys = encryption.keysFor(config);
  var aiKeys = encryption.aiKeysFor(config);
  var store = db.openDatabase(db.databaseFile(config));
  var total, shelvesTotal, goalsTotal, logsTotal, aiTotal;
  try {
    total = resealAll(createDrafts({ db: store, keys: keys }));
    shelvesTotal = resealAll(createShelves({ db: store, keys: keys }));
    goalsTotal = resealAll(createGoals({ db: store, keys: keys }));
    logsTotal = resealAll(createWritingLogs({ db: store, keys: keys }));
    aiTotal = resealAll(createAiKeys({ db: store, keys: aiKeys }));
  } finally {
    store.close();
  }
  write('Resealed ' + plural(total, 'version', 'versions') + ' under key "' + keys.current + '"; none is left under an older key.\n');
  write('Resealed ' + plural(shelvesTotal, 'set of shelves', 'sets of shelves') + ' under key "' + keys.current + '"; none is left under an older key.\n');
  write('Resealed ' + plural(goalsTotal, 'set of goals', 'sets of goals') + ' under key "' + keys.current + '"; none is left under an older key.\n');
  write('Resealed ' + plural(logsTotal, 'writing log', 'writing logs') + ' under key "' + keys.current + '"; none is left under an older key.\n');
  write('Resealed ' + plural(aiTotal, 'AI key', 'AI keys') + ' under key "' + aiKeys.current + '"; none is left under an older key.\n');
  return { resealed: total, keyId: keys.current, shelves: shelvesTotal, goals: goalsTotal, writingLogs: logsTotal, aiKeys: { resealed: aiTotal, keyId: aiKeys.current } };
}

if (require.main === module) {
  try {
    run(process.env, function (text) { process.stdout.write(text); });
  } catch (err) {
    process.stderr.write(err.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { run: run, resealAll: resealAll };
