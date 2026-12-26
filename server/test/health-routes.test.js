'use strict';

// GET /api/health/backup (server/lib/health-routes.js, docs/adr/0083): a monitor learns from the
// status alone that no good backup was made lately, and a stranger learns no more than that.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var healthRoutes = require('../lib/health-routes.js').healthRoutes;
var backupProgram = require('../backup.js');
var h = require('./helpers/server.js');

test('it answers 503 until there is a good backup, 200 for 26 hours after one, then 503 again', async function () {
  var s = await h.server({ env: { WRITE_ON_BACKUP_DIR: path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'write-on-health-')), 'b') } });
  try {
    var late = await h.call(s, 'GET', '/api/health/backup');
    assert.deepEqual([late.status, late.json], [503, { status: 'late', backup: 'none in the last 26 hours' }]);
    var made = Date.now();
    backupProgram.run(Object.assign({ WRITE_ON_BACKUP_KEYS: h.newKey('b1') }, s.env), function () {}, new Date(made));
    var good = await h.call(s, 'GET', '/api/health/backup');
    assert.deepEqual([good.status, good.json], [200, { status: 'ok', backup: 'in the last 26 hours' }]);
    var at = function (hours) { return healthRoutes({ dir: s.env.WRITE_ON_BACKUP_DIR, clock: function () { return made + hours * 3600000; } })['/api/health/backup'].GET(); };
    assert.equal(at(25.9).status, undefined);
    assert.equal(at(26.1).status, 503);
    assert.deepEqual(Object.keys((await h.call(s, 'GET', '/api/health')).json), ['status', 'version'], 'the server\'s own health doesn\'t depend on backups');
  } finally { await s.running.close(); }
});
