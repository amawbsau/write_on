'use strict';

// One kit for every Chromium journey: a browser, a server for the page, and cleanup, registered
// with node:test so a journey is its flow plus one require.
//
//   var app = require('./helpers/chromium.js').staticPage();
//   ... app.browser.newContext(), app.baseUrl ...
//
// staticPage() serves the committed write_on.html on a free local port (extra routes by
// options.routes: { '/elsewhere': html }). hostedApp() runs the real server (server/main.js)
// on a free port with a data directory of its own. Both leave the first-run tour off
// (tests/helpers/no-tour.js).

var test = require('node:test');
var fs = require('node:fs');
var http = require('node:http');
var net = require('node:net');
var os = require('node:os');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', '..', 'write_on.html');

function launch() {
  return chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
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
    res.end(route ? routes[route] : fs.readFileSync(HTML));
  });
}

/**
 * The built page on a local server, in a Chromium. Returns a handle filled in before the tests
 * run: { browser, baseUrl }.
 */
function staticPage(options) {
  var routes = (options && options.routes) || {};
  var app = { browser: null, baseUrl: '', server: null };
  test.before(async function () {
    app.server = serve(routes);
    await new Promise(function (resolve) { app.server.listen(0, '127.0.0.1', resolve); });
    app.baseUrl = 'http://127.0.0.1:' + app.server.address().port + '/';
    app.browser = withoutTour(await launch());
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
 * options.start passes its own options to start().
 */
function hostedApp(options) {
  var opts = options || {};
  var app = { browser: null, origin: '', env: null, running: null };
  test.before(async function () {
    var port = await freePort();
    app.origin = 'http://localhost:' + port;
    app.env = Object.assign({
      PORT: String(port),
      WRITE_ON_ORIGIN: app.origin,
      WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-journey-'))
    }, opts.env || {});
    var quiet = { info: function () {}, error: function () {} };
    app.running = await require('../../server/main.js').start(app.env, Object.assign({ log: quiet }, opts.start || {}));
    app.browser = withoutTour(await launch());
  });
  test.after(async function () {
    if (app.browser) await app.browser.close();
    if (app.running) await app.running.close();
  });
  return app;
}

/**
 * A browser context of its own, watched: page errors and console errors are collected in
 * seen.problems, requests to any other origin in seen.elsewhere. With options.passkeys it has a
 * virtual authenticator (Chromium's WebAuthn). Returns { context, page, seen }.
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
  if (opts.passkeys) {
    var cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
    });
  }
  return { context: context, page: page, seen: seen };
}

module.exports = { staticPage: staticPage, hostedApp: hostedApp, watched: watched, freePort: freePort, launch: launch, HTML: HTML };
