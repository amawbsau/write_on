'use strict';

// The iPad's Scriptable script (scripts/build-ipad-scriptable.js), run with stand-ins for Scriptable's
// own objects: it never opens drafti.ng without the drafts it couldn't read, since the first save would
// then write over them (stream #188, failed-reads; ADR 0080).
var test = require('node:test');
var assert = require('node:assert/strict');
var vm = require('node:vm');
var build = require('../scripts/build-ipad-scriptable.js');
var ipcGuard = require('../electron/ipc-guard.js');
var script = build.buildScriptableScriptSource();

/** Every character that means something to HTML, to a script or to String.replace. */
var AWKWARD = '$$x^2$$ $& $` $\' $1 $<n> </script><script>1</script> <!-- <script --> </head> \u2028\u2029 \\ " \' \u0000 \ud83d\ude00 \\u003c &lt;';

/**
 * Run it with `state` as write_on_state.json (undefined: no such file); `answers` are the taps on its alerts.
 * `asked` is what the page asks of its bridge once open: seen.answered has each answer, as the page reads it.
 */
async function run(state, answers, download, asked) {
  var seen = { opened: null, alerts: [], writes: 0, written: [], requests: [], links: [], answered: [] };
  var files = { '/write_on.html': '<head></head>' };
  if (state !== undefined) files['/Write_On/write_on_state.json'] = state;
  var fm = {
    documentsDirectory: function () { return ''; },
    joinPath: function (a, b) { return a + '/' + b; },
    fileExists: function (p) { return p === '/Write_On' || p in files; },
    readString: function (p) { return files[p]; },
    writeString: function (p, text) { seen.writes += 1; seen.written.push([p, text]); },
    temporaryDirectory: function () { return '/tmp'; },
    isFileStoredIniCloud: function () { return true; },
    downloadFileFromiCloud: async function (p) { if (/state/.test(p) && download) download(files); }
  };
  function Alert() { seen.alerts.push(this); }
  Alert.prototype = { addAction: function () {}, addCancelAction: function () {}, presentAlert: async function () { return answers.shift(); } };
  function WebView() {}
  WebView.prototype = {
    loadHTML: async function (html) { seen.opened = html; },
    present: function () { return asked ? new Promise(function (r) { setTimeout(r, 20); }) : Promise.resolve(); },
    evaluateJavaScript: async function (code) {
      if (code.indexOf('window.__woScriptableResolve(') === 0) {
        assert.doesNotMatch(code, /[<\u2028\u2029]/);
        vm.runInNewContext(code, { window: { __woScriptableResolve: function (id, ok, json) { seen.answered.push([id, ok, JSON.parse(json)]); } } });
        return null;
      }
      return JSON.stringify((asked || []).splice(0));
    }
  };
  function Request(url) { this.url = url; seen.requests.push(this); }
  Request.prototype.loadString = async function () {
    if (/moved/.test(this.url)) assert.equal(this.onRedirect({ url: 'https://elsewhere.example/' }), null);
    this.response = { statusCode: 200, headers: {} }; return AWKWARD; };
  await vm.runInNewContext(script, {
    FileManager: { iCloud: function () { return fm; } }, Alert: Alert, WebView: WebView, Request: Request,
    Safari: { open: function (url) { seen.links.push(url); } }, ShareSheet: { present: async function () {} },
    Timer: { schedule: function (s, again, fn) { setTimeout(fn, 0); } }
  });
  await new Promise(function (r) { setTimeout(r, 30); });
  return seen;
}

test('with its drafts read, or with none stored, drafti.ng opens', async function () {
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

/** The page's boot state, as the script put in the page at `html` leaves it. */
function booted(html) {
  var page = { window: {} };
  vm.runInNewContext(/<script>([^]*?)<\/script>/.exec(html)[1], page);
  return page.window.__WRITE_ON_SCRIPTABLE_BOOT__;
}

test('a draft with every awkward character comes back byte for byte, and changes nothing else in the page', async function () {
  var state = JSON.stringify({ docs: [{ id: 'a', title: AWKWARD, blocks: [{ variants: [AWKWARD] }] }] });
  var html = (await run(state, [])).opened;
  assert.equal(JSON.stringify(booted(html)), state);
  assert.match(html, /^<head><script>[^]*<\/script>\n<\/head>$/, 'the page around it is as it was');
  assert.equal(html.split('</').length - 1, 2, 'one closing script tag and one closing head tag');
});

function fetchOf(url) { return { id: 'f', type: 'httpRequest', payload: { url: url } }; }

test('the page\u2019s requests go only where the desktop app would send them, follow no redirect, and come back as they were', async function () {
  var refusedUrls = ['http://blog.example/', 'https://a:b@blog.example/', 'https://169.254.169.254/', 'https://metadata.google.internal/', 'https://metadata/', 'file:///x', ''];
  refusedUrls.forEach(function (url) { assert.equal(ipcGuard.checkFetchUrl(url).ok, false, url); });
  // Spellings of the same addresses that a URL parser would have put right first.
  refusedUrls.push('https://2852039166/', 'https://0xa9fea9fe/', 'https://0251.0376.0251.0376/', 'https://169.254.43518/', 'https://METADATA./', 'https://169\u3002254.169.254/',
    'https://\uff11\uff16\uff19.254.169.254/', 'https://%3169.254.169.254/', 'https://[::ffff:169.254.169.254]/', 'https:\\\\169.254.169.254/', 'https://a\\@169.254.169.254/', 'https://169.254.169.254:443/x');
  var seen = await run(undefined, [], null, refusedUrls.map(fetchOf));
  assert.deepEqual(seen.answered.map(function (a) { return a[1]; }), refusedUrls.map(function () { return false; }));
  assert.equal(seen.requests.length, 0);

  var allowed = ['https://blog.example/ghost/?a=@b', 'https://blog.example:8443', 'https://192.168.1.5/ghost', 'https://b\u00fccher.example/', 'https://4ever.example/', 'HTTPS://api.linkedin.com/v2/userinfo'];
  allowed.forEach(function (url) { assert.equal(ipcGuard.checkFetchUrl(url).ok, true, url); });
  seen = await run(undefined, [], null, allowed.map(fetchOf));
  assert.deepEqual(seen.requests.map(function (r) { return r.url; }), allowed);
  seen.answered.forEach(function (a) { assert.equal(a[2].text, AWKWARD); });
  seen = await run(undefined, [], null, [fetchOf('https://blog.example/moved')]);
  assert.deepEqual(seen.answered[0].slice(1), [false, { message: 'A redirect is not followed.' }], 'even if Scriptable followed it');
});

test('only a web or mail link opens, and an export stays in the temporary folder', async function () {
  var open = function (url) { return { id: 'o', type: 'openExternal', payload: { url: url } }; };
  var seen = await run(undefined, [], null, [open('https://a.example/'), open('mailto:a@b.example'), open('shortcuts://run'), open('javascript:1'),
    { id: 'e', type: 'exportFile', payload: { defaultName: '../../Documents/x.md', content: 'x' } }]);
  assert.deepEqual(seen.links, ['https://a.example/', 'mailto:a@b.example']);
  assert.deepEqual(seen.answered.map(function (a) { return a[1]; }), [true, true, false, false, true]);
  assert.deepEqual(seen.written, [['/tmp/..-..-Documents-x.md', 'x']]);
});
