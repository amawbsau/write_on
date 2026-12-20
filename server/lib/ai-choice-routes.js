'use strict';

// The AI choice API (issue #23, W11; docs/adr/0016). Both routes need a session and act only on
// the signed-in person's own choice (ai-choice.js). A change is limited per person. Changes have
// passed app.js's CSRF check. Never a key: the body holds only `provider` and `model`.
//
//   GET /api/settings/ai                       -> { provider, model, updatedAt }   all null when none is kept
//   PUT /api/settings/ai  { provider, model }  -> { provider, model, updatedAt }
var http = require('./http.js');

var BODY_LIMIT = 1024;

function aiChoiceRoutes(options) {
  var aiChoice = options.aiChoice;
  var sessions = options.sessions;

  return {
    '/api/settings/ai': {
      GET: function (req) { return { json: aiChoice.read(http.signedIn(sessions, req).id) }; },
      PUT: async function (req) {
        var userId = http.signedIn(sessions, req).id;
        http.limited(options.limit, userId);
        return { json: aiChoice.save(userId, await http.readJson(req, BODY_LIMIT)) };
      }
    }
  };
}

module.exports = { aiChoiceRoutes: aiChoiceRoutes };
