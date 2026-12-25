'use strict';

// The Readwise connection's rules for the page (src/readwise.js, docs/adr/0070): what is sent to
// Write_On's server, what is never sent, the words for each failure, and the connected line.
// The server is the jsdom stand-in; tokens are dummies made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var Account = require('../src/account.js');
var Readwise = require('../src/readwise.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

function dummy() {
  return 'DUMMY-NOT-A-TOKEN-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function signedIn() {
  var s = fakeServer({ id: 'u1', name: 'Ada', admin: false });
  return { s: s, api: Account.client(s.fetch) };
}

function calls(s) {
  return s.calls.map(function (c) { return c.key; });
}

test('the status of an account that has not connected', async function () {
  var t = signedIn();
  assert.deepEqual(await Readwise.status(t.api), { ok: true, readwise: { connected: false } });
});

test('connecting sends the token, trimmed, to this app\'s own server and answers connected with the counts', async function () {
  var t = signedIn();
  var token = dummy();
  t.s.readwiseTokens = [token];
  var done = await Readwise.connect(t.api, '  ' + token + '\n');
  assert.equal(done.ok, true);
  assert.deepEqual([done.readwise.connected, done.readwise.sources, done.readwise.highlights], [true, 212, 1284]);
  var sent = t.s.calls[0];
  assert.deepEqual([sent.key, sent.route, sent.body], ['PUT /api/readwise', '/api/readwise', { token: token }]);
  assert.equal(sent.headers['X-Write-On'], '1');
  assert.equal(JSON.stringify(done).indexOf(token), -1, 'the answer carries no token');
  assert.deepEqual(await Readwise.disconnect(t.api), { ok: true, readwise: { connected: false } });
});

test('an empty box or what cannot be a token is said at once and never sent', async function () {
  var t = signedIn();
  assert.deepEqual(await Readwise.connect(t.api, '   '), { ok: false, signedOut: false, message: 'Paste your Readwise access token first.' });
  assert.equal((await Readwise.connect(t.api, undefined)).ok, false);
  var spaced = await Readwise.connect(t.api, 'two words here');
  assert.match(spaced.message, /doesn’t look like a Readwise access token/);
  assert.equal((await Readwise.connect(t.api, 'x'.repeat(201))).message, spaced.message);
  assert.deepEqual(calls(t.s), []);
});

test('each failure in words: refused by Readwise, Readwise busy or away, signed out, offline, too many tries', async function () {
  var t = signedIn();
  var refused = await Readwise.connect(t.api, dummy());
  assert.deepEqual(refused, { ok: false, signedOut: false, message: 'Readwise refused this token. Copy it again from readwise.io/access_token and try once more.' });
  var said = {};
  var answers = [[503, 'readwise_busy'], [502, 'readwise_unreachable'], [504, 'readwise_timeout'], [502, 'readwise_failed'], [429, 'too_many_requests'], [500, 'server_error']];
  for (var i = 0; i < answers.length; i += 1) {
    t.s.readwiseFails = answers[i];
    said[answers[i][1]] = (await Readwise.connect(t.api, dummy())).message;
  }
  assert.match(said.readwise_busy, /asking for a pause/);
  assert.match(said.readwise_unreachable, /couldn’t reach Readwise/);
  assert.match(said.readwise_timeout, /didn’t answer in time/);
  assert.match(said.readwise_failed, /couldn’t read/);
  assert.equal(said.too_many_requests, 'Too many tries. Wait a minute, then try again.');
  assert.equal(said.server_error, 'Something went wrong (500). Try again.');
  t.s.user = null;
  var out = await Readwise.disconnect(t.api);
  assert.deepEqual([out.ok, out.signedOut], [false, true]);
  assert.match(out.message, /signed out/);
  t.s.down = true;
  assert.equal((await Readwise.status(t.api)).message, 'Can’t reach Write_On’s server.');
});

test('the connected line counts highlights and sources, one or many, and says only Connected before they are counted', function () {
  assert.equal(Readwise.line({ connected: true, sources: 212, highlights: 1284 }), 'Connected · 1,284 highlights in 212 sources');
  assert.equal(Readwise.line({ connected: true, sources: 1, highlights: 1 }), 'Connected · 1 highlight in 1 source');
  assert.equal(Readwise.line({ connected: true, sources: 1500, highlights: 1234567 }), 'Connected · 1,234,567 highlights in 1,500 sources');
  assert.equal(Readwise.line({ connected: true, sources: 0, highlights: 0 }), 'Connected · 0 highlights in 0 sources');
  assert.equal(Readwise.line({ connected: true, sources: null, highlights: null }), 'Connected');
  assert.equal(Readwise.line({ connected: true, sources: 3 }), 'Connected');
});

test('what Settings shows: the token\'s box until connected, then the line; where the token is kept either way', function () {
  var off = { connected: false, line: '', kept: 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it.' };
  assert.deepEqual(Readwise.view(null), off);
  assert.deepEqual(Readwise.view({ connected: false }), off);
  assert.deepEqual(Readwise.view({ connected: true, sources: 2, highlights: 9 }), { connected: true, line: 'Connected · 9 highlights in 2 sources',
    kept: 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it; the cards in your essays stay.' });
  assert.equal(Readwise.TOKEN_PAGE, 'https://readwise.io/access_token');
});
