'use strict';

// The desktop app's side of LinkedIn's sign-in: which return it takes (docs/adr/0087).
var test = require('node:test');
var assert = require('node:assert/strict');
var O = require('../electron/oauth-callback.js');
var Publish = require('../src/publishing.js');

var STATE = 'a1'.repeat(32);
var BACK = '/linkedin/callback?state=' + STATE;

test('the state is read from the sign-in address the page made', function () {
  var made = Publish.buildLinkedinOAuthUrl({ clientId: 'client-1' });
  assert.match(O.stateOf(made), /^[0-9a-f]{64}$/);
  assert.equal(O.stateOf(Publish.buildLinkedinOAuthUrl({ clientId: 'client-1', state: STATE })), STATE);
});

test('an address that is not LinkedIn\'s sign-in, or has no state worth checking, starts nothing', function () {
  [
    'not a url', '', 'http://www.linkedin.com/oauth/v2/authorization?state=' + STATE, 'https://www.linkedin.com/feed/?state=' + STATE,
    'https://www.linkedin.com.example/oauth/?state=' + STATE, 'https://www.linkedin.com:8443/oauth/?state=' + STATE,
    'https://www.linkedin.com/oauth/v2/authorization', 'https://www.linkedin.com/oauth/v2/authorization?state=short'
  ].forEach(function (url) { assert.equal(O.stateOf(url), null, url); });
});

test('a return with the state gives the code', function () {
  var said = O.answer(BACK + '&code=code-9', STATE);
  assert.equal(said.status, 200);
  assert.match(said.body, /drafti.ng Connected to LinkedIn/);
  assert.deepEqual(said.result, { code: 'code-9', state: STATE, redirectUri: 'http://127.0.0.1:43821/linkedin/callback' });
  assert.equal(said.error, undefined);
});

test('a return without the state, or with another, is refused and says neither code nor error: the wait goes on', function () {
  ['?code=x', '?code=x&state=', '?code=x&state=' + 'b2'.repeat(32), '?code=x&state=' + STATE.slice(1), '?error=access_denied', ''].forEach(function (query) {
    var said = O.answer('/linkedin/callback' + query, STATE);
    assert.equal(said.status, 400, query);
    assert.equal(said.result, undefined, query);
    assert.equal(said.error, undefined, query);
  });
  assert.equal(O.answer('/favicon.ico', STATE).status, 404);
  assert.equal(O.answer('http://[', STATE).status, 400);
});

test('LinkedIn\'s own error ends the wait and is shown as text; so does a return with no code', function () {
  var said = O.answer(BACK + '&error=access_denied&error_description=' + encodeURIComponent('<b>No & no</b>'), STATE);
  assert.equal(said.error, 'LinkedIn OAuth error: <b>No & no</b>');
  assert.match(said.body, /&lt;b>No &amp; no&lt;\/b>/);
  assert.equal(O.answer(BACK + '&error=access_denied', STATE).error, 'LinkedIn OAuth error: access_denied');
  assert.match(O.answer(BACK, STATE).error, /did not contain an authorization code/);
});
