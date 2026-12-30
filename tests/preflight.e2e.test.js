'use strict';

// The check before export or publish (writing help, item 9, issue #22), in jsdom. Before an export
// (File's Markdown, copy, Word, LaTeX and share items) the draft's open items are listed: a paragraph's or
// a word's takes still open, ghosted words, TK/TODO/XXX, empty headings and likely slips, each with
// Show me. It never blocks (the owner's decision of 13 December 2026): "Export anyway" exports, and
// a settled draft exports at once. Publish lists the same items above Send (DR5), with "Publish
// anyway"; its buttons work either way. The check never changes the draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var shown = appDom.shown;
var byId = appDom.byId;

var OPEN = [
  ['h1', 'A short piece'],
  ['p', 'The plan is {quick || >fast} and cheap.'],
  ['h2', ''],
  ['p', 'We could of gone. The date is TK.']
];

var SETTLED = [
  ['h1', 'A short piece'],
  ['p', 'The plan is fast and cheap.']
];

function draft(texts) {
  return {
    id: 'doc-a', title: 'A short piece', updatedAt: 2, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(texts) {
  return appDom.open({ drafts: { activeDocId: 'doc-a', docs: [draft(texts)] } });
}

/** Signed in on the hosted app, the one place Publish opens. */
async function openSignedIn(texts) {
  var server = require('./helpers/fake-drafts-server.js').fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var ctx = appDom.open({ drafts: { activeDocId: 'doc-a', docs: [draft(texts)] }, beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  return ctx;
}

function lines(ctx, listId) {
  return Array.prototype.map.call(byId(ctx, listId).querySelectorAll('.wo-preflight-text'), function (n) { return n.textContent; });
}

function showMe(ctx, listId, index) {
  Array.prototype.filter.call(byId(ctx, listId).querySelectorAll('button'), function (b) {
    return b.textContent === 'Show me';
  })[index].click();
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

var LISTED = [
  '¶ 1: 1 take still open',
  'An empty heading',
  '¶ 2: “TK” still in the text',
  '¶ 2: “could of”: did you mean “could have”?'
];

test('a settled draft exports at once, with no list', async function () {
  var ctx = open(SETTLED);
  try {
    byId(ctx, 'menuExportCleanMd').click();
    await settle();
    assert.equal(shown(ctx, 'preflightModal'), false);
    assert.equal(ctx.App.getLastExport().kind, 'clean-md');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with open items, export lists them first; Export anyway exports, and the draft is unchanged', async function () {
  var ctx = open(OPEN);
  try {
    var before = JSON.stringify(ctx.App.getDoc().blocks);
    byId(ctx, 'menuExportCleanMd').click();
    await settle();
    assert.equal(shown(ctx, 'preflightModal'), true, 'the list is shown');
    assert.equal(ctx.App.getLastExport(), null, 'nothing exported yet');
    assert.equal(byId(ctx, 'preflightHeading').textContent, 'Before you export');
    assert.equal(byId(ctx, 'preflightSummary').textContent, '4 things are still open in this draft.');
    assert.deepEqual(lines(ctx, 'preflightList'), LISTED);
    assert.equal(byId(ctx, 'preflightGoBtn').textContent, 'Export anyway');
    assert.equal(ctx.doc.activeElement, byId(ctx, 'preflightHeading'), 'focus moves into the dialog');

    byId(ctx, 'preflightGoBtn').click();
    await settle();
    assert.equal(shown(ctx, 'preflightModal'), false);
    assert.equal(ctx.App.getLastExport().kind, 'clean-md');
    assert.match(ctx.App.getLastExport().data, /The plan is fast and cheap\./);
    assert.equal(JSON.stringify(ctx.App.getDoc().blocks), before, 'the check changed nothing');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('Show me closes the list and goes to the paragraph, without exporting; × closes it too', async function () {
  var ctx = open(OPEN);
  try {
    byId(ctx, 'menuExportDocx').click();
    showMe(ctx, 'preflightList', 2);
    assert.equal(shown(ctx, 'preflightModal'), false);
    assert.ok(ctx.doc.querySelector('.wo-block[data-block-id="b3"]').classList.contains('is-pulse'), 'goes to ¶ 4');
    assert.equal(ctx.App.getLastExport(), null);

    byId(ctx, 'menuExportLatex').click();
    assert.equal(shown(ctx, 'preflightModal'), true);
    byId(ctx, 'closePreflightBtn').click();
    assert.equal(shown(ctx, 'preflightModal'), false);
    await settle();
    assert.equal(ctx.App.getLastExport(), null, 'closing is not exporting');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('every export item goes through the check: Word, LaTeX and copy as Markdown', async function () {
  var ctx = open(OPEN);
  try {
    [['menuExportDocx', 'docx'], ['menuExportLatex', 'tex'], ['menuCopyCleanMd', 'clean-md-copy']].forEach(function (pair) {
      byId(ctx, pair[0]).click();
      assert.equal(shown(ctx, 'preflightModal'), true, pair[0] + ' lists first');
      byId(ctx, 'preflightGoBtn').click();
    });
    await settle();
    assert.equal(ctx.App.getLastExport().kind, 'clean-md-copy');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the export command from the palette lists first too', async function () {
  var ctx = open(OPEN);
  try {
    ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'export.md'; })[0]);
    assert.equal(shown(ctx, 'preflightModal'), true);
    byId(ctx, 'preflightGoBtn').click();
    await settle();
    assert.equal(ctx.App.getLastExport().kind, 'clean-md');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('Publish lists the open items above its button; Publish anyway puts the list away', async function () {
  var ctx = await openSignedIn(OPEN);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishModal'), true, 'Publish opens: the check never blocks');
    assert.equal(shown(ctx, 'publishPreflight'), true);
    assert.equal(byId(ctx, 'publishPreflightHeading').textContent, 'Before you publish');
    assert.equal(byId(ctx, 'publishPreflightSummary').textContent, '4 things still open');
    assert.deepEqual(lines(ctx, 'publishPreflightList'), LISTED);
    assert.equal(byId(ctx, 'pagePublishBtn').disabled, false, 'publishing is still there');

    byId(ctx, 'publishPreflightGoBtn').click();
    assert.equal(shown(ctx, 'publishPreflight'), false);
    assert.equal(shown(ctx, 'publishModal'), true);

    byId(ctx, 'closePublishModalBtn').click();
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishPreflight'), true, 'listed again on the next publish');
    showMe(ctx, 'publishPreflightList', 0);
    assert.equal(shown(ctx, 'publishModal'), false, 'Show me closes Publish');
    assert.ok(ctx.doc.querySelector('.wo-block[data-block-id="b1"]').classList.contains('is-pulse'), 'goes to ¶ 2');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a settled draft opens Publish with no list', async function () {
  var ctx = await openSignedIn(SETTLED);
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(shown(ctx, 'publishModal'), true);
    assert.equal(shown(ctx, 'publishPreflight'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the list is the draft as it is now: an item settled since is gone', async function () {
  var ctx = open(OPEN);
  try {
    var blocks = ctx.App.getDoc().blocks;
    blocks[1].variants = ['The plan is fast and cheap.'];
    blocks[2].variants = ['Costs'];
    blocks[3].variants = ['We could have gone. The date is Friday.'];
    ctx.App.switchDraft('doc-a');
    byId(ctx, 'menuExportCleanMd').click();
    await settle();
    assert.equal(shown(ctx, 'preflightModal'), false);
    assert.equal(ctx.App.getLastExport().kind, 'clean-md');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
