'use strict';

// The Goals & habits API (issue #23, W12a; docs/adr/0017). Both routes need a session and act only
// on the signed-in person's own goals (goals.js). A change is limited per person. Changes have
// passed app.js's CSRF check. The body holds `goals` and nothing else.
//
//   GET /api/settings/goals              -> { goals, updatedAt }   both null when none is kept
//   PUT /api/settings/goals  { goals }   -> { goals, updatedAt }
var http = require('./http.js');

var BODY_LIMIT = 4096;
// The body's one field.
var BODIES = { goals: { required: ['goals'] } };

function goalsRoutes(options) {
  var goals = options.goals;
  var sessions = options.sessions;

  return {
    '/api/settings/goals': {
      GET: function (req) { return { json: goals.read(http.signedIn(sessions, req).id) }; },
      PUT: async function (req) {
        var userId = http.signedIn(sessions, req).id;
        http.limited(options.limit, userId);
        var body = await http.readJson(req, BODY_LIMIT);
        return { json: goals.save(userId, http.fields(body, BODIES.goals, 'bad_goals').goals) };
      }
    }
  };
}

module.exports = { goalsRoutes: goalsRoutes, BODIES: BODIES };
