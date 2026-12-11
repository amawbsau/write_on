'use strict';

// Alternatives beside the word (slice 7 of docs/reviews/2026-12-11-ui-slices.md), in jsdom: the
// popover no longer docks at the left edge; each take is read in its sentence and marked as yours
// or suggested, the take on the page as showing; the main action keeps the take by name, the
// rarer ones are under More, and the keys are listed at the foot. Placement is in Chromium
// (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(width) {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: width || 1400, configurable: true });
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function texts(doc, selector) {
  return Array.prototype.map.call(doc.querySelectorAll(selector), function (n) { return n.textContent; });
}

function press(ctx, target, key, mods) {
  var m = mods || {};
  var ev = new ctx.win.KeyboardEvent('keydown', { key: key, ctrlKey: Boolean(m.ctrl), bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

test('a word\'s takes are read in their sentence beside the word, not docked at the edge', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click(); // {older || >earlier || previous}

  assert.ok(shown(doc, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'), 'no longer docks at the left edge');
  assert.ok(doc.querySelector('#altPopover .wo-alt-pointer'), 'a pointer names the word');
  assert.equal(doc.getElementById('altPopoverTitle').textContent, 'Word · 3 takes');

  var rows = doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
  assert.equal(rows.length, 3);
  Array.prototype.forEach.call(rows, function (row) {
    var context = row.querySelectorAll('.wo-alt-context');
    assert.equal(context.length, 2, 'each take sits in its sentence');
    assert.equal(context[0].textContent, '…and hope the ');
    assert.equal(context[1].textContent, ' version is buried…');
  });
  assert.deepEqual(Array.prototype.map.call(rows, function (r) { return r.querySelector('.wo-alt-option-input').value; }), ['older', 'earlier', 'previous']);
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you', 'you · showing', 'you']);
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “earlier”');

  doc.querySelectorAll('#altOptionsList .wo-alt-radio')[0].click();
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'older');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you · showing', 'you', 'you']);
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “older”');
});

test('suggested takes are marked as suggested', async function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  doc.getElementById('altNewInput').value = '??';
  doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise(function (r) { setTimeout(r, 10); });
  var labels = texts(doc, '#altOptionsList .wo-alt-prov');
  assert.ok(labels.length > 3);
  assert.ok(labels.some(function (l) { return /^suggested/.test(l); }), labels.join(', '));
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-prov.is-bot').length, labels.filter(function (l) { return /^suggested/.test(l); }).length);
});

test('Keep, Blind A/B and More: Link chord, Stash unused and Clear suggestions are under More', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  var more = doc.getElementById('altMoreBtn');
  assert.ok(more, 'a More button');
  assert.equal(more.getAttribute('aria-expanded'), 'false');
  assert.ok(!shown(doc, 'altMoreMenu'));
  more.click();
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.ok(shown(doc, 'altMoreMenu'));
  var menu = doc.getElementById('altMoreMenu');
  ['altChordBtn', 'altStashUnusedBtn', 'altClearBotBtn'].forEach(function (id) {
    assert.ok(menu.contains(doc.getElementById(id)), id + ' is under More');
  });
  assert.equal(doc.getElementById('altChordBtn').textContent, 'Link chord');
  assert.equal(doc.getElementById('altStashUnusedBtn').textContent, 'Stash unused');
  assert.equal(doc.getElementById('altClearBotBtn').textContent, 'Clear suggestions');
  more.click();
  assert.ok(!shown(doc, 'altMoreMenu'));

  // Choosing an item closes the menu, and the foot names the keys.
  more.click();
  doc.getElementById('altStashUnusedBtn').click();
  assert.ok(!shown(doc, 'altMoreMenu'));
  assert.ok(!shown(doc, 'altPopover'), 'Stash unused settles the alternative');
  doc.querySelector('.wo-alt').click();
  var keys = doc.getElementById('altKeys').textContent;
  assert.match(keys, /↑\s*↓\s*try in place/);
  assert.match(keys, /Ctrl\+Enter\s*keep/);
  assert.match(keys, /Esc\s*close/);
});

test('with the popover open, Up and Down try the takes in place and Ctrl+Enter keeps one', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-alt').click();
  doc.body.focus();
  press(ctx, doc.body, 'ArrowDown');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'previous');
  assert.equal(doc.getElementById('altSettleBtn').textContent, 'Keep “previous”');
  press(ctx, doc.body, 'ArrowUp');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'earlier');
  // In a take's text field the arrows stay the field's own.
  var input = doc.querySelectorAll('#altOptionsList .wo-alt-option-input')[0];
  input.focus();
  press(ctx, input, 'ArrowDown');
  assert.equal(doc.querySelector('.wo-alt .wo-alt-label').textContent, 'older', 'focusing a take shows it; the arrow leaves it');

  var before = doc.querySelectorAll('.wo-alt').length;
  press(ctx, doc.body, 'Enter', { ctrl: true });
  assert.equal(doc.querySelectorAll('.wo-alt').length, before - 1);
  assert.ok(!shown(doc, 'altPopover'));
  assert.match(ctx.App.getDoc().blocks[1].variants[0], /hope the older version/);
});

test('a paragraph\'s takes: the heading counts them and Keep names the start of the take', function () {
  var ctx = open(1400);
  var doc = ctx.doc;
  doc.querySelector('.wo-gutter-btn.has-alts').click();
  assert.ok(shown(doc, 'altPopover'));
  assert.ok(!doc.getElementById('altPopover').classList.contains('is-docked'));
  assert.equal(doc.getElementById('altPopoverTitle').textContent, 'Paragraph · 2 takes');
  assert.equal(doc.querySelectorAll('#altOptionsList .wo-alt-context').length, 0, 'a whole paragraph needs no context');
  assert.deepEqual(texts(doc, '#altOptionsList .wo-alt-prov'), ['you · showing', 'you']);
  assert.match(doc.getElementById('altSettleBtn').textContent, /^Keep “.+…”$/);
});
