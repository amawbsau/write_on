'use strict';

// Slice U14 of issue #21, "rename Drafts to Library" (owner decision of 14 December 2026), in
// jsdom: the place where drafts live is called the Library everywhere a person reads it (the top
// bar's button and count, the list's heading, its close button, Settings, the palette, the tour,
// Move back), while a single piece of writing stays "a draft" ("New draft", "Back up all drafts",
// "Drafts are saved as you write…"). Stored keys, ids and classes are unchanged.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, width: 1400 });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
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

// The pieces keep their name: these sentences mean the drafts themselves, not the place.
var PIECES = [
  /Drafts are saved as you write/g,
  /Drafts on each device stay there/g,
  /Drafts on this device stay/g,
  // The owner's decision of 15 December 2026 (#21): inside the Library, the first tab and where a
  // finished draft goes back to say Drafts.
  /^Drafts( \(\d+\))?$/g,
  /Move back to Drafts(: .*)?/g
];

function offenders(text) {
  return text.split('\n').map(function (line) {
    return PIECES.reduce(function (s, re) { return s.replace(re, ''); }, line);
  }).filter(function (line) {
    return /\bDrafts\b/.test(line) || /\b(show|close|to) drafts\b/i.test(line);
  }).map(function (line) { return line.trim(); });
}

function seedFinished(ctx) {
  var state = ctx.App.getState();
  var current = state.activeDocId;
  var harbour = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.', { title: 'Harbour' });
  harbour.meta.finished = true;
  state.docs.push(harbour);
  ctx.App.switchDraft(current);
  return harbour;
}

test('the top bar reads "Library (n)" and opens the list headed Library', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var btn = doc.getElementById('draftsMenuBtn');
  var n = ctx.App.getState().docs.length;
  assert.equal(doc.getElementById('draftsCountLabel').textContent, 'Library (' + n + ')');
  assert.match(btn.getAttribute('title'), /^Library/);
  btn.click();
  var sidebar = doc.getElementById('draftsSidebar');
  assert.equal(ctx.App.getState().draftsOpen, true);
  assert.equal(sidebar.getAttribute('aria-label'), 'Library');
  assert.equal(sidebar.querySelector('.wo-drawer-header h2').textContent, 'Library');
  assert.equal(doc.getElementById('closeDraftsBtn').getAttribute('aria-label'), 'Close Library');
  // The owner's decision of 15 December 2026 (#21): inside the Library, the first tab says Drafts.
  assert.deepEqual(Array.prototype.map.call(doc.querySelectorAll('.wo-drafts-shelf'), function (b) { return b.textContent.replace(/ \(\d+\)$/, ''); }),
    ['Drafts', 'Finished', 'Recently deleted']);
  assert.equal(doc.getElementById('newDraftBtn').textContent.trim().replace(/^\+\s*/, ''), 'New', 'a new piece is still a draft');
  await appDom.closeApp(ctx.dom);
});

test('a finished draft moves back to Drafts', async function () {
  var ctx = open();
  var doc = ctx.doc;
  seedFinished(ctx);
  doc.getElementById('draftsMenuBtn').click();
  doc.querySelector('.wo-drafts-shelf[data-shelf="finished"]').click();
  var back = doc.querySelector('[aria-label="Move back to Drafts: Harbour"]');
  assert.ok(back, 'the row\'s action names Drafts');
  assert.equal(doc.getElementById('finishedMoveBackBtn').textContent, 'Move back to Drafts');
  back.click();
  assert.ok(!ctx.App.getState().docs.filter(function (d) { return d.title === 'Harbour'; })[0].meta.finished);
  await appDom.closeApp(ctx.dom);
});

test('no visible text names the place "Drafts"; the pieces stay drafts', async function () {
  var ctx = open();
  var doc = ctx.doc;
  var win = ctx.win;
  seedFinished(ctx);
  doc.getElementById('draftsMenuBtn').click();
  var seen = visibleText(doc);
  doc.querySelector('.wo-drafts-shelf[data-shelf="finished"]').click();
  seen += '\n' + visibleText(doc);
  ['library', 'drafts', 'draft', 'back up'].forEach(function (q) {
    ctx.App.openPalette ? ctx.App.openPalette() : doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    var input = doc.getElementById('paletteInput');
    input.value = q;
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    seen += '\n' + visibleText(doc);
  });
  doc.getElementById('settingsBtn').click();
  seen += '\n' + visibleText(doc);
  assert.match(seen, /Library &(amp;)? backup/, 'Settings names the Library');
  assert.match(seen, /Back up all drafts/, 'the pieces stay drafts');
  assert.match(seen, /New draft/);
  assert.deepEqual(offenders(seen).filter(function (l, i, all) { return all.indexOf(l) === i; }), []);
  await appDom.closeApp(ctx.dom);
});

test('the palette shows the Library in its own group', async function () {
  var ctx = open();
  var Commands = ctx.win.WriteOnCommands;
  assert.deepEqual(Array.from(Commands.GROUPS), ['Actions', 'Library', 'Settings', 'Publish']);
  var show = Commands.COMMANDS.filter(function (c) { return c.id === 'drafts.show'; })[0];
  assert.equal(show.label, 'Show the Library');
  assert.equal(show.group, 'Library');
  await appDom.closeApp(ctx.dom);
});
