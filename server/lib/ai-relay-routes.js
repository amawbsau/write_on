'use strict';

// The AI relay over HTTP (docs/adr/0006, sections 3 and 7; ai-relay.js does the work). Signed in
// only; rate-limited per person; the body is JSON within a size limit and never logged. The
// answer is the provider's own status and text, so the page reads it as it reads a reply it
// fetched itself; the relay's own failures are errors as on every other route.
//
//   POST /api/ai/relay  { provider, call: 'generate' | 'models', model?, body? }
//     -> { ok, status, text }
//     400 bad_provider | bad_call | bad_model | bad_body, 409 no_key, 413 too_large,
//     429 too_many_requests, 502 provider_unreachable | reply_too_large, 504 provider_timeout
var http = require('./http.js');

var HttpError = http.HttpError;
// A prompt with the draft around it: generous, and far below what a reply may take to make.
var BODY_LIMIT = 2 * 1024 * 1024;

function aiRelayRoutes(options) {
  var relay = options.relay;
  var sessions = options.sessions;

  return {
    '/api/ai/relay': {
      POST: async function (req) {
        var user = sessions.user(req);
        if (!user) throw new HttpError(401, 'not_signed_in');
        var wait = options.limit.take(user.id);
        if (wait) throw new HttpError(429, 'too_many_requests', wait);
        return { json: await relay.relay(user.id, await http.readJson(req, BODY_LIMIT)) };
      }
    }
  };
}

module.exports = { aiRelayRoutes: aiRelayRoutes, BODY_LIMIT: BODY_LIMIT };
