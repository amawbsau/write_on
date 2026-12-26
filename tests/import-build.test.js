'use strict';

// Importing a hand-edited build back into src/ (scripts/import-build.js, ADR 0004).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');
var Import = require('../scripts/import-build.js');
var Policy = require('../scripts/page-policy.js');

var SRC = path.resolve(__dirname, '..', 'src');
var read = function (name) { return fs.readFileSync(path.join(SRC, name), 'utf8'); };

test('a fresh build splits back into exactly the files it was built from', function () {
  var parts = Import.split(build.buildHtmlString());
  Object.keys(parts).forEach(function (name) {
    assert.ok(parts[name] === read(name), name + ' round-trips');
  });
  var styles = build.CSS_FILES.map(function (name) { return 'styles/' + name; });
  assert.deepEqual(Object.keys(parts).sort(), ['template.html'].concat(styles, build.SOURCE_SCRIPTS).sort());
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

test('an edit to a rule is found in the stylesheet file of its place', function () {
  var rule = 'html[data-theme="jason-midnight"] .wo-topbar {';
  assert.ok(read('styles/themes/midnight.css').indexOf(rule) > 200, 'past the opening the split looks for');
  var html = build.buildHtmlString().replace(rule, rule + ' /* edited by hand */');
  var parts = Import.split(html);
  assert.deepEqual(Import.changedParts(parts), ['styles/themes/midnight.css']);
  assert.ok(parts['styles/themes/midnight.css'].indexOf('/* edited by hand */') !== -1);
});

test('the label Office or Edge adds on save is not imported', function () {
  var html = build.buildHtmlString().replace('<head>', '<head><meta name="MSRAI_Label_x_AI_Disclosure" content="Made with AI">');
  assert.deepEqual(Import.changedParts(Import.split(html)), []);
});

test('a copy built before a module existed is refused, with the git steps to merge it', function () {
  var html = build.buildHtmlString().replace(read('storage-policy.js').slice(0, 200), '/* older */');
  assert.throws(function () { Import.split(html); }, /no src\/storage-policy\.js as it is today[\s\S]*git merge/);
});

test('the page’s policy is the build’s to write: a copy whose script was edited imports without it', function () {
  var html = build.buildHtmlString().replace('var STORAGE_SETTINGS_KEY', '// edited by hand\n  var STORAGE_SETTINGS_KEY');
  assert.deepEqual(Import.changedParts(Import.split(html)), ['app.js']);
  // Its owner takes the policy line out to run the edited copy (the line says so): it comes back at the import.
  assert.deepEqual(Import.changedParts(Import.split(html.replace(Policy.META, ''))), ['app.js']);
});
