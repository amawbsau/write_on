'use strict';

// Resealing after a key rotation, run as a program on the server's machine (server/rekey.js).
// Keys are made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var newKey = require('./helpers/server.js').newKey;
var run = require('../rekey.js').run;
var encryption = require('../lib/encryption.js');

var REKEY = path.resolve(__dirname, '..', 'rekey.js');

function exec(env) {
  var child = spawn(process.execPath, [REKEY], { env: Object.assign({}, process.env, env), stdio: ['ignore', 'pipe', 'pipe'] });
  var out = '';
  var err = '';
  child.stdout.on('data', function (c) { out += c; });
  child.stderr.on('data', function (c) { err += c; });
  return new Promise(function (resolve) { child.on('exit', function (code) { resolve({ code: code, out: out, err: err }); }); });
}

test('run as a program it reports what it resealed, or says what is wrong and exits 1', async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-rekey-'));
  var key = newKey('k1');
  var ok = await exec({ WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: key });
  assert.equal(ok.code, 0);
  assert.equal(ok.out, 'Resealed 0 versions under key "k1"; none is left under an older key.\n' +
    'Resealed 0 AI keys under key "local-ai"; none is left under an older key.\n');
  assert.equal(ok.out.indexOf(key.split(':')[1]), -1);
  var bad = await exec({ WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: 'k1:short' });
  assert.equal(bad.code, 1);
  assert.match(bad.err, /WRITE_ON_DRAFT_KEYS key "k1" must be 32 bytes/);
});

test('without WRITE_ON_DRAFT_KEYS, locally, it uses the keys kept beside the database', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-rekey-'));
  var out = [];
  var done = run({ WRITE_ON_DATA_DIR: dir }, function (t) { out.push(t); });
  assert.deepEqual(done, { resealed: 0, keyId: 'local', aiKeys: { resealed: 0, keyId: 'local-ai' } });
  assert.ok(fs.existsSync(path.join(dir, encryption.LOCAL_KEYS_FILE)));
  assert.ok(fs.existsSync(path.join(dir, encryption.LOCAL_AI_KEYS_FILE)));
});

test('after a rotation of WRITE_ON_AI_KEYS it reseals every stored AI key, and prints no key', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-rekey-'));
  var oldAi = newKey('a1');
  var drafts = newKey('k1');
  var store = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  store.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  var secret = 'DUMMY-NOT-A-KEY-' + require('node:crypto').randomBytes(8).toString('hex');
  var createAiKeys = require('../lib/ai-keys.js').createAiKeys;
  createAiKeys({ db: store, keys: encryption.parseKeys(oldAi) }).save('ada', { provider: 'openai', key: secret });
  store.close();
  var newAi = newKey('a2');
  var out = [];
  var done = run({ WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: drafts, WRITE_ON_AI_KEYS: newAi + ',' + oldAi }, function (t) { out.push(t); });
  assert.deepEqual(done.aiKeys, { resealed: 1, keyId: 'a2' });
  assert.equal(out.join(''), 'Resealed 0 versions under key "k1"; none is left under an older key.\n' +
    'Resealed 1 AI key under key "a2"; none is left under an older key.\n');
  assert.equal(out.join('').indexOf(secret), -1);
  var again = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  try {
    assert.equal(createAiKeys({ db: again, keys: encryption.parseKeys(newAi) }).key('ada', 'openai'), secret);
  } finally { again.close(); }
});

test('resealing goes on batch by batch until none is left, and stops if a batch reseals nothing', function () {
  var resealAll = require('../rekey.js').resealAll;
  var steps = [{ resealed: 500, remaining: 2 }, { resealed: 2, remaining: 0 }];
  assert.equal(resealAll({ reseal: function () { return steps.shift(); } }), 502);
  var stuck = 0;
  assert.equal(resealAll({ reseal: function () { stuck += 1; return { resealed: 0, remaining: 3 }; } }), 0);
  assert.equal(stuck, 1);
});
