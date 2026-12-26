'use strict';

// GET /api/health/backup, for a monitor (docs/adr/0083; deploy/RUNBOOK.md, "Hearing about a
// failure"): 200 while a good backup was made in the last BACKUP_HOURS, else 503, so a monitor
// that reads only the status notices. A backup has its name only once it has been checked
// (backup.js), so the newest name is the last good one. Anyone may ask, so it says only whether
// there is one that recent; when, how large and how many is for `deploy.sh status`, on the server.
var newest = require('./backup.js').newest;

// A night, and two hours for a slow one: as `stale_hours` in deploy/deploy.sh.
var BACKUP_HOURS = 26;

function healthRoutes(options) {
  var clock = options.clock || Date.now;
  return {
    '/api/health/backup': {
      GET: function () {
        var at = newest(options.dir);
        var good = at !== null && clock() - at < BACKUP_HOURS * 3600000;
        return good ? { json: { status: 'ok', backup: 'in the last ' + BACKUP_HOURS + ' hours' } }
          : { status: 503, json: { status: 'late', backup: 'none in the last ' + BACKUP_HOURS + ' hours' } };
      }
    }
  };
}

module.exports = { healthRoutes: healthRoutes };
