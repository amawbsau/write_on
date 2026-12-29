'use strict';

// F3 of stream #259 (the focused writing review's Starting cards, the owner's choices; ADR 0067),
// in jsdom. FW-01 A: a first launch opens an empty draft in Write with the caret in its title, the
// sample kept in the Library, and the tour and the sample offered in one line that goes at the
// first word typed. FW-02 A: "Where you left off" is on until the writer turns it off. FW-03 A:
// + New and choosing a draft close the Library on every width; closing it by ×, Esc or its button
// puts the caret back. FW-04 A: Write is where every theme starts, and a chosen view is kept.
// Layout, real focus and the counts' look: december-f3.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var HARBOUR = '# Harbour\n\nThe boats came in late.\n\nNobody waited on the quay.\n';
var LETTERS = '# Letters\n\nDear Ann, the roof is fixed.\n';

function $(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return appDom.shown(ctx, id); }
function click(ctx, id) { $(ctx, id).click(); }
function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }
function state(ctx) { return ctx.App.getState(); }

async function booted(ctx) {
  await state(ctx).recoveryReady;
  await settle();
  return ctx;
}

function firstLaunch(options) {
  return booted(appDom.open(Object.assign({ firstRun: true }, options)));
}

function draft(md, title) {
  return require('../src/core.js').parseWorkingMarkdown(md, { title: title });
}

/** A return: two stored drafts, Harbour open, and whatever settings are given. */
function returning(settings, more) {
  var harbour = draft(HARBOUR, 'Harbour');
  var letters = draft(LETTERS, 'Letters');
  var options = Object.assign({ firstRun: true, drafts: [harbour, letters] }, more);
  if (settings) options.settings = settings;
  return booted(appDom.open(options)).then(function (ctx) {
    ctx.harbour = harbour;
    ctx.letters = letters;
    return ctx;
  });
}

function editables(ctx) {
  return ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable');
}

/** Where the caret is: [the paragraph's number on the page, how far into its text], or null. */
function caret(ctx) {
  var at = ctx.doc.activeElement;
  var list = Array.prototype.slice.call(editables(ctx));
  var n = list.indexOf(at);
  return n === -1 ? null : [n, offsetIn(ctx, at)];
}

function offsetIn(ctx, editable) {
  var sel = ctx.win.getSelection();
  if (!sel.rangeCount || !editable.contains(sel.focusNode)) return -1;
  var range = ctx.doc.createRange();
  range.selectNodeContents(editable);
  range.setEnd(sel.focusNode, sel.focusOffset);
  return range.toString().length;
}

/** The caret `offset` characters into paragraph `n`, as a click there leaves it. */
function caretAt(ctx, n, offset) {
  var editable = editables(ctx)[n];
  editable.focus();
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, offset);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return editable;
}

/** Types `text` at the end of paragraph `n`. */
function type(ctx, n, text) {
  var editable = editables(ctx)[n];
  editable.focus();
  editable.textContent = editable.textContent + text;
  var range = ctx.doc.createRange();
  range.selectNodeContents(editable);
  range.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  return editable;
}

function key(ctx, target, k) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

function titles(ctx) {
  return Array.from(state(ctx).docs, function (d) { return d.title; }); // Node's array, to compare with Node's
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function rowFor(ctx, title) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-select'), function (b) {
    return b.querySelector('.wo-draft-select-title').textContent === title;
  })[0];
}

// FW-01 -----------------------------------------------------------------------------------------

