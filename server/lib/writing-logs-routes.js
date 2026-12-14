'use strict';

// The writing log API (issue #23, W12b; docs/adr/0017). Both routes need a session and act only on
// the signed-in person's own logs (writing-logs.js). A change is limited per person. Changes have
// passed app.js's CSRF check. The body holds `device` and `log` and nothing else.
//
//   GET /api/writing-log                   -> { devices: [{ device, log, updatedAt }] }
//   PUT /api/writing-log  { device, log }  -> { device, log, updatedAt }   that device's log replaced
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 1024 * 1024;

function writingLogsRoutes(options) {
  var logs = options.writingLogs;
  var sessions = options.sessions;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  return {
    '/api/writing-log': {
      GET: function (req) { return { json: logs.read(who(req)) }; },
      PUT: async function (req) {
        var userId = who(req);
        var wait = options.limit.take(userId);
        if (wait) throw new HttpError(429, 'too_many_requests', wait);
        var body = await http.readJson(req, BODY_LIMIT);
        if (Object.keys(body).sort().join() !== 'device,log') throw new HttpError(400, 'bad_log');
        return { json: logs.save(userId, body.device, body.log) };
      }
    }
  };
}

module.exports = { writingLogsRoutes: writingLogsRoutes };
