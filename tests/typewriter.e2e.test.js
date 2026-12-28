'use strict';

// Focus mode's typewriter scrolling and dimming in the page (review of 23 December 2026, EN-06 B;
// ADR 0049): the two settings in Settings › Writing, what the page's root tells the stylesheet,
// the scroll that holds the line being written, and the sentence that stays lit. The rules are
// src/typewriter.js (tests/typewriter.test.js); real scrolling is tests/december-p2.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var pin = require('./helpers/editing-pin.js');

function open(options) {
  var ctx = appDom.open(options);
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home. The gulls went quiet. Night fell.\n\nA second paragraph.', { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return ctx;
}

function root(ctx) {
  var html = ctx.doc.documentElement;
  return { typewriter: html.getAttribute('data-typewriter'), dim: html.getAttribute('data-focus-dim') };
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function choose(ctx, id, value) {
  var node = ctx.doc.getElementById(id);
  if (node.type === 'checkbox') node.checked = value;
  else node.value = value;
  node.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

/** The caret `offset` characters into paragraph `index`. */
function caret(ctx, index, offset) {
  var node = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[index];
  node.focus();
  var range = ctx.doc.createRange();
  range.setStart(node.firstChild, offset);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  return node;
}

/** Before the page parses: where the caret's line is, and whether the system asks for reduced motion. */
function measured(reduced) {
  return function (win) {
    win.matchMedia = function (query) { return { matches: Boolean(reduced) && /reduced-motion/.test(query), addEventListener: function () {}, addListener: function () {} }; };
    win.Range.prototype.getClientRects = function () { return [{ top: 690, bottom: 710 }]; };
  };
}

/** A page 6000 px long in an 800 px window, scrolled to 1000; the scrolls asked for are recorded. */
function scrollable(ctx, scrolls) {
  var scroller = ctx.doc.getElementById('pageContainer');
  Object.defineProperty(scroller, 'scrollHeight', { value: 6000 });
  Object.defineProperty(scroller, 'clientHeight', { value: 800 });
  Object.defineProperty(ctx.win, 'innerHeight', { value: 800, configurable: true });
  scroller.scrollTop = 1000;
  if (scrolls) scroller.scrollTo = function (to) { scrolls.push({ top: to.top, behavior: to.behavior }); };
  return scroller;
}

test('Settings › Writing has the typewriter switch, on, and the dimming choice, on the paragraph (FW-07 B)', async function () {
  var ctx = open();
  var panel = ctx.doc.getElementById('settingsPanel-writing');
  var sw = ctx.doc.getElementById('settingTypewriter');
  assert.ok(panel.contains(sw));
  assert.equal(sw.getAttribute('role'), 'switch');
  assert.equal(sw.checked, true);
  assert.equal(ctx.doc.querySelector('label[for="settingTypewriter"]').textContent, 'Typewriter scrolling in focus mode');
  var dim = ctx.doc.getElementById('settingFocusDim');
  assert.ok(panel.contains(dim));
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(dim.value, 'paragraph');
  assert.deepEqual(Array.prototype.map.call(dim.options, function (o) { return [o.value, o.textContent]; }),
    [['off', 'Nothing'], ['paragraph', 'All but the current paragraph'], ['sentence', 'All but the current sentence']]);
  await appDom.closeApp(ctx.dom);
});

test('neither does anything outside focus mode; in it the page\'s root says what is on', async function () {
  var ctx = open({ settings: { focusDim: 'paragraph' } });
  assert.deepEqual(root(ctx), { typewriter: null, dim: null });
  ctx.App.toggleMinimalChrome(true);
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'paragraph' });
  ctx.App.toggleMinimalChrome(false);
  assert.deepEqual(root(ctx), { typewriter: null, dim: null });
  await appDom.closeApp(ctx.dom);
});

