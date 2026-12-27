'use strict';

// One kit for every Chromium journey: a browser, a server for the page, and cleanup, registered
// with node:test so a journey is its flow plus one require.
//
//   var app = require('./helpers/chromium.js').staticPage();
//   ... app.browser.newContext(), app.baseUrl ...
//
// staticPage() serves write_on.html as it ships, its script allowed by hash (ADR 0084), on a free local port (extra routes by
// options.routes: { '/elsewhere': html }). hostedApp() runs the real server (server/main.js)
// on a free port with a data directory of its own. Both open on the sample draft, in Review
// (tests/helpers/sample-first.js), unless asked for a real first launch.

var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var net = require('node:net');
var os = require('node:os');
var path = require('node:path');
var chromium = require('playwright').chromium;
var sampleFirst = require('./sample-first.js').sampleFirst;

var byHash = require('../../scripts/page-policy.js').byHash;

var HTML = path.resolve(__dirname, '..', '..', 'write_on.html');
var SHIPPED = byHash(fs.readFileSync(HTML, 'utf8'));

// What a page's policy refused in any journey (docs/adr/0084): the app asks for nothing its policy
// refuses, so this stays empty.
var refused = [];

function noteRefusals(context) {
  context.on('console', function (msg) {
    if (/Content Security Policy/i.test(msg.text())) refused.push(msg.text());
  });
  return context;
}

test.after(function () {
  assert.deepEqual(refused, [], 'nothing was refused by a page’s Content Security Policy');
});

/** The browser, with every context it makes watched for what its pages' policies refuse. */
async function launch() {
  var browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
  var newContext = browser.newContext.bind(browser);
  browser.newContext = function (options) { return newContext(options).then(noteRefusals); };
  return browser;
}

/** A port nothing is listening on. */
function freePort() {
  return new Promise(function (resolve) {
    var probe = net.createServer();
    probe.listen(0, '127.0.0.1', function () {
      var port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

function serve(routes) {
  return http.createServer(function (req, res) {
    var route = Object.keys(routes).find(function (prefix) { return req.url.indexOf(prefix) === 0; });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(route ? routes[route] : SHIPPED);
  });
}

/**
 * The built page on a local server, in a Chromium. Returns a handle filled in before the tests
 * run: { browser, baseUrl }. options.firstRun leaves every page a real first launch (ADR 0067).
 */
function staticPage(options) {
  var opts = options || {};
  var routes = opts.routes || {};
  var app = { browser: null, baseUrl: '', server: null };
  test.before(async function () {
    app.server = serve(routes);
    await new Promise(function (resolve) { app.server.listen(0, '127.0.0.1', resolve); });
    app.baseUrl = 'http://127.0.0.1:' + app.server.address().port + '/';
    app.browser = opts.firstRun ? await launch() : sampleFirst(await launch());
  });
  test.after(async function () {
    if (app.browser) await app.browser.close();
    if (app.server) app.server.close();
  });
  return app;
}

/**
 * The hosted app (server/main.js) on a free port, in a Chromium. Returns { browser, origin, env,
 * running }, filled in before the tests run. options.env adds to the server's environment;
 * options.start passes its own options to start(); options.perTest starts a server of its own
 * for every test (for journeys that would hit the sign-in rate limit on one); options.firstRun
 * leaves every page a real first launch (the journeys of the first launch and the tour).
 */
function hostedApp(options) {
  var opts = options || {};
  var app = { browser: null, origin: '', env: null, running: null };
  async function startServer() {
    var port = await freePort();
    app.origin = 'http://localhost:' + port;
    app.env = Object.assign({
      PORT: String(port),
      WRITE_ON_ORIGIN: app.origin,
      WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-journey-'))
    }, opts.env || {});
    var quiet = { info: function () {}, error: function () {} };
    app.running = await require('../../server/main.js').start(app.env, Object.assign({ log: quiet }, opts.start || {}));
  }
  async function stopServer() {
    if (app.running) await app.running.close();
    app.running = null;
  }
  async function openBrowser() {
    app.browser = opts.firstRun ? await launch() : sampleFirst(await launch());
  }
  if (opts.perTest) {
    test.before(openBrowser);
    test.beforeEach(startServer);
    test.afterEach(stopServer);
  } else {
    test.before(async function () {
      await startServer();
      await openBrowser();
    });
  }
  test.after(async function () {
    if (app.browser) await app.browser.close();
    if (!opts.perTest) await stopServer();
  });
  return app;
}

/**
 * A browser context of its own, watched: page errors and console errors are collected in
 * seen.problems, requests to any other origin in seen.elsewhere. options.context is passed to
 * newContext(). With options.passkeys it has a virtual authenticator (Chromium's WebAuthn).
 * Returns { context, page, seen }, and with passkeys also { cdp, authenticator } (its id).
 */
async function watched(browser, origin, options) {
  var opts = options || {};
  var context = await browser.newContext(opts.context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origin });
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) {
    if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url());
  });
  var person = { context: context, page: page, seen: seen };
  if (opts.passkeys) {
    person.cdp = await context.newCDPSession(page);
    await person.cdp.send('WebAuthn.enable');
    var added = await person.cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
    });
    person.authenticator = added.authenticatorId;
  }
  return person;
}

/** For a journey that makes the page ask for what its policy refuses: those are taken off the list. */
function expectRefusals() {
  assert.ok(refused.length > 0, 'something was refused');
  refused.length = 0;
}

module.exports = { expectRefusals: expectRefusals, staticPage: staticPage, hostedApp: hostedApp, watched: watched, freePort: freePort, launch: launch, HTML: HTML, SHIPPED: SHIPPED };
