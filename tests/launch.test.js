'use strict';

// What a launch hands the desktop app (EL-06, ADR 0043): the first .md, .markdown or .txt path among
// its arguments, the app's own and Chromium's switches passed over.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');

var L = require('../electron/launch.js');

test('a packaged launch with a file hands that file over, resolved', function () {
  assert.equal(L.handedFile(['/opt/drafti.ng/write_on', '/home/a/chapter.md'], '/tmp'), path.resolve('/home/a/chapter.md'));
});

test('a path is read against the folder the launch came from', function () {
  assert.equal(L.handedFile(['write_on', 'notes/chapter.md'], '/home/a'), path.resolve('/home/a', 'notes/chapter.md'));
});

test('from a checkout, the app\'s own folder and the switches are passed over', function () {
  var argv = ['/x/electron', '--no-sandbox', '.', '--user-data-dir=/x/profile.md', '/home/a/chapter.markdown'];
  assert.equal(L.handedFile(argv, '/x'), path.resolve('/home/a/chapter.markdown'));
});

test('.md, .markdown and .txt are opened, in any case; nothing else is', function () {
  assert.equal(L.handedFile(['w', '/a/Notes.TXT'], '/'), path.resolve('/a/Notes.TXT'));
  assert.equal(L.handedFile(['w', '/a/Notes.MD'], '/'), path.resolve('/a/Notes.MD'));
  assert.equal(L.handedFile(['w', '/a/report.docx'], '/'), null);
  assert.equal(L.handedFile(['w', '/a/.bashrc'], '/'), null);
  assert.equal(L.handedFile(['w', '/a/md'], '/'), null);
});

test('the first file wins; the program\'s own path never counts', function () {
  assert.equal(L.handedFile(['w', '/a/one.md', '/a/two.md'], '/'), path.resolve('/a/one.md'));
  assert.equal(L.handedFile(['/a/launcher.md'], '/'), null);
});

test('no arguments, or none that are text, hand nothing over', function () {
  assert.equal(L.handedFile(['w'], '/'), null);
  assert.equal(L.handedFile(undefined, '/'), null);
  assert.equal(L.handedFile(['w', 42, null, ''], '/'), null);
});

test('without a folder to read against, a path is read against the current one', function () {
  assert.equal(L.handedFile(['w', 'chapter.md']), path.resolve('chapter.md'));
});
