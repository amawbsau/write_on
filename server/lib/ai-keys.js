'use strict';

// Stored AI keys (docs/adr/0006, section 7): a signed-in person may keep their AI provider keys
// on the server, one per provider. Each is sealed at rest (encryption.js) under WRITE_ON_AI_KEYS,
// never the drafts keys, and bound to its owner and provider, so a sealed key moved to another
// row won't open. A key is never returned to a person: the list names providers and times only,
// and `key` is for the server's own use (the AI relay, W6r). Keys are deleted with the person
// (db.js, ON DELETE CASCADE), and the account export leaves them out.
var http = require('./http.js');
var encryption = require('./encryption.js');

// The providers the page asks a key for (src/template.html; Ollama runs locally, keyless).
var PROVIDERS = ['anthropic', 'azure', 'gemini', 'openai'];
var KEY_MIN = 8;
var KEY_MAX = 1000;
// Printable ASCII without spaces: what every provider's keys are made of.
var KEY_CHARS = /^[\x21-\x7e]+$/;
var HttpError = http.HttpError;
// A save's fields; anything else is refused as a bad key, the route's own code. Azure's endpoint and
// API version are for the try alone (ai-relay.js, tryKey; ADR 0050) and are not stored here.
var BODIES = { key: { optional: ['provider', 'key', 'endpoint', 'apiVersion'] } };
// How a key's one try went when it was saved; 'untried' is also what a key from before says.
var TRIED = ['ready', 'refused', 'unreachable'];

var SQL = {
  save: 'INSERT INTO ai_keys (user_id, provider, saved_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?) ' +
    "ON CONFLICT (user_id, provider) DO UPDATE SET saved_at = excluded.saved_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body, tried = ''",
  noteTried: 'UPDATE ai_keys SET tried = ? WHERE user_id = ? AND provider = ?',
  list: 'SELECT provider, saved_at, tried FROM ai_keys WHERE user_id = ? ORDER BY provider',
  one: 'SELECT user_id, provider, scheme, key_id, body FROM ai_keys WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM ai_keys WHERE user_id = ? AND provider = ?'
};

function isProvider(provider) {
  return PROVIDERS.indexOf(provider) !== -1;
}

function checkKey(key) {
  var ok = typeof key === 'string' && key.length >= KEY_MIN && key.length <= KEY_MAX && KEY_CHARS.test(key);
  if (!ok) throw new HttpError(400, 'bad_key');
  return key;
}

function createAiKeys(options) {
  var db = options.db;
  var sealed = encryption.sealedTable({
    db: db, sealer: encryption.createSealer(options.keys), table: 'ai_keys', keyColumns: ['user_id', 'provider'],
    context: function (row) { return 'ai-key/' + row.user_id + '/' + row.provider; }
  });
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  return {
    /** Saves (or replaces) a person's key for a provider: { provider, savedAt }, never the key. */
    save: function (userId, request) {
      http.fields(request, BODIES.key, 'bad_key');
      if (!isProvider(request.provider)) throw new HttpError(400, 'bad_provider');
      var box = sealed.seal(checkKey(request.key), { user_id: userId, provider: request.provider });
      var now = clock();
      q.save.run(userId, request.provider, now, box.scheme, box.keyId, box.body);
      return { provider: request.provider, savedAt: now };
    },
    /** Keeps how the saved key's try went (ADR 0050): 'ready', 'refused' or 'unreachable'; anything else is untried. */
    noteTried: function (userId, provider, tried) {
      q.noteTried.run(TRIED.indexOf(tried) === -1 ? '' : tried, userId, provider);
    },
    /** A person's saved keys: provider, when saved and how its try went, never the key. */
    list: function (userId) {
      return q.list.all(userId).map(function (row) { return { provider: row.provider, savedAt: row.saved_at, tried: row.tried || 'untried' }; });
    },
    /** Deletes a person's key for a provider; 404 when there is none. */
    remove: function (userId, provider) {
      if (!isProvider(provider) || !q.remove.run(userId, provider).changes) throw new HttpError(404, 'not_found');
      return { deleted: true };
    },
    /** The server's own use (the AI relay): a person's key for a provider, or null. */
    key: function (userId, provider) {
      var row = isProvider(provider) ? q.one.get(userId, provider) : null;
      return row ? sealed.open(row) : null;
    },
    /** After a key rotation: reseals up to `limit` records under the current key. */
    reseal: sealed.reseal
  };
}

module.exports = { createAiKeys: createAiKeys, BODIES: BODIES, PROVIDERS: PROVIDERS };
