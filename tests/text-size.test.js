'use strict';

// The text-size step reaches every place (stream #259, slice Q2; OQ-06 A). The words around the
// page follow Settings › Text size a step at a time: --wo-chrome-step is 0, 1 or 2 px on <html>,
// and a size takes it as calc(<size> + var(--wo-chrome-step)) (P7 for the bar, F6 for the menus
// and dialogs, Q2 for the rest). So that a new place cannot be forgotten silently, every size
// written in the stylesheets is one of three things:
//   - a size that carries the step (Midnight blue's own, drawn at a text size where the step is
//     already 1, hold to that drawing and grow at the largest);
//   - a size that follows something else: inherit, em or a percentage (its parent's), a token,
//     or nothing (0);
//   - a size listed here with the reason it stays.
// What this cannot see is a place with no size of its own that inherits the body's 14 px:
// tests/december-f6.journey.test.js measures the places as drawn and would say so.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');

var STYLES = path.resolve(__dirname, '..', 'src', 'styles');
var STEP = 'var(--wo-chrome-step)';

// Why a size stays as written.
var PAGE = 'what is on the page: its text, its marks and what is drawn among them follow the page\'s own size';
var HAND = 'Review ink and the handwriting of the positioning notes: drawn to sit on the page';
var GLYPH = 'an icon drawn as a letter: its size is its box';
var SAMPLE = 'a sample of the page\'s own text in Settings';
var TOUCH = 'by touch a field is 16 px, the least iOS leaves unzoomed';
var ROOT = 'the size everything starts from: the step is added place by place';

