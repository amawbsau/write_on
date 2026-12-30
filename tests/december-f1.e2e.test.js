'use strict';

// The ways out of a piece (focused writing review FW-13 and FW-15; docs/adr/0065), in jsdom: File's
// copies and exports each say what went out, and a publish as a drafti.ng page offers the end.
// Publish's copy, blog and LinkedIn tabs were cut (docs/CUT.md).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };

function draft(meta) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: meta || {},
    blocks: [
      { id: 'b0', type: 'h1', variants: ['Boats'], activeVariant: 0 },
      { id: 'b1', type: 'p', variants: ['A boat is a plan.'], activeVariant: 0 }
    ]
  };
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

/** The app on "Boats" (hosted, for `server`), with downloads, the clipboard and opened windows watched. */
function open(options) {
  var o = options || {};
  var ctx = appDom.open({
    drafts: [draft(o.meta)],
    settings: o.settings,
    beforeParse: function (win) {
      win.HTMLAnchorElement.prototype.click = function () { ctx.downloads.push(this.download); };
      win.navigator.clipboard = { writeText: async function (text) { ctx.copied.push(text); } };
      if (o.server) win.fetch = o.server.fetch;
    }
  });
  ctx.downloads = [];
  ctx.copied = [];
  ctx.opened = [];
  ctx.win.open = function (url) { ctx.opened.push(url); };
  return ctx;
}

function hidden(ctx, id) { return byId(ctx, id).classList.contains('wo-hidden'); }

function publishOpen(ctx) { return !hidden(ctx, 'publishModal'); }

function message(ctx) {
  var node = byId(ctx, 'wayOutMessage');
  return node ? node.firstChild.textContent : null;
}

async function press(ctx, id) {
  byId(ctx, id).click();
  await settle();
}

test('each copy from File puts the text on the clipboard and says so in the message that stays', async function () {
  var ctx = open();
  try {
    await press(ctx, 'menuCopyLinkedin');
    assert.deepEqual(ctx.copied, ['Boats\n\nA boat is a plan.']);
    assert.equal(message(ctx), 'Copied for LinkedIn · 6 words');
    assert.equal(ctx.App.getLastExport().kind, 'linkedin-copy');
    assert.deepEqual(ctx.opened, []);

    await press(ctx, 'menuCopyCleanMd');
    assert.equal(ctx.copied[1], '# Boats\n\nA boat is a plan.\n');
    assert.equal(message(ctx), 'Copied as Markdown · 6 words');
    assert.equal(ctx.App.getDoc().meta.wayOut, 'clean-md-copy');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('each of File\'s exports saves its file and the message names it', async function () {
  var ctx = open();
  try {
    var files = [['menuExportDocx', 'boats.docx', 'docx'], ['menuExportCleanMd', 'boats.clean.md', 'clean-md'], ['menuExportHtml', 'boats.html', 'html'],
      ['menuExportLatex', 'boats.tex', 'tex'], ['menuExportTufteBook', 'boats.tex', 'tex-tufte-book'],
      ['menuExportTufteHandout', 'boats.tex', 'tex-tufte-handout'], ['menuExportCritic', 'boats.critic.md', 'critic-md']];
    for (var i = 0; i < files.length; i += 1) {
      await press(ctx, files[i][0]);
      assert.equal(ctx.downloads[i], files[i][1], files[i][0]);
      assert.equal(ctx.App.getLastExport().kind, files[i][2]);
      assert.equal(message(ctx), 'Saved ' + files[i][1] + ' · 6 words');
    }
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-15: publishing as a Write_On page offers the end, once Publish is closed', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open({ server: server });
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await settle();
    byId(ctx, 'publishModalBtn').click();
    await ctx.App.getState().pagesReady;
    await settle();
    await press(ctx, 'pagePublishBtn');
    await settle(60);
    assert.equal(publishOpen(ctx), true);
    assert.equal(message(ctx), null, 'the tab says it was published; the message waits for the dialog to close');
    await press(ctx, 'closePublishModalBtn');
    assert.equal(message(ctx), 'Published as a drafti.ng page · 6 words');
    byId(ctx, 'wayOutMessage').querySelector('button').click();
    assert.equal(ctx.App.getDoc().meta.finished, true);
    assert.equal(ctx.App.getDoc().meta.wayOut, 'page');
    await ctx.App.syncNow();
    var kept = server.drafts[Object.keys(server.drafts)[0]].meta;
    assert.equal(kept.finished, true, 'the account has it as finished');
    assert.equal(typeof kept.finishedAt, 'number', 'with when, as meta');
    assert.equal(kept.wayOut, 'page', 'and where it went');
  } finally { await appDom.closeApp(ctx.dom); }
});
