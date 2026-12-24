'use strict';

// P6 of stream #259 (the owner's decisions of 24 December 2026), the wiring in jsdom; Chromium
// measures it in tests/december-p6.journey.test.js.
//   ED-12 A: on a phone Settings opens on the list of its sections; a tap opens one, Back returns.
//   ED-11 A: Focus mode is an entry in More (the tablet bar gives its place to Lab and Overflow).
//   ED-17 B: a press doesn't change html[data-pointer] under itself: the bar is laid out again only
//            once the press is over, so the click lands on what was pressed.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

/** The app at a phone's width (the width queries answer as a 390 px window would). */
function openPhone(extra) {
  return appDom.open({
    width: 390,
    beforeParse: function (win) {
      win.matchMedia = function (q) {
        var max = /max-width:\s*(\d+)px/.exec(q);
        return { matches: Boolean(max) && 390 <= Number(max[1]), media: q, addEventListener: function () {}, addListener: function () {} };
      };
      if (extra) extra(win);
    }
  });
}

function face(ctx) {
  return appDom.byId(ctx, 'settingsModal').getAttribute('data-face');
}

function key(ctx, target, name) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

function shownPanels(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#settingsModal [role="tabpanel"]'), function (p) {
    return !p.classList.contains('wo-hidden');
  }).map(function (p) { return p.id; });
}

test('ED-12: on a phone Settings opens on the list; a tap opens a section with Back focused; Back returns to its row', async function () {
  var ctx = openPhone();
  appDom.byId(ctx, 'mobileMoreBtn').click();
  appDom.byId(ctx, 'mobileSettingsBtn').click();
  assert.ok(appDom.shown(ctx, 'settingsModal'));
  assert.equal(face(ctx), 'list', 'the list of sections first');

  var writing = appDom.byId(ctx, 'settingsTab-writing');
  writing.click();
  assert.equal(face(ctx), 'section', 'a tap opens the section');
  assert.deepEqual(shownPanels(ctx), ['settingsPanel-writing']);
  assert.equal(appDom.byId(ctx, 'settingsSectionName').textContent, 'Writing', 'the section is named beside Back');
  assert.equal(ctx.doc.activeElement.id, 'settingsBackBtn', 'the focus is on Back');

  appDom.byId(ctx, 'settingsBackBtn').click();
  assert.equal(face(ctx), 'list', 'Back returns to the list');
  assert.equal(ctx.doc.activeElement, writing, 'with the focus on the row it came from');

  // Closed and opened again, it is the list again, whichever section was last open.
  appDom.byId(ctx, 'closeSettingsBtn').click();
  appDom.byId(ctx, 'mobileMoreBtn').click();
  appDom.byId(ctx, 'mobileSettingsBtn').click();
  assert.equal(face(ctx), 'list');
  await appDom.closeApp(ctx.dom);
});

test('ED-12: in the phone\'s list the arrows move along the rows without opening one; Enter (a click) opens', async function () {
  var ctx = openPhone();
  appDom.byId(ctx, 'settingsBtn').click();
  var first = appDom.byId(ctx, 'settingsTab-appearance');
  first.focus();
  key(ctx, first, 'ArrowDown');
  assert.equal(ctx.doc.activeElement.id, 'settingsTab-writing', 'Down moves to the next row');
  assert.equal(face(ctx), 'list', 'and opens nothing');
  assert.deepEqual(shownPanels(ctx), ['settingsPanel-appearance'], 'the section underneath is as it was');
  key(ctx, ctx.doc.activeElement, 'End');
  assert.equal(ctx.doc.activeElement.id, 'settingsTab-drafts', 'End goes to the last row shown');
  ctx.doc.activeElement.click();
  assert.equal(face(ctx), 'section');
  assert.deepEqual(shownPanels(ctx), ['settingsPanel-drafts']);
  await appDom.closeApp(ctx.dom);
});

