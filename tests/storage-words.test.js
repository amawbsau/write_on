'use strict';

// Where drafts and keys are kept, in words true for each way the app runs (slice DR3, issue #21,
// design review findings 1 and 10): opened as a file or in the desktop app, everything stays on
// the device; on the hosted app, signed in, drafts sync to the account and a key may be kept on
// the server (ADR 0006, decision 7).
var test = require('node:test');
var assert = require('node:assert/strict');
var Words = require('../src/storage-words.js');

var FILE = { hosted: false, signedIn: false, keptKey: false, provider: 'none' };
var OUT = { hosted: true, signedIn: false, keptKey: false, provider: 'none' };
var IN = { hosted: true, signedIn: true, keptKey: false, provider: 'anthropic' };

function words(over) {
  return Words.words(Object.assign({}, FILE, over));
}

test('opened as a file or in the desktop app, the words are as before', function () {
  var w = Words.words(FILE);
  assert.equal(w.drafts, 'Drafts are saved as you write, on this device only.');
  assert.equal(w.keys, 'Works 100% offline with built-in rules by default. Optional API and publishing credentials are kept in memory for this tab only and are not written to browser storage.');
  assert.equal(w.credentials, 'Credentials are session-only. Closing this tab forgets API, Ghost and LinkedIn secrets.');
});

test('never "100% offline" while a provider is set', function () {
  ['anthropic', 'openai', 'gemini', 'ollama'].forEach(function (provider) {
    var w = words({ provider: provider });
    assert.doesNotMatch(w.keys, /100%/);
    assert.match(w.keys, /^The built-in rules work offline\. With a provider chosen below, what you ask the AI about is sent to it\. /);
  });
  assert.doesNotMatch(Words.words(IN).keys, /100%/);
});

test('hosted and signed out: drafts are on this device, and signing in keeps them on the account too', function () {
  var w = Words.words(OUT);
  assert.equal(w.drafts, 'Drafts are saved as you write, on this device. Sign in to keep them on your account too.');
  assert.equal(w.credentials, Words.words(FILE).credentials, 'signed out, no key can be kept on the server');
  assert.match(w.keys, /kept in memory for this tab only/);
});

test('hosted and signed in: drafts sync, and a key may be kept on the server', function () {
  var w = Words.words(IN);
  assert.equal(w.drafts, 'Drafts are saved as you write, on this device and on your account, and sync between your devices.');
  assert.equal(w.keys, 'The built-in rules work offline. With a provider chosen below, what you ask the AI about is sent to it. A key you type is kept for this tab only, unless you choose Save to your account: then it is kept there, encrypted, and used from the server, never sent back to this page.');
  assert.doesNotMatch(w.keys + w.credentials, /session-only|not written to browser storage/);
  assert.equal(w.credentials, 'Closing this tab forgets the API, Ghost and LinkedIn secrets typed here. A key kept on the server stays there until you delete it.');
});

test('hosted and signed in with a key kept: the notes say it stays on the server, encrypted, never sent back (W13)', function () {
  var w = Words.words(Object.assign({}, IN, { keptKey: true }));
  assert.equal(w.keys, 'The built-in rules work offline. With a provider chosen below, what you ask the AI about is sent to it. Keys kept on your account are encrypted on drafti.ng’s server and never sent back to this page: AI calls go through the server with them.');
  assert.equal(w.credentials, 'Closing this tab forgets the Ghost and LinkedIn secrets and any key typed here. Your key kept on the server stays there, encrypted, until you delete it.');
});

test('a signed-in flag without the hosted app changes nothing', function () {
  assert.deepEqual(words({ signedIn: true, keptKey: true }), Words.words(FILE));
});

test('no context at all reads as the file', function () {
  assert.deepEqual(Words.words(), Words.words(FILE));
});

test('in the desktop app the words name drafti.ng, not a tab or a browser (EL-14)', function () {
  var w = Words.words({ desktop: true, provider: 'anthropic' });
  assert.equal(w.credentials, 'Credentials are session-only. Closing drafti.ng forgets API, Ghost and LinkedIn secrets.');
  assert.match(w.keys, /kept in memory until you close drafti.ng and are never written to this device\.$/);
  assert.doesNotMatch(w.keys + w.credentials + w.drafts, /tab|browser/);
});
