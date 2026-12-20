'use strict';

// The writing log API (issue #23, W12b; docs/adr/0017). Both routes need a session and act only on
// the signed-in person's own logs (writing-logs.js). A change is limited per person. Changes have
// passed app.js's CSRF check. The body holds `device` and `log` and nothing else.
//
//   GET /api/writing-log                   -> { devices: [{ device, log, updatedAt }] }
//   PUT /api/writing-log  { device, log }  -> { device, log, updatedAt }   that device's log replaced
var http = require('./http.js');

var BODY_LIMIT = 1024 * 1024;
// The body's two fields.
var BODIES = { log: { required: ['device', 'log'] } };

function writingLogsRoutes(options) {
  var logs = options.writingLogs;
  var sessions = options.sessions;

  return {
    '/api/writing-log': {
      GET: function (req) { return { json: logs.read(http.signedIn(sessions, req).id) }; },
      PUT: async function (req) {
        var userId = http.signedIn(sessions, req).id;
        http.limited(options.limit, userId);
        var body = await http.readJson(req, BODY_LIMIT);
        http.fields(body, BODIES.log, 'bad_log');
        return { json: logs.save(userId, body.device, body.log) };
      }
    }
  };
}

module.exports = { writingLogsRoutes: writingLogsRoutes, BODIES: BODIES };