test('the switch and the choice are kept, and take effect at once', async function () {
  var ctx = open();
  ctx.App.toggleMinimalChrome(true);
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'paragraph' });
  choose(ctx, 'settingTypewriter', false);
  choose(ctx, 'settingFocusDim', 'sentence');
  assert.deepEqual(root(ctx), { typewriter: null, dim: ctx.win.CSS && ctx.win.CSS.highlights ? 'sentence' : 'paragraph' });
  assert.equal(stored(ctx).typewriter, false);
  assert.equal(stored(ctx).focusDim, 'sentence');
  await appDom.closeApp(ctx.dom);

  var again = open({ settings: { typewriter: false, focusDim: 'paragraph', chrome: 'minimal' } });
  again.doc.getElementById('settingsBtn').click();
  assert.equal(again.doc.getElementById('settingTypewriter').checked, false);
  assert.equal(again.doc.getElementById('settingFocusDim').value, 'paragraph');
  assert.deepEqual(root(again), { typewriter: null, dim: 'paragraph' });
  await appDom.closeApp(again.dom);
});

test('a stored choice of another kind reads as the defaults', async function () {
  var ctx = open({ settings: { typewriter: 'sometimes', focusDim: 'everything', chrome: 'minimal' } });
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'paragraph' });
  await appDom.closeApp(ctx.dom);
});

test('typing in focus mode scrolls the line being written to two-fifths down, smoothly', async function () {
  var scrolls = [];
  var ctx = open({ beforeParse: measured(), settings: { chrome: 'minimal' } });
  scrollable(ctx, scrolls);
  var node = caret(ctx, 1, 5);
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  // The line's middle is at 700 and two-fifths of the 800 px window is 320: on by 380.
  assert.deepEqual(scrolls, [{ top: 1380, behavior: 'smooth' }]);
  node.dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
  assert.equal(scrolls.length, 2, 'moving the caret by the keys holds the line too');
  await appDom.closeApp(ctx.dom);
});

test('with reduced motion the page goes there at once', async function () {
  var scrolls = [];
  var ctx = open({ beforeParse: measured(true), settings: { chrome: 'minimal' } });
  scrollable(ctx, scrolls);
  var node = caret(ctx, 1, 5);
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.deepEqual(scrolls, [{ top: 1380, behavior: 'auto' }]);
  await appDom.closeApp(ctx.dom);
});

test('entering focus mode brings the caret\'s line to its place', async function () {
  var scrolls = [];
  var ctx = open({ beforeParse: measured() });
  scrollable(ctx, scrolls);
  caret(ctx, 1, 5);
  ctx.App.toggleMinimalChrome(true);
  assert.deepEqual(scrolls, [{ top: 1380, behavior: 'smooth' }]);
  await appDom.closeApp(ctx.dom);
});

test('no scrolling outside focus mode, with the switch off, or with the caret out of the page', async function () {
  var scrolls = [];
  var ctx = open({ beforeParse: measured() });
  scrollable(ctx, scrolls);
  var node = caret(ctx, 1, 5);
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.deepEqual(scrolls, [], 'not in focus mode');

  ctx.App.toggleMinimalChrome(true);
  choose(ctx, 'settingTypewriter', false);
  scrolls.length = 0;
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.deepEqual(scrolls, [], 'switched off');

  choose(ctx, 'settingTypewriter', true);
  ctx.win.getSelection().removeAllRanges();
  scrolls.length = 0;
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.deepEqual(scrolls, [], 'no caret in the page');
  await appDom.closeApp(ctx.dom);
});

test('a line already in its place asks for no scroll; a browser without scrollTo is moved directly', async function () {
  var ctx = open({ beforeParse: measured(), settings: { chrome: 'minimal' } });
  var scroller = scrollable(ctx, null);
  scroller.scrollTo = undefined;
  var node = caret(ctx, 1, 5);
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(scroller.scrollTop, 1380);
  ctx.win.Range.prototype.getClientRects = function () { return [{ top: 310, bottom: 330 }]; };
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(scroller.scrollTop, 1380, 'held: nothing moves');
  await appDom.closeApp(ctx.dom);
});

/** A window with the CSS Custom Highlight API, as far as the page uses it. */
function highlighting(win) {
  win.CSS = win.CSS || {};
  win.CSS.highlights = new Map();
  win.Highlight = function (range) { this.range = range; };
}

function litSentence(ctx) {
  var lit = ctx.win.CSS.highlights.get('wo-current-sentence');
  return lit ? lit.range.toString() : null;
}

