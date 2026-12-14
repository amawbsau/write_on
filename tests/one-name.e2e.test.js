'use strict';

// Slice DR4 of issue #21, "one name per thing", in jsdom: every visible text, title, placeholder
// and aria-label, with the menus, the palette, the Lab, a take's list and the preflight open,
// calls a take a take, and names no brand ("Spoken Ear", "Thesis X-Ray") or a second thing
// "Margin Notes". The working file's syntax and the code's own names are unchanged. Built like
// L2's name test (tests/settings.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, width: 1400 });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function visibleText(doc) {
  var parts = [doc.title];
  var walker = doc.createTreeWalker(doc.body, 4);
  for (var node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement.closest('script, style, template')) parts.push(node.nodeValue);
  }
  Array.prototype.forEach.call(doc.querySelectorAll('[title], [placeholder], [aria-label], [alt]'), function (n) {
    ['title', 'placeholder', 'aria-label', 'alt'].forEach(function (a) { if (n.hasAttribute(a)) parts.push(n.getAttribute(a)); });
  });
  return parts.join('\n');
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

// "Alternative control, not version control" is the product's idea, not a name for a take.
var ALTERNATIVE = /\balternatives?\b(?! control)/i;

function offenders(text) {
  return text.split('\n').filter(function (line) {
    return ALTERNATIVE.test(line) || /Margin Notes/.test(line) || /Spoken Ear/i.test(line) || /Thesis X-Ray/i.test(line);
  }).map(function (line) { return line.trim(); });
}

async function openEverything(ctx) {
  var doc = ctx.doc;
  var win = ctx.win;
  doc.getElementById('toolsMenuBtn').click();
  doc.getElementById('fileMenuBtn').click();
  var word = doc.querySelector('.wo-alt');
  word.click();
  await settle();
  var editable = doc.querySelector('.wo-block .wo-editable');
  editable.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }));
  var input = doc.getElementById('paletteInput');
  ctx.App.openPalette ? ctx.App.openPalette() : doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  input.value = '';
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
  return visibleText(doc);
}

test('no visible text calls a take an alternative, or names a brand or a second "Margin Notes"', async function () {
  var ctx = open();
  var seen = await openEverything(ctx);
  ['take', 'alt', 'overflow', 'outline', 'read', 'spine', 'stash'].forEach(function (q) {
    var input = ctx.doc.getElementById('paletteInput');
    input.value = q;
    input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    seen += '\n' + visibleText(ctx.doc);
  });
  ctx.App.openPublishModal('ghost');
  await settle();
  seen += '\n' + visibleText(ctx.doc);
  ctx.doc.getElementById('settingsBtn').click();
  seen += '\n' + visibleText(ctx.doc);
  assert.deepEqual(offenders(seen).filter(function (l, i, all) { return all.indexOf(l) === i; }), []);
  await appDom.closeApp(ctx.dom);
});

test('the selection toolbar offers "+ Take", Settings a "Take marker", Overflow its "Scratch notes"', async function () {
  var ctx = open();
  var doc = ctx.doc;
  assert.equal(doc.getElementById('selAltBtn').textContent, '+ Take');
  assert.equal(doc.getElementById('settingHighlightLabel').textContent, 'Take marker');
  assert.equal(doc.querySelector('label[for="overflowScratchpad"]').textContent, 'Scratch notes');
  assert.equal(doc.getElementById('overflowScratchpad').placeholder, 'Notes, word ideas, a rough outline: saved with this draft');
  assert.match(doc.getElementById('overflowExtrasBtn').title, /scratch notes/);
  assert.equal(doc.querySelector('#overflowAddForm button[type="submit"]').textContent, '+ Stash card');
  assert.equal(doc.querySelector('#outlinePanelBtn > span').textContent.trim(), 'Paragraph notes');
  assert.equal(doc.getElementById('outlineTitle').textContent, 'Paragraph notes', 'the panel is called what Tools calls it');
  assert.equal(doc.querySelectorAll('.wo-menu-brand').length, 0, 'no brand tags in Tools');
  assert.equal(doc.getElementById('craftSpineToggle').parentElement.textContent.trim(), 'Outline & reorder');
  await appDom.closeApp(ctx.dom);
});

