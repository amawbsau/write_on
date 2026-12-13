'use strict';

// The phone toolbar's "More" panel (rev_04): every item reaches its tool. A panel item's click
// bubbles to the document's click-outside handler, which must not close what the item opened.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function openPhoneApp() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden');
}

function chooseFromMore(ctx, itemId) {
  ctx.doc.getElementById('mobileMoreBtn').click();
  assert.ok(shown(ctx.doc, 'mobileActions'), 'More opens its panel');
  assert.equal(ctx.doc.getElementById('mobileMoreBtn').getAttribute('aria-expanded'), 'true');
  ctx.doc.getElementById(itemId).click();
  assert.ok(!shown(ctx.doc, 'mobileActions'), 'choosing an item closes the panel');
  assert.equal(ctx.doc.getElementById('mobileMoreBtn').getAttribute('aria-expanded'), 'false');
}

test('More > File & Export opens the file menu and leaves it open', async function () {
  var ctx = openPhoneApp();
  chooseFromMore(ctx, 'mobileFileBtn');
  assert.ok(shown(ctx.doc, 'fileMenu'), 'file menu stays open');
  assert.equal(ctx.doc.getElementById('fileMenuBtn').getAttribute('aria-expanded'), 'true');
  await appDom.closeApp(ctx.dom);
});

test('More > Insert Equation inserts an equation and leaves its editor open', async function () {
  var ctx = openPhoneApp();
  var doc = ctx.App.getDoc();
  var para = doc.blocks.filter(function (b) { return b.type === 'p'; })[0];
  ctx.App.getState().activeBlockId = para.id;
  var before = JSON.stringify(doc.blocks);
  chooseFromMore(ctx, 'mobileMathBtn');
  assert.notEqual(JSON.stringify(ctx.App.getDoc().blocks), before, 'an equation was inserted');
  assert.ok(shown(ctx.doc, 'mathPopover'), 'equation editor stays open');
  await appDom.closeApp(ctx.dom);
});

test('More > Overflow, The Lab, Settings and Publish each open their place', async function () {
  var ctx = openPhoneApp();
  chooseFromMore(ctx, 'mobileOverflowBtn');
  assert.ok(shown(ctx.doc, 'overflowDrawer'));
  chooseFromMore(ctx, 'mobileLabBtn');
  assert.ok(shown(ctx.doc, 'labDrawer'));
  chooseFromMore(ctx, 'mobileSettingsBtn');
  assert.ok(shown(ctx.doc, 'settingsModal'));
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!shown(ctx.doc, 'settingsModal'), 'Escape closes Settings');
  chooseFromMore(ctx, 'mobilePublishBtn');
  assert.ok(shown(ctx.doc, 'publishModal'));
  await appDom.closeApp(ctx.dom);
});

test('A click outside the More panel closes it', async function () {
  var ctx = openPhoneApp();
  ctx.doc.getElementById('mobileMoreBtn').click();
  assert.ok(shown(ctx.doc, 'mobileActions'));
  ctx.doc.getElementById('editorContainer').click();
  assert.ok(!shown(ctx.doc, 'mobileActions'));
  await appDom.closeApp(ctx.dom);
});

/* Slice 10b: the phone layout. jsdom has no media queries, so a phone is a matchMedia stub. */

function openPhoneWidthApp() {
  var listeners = [];
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.phoneWidth = true;
      win.matchMedia = function (query) {
        return {
          get matches() { return query.indexOf('max-width: 640px') !== -1 && win.phoneWidth; },
          addEventListener: function (type, fn) { listeners.push(fn); }
        };
      };
    }
  });
  var win = dom.window;
  return {
    dom: dom, win: win, doc: win.document, App: win.WriteOnApp,
    resize: function (phone) { win.phoneWidth = phone; listeners.forEach(function (fn) { fn(); }); }
  };
}

