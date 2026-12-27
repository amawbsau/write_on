'use strict';

// Rewrites how the versions already stored keep their pictures (docs/adr/0085; deploy/RUNBOOK.md,
// "Pictures kept once"). Stop the server first. It reads the server's settings, rewrites one
// version at a time, each its own transaction, so it can be stopped and run again, and prints
// counts alone:
//   node server/pictures.js --pack   versions saved before December 2026 share their pictures too
//   node server/pictures.js --undo   every version whole again and the database as the server
//                                    before made it, for going back to that server
var fs = require('node:fs');
var loadConfig = require('./lib/config.js').loadConfig;
var db = require('./lib/db.js');
var encryption = require('./lib/encryption.js');
var createDrafts = require('./lib/drafts.js').createDrafts;

var MB = 1048576;

function freeBytes(dir) {
  var disk = fs.statfsSync(dir);
  return disk.bavail * disk.bsize;
}

function checkRoom(needed, free) {
  if (needed > free) {
    throw new Error('Putting every picture back in every version needs about ' + Math.ceil(needed / MB) + ' MB free, and there is ' + Math.floor(free / MB) + ' MB: nothing was changed');
  }
}

/** Does as `args` says; `free` stands in for the disk's free space in the tests. */
function run(env, args, write, free) {
  var pack = args[0] === '--pack';
  if (args.length !== 1 || !(pack || args[0] === '--undo')) throw new Error('Usage: node pictures.js --pack, or --undo to go back to the server before (stop the server first)');
  var config = loadConfig(env);
  var store = db.openDatabase(db.databaseFile(config));
  try {
    var drafts = createDrafts({ db: store, keys: encryption.keysFor(config) });
    if (!pack) db.checkPicturesLast(store);
    if (!pack) checkRoom(1.1 * drafts.repeatedBytes(), (free || freeBytes)(config.dataDir));
    var changed = drafts.repack(pack);
    if (!pack) db.dropPictures(store);
    write(changed + (pack ? ' versions now share their pictures, each kept once per draft.\n' : ' versions hold their own pictures again. Start the server before this one, not this one.\n'));
    return { changed: changed };
  } finally {
    store.close();
  }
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