/** Sizes kept on purpose, as "file selector": why. Paper (print.css) is not the screen and is left whole. */
var KEPT = {
  'base.css html, body': ROOT,
  'alternatives.css .wo-alt-badge': PAGE,
  'bars.css .wo-cadence-len': PAGE,
  'bars.css .wo-abstract-pill': PAGE,
  'bars.css .wo-spine-move': PAGE,
  'bars.css .wo-ear-stumble-badge': PAGE,
  'editor.css .wo-gutter-btn': GLYPH,
  'figures.css .wo-inline-image-caption': PAGE,
  'figures.css .wo-inline-image-missing': PAGE,
  'source-view.css .wo-source-textarea': PAGE,
  'review-ink.css .wo-shown-note': HAND,
  'review-ink.css .wo-hand-num': HAND,
  'review-ink.css .wo-hand-note': HAND,
  'review-ink.css .wo-hand-tally': HAND,
  'positioning.css .wo-law-asks, .wo-ladder-asks': HAND,
  'positioning.css .wo-ladder-field': HAND,
  'positioning.css .wo-ladder-name': HAND,
  'buttons.css .wo-icon-btn': GLYPH,
  'buttons.css .wo-icon-btn-sm': GLYPH,
  'dialogs.css .wo-settings-tab::after': GLYPH,
  'minimal-chrome.css .wo-win-btn': GLYPH,
  'lab-beside-page.css .wo-min-leave .wo-min-leave-x': GLYPH,
  'dialogs.css .wo-marker-sample': SAMPLE,
  'dialogs.css .wo-typeface-sample': SAMPLE,
  'dialogs.css .wo-typeface-note': SAMPLE,
  'dialogs.css .wo-blind-prose': SAMPLE,
  'phone.css :where(html[data-pointer="touch"]) .wo-title-input, :where(html[data-pointer="touch"]) .wo-alt-option-input, :where(html[data-pointer="touch"]) .wo-alt-add-form input, :where(html[data-pointer="touch"]) .wo-overflow-scratchpad, :where(html[data-pointer="touch"]) .wo-card-editor, :where(html[data-pointer="touch"]) .wo-budget-row input, :where(html[data-pointer="touch"]) .wo-modal input[type="text"], :where(html[data-pointer="touch"]) .wo-modal input[type="password"], :where(html[data-pointer="touch"]) .wo-modal select': TOUCH,
  'phone.css html[data-pointer="touch"] #draftsSearchInput': TOUCH,
  'readwise.css :where(html[data-pointer="touch"]) .wo-rw-search input': TOUCH,
  'source-cards.css html[data-pointer="touch"] .wo-source-field :is(input, select, textarea)': TOUCH,
  'themes/midnight.css html[data-theme="jason-midnight"]:where([data-pointer="touch"]) #overflowInput': TOUCH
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
      if (colon !== -1 && selectors.length) {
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

/** The size a declaration sets: font-size's value, or the size in a font shorthand (before any /line-height). */
function sizeOf(d) {
  var value = d.value.replace(/\s*!important$/, '');
  if (d.property === 'font-size') return value;
  if (d.property !== 'font') return null;
  if (value.indexOf(STEP) !== -1) return STEP;
  var size = /(?:^|\s)(\d*\.?\d+(?:px|rem|pt|em|%))(?:\/\S+)?\s/.exec(value);
  return size ? size[1] : value; // "inherit" and the like
}

/** A size that is a fixed length of its own: px, rem or pt, and not nothing. */
function isFixed(size) {
  var length = /^(\d*\.?\d+)(px|rem|pt)$/.exec(size);
  return Boolean(length) && Number(length[1]) !== 0;
}

function carriesStep(size) {
  return size.indexOf(STEP) !== -1;
}

function sizes(name) {
  return declarations(read(name)).map(function (d) {
    return { key: name + ' ' + d.selector, property: d.property, value: d.value, size: sizeOf(d) };
  }).filter(function (d) { return d.size !== null; });
}

var SCREEN = build.CSS_FILES.filter(function (name) { return name !== 'print.css'; });

test('the step is nothing until the page\'s text is raised', function () {
  var root = declarations(read('tokens.css')).filter(function (d) { return d.selector === ':root' && d.property === '--wo-chrome-step'; });
  assert.deepEqual(root.map(function (d) { return d.value; }), ['0px']);
});

test('every fixed size on screen carries the step, or is listed with the reason it stays', function () {
  var strays = [];
  var kept = {};
  SCREEN.forEach(function (name) {
    sizes(name).forEach(function (d) {
      if (!isFixed(d.size)) return;
      if (d.key in KEPT) { kept[d.key] = KEPT[d.key]; return; }
      strays.push(d.key + ' { ' + d.property + ': ' + d.value + ' }');
    });
  });
  assert.deepEqual(strays, []);
  assert.deepEqual(kept, KEPT, 'every listed size is still in the stylesheets');
});

test('a size that carries the step adds it to a length: calc(<size> + var(--wo-chrome-step))', function () {
  var odd = [];
  SCREEN.forEach(function (name) {
    sizes(name).forEach(function (d) {
      if (!carriesStep(d.value)) return;
      if (!/calc\(\d*\.?\d+(px|rem) \+ var\(--wo-chrome-step\)\)/.test(d.value)) odd.push(d.key + ' { ' + d.property + ': ' + d.value + ' }');
    });
  });
  assert.deepEqual(odd, []);
});

test('Midnight blue\'s own sizes hold to its drawing, made at 20 px where the step is 1: max(<drawn>, calc(<drawn less 1> + step))', function () {
  var odd = [];
  var held = 0;
  SCREEN.forEach(function (name) {
    sizes(name).forEach(function (d) {
      if (!carriesStep(d.value) || d.key.indexOf('jason-midnight') === -1) return;
      var m = /^max\((\d*\.?\d+)px, calc\((\d*\.?\d+)px \+ var\(--wo-chrome-step\)\)\)$/.exec(d.size);
      if (m && Number(m[1]) - Number(m[2]) === 1) held += 1; else odd.push(d.key + ' { ' + d.property + ': ' + d.value + ' }');
    });
  });
  assert.deepEqual(odd, []);
  assert.ok(held > 0, 'Midnight blue has sizes of its own');
});

test('a listed size is not also stepped: what stays, stays in every rule that names it', function () {
  var both = [];
  SCREEN.forEach(function (name) {
    sizes(name).forEach(function (d) {
      if (d.key in KEPT && carriesStep(d.value)) both.push(d.key);
    });
  });
  assert.deepEqual(both, []);
});

test('paper is left alone: nothing in print.css takes the step', function () {
  assert.equal(read('print.css').indexOf('--wo-chrome-step'), -1);
});
