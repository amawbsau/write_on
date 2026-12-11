'use strict';

// Importing a hand-edited build back into src/ (scripts/import-build.js, ADR 0004).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');
var Import = require('../scripts/import-build.js');

var SRC = path.resolve(__dirname, '..', 'src');
var read = function (name) { return fs.readFileSync(path.join(SRC, name), 'utf8'); };

test('a fresh build splits back into exactly the files it was built from', function () {
  var parts = Import.split(build.buildHtmlString());
  Object.keys(parts).forEach(function (name) {
    assert.ok(parts[name] === read(name), name + ' round-trips');
  });
  assert.deepEqual(Object.keys(parts).sort(), ['styles.css', 'template.html'].concat(build.SOURCE_SCRIPTS).sort());
  assert.deepEqual(Import.changedParts(parts), []);
});

test('edits to the built copy are found in the file they belong to', function () {
  var html = build.buildHtmlString()
    .replace('var STORAGE_SETTINGS_KEY', '// edited by hand\n  var STORAGE_SETTINGS_KEY')
    .replace('<title>', '<title>Edited ');
  var parts = Import.split(html);
  assert.deepEqual(Import.changedParts(parts).sort(), ['app.js', 'template.html']);
  assert.ok(parts['app.js'].indexOf('// edited by hand') !== -1);
});

test('the label Office or Edge adds on save is not imported', function () {
  var html = build.buildHtmlString().replace('<head>', '<head><meta name="MSRAI_Label_x_AI_Disclosure" content="Made with AI">');
  assert.deepEqual(Import.changedParts(Import.split(html)), []);
});

test('a copy built before a module existed is refused, with the git steps to merge it', function () {
  var html = build.buildHtmlString().replace(read('storage-policy.js').slice(0, 200), '/* older */');
  assert.throws(function () { Import.split(html); }, /no src\/storage-policy\.js as it is today[\s\S]*git merge/);
});
