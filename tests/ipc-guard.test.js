'use strict';

// What the Electron main process will fetch for the page and where it will write (ADR 0003
// follow-up, design review item 4 and 5): a renderer that has been compromised can ask for anything,
// so main checks the URL and the path itself.
var test = require('node:test');
var assert = require('node:assert/strict');
var G = require('../electron/ipc-guard.js');

test('https URLs are allowed, whatever the host: the writer chooses Azure, Ghost and the rest', function () {
  assert.equal(G.checkFetchUrl('https://api.anthropic.com/v1/messages').ok, true);
  assert.equal(G.checkFetchUrl('https://my-resource.openai.azure.com/openai/deployments').ok, true);
  assert.equal(G.checkFetchUrl('https://blog.example.org/ghost/api/admin/posts/').ok, true);
});

test('http is allowed only for this computer: localhost, 127.0.0.1 and [::1]', function () {
  assert.equal(G.checkFetchUrl('http://localhost:11434/api/tags').ok, true);
  assert.equal(G.checkFetchUrl('http://127.0.0.1:11434/api/chat').ok, true);
  assert.equal(G.checkFetchUrl('http://[::1]:11434/api/chat').ok, true);
  assert.equal(G.checkFetchUrl('http://example.com/').ok, false);
  assert.equal(G.checkFetchUrl('http://192.168.1.5:11434/').ok, false);
});

test('other schemes, unparsable input and non-strings are refused', function () {
  ['file:///etc/passwd', 'data:text/plain,hi', 'ftp://example.com/', 'javascript:alert(1)', 'not a url', '', null, undefined, 42, {}].forEach(function (u) {
    assert.equal(G.checkFetchUrl(u).ok, false, String(u));
  });
});

test('URLs with credentials are refused', function () {
  assert.equal(G.checkFetchUrl('https://user:pw@example.com/').ok, false);
  assert.equal(G.checkFetchUrl('https://user@example.com/').ok, false);
});

test('link-local and metadata addresses are refused, with https too', function () {
  ['https://169.254.169.254/latest/meta-data/', 'http://169.254.169.254/', 'https://169.254.0.1/', 'https://[fe80::1]/', 'https://[::ffff:169.254.169.254]/', 'https://metadata.google.internal/'].forEach(function (u) {
    assert.equal(G.checkFetchUrl(u).ok, false, u);
  });
});

test('a refusal says why, and an allowed URL has no reason', function () {
  assert.match(G.checkFetchUrl('file:///x').reason, /scheme|https/i);
  assert.equal(G.checkFetchUrl('https://example.com/').reason, undefined);
});

test('fetch options: a redirect is never followed on its own', function () {
  assert.equal(G.guardedOptions({ method: 'POST', redirect: 'follow' }).redirect, 'manual');
  assert.equal(G.guardedOptions(undefined).redirect, 'manual');
  assert.equal(G.guardedOptions({ method: 'POST' }).method, 'POST');
});

test('a save goes only to a path the open or save dialog returned, ending in .md', function () {
  var paths = G.createApprovedPaths();
  assert.equal(paths.allows('/home/a/draft.md'), false, 'nothing approved yet');
  paths.approve('/home/a/draft.md');
  assert.equal(paths.allows('/home/a/draft.md'), true);
  assert.equal(paths.allows('/home/a/other.md'), false);
  assert.equal(paths.allows('/home/a/../a/draft.md'), true, 'the same file by another spelling');
  assert.equal(paths.allows(null), false);
  assert.equal(paths.allows(42), false);
});

test('only .md paths are written without a dialog, even if the dialog returned another', function () {
  var paths = G.createApprovedPaths();
  paths.approve('/home/a/notes.txt');
  paths.approve('/home/a/.bashrc');
  assert.equal(paths.allows('/home/a/notes.txt'), false);
  assert.equal(paths.allows('/home/a/.bashrc'), false);
  paths.approve('/home/a/Notes.MD');
  assert.equal(paths.allows('/home/a/Notes.MD'), true);
});
