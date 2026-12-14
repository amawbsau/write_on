'use strict';

// Passkey sign-in in real Chromium against a running server (docs/adr/0006, W2), with Chromium's
// virtual authenticator (CDP WebAuthn domain): the first admin registers from an invitation made
// on the command line, gets a session cookie the page's scripts can't read, signs out, and signs
// in again with the passkey. The page's own sign-in screen is W4; until then the calls run in the
// served page through page.evaluate, which is what that screen will do.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var net = require('node:net');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;
var start = require('../server/main.js').start;
var runInvite = require('../server/invite.js').run;

var running;
var browser;
var origin;
var env;

function freePort() {
  return new Promise(function (resolve) {
    var probe = net.createServer();
    probe.listen(0, '127.0.0.1', function () {
      var port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

test.before(async function () {
  var port = await freePort();
  origin = 'http://localhost:' + port;
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-journey-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} } });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

// Runs in the page: what W4's sign-in screen will do. Options and answers cross as JSON.
function api(route, body) {
  return fetch(route, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Write-On': '1' },
    body: JSON.stringify(body || {})
  }).then(function (res) { return res.json().then(function (json) { return { status: res.status, json: json }; }); });
}

async function inPage(page, fn, arg) {
  return page.evaluate(new Function('arg', 'var api = ' + api.toString() + ';\nreturn (' + fn.toString() + ')(arg);'), arg);
}

async function registerInPage(page, invitation) {
  return inPage(page, async function (token) {
    var begun = await api('/api/auth/register/begin', { invitation: token, name: 'Owner' });
    var credential = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(begun.json.options) });
    return api('/api/auth/register/finish', { ceremony: begun.json.ceremony, response: credential.toJSON() });
  }, invitation);
}

async function signInInPage(page) {
  return inPage(page, async function () {
    var begun = await api('/api/auth/signin/begin');
    var credential = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(begun.json.options) });
    return api('/api/auth/signin/finish', { ceremony: begun.json.ceremony, response: credential.toJSON() });
  });
}

function me(page) {
  return page.evaluate(function () {
    return fetch('/api/me').then(function (res) { return res.json().then(function (json) { return { status: res.status, json: json }; }); });
  });
}

test('the first admin registers a passkey from an invitation, signs out, and signs in with it', async function () {
  var invitation = runInvite(env, ['--admin'], function () {}).url.split('#invite=')[1];
  var context = await browser.newContext();
  var page = await context.newPage();
  var problems = [];
  var elsewhere = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) elsewhere.push(req.url()); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  var authenticator = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(origin + '/#invite=' + invitation);
  await page.waitForSelector('.wo-editable');

  var made = await registerInPage(page, invitation);
  assert.equal(made.status, 201, JSON.stringify(made.json));
  assert.equal(made.json.user.admin, true);
  assert.equal(made.json.recoveryCodes.length, 10);
  var stored = (await cdp.send('WebAuthn.getCredentials', { authenticatorId: authenticator.authenticatorId })).credentials;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].isResidentCredential, true);

  var cookies = await context.cookies(origin);
  var session = cookies.filter(function (c) { return c.name === '__Host-write_on'; })[0];
  assert.ok(session, 'the session cookie is set');
  assert.equal(session.secure, true);
  assert.equal(session.httpOnly, true);
  assert.equal(session.sameSite, 'Lax');
  assert.equal(session.path, '/');
  assert.equal(await page.evaluate(function () { return document.cookie.indexOf('__Host-write_on'); }), -1, 'scripts cannot read it');
  assert.equal((await me(page)).json.user.name, 'Owner');

  var refused = await page.evaluate(function () { return fetch('/api/auth/signout', { method: 'POST' }).then(function (r) { return r.status; }); });
  assert.equal(refused, 403, 'a change without X-Write-On is refused');
  assert.equal((await me(page)).status, 200);

  var out = await inPage(page, function () { return api('/api/auth/signout'); });
  assert.equal(out.status, 200);
  assert.equal((await me(page)).status, 401);

  var back = await signInInPage(page);
  assert.equal(back.status, 200, JSON.stringify(back.json));
  assert.equal(back.json.user.id, made.json.user.id);
  assert.equal((await me(page)).json.user.id, made.json.user.id);

  // The 401s and the 403 above were asked for; anything else (a CSP violation, an error) is not.
  assert.deepEqual(problems.filter(function (p) { return !/status of (401|403)/.test(p); }), []);
  assert.deepEqual(elsewhere, []);
  await context.close();
});
