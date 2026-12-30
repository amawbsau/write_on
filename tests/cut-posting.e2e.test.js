'use strict';

// Posting to Ghost and LinkedIn is cut (stream #420, removal 1; docs/CUT.md), in jsdom: "Copy for
// LinkedIn" is under File with the other exports, nothing posts or asks for a key, Publish shows only
// where a drafti.ng page can be published, and what posting stored is carried untouched.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;
var shown = appDom.shown;

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
var WRITER = { id: 'u1', name: 'Writer', admin: false };

// What posting kept: the connections and saved mentions in the settings, the post sent with the draft.
var KEPT_SETTINGS = {
  ghost: { siteUrl: 'https://blog.example', adminApiKey: '', proxyUrl: 'https://relay.example', defaultStatus: 'published' },
  linkedin: { clientId: 'client-1', clientSecret: '', accessToken: '', authorName: '', authorUrn: 'urn:li:person:hazel', visibility: 'CONNECTIONS', proxyUrl: '' },
  linkedinContacts: [{ id: 'li1', name: 'Bo', urn: 'urn:li:person:bo' }],
  publishTab: 'linkedin'
};
var KEPT_POST = { id: 'g1', updatedAt: 'then', url: 'https://blog.example/p/', editorUrl: '', status: 'published', slug: 'p', tagsCsv: 'a', excerpt: 'e', featureImageRef: 'wo-img://feature' };

function draft(text) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [],
    meta: { ghostPost: KEPT_POST, featureImageRef: 'wo-img://feature', images: { feature: { dataUri: PNG, alt: 'A boat' } }, wayOut: 'ghost' },
    blocks: [{ id: 'b0', type: 'p', variants: [text || 'A boat is a plan.'], activeVariant: 0 }]
  };
}

function open(options) {
  var ctx = appDom.open(Object.assign({ drafts: [draft()] }, options));
  ctx.opened = [];
  ctx.win.open = function (url) { ctx.opened.push(url); };
  return ctx;
}

function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

function stored(ctx, key) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS[key]));
}

test('File has Copy for LinkedIn beside the other exports: the text on the clipboard, mention markup taken out', async function () {
  var ctx = open({ drafts: [draft('Thanks @[Alice](urn:li:person:alice_1) for the **boat**.')] });
  try {
    var item = byId(ctx, 'menuCopyLinkedin');
    assert.equal(item.textContent.trim(), 'Copy for LinkedIn');
    assert.equal(item.parentElement, byId(ctx, 'fileMenu'));
    assert.equal(item.previousElementSibling, byId(ctx, 'menuCopyCleanMd'));
    byId(ctx, 'fileMenuBtn').click();
    item.click();
    await tick();
    assert.equal(await ctx.win.navigator.clipboard.readText(), 'Thanks @Alice for the boat.');
    assert.match(byId(ctx, 'toastContainer').textContent, /Copied for LinkedIn · \d+ words/);
    assert.equal(ctx.App.getDoc().meta.wayOut, 'linkedin-copy');
    assert.deepEqual(ctx.opened, [], 'nothing is opened and nothing sent');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the palette and the desktop menu bar name it, and no command posts', async function () {
  var ctx = open();
  try {
    var commands = ctx.win.WriteOnCommands.COMMANDS;
    var copy = commands.filter(function (c) { return c.id === 'export.linkedin'; })[0];
    assert.equal(copy.label + ' ' + copy.controls.join(), 'Copy for LinkedIn menuCopyLinkedin');
    assert.equal(commands.filter(function (c) { return c.group === 'Publish'; }).map(function (c) { return c.id; }).join(), 'publish.page');
    var file = ctx.win.WriteOnMenuBar.describe(ctx.win.WriteOnCommands, {});
    assert.ok(JSON.stringify(file).indexOf('export.linkedin') !== -1);
    assert.equal(JSON.stringify(file).indexOf('publish.'), -1, 'the desktop app publishes nowhere');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the page holds no field, button or settings tab for posting, and no key of either is asked for', async function () {
  var ctx = open();
  try {
    ['blogSiteUrlInput', 'blogApiKeyInput', 'sendBlogBtn', 'pubTabBlog', 'pubTabLinkedin', 'pubTabFile', 'liClientSecretInput',
      'liAccessTokenInput', 'liPublishDirectBtn', 'minLinkedinBtn', 'settingsTab-publishing', 'settingsPublishBtn'].forEach(function (id) {
      assert.equal(ctx.doc.getElementById(id), null, id);
    });
    assert.doesNotMatch(byId(ctx, 'settingsModal').textContent, /Ghost blog|LinkedIn/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('where no page can be published there is no Publish button, and its command and shortcut do nothing', async function () {
  var ctx = open();
  try {
    assert.equal(shown(ctx, 'publishModalBtn'), false);
    assert.equal(shown(ctx, 'mobilePublishBtn'), false);
    ctx.win.document.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'B', ctrlKey: true, shiftKey: true, bubbles: true }));
    ctx.App.openPublishModal();
    assert.equal(shown(ctx, 'publishModal'), false);
    var palette = ctx.win.WriteOnCommands.paletteCommands(ctx.win.WriteOnCommands.COMMANDS, {});
    assert.equal(palette.filter(function (c) { return c.id === 'publish.page'; }).length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('signed in on the hosted app, the button opens the drafti.ng page tab alone', async function () {
  var server = fakeServer(WRITER);
  var ctx = open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  try {
    await ctx.App.getState().accountReady;
    assert.equal(shown(ctx, 'publishModalBtn'), true);
    byId(ctx, 'publishModalBtn').click();
    await tick();
    assert.equal(shown(ctx, 'publishModal'), true);
    assert.equal(shown(ctx, 'pubPanelPage'), true);
    assert.equal(byId(ctx, 'publishModal').querySelectorAll('[role="tablist"]').length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a finished page\'s "Save a file…" opens File, where the exports are', async function () {
  var finished = draft();
  finished.meta.finished = true;
  var ctx = open({ drafts: [finished] });
  try {
    byId(ctx, 'finishedSaveBtn').click();
    assert.equal(shown(ctx, 'fileMenu'), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('what posting stored is carried untouched: in the settings, the draft and a backup', async function () {
  var ctx = open({ settings: KEPT_SETTINGS });
  try {
    var words = ctx.doc.querySelector('#editorContainer .wo-editable');
    words.textContent = 'Edited.';
    words.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
    byId(ctx, 'settingHighContrast').click(); // any setting saves them all
    Object.keys(KEPT_SETTINGS).forEach(function (name) {
      assert.deepEqual(stored(ctx, 'settings')[name], KEPT_SETTINGS[name], name);
    });
    var meta = stored(ctx, 'docs').docs[0].meta;
    assert.deepEqual([meta.ghostPost, meta.featureImageRef], [KEPT_POST, 'wo-img://feature']);
    byId(ctx, 'backupDraftsBtn').click();
    await tick();
    var zip = Buffer.from(ctx.App.getState().lastExport.data).toString('utf8');
    assert.ok(zip.indexOf(PNG) !== -1, 'the picture only the post names is still in the backup');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('what posting stored goes to the account with the draft', async function () {
  var server = fakeServer(WRITER);
  var ctx = open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    var sent = server.draftCalls().filter(function (c) { return c.key === 'POST /api/drafts'; })[0];
    assert.deepEqual([sent.body.meta.ghostPost, sent.body.meta.featureImageRef], [KEPT_POST, 'wo-img://feature']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
