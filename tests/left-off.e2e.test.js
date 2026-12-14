'use strict';

// Where you left off, slice K5 of Keep writing (issue #26), in jsdom: behind its switch in
// Settings > Writing, off by default; with it on, opening a draft puts the caret at the last edit
// and shows the last line written, faintly. The place is kept on the device under a key of its
// own, never in a draft (so not in an export or a sync). Focus, layout and motion are checked in
// Chromium (tests/keep-writing.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var PLACE_KEY = 'writeon_place_v1';
var HARBOUR = '# Harbour\n\nThe boats came in late.\n\nNobody waited on the quay.\n';
var LETTERS = '# Letters\n\nDear Ann, the roof is fixed.\n';

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

async function open(storage) {
  var dom = appDom.openApp({
    storage: storage || {},
    beforeParse: function (win) { appDom.stubBrowserServices(win); }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  return ctx;
}

/** A fresh app with two drafts, Harbour and Letters; Harbour open. */
async function openWithDrafts(settings) {
  var ctx = await open(settings ? { writeon_settings_v1: JSON.stringify(settings) } : {});
  var harbour = ctx.Core.parseWorkingMarkdown(HARBOUR, { title: 'Harbour' });
  var letters = ctx.Core.parseWorkingMarkdown(LETTERS, { title: 'Letters' });
  ctx.App.getState().docs.unshift(harbour, letters);
  ctx.App.switchDraft(harbour.id);
  await settle();
  ctx.harbour = harbour.id;
  ctx.letters = letters.id;
  return ctx;
}

function editables(ctx) {
  return ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable');
}

function blockIdOf(editable) {
  return editable.closest('.wo-block').getAttribute('data-block-id');
}

/** Types `text` at the end of editable `n`, the caret left after it. */
async function typeAtEnd(ctx, n, text) {
  var editable = editables(ctx)[n];
  editable.textContent = editable.textContent + text;
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, editable.firstChild.nodeValue.length);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await settle();
  return editable;
}

function caret(ctx) {
  var sel = ctx.win.getSelection();
  if (!sel.rangeCount) return null;
  var node = sel.focusNode;
  var editable = node && (node.nodeType === 1 ? node : node.parentNode).closest('.wo-editable');
  if (!editable) return null;
  var r = ctx.doc.createRange();
  r.selectNodeContents(editable);
  r.setEnd(sel.focusNode, sel.focusOffset);
  return { blockId: blockIdOf(editable), offset: r.toString().length };
}

function note(ctx) {
  return ctx.doc.getElementById('leftOffNote');
}

function noteShown(ctx) {
  return !note(ctx).classList.contains('wo-hidden');
}

function setSwitch(ctx, on) {
  var input = ctx.doc.getElementById('settingLeftOff');
  input.checked = on;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function storedPlaces(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(PLACE_KEY) || 'null');
}

function dump(ctx) {
  var out = {};
  for (var i = 0; i < ctx.win.localStorage.length; i += 1) {
    var key = ctx.win.localStorage.key(i);
    out[key] = ctx.win.localStorage.getItem(key);
  }
  return out;
}

test('off by default, in Settings > Writing beside the other keep-writing switches; off, nothing is kept and opening a draft is as before', async function () {
  var ctx = await openWithDrafts();
  ctx.doc.getElementById('settingsBtn').click();
  var input = ctx.doc.getElementById('settingLeftOff');
  assert.equal(input.checked, false);
  assert.ok(ctx.doc.getElementById('settingsPanel-writing').contains(input), 'the switch is in Writing');
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).leftOff, false);

  await typeAtEnd(ctx, 1, ' At dusk.');
  assert.equal(ctx.win.localStorage.getItem(PLACE_KEY), null, 'no place kept while off');
  ctx.App.switchDraft(ctx.letters);
  ctx.win.getSelection().removeAllRanges();
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(caret(ctx), null, 'the caret is not placed');
  assert.equal(noteShown(ctx), false, 'no line shown');
  await appDom.closeApp(ctx.dom);
});

