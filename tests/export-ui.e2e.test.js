'use strict';

// Opening, saving and writing a draft out, at the edges (stream #188, app-split step 6 part 15:
// src/export-ui.js): the download, the share sheet and the desktop bridge, the bytes handed to
// each, and what happens when one is cancelled, refused or missing. Written on the code as it
// stood in app.js, before the move; tests/exports.e2e.test.js pins the formats and their names.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var MD_MIME = 'text/markdown;charset=utf-8';
var DRAFT = '# Pinned\n\nCaf\u00e9 words, {one || >two} of them.\n\n<!-- overflow -->\n<!-- card -->\nKept for later.\n\nStill the same card.\n';
var STORE = 'writeon_docs_v1';

function wait(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 30); });
}

/** A share sheet standing in: `answer` is what share() does with the files it was handed. */
function shareSheet(win, shared, answer, takes) {
  win.navigator.canShare = function () { return takes !== false; };
  win.navigator.share = function (data) {
    shared.push({ file: data.files[0], title: data.title });
    return answer ? answer() : Promise.resolve();
  };
}

function refusal(name) {
  return function () {
    var err = new Error('no');
    err.name = name;
    return Promise.reject(err);
  };
}

/**
 * The app on the pinned draft, with downloads, the share sheet and (given `bridge`) the desktop
 * app's bridge watched. options: installed (the iPad's home-screen app), share, takes, bridge.
 */
function open(options) {
  var o = options || {};
  var seen = { blobs: [], downloads: [], revoked: [], shared: [], saves: [], exports: [], opened: [], menu: null };
  var ctx = appDom.open({
    width: 1400,
    url: o.url,
    beforeParse: function (win) {
      win.URL.createObjectURL = function (blob) { seen.blobs.push(blob); return 'blob:' + seen.blobs.length; };
      win.URL.revokeObjectURL = function (url) { seen.revoked.push(url); };
      win.HTMLAnchorElement.prototype.click = function () {
        seen.downloads.push({ name: this.download, blob: seen.blobs[seen.blobs.length - 1], link: this, inPage: win.document.body.contains(this) });
      };
      if (o.installed) Object.defineProperty(win.navigator, 'standalone', { value: true, configurable: true });
      if (o.installed || o.share) shareSheet(win, seen.shared, o.share, o.takes);
      if (o.bridge) win.electronAPI = o.bridge(seen);
      if (o.fetch) win.fetch = o.fetch;
    }
  });
  var draft = ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Pinned' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.seen = seen;
  ctx.draft = function () { return ctx.App.getState().docs.filter(function (d) { return d.id === draft.id; })[0]; };
  return ctx;
}

/** The desktop bridge: `answers` says what each call gives back. */
function bridge(answers) {
  return function (seen) {
    var api = {
      onMenuAction: function (cb) { seen.menu = cb; },
      openFile: function () { seen.opened.push('open'); return Promise.resolve(answers.open); },
      saveFile: function (payload) { seen.saves.push(payload); return Promise.resolve(answers.save); },
      exportFile: function (payload) { seen.exports.push(payload); return Promise.resolve(answers.export); }
    };
    if (answers.noExport) delete api.exportFile;
    return api;
  };
}

function bytesOf(ctx, blob) {
  return new Promise(function (resolve) {
    var reader = new ctx.win.FileReader();
    reader.onload = function () { resolve(Buffer.from(reader.result)); };
    reader.readAsArrayBuffer(blob);
  });
}

function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }
/** What each message on the page says, without its buttons. */
function said(ctx) {
  return Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (node) { return node.firstChild.textContent; });
}
function click(ctx, id) { ctx.doc.getElementById(id).click(); }
/** The working file as the app must write it: the plain call (ADR 0074). */
function workingFile(ctx) { return ctx.Core.serializeWorkingMarkdown(ctx.draft()); }

test('a draft whose title has no letter a file name can keep is offered as drafting-draft', async function () {
  var ctx = open();
  ctx.draft().title = '日本語';
  await ctx.App.saveWorkingMarkdown(false);
  assert.equal(ctx.seen.downloads[0].name, 'drafting-draft.md');
});