test('the welcome draft sends the writer to Edits to try its takes', async function () {
  var ctx = open();
  var text = ctx.App.getDoc().blocks.map(function (b) { return b.variants.join('\n'); }).join('\n');
  assert.match(text, /In Edits, click a dotted phrase/);
  assert.doesNotMatch(text, /Click any highlighted phrasing/);
  await appDom.closeApp(ctx.dom);
});

function shownText(win, node) {
  if (node.nodeType === 3) return node.nodeValue.replace(/\u200B/g, '');
  if (node.nodeType !== 1 || win.getComputedStyle(node).display === 'none') return '';
  return Array.prototype.map.call(node.childNodes, function (c) { return shownText(win, c); }).join('');
}

test('in Write a hidden ghost takes one neighbouring space with it, on the page only', async function () {
  var ctx = open();
  var ghost = ctx.doc.querySelector('.wo-editable .wo-ghost');
  var editable = ghost.closest('.wo-editable');
  var before = ctx.App.getDoc().blocks.map(function (b) { return b.variants.slice(); });
  ctx.App.setViewMode('write');
  assert.match(shownText(ctx.win, editable), /up front, and sweep/, 'one space, not two');
  ctx.App.setViewMode('edits');
  assert.match(shownText(ctx.win, editable), /up front, fade doubtful .* outright, and sweep/, 'in Edits the ghost shows with its spaces');
  editable.dispatchEvent(new ctx.win.Event('input', { bubbles: true })); // read back from the page
  assert.deepEqual(ctx.App.getDoc().blocks.map(function (b) { return b.variants.slice(); }), before, 'the draft is unchanged');
  await appDom.closeApp(ctx.dom);
});

// Slice DR10 (issue #21, design review 2, finding 6): choosing a take is "Keep" everywhere.
test('choosing a take is "Keep" in every menu, the palette and the tutorial, never "Settle"', async function () {
  var ctx = open();
  var doc = ctx.doc;
  function label(id) { return doc.querySelector('#' + id + ' > span').textContent; }
  assert.equal(label('ctxSettleAltBtn'), 'Keep this take');
  assert.equal(label('ctxFlipAltBtn'), 'Flip to the next take');
  assert.equal(label('ctxChordAltBtn'), 'Switch with other choices…');
  assert.equal(label('blkSettleAltBtn'), 'Keep this paragraph take');
  assert.equal(label('blkFlipAltBtn'), 'Flip to the next take');
  var settle = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'alt.settle'; })[0];
  assert.equal(settle.label, 'Keep the take showing');
  var seen = await openEverything(ctx);
  var settles = seen.split('\n').filter(function (l) { return /\bsettles?\b/i.test(l); });
  assert.deepEqual(settles, []);
  await appDom.closeApp(ctx.dom);
});

test('the tutorial says Keep, by keys and by touch', function () {
  var Tutorial = require('../src/tutorial.js');
  [false, true].forEach(function (touch) {
    var text = JSON.stringify(Tutorial.lessons({ touch: touch, mac: false }));
    assert.doesNotMatch(text, /\bsettl(e|es|ing)\b/i);
    if (touch) assert.match(text, /Keep it: tap Keep…/);
  });
});

// Finding 10: the tab and the window name the draft first, the app's name after it.
test('the tab names the draft and follows switching, typing the title and a new draft', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var App = ctx.App;
  assert.equal(doc.title, App.getDoc().title + ' — Write_On', 'on boot');
  var input = doc.getElementById('docTitleInput');
  input.value = 'Roads and the council';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(doc.title, 'Roads and the council — Write_On', 'renamed');
  var first = App.getDoc().id;
  App.createNewDraft();
  assert.equal(doc.title, 'Untitled draft — Write_On', 'a new draft has no title yet');
  App.switchDraft(first);
  assert.equal(doc.title, 'Roads and the council — Write_On', 'switched back');
  await appDom.closeApp(ctx.dom);
});