test('with it on, opening a draft puts the caret at the last edit and shows the last line written', async function () {
  var ctx = await openWithDrafts();
  setSwitch(ctx, true);
  var edited = await typeAtEnd(ctx, 1, ' Gulls followed them.');
  var blockId = blockIdOf(edited);
  var places = storedPlaces(ctx).places;
  assert.deepEqual(places[ctx.harbour], { block: blockId, offset: edited.textContent.length });

  ctx.App.switchDraft(ctx.letters);
  await settle();
  assert.equal(noteShown(ctx), false, 'Letters has no place yet: nothing shown');
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.deepEqual(caret(ctx), { blockId: blockId, offset: edited.textContent.length });
  assert.equal(noteShown(ctx), true);
  assert.match(note(ctx).textContent, /Gulls followed them\./);
  assert.equal(note(ctx).getAttribute('role'), 'status');

  await typeAtEnd(ctx, 1, ' More.');
  assert.equal(noteShown(ctx), false, 'writing puts the line away');
  await appDom.closeApp(ctx.dom);
});

test('the place survives a reload: the app opens its draft at the last edit', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  var edited = await typeAtEnd(ctx, 2, ' Not even the cat.');
  var blockId = blockIdOf(edited);
  var storage = dump(ctx);
  await appDom.closeApp(ctx.dom);

  var again = await open(storage);
  await settle();
  assert.equal(again.App.getState().activeDocId, ctx.harbour);
  assert.deepEqual(caret(again), { blockId: blockId, offset: edited.textContent.length });
  assert.match(note(again).textContent, /Not even the cat\./);
  await appDom.closeApp(again.dom);
});

test('the place is never part of a draft, so it goes into no export and no sync', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  await typeAtEnd(ctx, 1, ' Late again.');
  assert.ok(storedPlaces(ctx).places[ctx.harbour], 'kept under its own key');
  var docs = ctx.win.localStorage.getItem('writeon_docs_v1');
  assert.equal(/writeon_place|leftOff/.test(docs), false, 'nothing of it in the stored drafts');
  var sent = ctx.win.WriteOnSync.body(ctx.App.getDoc(), '');
  assert.equal(/place|leftOff/i.test(JSON.stringify(sent.meta)), false, 'nothing of it in what a sync sends');
  await appDom.closeApp(ctx.dom);
});

test('a place whose block has gone opens the draft as before; deleting a draft forgets its place', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  await typeAtEnd(ctx, 1, ' Gone soon.');
  var book = storedPlaces(ctx);
  book.places[ctx.harbour].block = 'no-such-block';
  ctx.win.localStorage.setItem(PLACE_KEY, JSON.stringify(book));
  ctx.App.switchDraft(ctx.letters);
  ctx.win.getSelection().removeAllRanges();
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(caret(ctx), null);
  assert.equal(noteShown(ctx), false);

  ctx.App.switchDraft(ctx.letters);
  await typeAtEnd(ctx, 1, ' Yours, Bo.');
  assert.ok(storedPlaces(ctx).places[ctx.letters]);
  ctx.App.deleteDraft(ctx.letters);
  assert.equal(storedPlaces(ctx).places[ctx.letters], undefined, 'forgotten with its draft');
  await appDom.closeApp(ctx.dom);
});

test('Esc puts the line away; turning the switch off forgets every place', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  await typeAtEnd(ctx, 1, ' Then rain.');
  ctx.App.switchDraft(ctx.letters);
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(noteShown(ctx), true);
  ctx.doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(noteShown(ctx), false);

  setSwitch(ctx, false);
  assert.equal(ctx.win.localStorage.getItem(PLACE_KEY), null, 'nothing kept once off');
  await appDom.closeApp(ctx.dom);
});

// K7, the note clears itself (issue #26, the owner's decision of 14 December 2026): it fades at the
// first change to the text or after about 8 seconds, and a tap on it takes the writer back to the
// place. Esc and opening another draft still put it away at once. Nothing stored changes.

/** Holds back the app's 8-second timers so a journey can run them when it likes. */
function holdFadeTimers(ctx) {
  var held = [];
  var real = ctx.win.setTimeout;
  ctx.win.setTimeout = function (fn, ms) {
    if (ms === ctx.win.WriteOnLeftOff.FADE_AFTER_MS) {
      held.push(fn);
      return -held.length;
    }
    return real.apply(ctx.win, arguments);
  };
  return held;
}

