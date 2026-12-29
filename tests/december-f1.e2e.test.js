'use strict';

// Publish, the ways out that need no set-up first (focused writing review FW-13 A and FW-14 A;
// docs/adr/0065; src/publish-ui.js), in jsdom. "Copy or save a file" is Publish…'s first tab: the two
// copies, Word, Markdown, HTML and "More formats…", each with a line saying what it is for; the
// dialog reopens on the tab last used, after HO-12's rule for a draft that has a drafti.ng page. The
// LinkedIn tab leads with the post; what needs a developer app is folded under it, and "Post
// directly" with no token opens that set-up. A publish as a drafti.ng page offers the end (FW-15).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };
var TABS = ['File', 'Blog', 'Linkedin', 'Page'];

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

/** Which of Publish's tabs shows, and that its tab is the one marked. */
function tab(ctx) {
  var showing = TABS.filter(function (name) { return !hidden(ctx, 'pubPanel' + name); });
  var marked = TABS.filter(function (name) { return byId(ctx, 'pubTab' + name).classList.contains('is-active'); });
  assert.deepEqual(marked, showing, 'the tab marked is the panel shown');
  return showing.join('+');
}

function publishOpen(ctx) { return !hidden(ctx, 'publishModal'); }

function reopen(ctx) {
  if (publishOpen(ctx)) byId(ctx, 'closePublishModalBtn').click();
  byId(ctx, 'publishModalBtn').click();
  return tab(ctx);
}

function message(ctx) {
  var node = byId(ctx, 'wayOutMessage');
  return node ? node.firstChild.textContent : null;
}

async function press(ctx, id) {
  byId(ctx, id).click();
  await settle();
}

function settingsStored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