test('Save in a browser downloads the working file byte for byte, the one card\u2019s marker in it, and says so', async function () {
  var ctx = open();
  var expected = workingFile(ctx);
  assert.match(expected, /<!-- overflow -->\s+<!-- card -->/);
  var content = await ctx.App.saveWorkingMarkdown(false);
  assert.equal(content, expected);
  assert.equal(ctx.seen.downloads.length, 1);
  assert.equal(ctx.seen.downloads[0].name, 'pinned.md');
  assert.equal(ctx.seen.downloads[0].blob.type, MD_MIME);
  assert.equal(ctx.seen.downloads[0].inPage, true, 'the link is in the page when clicked');
  assert.equal(ctx.seen.downloads[0].link.isConnected, false, 'and taken away after');
  assert.deepEqual(await bytesOf(ctx, ctx.seen.downloads[0].blob), Buffer.from(expected, 'utf8'));
  var made = ctx.App.getLastExport();
  assert.deepEqual([made.kind, made.filename, made.data], ['working-md', 'pinned.md', expected]);
  assert.match(toasts(ctx), /Downloaded working file pinned\.md/);
  assert.ok(ctx.win.localStorage.getItem(STORE).indexOf('Kept for later.') !== -1, 'the draft is stored');
  await wait(600);
  assert.deepEqual(ctx.seen.revoked, ['blob:1']);
  await appDom.closeApp(ctx.dom);
});

test('Save leaves Source view first, and writes what was typed there', async function () {
  var ctx = open();
  ctx.App.toggleSourceMode();
  var source = ctx.doc.getElementById('sourceTextarea');
  source.value = source.value.replace('Caf\u00e9 words', 'Caf\u00e9 sentences');
  var content = await ctx.App.saveWorkingMarkdown(false);
  assert.equal(ctx.App.getState().sourceMode, false);
  assert.match(content, /Caf\u00e9 sentences/);
  await appDom.closeApp(ctx.dom);
});

test('Save with no draft open writes nothing and hands back nothing', async function () {
  var ctx = open();
  ctx.App.getState().docs.length = 0;
  assert.equal(await ctx.App.saveWorkingMarkdown(false), null);
  assert.equal(await ctx.App.exportCleanMarkdown(), '');
  assert.equal(await ctx.App.exportDocxFile(), null);
  assert.equal(await ctx.App.exportLatexFile(), '');
  assert.equal(ctx.seen.downloads.length, 0);
  await appDom.closeApp(ctx.dom);
});

test('Save in the installed app hands the same bytes to the share sheet', async function () {
  var ctx = open({ installed: true });
  var expected = workingFile(ctx);
  await ctx.App.saveWorkingMarkdown(false);
  assert.equal(ctx.seen.shared.length, 1);
  var shared = ctx.seen.shared[0];
  assert.deepEqual([shared.file.name, shared.file.type, shared.title], ['pinned.md', MD_MIME, 'pinned.md']);
  assert.deepEqual(await bytesOf(ctx, shared.file), Buffer.from(expected, 'utf8'));
  assert.deepEqual(said(ctx), ['Shared pinned.md']);
  assert.equal(ctx.seen.downloads.length, 0);
  await appDom.closeApp(ctx.dom);
});

[['a share that is called off says so and downloads nothing', { share: refusal('AbortError') }, 0, 'Share canceled'],
  ['a share sheet that fails leaves a download, and says so', { share: refusal('NotAllowedError') }, 1, 'Downloaded working file pinned.md'],
  ['a share sheet that takes no file leaves a download, and says so', { takes: false }, 1, 'Downloaded working file pinned.md']].forEach(function (c) {
  test('Save in the installed app: ' + c[0], async function () {
    var ctx = open(Object.assign({ installed: true }, c[1]));
    var content = await ctx.App.saveWorkingMarkdown(false);
    assert.equal(content, workingFile(ctx));
    assert.equal(ctx.seen.downloads.length, c[2]);
    assert.deepEqual(said(ctx), [c[3]]);
    await appDom.closeApp(ctx.dom);
  });
});

test('Save in the installed app with no share sheet downloads, and says so', async function () {
  var ctx = open({ installed: true });
  delete ctx.win.navigator.share;
  ctx.win.navigator.share = undefined;
  await ctx.App.saveWorkingMarkdown(false);
  assert.equal(ctx.seen.downloads.length, 1);
  assert.deepEqual(said(ctx), ['Downloaded working file pinned.md']);
  await appDom.closeApp(ctx.dom);
});

/** The backup line as it reads, and the backup record as stored. */
function backupRecord(ctx) {
  var stored = JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1') || '{}');
  return { line: ctx.doc.getElementById('backupLastLine').textContent, stored: stored.backup };
}

