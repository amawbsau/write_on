'use strict';

// The Goals & habits API (issue #23, W12a; docs/adr/0017). Both routes need a session and act only
// on the signed-in person's own goals (goals.js). A change is limited per person. Changes have
// passed app.js's CSRF check. The body holds `goals` and nothing else.
//
//   GET /api/settings/goals              -> { goals, updatedAt }   both null when none is kept
//   PUT /api/settings/goals  { goals }   -> { goals, updatedAt }
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 4096;

function goalsRoutes(options) {
  var goals = options.goals;
  var sessions = options.sessions;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  return {
    '/api/settings/goals': {
      GET: function (req) { return { json: goals.read(who(req)) }; },
      PUT: async function (req) {
        var userId = who(req);
        var wait = options.limit.take(userId);
        if (wait) throw new HttpError(429, 'too_many_requests', wait);
        var body = await http.readJson(req, BODY_LIMIT);
        if (Object.keys(body).join() !== 'goals') throw new HttpError(400, 'bad_goals');
        return { json: goals.save(userId, body.goals) };
      }
    }
  };
}

module.exports = { goalsRoutes: goalsRoutes };