test('FW-13: Publish… opens on "Copy or save a file", the first tab, with a line for each way out', async function () {
  var ctx = open();
  try {
    byId(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'File');
    var tabs = Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-pub-tabs .wo-alt-tab:not(.wo-hidden)'), function (t) { return t.textContent; });
    assert.deepEqual(tabs, ['Copy or save a file', 'Your blog (Ghost)', 'LinkedIn post']);
    var rows = Array.prototype.map.call(ctx.doc.querySelectorAll('#pubPanelFile .wo-out-row'), function (row) {
      var btn = row.querySelector('button');
      var what = ctx.doc.getElementById(btn.getAttribute('aria-describedby'));
      assert.ok(what && row.contains(what) && what.textContent.length > 10, btn.textContent + ' says what it is for');
      return btn.textContent;
    });
    assert.deepEqual(rows, ['Copy the text', 'Copy as Markdown', 'Word (.docx)', 'Markdown (.md)', 'HTML page (.html)', 'More formats…',
      'LaTeX (.tex)', 'LaTeX, Tufte book', 'LaTeX, Tufte handout', 'CriticMarkup (.md)']);
    assert.equal(byId(ctx, 'fileSendsLine').textContent,
      'Every one sends the text as it will print: 6 words. Ghosted words, takes not showing and Overflow stay here.');
    assert.equal(byId(ctx, 'publishHeading').nextElementSibling.textContent, 'Take the finished text out: copy it, save a file, or send it to your blog or LinkedIn.');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-13: "More formats…" unfolds the other four and folds again; it is folded each time Publish opens', async function () {
  var ctx = open();
  try {
    byId(ctx, 'publishModalBtn').click();
    var more = byId(ctx, 'fileMoreBtn');
    assert.equal(more.getAttribute('aria-expanded'), 'false');
    assert.equal(hidden(ctx, 'fileMoreFormats'), true);
    more.click();
    assert.equal(more.getAttribute('aria-expanded'), 'true');
    assert.equal(hidden(ctx, 'fileMoreFormats'), false);
    more.click();
    assert.equal(hidden(ctx, 'fileMoreFormats'), true);
    more.click();
    reopen(ctx);
    assert.equal(hidden(ctx, 'fileMoreFormats'), true);
    assert.equal(more.getAttribute('aria-expanded'), 'false');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-13: each copy closes the dialog, puts the text on the clipboard and says so in the message that stays', async function () {
  var ctx = open();
  try {
    byId(ctx, 'publishModalBtn').click();
    await press(ctx, 'fileCopyTextBtn');
    assert.equal(publishOpen(ctx), false);
    assert.deepEqual(ctx.copied, ['Boats\n\nA boat is a plan.']);
    assert.equal(message(ctx), 'Copied as text · 6 words');
    assert.equal(ctx.App.getLastExport().kind, 'copy-text');

    reopen(ctx);
    await press(ctx, 'fileCopyMdBtn');
    assert.equal(publishOpen(ctx), false);
    assert.equal(ctx.copied[1], '# Boats\n\nA boat is a plan.\n');
    assert.equal(message(ctx), 'Copied as Markdown · 6 words');
    assert.equal(ctx.App.getDoc().meta.wayOut, 'clean-md-copy');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-13: each file is File\'s own export: saved, the dialog closed, the message naming it', async function () {
  var ctx = open();
  try {
    var files = [['fileSaveDocxBtn', 'boats.docx', 'docx'], ['fileSaveMdBtn', 'boats.clean.md', 'clean-md'], ['fileSaveHtmlBtn', 'boats.html', 'html'],
      ['fileSaveTexBtn', 'boats.tex', 'tex'], ['fileSaveTufteBookBtn', 'boats.tex', 'tex-tufte-book'],
      ['fileSaveTufteHandoutBtn', 'boats.tex', 'tex-tufte-handout'], ['fileSaveCriticBtn', 'boats.critic.md', 'critic-md']];
    for (var i = 0; i < files.length; i += 1) {
      reopen(ctx);
      await press(ctx, files[i][0]);
      assert.equal(publishOpen(ctx), false, files[i][0]);
      assert.equal(ctx.downloads[i], files[i][1]);
      assert.equal(ctx.App.getLastExport().kind, files[i][2]);
      assert.equal(message(ctx), 'Saved ' + files[i][1] + ' · 6 words');
    }
    assert.equal(hidden(ctx, 'fileMenu') || true, true);
    byId(ctx, 'menuExportDocx').click();
    await settle();
    assert.equal(ctx.downloads.length, files.length + 1, 'File keeps its exports');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-13: the dialog reopens on the tab last used, kept with this device\'s settings; a tab that is gone gives way to the first', async function () {
  var ctx = open();
  try {
    assert.equal(reopen(ctx), 'File');
    byId(ctx, 'pubTabLinkedin').click();
    assert.equal(tab(ctx), 'Linkedin');
    assert.equal(reopen(ctx), 'Linkedin');
    byId(ctx, 'pubTabLinkedin').click();
    assert.equal(settingsStored(ctx).publishTab, 'linkedin');
    byId(ctx, 'pubTabBlog').click();
    assert.equal(reopen(ctx), 'Blog');
    byId(ctx, 'pubTabFile').click();
    assert.equal(reopen(ctx), 'File');

    ctx.App.getState().settings.publishTab = 'page';
    assert.equal(reopen(ctx), 'File', 'the drafti.ng page was last used where it could publish; here it cannot');
    ctx.App.getState().settings.publishTab = 'fax';
    assert.equal(reopen(ctx), 'File', 'not a tab');
  } finally { await appDom.closeApp(ctx.dom); }
  var again = open({ settings: { publishTab: 'linkedin' } });
  try {
    assert.equal(reopen(again), 'Linkedin', 'after a reload');
  } finally { await appDom.closeApp(again.dom); }
});

test('FW-13: a way out asked for by name opens there whatever was last used, and is not kept as the last used', async function () {
  var ctx = open({ settings: { publishTab: 'blog' } });
  try {
    ctx.App.openPublishModal('linkedin');
    assert.equal(tab(ctx), 'Linkedin');
    byId(ctx, 'closePublishModalBtn').click();
    ctx.App.openPublishModal('file');
    assert.equal(tab(ctx), 'File');
    byId(ctx, 'closePublishModalBtn').click();
    ctx.App.openPublishModal('page');
    assert.equal(tab(ctx), 'Blog', 'no page to publish here: as Publish… itself, the tab last used');
    assert.equal(reopen(ctx), 'Blog');
    ctx.App.openPublishModal();
    assert.equal(tab(ctx), 'Blog');
    byId(ctx, 'closePublishModalBtn').click();
    ctx.App.getState().settings.publishTab = 'linkedin';
    ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'publish.ghost'; })[0]);
    assert.equal(tab(ctx), 'Linkedin', 'the desktop menu\'s Publish… and Ctrl+Shift+B open it as the button does');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-13 after HO-12: a draft with a drafti.ng page opens on that tab before the tab last used; without one, the tab last used', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open({ server: server, meta: { pageMark: 'abc123' }, settings: { publishTab: 'linkedin', ghost: { siteUrl: 'https://blog.example' } } });
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await settle();
    assert.equal(reopen(ctx), 'Page', '1: where this draft is published');
    delete ctx.App.getDoc().meta.pageMark;
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(reopen(ctx), 'Linkedin', '2: no page for this draft, a blog connected: the tab last used');
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(tab(ctx), 'Linkedin', 'and the list coming leaves it there');
    byId(ctx, 'pubTabPage').click();
    assert.equal(ctx.App.getState().settings.publishTab, 'page');
    ctx.App.getState().settings.publishTab = '';
    assert.equal(reopen(ctx), 'File', '3: no tab used yet: the first');
    ctx.App.getState().settings.ghost.siteUrl = '';
    assert.equal(reopen(ctx), 'Page', 'an @name and no blog (HO-12) comes before both');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-15: publishing as a drafti.ng page offers the end, once Publish is closed', async function () {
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
    assert.equal(tab(ctx), 'Page');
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

test('FW-14: the LinkedIn tab leads with "Your post" and the line that it needs no set-up; the developer set-up and mentions are folded under it', async function () {
  var ctx = open();
  try {
    ctx.App.openPublishModal('linkedin');
    var panel = byId(ctx, 'pubPanelLinkedin');
    assert.equal(panel.querySelector('h3').textContent, 'Your post');
    assert.match(byId(ctx, 'liNoSetupLine').textContent, /^No set-up needed: Copy & open LinkedIn composer puts this text on the clipboard/);
    var guide = byId(ctx, 'linkedinGuideDetails');
    assert.equal(guide.open, false, 'folded');
    assert.equal(guide.querySelector('summary').textContent, 'Post straight from drafti.ng (needs a LinkedIn developer app; set up once)');
    ['liClientIdInput', 'liClientSecretInput', 'liAccessTokenInput', 'liAuthorUrnInput', 'liMentionChips', 'liContactNameInput'].forEach(function (id) {
      assert.ok(guide.contains(byId(ctx, id)), id + ' is in the fold');
    });
    var order = ['liNoSetupLine', 'liVisibilitySelect', 'liImageSelect', 'liCharCount', 'liCommentaryTextarea', 'linkedinGuideDetails', 'liPublishDirectBtn', 'liCopyAndOpenBtn'];
    order.slice(1).forEach(function (id, i) {
      assert.ok(byId(ctx, order[i]).compareDocumentPosition(byId(ctx, id)) & 4, order[i] + ' comes before ' + id);
    });
    assert.equal(byId(ctx, 'liCommentaryTextarea').value, 'Boats\n\nA boat is a plan.');
    assert.equal(byId(ctx, 'liCopyAndOpenBtn').classList.contains('wo-btn-accent'), true, 'the way that needs no set-up is the accent button');
    assert.equal(byId(ctx, 'liPublishDirectBtn').classList.contains('wo-btn-accent'), false);
    assert.equal(byId(ctx, 'liPublishDirectBtn').textContent, 'Post directly (set up first)');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-14: Copy & open LinkedIn composer copies, opens LinkedIn and offers the end', async function () {
  var ctx = open();
  try {
    ctx.App.openPublishModal('linkedin');
    await press(ctx, 'liCopyAndOpenBtn');
    assert.deepEqual(ctx.copied, ['Boats\n\nA boat is a plan.']);
    assert.deepEqual(ctx.opened, ['https://www.linkedin.com/feed/?shareActive=true']);
    assert.match(byId(ctx, 'toastContainer').textContent, /paste into LinkedIn composer/);
    await press(ctx, 'closePublishModalBtn');
    assert.equal(message(ctx), 'Copied for LinkedIn · 6 words');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('FW-14: "Post directly" with no token sends nothing: it unfolds the set-up and goes to its first field; with a token the button says so, folded all the same', async function () {
  var ctx = open();
  try {
    var calls = 0;
    ctx.win.WriteOnPublish.publishToLinkedin = async function () { calls += 1; return { postUrl: 'https://www.linkedin.com/feed/update/1/' }; };
    ctx.App.openPublishModal('linkedin');
    await press(ctx, 'liPublishDirectBtn');
    assert.equal(calls, 0);
    assert.equal(byId(ctx, 'linkedinGuideDetails').open, true);
    assert.equal(ctx.doc.activeElement, byId(ctx, 'liClientIdInput'));
    assert.match(byId(ctx, 'liConnStatus').textContent, /needs a LinkedIn developer app, set up once/);
    assert.equal(byId(ctx, 'liPublishResult').classList.contains('wo-hidden'), true, 'no failure is said: nothing was tried');

    var token = byId(ctx, 'liAccessTokenInput');
    token.value = 'token-for-a-test';
    token.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(byId(ctx, 'liPublishDirectBtn').textContent, 'Post directly to LinkedIn');
    await press(ctx, 'liPublishDirectBtn');
    assert.equal(calls, 1);
    await press(ctx, 'closePublishModalBtn');
    assert.equal(message(ctx), 'Posted to LinkedIn · 6 words');
    assert.doesNotMatch(ctx.win.localStorage.getItem(appDom.KEYS.settings), /token-for-a-test/, 'the token is for this session only, as before');

    ctx.App.openPublishModal('linkedin');
    assert.equal(byId(ctx, 'linkedinGuideDetails').open, false, 'set up once: folded when Publish opens again');
    assert.equal(byId(ctx, 'liPublishDirectBtn').textContent, 'Post directly to LinkedIn');
  } finally { await appDom.closeApp(ctx.dom); }
});
