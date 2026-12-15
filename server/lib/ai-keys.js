'use strict';

// Stored AI keys (docs/adr/0006, section 7): a signed-in person may keep their AI provider keys
// on the server, one per provider. Each is sealed at rest (encryption.js) under WRITE_ON_AI_KEYS,
// never the drafts keys, and bound to its owner and provider, so a sealed key moved to another
// row won't open. A key is never returned to a person: the list names providers and times only,
// and `key` is for the server's own use (the AI relay, W6r). Keys are deleted with the person
// (db.js, ON DELETE CASCADE), and the account export leaves them out.
var HttpError = require('./http.js').HttpError;
var encryption = require('./encryption.js');

// The providers the page asks a key for (src/template.html; Ollama runs locally, keyless).
var PROVIDERS = ['anthropic', 'azure', 'gemini', 'openai'];
var KEY_MIN = 8;
var KEY_MAX = 1000;
// Printable ASCII without spaces: what every provider's keys are made of.
var KEY_CHARS = /^[\x21-\x7e]+$/;
var RESEAL_BATCH = 500;

var SQL = {
  save: 'INSERT INTO ai_keys (user_id, provider, saved_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id, provider) DO UPDATE SET saved_at = excluded.saved_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body',
  list: 'SELECT provider, saved_at FROM ai_keys WHERE user_id = ? ORDER BY provider',
  one: 'SELECT scheme, key_id, body FROM ai_keys WHERE user_id = ? AND provider = ?',
  remove: 'DELETE FROM ai_keys WHERE user_id = ? AND provider = ?',
  notUnder: 'SELECT user_id, provider, scheme, key_id, body FROM ai_keys WHERE key_id != ? ORDER BY rowid LIMIT ?',
  countNotUnder: 'SELECT COUNT(*) AS n FROM ai_keys WHERE key_id != ?',
  reseal: 'UPDATE ai_keys SET scheme = ?, key_id = ?, body = ? WHERE user_id = ? AND provider = ?'
};

function isProvider(provider) {
  return PROVIDERS.indexOf(provider) !== -1;
}

function checkKey(key) {
  var ok = typeof key === 'string' && key.length >= KEY_MIN && key.length <= KEY_MAX && KEY_CHARS.test(key);
  if (!ok) throw new HttpError(400, 'bad_key');
  return key;
}

function sealedOf(row) {
  return { scheme: row.scheme, keyId: row.key_id, body: row.body };
}

function context(userId, provider) {
  return 'ai-key/' + userId + '/' + provider;
}

function createAiKeys(options) {
  var db = options.db;
  var sealer = encryption.createSealer(options.keys);
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  return {
    /** Saves (or replaces) a person's key for a provider: { provider, savedAt }, never the key. */
    save: function (userId, request) {
      if (!isProvider(request.provider)) throw new HttpError(400, 'bad_provider');
      var sealed = sealer.seal(checkKey(request.key), context(userId, request.provider));
      var now = clock();
      q.save.run(userId, request.provider, now, sealed.scheme, sealed.keyId, sealed.body);
      return { provider: request.provider, savedAt: now };
    },
    /** A person's saved keys: provider and when saved, never the key. */
    list: function (userId) {
      return q.list.all(userId).map(function (row) { return { provider: row.provider, savedAt: row.saved_at }; });
    },
    /** Deletes a person's key for a provider; 404 when there is none. */
    remove: function (userId, provider) {
      if (!isProvider(provider) || !q.remove.run(userId, provider).changes) throw new HttpError(404, 'not_found');
      return { deleted: true };
    },
    /** The server's own use (the AI relay): a person's key for a provider, or null. */
    key: function (userId, provider) {
      var row = isProvider(provider) ? q.one.get(userId, provider) : null;
      return row ? sealer.open(sealedOf(row), context(userId, provider)) : null;
    },
    /** After a rotation of WRITE_ON_AI_KEYS: reseals up to `limit` keys under the current key. */
    reseal: function (limit) {
      var rows = q.notUnder.all(sealer.current, limit || RESEAL_BATCH);
      db.transaction(function () {
        rows.forEach(function (row) {
          var ctx = context(row.user_id, row.provider);
          var sealed = sealer.seal(sealer.open(sealedOf(row), ctx), ctx);
          q.reseal.run(sealed.scheme, sealed.keyId, sealed.body, row.user_id, row.provider);
        });
      });
      return { resealed: rows.length, remaining: q.countNotUnder.get(sealer.current).n };
    }
  };
}

module.exports = { createAiKeys: createAiKeys, PROVIDERS: PROVIDERS };
