'use strict';

// The stylesheet is one file per place under src/styles/, joined in CSS_FILES order (ADR 0033).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');

var STYLES = path.resolve(__dirname, '..', 'src', 'styles');

function cssFilesUnder(dir, prefix) {
  return fs.readdirSync(dir, { withFileTypes: true }).reduce(function (found, entry) {
    var name = prefix + entry.name;
    if (entry.isDirectory()) return found.concat(cssFilesUnder(path.join(dir, entry.name), name + '/'));
    return entry.name.endsWith('.css') ? found.concat(name) : found;
  }, []);
}

test('every stylesheet under src/styles/ is built, once', function () {
  assert.deepEqual(build.CSS_FILES.slice().sort(), cssFilesUnder(STYLES, '').sort());
  assert.equal(new Set(build.CSS_FILES).size, build.CSS_FILES.length);
});

test('the page carries the stylesheets in CSS_FILES order, each once', function () {
  var css = build.stylesCss();
  var html = build.buildHtmlString();
  assert.ok(html.indexOf(css) !== -1, 'the joined stylesheets are in the page whole');
  var at = 0;
  build.CSS_FILES.forEach(function (name) {
    var text = fs.readFileSync(path.join(STYLES, name), 'utf8');
    var found = css.indexOf(text, at);
    assert.equal(found, at, name + ' follows the file before it');
    at = found + text.length + build.CSS_JOIN.length;
  });
});

test('each stylesheet ends with one newline, so the joins leave one blank line between places', function () {
  build.CSS_FILES.forEach(function (name) {
    var text = fs.readFileSync(path.join(STYLES, name), 'utf8');
    assert.ok(/[^\n]\n$/.test(text), name + ' ends with a single newline');
  });
});
