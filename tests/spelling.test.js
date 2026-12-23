'use strict';

// The desktop app's spelling languages and the dictionaries it ships (EL-18, EE-04, ADR 0051):
// which languages are offered, which are checked for a profile, and the shipped .bdic files put
// where Chromium looks before it would ask the network for them.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');

var S = require('../electron/spelling.js');
var manifest = require('../dictionaries/manifest.json');

var ROOT = path.resolve(__dirname, '..');
var SHIPPED = path.join(ROOT, 'dictionaries');
var TWO = { languages: [{ code: 'en-US', name: 'English (United States)', file: 'a.bdic' }, { code: 'en-GB', name: 'English (United Kingdom)', file: 'b.bdic' }] };

function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-spelling-')); }

test('the languages offered are the manifest\'s, by code and name', function () {
  assert.deepEqual(S.offered(TWO), [{ code: 'en-US', name: 'English (United States)' }, { code: 'en-GB', name: 'English (United Kingdom)' }]);
  assert.deepEqual(S.offered(null), []);
});

test('only shipped languages are kept of what is asked for, once each, in the order asked', function () {
  assert.deepEqual(S.clean(['en-GB', 'fr-FR', 'en-US', 'en-GB'], TWO), ['en-GB', 'en-US']);
  assert.deepEqual(S.clean('en-GB', TWO), []);
  assert.deepEqual(S.clean([null, 7, {}], TWO), []);
  assert.deepEqual(S.clean(undefined, TWO), []);
});

test('the stored choice is checked; a profile with none starts with the system\'s language where it is shipped', function () {
  assert.deepEqual(S.chosen({ spellLanguages: ['en-GB', 'en-US'] }, 'en-US', TWO), ['en-GB', 'en-US']);
  assert.deepEqual(S.chosen({}, 'en-GB', TWO), ['en-GB']);
  assert.deepEqual(S.chosen(null, 'en-US', TWO), ['en-US']);
});

test('a stored choice of nothing shipped falls back as a new profile does', function () {
  assert.deepEqual(S.chosen({ spellLanguages: ['de-DE'] }, 'en-GB', TWO), ['en-GB']);
});

test('a system language that is not shipped gets the nearest: its own language, else the first offered', function () {
  assert.deepEqual(S.chosen({}, 'en-NZ', manifest), ['en-GB'], 'English away from North America is checked as British');
  assert.deepEqual(S.chosen({}, 'en', manifest), ['en-US']);
  assert.deepEqual(S.chosen({}, 'fr-FR', manifest), [manifest.languages[0].code]);
  assert.deepEqual(S.chosen({}, '', manifest), [manifest.languages[0].code]);
  assert.deepEqual(S.chosen({}, 'en-NZ', { languages: [{ code: 'en-US', name: 'x', file: 'a.bdic' }] }), ['en-US']);
  assert.deepEqual(S.chosen({}, 'en-US', { languages: [] }), []);
});

test('installing copies every shipped dictionary into the profile, and leaves one already there alone', function () {
  var to = path.join(tempDir(), 'Dictionaries');
  assert.deepEqual(S.install(fs, SHIPPED, to, manifest), manifest.languages.map(function (l) { return l.code; }));
  manifest.languages.forEach(function (l) {
    assert.ok(fs.readFileSync(path.join(to, l.file)).equals(fs.readFileSync(path.join(SHIPPED, l.file))), l.file);
  });
  var first = path.join(to, manifest.languages[0].file);
  var stamp = new Date(2001, 0, 1);
  fs.utimesSync(first, stamp, stamp);
  S.install(fs, SHIPPED, to, manifest);
  assert.equal(fs.statSync(first).mtime.getTime(), stamp.getTime(), 'a file of the same size is not written again');
});

test('a dictionary of another size in the profile (a cut-off download) is replaced', function () {
  var to = tempDir();
  var l = manifest.languages[0];
  fs.writeFileSync(path.join(to, l.file), 'half');
  S.install(fs, SHIPPED, to, manifest);
  assert.ok(fs.readFileSync(path.join(to, l.file)).equals(fs.readFileSync(path.join(SHIPPED, l.file))));
});

test('a dictionary that can\'t be put in place is left out of what is ready, and nothing throws', function () {
  var to = tempDir();
  var ready = S.install(fs, SHIPPED, to, { languages: [{ code: 'xx-XX', name: 'Missing', file: 'missing.bdic' }].concat(manifest.languages.slice(0, 1)) });
  assert.deepEqual(ready, [manifest.languages[0].code]);
  var blocked = path.join(tempDir(), 'a-file');
  fs.writeFileSync(blocked, '');
  assert.deepEqual(S.install(fs, SHIPPED, blocked, manifest), [], 'the profile\'s folder can\'t be made');
});

