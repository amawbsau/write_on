'use strict';

// Stored AI keys (docs/adr/0006, section 7), against an in-memory database: a signed-in person
// saves, lists and deletes their AI provider keys, sealed at rest under keys of their own (never
// the drafts keys), bound to their owner and provider, and resealed after a rotation. The keys in
// these tests are obvious dummies made when the test runs. HTTP is in ai-keys-routes.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var openDatabase = require('../lib/db.js').openDatabase;
var encryption = require('../lib/encryption.js');
var createAiKeys = require('../lib/ai-keys.js').createAiKeys;

function sealKeys(spec) {
  return encryption.parseKeys(spec || 'a1:' + crypto.randomBytes(32).toString('base64'));
}

/** An obvious dummy, different each run, never a real key. */
function dummy() {
  return 'DUMMY-NOT-A-KEY-' + crypto.randomBytes(8).toString('hex');
}

function setup(spec) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  var time = { now: 1000 };
  return { db: db, time: time, aiKeys: createAiKeys({ db: db, keys: sealKeys(spec), clock: function () { return time.now; } }) };
}

function rejects(fn, status, code) {
  assert.throws(fn, function (err) {
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

test('the providers are the ones the page asks for a key: Anthropic, Azure OpenAI, OpenAI and Gemini', function () {
  assert.deepEqual(require('../lib/ai-keys.js').PROVIDERS, ['anthropic', 'azure', 'gemini', 'openai']);
});

test('a key is saved, listed by provider and time only, and used by the server', function () {
  var s = setup();
  var key = dummy();
  assert.deepEqual(s.aiKeys.save('ada', { provider: 'anthropic', key: key }), { provider: 'anthropic', savedAt: 1000 });
  s.time.now = 2000;
  s.aiKeys.save('ada', { provider: 'openai', key: dummy() });
  assert.deepEqual(s.aiKeys.list('ada'), [{ provider: 'anthropic', savedAt: 1000, tried: 'untried' }, { provider: 'openai', savedAt: 2000, tried: 'untried' }]);
  assert.equal(s.aiKeys.key('ada', 'anthropic'), key);
  assert.equal(s.aiKeys.key('ada', 'gemini'), null);
  assert.equal(s.aiKeys.key('ada', 'ollama'), null);
});

test('saving again replaces the key and its time', function () {
  var s = setup();
  s.aiKeys.save('ada', { provider: 'gemini', key: dummy() });
  var second = dummy();
  s.time.now = 5000;
  s.aiKeys.save('ada', { provider: 'gemini', key: second });
  assert.deepEqual(s.aiKeys.list('ada'), [{ provider: 'gemini', savedAt: 5000, tried: 'untried' }]);
  assert.equal(s.aiKeys.key('ada', 'gemini'), second);
});

test('a key is deleted; deleting one that isn\'t saved is 404', function () {
  var s = setup();
  s.aiKeys.save('ada', { provider: 'openai', key: dummy() });
  assert.deepEqual(s.aiKeys.remove('ada', 'openai'), { deleted: true });
  assert.deepEqual(s.aiKeys.list('ada'), []);
  assert.equal(s.aiKeys.key('ada', 'openai'), null);
  rejects(function () { s.aiKeys.remove('ada', 'openai'); }, 404, 'not_found');
  rejects(function () { s.aiKeys.remove('ada', 'nobody'); }, 404, 'not_found');
});

test('an unknown provider or a key that can\'t be one is refused, and nothing is stored', function () {
  var s = setup();
  rejects(function () { s.aiKeys.save('ada', { provider: 'ollama', key: dummy() }); }, 400, 'bad_provider');
  rejects(function () { s.aiKeys.save('ada', { provider: '__proto__', key: dummy() }); }, 400, 'bad_provider');
  rejects(function () { s.aiKeys.save('ada', { key: dummy() }); }, 400, 'bad_provider');
  ['', 'short', 'has space ' + dummy(), 'x'.repeat(1001), 42, null, undefined, 'DUMMY-é-' + dummy()].forEach(function (key) {
    rejects(function () { s.aiKeys.save('ada', { provider: 'anthropic', key: key }); }, 400, 'bad_key');
  });
  assert.equal(s.aiKeys.save('ada', { provider: 'anthropic', key: 'x'.repeat(1000) }).provider, 'anthropic');
  assert.deepEqual(s.aiKeys.list('bo'), []);
});

test('security: one person never lists, uses or deletes another\'s key', function () {
  var s = setup();
  s.aiKeys.save('ada', { provider: 'anthropic', key: dummy() });
  assert.deepEqual(s.aiKeys.list('bo'), []);
  assert.equal(s.aiKeys.key('bo', 'anthropic'), null);
  rejects(function () { s.aiKeys.remove('bo', 'anthropic'); }, 404, 'not_found');
  assert.equal(s.aiKeys.list('ada').length, 1);
});

test('security: the key is sealed at rest, bound to its owner and provider', function () {
  var s = setup();
  var key = dummy();
  s.aiKeys.save('ada', { provider: 'anthropic', key: key });
  var row = s.db.prepare('SELECT * FROM ai_keys').get();
  assert.equal(row.scheme, 'aes-256-gcm');
  assert.equal(row.key_id, 'a1');
  assert.equal(Buffer.from(row.body).indexOf(key), -1);
  assert.equal(JSON.stringify(row).indexOf(key), -1);
  // Moved to another person, or to another provider, the sealed key won't open.
  s.db.prepare("UPDATE ai_keys SET user_id = 'bo'").run();
  assert.throws(function () { s.aiKeys.key('bo', 'anthropic'); }, /could not be opened/);
  s.db.prepare("UPDATE ai_keys SET user_id = 'ada', provider = 'openai'").run();
  assert.throws(function () { s.aiKeys.key('ada', 'openai'); }, /could not be opened/);
});

test('security: deleting the person deletes their keys', function () {
  var s = setup();
  s.aiKeys.save('ada', { provider: 'anthropic', key: dummy() });
  s.aiKeys.save('bo', { provider: 'anthropic', key: dummy() });
  s.db.prepare("DELETE FROM users WHERE id = 'ada'").run();
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM ai_keys').get().n, 1);
  assert.equal(s.aiKeys.list('bo').length, 1);
});

test('after a rotation every key is resealed under the new key, in batches, and still opens', function () {
  var oldSpec = 'a1:' + crypto.randomBytes(32).toString('base64');
  var s = setup(oldSpec);
  var keys = { ada: dummy(), bo: dummy() };
  s.aiKeys.save('ada', { provider: 'anthropic', key: keys.ada });
  s.aiKeys.save('bo', { provider: 'openai', key: keys.bo });
  var rotated = createAiKeys({ db: s.db, keys: sealKeys('a2:' + crypto.randomBytes(32).toString('base64') + ',' + oldSpec) });
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.deepEqual(rotated.reseal(), { resealed: 0, remaining: 0 });
  assert.deepEqual(s.db.prepare('SELECT DISTINCT key_id FROM ai_keys').all().map(function (r) { return r.key_id; }), ['a2']);
  assert.equal(rotated.key('ada', 'anthropic'), keys.ada);
  assert.equal(rotated.key('bo', 'openai'), keys.bo);
});

test('how a key\'s try went is kept with it, and forgotten when the key is replaced (HO-15)', function () {
  var s = setup();
  s.aiKeys.save('ada', { provider: 'anthropic', key: dummy() });
  s.aiKeys.noteTried('ada', 'anthropic', 'refused');
  assert.equal(s.aiKeys.list('ada')[0].tried, 'refused');
  assert.deepEqual(s.aiKeys.list('bo'), []);
  s.aiKeys.save('ada', { provider: 'anthropic', key: dummy() });
  assert.equal(s.aiKeys.list('ada')[0].tried, 'untried', 'a new key hasn\'t been tried');
  s.aiKeys.noteTried('ada', 'anthropic', 'ready');
  assert.equal(s.aiKeys.list('ada')[0].tried, 'ready');
  s.aiKeys.noteTried('ada', 'anthropic', 'anything else');
  assert.equal(s.aiKeys.list('ada')[0].tried, 'untried', 'only the four outcomes are kept');
});

test('a save may name Azure\'s endpoint and API version, for the try; they are not stored with the key', function () {
  var s = setup();
  assert.deepEqual(s.aiKeys.save('ada', { provider: 'azure', key: dummy(), endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' }), { provider: 'azure', savedAt: 1000 });
  rejects(function () { s.aiKeys.save('ada', { provider: 'azure', key: dummy(), host: 'evil.example' }); }, 400, 'bad_key');
});
