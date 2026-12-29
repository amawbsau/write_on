'use strict';

// The app's name is drafti.ng, written lower case wherever it stands (docs/adr/0093; stream #416).
// The words a person reads never say the old name. What a device, an account or a server already
// holds under the old name stays until the owner decides each (ADR 0093, "Not changed here"):
// those are named in KEPT, each with its reason.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');
var OLD = /Write_On/;

// Where the words a person reads are written.
var PLACES = ['src', 'src/styles', 'electron', 'server/lib'];

// The old name inside these is a file's name or a stored name, not the app speaking of itself.
var KEPT = [
  /Start_Write_On_Browser\.bat/g, // the launcher's file name, which people keep
  /Write_On\.exe/g, // the desktop app's file name, from package.json's productName
  /<meta name="apple-mobile-web-app-title" content="Write_On" \/>/g, // an installed iPad app's name, with the manifest
  /rpName: 'Write_On'/g // sent to a passkey's device when one is made
];

function filesIn(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter(function (entry) { return entry.isFile() && /\.(js|html|css)$/.test(entry.name); })
    .map(function (entry) { return dir + '/' + entry.name; });
}

// A line's words without its comment: a whole-line comment says nothing to a person, nor does
// what follows code on its line.
function spoken(line) {
  if (/^\s*(\/\/|\/\*|\*|<!--)/.test(line)) return '';
  var kept = KEPT.reduce(function (text, pattern) { return text.replace(pattern, ''); }, line);
  return kept.replace(/;\s*\/\/.*$/, ';').replace(/,\s*\/\/.*$/, ',');
}

function oldNames(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n')
    .map(function (line, i) { return OLD.test(spoken(line)) ? file + ':' + (i + 1) + ': ' + line.trim().slice(0, 120) : ''; })
    .filter(Boolean);
}

test('the words a person reads never call the app Write_On', function () {
  var found = PLACES.map(filesIn).reduce(function (all, files) { return all.concat(files); }, [])
    .map(oldNames).reduce(function (all, lines) { return all.concat(lines); }, []);
  assert.deepEqual(found, []);
});

test('the name is written lower case, at the start of a sentence too', function () {
  var page = fs.readFileSync(path.join(ROOT, 'src/template.html'), 'utf8');
  assert.match(page, /<title>drafti\.ng<\/title>/);
  assert.match(page, /<p class="wo-setting-note">drafti\.ng is a writing app that works offline/);
  assert.doesNotMatch(page, /Drafti\.ng|DRAFTI\.NG/);
});
