'use strict';

// The tour of the controls (slice T1 of issue #21's tutorial), in jsdom: a first launch offers it
// in the line at the foot of the window and never starts it (FW-01, ADR 0067); taken, it walks its steps, ends by Done, Skip tour, Esc, typing or a click elsewhere, and is
// taken again from the palette, Tools › Help, More › Help and Settings. Its place, contrast and
// touch sizes are checked in Chromium (tests/tour.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(options) {
  return appDom.open(options);
}

async function booted(ctx) {
  await ctx.App.getState().recoveryReady;
  await new Promise(function (r) { setTimeout(r, 0); });
  return ctx;
}

/** A first launch, the tour taken from the line at the foot of the window. */
async function firstRun() {
  var ctx = await booted(open({ firstRun: true }));
  assert.equal(appDom.shown(ctx, 'tourCard'), false, 'offered, never started by itself');
  ctx.doc.getElementById('startOfferTourBtn').click();
  return ctx;
}

function text(ctx, id) {
  return ctx.doc.getElementById(id).textContent;
}

function click(ctx, id) {
  ctx.doc.getElementById(id).click();
}

function key(ctx, target, k, mods) {
  var m = mods || {};
  var ev = new ctx.win.KeyboardEvent('keydown', { key: k, shiftKey: Boolean(m.shift), ctrlKey: Boolean(m.ctrl), bubbles: true, cancelable: true });
  (target || ctx.doc.activeElement).dispatchEvent(ev);
  return ev;
}

function tick() {
  return new Promise(function (r) { setTimeout(r, 5); });
}

function inPage(ctx) {
  var ae = ctx.doc.activeElement;
  return Boolean(ae && ae.closest('#editorContainer'));
}

test('taken from a first launch\'s line, the tour opens at step 1, focus on its heading', async function () {
  var ctx = await firstRun();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  var card = ctx.doc.getElementById('tourCard');
  assert.equal(card.getAttribute('role'), 'dialog');
  assert.equal(card.getAttribute('aria-modal'), 'false');
  assert.equal(card.getAttribute('aria-labelledby'), 'tourTitle');
  assert.equal(ctx.doc.activeElement.id, 'tourTitle');
  assert.equal(text(ctx, 'tourTitle'), 'Your draft');
  assert.equal(text(ctx, 'tourCount'), '1 of 8');
  assert.equal(appDom.shown(ctx, 'tourBackBtn'), false, 'no Back on the first step');
  assert.equal(appDom.shown(ctx, 'tourRing'), true, 'a ring round the title');
  assert.ok(!card.contains(ctx.doc.getElementById('appRoot')) && !ctx.doc.getElementById('appRoot').contains(card), 'outside the page, so a dialog doesn\'t make it inert');
  await appDom.closeApp(ctx.dom);
});

test('no boot opens the tour by itself: not a first launch, a return, or the journeys\' kit', async function () {
  var first = await booted(open());
  assert.equal(appDom.shown(first, 'tourCard'), false, 'the kit the test helpers set');
  await new Promise(function (r) { setTimeout(r, 250); });
  var stored = first.win.localStorage.getItem(appDom.KEYS.docs);
  assert.ok(stored, 'the Welcome draft was saved');
  await appDom.closeApp(first.dom);
  var again = await booted(open({ firstRun: true, storage: { [appDom.KEYS.docs]: stored } }));
  assert.equal(appDom.shown(again, 'tourCard'), false, 'a return');
  assert.equal(appDom.shown(again, 'startOffer'), false, 'and nothing is offered on one');
  await appDom.closeApp(again.dom);
});

test('Next walks every step, Back returns, and Done ends it with focus on the page', async function () {
  var ctx = await firstRun();
  var titles = [text(ctx, 'tourTitle')];
  click(ctx, 'tourNextBtn');
  assert.equal(text(ctx, 'tourCount'), '2 of 8');
  assert.equal(appDom.shown(ctx, 'tourBackBtn'), true);
  click(ctx, 'tourBackBtn');
  assert.equal(text(ctx, 'tourCount'), '1 of 8', 'Back from step 2 is step 1');
  for (var i = 1; i < 8; i += 1) {
    click(ctx, 'tourNextBtn');
    titles.push(text(ctx, 'tourTitle'));
    assert.equal(ctx.doc.activeElement.id, 'tourTitle', 'focus on the heading at each step');
    assert.doesNotMatch(text(ctx, 'tourCard'), /alternative/i);
  }
  assert.deepEqual(titles, ['Your draft', 'Three views', 'Library', 'The Lab', 'Overflow and Sources', 'Tools', 'File, Publish and Settings', 'Any command']);
  assert.equal(text(ctx, 'tourNextBtn'), 'Done');
  assert.match(text(ctx, 'tourText'), /Ctrl\+K/);
  assert.equal(appDom.shown(ctx, 'tourRing'), false, 'the last step points at the page: no ring');
  click(ctx, 'tourNextBtn');
  assert.equal(appDom.shown(ctx, 'tourCard'), false);
  assert.equal(appDom.shown(ctx, 'tourRing'), false);
  assert.ok(inPage(ctx), 'focus back on the page');
  await appDom.closeApp(ctx.dom);
});

