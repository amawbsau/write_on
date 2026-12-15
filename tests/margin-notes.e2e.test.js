'use strict';

// Margin notes, by hand (issue #42, slice CM7), in jsdom: a Review setting, Tidy by default, that
// draws the Lab's findings as handwritten questions in the margin, each tagged with its idea's
// source, numbered, with a tally line, in the pen the author picks. Only in Review, only for a
// draft with its checks on. A note opens its tidy card; Esc closes the card, then hides the ink.
// The layout (where the notes and marks land) is held by the Chromium journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TEXT = [
  'We have built the best heating system in the north, and many families love it.',
  'Our team has worked on it for years.'
];

function draft(id, meta) {
  return {
    id: id, title: 'Launch page', updatedAt: 2, overflow: [], meta: meta,
    blocks: TEXT.map(function (t, i) { return { id: id + '-b' + i, type: 'p', variants: [t], activeVariant: 0 }; })
  };
}

var ON = { clearWriting: true };

function open(docs, settings) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  storage.writeon_settings_v1 = JSON.stringify(Object.assign({ viewMode: 'review' }, settings || {}));
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  var win = dom.window;
  return { win: win, doc: win.document, App: win.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function choose(ctx, id, value) {
  var select = byId(ctx, id);
  select.value = value;
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1') || '{}');
}

function notes(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'handInk').querySelectorAll('.wo-hand-note'));
}

function shown(ctx) {
  return !byId(ctx, 'handInk').classList.contains('wo-hidden') && notes(ctx).length > 0;
}

function escape(ctx) {
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

test('Tidy is the default: no ink in Review until Settings chooses By hand, which is stored', function () {
  var ctx = open([draft('doc-a', ON)]);
  assert.equal(byId(ctx, 'settingReviewNotes').value, 'tidy');
  assert.equal(byId(ctx, 'settingReviewPen').value, 'red');
  assert.equal(shown(ctx), false, 'Tidy draws nothing on the page');
  choose(ctx, 'settingReviewNotes', 'hand');
  assert.equal(stored(ctx).reviewNotes, 'hand');
  assert.equal(shown(ctx), true, 'By hand draws the notes');
  choose(ctx, 'settingReviewNotes', 'tidy');
  assert.equal(shown(ctx), false);
  assert.equal(stored(ctx).reviewNotes, 'tidy');
});

test('By hand: each note is numbered, asks its question and names its source; a tally line sums them up', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  var list = notes(ctx);
  var claim = list.filter(function (n) { return /Says who\?/.test(n.textContent); })[0];
  assert.ok(claim, 'the claim is asked: ' + list.map(function (n) { return n.textContent; }).join(' | '));
  assert.equal(claim.querySelector('.wo-hand-tag').textContent, 'Hopkins');
  assert.match(claim.querySelector('.wo-hand-q').textContent, /“the best”|“best”/);
  assert.deepEqual(list.map(function (n) { return n.querySelector('.wo-hand-n').textContent; }), list.map(function (_, i) { return String(i + 1); }));
  assert.equal(claim.getAttribute('aria-expanded'), 'false');
  var tally = byId(ctx, 'handInk').querySelector('.wo-hand-tally').textContent;
  assert.match(tally, /claims? to prove/);
  assert.match(tally, /you 0 · we 2\. Flip it\./);
  assert.ok(byId(ctx, 'handInk').classList.contains('wo-pen-red'), 'the red pen first');
});

test('the pen colour is the author’s choice, and stored', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  choose(ctx, 'settingReviewPen', 'blue');
  assert.equal(stored(ctx).reviewPen, 'blue');
  assert.ok(byId(ctx, 'handInk').classList.contains('wo-pen-blue'));
  assert.ok(!byId(ctx, 'handInk').classList.contains('wo-pen-red'));
});

test('nothing for a draft with its checks off, and nothing outside Review', function () {
  var ctx = open([draft('doc-a', {}), draft('doc-b', ON)], { reviewNotes: 'hand' });
  assert.equal(shown(ctx), false, 'checks off: no margin notes');
  assert.equal(byId(ctx, 'handInk').textContent, '', 'and no nudge to turn them on');
  ctx.App.switchDraft('doc-b');
  assert.equal(shown(ctx), true);
  ctx.App.setViewMode('write');
  assert.equal(shown(ctx), false, 'Write shows the text only');
  ctx.App.setViewMode('edits');
  assert.equal(shown(ctx), false);
  ctx.App.setViewMode('review');
  assert.equal(shown(ctx), true);
});

