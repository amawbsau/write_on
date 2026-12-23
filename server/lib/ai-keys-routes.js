'use strict';

// The stored AI keys API (docs/adr/0006, section 7). Every route needs a session and acts only
// on the signed-in person's own keys (ai-keys.js). No response ever carries a key: saving answers
// with the provider and time. Saving and deleting are rate-limited per client like sign-in. The
// provider goes in the query string, which the request log leaves out; the key only in a body,
// which is never logged. Changes have passed app.js's CSRF check.
//
// A saved key is tried once (HO-15, ADR 0050): the server lists the provider's models with it
// (ai-relay.js, tryKey) and answers how that went, which is kept with the key. The key is stored
// first and stays whatever the try says: a provider that refuses it is said to ("refused"), one
// that can't be reached is not called bad ("unreachable"). Azure is tried only when the save names
// its endpoint and API version.
//
//   GET    /api/ai-keys                      -> { keys: [{ provider, savedAt }] }
//   GET's keys also carry `tried`: 'ready' | 'refused' | 'unreachable' | 'untried'
//   PUT    /api/ai-keys  { provider, key, endpoint?, apiVersion? } -> { key: { provider, savedAt, tried } }
//   DELETE /api/ai-keys/key?provider=        -> { deleted: true }, or 404
var http = require('./http.js');

var BODY_LIMIT = 4096;

function aiKeysRoutes(options) {
  var aiKeys = options.aiKeys;
  var sessions = options.sessions;
  var log = options.log;

  /** A change by a signed-in person, counted against the client's limit. */
  function change(req) {
    var userId = http.signedIn(sessions, req).id;
    http.limited(options.limit, http.clientAddress(req, options.trustProxy));
    return userId;
  }

  return {
    '/api/ai-keys': {
      GET: function (req) { return { json: { keys: aiKeys.list(http.signedIn(sessions, req).id) } }; },
      PUT: async function (req) {
        var userId = change(req);
        var request = await http.readJson(req, BODY_LIMIT);
        var saved = aiKeys.save(userId, request);
        log.info('ai key saved', { userId: userId, provider: saved.provider });
        var tried = await options.relay.tryKey(userId, request);
        aiKeys.noteTried(userId, saved.provider, tried);
        return { json: { key: Object.assign(saved, { tried: tried }) } };
      }
    },
    '/api/ai-keys/key': {
      DELETE: function (req) {
        var userId = change(req);
        var provider = http.query(req, 'provider');
        var done = aiKeys.remove(userId, provider);
        log.info('ai key deleted', { userId: userId, provider: provider });
        return { json: done };
      }
    }
  };
}

module.exports = { aiKeysRoutes: aiKeysRoutes };