test('ED-12: what opens Settings at a section (a gloss from the Lab) shows that section on a phone, with Back to the list', async function () {
  var ctx = openPhone();
  appDom.byId(ctx, 'settingsBtn').click();
  assert.equal(face(ctx), 'list');
  appDom.byId(ctx, 'closeSettingsBtn').click();
  ctx.App.openGlossarySetting();
  assert.equal(face(ctx), 'section', 'straight to the section asked for');
  assert.deepEqual(shownPanels(ctx), ['settingsPanel-checks']);
  assert.equal(appDom.byId(ctx, 'settingsSectionName').textContent, 'Checks');
  assert.equal(ctx.doc.activeElement.id, 'settingJargonGlossary', 'the field it came for keeps the focus');
  appDom.byId(ctx, 'settingsBackBtn').click();
  assert.equal(face(ctx), 'list');
  await appDom.closeApp(ctx.dom);
});

test('ED-12: wider than a phone the section shows beside the list, and the arrows choose as before', async function () {
  var ctx = appDom.open();
  appDom.byId(ctx, 'settingsBtn').click();
  assert.equal(face(ctx), 'section', 'no list-only face');
  var first = appDom.byId(ctx, 'settingsTab-appearance');
  first.focus();
  key(ctx, first, 'ArrowDown');
  assert.equal(ctx.doc.activeElement.id, 'settingsTab-writing');
  assert.deepEqual(shownPanels(ctx), ['settingsPanel-writing'], 'the arrow chose the section');
  assert.equal(face(ctx), 'section');
  appDom.byId(ctx, 'settingsTab-goals').click();
  assert.equal(ctx.doc.activeElement.id === 'settingsBackBtn', false, 'the focus is not sent to a Back that isn\'t shown');
  await appDom.closeApp(ctx.dom);
});

test('ED-11: More has Focus mode, which closes the sheet and hides the toolbar', async function () {
  var ctx = appDom.open();
  appDom.byId(ctx, 'mobileMoreBtn').click();
  var entry = appDom.byId(ctx, 'mobileFocusBtn');
  assert.ok(entry, 'More has a Focus mode entry');
  assert.equal(entry.textContent.trim(), 'Focus mode');
  entry.click();
  assert.equal(appDom.shown(ctx, 'mobileActions'), false, 'the sheet closes');
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'minimal', 'focus mode is on');
  await appDom.closeApp(ctx.dom);
});

function pointerEvent(ctx, target, type, pointerType) {
  var ev = new ctx.win.MouseEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  target.dispatchEvent(ev);
}

function pointerMode(ctx) {
  return ctx.doc.documentElement.getAttribute('data-pointer');
}

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

test('ED-17: a mouse press on a touch device leaves the layout alone until its click, which opens More', async function () {
  var ctx = appDom.open({
    beforeParse: function (win) { Object.defineProperty(win.navigator, 'maxTouchPoints', { value: 5, configurable: true }); }
  });
  assert.equal(pointerMode(ctx), 'touch', 'a touch device starts in touch');
  var more = appDom.byId(ctx, 'mobileMoreBtn');
  pointerEvent(ctx, more, 'pointerdown', 'mouse');
  assert.equal(pointerMode(ctx), 'touch', 'the press itself changes nothing under the pointer');
  assert.equal(ctx.App.getState().lastPointerType, 'mouse', 'though the app knows a mouse is in use');
  pointerEvent(ctx, more, 'pointerup', 'mouse');
  more.click();
  assert.equal(more.getAttribute('aria-expanded'), 'true', 'the click opens the sheet');
  assert.ok(appDom.shown(ctx, 'mobileActions'));
  assert.equal(pointerMode(ctx), 'fine', 'and the page is laid out for the mouse once the click has landed');
  await appDom.closeApp(ctx.dom);
});

test('ED-17: a press that ends without a click (a drag, a scroll) still changes the pointer mode, a moment later', async function () {
  var ctx = appDom.open();
  assert.equal(pointerMode(ctx), 'fine');
  pointerEvent(ctx, ctx.doc.body, 'pointerdown', 'touch');
  assert.equal(pointerMode(ctx), 'fine', 'not during the press');
  pointerEvent(ctx, ctx.doc.body, 'pointerup', 'touch');
  await wait(500);
  assert.equal(pointerMode(ctx), 'touch', 'after it');
  pointerEvent(ctx, ctx.doc.body, 'pointerdown', 'mouse');
  pointerEvent(ctx, ctx.doc.body, 'pointercancel', 'mouse');
  await wait(500);
  assert.equal(pointerMode(ctx), 'fine', 'a cancelled press too');
  await appDom.closeApp(ctx.dom);
});
