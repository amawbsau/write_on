'use strict';

// Readwise over HTTP (docs/adr/0070; readwise.js does the work). Every route needs a session and
// acts only with the signed-in writer's own token. No response ever carries the token: the page
// learns "connected" and two counts. Connecting and disconnecting are rate-limited per client like
// sign-in and stored AI keys; the reads per writer. The token arrives only in a body, which is
// never logged; a search's words and a source's id go in the query string, which the request log
// leaves out. Changes have passed app.js's CSRF check.
//
//   GET    /api/readwise                      -> { readwise: { connected: false } | { connected: true, connectedAt, sources, highlights } }
//   PUT    /api/readwise  { token }           -> the same, connected; 400 bad_token | readwise_refused
//   DELETE /api/readwise                      -> { readwise: { connected: false } }
//   GET    /api/readwise/sources?q=           -> { sources: [{ id, title, author, category, highlights, url }], matched, total }
//   GET    /api/readwise/highlights?source=   -> { source, highlights: [{ id, text, note, location, locationType, url }] }
//     409 not_connected | readwise_refused (Readwise no longer takes the kept token), 400 bad_source, 404 not_found,
//     429 too_many_requests (ours), 503 readwise_busy with Retry-After (Readwise's 429),
//     502 readwise_unreachable | readwise_failed, 504 readwise_timeout
var http = require('./http.js');

var BODY_LIMIT = 4096;

function readwiseRoutes(options) {
  var readwise = options.readwise;
  var sessions = options.sessions;

  /** A change by a signed-in writer, counted against the client's limit. */
  function change(req) {
    var userId = http.signedIn(sessions, req).id;
    http.limited(options.limits.connect, http.clientAddress(req, options.trustProxy));
    return userId;
  }

  /** A read by a signed-in writer, counted against their own limit. */
  function read(req) {
    var userId = http.signedIn(sessions, req).id;
    http.limited(options.limits.read, userId);
    return userId;
  }

  return {
    '/api/readwise': {
      GET: function (req) { return { json: { readwise: readwise.status(http.signedIn(sessions, req).id) } }; },
      PUT: async function (req) {
        var userId = change(req);
        return { json: { readwise: await readwise.connect(userId, await http.readJson(req, BODY_LIMIT)) } };
      },
      DELETE: function (req) { return { json: { readwise: readwise.disconnect(change(req)) } }; }
    },
    '/api/readwise/sources': {
      GET: async function (req) { return { json: await readwise.sources(read(req), http.query(req, 'q')) }; }
    },
    '/api/readwise/highlights': {
      GET: async function (req) { return { json: await readwise.highlights(read(req), http.query(req, 'source')) }; }
    }
  };
}

module.exports = { readwiseRoutes: readwiseRoutes };
