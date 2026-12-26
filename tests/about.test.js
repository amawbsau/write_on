'use strict';

// What Help › About Write_On is told by the desktop app (EL-12, ADR 0051): the version, where new
// versions are published, and the licences of the files shipped beside the page.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var A = require('../electron/about.js');

var ROOT = path.resolve(__dirname, '..');

function readFrom(files) {
  return function (rel) {
    if (!(rel in files)) throw new Error('ENOENT ' + rel);
    return files[rel];
  };
}

test('About is told the name and the version; where new versions are published is empty while they are published nowhere (OQ-28 C)', function () {
  var info = A.aboutInfo('1.2.3', readFrom({}));
  assert.equal(info.name, 'Write_On');
  assert.equal(info.version, '1.2.3');
  assert.equal(info.releases, '', 'naming a place in about.js puts the line back');
});

test('the licences of the drawing bundle and of the dictionaries are read from the shipped files', function () {
  var info = A.aboutInfo('1.0.0', readFrom({ 'drawing/THIRD-PARTY-LICENSES.txt': 'drawing words', 'dictionaries/LICENSES.txt': 'dictionary words' }));
  assert.deepEqual(info.licences, [
    { title: 'The drawing bundle (Excalidraw, React and their fonts)', text: 'drawing words' },
    { title: 'The spelling dictionaries', text: 'dictionary words' }
  ]);
});

test('a licence file that can\'t be read is left out, not shown empty', function () {
  var info = A.aboutInfo('1.0.0', readFrom({ 'dictionaries/LICENSES.txt': 'dictionary words' }));
  assert.deepEqual(info.licences.map(function (l) { return l.text; }), ['dictionary words']);
  assert.deepEqual(A.aboutInfo('1.0.0', readFrom({ 'drawing/THIRD-PARTY-LICENSES.txt': '  ' })).licences, []);
});

test('every licence file About reads is in the repository and shipped in the package', function () {
  var SHIPPED = require('../scripts/build-win.js').SHIPPED;
  A.LICENCE_FILES.forEach(function (entry) {
    assert.ok(fs.existsSync(path.join(ROOT, entry.file)), entry.file);
    assert.ok(SHIPPED.test('/' + entry.file), entry.file + ' is in app.asar');
  });
});

test('a version or a file that is not there reads as nothing', function () {
  var info = A.aboutInfo(undefined, function () { return null; });
  assert.equal(info.version, '');
  assert.deepEqual(info.licences, []);
});
