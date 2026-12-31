'use strict';

// The cut, removal 18 (ADR 0095): with warm paper gone no look borrows another's colours. What every
// look rests on is in :root (src/styles/tokens.css), with no colour in it; each look sets every
// colour the stylesheets ask for.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var CSS_FILES = require('../scripts/build-single-html.js').CSS_FILES;
var View = require('../src/settings-view.js');

function cssOf(name) {
  return fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
}

var css = CSS_FILES.map(cssOf).join('\n');

/** The custom properties set by the rules one of whose selectors is exactly `selector`: { name: value }. */
function setBy(selector, sheet) {
  var out = {};
  Array.from((sheet || css).matchAll(/([^{}]+)\{([^{}]*)\}/g)).forEach(function (rule) {
    if (rule[1].split(',').map(function (s) { return s.trim(); }).indexOf(selector) === -1) return;
    Array.from(rule[2].matchAll(/(--wo-[\w-]+)\s*:\s*([^;]+);/g)).forEach(function (m) { out[m[1]] = m[2]; });
  });
  return out;
}

var BASE = setBy(':root');
var LOOKS = View.THEMES.map(function (t) { return { id: t.id, sets: setBy('html[data-theme="' + t.id + '"]') }; });

test('the base holds no colour, and names no look that is gone', function () {
  var base = setBy(':root', cssOf('tokens.css')); // what kinds of finding are coloured in is in bars.css, by data-scheme
  assert.ok(Object.keys(base).length > 30);
  Object.keys(base).forEach(function (name) { assert.doesNotMatch(base[name], /#[0-9a-f]{3,8}\b|rgba?\(|url\(/i, name); });
  assert.deepEqual(Array.from(css.matchAll(/data-theme="([^"]+)"/g)).map(function (m) { return m[1]; })
    .filter(function (id) { return !View.themeFor(id); }), []);
});

test('every look sets the colours the others set', function () {
  var own = /^--wo-(tock-|radius|font-|on-hl$|danger-label$)/; // the check-in's corners and face, and what is read with a fallback
  var all = new Set(LOOKS.flatMap(function (l) { return Object.keys(l.sets); }).filter(function (n) { return !own.test(n); }));
  assert.ok(all.size >= 32, String(all.size));
  LOOKS.forEach(function (l) {
    assert.deepEqual(Array.from(all).filter(function (name) { return !l.sets[name]; }), [], l.id);
  });
});

test('nothing a rule asks for without a fallback is left unset in a look', function () {
  var asked = new Set(Array.from(css.matchAll(/var\((--wo-[\w-]+)\)/g)).map(function (m) { return m[1]; }));
  LOOKS.forEach(function (l) {
    var lookOnly = Array.from(asked).filter(function (name) {
      return !BASE[name] && LOOKS.some(function (other) { return other.sets[name]; }) && !/^--wo-(tock-|on-hl$)/.test(name);
    });
    assert.deepEqual(lookOnly.filter(function (name) { return !l.sets[name]; }), [], l.id);
  });
});