/** Harbour, written in and left, then opened again: the note showing. */
async function returnToHarbour(ctx) {
  var edited = await typeAtEnd(ctx, 1, ' Gulls followed them.');
  ctx.App.switchDraft(ctx.letters);
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(noteShown(ctx), true);
  return edited;
}

/** The caret at the start of editable `n`, as a tap or an arrow key would put it. */
function moveCaret(ctx, n) {
  var range = ctx.doc.createRange();
  range.setStart(editables(ctx)[n].firstChild, 0);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

test('the note stays through a caret move and an input that changes nothing, and goes at the first letter typed', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  await returnToHarbour(ctx);
  moveCaret(ctx, 0);
  editables(ctx)[0].dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'formatBold' }));
  await settle();
  assert.equal(noteShown(ctx), true, 'nothing written yet');

  await typeAtEnd(ctx, 2, 'x');
  assert.equal(noteShown(ctx), false, 'a letter typed puts it away');
  assert.ok(note(ctx).classList.contains('wo-left-off-fading'), 'it fades rather than vanishing');
  await appDom.closeApp(ctx.dom);
});

test('the note fades by itself after 8 seconds; opening another draft cancels that and hides it at once', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  var held = holdFadeTimers(ctx);
  await returnToHarbour(ctx);
  assert.equal(held.length, 1, 'one timer, of 8 seconds');
  held[0]();
  assert.equal(noteShown(ctx), false, 'gone after the delay');
  assert.ok(note(ctx).classList.contains('wo-left-off-fading'));

  ctx.App.switchDraft(ctx.letters);
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(noteShown(ctx), true);
  ctx.App.switchDraft(ctx.letters);
  assert.equal(noteShown(ctx), false, 'another draft: put away');
  assert.equal(note(ctx).classList.contains('wo-left-off-fading'), false, 'at once, with no fade');
  await appDom.closeApp(ctx.dom);
});

test('no timer and no note while the setting is off', async function () {
  var ctx = await openWithDrafts();
  var held = holdFadeTimers(ctx);
  await typeAtEnd(ctx, 1, ' Gulls.');
  ctx.App.switchDraft(ctx.letters);
  ctx.App.switchDraft(ctx.harbour);
  await settle();
  assert.equal(noteShown(ctx), false);
  assert.equal(held.length, 0);
  await appDom.closeApp(ctx.dom);
});

test('the note is a button: clicking it puts the caret back at the place and puts the note away', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  var edited = await returnToHarbour(ctx);
  var place = { blockId: blockIdOf(edited), offset: edited.textContent.length };
  var button = ctx.doc.getElementById('leftOffBtn');
  assert.equal(button.tagName, 'BUTTON');
  assert.equal(button.getAttribute('type'), 'button');
  assert.ok(note(ctx).contains(button));
  assert.equal(button.getAttribute('aria-label'), 'Back to where you left off: “Gulls followed them.”');
  assert.notEqual(ctx.doc.activeElement, button, 'opening the draft leaves the focus in the text');

  moveCaret(ctx, 0);
  assert.notDeepEqual(caret(ctx), place, 'the caret has moved away');
  var down = new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true });
  button.dispatchEvent(down);
  assert.equal(down.defaultPrevented, true, 'pressing it leaves the focus (and a touch keyboard) where it is');
  button.click();
  assert.deepEqual(caret(ctx), place, 'back where the writer left off');
  assert.ok(ctx.doc.activeElement.classList.contains('wo-editable'), 'ready to write');
  assert.equal(noteShown(ctx), false);
  assert.ok(storedPlaces(ctx).places[ctx.harbour], 'the place is still kept');
  await appDom.closeApp(ctx.dom);
});

test('Esc still puts the note away at once', async function () {
  var ctx = await openWithDrafts({ leftOff: true });
  await returnToHarbour(ctx);
  ctx.doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(noteShown(ctx), false);
  assert.equal(note(ctx).classList.contains('wo-left-off-fading'), false);
  await appDom.closeApp(ctx.dom);
});
