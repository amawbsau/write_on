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