test('a note opens its tidy card; Esc closes the card, then hides the ink until asked back', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  var claim = notes(ctx).filter(function (n) { return /Says who\?/.test(n.textContent); })[0];
  claim.click();
  claim = notes(ctx).filter(function (n) { return /Says who\?/.test(n.textContent); })[0];
  var card = byId(ctx, 'handInk').querySelector('.wo-hand-card .wo-finding-card');
  assert.ok(card, 'the tidy card');
  assert.equal(card.getAttribute('data-lens'), 'claims');
  assert.equal(claim.getAttribute('aria-expanded'), 'true');
  claim.click();
  assert.equal(byId(ctx, 'handInk').querySelector('.wo-hand-card'), null, 'a second click puts it away');
  claim = notes(ctx).filter(function (n) { return /Says who\?/.test(n.textContent); })[0];
  claim.click();
  escape(ctx);
  assert.equal(byId(ctx, 'handInk').querySelector('.wo-hand-card'), null, 'Esc closes the card first');
  assert.equal(shown(ctx), true, 'and leaves the ink');
  escape(ctx);
  assert.equal(shown(ctx), false, 'Esc again hides the ink');
  var back = byId(ctx, 'handInk').querySelector('.wo-hand-show');
  assert.ok(back && !byId(ctx, 'handInk').classList.contains('wo-hidden'), 'a button brings it back');
  back.click();
  assert.equal(shown(ctx), true);
});

test('the ink follows the draft: a finding dealt with leaves the margin', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  var before = notes(ctx).length;
  var claim = notes(ctx).filter(function (n) { return /Says who\?/.test(n.textContent); })[0];
  claim.click();
  var ignore = Array.prototype.filter.call(byId(ctx, 'handInk').querySelectorAll('.wo-hand-card button'), function (b) {
    return b.textContent === 'Ignore';
  })[0];
  ignore.click();
  assert.equal(notes(ctx).length, before - 1);
  assert.ok(!notes(ctx).some(function (n) { return /Says who\?/.test(n.textContent); }));
});

test('with room beside the page, the notes go down the margin with an arrow each; marks are drawn on the words', function () {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft('doc-a', ON)] }) };
  storage.writeon_settings_v1 = JSON.stringify({ viewMode: 'review', reviewNotes: 'hand' });
  var dom = appDom.openApp({
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win.HTMLHtmlElement.prototype, 'clientWidth', { configurable: true, get: function () { return 1600; } });
      win.Range.prototype.getClientRects = function () { return [{ left: 10, top: 10, right: 50, bottom: 30, width: 40 }]; };
    }
  });
  var ctx = { win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  var box = byId(ctx, 'handInk');
  assert.ok(box.classList.contains('is-margin'), 'in the margin');
  assert.ok(notes(ctx).every(function (n) { return /px$/.test(n.parentNode.style.top); }), 'each note placed by its words');
  assert.equal(box.querySelectorAll('.wo-hand-arrow').length, notes(ctx).length, 'an arrow a note');
  assert.ok(box.querySelectorAll('.wo-hand-mark').length >= notes(ctx).length, 'a mark a note at least');
  assert.equal(box.querySelectorAll('.wo-hand-num').length, 0, 'no numbers by the marks: the arrows say it');
});

test('without room, the notes sit at the page’s foot and each mark carries its note’s number', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  var box = byId(ctx, 'handInk');
  assert.ok(!box.classList.contains('is-margin'));
  assert.equal(box.querySelectorAll('.wo-hand-num').length, notes(ctx).length);
  assert.equal(box.querySelectorAll('.wo-hand-arrow').length, 0);
});

// Slice CM7b (the owner's fixes of 15 December 2026): each number in a hand-drawn oval, the
// source's name after the question with no box, and a paragraph's bracket a wavy rule with no
// hooks. jsdom has no layout, so every mark falls back to its paragraph's bracket here; the
// Chromium journey measures where they land.
test('By hand: each number sits in a hand-drawn oval, the source follows the question, and a paragraph’s bracket is a wavy rule', function () {
  var ctx = open([draft('doc-a', ON)], { reviewNotes: 'hand' });
  notes(ctx).forEach(function (note, i) {
    var n = note.querySelector('.wo-hand-n');
    assert.equal(n.textContent, String(i + 1), 'the number reads as itself');
    var svg = n.querySelector('svg');
    assert.ok(svg, 'an oval round number ' + (i + 1));
    assert.equal(svg.getAttribute('aria-hidden'), 'true');
    assert.match(svg.querySelector('.wo-hand-oval').getAttribute('d'), /^M[\d. -]+( C[\d. -]+)+$/, 'one smooth stroke');
    assert.ok(Number(svg.getAttribute('width')) > 6 && Number(svg.getAttribute('height')) > 6);
    var parts = Array.prototype.map.call(note.children, function (c) { return c.className; });
    assert.deepEqual(parts, ['wo-hand-n', 'wo-hand-q', 'wo-hand-tag'], 'the source after the question');
  });
  var marks = byId(ctx, 'handInk').querySelectorAll('.wo-hand-mark');
  assert.ok(marks.length > 0);
  Array.prototype.forEach.call(marks, function (m) {
    assert.match(m.getAttribute('d'), /^M[\d. -]+( Q[\d. -]+)+$/, 'a wavy rule, no hooks: ' + m.getAttribute('d'));
  });
});