test('the committed dictionaries are the manifest\'s files, of the Electron that is installed', function () {
  assert.equal(manifest.electron, require('electron/package.json').version, 'run npm run build:dictionaries after an Electron upgrade: Chromium names dictionaries by version');
  var onDisk = fs.readdirSync(SHIPPED).filter(function (n) { return n.endsWith('.bdic'); }).sort();
  assert.deepEqual(onDisk, manifest.languages.map(function (l) { return l.file; }).sort());
  manifest.languages.forEach(function (l) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(SHIPPED, l.file))).digest('hex'), l.sha256, l.file);
    assert.match(l.file, new RegExp('^' + l.code + '-\\d+-\\d+\\.bdic$'));
  });
});

test('every shipped dictionary has its licence and source recorded, and the licence file names it', function () {
  var licences = fs.readFileSync(path.join(SHIPPED, 'LICENSES.txt'), 'utf8');
  assert.match(manifest.archive, /^https:\/\/github\.com\/electron\/electron\/releases\/download\/v/);
  assert.match(manifest.archiveSha256, /^[0-9a-f]{64}$/);
  manifest.languages.forEach(function (l) {
    assert.ok(l.licence && l.source, l.code + ' has a licence and a source in the manifest');
    assert.ok(licences.includes(l.file), 'LICENSES.txt names ' + l.file);
  });
});

test('the build takes the newest file for a language and the archive\'s published sum', function () {
  var B = require('../scripts/build-dictionaries.js');
  assert.equal(B.fileFor('uk-UA', ['uk-UA-4-0.bdic', 'uk-UA-5-0.bdic', 'en-GB-oxendict-10-2.bdic']), 'uk-UA-5-0.bdic');
  assert.equal(B.fileFor('en-GB', ['en-GB-oxendict-10-2.bdic', 'en-GB-10-1.bdic', 'en-GB-10-2.bdic']), 'en-GB-10-2.bdic');
  assert.throws(function () { B.fileFor('xx-XX', ['en-GB-10-2.bdic']); }, /no dictionary for xx-XX/);
  assert.equal(B.publishedSum('aa *electron.zip\nbb *hunspell_dictionaries.zip\n'), 'bb');
  assert.throws(function () { B.publishedSum('aa *electron.zip\n'); }, /does not list/);
});

test('the build reads the pinned commit from Chromium\'s DEPS and writes each dictionary\'s README and COPYING into the licence file', function () {
  var B = require('../scripts/build-dictionaries.js');
  var deps = "  'src/third_party/hunspell_dictionaries':\n    Var('chromium_git') + '/chromium/deps/hunspell_dictionaries.git' + '@' + '" + new Array(41).join('a') + "',\n";
  assert.equal(B.pinnedCommit(deps), new Array(41).join('a'));
  assert.throws(function () { B.pinnedCommit('nothing'); }, /does not pin/);
  var text = B.licencesText({ electron: '1.0.0', archive: 'https://example.test/a.zip', archiveSha256: 'ff', sourceCommit: 'abc', languages: [{ code: 'en-GB', name: 'English (United Kingdom)', file: 'en-GB-1-0.bdic', licence: 'Free.', sha256: 'ee' }] }, { 'en-GB': 'The README\n' }, 'The COPYING\n');
  assert.match(text, /en-GB-1-0\.bdic: English \(United Kingdom\)\. Free\. SHA-256 ee\./);
  assert.match(text, /en-GB-1-0\.bdic: README_en_GB\.txt\n=+\n\nThe README\n\n=+\nCOPYING/);
  assert.ok(text.endsWith('The COPYING\n'));
});

test('the licence file carries each dictionary\'s notices and the terms of the words Chromium added', function () {
  var licences = fs.readFileSync(path.join(SHIPPED, 'LICENSES.txt'), 'utf8');
  assert.ok(licences.includes(manifest.sourceCommit));
  assert.match(licences, /Copyright 2000-2018 by Kevin Atkinson/);
  assert.match(licences, /Permission to use, copy, modify, distribute and sell these word\s+lists/);
  assert.match(licences, /MOZILLA PUBLIC LICENSE/);
  assert.match(licences, /GNU LESSER GENERAL PUBLIC LICENSE/);
});
