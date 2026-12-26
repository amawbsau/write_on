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

// ADR 0083. That a redirect is never followed on its own is held in tests/net-request.test.js, where requests are sent.
test('a host is judged as the one it names, however it is written', function () {
  [
    'https://169.254.169.254./', 'https://2852039166/', 'https://0xa9fea9fe/', 'https://0251.0376.0251.0376/', 'https://169.254.43518/',
    'https://METADATA.Google.Internal/', 'https://metadata.google.internal./', 'https://metadata./',
    'https://[::ffff:a9fe:a9fe]/', 'https://[0:0:0:0:0:FFFF:169.254.169.254]/', 'https://[::169.254.169.254]/', 'https://[64:ff9b::169.254.169.254]/', 'https://[2002:a9fe:a9fe::1]/',
    'https://[FE80::1]/', 'https://[febf::1]/', 'https://[fd00:ec2::254]/', 'https://100.100.100.200/'
  ].forEach(function (u) { assert.equal(G.checkFetchUrl(u).ok, false, u); });
  [
    'http://LOCALHOST:11434/', 'http://localhost.:11434/', 'http://127.1/', 'http://2130706433/', 'http://127.0.0.1./',
    'http://[0:0:0:0:0:0:0:1]:11434/', 'http://[::ffff:127.0.0.1]/'
  ].forEach(function (u) { assert.equal(G.checkFetchUrl(u).ok, true, u); });
  ['http://localhost.example/', 'http://example.localhost/', 'http://127.0.0.1.example/', 'http://0.0.0.0/', 'http://[::]/', 'http://[::ffff:192.168.1.5]/', 'http://0xc0a80105/'].forEach(function (u) {
    assert.equal(G.checkFetchUrl(u).ok, false, u);
  });
  ['https://blog.example.org./', 'https://192.168.1.5/ghost/', 'https://[fd12:3456::1]/', 'https://metadata.example/'].forEach(function (u) {
    assert.equal(G.checkFetchUrl(u).ok, true, u);
  });
});

test('an address a name is looked up to is held to the same rule; for http it must be this computer', function () {
  assert.equal(G.checkAddress('203.0.113.7', false).ok, true);
  assert.equal(G.checkAddress('192.168.1.5', false).ok, true);
  assert.match(G.checkAddress('169.254.1.1', false).reason, /Link-local/);
  assert.match(G.checkAddress('fe80::1%eth0', false).reason, /Link-local/);
  assert.equal(G.checkAddress('127.0.0.1', true).ok, true);
  assert.equal(G.checkAddress('::1', true).ok, true);
  assert.equal(G.checkAddress('203.0.113.7', true).ok, false);
  assert.equal(G.checkAddress('not an address', true).ok, false);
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

test('a file that could not be read or written is answered with its reason code, never thrown (EL-03)', function () {
  var gone = Object.assign(new Error('ENOENT: no such file or directory, open \'/home/a/draft.md\''), { code: 'ENOENT' });
  assert.deepEqual(G.fileFailure(gone, '/home/a/draft.md'), { ok: false, reason: 'ENOENT', filePath: '/home/a/draft.md' });
  assert.deepEqual(G.fileFailure(new Error('odd'), '/home/a/draft.md'), { ok: false, reason: 'UNKNOWN', filePath: '/home/a/draft.md' });
  assert.deepEqual(G.fileFailure({ code: 'not a code' }, null), { ok: false, reason: 'UNKNOWN', filePath: '' });
  assert.deepEqual(G.fileFailure(null, 42), { ok: false, reason: 'UNKNOWN', filePath: '' });
});

test('the Save dialog opens on the draft\'s own file when it has one (EL-04)', function () {
  assert.equal(G.saveDialogPath({ filePath: '/home/a/report.md', defaultName: 'quarterly-report.md' }), '/home/a/report.md');
  assert.equal(G.saveDialogPath({ filePath: '/home/a/notes.txt', defaultName: 'notes.md' }), '/home/a/notes.md', 'a .txt is saved beside itself as .md');
  assert.equal(G.saveDialogPath({ filePath: '/home/a/README', defaultName: 'readme.md' }), '/home/a/README.md');
});

test('the dialog opens on another computer\'s share only when main\'s own list has the file, and a name is only a name', function () {
  var share = '//server.example/drafts/report.md';
  assert.equal(G.saveDialogPath({ filePath: share, defaultName: 'report.md' }), 'report.md');
  assert.equal(G.saveDialogPath({ filePath: share, defaultName: 'report.md' }, function () { return ''; }), 'report.md');
  assert.equal(G.saveDialogPath({ filePath: share, defaultName: 'report.md' }, function (p) { return p; }), share);
  assert.equal(G.saveDialogPath({ defaultName: '\\\\server.example\\drafts\\a.md' }), 'a.md');
  assert.equal(G.fileName('../../a.docx', 'export.docx'), 'a.docx');
  assert.equal(G.fileName(undefined, 'export.docx'), 'export.docx');
  assert.equal(G.fileName('', 'export.docx'), 'export.docx');
});

test('with no file of its own, or a name that is not a full path, the dialog offers the name from the title', function () {
  assert.equal(G.saveDialogPath({ filePath: null, defaultName: 'quarterly-report.md' }), 'quarterly-report.md');
  assert.equal(G.saveDialogPath({ filePath: 'report.md', defaultName: 'quarterly-report.md' }), 'quarterly-report.md');
  assert.equal(G.saveDialogPath({ filePath: 42, defaultName: 'a.md' }), 'a.md');
  assert.equal(G.saveDialogPath({}), 'draft.md');
  assert.equal(G.saveDialogPath(null), 'draft.md');
  assert.equal(G.saveDialogPath({ defaultName: 7 }), 'draft.md');
});
