'use strict';

// The AI choice API (issue #23, W11; docs/adr/0016). Both routes need a session and act only on
// the signed-in person's own choice (ai-choice.js). A change is limited per person. Changes have
// passed app.js's CSRF check. Never a key: the body holds only `provider` and `model`.
//
//   GET /api/settings/ai                       -> { provider, model, updatedAt }   all null when none is kept
//   PUT /api/settings/ai  { provider, model }  -> { provider, model, updatedAt }
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 1024;

function aiChoiceRoutes(options) {
  var aiChoice = options.aiChoice;
  var sessions = options.sessions;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  return {
    '/api/settings/ai': {
      GET: function (req) { return { json: aiChoice.read(who(req)) }; },
      PUT: async function (req) {
        var userId = who(req);
        var wait = options.limit.take(userId);
        if (wait) throw new HttpError(429, 'too_many_requests', wait);
        return { json: aiChoice.save(userId, await http.readJson(req, BODY_LIMIT)) };
      }
    }
  };
}

module.exports = { aiChoiceRoutes: aiChoiceRoutes };
