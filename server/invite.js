'use strict';

// Makes an invitation from the server's own machine, for the first admin above all:
//   node server/invite.js            an invitation for a writer
//   node server/invite.js --admin    an invitation for an admin
// It reads the same settings as the server (WRITE_ON_ORIGIN, WRITE_ON_DATA_DIR) and prints the
// link on the terminal, for the person running it to send; nothing is logged. Later invitations
// come from a signed-in admin (POST /api/invitations).
var loadConfig = require('./lib/config.js').loadConfig;
var db = require('./lib/db.js');
var invite = require('./lib/accounts.js').invite;

function run(env, args, write) {
  var config = loadConfig(env);
  var store = db.openDatabase(db.databaseFile(config));
  var made;
  try {
    made = invite(store, { admin: args.indexOf('--admin') !== -1, now: Date.now(), origin: config.origin });
  } finally {
    store.close();
  }
  write((made.admin ? 'Admin invitation' : 'Invitation') + ', valid until ' + made.expiresAt + ':\n' + made.url + '\n');
  return made;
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