[['shared', {}, 0, /^Shared drafting-drafts-.*\.zip$/, true],
  ['called off', { share: refusal('AbortError') }, 0, /^Share canceled$/, false],
  ['downloaded when the sheet fails', { share: refusal('NotAllowedError') }, 1, /^Backed up \d+ drafts \(drafting-drafts-.*\.zip\)$/, true],
  ['downloaded when the sheet throws', { share: function () { throw new TypeError('no'); } }, 1, /^Backed up \d+ drafts \(drafting-drafts-.*\.zip\)$/, true]].forEach(function (c) {
  test('a backup in the installed app, ' + c[0] + ', says so once', async function () {
    var ctx = open(Object.assign({ installed: true }, c[1]));
    var before = backupRecord(ctx);
    click(ctx, 'backupDraftsBtn');
    await wait();
    if (c[4]) assert.equal(backupRecord(ctx).line, 'Last backed up today');
    else assert.deepEqual(backupRecord(ctx), before, 'no backup is recorded');
    assert.equal(ctx.seen.downloads.length, c[2]);
    assert.equal(said(ctx).length, 1, said(ctx).join(' | '));
    assert.match(said(ctx)[0], c[3]);
    await appDom.closeApp(ctx.dom);
  });
});

test('a desktop backup called off records nothing and says nothing', async function () {
  var ctx = open({ bridge: bridge({ export: { canceled: true } }) });
  var before = backupRecord(ctx);
  click(ctx, 'backupDraftsBtn');
  await wait();
  assert.equal(ctx.seen.exports.length, 1);
  assert.deepEqual(backupRecord(ctx), before);
  assert.deepEqual(said(ctx), []);
  await appDom.closeApp(ctx.dom);
});

test('a share sheet with no canShare is handed the file', async function () {
  var ctx = open({ installed: true });
  ctx.win.navigator.canShare = undefined;
  await ctx.App.saveWorkingMarkdown(false);
  assert.equal(ctx.seen.shared.length, 1);
  await appDom.closeApp(ctx.dom);
});

test('desktop Save sends the draft\u2019s path and words; a path that comes back is stored and named', async function () {
  var ctx = open({ bridge: bridge({ save: { canceled: false, filePath: '/home/ann/kept.md' } }) });
  var expected = workingFile(ctx);
  assert.equal(await ctx.App.saveWorkingMarkdown(false), expected);
  assert.deepEqual(Object.assign({}, ctx.seen.saves[0]), { filePath: null, defaultName: 'pinned.md', content: expected });
  assert.equal(ctx.draft().filePath, '/home/ann/kept.md');
  assert.ok(ctx.win.localStorage.getItem(STORE).indexOf('/home/ann/kept.md') !== -1);
  assert.match(toasts(ctx), /Saved kept\.md/);
  ctx.seen.menu('save-md');
  await wait();
  assert.equal(ctx.seen.saves[1].filePath, '/home/ann/kept.md');
  ctx.seen.menu('save-md-as');
  await wait();
  assert.equal(ctx.seen.saves[2].filePath, null, 'Save as asks where');
  click(ctx, 'menuSaveMdAs');
  await wait();
  assert.equal(ctx.seen.saves[3].filePath, null);
  click(ctx, 'menuSaveMd');
  await wait();
  assert.equal(ctx.seen.saves[4].filePath, '/home/ann/kept.md');
  assert.equal(ctx.seen.downloads.length, 0);
  await appDom.closeApp(ctx.dom);
});

test('desktop Save called off keeps the draft with no file', async function () {
  var ctx = open({ bridge: bridge({ save: { canceled: true } }) });
  assert.equal(await ctx.App.saveWorkingMarkdown(false), workingFile(ctx));
  assert.ok(!ctx.draft().filePath);
  assert.doesNotMatch(toasts(ctx), /Saved/);
  await appDom.closeApp(ctx.dom);
});