test('Skip tour and Esc end it with focus back on the page, the caret where it was', async function () {
  var ctx = await firstRun();
  click(ctx, 'tourSkipBtn');
  assert.equal(appDom.shown(ctx, 'tourCard'), false);
  assert.ok(inPage(ctx));

  var editable = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  editable.textContent = 'The first words of a first draft.';
  editable.focus();
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, 3);
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  click(ctx, 'menuTour');
  await tick();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  var esc = key(ctx, null, 'Escape');
  assert.equal(esc.defaultPrevented, true);
  assert.equal(appDom.shown(ctx, 'tourCard'), false);
  assert.equal(ctx.doc.activeElement, editable, 'the same paragraph');
  assert.equal(ctx.win.getSelection().getRangeAt(0).startOffset, 3, 'the caret where it was');
  await appDom.closeApp(ctx.dom);
});

test('Tab goes round the card\'s buttons', async function () {
  var ctx = await firstRun();
  click(ctx, 'tourNextBtn');
  key(ctx, null, 'Tab');
  assert.equal(ctx.doc.activeElement.id, 'tourSkipBtn');
  key(ctx, null, 'Tab');
  assert.equal(ctx.doc.activeElement.id, 'tourBackBtn');
  key(ctx, null, 'Tab');
  assert.equal(ctx.doc.activeElement.id, 'tourNextBtn');
  key(ctx, null, 'Tab');
  assert.equal(ctx.doc.activeElement.id, 'tourSkipBtn', 'round again');
  key(ctx, null, 'Tab', { shift: true });
  assert.equal(ctx.doc.activeElement.id, 'tourNextBtn', 'Shift+Tab goes back round');
  ctx.doc.getElementById('tourTitle').focus();
  key(ctx, null, 'Tab', { shift: true });
  assert.equal(ctx.doc.activeElement.id, 'tourNextBtn', 'from the heading, Shift+Tab to the last');
  key(ctx, null, ' ');
  assert.equal(appDom.shown(ctx, 'tourCard'), true, 'Space on a button is not typing');
  await appDom.closeApp(ctx.dom);
});

test('typing ends it and the keys go to the page; a click elsewhere ends it too', async function () {
  var ctx = await firstRun();
  key(ctx, null, '.', { ctrl: true });
  assert.equal(appDom.shown(ctx, 'tourCard'), true, 'a shortcut is not typing');
  key(ctx, null, 'a');
  assert.equal(appDom.shown(ctx, 'tourCard'), false);
  assert.ok(inPage(ctx), 'the key went to the page');

  click(ctx, 'settingsTourBtn');
  await tick();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  ctx.doc.getElementById('statsPillBtn').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(appDom.shown(ctx, 'tourCard'), false, 'a click elsewhere');

  click(ctx, 'settingsTourBtn');
  await tick();
  ctx.doc.getElementById('tourNextBtn').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(appDom.shown(ctx, 'tourCard'), true, 'a click on the card is the card\'s');
  key(ctx, ctx.doc.getElementById('docTitleInput'), 'b');
  assert.equal(appDom.shown(ctx, 'tourCard'), false, 'typing outside the card ends it');
  await appDom.closeApp(ctx.dom);
});

