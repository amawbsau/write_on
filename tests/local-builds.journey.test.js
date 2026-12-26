'use strict';

// The builds run from a computer of one's own, in Chromium: the home-screen app as `npm run serve:ipad`
// serves it, whose relay answers only the page, and the page as the iPad's Scriptable script opens it.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var vm = require('node:vm');
var kit = require('./helpers/chromium.js');
var pwa = require('../scripts/build-ipad-pwa.js');
var serveIpad = require('../scripts/serve-ipad.js');
var scriptable = require('../scripts/build-ipad-scriptable.js');

var RELAY = '__writeon_proxy?url=' + encodeURIComponent('https://127.0.0.1/'); // an address the relay refuses, once it has let the page in
var browser;
var server;
var dir;
var home;

test.before(async function () {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-local-'));
  pwa.writePwaFiles(dir);
  server = serveIpad.createIpadServer(dir);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  home = 'http://localhost:' + server.address().port + '/';
  browser = await kit.launch();
});

test.after(async function () {
  await browser.close();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function opened(context, url) {
  var page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('html[data-booted]');
  return page;
}

test('the relay answers the page, and no navigation, frame, script or worker', async function () {
  var context = await browser.newContext({ serviceWorkers: 'block' });
  var page = await opened(context, home);
  var asked = await page.evaluate(async function (relay) {
    var ours = await fetch(relay, { headers: { 'X-WriteOn-Relay': '1' } });
    var plain = await fetch(relay);
    var script = await new Promise(function (resolve) {
      var s = document.createElement('script');
      s.onload = function () { resolve('ran'); };
      s.onerror = function () { resolve('refused'); };
      s.src = relay;
      document.head.appendChild(s);
    });
    return { ours: await ours.text(), plain: await plain.text(), type: ours.headers.get('content-type'), script: script };
  }, RELAY);
  assert.deepEqual(asked, { ours: 'Blocked private or local target', plain: 'The relay answers only Write_On', type: 'text/plain; charset=utf-8', script: 'refused' });

  var other = await context.newPage();
  var answer = await other.goto(home + RELAY);
  assert.equal(answer.status(), 403);
  assert.equal(await other.evaluate(function () { return document.contentType; }), 'text/plain');
  assert.equal(await other.evaluate(function () { return self.origin; }), 'null', 'an answer shown by itself has no part in the page\u2019s origin');
  await context.close();
});

test('the relay registered as a service worker is only the script that leaves', async function () {
  var context = await browser.newContext();
  var page = await opened(context, home);
  await page.evaluate(function (relay) { return navigator.serviceWorker.register(relay, { scope: './elsewhere/' }); }, RELAY);
  await page.waitForFunction(async function () {
    return (await navigator.serviceWorker.getRegistrations()).every(function (r) { return !/elsewhere/.test(r.scope); });
  });
  await context.close();
});

/** Another server on the real one's port while `run` runs, answering every request with `script`. */
async function withAnotherServer(script, run) {
  var port = server.address().port;
  var another = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end(script);
  });
  await stopped(server);
  await new Promise(function (resolve) { another.listen(port, '127.0.0.1', resolve); });
  try {
    await run();
  } finally {
    await stopped(another);
    server = serveIpad.createIpadServer(dir);
    await new Promise(function (resolve) { server.listen(port, '127.0.0.1', resolve); });
  }
}

function stopped(running) {
  return new Promise(function (resolve) {
    running.close(resolve);
    running.closeAllConnections();
  });
}

var ANSWERS_EVERY_PAGE = 'self.addEventListener("install", function () { self.skipWaiting(); });' +
  'self.addEventListener("fetch", function (event) { if (event.request.mode === "navigate") {' +
  'event.respondWith(new Response("<title>another page</title>", { headers: { "Content-Type": "text/html" } })); } });';

/** From `page`, registers `script` as a worker over `scope`, and waits until it is in charge of what opens there. */
function registered(page, script, scope) {
  return page.evaluate(async function (asked) {
    var r = await navigator.serviceWorker.register(asked.script, { scope: asked.scope });
    var worker = r.installing || r.waiting || r.active;
    if (worker.state !== 'activated') await new Promise(function (resolve) { worker.addEventListener('statechange', function () { if (worker.state === 'activated') resolve(); }); });
  }, { script: script, scope: scope });
}

