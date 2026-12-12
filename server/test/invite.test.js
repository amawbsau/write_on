'use strict';

// The first admin's invitation, made on the server's machine (server/invite.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var run = require('../invite.js').run;
var openDatabase = require('../lib/db.js').openDatabase;
var hashToken = require('../lib/tokens.js').hashToken;

var INVITE = path.resolve(__dirname, '..', 'invite.js');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-invite-'));
}

test('makes an invitation in the data directory and prints its link', function () {
  var dir = tempDir();
  var out = [];
  var made = run({ WRITE_ON_ORIGIN: 'https://keepwriti.ng', WRITE_ON_DATA_DIR: dir }, ['--admin'], function (t) { out.push(t); });
  assert.equal(made.admin, true);
  assert.match(out.join(''), /^Admin invitation, valid until \d{4}-\d\d-\d\dT[^:]+:\d\d:\d\d\.\d{3}Z:\nhttps:\/\/keepwriti\.ng\/#invite=[A-Za-z0-9_-]{43}\n$/);
  var store = openDatabase(path.join(dir, 'write_on.sqlite'));
  assert.equal(store.invitation(hashToken(made.url.split('#invite=')[1]), Date.now()).admin, true);
  store.close();
  var writer = run({ WRITE_ON_DATA_DIR: dir }, [], function (t) { out.push(t); });
  assert.equal(writer.admin, false);
  assert.match(out[1], /^Invitation, valid until/);
});

test('run as a program it prints the link, or says what is wrong and exits 1', async function () {
  function exec(env, args) {
    var child = spawn(process.execPath, [INVITE].concat(args), { env: Object.assign({}, process.env, env), stdio: ['ignore', 'pipe', 'pipe'] });
    var out = '';
    var err = '';
    child.stdout.on('data', function (c) { out += c; });
    child.stderr.on('data', function (c) { err += c; });
    return new Promise(function (resolve) { child.on('exit', function (code) { resolve({ code: code, out: out, err: err }); }); });
  }
  var ok = await exec({ WRITE_ON_ORIGIN: 'http://localhost:8080', WRITE_ON_DATA_DIR: tempDir() }, ['--admin']);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /http:\/\/localhost:8080\/#invite=/);
  var bad = await exec({ WRITE_ON_ORIGIN: 'nope' }, []);
  assert.equal(bad.code, 1);
  assert.match(bad.err, /WRITE_ON_ORIGIN must be an origin/);
});