test('each replay starts at step 1 and closes what it came from', async function () {
  var ctx = await booted(open());
  assert.equal(appDom.shown(ctx, 'tourCard'), false);

  // The palette finds it by its words.
  key(ctx, ctx.doc.body, 'k', { ctrl: true });
  var input = ctx.doc.getElementById('paletteInput');
  input.value = 'tour';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var labels = Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList [role="option"] .wo-palette-label'), function (n) { return n.textContent; });
  assert.ok(labels.indexOf('Help: tour of the controls') !== -1, 'found by "tour"');
  input.value = 'walkthrough';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.doc.querySelector('#paletteList [role="option"] .wo-palette-label').textContent, 'Help: tour of the controls');
  key(ctx, input, 'Enter');
  assert.equal(appDom.shown(ctx, 'commandPalette'), false, 'the palette closes');
  await tick();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  assert.equal(text(ctx, 'tourCount'), '1 of 8');
  click(ctx, 'tourNextBtn');
  click(ctx, 'tourNextBtn');

  // Tools › Help, while the tour is open: back to step 1.
  click(ctx, 'toolsMenuBtn');
  assert.equal(appDom.shown(ctx, 'toolsMenu'), true);
  click(ctx, 'menuTour');
  assert.equal(appDom.shown(ctx, 'toolsMenu'), false, 'the menu closes');
  await tick();
  assert.equal(text(ctx, 'tourCount'), '1 of 8');
  click(ctx, 'tourSkipBtn');

  // More › Help.
  click(ctx, 'mobileMoreBtn');
  assert.equal(appDom.shown(ctx, 'mobileActions'), true);
  click(ctx, 'mobileTourBtn');
  assert.equal(appDom.shown(ctx, 'mobileActions'), false, 'the sheet closes');
  assert.equal(ctx.doc.getElementById('mobileMoreBtn').getAttribute('aria-expanded'), 'false');
  await tick();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  click(ctx, 'tourSkipBtn');

  // Settings' "Learn Write_On" row, on the Writing tab.
  click(ctx, 'settingsBtn');
  assert.equal(appDom.shown(ctx, 'settingsModal'), true);
  var row = ctx.doc.getElementById('settingsTourBtn');
  assert.equal(row.closest('[role="tabpanel"]').id, 'settingsPanel-writing');
  assert.match(row.parentElement.textContent, /Learn Write_On/);
  click(ctx, 'settingsTourBtn');
  assert.equal(appDom.shown(ctx, 'settingsModal'), false, 'Settings closes');
  await tick();
  assert.equal(appDom.shown(ctx, 'tourCard'), true);
  assert.equal(ctx.doc.activeElement.id, 'tourTitle');
  assert.equal(text(ctx, 'tourCount'), '1 of 8');
  await appDom.closeApp(ctx.dom);
});

test('a resize or a theme change re-draws the open step; by touch its words name no key', async function () {
  var ctx = await firstRun();
  click(ctx, 'tourNextBtn');
  click(ctx, 'tourNextBtn');
  click(ctx, 'tourNextBtn');
  assert.equal(text(ctx, 'tourTitle'), 'The Lab');
  ctx.App.getState().lastPointerType = 'touch';
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(text(ctx, 'tourTitle'), 'The Lab', 'the same step');
  assert.ok(ctx.doc.getElementById('tourCard').classList.contains('is-touch'));
  ctx.doc.documentElement.setAttribute('data-theme', 'jason-midnight');
  await tick();
  assert.equal(text(ctx, 'tourTitle'), 'The Lab');
  for (var i = 0; i < 4; i += 1) click(ctx, 'tourNextBtn');
  assert.equal(text(ctx, 'tourTitle'), 'Bold, takes and ghosts');
  assert.doesNotMatch(text(ctx, 'tourCard'), /Ctrl|⌘|Alt\+/);
  click(ctx, 'tourNextBtn');
  assert.equal(appDom.shown(ctx, 'tourCard'), false);
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(appDom.shown(ctx, 'tourCard'), false, 'a resize after it ended opens nothing');
  await appDom.closeApp(ctx.dom);
});

test('under Windows\' caption buttons (Window Controls Overlay), the card is placed clear of them (slice T3)', async function () {
  var ctx = await booted(open({
    firstRun: true,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      // The title-bar area ends where the caption buttons begin: here, across the whole top band.
      win.navigator.windowControlsOverlay = { visible: true, getTitlebarAreaRect: function () { return { left: 0, right: 0, top: 0, bottom: 52 }; } };
    }
  }));
  click(ctx, 'startOfferTourBtn');
  var card = ctx.doc.getElementById('tourCard');
  card.getBoundingClientRect = function () { return { left: 0, top: 0, right: 340, bottom: 150, width: 340, height: 150 }; };
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(card.style.top, '60px', 'below the caption buttons, by the card\'s margin');
  await appDom.closeApp(ctx.dom);
});