test('a first launch opens an empty draft, the caret in its title, in Write; the sample waits in the Library (FW-01)', async function () {
  var ctx = await firstLaunch();
  assert.deepEqual(titles(ctx), ['', 'Settling Into the Right Words']);
  assert.equal(ctx.App.getDoc().title, '');
  assert.deepEqual(Array.from(ctx.App.getDoc().blocks, function (b) { return b.type; }), ['h1', 'p']);
  assert.deepEqual(caret(ctx), [0, 0], 'the caret is in the title, with no click');
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(ctx.doc.documentElement.classList.contains('wo-mode-write'), true);
  assert.equal(shown(ctx, 'tourCard'), false, 'the tour is offered, not started');
  assert.equal('viewMode' in storedSettings(ctx), false, 'no view was chosen, so none is stored');
  await appDom.closeApp(ctx.dom);
});

test('the first launch offers the tour and the sample in one line, named for a screen reader (FW-01)', async function () {
  var ctx = await firstLaunch();
  var line = $(ctx, 'startOffer');
  assert.equal(shown(ctx, 'startOffer'), true);
  $(ctx, 'startOfferSampleNarrow').remove(); // the phone's two words for the same button
  assert.equal(line.textContent.replace(/\s+/g, ' ').trim(), 'New here? Take the tour · Open the sample draft ×');
  assert.equal($(ctx, 'startOfferSampleBtn').getAttribute('aria-label'), 'Open the sample draft');
  assert.equal(line.getAttribute('role'), 'group');
  assert.equal(line.getAttribute('aria-label'), 'New to drafti.ng');
  assert.equal($(ctx, 'startOfferCloseBtn').getAttribute('aria-label'), 'Close');
  assert.equal($(ctx, 'appRoot').contains(line), true, 'inside the app, so a dialog over it makes it inert');
  await appDom.closeApp(ctx.dom);
});

test('the line goes at the first word typed in the page, and not for typing anywhere else (FW-01)', async function () {
  var ctx = await firstLaunch();
  var search = $(ctx, 'draftsSearchInput');
  search.value = 'har';
  search.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(shown(ctx, 'startOffer'), true, 'a search in the Library is not the first word');
  type(ctx, 0, 'N');
  assert.equal(shown(ctx, 'startOffer'), false);
  await appDom.closeApp(ctx.dom);

  var second = await firstLaunch();
  var title = $(second, 'docTitleInput');
  title.value = 'Notes';
  title.dispatchEvent(new second.win.Event('input', { bubbles: true }));
  assert.equal(shown(second, 'startOffer'), false, 'the title in the bar is the draft\'s too');
  await appDom.closeApp(second.dom);
});

test('the line\'s × puts it away and the caret back in the title (FW-01)', async function () {
  var ctx = await firstLaunch();
  $(ctx, 'startOfferCloseBtn').focus();
  click(ctx, 'startOfferCloseBtn');
  assert.equal(shown(ctx, 'startOffer'), false);
  assert.deepEqual(caret(ctx), [0, 0]);
  await appDom.closeApp(ctx.dom);

  // With no caret kept anywhere (the focus was never in the page), × puts it at the start of the text.
  var cold = await firstLaunch();
  cold.doc.activeElement.blur();
  state(cold).docs.push(draft(LETTERS, 'Letters'));
  cold.App.switchDraft(state(cold).docs[2].id);
  click(cold, 'startOfferCloseBtn');
  assert.equal(shown(cold, 'startOffer'), false);
  assert.deepEqual(caret(cold), [1, 0]);
  await appDom.closeApp(cold.dom);
});

test('"Take the tour" starts the tour from the line, and Done ends it back in the title (FW-01)', async function () {
  var ctx = await firstLaunch();
  $(ctx, 'startOfferTourBtn').focus();
  click(ctx, 'startOfferTourBtn');
  assert.equal(shown(ctx, 'startOffer'), false);
  assert.equal(shown(ctx, 'tourCard'), true);
  assert.equal($(ctx, 'tourTitle').textContent, 'Your draft');
  assert.equal($(ctx, 'tourCount').textContent, '1 of 8');
  assert.equal(ctx.doc.activeElement.id, 'tourTitle');
  click(ctx, 'tourSkipBtn');
  assert.equal(shown(ctx, 'tourCard'), false);
  assert.deepEqual(caret(ctx), [0, 0], 'the tour ends where the caret was');
  await appDom.closeApp(ctx.dom);
});

