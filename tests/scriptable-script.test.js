'use strict';

// The iPad's Scriptable script (scripts/build-ipad-scriptable.js), run with stand-ins for Scriptable's
// own objects: it never opens Write_On without the drafts it couldn't read, since the first save would
// then write over them (stream #188, failed-reads; ADR 0080).
var test = require('node:test');
var assert = require('node:assert/strict');
var vm = require('node:vm');
var script = require('../scripts/build-ipad-scriptable.js').buildScriptableScriptSource();

/** Run it with `state` as write_on_state.json (undefined: no such file); `answers` are the taps on its alerts. */
async function run(state, answers, download) {
  var seen = { opened: null, alerts: [], writes: 0 };
  var files = { '/write_on.html': '<head></head>' };
  if (state !== undefined) files['/Write_On/write_on_state.json'] = state;
  var fm = {
    documentsDirectory: function () { return ''; },
    joinPath: function (a, b) { return a + '/' + b; },
    fileExists: function (p) { return p === '/Write_On' || p in files; },
    readString: function (p) { return files[p]; },
    writeString: function () { seen.writes += 1; },
    isFileStoredIniCloud: function () { return true; },
    downloadFileFromiCloud: async function (p) { if (/state/.test(p) && download) download(files); }
  };
  function Alert() { seen.alerts.push(this); }
  Alert.prototype = { addAction: function () {}, addCancelAction: function () {}, presentAlert: async function () { return answers.shift(); } };
  function WebView() {}
  WebView.prototype = {
    loadHTML: async function (html) { seen.opened = html; },
    present: function () { return Promise.resolve(); },
    evaluateJavaScript: async function () { return '[]'; }
  };
  await vm.runInNewContext(script, {
    FileManager: { iCloud: function () { return fm; } }, Alert: Alert, WebView: WebView,
    Timer: { schedule: function (s, again, fn) { setTimeout(fn, 0); } }
  });
  await new Promise(function (r) { setTimeout(r, 30); });
  return seen;
}

test('with its drafts read, or with none stored, Write_On opens', async function () {
  var seen = await run('{"docs":[{"id":"a"}]}', []);
  assert.match(seen.opened, /__WRITE_ON_SCRIPTABLE_BOOT__ = \{"docs":\[\{"id":"a"\}\]\}/);
  assert.match((await run(undefined, [])).opened, /__WRITE_ON_SCRIPTABLE_BOOT__ = null/);
  assert.equal(seen.alerts.length, 0);
});

test('drafts that can’t be read: it says so and doesn’t open, so nothing is saved over them', async function () {
  for (var state of ['{"docs":[{"i', '', 'null']) {
    var seen = await run(state, [-1]);
    assert.equal(seen.opened, null);
    assert.equal(seen.writes, 0);
    assert.equal(seen.alerts[0].title, 'Your drafts couldn’t be read');
  }
});

test('a download that fails once: Try again opens with the drafts', async function () {
  var tries = 0;
  var seen = await run('{"docs":[{"id":"a"}]}', [0], function () {
    tries += 1;
    if (tries === 1) throw new Error('offline');
  });
  assert.equal(seen.alerts.length, 1);
  assert.match(seen.opened, /"id":"a"/);
});