function caretIn(ctx, text, offset) {
  var editable = Array.prototype.filter.call(ctx.doc.querySelectorAll('.wo-editable'), function (e) {
    return e.textContent.indexOf(text) !== -1;
  })[0];
  var walker = ctx.doc.createTreeWalker(editable, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  var range = ctx.doc.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.App.getState().activeBlockId = editable.getAttribute('data-block-id');
  return editable;
}

function addParagraph(ctx, text) {
  var doc = ctx.App.getDoc();
  doc.blocks.push(ctx.win.WriteOnCore.createBlock('p', [text]));
  ctx.App.switchDraft(doc.id);
}

test('On a phone, Drafts and More move to the bottom bar, and back when the window widens', async function () {
  var ctx = openPhoneWidthApp();
  var bar = ctx.doc.getElementById('mobileBar');
  var ids = Array.prototype.map.call(bar.querySelectorAll('button'), function (b) { return b.id; });
  assert.deepEqual(ids, ['draftsMenuBtn', 'mobileBarOverflowBtn', 'mobileBarLabBtn', 'mobileFormatBtn', 'mobileMoreBtn']);
  ctx.resize(false);
  assert.ok(ctx.doc.querySelector('.wo-topbar-left #draftsMenuBtn'), 'Drafts is back where it was');
  assert.ok(ctx.doc.querySelector('.wo-topbar-right #mobileMoreBtn'), 'More is back where it was');
  assert.ok(ctx.doc.getElementById('draftsMenuBtn').nextElementSibling.classList.contains('wo-brand'), 'in its place, before the brand');
  ctx.resize(true);
  assert.ok(ctx.doc.querySelector('#mobileBar #draftsMenuBtn'), 'and in the bar again');
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(ctx.App.getState().draftsOpen, true, 'Drafts still opens the drafts from the bar');
  await appDom.closeApp(ctx.dom);
});

test('The bottom bar opens and closes Overflow and the Lab', async function () {
  var ctx = openPhoneWidthApp();
  ctx.doc.getElementById('mobileBarOverflowBtn').click();
  assert.ok(shown(ctx.doc, 'overflowDrawer'));
  ctx.doc.getElementById('mobileBarLabBtn').click();
  assert.ok(shown(ctx.doc, 'labDrawer'));
  ctx.doc.getElementById('mobileBarLabBtn').click();
  assert.ok(!shown(ctx.doc, 'labDrawer'), 'a second tap closes the Lab');
  await appDom.closeApp(ctx.dom);
});

test('More > Words & target opens the statistics and the target', async function () {
  var ctx = openPhoneWidthApp();
  chooseFromMore(ctx, 'mobileStatsBtn');
  assert.ok(shown(ctx.doc, 'statsPopover'));
  await appDom.closeApp(ctx.dom);
});

test('Format selects the word at the caret and shows the selection toolbar; Bold makes it bold', async function () {
  var ctx = openPhoneWidthApp();
  addParagraph(ctx, 'Walking clears the head');
  caretIn(ctx, 'Walking clears', 10);
  ctx.doc.getElementById('mobileFormatBtn').click();
  assert.equal(ctx.win.getSelection().toString(), 'clears');
  assert.ok(shown(ctx.doc, 'selectionToolbar'), 'the selection toolbar is shown');
  ctx.doc.getElementById('selBoldBtn').click();
  assert.ok(JSON.stringify(ctx.App.getDoc().blocks).indexOf('**clears**') !== -1, 'the word is bold');
  await appDom.closeApp(ctx.dom);
});

test('Format with the caret between words takes the whole paragraph', async function () {
  var ctx = openPhoneWidthApp();
  addParagraph(ctx, 'Short. Then more');
  caretIn(ctx, 'Short. Then', 6);
  ctx.doc.getElementById('mobileFormatBtn').click();
  assert.equal(ctx.win.getSelection().toString(), 'Short. Then more');
  assert.ok(shown(ctx.doc, 'selectionToolbar'));
  await appDom.closeApp(ctx.dom);
});

test('Format with no paragraph to format says where to put the caret', async function () {
  var ctx = openPhoneWidthApp();
  ctx.win.getSelection().removeAllRanges();
  ctx.App.getState().activeBlockId = null;
  ctx.doc.getElementById('mobileFormatBtn').click();
  assert.ok(!shown(ctx.doc, 'selectionToolbar'));
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Put the caret in a paragraph/);
  await appDom.closeApp(ctx.dom);
});

/** A finger lifted at (x, y), or with no touch point when x is undefined. */
function touchEnd(ctx, node, x, y) {
  var ev = new ctx.win.Event('touchend', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'changedTouches', { value: x === undefined ? [] : [{ clientX: x, clientY: y }] });
  node.dispatchEvent(ev);
  return ev;
}

// Slice T1 (issue #63): the selection toolbar cancels touchstart to keep the selection, which
// cancels the tap's click, so the tap runs the button on touchend, and only if it ends there.
test('a tap on a selection toolbar button runs it once; a finger slid off it does not', async function () {
  var ctx = openPhoneWidthApp();
  addParagraph(ctx, 'Walking clears the head');
  caretIn(ctx, 'Walking clears', 10);
  ctx.doc.getElementById('mobileFormatBtn').click();
  var bold = ctx.doc.getElementById('selBoldBtn');
  var under = ctx.doc.body;
  ctx.doc.elementFromPoint = function () { return under; };
  var start = new ctx.win.Event('touchstart', { bubbles: true, cancelable: true });
  bold.dispatchEvent(start);
  assert.equal(start.defaultPrevented, true, 'touchstart keeps the selection');
  assert.equal(touchEnd(ctx, bold, 5, 5).defaultPrevented, true, 'no click follows');
  assert.ok(JSON.stringify(ctx.App.getDoc().blocks).indexOf('**clears**') === -1, 'a finger slid off does nothing');
  under = bold.firstChild;
  touchEnd(ctx, bold, 5, 5);
  assert.ok(JSON.stringify(ctx.App.getDoc().blocks).indexOf('**clears**') !== -1, 'a tap on the button bolds the word');
  await appDom.closeApp(ctx.dom);
});

test('a touchend with no touch point still runs the button it ended on', async function () {
  var ctx = openPhoneWidthApp();
  addParagraph(ctx, 'Walking clears the head');
  caretIn(ctx, 'Walking clears', 10);
  ctx.doc.getElementById('mobileFormatBtn').click();
  touchEnd(ctx, ctx.doc.getElementById('selItalicBtn'));
  assert.ok(JSON.stringify(ctx.App.getDoc().blocks).indexOf('*clears*') !== -1, 'the word is italic');
  await appDom.closeApp(ctx.dom);
});
