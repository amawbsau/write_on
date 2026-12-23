'use strict';

// A file changed outside Write_On (EE-03, ADR 0057) and the file "Show in folder" shows (EE-02):
// what main knows of the files it read or wrote this session. The disk is stood in for.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');

var D = require('../electron/disk-check.js');

var REPORT = path.resolve('/home/ann/report.md');
var OTHER = path.resolve('/home/ann/other.md');

/** A disk of { path: { text, mtimeMs } }; `reads` counts readFileSync calls. */
function disk(files) {
  var d = {
    files: files,
    reads: 0,
    statSync: function (p) {
      if (!d.files[p]) throw Object.assign(new Error('gone'), { code: 'ENOENT' });
      if (d.files[p].noStat) throw Object.assign(new Error('no'), { code: 'EACCES' });
      return { mtimeMs: d.files[p].mtimeMs, size: Buffer.byteLength(d.files[p].text) };
    },
    readFileSync: function (p) {
      d.reads += 1;
      if (!d.files[p] || d.files[p].noRead) throw Object.assign(new Error('gone'), { code: 'ENOENT' });
      return d.files[p].text;
    }
  };
  return d;
}

function opened() {
  var files = {};
  files[REPORT] = { text: 'As opened.', mtimeMs: 1000 };
  var d = disk(files);
  var known = D.createKnownFiles(d);
  known.note(REPORT, 'As opened.');
  return { d: d, known: known };
}

test('only a file main read or wrote this session can be the active one', function () {
  var s = opened();
  assert.equal(s.known.setActive(REPORT), true);
  assert.equal(s.known.active(), REPORT);
  assert.equal(s.known.setActive('/home/ann/x/../report.md'), true, 'the same file by another spelling');
  assert.equal(s.known.setActive(OTHER), false, 'a path nobody chose this session');
  assert.equal(s.known.active(), null, 'and then nothing is active');
  [null, undefined, '', 7, {}, 'report.md'].forEach(function (p) {
    assert.equal(s.known.setActive(p), false);
    assert.equal(s.known.active(), null);
  });
});

test('nothing is said while the file is as main last read it, and it is not read again to find out', function () {
  var s = opened();
  s.known.setActive(REPORT);
  assert.equal(s.known.check(), null);
  assert.equal(s.d.reads, 0, 'the modified time and size were enough');
});

test('a file changed outside is noticed once, then not again until it changes again', function () {
  var s = opened();
  s.known.setActive(REPORT);
  s.d.files[REPORT] = { text: 'Changed in another editor.', mtimeMs: 2000 };
  assert.equal(s.known.check(), REPORT);
  assert.equal(s.known.check(), null, 'no loop: the change was said');
  s.d.files[REPORT] = { text: 'Changed again.', mtimeMs: 3000 };
  assert.equal(s.known.check(), REPORT);
});

test('a file touched but holding the same words is not a change', function () {
  var s = opened();
  s.known.setActive(REPORT);
  s.d.files[REPORT].mtimeMs = 2000;
  assert.equal(s.known.check(), null);
  assert.equal(s.d.reads, 1);
  assert.equal(s.known.check(), null);
  assert.equal(s.d.reads, 1, 'the new time is remembered');
});

test('Write_On\'s own save is not a change', function () {
  var s = opened();
  s.known.setActive(REPORT);
  s.d.files[REPORT] = { text: 'Saved by Write_On.', mtimeMs: 2000 };
  s.known.note(REPORT, 'Saved by Write_On.');
  assert.equal(s.known.check(), null);
  assert.equal(s.d.reads, 0);
});

test('with no active file, or one that has gone or can\'t be read, nothing is said', function () {
  var s = opened();
  assert.equal(s.known.check(), null, 'nothing active');
  s.known.setActive(REPORT);
  s.d.files[REPORT] = { text: 'x', mtimeMs: 2000, noRead: true };
  assert.equal(s.known.check(), null, 'can\'t be read');
  delete s.d.files[REPORT];
  assert.equal(s.known.check(), null, 'gone: Save will say so');
});

test('the changed file is handed over once, only after main noticed the change', function () {
  var s = opened();
  s.known.setActive(REPORT);
  assert.equal(s.known.takeChanged(), null, 'nothing was noticed');
  s.d.files[REPORT] = { text: 'Changed.', mtimeMs: 2000 };
  s.known.check();
  assert.equal(s.known.takeChanged(), REPORT);
  assert.equal(s.known.takeChanged(), null, 'once');
});

test('a file noted before it could be stat\'d is still known, and its first look compares the words', function () {
  var files = {};
  files[REPORT] = { text: 'As opened.', mtimeMs: 1000, noStat: true };
  var d = disk(files);
  var known = D.createKnownFiles(d);
  known.note(REPORT, 'As opened.');
  assert.equal(known.setActive(REPORT), true);
  d.files[REPORT] = { text: 'As opened.', mtimeMs: 1000 };
  assert.equal(known.check(), null);
  assert.equal(d.reads, 1);
});

test('a note of a path that is not a full path is passed over', function () {
  var known = D.createKnownFiles(disk({}));
  known.note('report.md', 'x');
  known.note(null, 'x');
  assert.equal(known.setActive('report.md'), false);
});