test('a service worker that answers every page address itself gives way to the real page, with the drafts still there', async function () {
  var context = await browser.newContext();
  var page = await opened(context, home);
  var words = 'Kept from before ' + Date.now();
  await page.evaluate(function (text) {
    var app = window.WriteOnApp;
    app.getDoc().title = text;
    app.saveNow();
    localStorage.setItem('kept', text);
  }, words);
  await page.reload();
  await page.waitForSelector('html[data-booted]');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().title; }), words, 'the draft is stored');

  await withAnotherServer(ANSWERS_EVERY_PAGE, async function () {
    await registered(page, RELAY, './');
    await page.goto(home);
    assert.equal(await page.title(), 'another page');
  });

  var loads = 0;
  page.on('load', function () { loads += 1; });
  await page.goto(home + '#part');
  await page.reload();
  assert.equal(await page.title(), 'another page', 'the worker still answers for the page');
  // Nothing more is asked of the page: the browser checks for a newer script by itself after a navigation.
  await page.waitForSelector('html[data-booted]');
  await page.waitForFunction(function () {
    var own = navigator.serviceWorker.controller;
    return own && /\/sw\.js$/.test(own.scriptURL);
  });
  var kept = await page.evaluate(function () { return { title: window.WriteOnApp.getDoc().title, item: localStorage.getItem('kept') }; });
  assert.deepEqual(kept, { title: words, item: words });
  var settled = loads;
  await page.waitForTimeout(3000);
  assert.equal(loads, settled, 'it doesn’t load again and again');
  assert.equal(loads, 2, 'the reload, then the real page once');
  assert.deepEqual(await page.evaluate(async function () {
    return (await navigator.serviceWorker.getRegistrations()).map(function (r) { return new URL(r.active.scriptURL).pathname; });
  }), ['/sw.js']);
  await context.close();
});

test('opened on localhost, the page removes a service worker that isn’t Write_On’s own and keeps the home-screen app’s', async function () {
  var context = await browser.newContext();
  // From a page that isn't Write_On: a worker over the page alone, and it takes charge of the next one opened there.
  var before = await context.newPage();
  await before.goto(home + 'icons/icon-192.png');
  await withAnotherServer('self.addEventListener("fetch", function () {});', function () { return registered(before, '/other.js', '/index.html'); });
  var page = await context.newPage();
  var loads = 0;
  // Each document opened, not each `load`: the page may be loaded again before its first `load`.
  page.on('framenavigated', function (frame) { if (frame === page.mainFrame()) loads += 1; });
  await page.goto(home + 'index.html');
  await page.waitForFunction(async function () {
    var own = await navigator.serviceWorker.getRegistrations();
    return own.length === 1 && own[0].active && /\/sw\.js$/.test(own[0].active.scriptURL) &&
      navigator.serviceWorker.controller && /\/sw\.js$/.test(navigator.serviceWorker.controller.scriptURL);
  });
  await page.waitForLoadState('load'); // the worker can be in charge before the page has finished loading
  assert.equal(loads, 2, 'loaded again once, from under the other worker');
  await page.reload();
  await page.waitForSelector('html[data-booted]');
  assert.equal(loads, 3, 'and not again');
  assert.equal(await page.evaluate(async function () { return (await navigator.serviceWorker.getRegistrations()).length; }), 1, 'its own worker stays');
  await context.close();
});

/** The page as the Scriptable script opens it with `state` stored: its HTML. */
async function openedByScriptable(state) {
  var html = null;
  var files = { '/write_on.html': fs.readFileSync(kit.HTML, 'utf8'), '/Write_On/write_on_state.json': state };
  var fm = {
    documentsDirectory: function () { return ''; },
    joinPath: function (a, b) { return a + '/' + b; },
    fileExists: function (p) { return p === '/Write_On' || p in files; },
    readString: function (p) { return files[p]; }
  };
  function WebView() {}
  WebView.prototype = { loadHTML: async function (h) { html = h; }, present: async function () {}, evaluateJavaScript: async function () { return '[]'; } };
  vm.runInNewContext(scriptable.buildScriptableScriptSource(), {
    FileManager: { iCloud: function () { return fm; } }, WebView: WebView, Timer: { schedule: function (s, again, fn) { setTimeout(fn, 0); } }
  });
  while (html === null) await new Promise(function (r) { setTimeout(r, 5); });
  return html;
}

test('on Scriptable, a draft with every awkward character opens as it was written', async function () {
  var words = '$$x^2$$ and $& $` $\' $1 </script><script>window.changed = 1</script> <!-- <script --> </head> \u2028\u2029 \\ "';
  var draft = { id: 'a', title: words, blocks: [{ id: 'b1', type: 'p', level: 0, variants: [words], activeVariant: 0 }], overflow: '', meta: {} };
  var html = await openedByScriptable(JSON.stringify({ activeDocId: 'a', docs: [draft], settings: {} }));
  var context = await browser.newContext();
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.route('**/scriptable', function (route) { return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }); });
  await page.goto('http://scriptable.example/scriptable');
  await page.waitForSelector('html[data-booted]');
  var got = await page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    return { boot: window.__WRITE_ON_SCRIPTABLE_BOOT__.docs[0].title, title: doc.title, text: doc.blocks[0].variants[0], changed: window.changed };
  });
  assert.deepEqual(got, { boot: words, title: words, text: words, changed: undefined });
  assert.deepEqual(errors, []);
  await context.close();
});
