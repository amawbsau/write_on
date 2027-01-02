'use strict';

// The page runs its own script and no other, in real Chromium (docs/adr/0084, decision 5): in every shape
// people are given, and on the hosted app, whose header works the hash out from the page it serves. There
// a page and its policy must stay a pair: through an upgrade, and for a copy the browser kept.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');
var securityHeaders = require('../server/lib/headers.js').securityHeaders;
var startServer = require('../server/main.js').start;

var DRAWING = path.resolve(__dirname, '..', 'drawing');
var browser;
var dir;

test.before(async function () {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-hash-'));
  browser = await kit.launch();
});

test.after(async function () {
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function listening(server, port) {
  return new Promise(function (resolve) { server.listen(port || 0, '127.0.0.1', function () { resolve(server.address().port); }); });
}

function stopped(server) {
  return new Promise(function (resolve) { server.close(resolve); server.closeAllConnections(); });
}

function booted(page) { return page.waitForSelector('html[data-booted]'); }

/** Script put into the open page in the ways markup can hold it: what ran, and what the policy refused. */
function tryOthers(page) {
  return page.evaluate(async function () {
    var refused = [];
    window.ran = [];
    document.addEventListener('securitypolicyviolation', function (ev) { refused.push(ev.effectiveDirective); });
    var script = document.createElement('script');
    script.textContent = 'window.ran.push("element")';
    document.body.appendChild(script);
    var holder = document.createElement('div');
    holder.innerHTML = '<button onclick="window.ran.push(\'attribute\')"></button><a href="javascript:window.ran.push(\'address\')"></a>';
    document.body.appendChild(holder);
    holder.firstChild.click();
    holder.lastChild.click();
    await new Promise(function (resolve) { setTimeout(resolve, 300); });
    holder.remove();
    return { ran: window.ran, refused: Array.from(new Set(refused)).sort() };
  });
}

/** The drawing bundle beside the page, asked for as the page asks for it. */
function loadsBundle(page) {
  return page.evaluate(function () {
    return new Promise(function (resolve) {
      var script = document.createElement('script');
      script.onload = function () { resolve(Boolean(window.WriteOnDrawing)); };
      script.onerror = function () { resolve(false); };
      script.src = 'drawing/write-on-drawing.js';
      document.head.appendChild(script);
    });
  });
}

async function runsOnlyItsOwn(url) {
  var context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    var page = await context.newPage();
    await page.goto(url);
    await booted(page);
    assert.equal(await loadsBundle(page), true, 'the drawing bundle beside it still loads');
    assert.deepEqual(await tryOthers(page), { ran: [], refused: ['script-src-attr', 'script-src-elem'] });
    kit.expectRefusals();
  } finally {
    await context.close();
  }
}

test('opened as a file', function () {
  var folder = path.join(dir, 'file');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'write_on.html'), kit.SHIPPED);
  fs.cpSync(DRAWING, path.join(folder, 'drawing'), { recursive: true });
  return runsOnlyItsOwn(pathToFileURL(path.join(folder, 'write_on.html')).href);
});