test('"Open the sample draft" opens the sample, the caret at the start of its text; a sample since deleted opens nothing (FW-01)', async function () {
  var ctx = await firstLaunch();
  click(ctx, 'startOfferSampleBtn');
  assert.equal(shown(ctx, 'startOffer'), false);
  assert.equal(ctx.App.getDoc().title, 'Settling Into the Right Words');
  assert.deepEqual(caret(ctx), [1, 0]);
  assert.equal(ctx.App.getViewMode(), 'write', 'the view is the writer\'s to choose');
  await appDom.closeApp(ctx.dom);

  var gone = await firstLaunch();
  var sample = state(gone).docs[1];
  gone.App.removeDraft(sample.id);
  click(gone, 'startOfferSampleBtn');
  assert.equal(shown(gone, 'startOffer'), false);
  assert.equal(gone.App.getDoc().title, '', 'still the empty draft');
  await appDom.closeApp(gone.dom);
});

test('the line is a first launch\'s only: not on a return, and not in the journeys\' kit (FW-01)', async function () {
  var back = await returning();
  assert.equal(shown(back, 'startOffer'), false);
  assert.deepEqual(titles(back), ['Harbour', 'Letters'], 'no draft is made on a return');
  await appDom.closeApp(back.dom);

  var kit = await booted(appDom.open());
  assert.equal(shown(kit, 'startOffer'), false);
  assert.deepEqual(titles(kit), ['Settling Into the Right Words'], 'the kit opens on the sample alone');
  assert.equal(kit.App.getViewMode(), 'review', 'in Review, as its journeys were written');
  await appDom.closeApp(kit.dom);
});

test('the first launch is saved, so the next one is a return to the empty draft; with drafts and no mark of a line owed, nothing is offered (FW-01, T6)', async function () {
  var ctx = await firstLaunch();
  await settle(300);
  var stored = ctx.win.localStorage.getItem(appDom.KEYS.docs);
  assert.equal(JSON.parse(stored).docs.length, 2);
  await appDom.closeApp(ctx.dom);
  var again = await firstLaunch({ storage: { [appDom.KEYS.docs]: stored } });
  assert.equal(shown(again, 'startOffer'), false);
  assert.deepEqual(titles(again), ['', 'Settling Into the Right Words']);
  await appDom.closeApp(again.dom);
});

test('signed in on the hosted app, neither the empty draft nor the untouched sample is sent (FW-01)', async function () {
  var server = fakeServer(WRITER);
  var ctx = appDom.open({ firstRun: true, beforeParse: function (win) { win.fetch = server.fetch; } });
  await state(ctx).accountReady;
  await ctx.App.syncNow();
  await settle();
  assert.deepEqual(server.texts(), [], 'nothing written yet: nothing to send');
  type(ctx, 1, 'A first line.');
  await settle(400);
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1, 'written in, the draft goes');
  assert.match(server.texts()[0], /A first line\./);
  await appDom.closeApp(ctx.dom);
});

// FW-02 -----------------------------------------------------------------------------------------

test('"Where you left off" is on for a new writer and for one who never set it; one who turned it off keeps it off (FW-02)', async function () {
  var fresh = await firstLaunch();
  assert.equal(state(fresh).settings.leftOff, true);
  click(fresh, 'settingsBtn');
  assert.equal($(fresh, 'settingLeftOff').checked, true);
  assert.equal(storedSettings(fresh).leftOffChosen, false);
  await appDom.closeApp(fresh.dom);

  var never = await returning({ theme: 'light', leftOff: false });
  assert.equal(state(never).settings.leftOff, true, 'the old default was stored by the app, not chosen');
  click(never, 'settingsBtn');
  assert.equal($(never, 'settingLeftOff').checked, true);
  await appDom.closeApp(never.dom);

  var off = await returning({ theme: 'light', leftOff: false, leftOffChosen: true });
  assert.equal(state(off).settings.leftOff, false);
  click(off, 'settingsBtn');
  assert.equal($(off, 'settingLeftOff').checked, false);
  await appDom.closeApp(off.dom);
});

