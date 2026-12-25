'use strict';

// File › Open Recent (EE-01, ADR 0057): the last eight paths main itself opened or saved, kept in
// window-prefs.json. The list's rules; main does the reading, the writing and the menu.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');

var R = require('../electron/recent-files.js');

function at(name) { return path.resolve('/home/ann', name); }

test('a path opened or saved goes to the top; one already listed moves up, never twice', function () {
  var list = R.add([], at('a.md'));
  list = R.add(list, at('b.md'));
  assert.deepEqual(list, [at('b.md'), at('a.md')]);
  assert.deepEqual(R.add(list, at('a.md')), [at('a.md'), at('b.md')]);
  assert.deepEqual(R.add(list, '/home/ann/x/../a.md'), [at('a.md'), at('b.md')], 'the same file by another spelling');
});

test('the list keeps the last eight', function () {
  var list = [];
  for (var i = 1; i <= 10; i += 1) list = R.add(list, at(i + '.md'));
  assert.equal(list.length, 8);
  assert.equal(R.MAX, 8);
  assert.equal(list[0], at('10.md'));
  assert.equal(list[7], at('3.md'));
});

test('only a full path is ever listed', function () {
  assert.deepEqual(R.add([at('a.md')], 'notes.md'), [at('a.md')]);
  assert.deepEqual(R.add([at('a.md')], ''), [at('a.md')]);
  assert.deepEqual(R.add([at('a.md')], null), [at('a.md')]);
  assert.deepEqual(R.add(null, at('b.md')), [at('b.md')]);
});

test('on Windows two spellings in different case are one file', function () {
  assert.deepEqual(R.add([at('Report.md')], at('report.md'), true), [at('report.md')]);
  assert.deepEqual(R.add([at('Report.md')], at('report.md'), false), [at('report.md'), at('Report.md')]);
  assert.deepEqual(R.remove([at('Report.md')], at('REPORT.md'), true), []);
});

test('a file that has gone is dropped; the others stay in order', function () {
  var list = [at('a.md'), at('b.md'), at('c.md')];
  assert.deepEqual(R.remove(list, at('b.md')), [at('a.md'), at('c.md')]);
  assert.deepEqual(R.remove(list, at('z.md')), list);
  assert.deepEqual(R.remove(list, 7), list);
});

test('what is stored is read with care: a list of full paths, no more than eight, nothing else', function () {
  assert.deepEqual(R.list({}), []);
  assert.deepEqual(R.list(null), []);
  assert.deepEqual(R.list({ recentFiles: 'a.md' }), []);
  assert.deepEqual(R.list({ recentFiles: [at('a.md'), 7, null, 'relative.md', at('a.md'), { p: 1 }, at('b.md')] }), [at('a.md'), at('b.md')]);
  var many = [];
  for (var i = 0; i < 12; i += 1) many.push(at(i + '.md'));
  assert.equal(R.list({ recentFiles: many }).length, 8);
});

test('a menu row names the file, then its folder; an ampersand is not taken for a shortcut', function () {
  assert.deepEqual(R.menuItems([at('report.md')]), [{ label: 'report.md — ' + path.resolve('/home/ann'), filePath: at('report.md') }]);
  assert.equal(R.menuItems([path.resolve('/home/R&D', 'Q&A.md')])[0].label, 'Q&&A.md — ' + path.resolve('/home/R&D').replace(/&/g, '&&'));
  assert.deepEqual(R.menuItems([]), []);
});

test('whether a refusal means the file has gone', function () {
  assert.equal(R.isGone({ ok: false, reason: 'ENOENT', filePath: at('a.md') }), true);
  assert.equal(R.isGone({ ok: false, reason: 'EACCES', filePath: at('a.md') }), false);
  assert.equal(R.isGone({ ok: true, filePath: at('a.md') }), false);
  assert.equal(R.isGone(null), false);
});

// ADR 0057's amendment of 25 December 2026: a listed path is trusted for reading, so what the page
// names is compared with the list exactly, after the same normalising, and main keeps its own entry.
test('the list\'s own entry is given for a path that is in it, and nothing for any other', function () {
  var recent = [at('a.md'), at('b.md')];
  assert.equal(R.entry(recent, at('a.md')), at('a.md'));
  assert.equal(R.entry(recent, '/home/ann/x/../b.md'), at('b.md'), 'the same file by another spelling');
  [at('c.md'), at('a.md.bak'), at('a'), at(''), at('a.md') + path.sep + 'x', 'a.md', '', null, undefined, 7, {}, [at('a.md')]].forEach(function (p) {
    assert.equal(R.entry(recent, p), '', String(p));
  });
  assert.equal(R.entry(null, at('a.md')), '');
  assert.equal(R.entry([at('a.md'), 7, 'relative.md'], 'relative.md'), '', 'a stored entry that is not a full path is no entry');
});

test('case is a difference except on Windows, where the entry given is still the stored one', function () {
  assert.equal(R.entry([at('Report.md')], at('report.md'), false), '');
  assert.equal(R.entry([at('Report.md')], at('REPORT.md'), true), at('Report.md'));
});

test('a path beyond the eight kept is not in the list, however it is stored', function () {
  var many = [];
  for (var i = 0; i < 12; i += 1) many.push(at(i + '.md'));
  assert.equal(R.entry(many, at('7.md')), at('7.md'));
  assert.equal(R.entry(many, at('8.md')), '');
});
