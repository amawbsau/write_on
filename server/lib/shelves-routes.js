'use strict';

// The shelves API (issue #42, CM12; docs/adr/0014). Both routes need a session and act only on
// the signed-in person's own shelves (shelves.js). Changes have passed app.js's CSRF check.
//
//   GET /api/shelves                       -> { shelves, head, updatedAt }   all null when none is saved
//   PUT /api/shelves  { base, shelves }    -> { head, updatedAt }, or 409 { error: 'conflict', head }
var http = require('./http.js');

var HttpError = http.HttpError;
// The shelves' 1 MiB as JSON (shelves.js), and room for the request around them.
var BODY_LIMIT = 1024 * 1024 + 4096;

function shelvesRoutes(options) {
  var shelves = options.shelves;
  var sessions = options.sessions;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  return {
    '/api/shelves': {
      GET: function (req) { return { json: shelves.read(who(req)) }; },
      PUT: async function (req) {
        var userId = who(req);
        var saved = shelves.save(userId, await http.readJson(req, BODY_LIMIT));
        if (saved.conflict) return { status: 409, json: { error: 'conflict', head: saved.head } };
        return { json: { head: saved.head, updatedAt: saved.updatedAt } };
      }
    }
  };
}

module.exports = { shelvesRoutes: shelvesRoutes };