test('desktop Open goes to the dialog: called off it changes nothing, a file is a draft', async function () {
  var answers = { open: { canceled: true } };
  var ctx = open({ bridge: bridge(answers) });
  var count = ctx.App.getState().docs.length;
  click(ctx, 'menuOpenMd');
  await wait();
  assert.equal(ctx.App.getState().docs.length, count);
  answers.open = { ok: true, canceled: false, filePath: '/home/ann/report.md', content: '# Report\n\nFrom disk.\n' };
  ctx.seen.menu('open-md');
  await wait();
  assert.equal(ctx.seen.opened.length, 2);
  assert.equal(ctx.App.getState().docs.length, count + 1);
  assert.match(toasts(ctx), /Opened report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('in a browser, Open clicks the file field, and the file picked in Source view shows on the page', async function () {
  var ctx = open();
  var input = ctx.doc.getElementById('browserFileInput');
  var asked = 0;
  input.addEventListener('click', function () { asked += 1; });
  click(ctx, 'menuOpenMd');
  await wait();
  assert.equal(asked, 1);
  ctx.App.toggleSourceMode();
  Object.defineProperty(input, 'files', { value: [new ctx.win.File(['---\ntags: essay\n---\n\n# Picked\n\nWords.\n'], 'picked.md')], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change'));
  await wait(80);
  var state = ctx.App.getState();
  assert.equal(state.sourceMode, false);
  assert.equal(ctx.doc.getElementById('sourceView').classList.contains('wo-hidden'), true);
  assert.equal(ctx.doc.getElementById('pageView').classList.contains('wo-hidden'), false);
  assert.equal(ctx.doc.getElementById('sourceToggleBtn').classList.contains('is-active'), false);
  assert.equal(state.docs[0].title, 'Picked');
  assert.deepEqual(Array.from(state.docs[0].meta.tags), ['essay']);
  assert.equal(state.activeDocId, state.docs[0].id);
  assert.match(toasts(ctx), /Opened picked\.md/);
  await appDom.closeApp(ctx.dom);
});

var EXPORT_ITEMS = ['menuExportCleanMd', 'menuExportDocx', 'menuExportLatex', 'menuExportHtml', 'menuExportCritic'];
var ACTIONS = ['export-clean-md', 'export-docx', 'export-tex', 'export-html', 'export-critic-md'];

/** Export anyway, when the draft's open take brings up the check. */
async function exportFrom(ctx, start) {
  start();
  if (!ctx.doc.getElementById('preflightModal').classList.contains('wo-hidden')) click(ctx, 'preflightGoBtn');
  await wait();
  return ctx.App.getLastExport();
}

test('every export writes the bytes it records: downloaded, and to the desktop\u2019s save dialog', async function () {
  var web = open();
  var desk = open({ bridge: bridge({ export: { canceled: false, filePath: '/home/ann/out' } }) });
  for (var i = 0; i < EXPORT_ITEMS.length; i++) {
    var made = await exportFrom(web, function () { click(web, EXPORT_ITEMS[i]); });
    var down = web.seen.downloads[web.seen.downloads.length - 1];
    assert.equal(web.seen.downloads.length, i + 1, EXPORT_ITEMS[i]);
    assert.deepEqual(await bytesOf(web, down.blob), Buffer.from(made.data), EXPORT_ITEMS[i]);
    var sent = await exportFrom(desk, function () { desk.seen.menu(ACTIONS[i]); });
    var payload = desk.seen.exports[i];
    var written = typeof sent.data === 'string' ? payload.content : Array.from(payload.bytes);
    assert.deepEqual(written, typeof sent.data === 'string' ? sent.data : Array.from(sent.data), ACTIONS[i]);
    assert.deepEqual(Object.keys(payload).sort(), [typeof sent.data === 'string' ? 'content' : 'bytes', 'defaultName', 'format'].sort());
  }
  var clean = (await exportFrom(web, function () { click(web, 'menuExportCleanMd'); })).data;
  assert.equal(clean, web.Core.serializeCleanMarkdown(web.draft()), 'no tags, no front matter');
  await appDom.closeApp(web.dom);
  await appDom.closeApp(desk.dom);
});

test('a desktop export called off says nothing was saved', async function () {
  var ctx = open({ bridge: bridge({ export: { canceled: true } }) });
  await ctx.App.exportCleanMarkdown();
  assert.equal(ctx.seen.exports.length, 1);
  assert.doesNotMatch(toasts(ctx), /Saved/);
  await appDom.closeApp(ctx.dom);
});

test('a bridge with no export falls back to a download', async function () {
  var ctx = open({ bridge: bridge({ noExport: true }) });
  await ctx.App.exportCleanMarkdown();
  assert.equal(ctx.seen.downloads.length, 1);
  assert.match(toasts(ctx), /Saved pinned\.clean\.md/);
  await appDom.closeApp(ctx.dom);
});

var SHARED = /^Shared pinned\.clean\.md \u00b7 \d+ words$/;
var DOWNLOADED = /^Downloaded pinned\.clean\.md \u00b7 \d+ words$/;
var CALLED_OFF = /^Share canceled$/;

// What happened, said once, and kept as the draft's last way out.
[['Share, a share sheet that takes the file', { share: function () { return Promise.resolve(); } }, false, 0, SHARED, 'share-clean-md'],
  ['Share, a share sheet called off', { share: refusal('AbortError') }, false, 0, CALLED_OFF, undefined],
  ['Share, a share sheet that fails downloads', { share: refusal('NotAllowedError') }, false, 1, DOWNLOADED, 'clean-md'],
  ['Share, a share sheet that takes no file downloads', { share: function () { return Promise.resolve(); }, takes: false }, false, 1, DOWNLOADED, 'clean-md'],
  ['Share, no share sheet downloads', null, false, 1, DOWNLOADED, 'clean-md'],
  ['an export in the installed app, shared', { installed: true }, true, 0, SHARED, 'share-clean-md'],
  ['an export in the installed app, called off', { installed: true, share: refusal('AbortError') }, true, 0, CALLED_OFF, undefined],
  ['an export in the installed app, a share sheet that fails downloads', { installed: true, share: refusal('NotAllowedError') }, true, 1, DOWNLOADED, 'clean-md']].forEach(function (c) {
  test(c[0], async function () {
    var ctx = open(c[1]);
    await (c[2] ? ctx.App.exportCleanMarkdown() : ctx.App.shareCleanMarkdown());
    assert.equal(ctx.seen.downloads.length, c[3]);
    assert.equal(said(ctx).length, 1, said(ctx).join(' | '));
    assert.match(said(ctx)[0], c[4]);
    assert.equal((ctx.draft().meta || {}).wayOut, c[5]);
    await appDom.closeApp(ctx.dom);
  });
});

test('Export anyway runs the listed export once', async function () {
  var ctx = open();
  click(ctx, 'menuExportCleanMd');
  assert.equal(ctx.doc.getElementById('preflightModal').classList.contains('wo-hidden'), false);
  click(ctx, 'preflightGoBtn');
  click(ctx, 'preflightGoBtn');
  await wait();
  assert.equal(ctx.seen.downloads.length, 1);
  await appDom.closeApp(ctx.dom);
});

function pdfHosted(reply) {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  return open({ url: 'http://localhost/', fetch: function (route, init) {
    if (route !== '/api/pdf') return server.fetch(route, init);
    if (init.method === 'GET') return Promise.resolve({ status: 200, text: function () { return Promise.resolve(JSON.stringify({ available: true })); } });
    return Promise.resolve(reply);
  } });
}

[[401, 'signed out', true], [500, 'the worker failing', false]].forEach(function (c) {
  test('a PDF refused with ' + c[1] + ' says why and writes nothing', async function () {
    var ctx = pdfHosted({ status: c[0], text: function () { return Promise.resolve('{}'); }, json: function () { return Promise.resolve({}); } });
    await ctx.App.getState().accountReady;
    await ctx.App.getState().pdfReady;
    await wait();
    assert.equal(ctx.doc.getElementById('filePdfSection').classList.contains('wo-hidden'), false);
    var before = ctx.App.getLastExport();
    await exportFrom(ctx, function () { click(ctx, 'menuPdfArticle'); });
    assert.equal(ctx.seen.downloads.length, 0);
    assert.equal(ctx.App.getLastExport(), before);
    assert.notEqual(toasts(ctx), '');
    assert.equal(ctx.doc.getElementById('filePdfSection').classList.contains('wo-hidden'), c[2], 'signed out, PDF goes');
    await appDom.closeApp(ctx.dom);
  });
});

test('PDF with no draft open asks for nothing', async function () {
  var ctx = pdfHosted(null);
  await ctx.App.getState().accountReady;
  await ctx.App.getState().pdfReady;
  ctx.App.getState().docs.length = 0;
  click(ctx, 'menuPdfArticle');
  await wait();
  assert.equal(ctx.seen.downloads.length, 0);
  assert.doesNotMatch(toasts(ctx), /Making the PDF/);
  await appDom.closeApp(ctx.dom);
});