test('dimming to the sentence lights the sentence that holds the caret, and follows it', async function () {
  var ctx = open({ beforeParse: highlighting, settings: { chrome: 'minimal', focusDim: 'sentence' } });
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'sentence' });
  caret(ctx, 1, 3);
  assert.equal(litSentence(ctx), 'The boats came home.');
  caret(ctx, 1, 30);
  assert.equal(litSentence(ctx), 'The gulls went quiet.');
  caret(ctx, 1, 50);
  assert.equal(litSentence(ctx), 'Night fell.');
  caret(ctx, 2, 4);
  assert.equal(litSentence(ctx), 'A second paragraph.');
  await appDom.closeApp(ctx.dom);
});

test('the sentence is no longer marked once dimming is off, focus mode is left, or the caret leaves the page', async function () {
  var ctx = open({ beforeParse: highlighting, settings: { chrome: 'minimal', focusDim: 'sentence' } });
  caret(ctx, 1, 3);
  assert.notEqual(litSentence(ctx), null);
  ctx.App.toggleMinimalChrome(false);
  assert.equal(litSentence(ctx), null);
  ctx.App.toggleMinimalChrome(true);
  caret(ctx, 1, 3);
  assert.notEqual(litSentence(ctx), null);
  choose(ctx, 'settingFocusDim', 'paragraph');
  assert.equal(litSentence(ctx), null);
  choose(ctx, 'settingFocusDim', 'sentence');
  ctx.win.getSelection().removeAllRanges();
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  assert.equal(litSentence(ctx), null);
  await appDom.closeApp(ctx.dom);
});

test('an empty paragraph has no sentence to light', async function () {
  var ctx = open({ beforeParse: highlighting, settings: { chrome: 'minimal', focusDim: 'sentence' } });
  var node = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[2];
  node.textContent = '';
  node.focus();
  var range = ctx.doc.createRange();
  range.selectNodeContents(node);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  assert.equal(litSentence(ctx), null);
  await appDom.closeApp(ctx.dom);
});

test('where a sentence cannot be marked, the current paragraph stays lit instead', async function () {
  var ctx = open({ settings: { chrome: 'minimal', focusDim: 'sentence' } });
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'paragraph' });
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(ctx.doc.getElementById('settingFocusDim').value, 'sentence', 'the choice is kept');
  await appDom.closeApp(ctx.dom);
});

test('with highlights but nothing to make one with, the current paragraph stays lit instead', async function () {
  var ctx = open({ beforeParse: function (win) { win.CSS = { highlights: new Map() }; win.Highlight = undefined; }, settings: { chrome: 'minimal', focusDim: 'sentence' } });
  assert.deepEqual(root(ctx), { typewriter: 'on', dim: 'paragraph' });
  await appDom.closeApp(ctx.dom);
});

test('the last lines of a draft scroll no further than the page goes', async function () {
  var scrolls = [];
  var ctx = open({ beforeParse: measured(), settings: { chrome: 'minimal' } });
  scrollable(ctx, scrolls).scrollTop = 5000;
  var node = caret(ctx, 1, 5);
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.deepEqual(scrolls, [{ top: 5200, behavior: 'smooth' }]);
  await appDom.closeApp(ctx.dom);
});

test('typing marks the sentence again, before the caret is said to have moved', async function () {
  var ctx = open({ beforeParse: highlighting, settings: { chrome: 'minimal', focusDim: 'sentence' } });
  var node = caret(ctx, 1, 3);
  ctx.win.CSS.highlights.delete('wo-current-sentence');
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(litSentence(ctx), 'The boats came home.');
  await appDom.closeApp(ctx.dom);
});

test('a dimming chosen is kept as a choice made', async function () {
  var ctx = open();
  choose(ctx, 'settingFocusDim', 'off');
  assert.equal(stored(ctx).focusDimChosen, true);
  await appDom.closeApp(ctx.dom);
});

test('the caret is counted only in the paragraph that holds it, and goes after a line break in an empty one', async function () {
  var ctx = await pin.open();
  var paragraphs = pin.editables(ctx);
  var sel = ctx.win.getSelection();
  paragraphs[0].focus();
  sel.collapse(paragraphs[0].firstChild || paragraphs[0], 0);
  assert.equal(ctx.app.caretOffsetIn(ctx.doc.createElement('div')), -1);
  paragraphs[0].innerHTML = '<br>';
  ctx.app.placeCaretAt(paragraphs[0], 0);
  assert.deepEqual([sel.anchorNode, sel.anchorOffset, sel.isCollapsed], [paragraphs[0], 1, true]);
  await appDom.closeApp(ctx.dom);
});
