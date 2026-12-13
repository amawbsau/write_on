'use strict';

// The stored AI keys API (docs/adr/0006, section 7). Every route needs a session and acts only
// on the signed-in person's own keys (ai-keys.js). No response ever carries a key: saving answers
// with the provider and time. Saving and deleting are rate-limited per client like sign-in. The
// provider goes in the query string, which the request log leaves out; the key only in a body,
// which is never logged. Changes have passed app.js's CSRF check.
//
//   GET    /api/ai-keys                      -> { keys: [{ provider, savedAt }] }
//   PUT    /api/ai-keys  { provider, key }   -> { key: { provider, savedAt } }
//   DELETE /api/ai-keys/key?provider=        -> { deleted: true }, or 404
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 4096;

function aiKeysRoutes(options) {
  var aiKeys = options.aiKeys;
  var sessions = options.sessions;
  var log = options.log;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  /** A change by a signed-in person, counted against the client's limit. */
  function change(req) {
    var userId = who(req);
    var wait = options.limit.take(http.clientAddress(req, options.trustProxy));
    if (wait) throw new HttpError(429, 'too_many_requests', wait);
    return userId;
  }

  return {
    '/api/ai-keys': {
      GET: function (req) { return { json: { keys: aiKeys.list(who(req)) } }; },
      PUT: async function (req) {
        var userId = change(req);
        var saved = aiKeys.save(userId, await http.readJson(req, BODY_LIMIT));
        log.info('ai key saved', { userId: userId, provider: saved.provider });
        return { json: { key: saved } };
      }
    },
    '/api/ai-keys/key': {
      DELETE: function (req) {
        var userId = change(req);
        var provider = new URL(req.url, 'http://x').searchParams.get('provider');
        var done = aiKeys.remove(userId, provider);
        log.info('ai key deleted', { userId: userId, provider: provider });
        return { json: done };
      }
    }
  };
}

module.exports = { aiKeysRoutes: aiKeysRoutes };
