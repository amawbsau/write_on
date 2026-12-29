'use strict';

// A file changed outside drafti.ng (EE-03, ADR 0057) and the file "Show in folder" shows (EE-02):
// what main knows of the files it read or wrote this session. The disk is stood in for.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');

var D = require('../electron/disk-check.js');
var R = require('../electron/recent-files.js');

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

test('drafti.ng\'s own save is not a change', function () {
  var s = opened();
  s.known.setActive(REPORT);
  s.d.files[REPORT] = { text: 'Saved by drafti.ng.', mtimeMs: 2000 };
  s.known.note(REPORT, 'Saved by drafti.ng.');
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
  assert.deepEqual(s.known.takeChanged(), { filePath: REPORT, given: true });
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

// ADR 0057's amendment of 25 December 2026 (OQ-30 B): after a restart nothing was given, and a path
// in Open Recent's stored list is trusted for reading. `recent` stands in for the stored list.
function restarted(recent, foldCase) {
  var files = {};
  files[REPORT] = { text: 'As it was left.', mtimeMs: 1000 };
  files[OTHER] = { text: 'Never opened.', mtimeMs: 1000 };
  var d = disk(files);
  var s = { d: d, recent: recent, asked: [] };
  s.known = D.createKnownFiles(d, function (p) {
    s.asked.push(p);
    return R.entry(s.recent, p, foldCase);
  });
  return s;
}

test('after a restart, a file in Open Recent\'s list can be the active one, and a change to it is noticed', function () {
  var s = restarted([REPORT]);
  assert.equal(s.known.setActive(REPORT), true);
  assert.equal(s.known.active(), REPORT);
  assert.equal(s.d.reads, 1, 'read once, to know it as it is now');
  assert.equal(s.known.check(), null, 'as it was when the draft was shown');
  assert.equal(s.known.setActive(REPORT), true);
  assert.equal(s.d.reads, 1, 'not read again for being named again');
  s.d.files[REPORT] = { text: 'Changed in another editor.', mtimeMs: 2000 };
  assert.equal(s.known.check(), REPORT);
  assert.deepEqual(s.known.takeChanged(), { filePath: REPORT, given: false }, 'for reading: Load does not approve it for Save');
  assert.equal(s.known.takeChanged(), null, 'once');
});

test('a path that is not in the list is refused, and nothing of it is read or looked at', function () {
  var s = restarted([REPORT]);
  [OTHER, REPORT + '.bak', path.dirname(REPORT), REPORT + path.sep + '..' + path.sep + 'other.md', 'report.md', '', null, 7, {}, [REPORT]].forEach(function (p) {
    assert.equal(s.known.setActive(p), false, String(p));
    assert.equal(s.known.active(), null);
    assert.equal(s.known.check(), null);
  });
  assert.equal(s.d.reads, 0);
});

test('the file read is the list\'s own entry, whatever spelling the page used', function () {
  var s = restarted([REPORT]);
  assert.equal(s.known.setActive(path.dirname(REPORT) + path.sep + 'x' + path.sep + '..' + path.sep + 'report.md'), true);
  assert.equal(s.known.active(), REPORT);
  var folded = restarted([REPORT], true);
  assert.equal(folded.known.setActive(REPORT.toUpperCase()), true, 'Windows: case is not a difference');
  assert.equal(folded.known.active(), REPORT, 'and main holds the path it stored');
  assert.equal(folded.known.setActive(REPORT.toUpperCase()), true);
  assert.equal(folded.d.reads, 1, 'known already: its state is not taken again');
  assert.equal(restarted([REPORT], false).known.setActive(REPORT.toUpperCase()), false, 'elsewhere it is another file');
});

test('a listed file that left the list (Clear, or pushed out) is no longer shown, looked at or handed over', function () {
  var s = restarted([REPORT]);
  s.known.setActive(REPORT);
  s.recent = [];
  assert.equal(s.known.active(), null, 'Show in folder has nothing');
  s.d.files[REPORT] = { text: 'Changed.', mtimeMs: 2000 };
  assert.equal(s.known.check(), null);
  assert.equal(s.d.reads, 1, 'only the first read: it was not read again');
  assert.equal(s.known.setActive(REPORT), false);

  var noticed = restarted([REPORT]);
  noticed.known.setActive(REPORT);
  noticed.d.files[REPORT] = { text: 'Changed.', mtimeMs: 2000 };
  assert.equal(noticed.known.check(), REPORT);
  noticed.recent = [];
  assert.equal(noticed.known.takeChanged(), null, 'cleared between the notice and Load: nothing is read');

  var pushed = restarted([REPORT]);
  pushed.known.setActive(REPORT);
  for (var i = 0; i < R.MAX; i += 1) pushed.recent = R.add(pushed.recent, path.resolve('/home/ann/' + i + '.md'));
  assert.equal(pushed.known.active(), null, 'the ninth file pushed it out');
});

test('a file given this session stays known when the list is cleared, and Load approves it as before', function () {
  var s = restarted([REPORT]);
  s.known.setActive(REPORT);
  s.known.note(REPORT, 'As it was left.'); // opened or saved through a dialog since
  s.recent = [];
  assert.equal(s.known.active(), REPORT);
  s.d.files[REPORT] = { text: 'Changed.', mtimeMs: 2000 };
  assert.equal(s.known.check(), REPORT);
  assert.deepEqual(s.known.takeChanged(), { filePath: REPORT, given: true });
});

test('a listed file that has gone or can\'t be read is not the active one', function () {
  var s = restarted([REPORT]);
  s.d.files[REPORT].noRead = true;
  assert.equal(s.known.setActive(REPORT), false);
  assert.equal(s.known.active(), null);
});

test('a list that answers with something that is not a full path is not believed', function () {
  var d = disk({});
  [function () { return 'report.md'; }, function () { return null; }, function () { return true; }, 'not a function'].forEach(function (listed) {
    assert.equal(D.createKnownFiles(d, listed).setActive(REPORT), false);
  });
  assert.equal(d.reads, 0);
});

// A UTF-8 byte-order mark (U+FEFF), as Windows Notepad writes one, is not part of a file's words:
// main drops it as it reads a file to open it, and here, so both see the same text.
test('a byte-order mark is not part of a file\'s words: only the one at the start is dropped', function () {
  assert.equal(D.withoutMark('\ufeff- item'), '- item');
  assert.equal(D.withoutMark('\ufeff\ufeffa\ufeff'), '\ufeffa\ufeff');
  assert.equal(D.withoutMark('plain'), 'plain');
});

test('a file that begins with a byte-order mark, touched or listed, is not a change; new words are', function () {
  var files = {};
  files[REPORT] = { text: '\ufeffAs opened.', mtimeMs: 1000 };
  var d = disk(files);
  var known = D.createKnownFiles(d);
  known.note(REPORT, 'As opened.'); // the words as main gave them to the page
  known.setActive(REPORT);
  d.files[REPORT].mtimeMs = 2000;
  assert.equal(known.check(), null);
  d.files[REPORT] = { text: '\ufeffChanged.', mtimeMs: 3000 };
  assert.equal(known.check(), REPORT);
});
