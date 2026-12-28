'use strict';

// Corners follow the tokens (stream #309, slice T3). A corner is a token from tokens.css, so a
// theme can round the whole app by setting eight numbers; what stays a number is nothing (0), a
// circle (a percentage), a mark in the writing or a thin bar (3 px and under) and the few listed
// here with their reasons. A theme's own stylesheet (src/styles/themes/) may write its own numbers. The tokens' own values are the numbers the stylesheets had before they
// were tokens, so the five themes that do not set them look as they did.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');

var STYLES = path.resolve(__dirname, '..', 'src', 'styles');
var TOCK = 'themes/tock.css';
var FIZZY = 'themes/fizzy.css';

/** The numbers every theme but the cream one has. */
var DEFAULTS = {
  '--wo-radius-sm': '4px',
  '--wo-radius': '6px',
  '--wo-radius-lg': '8px',
  '--wo-radius-inner': '5px',
  '--wo-radius-field': '7px',
  '--wo-radius-menu': '9px',
  '--wo-radius-card': '10px',
  '--wo-radius-dialog': '12px',
  '--wo-radius-sheet': '14px',
  '--wo-radius-pill': '999px'
};

/** The cream theme's: cards 20, fields 14, small controls 10, as the check-in has them. */
var CREAM = {
  '--wo-radius-sm': '10px',
  '--wo-radius': '14px',
  '--wo-radius-lg': '20px',
  '--wo-radius-inner': '10px',
  '--wo-radius-field': '14px',
  '--wo-radius-menu': '14px',
  '--wo-radius-card': '20px',
  '--wo-radius-dialog': '20px',
  '--wo-radius-sheet': '20px'
};

/** The Fizzy look's (stream #309, T8): cards nearly square, fields and menus 8, dialogs 16, as Fizzy's source has them. */
var BOARD = {
  '--wo-radius-sm': '4px',
  '--wo-radius': '6px',
  '--wo-radius-lg': '4px',
  '--wo-radius-inner': '5px',
  '--wo-radius-field': '8px',
  '--wo-radius-menu': '8px',
  '--wo-radius-card': '4px',
  '--wo-radius-dialog': '16px',
  '--wo-radius-sheet': '16px'
};

/** Numbers kept on purpose, as "file selector": why. */
var KEPT = {
  'dialogs.css .wo-switch': '10px', // half its 20 px height: a switch is round in every theme
  'dialogs.css .wo-typeface-choice': '0.5rem', // follows the reader's own text size, as its padding does
  'finish.css .wo-toast-stay': '18px', // a toast of several lines: a pill's corner would cut its words
  'lab.css html[data-theme="jason-midnight"] .wo-lab-folded .wo-finding-card': '10px' // Midnight blue's own
};

function read(name) {
  return fs.readFileSync(path.join(STYLES, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Every declaration in a stylesheet as { selector, property, value }; a nested rule's selector is its own. */
function declarations(css) {
  var found = [];
  var selectors = [];
  var text = '';
  css.split('').forEach(function (ch) {
    if (ch === '{') {
      selectors.push(text.trim().replace(/\s+/g, ' '));
      text = '';
    } else if (ch === '}' || ch === ';') {
      var colon = text.indexOf(':');
      if (colon !== -1) {
        found.push({ selector: selectors[selectors.length - 1], property: text.slice(0, colon).trim(), value: text.slice(colon + 1).trim() });
      }
      text = '';
      if (ch === '}') selectors.pop();
    } else {
      text += ch;
    }
  });
  return found;
}

function tokensSetBy(name, selectorTest) {
  var set = {};
  declarations(read(name)).forEach(function (d) {
    if (/^--wo-radius/.test(d.property) && selectorTest(d.selector)) set[d.property] = d.value;
  });
  return set;
}

function isRadius(d) { return /^border(-[a-z]+)*-radius$/.test(d.property); }

/** A part of a radius that may stay a number: 0, a percentage, or 3 px and under. */
function isPlainPart(part) {
  if (part === '0' || /^\d+(\.\d+)?%$/.test(part)) return true;
  var px = /^(\d+(\.\d+)?)px$/.exec(part);
  return Boolean(px) && Number(px[1]) <= 3;
}

test('the corner tokens keep the numbers the stylesheets had', function () {
  assert.deepEqual(tokensSetBy('tokens.css', function (selector) { return selector === ':root'; }), DEFAULTS);
});

test('only the cream and Fizzy themes set a corner token: the other themes keep the root\'s', function () {
  build.CSS_FILES.forEach(function (name) {
    var set = tokensSetBy(name, function (selector) { return selector !== ':root'; });
    if (name === TOCK || name === FIZZY) return;
    assert.deepEqual(set, {}, name + ' sets a corner token');
  });
});

test('the cream theme rounds the app by the tokens: cards 20, fields 14, small controls 10', function () {
  var set = tokensSetBy(TOCK, function (selector) {
    return selector === 'html[data-theme="tock-light"], html[data-theme="tock-dark"]';
  });
  assert.deepEqual(set, CREAM);
});

test('the Fizzy theme rounds the app by the tokens: cards 4, fields 8, dialogs 16', function () {
  var set = tokensSetBy(FIZZY, function (selector) {
    return selector === 'html[data-theme="fizzy-light"], html[data-theme="fizzy-dark"]';
  });
  assert.deepEqual(set, BOARD);
});

test('outside a theme\'s own stylesheet a corner is a token; a number stays only for nothing, a circle, a mark, or a listed reason', function () {
  var strays = [];
  var kept = {};
  build.CSS_FILES.filter(function (name) { return !/^themes\//.test(name); }).forEach(function (name) {
    declarations(read(name)).filter(isRadius).forEach(function (d) {
      var value = d.value.replace(/\s*!important$/, '');
      var key = name + ' ' + d.selector;
      if (KEPT[key] === value) { kept[key] = value; return; }
      value.split(/\s+/).forEach(function (part) {
        var token = /^var\((--wo-radius[a-z-]*)\)$/.exec(part);
        if (token ? !(token[1] in DEFAULTS) : !isPlainPart(part)) strays.push(key + ' { ' + d.property + ': ' + d.value + ' }');
      });
    });
  });
  assert.deepEqual(strays, []);
  assert.deepEqual(kept, KEPT, 'every listed number is still in the stylesheets');
});