test('using the switch is a choice from then on: off stays off over a reload, and the place kept is forgotten (FW-02)', async function () {
  var ctx = await returning({ theme: 'light', leftOff: false });
  type(ctx, 2, ' Twice.');
  assert.ok(ctx.win.localStorage.getItem(appDom.KEYS.place), 'on: the place is kept as the writer types');
  var box = $(ctx, 'settingLeftOff');
  box.checked = false;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(storedSettings(ctx).leftOff, false);
  assert.equal(storedSettings(ctx).leftOffChosen, true);
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.place), null);
  var settings = ctx.win.localStorage.getItem(appDom.KEYS.settings);
  await appDom.closeApp(ctx.dom);

  var again = await returning(JSON.parse(settings));
  assert.equal(state(again).settings.leftOff, false, 'a writer who turned it off keeps it off');
  box = $(again, 'settingLeftOff');
  box.checked = true;
  box.dispatchEvent(new again.win.Event('change', { bubbles: true }));
  assert.deepEqual([storedSettings(again).leftOff, storedSettings(again).leftOffChosen], [true, true]);
  await appDom.closeApp(again.dom);
});

test('a return opens the draft with the caret where the writer left off, and says the line (FW-02)', async function () {
  var ctx = await returning({ theme: 'light', leftOff: false });
  var typedIn = type(ctx, 2, ' Twice.');
  var place = ctx.win.localStorage.getItem(appDom.KEYS.place);
  var docs = { activeDocId: ctx.harbour.id, docs: JSON.parse(JSON.stringify(state(ctx).docs)) };
  var length = typedIn.textContent.length;
  await appDom.closeApp(ctx.dom);

  var back = await booted(appDom.open({ firstRun: true, drafts: docs, settings: { theme: 'light', leftOff: false }, storage: { [appDom.KEYS.place]: place } }));
  assert.deepEqual(caret(back), [2, length], 'the caret is at the last word, with no click');
  assert.equal(shown(back, 'leftOffNote'), true);
  assert.match($(back, 'leftOffLine').textContent, /Twice\./);
  await appDom.closeApp(back.dom);
});

test('an account\'s goals kept before the choice was marked do not turn it off; a marked off does (FW-02)', async function () {
  var old = { dailyGoal: 600, goalBar: true, goalConfetti: false, chainCalendar: false, chainRestDays: [0, 6], chainFreezes: 1, chainBy: 'day',
    chainWeekDays: 5, sprints: false, nudge: false, nudgeAfter: 60, milestones: false, weeklyRecap: false, leftOff: false, starter: false };
  var server = fakeServer(WRITER);
  server.goals = { goals: old, updatedAt: 1 };
  var ctx = appDom.open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  await state(ctx).accountReady;
  await state(ctx).goalsReady;
  await settle();
  assert.equal(state(ctx).settings.dailyGoal, 600, 'the account\'s goals are applied');
  assert.equal(state(ctx).settings.leftOff, true, 'its off was only the old default');
  assert.equal(state(ctx).settings.leftOffChosen, false);
  await appDom.closeApp(ctx.dom);

  var marked = fakeServer(WRITER);
  marked.goals = { goals: Object.assign({}, old, { leftOffChosen: true }), updatedAt: 2 };
  var other = appDom.open({ beforeParse: function (win) { win.fetch = marked.fetch; } });
  await state(other).accountReady;
  await state(other).goalsReady;
  await settle();
  assert.equal(state(other).settings.leftOff, false, 'turned off on another device: off here too');
  await appDom.closeApp(other.dom);
});

