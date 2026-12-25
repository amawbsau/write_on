'use strict';

// A running server for HTTP tests: a free port, its own data directory and database, a drafts
// key and an AI keys key made now (never a fixture), its log captured, and a software passkey
// to register with.
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var http = require('node:http');
var start = require('../../main.js').start;
var createAuthenticator = require('./authenticator.js').createAuthenticator;

var ORIGIN = 'http://localhost:8080';

/** The tests' only way out: no test reaches an AI provider unless it hands the server a stub. */
function noNetwork() {
  return Promise.reject(new TypeError('no network in tests'));
}

function newKey(id) {
  return id + ':' + crypto.randomBytes(32).toString('base64');
}

/** Starts a server; `opts.dir`, `opts.keys` and `opts.aiKeys` let a test restart one on the same data, and
 *  `opts.aiFetch` stands in for the providers, `opts.readwiseFetch` for Readwise (helpers/fake-readwise.js), `opts.pdfSocket` names a compile worker, `opts.page` is the page served, `opts.env` more settings. */
async function server(opts) {
  var o = opts || {};
  var dir = o.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-http-'));
  var page = path.join(dir, 'write_on.html');
  fs.writeFileSync(page, o.page || '<p>page</p>');
  var lines = [];
  var log = {
    info: function (msg, fields) { lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); },
    error: function (msg, fields) { lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); }
  };
  var keys = o.keys === undefined ? newKey('k1') : o.keys;
  var aiKeys = o.aiKeys === undefined ? newKey('a1') : o.aiKeys;
  var env = { PORT: '0', WRITE_ON_ORIGIN: ORIGIN, WRITE_ON_PAGE: page, WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: keys, WRITE_ON_AI_KEYS: aiKeys };
  if (o.pdfSocket) env.WRITE_ON_PDF_SOCKET = o.pdfSocket;
  Object.assign(env, o.env);
  var running = await start(env, { log: log, limits: o.limits, aiFetch: o.aiFetch || noNetwork, readwiseFetch: o.readwiseFetch || noNetwork });
  return { running: running, lines: lines, dir: dir, env: env, keys: keys, aiKeys: aiKeys, dbFile: path.join(dir, 'write_on.sqlite'), device: o.device || createAuthenticator(ORIGIN) };
}

/** One request: JSON in and out, from this app (Origin and X-Write-On) unless told otherwise. */
function call(s, method, route, body, extra) {
  var opts = extra || {};
  var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.crossSite ? {} : { Origin: ORIGIN, 'X-Write-On': '1' }, opts.headers);
  if (opts.cookie) headers.Cookie = opts.cookie;
  var payload = body === undefined ? '' : JSON.stringify(body);
  // Node frames a DELETE's body only when told its length; a browser's fetch always does.
  headers['Content-Length'] = Buffer.byteLength(payload);
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + route, { method: method, headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var text = Buffer.concat(chunks).toString('utf8');
        var setCookie = (res.headers['set-cookie'] || [])[0] || '';
        resolve({ status: res.statusCode, headers: res.headers, json: text ? JSON.parse(text) : null, cookie: setCookie.split(';')[0] });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function tokenOf(url) {
  return url.split('#invite=')[1];
}

async function register(s, token, name) {
  var begun = await call(s, 'POST', '/api/auth/register/begin', { invitation: token, name: name });
  assert.equal(begun.status, 200, JSON.stringify(begun.json));
  return call(s, 'POST', '/api/auth/register/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) });
}

/** The first admin, invited from the command line, and a writer the admin invites: their cookies. */
async function twoPeople(s) {
  var invite = require('../../lib/accounts.js').invite;
  var openDatabase = require('../../lib/db.js').openDatabase;
  var store = openDatabase(s.dbFile);
  var made = invite(store, { admin: true, now: Date.now(), origin: ORIGIN });
  store.close();
  var admin = await register(s, tokenOf(made.url), 'Owner');
  var invitation = await call(s, 'POST', '/api/invitations', {}, { cookie: admin.cookie });
  var writer = await register(s, tokenOf(invitation.json.url), 'Writer');
  return { ada: admin.cookie, bo: writer.cookie };
}

module.exports = { server: server, call: call, twoPeople: twoPeople, newKey: newKey, ORIGIN: ORIGIN };
