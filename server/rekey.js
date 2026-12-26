'use strict';

// Reseals every draft version and its pictures, every person's shelves, goals and writing logs under the current drafts key, and every
// stored AI key and Readwise token under the current AI keys key, after a rotation (server/README.md, "Rotating the drafts key"):
//   WRITE_ON_DRAFT_KEYS="<new id>:<new key>,<old id>:<old key>" node server/rekey.js
// It reads the same settings as the server, works in batches (each its own transaction, so it
// can be stopped and run again), and prints how many versions it resealed; never a key or text.
// Once it reports none left, the old key can be dropped from WRITE_ON_DRAFT_KEYS (or
// WRITE_ON_AI_KEYS, rotated the same way).
var loadConfig = require('./lib/config.js').loadConfig;
var db = require('./lib/db.js');
var encryption = require('./lib/encryption.js');
var createDrafts = require('./lib/drafts.js').createDrafts;
var createPictures = require('./lib/pictures.js').createPictures;
var createAiKeys = require('./lib/ai-keys.js').createAiKeys;
var createReadwise = require('./lib/readwise.js').createReadwise;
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

// Every sealed store, in the order they are resealed and reported: the result's key, how to count
// them in words, and which keys seal them. A new sealed store is listed here and nowhere else.
var STORES = [
  { name: 'resealed', make: createDrafts, one: 'version', many: 'versions', aiKeys: false },
  { name: 'pictures', make: createPictures, one: 'picture', many: 'pictures', aiKeys: false },
  { name: 'shelves', make: createShelves, one: 'set of shelves', many: 'sets of shelves', aiKeys: false },
  { name: 'goals', make: createGoals, one: 'set of goals', many: 'sets of goals', aiKeys: false },
  { name: 'writingLogs', make: createWritingLogs, one: 'writing log', many: 'writing logs', aiKeys: false },
  { name: 'aiKeys', make: createAiKeys, one: 'AI key', many: 'AI keys', aiKeys: true },
  { name: 'readwise', make: createReadwise, one: 'Readwise token', many: 'Readwise tokens', aiKeys: true }
];

function run(env, write) {
  var config = loadConfig(env);
  var keys = encryption.keysFor(config);
  var aiKeys = encryption.aiKeysFor(config);
  var store = db.openDatabase(db.databaseFile(config));
  var totals = [];
  try {
    STORES.forEach(function (spec) {
      totals.push(resealAll(spec.make({ db: store, keys: spec.aiKeys ? aiKeys : keys })));
    });
  } finally {
    store.close();
  }
  var result = {};
  STORES.forEach(function (spec, i) {
    var keyId = spec.aiKeys ? aiKeys.current : keys.current;
    write('Resealed ' + plural(totals[i], spec.one, spec.many) + ' under key "' + keyId + '"; none is left under an older key.\n');
    result[spec.name] = spec.aiKeys ? { resealed: totals[i], keyId: keyId } : totals[i];
  });
  result.keyId = keys.current;
  return result;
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