// FW-03 -----------------------------------------------------------------------------------------

test('+ New closes the Library on a wide window too, and the caret is in the new draft\'s title (FW-03)', async function () {
  var ctx = await returning(null, { width: 1440 });
  click(ctx, 'draftsMenuBtn');
  assert.equal(shown(ctx, 'draftsSidebar'), true);
  click(ctx, 'newDraftBtn');
  assert.equal(shown(ctx, 'draftsSidebar'), false);
  assert.equal($(ctx, 'draftsMenuBtn').getAttribute('aria-expanded'), 'false');
  assert.deepEqual(titles(ctx), ['', 'Harbour', 'Letters']);
  assert.deepEqual(caret(ctx), [0, 0]);
  await appDom.closeApp(ctx.dom);
});

test('a new draft by its command closes the Library as + New does (FW-03)', async function () {
  var ctx = await returning(null, { width: 390 });
  click(ctx, 'draftsMenuBtn');
  ctx.App.createNewDraft();
  assert.equal(shown(ctx, 'draftsSidebar'), false);
  assert.deepEqual(caret(ctx), [0, 0]);
  await appDom.closeApp(ctx.dom);
});

test('choosing a draft closes the Library on every width; the caret is where the writer left off in it, else at the start of its text (FW-03)', async function () {
  var ctx = await returning(null, { width: 1440 });
  type(ctx, 2, ' Twice.');
  var length = editables(ctx)[2].textContent.length;
  click(ctx, 'draftsMenuBtn');
  rowFor(ctx, 'Letters').click();
  assert.equal(shown(ctx, 'draftsSidebar'), false, 'closed at 1440 px');
  assert.equal(ctx.App.getDoc().title, 'Letters');
  assert.deepEqual(caret(ctx), [1, 0], 'never written in here: the start of its first paragraph');
  click(ctx, 'draftsMenuBtn');
  rowFor(ctx, 'Harbour').click();
  assert.equal(shown(ctx, 'draftsSidebar'), false);
  assert.deepEqual(caret(ctx), [2, length], 'where the writer left off');
  await appDom.closeApp(ctx.dom);
});

test('closing the Library by ×, by Esc (inside it or on its button) or by its own button puts the caret back where it was (FW-03)', async function () {
  var ctx = await returning(null, { width: 1440 });
  var closers = [
    function () { click(ctx, 'closeDraftsBtn'); },
    function () { assert.equal(key(ctx, $(ctx, 'draftsSearchInput'), 'Escape').defaultPrevented, true); },
    function () { click(ctx, 'draftsMenuBtn'); },
    function () {
      $(ctx, 'draftsMenuBtn').focus(); // where a click that opened it leaves the focus
      assert.equal(key(ctx, $(ctx, 'draftsMenuBtn'), 'Escape').defaultPrevented, true);
    }
  ];
  closers.forEach(function (close, i) {
    caretAt(ctx, 1, 4 + i);
    $(ctx, 'draftsMenuBtn').focus();
    click(ctx, 'draftsMenuBtn');
    $(ctx, 'draftsSearchInput').focus();
    close();
    assert.equal(shown(ctx, 'draftsSidebar'), false);
    assert.deepEqual(caret(ctx), [1, 4 + i], 'closer ' + i);
  });
  await appDom.closeApp(ctx.dom);
});

