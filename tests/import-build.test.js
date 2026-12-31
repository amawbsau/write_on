'use strict';

// Importing a hand-edited build back into src/ (scripts/import-build.js, ADR 0004).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');
var Policy = require('../scripts/page-policy.js');
var Import = require('../scripts/import-build.js');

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
  var rule = 'html:is([data-theme="tock-light"], [data-theme="tock-dark"]) .wo-block[data-type="h1"] .wo-editable {';
  assert.ok(read('styles/themes/tock.css').indexOf(rule) > 200, 'past the opening the split looks for');
  var html = build.buildHtmlString().replace(rule, rule + ' /* edited by hand */');
  var parts = Import.split(html);
  assert.deepEqual(Import.changedParts(parts), ['styles/themes/tock.css']);
  assert.ok(parts['styles/themes/tock.css'].indexOf('/* edited by hand */') !== -1);
});

test('the label Office or Edge adds on save is not imported', function () {
  var html = build.buildHtmlString().replace('<head>', '<head><meta name="MSRAI_Label_x_AI_Disclosure" content="Made with AI">');
  assert.deepEqual(Import.changedParts(Import.split(html)), []);
});

test('a copy of the page as it ships comes back, its policy as it was, edited or taken out', function () {
  var html = build.buildHtmlString();
  var shipped = Policy.byHash(html);
  assert.notEqual(shipped, html);
  [
    shipped,
    shipped.replace(/'sha256-[^']*'/, "'unsafe-inline'"),
    shipped.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, ''),
    shipped.replace(Policy.META, '').replace('</head>\n\n', '</head>\n')
  ].forEach(function (copy, i) {
    assert.deepEqual(Import.changedParts(Import.split(copy)), [], 'copy ' + i);
    assert.ok(Import.asBuilt(copy) === html, 'a fresh build reproduces copy ' + i);
  });
});

test('a copy built before a module existed is refused, with the git steps to merge it', function () {
  var html = build.buildHtmlString().replace(read('storage-policy.js').slice(0, 200), '/* older */');
  assert.throws(function () { Import.split(html); }, /no src\/storage-policy\.js as it is today[\s\S]*git merge/);
});