test('a copy whose script was edited by hand starts once its policy says so', async function () {
  var edited = kit.SHIPPED.replace('<script>', '<script>window.edited = true;');
  var context = await browser.newContext();
  var page = await context.newPage();
  await page.setContent(edited);
  assert.equal(await page.evaluate(function () { return window.edited; }), undefined);
  kit.expectRefusals();
  page = await context.newPage(); // a document keeps the policy it had, whatever is written into it
  await page.setContent(edited.replace(/'sha256-[^'…]+'/, "'unsafe-inline'"));
  await booted(page);
  assert.equal(await page.evaluate(function () { return window.edited; }), true);
  await context.close();
});

/** The committed page with a script that says which version it is. */
function version(n) {
  return fs.readFileSync(kit.HTML, 'utf8').replace('<script>', '<script>window.pageVersion = ' + n + ';');
}

function shownVersion(page) { return page.evaluate(function () { return window.pageVersion; }); }

test('the hosted app: a page and its policy stay a pair through upgrades, and for the copy a browser kept', async function () {
  var file = path.join(dir, 'served.html');
  var port = await kit.freePort();
  var home = 'http://localhost:' + port + '/';
  var data = path.join(dir, 'data');
  fs.mkdirSync(data);
  var answers = [];
  var log = { info: function (msg, f) { if (msg === 'request' && f.path === '/') answers.push(f.status); }, error: function () {} };
  function start() {
    return startServer({ PORT: String(port), WRITE_ON_ORIGIN: 'http://localhost:' + port, WRITE_ON_DATA_DIR: data, WRITE_ON_PAGE: file }, { log: log });
  }
  fs.writeFileSync(file, version(1));
  var context = await browser.newContext();
  var page = await context.newPage();

  /** Opens the app: the version that started, and how the server answered. */
  async function open() {
    answers.length = 0;
    await page.goto(home);
    await booted(page);
    return [await shownVersion(page), answers.slice()];
  }

  // As it was served before the hash: the same page, kept by the browser with the header that allowed any script.
  var body = Buffer.from(version(1));
  var before = http.createServer(function (req, res) {
    if (req.url !== '/') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, Object.assign(securityHeaders(home), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache',
      ETag: '"' + crypto.createHash('sha256').update(body).digest('base64') + '"' }));
    res.end(body);
  });
  await listening(before, port);
  await open();
  assert.deepEqual((await tryOthers(page)).refused, [], 'any script ran');
  await stopped(before);

  var running = await start();
  try {
    assert.deepEqual(await open(), [1, [304]], 'the kept copy starts');
    assert.deepEqual((await tryOthers(page)).ran, [], 'under the policy that came with the 304');
    kit.expectRefusals();

    fs.writeFileSync(file, version(2));
    assert.deepEqual(await open(), [1, [304]], 'the file changed under a running server: it serves what it started with');
    await page.goto(home + 'api/health');
    await running.close();
    running = await start();
    await page.goBack();
    await booted(page);
    assert.ok([1, 2].includes(await shownVersion(page)), 'gone back to, the page starts, whichever copy the browser shows');
    await page.goto(home + 'api/health');

    assert.deepEqual(await open(), [2, [200]], 'after the restart, the new page');
    assert.deepEqual((await tryOthers(page)).ran, []);
    kit.expectRefusals();
    assert.deepEqual(await open(), [2, [304]], 'and then the copy kept of it');
  } finally {
    await running.close();
    await context.close();
  }
});

test('the hosted app: the page and the drawing bundle arrive as Brotli, and the app starts from them', async function () {
  var port = await kit.freePort();
  var data = path.join(dir, 'brotli');
  fs.mkdirSync(data);
  var asked = [];
  var log = { info: function (msg, f) { if (msg === 'request' && f.path === '/') asked.push(f.status); }, error: function () {} };
  var running = await startServer({ PORT: String(port), WRITE_ON_ORIGIN: 'http://localhost:' + port, WRITE_ON_DATA_DIR: data, WRITE_ON_PAGE: kit.HTML }, { log: log });
  var context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    assert.equal(await running.compressed, true);
    var page = await context.newPage();
    var first = await page.goto('http://localhost:' + port + '/');
    await booted(page);
    assert.equal(await first.headerValue('content-encoding'), 'br');
    assert.ok((await first.body()).equals(fs.readFileSync(kit.HTML)), 'what the browser read is the committed page');
    var bundle = page.waitForResponse(/write-on-drawing\.js$/);
    assert.equal(await loadsBundle(page), true);
    assert.equal(await (await bundle).headerValue('content-encoding'), 'br');
    asked.length = 0;
    await page.reload();
    await booted(page);
    assert.deepEqual(asked, [304], 'and the copy it kept is still good');
  } finally {
    await context.close();
    await running.close();
  }
});
