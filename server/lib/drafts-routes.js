'use strict';

// The drafts API (docs/adr/0006, decisions 5 and 6). Every route needs a session, and acts
// only on the signed-in person's own drafts (drafts.js); ids go in the query string, which the
// request log leaves out. Changes have passed app.js's CSRF check.
//
//   GET    /api/drafts                                  -> { drafts }   (no text)
//   POST   /api/drafts  { title, text, meta }           -> 201 { draft }   a new draft
//   POST   /api/drafts  { id, base, title, text, meta } -> { draft }, or 409 { error: 'conflict', draft }
//          a save past the writer's limit    -> 429 too_many_requests, with Retry-After
//          one past what a writer may store  -> 507 storage_full: nothing changed, nothing deleted
//   GET    /api/drafts/draft?id=                        -> { draft }    with its current text and meta
//   DELETE /api/drafts/draft?id=                        -> { deleted: true }   with every version
//   GET    /api/drafts/versions?id=                     -> { versions } newest first, no text
//   DELETE /api/drafts/versions?id=                     -> { deleted: n }   all but the current one
//   GET    /api/drafts/version?id=&version=             -> { version }  with its text and meta
//   DELETE /api/drafts/version?id=&version=             -> { deleted: 1 }  never the current one
//   GET    /api/settings/history                        -> { retentionDays }   null: keep everything
//   PUT    /api/settings/history  { retentionDays }     -> { retentionDays }
var http = require('./http.js');
var BODY_MAX = require('./drafts.js').BODY_MAX;

var SETTINGS_LIMIT = 1024;
// The history setting's one field.
var BODIES = { history: { required: ['retentionDays'] } };

function draftsRoutes(options) {
  var drafts = options.drafts;
  var sessions = options.sessions;

  function who(req) {
    return http.signedIn(sessions, req).id;
  }

  /** A handler for a signed-in person: fn(userId, req), its value sent as JSON. */
  function signedIn(fn) {
    return function (req) {
      var userId = who(req);
      return Promise.resolve(fn(userId, req)).then(function (json) { return { json: json }; });
    };
  }

  async function save(req) {
    var userId = who(req);
    http.limited(options.limit, userId);
    var saved = drafts.save(userId, await http.readJson(req, BODY_MAX));
    if (saved.conflict) return { status: 409, json: { error: 'conflict', draft: saved.draft } };
    return { status: saved.created ? 201 : 200, json: { draft: saved.draft } };
  }

  return {
    '/api/drafts': {
      GET: signedIn(function (userId) { return { drafts: drafts.list(userId) }; }),
      POST: save
    },
    '/api/drafts/draft': {
      GET: signedIn(function (userId, req) { return { draft: drafts.read(userId, http.query(req, 'id')) }; }),
      DELETE: signedIn(function (userId, req) { return drafts.remove(userId, http.query(req, 'id')); })
    },
    '/api/drafts/versions': {
      GET: signedIn(function (userId, req) { return { versions: drafts.versions(userId, http.query(req, 'id')) }; }),
      DELETE: signedIn(function (userId, req) { return drafts.clearHistory(userId, http.query(req, 'id')); })
    },
    '/api/drafts/version': {
      GET: signedIn(function (userId, req) { return { version: drafts.version(userId, http.query(req, 'id'), http.query(req, 'version')) }; }),
      DELETE: signedIn(function (userId, req) { return drafts.removeVersion(userId, http.query(req, 'id'), http.query(req, 'version')); })
    },
    '/api/settings/history': {
      GET: signedIn(function (userId) { return drafts.retention(userId); }),
      PUT: signedIn(async function (userId, req) {
        var body = http.fields(await http.readJson(req, SETTINGS_LIMIT), BODIES.history, 'bad_retention');
        return drafts.setRetention(userId, body.retentionDays);
      })
    }
  };
}

module.exports = { draftsRoutes: draftsRoutes, BODIES: BODIES };