test('with no caret to go back to, closing the Library leaves the focus on its button (FW-03)', async function () {
  var ctx = await returning({ theme: 'light', leftOff: false, leftOffChosen: true });
  click(ctx, 'draftsMenuBtn');
  click(ctx, 'closeDraftsBtn');
  assert.equal(ctx.doc.activeElement.id, 'draftsMenuBtn');
  assert.equal(key(ctx, $(ctx, 'draftsMenuBtn'), 'Escape').defaultPrevented, false, 'closed: Esc on its button is not the Library\'s');
  // A caret kept in one draft is not a place in another.
  caretAt(ctx, 1, 3);
  click(ctx, 'draftsMenuBtn');
  $(ctx, 'draftsSearchInput').focus();
  ctx.App.switchDraft(ctx.letters.id); // another way to a draft: the Library stays open
  assert.equal(shown(ctx, 'draftsSidebar'), true);
  key(ctx, $(ctx, 'draftsSearchInput'), 'Escape');
  assert.equal(shown(ctx, 'draftsSidebar'), false);
  assert.equal(ctx.doc.activeElement.id, 'draftsMenuBtn');
  await appDom.closeApp(ctx.dom);
});

test('Esc on a menu that opened over the page puts the caret back; with the focus somewhere of its own it stays (FW-03, P5)', async function () {
  var ctx = await returning();
  caretAt(ctx, 1, 6);
  ctx.doc.activeElement.blur();
  click(ctx, 'toolsMenuBtn');
  assert.equal(shown(ctx, 'toolsMenu'), true);
  key(ctx, ctx.doc.body, 'Escape');
  assert.equal(shown(ctx, 'toolsMenu'), false);
  assert.deepEqual(caret(ctx), [1, 6]);

  $(ctx, 'settingsBtn').focus();
  click(ctx, 'toolsMenuBtn');
  $(ctx, 'settingsBtn').focus();
  key(ctx, $(ctx, 'settingsBtn'), 'Escape');
  assert.equal(ctx.doc.activeElement.id, 'settingsBtn', 'the focus was not lost, so it is left alone');
  key(ctx, $(ctx, 'settingsBtn'), 'Escape');
  assert.equal(ctx.doc.activeElement.id, 'settingsBtn', 'nothing was open: nothing moves');
  await appDom.closeApp(ctx.dom);
});

// FW-04 -----------------------------------------------------------------------------------------

test('Write is where every theme starts, on a first launch and for a writer who never chose a view (FW-04)', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var i = 0; i < themes.length; i += 1) {
    var ctx = await returning({ theme: themes[i] });
    assert.equal(ctx.App.getViewMode(), 'write', themes[i]);
    assert.equal(ctx.doc.documentElement.classList.contains('wo-mode-write'), true, themes[i]);
    assert.equal(ctx.doc.querySelector('#viewModeSwitch [data-mode="write"]').getAttribute('aria-checked'), 'true');
    await appDom.closeApp(ctx.dom);
  }
});

test('a writer who chose a view keeps it, in any theme (FW-04)', async function () {
  var review = await returning({ theme: 'jason-midnight', viewMode: 'review' });
  assert.equal(review.App.getViewMode(), 'review');
  await appDom.closeApp(review.dom);

  var ctx = await returning({ theme: 'light' });
  ctx.doc.querySelector('#viewModeSwitch [data-mode="edits"]').click();
  assert.equal(storedSettings(ctx).viewMode, 'edits', 'chosen: stored');
  var settings = storedSettings(ctx);
  await appDom.closeApp(ctx.dom);
  var again = await returning(settings);
  assert.equal(again.App.getViewMode(), 'edits');
  await appDom.closeApp(again.dom);
});

test('in Write the Lab still counts for whoever asks: the numbers are kept, only not shown (FW-04)', async function () {
  var ctx = await firstLaunch();
  click(ctx, 'startOfferSampleBtn');
  await settle(400);
  assert.notEqual($(ctx, 'labBadge').textContent, '0', 'the sample has findings');
  assert.equal(ctx.App.getViewMode(), 'write');
  var css = ctx.doc.querySelector('style').textContent;
  assert.match(css, /html\.wo-mode-write #labBadge,\s*html\.wo-mode-write #overflowBadge,\s*html\.wo-mode-write #minLabCount,\s*html\.wo-mode-write #minOverflowCount \{\s*display: none;/);
  await appDom.closeApp(ctx.dom);
});
