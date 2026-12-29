'use strict';

// H3 of stream #259 (the owner's choices of 23 December 2026, ADR 0054) in jsdom, against the
// stand-in server: the drafti.ng page tab says when a published page is behind its draft (HE-01);
// the writer gives a name for their pages beside the typeface (HE-02); Preview shows the draft in
// the server's own page, in a frame that can run nothing, with nothing of the draft sent (HE-04);
// the recovery codes can be downloaded as a text file and printed as a sheet of their own (HE-05);
// and a drawing goes to Ghost and LinkedIn as a PNG (left from G2). The real server in Chromium:
// december-h3.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };
var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
var DRAWN = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><!-- payload-type:application/vnd.excalidraw+json --></svg>';

function draft() {
  return {
    id: 'doc-a', title: 'On walking', updatedAt: 2, overflow: [], meta: {},
    blocks: [
      { id: 'b0', type: 'h1', variants: ['On walking'], activeVariant: 0 },
      { id: 'b1', type: 'p', variants: ['Steps^[a side note] and more.'], activeVariant: 0 }
    ]
  };
}

/** The hosted app with downloads and printing watched (ctx.seen); `url` for arriving by an invitation. */
function open(server, url) {
  var seen = { downloads: [], printed: 0 };
  var ctx = appDom.open({
    url: url,
    drafts: url ? undefined : [draft()],
    beforeParse: function (win) {
      win.fetch = server.fetch;
      var blobs = [];
      win.URL.createObjectURL = function (blob) { blobs.push(blob); return 'blob:test-url'; };
      win.HTMLAnchorElement.prototype.click = function () { seen.downloads.push({ name: this.download, blob: blobs[blobs.length - 1] }); };
      win.print = function () {
        seen.printed += 1;
        seen.sheet = win.document.getElementById('accountCodesSheet');
        seen.sheetText = seen.sheet.textContent;
        seen.marked = win.document.documentElement.classList.contains('wo-print-codes');
      };
      win.PublicKeyCredential = { parseCreationOptionsFromJSON: function (j) { return j; }, parseRequestOptionsFromJSON: function (j) { return j; } };
      Object.defineProperty(win.navigator, 'credentials', {
        configurable: true,
        value: { create: function () { return Promise.resolve({ toJSON: function () { return { made: true }; } }); } }
      });
    }
  });
  ctx.seen = seen;
  return ctx;
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }
function sent(server, key) { return server.calls.filter(function (c) { return c.key === key; }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  if (ctx.App.syncNow) await ctx.App.syncNow();
  await settle();
}

async function openPage(ctx) {
  $(ctx, 'publishModalBtn').click();
  await ctx.App.getState().pagesReady;
  await settle();
  $(ctx, 'pubTabPage').click();
}

async function press(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().pageSent;
  await settle();
}

async function closeDialog(ctx) {
  $(ctx, 'closePublishModalBtn').click();
  await settle();
}

async function published(server) {
  var ctx = open(server);
  await ready(ctx);
  await openPage(ctx);
  $(ctx, 'pageHandleInput').value = 'hazel';
  await press(ctx, 'pagePublishBtn');
  return ctx;
}

test('HE-01: a published page\'s line says when the draft has changed since, until it is published again', async function () {
  var server = fakeServer(WRITER);
  var ctx = await published(server);
  try {
    assert.match($(ctx, 'pageStatusLine').textContent, /^Published .*\. It changes only when you publish again\.$/);
    assert.equal($(ctx, 'pageStatusLine').classList.contains('is-behind'), false);
    assert.match(ctx.App.getDoc().meta.pageMark, /^[0-9a-f]+$/, 'a mark of what was sent, kept with the draft');
    assert.doesNotMatch(JSON.stringify(sent(server, 'POST /api/pages')[0].body), /pageMark/, 'the publish itself sends nothing new');
    await ctx.App.syncNow();
    var synced = server.draftCalls().filter(function (c) { return c.body && c.body.meta; }).pop();
    assert.equal(synced.body.meta.pageMark, ctx.App.getDoc().meta.pageMark, 'and with the account, so another device can say it too');
    await closeDialog(ctx);

    ctx.App.getDoc().blocks[1].variants[0] = 'Steps^[a side note] and many more.';
    await openPage(ctx);
    assert.match($(ctx, 'pageStatusLine').textContent, /^Published \d+ [A-Z][a-z]+ \d{4}\. The draft has changed since: Publish again to update the page\.$/);
    assert.equal($(ctx, 'pageStatusLine').classList.contains('is-behind'), true);
    assert.equal($(ctx, 'pagePublishBtn').textContent, 'Publish again');

    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pageStatusLine').textContent, /It changes only when you publish again\.$/, 'in step again');
    assert.equal($(ctx, 'pageStatusLine').classList.contains('is-behind'), false);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-01: a page published before the mark was kept claims nothing; unpublished, the line is as it was', async function () {
  var server = fakeServer(WRITER);
  var ctx = await published(server);
  try {
    delete ctx.App.getDoc().meta.pageMark;
    ctx.App.getDoc().blocks[1].variants[0] = 'Changed, but who can tell.';
    await closeDialog(ctx);
    await openPage(ctx);
    assert.match($(ctx, 'pageStatusLine').textContent, /It changes only when you publish again\.$/);
    await press(ctx, 'pagePublishBtn');
    ctx.App.getDoc().blocks[1].variants[0] = 'Changed again.';
    await press(ctx, 'pageUnpublishBtn');
    assert.match($(ctx, 'pageStatusLine').textContent, /^Unpublished/);
    assert.equal($(ctx, 'pageStatusLine').classList.contains('is-behind'), false);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-02: the name on my pages: asked for beside the typeface once there is an @name, kept with the account, emptied for the @name', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPage(ctx);
    assert.equal(hidden(ctx, 'pageNameRow'), true, 'no @name yet: nothing to name');
    assert.equal(hidden(ctx, 'pageNameNote'), true);
    $(ctx, 'pageHandleInput').value = 'hazel';
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageNameRow'), false);
    assert.equal(hidden(ctx, 'pageNameNote'), false);
    assert.equal($(ctx, 'pageNameRow').parentNode, $(ctx, 'pageTypefaceRow').parentNode, 'beside the typeface');
    assert.equal($(ctx, 'pageNameInput').value, '');
    assert.equal($(ctx, 'pageNameInput').labels[0].textContent, 'Name on your pages');
    assert.equal($(ctx, 'pageNameInput').getAttribute('maxlength'), '60');

    $(ctx, 'pageNameInput').value = '  Hazel   Marsh ';
    await press(ctx, 'pageNameBtn');
    assert.deepEqual(sent(server, 'PUT /api/pages/name')[0].body, { name: 'Hazel Marsh' });
    assert.equal($(ctx, 'pageNameInput').value, 'Hazel Marsh');
    assert.equal($(ctx, 'pagePublishResult').textContent, 'Your pages now carry the name Hazel Marsh.');

    $(ctx, 'pageNameInput').value = 'Typed, not saved';
    await press(ctx, 'pageHideCheck');
    assert.equal($(ctx, 'pageNameInput').value, 'Typed, not saved', 'another change leaves what is being typed');

    $(ctx, 'pageNameInput').value = '';
    $(ctx, 'pageNameInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    assert.equal(sent(server, 'PUT /api/pages/name').length, 1, 'only Enter saves');
    $(ctx, 'pageNameInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await ctx.App.getState().pageSent;
    await settle();
    assert.deepEqual(sent(server, 'PUT /api/pages/name')[1].body, { name: '' });
    assert.equal($(ctx, 'pagePublishResult').textContent, 'Your pages now carry your @name, @hazel.');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-02: opened again, the name is as the server has it; a failure says so and keeps what was typed', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.name = 'Hazel Marsh';
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPage(ctx);
    assert.equal($(ctx, 'pageNameInput').value, 'Hazel Marsh');
    server.pages.nameFails = true;
    $(ctx, 'pageNameInput').value = 'H. Marsh';
    await press(ctx, 'pageNameBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /couldn’t be changed/);
    assert.equal($(ctx, 'pageNameInput').value, 'H. Marsh');
    assert.equal(ctx.doc.activeElement, $(ctx, 'pageNameInput'));
    assert.equal($(ctx, 'pageNameBtn').disabled, false);
    $(ctx, 'pageNameInput').value = 'x'.repeat(61);
    await press(ctx, 'pageNameBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /up to 60 characters/);
    assert.equal(sent(server, 'PUT /api/pages/name').length, 1, 'too long a name is not sent');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-04: Preview shows the draft as its page, in a frame that can run nothing; nothing at all is sent (OQ-14)', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.name = 'Hazel Marsh';
  var ctx = open(server);
  try {
    await ready(ctx);
    ctx.App.getDoc().meta.images = { img_1: { id: 'img_1', filename: 'a.png', dataUri: PNG } };
    ctx.App.getDoc().blocks[1].variants[0] = 'Steps^[a side note] and ![A step](wo-img://img_1).';
    await openPage(ctx);
    assert.equal(hidden(ctx, 'pagePreview'), true);
    assert.equal($(ctx, 'pagePreviewBtn').textContent, 'Preview');
    assert.equal(ctx.doc.querySelector('iframe'), null, 'no frame in the page until a preview is asked for');
    var before = server.calls.length;

    await press(ctx, 'pagePreviewBtn');
    var asked = server.calls.slice(before);
    assert.deepEqual(asked.map(function (c) { return c.key; }), [], 'no request: the page\'s shell is in the app (stream #259 Q5, OQ-14)');
    assert.equal(hidden(ctx, 'pagePreview'), false);
    assert.equal($(ctx, 'pubPanelPage').classList.contains('is-previewing'), true);
    assert.equal(hidden(ctx, 'pagePreviewBtn'), true);
    assert.equal(ctx.doc.activeElement, $(ctx, 'pagePreviewHeading'));
    assert.equal($(ctx, 'pagePreviewFrame').getAttribute('sandbox'), '', 'no script, no forms, no way out of the frame');
    assert.ok($(ctx, 'pagePreviewFrame').getAttribute('title'));
    var html = $(ctx, 'pagePreviewFrame').getAttribute('srcdoc');
    assert.match(html, /^<!DOCTYPE html>/);
    assert.match(html, /<header class="wo-page-head"><span>Hazel Marsh · /);
    assert.match(html, /<article>\n<h1>On walking<\/h1>/);
    assert.match(html, /class="sidenote">a side note</);
    assert.match(html, /<img src="data:image\/png;base64,/, 'its images from the draft');
    assert.doesNotMatch(html, /<script/i);
    assert.equal(sent(server, 'POST /api/pages').length, 0);

    assert.equal($(ctx, 'pagePreviewDeskBtn').getAttribute('aria-pressed'), 'true', 'as on a desk first: the notes in the margin');
    $(ctx, 'pagePreviewPhoneBtn').click();
    assert.equal($(ctx, 'pagePreview').classList.contains('is-phone'), true);
    assert.deepEqual(['pagePreviewDeskBtn', 'pagePreviewPhoneBtn'].map(function (id) { return $(ctx, id).getAttribute('aria-pressed'); }), ['false', 'true']);
    $(ctx, 'pagePreviewDeskBtn').click();
    assert.equal($(ctx, 'pagePreview').classList.contains('is-phone'), false);
    assert.deepEqual(['pagePreviewDeskBtn', 'pagePreviewPhoneBtn'].map(function (id) { return $(ctx, id).getAttribute('aria-pressed'); }), ['true', 'false']);

    $(ctx, 'pagePreviewCloseBtn').click();
    assert.equal(hidden(ctx, 'pagePreview'), true);
    assert.equal($(ctx, 'pubPanelPage').classList.contains('is-previewing'), false);
    assert.equal(ctx.doc.querySelector('iframe'), null, 'the frame leaves the page');
    assert.equal(ctx.doc.activeElement, $(ctx, 'pagePreviewBtn'));

    await press(ctx, 'pagePreviewBtn');
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pagePreview'), false, 'publishing from the preview leaves it open');
    assert.match($(ctx, 'pagePublishResult').textContent, /^Published\./);
    await closeDialog(ctx);
    await openPage(ctx);
    assert.equal(hidden(ctx, 'pagePreview'), true, 'the dialog opens on its settings');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-04: a drawing is previewed as the PNG its page would carry; with the server out of reach the preview is made all the same', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    var Drawings = ctx.win.WriteOnDrawings;
    ctx.win.WriteOnDrawing = { toPng: function () { return Promise.resolve(new ctx.win.Blob([Buffer.from(PNG.split(',')[1], 'base64')], { type: 'image/png' })); } };
    ctx.App.getDoc().meta.images = { img_1: { id: 'img_1', filename: 'drawing-1.svg', dataUri: Drawings.dataUri(DRAWN) } };
    ctx.App.getDoc().blocks[1].variants[0] = 'A plan ![Figure 1](wo-img://img_1).';
    await openPage(ctx);
    $(ctx, 'pagePreviewBtn').click();
    await settle(60);
    await ctx.App.getState().pageSent;
    var html = $(ctx, 'pagePreviewFrame').getAttribute('srcdoc');
    assert.match(html, /<img src="data:image\/png;base64,[^"]+" alt="Figure 1"/);
    assert.match(html, /<header class="wo-page-head"><span>\d+ [A-Z][a-z]+ \d{4}<\/span>/, 'before an @name, the date alone');
    $(ctx, 'pagePreviewCloseBtn').click();

    server.down = true;
    var calls = server.calls.length;
    await press(ctx, 'pagePreviewBtn');
    assert.equal(hidden(ctx, 'pagePreview'), false, 'nothing is asked of the server, so nothing can fail (OQ-14)');
    assert.match($(ctx, 'pagePreviewFrame').getAttribute('srcdoc'), /<img src="data:image\/png;base64,/);
    assert.equal(server.calls.length, calls);
    assert.equal($(ctx, 'pagePublishResult').textContent, '');
  } finally { await appDom.closeApp(ctx.dom); }
});

async function register(ctx) {
  $(ctx, 'accountName').value = 'Hazel Marsh';
  $(ctx, 'accountRegisterBtn').click();
  await settle(60);
}

function textOf(ctx, blob) {
  return new Promise(function (resolve) {
    var reader = new ctx.win.FileReader();
    reader.onload = function () { resolve(reader.result); };
    reader.readAsText(blob);
  });
}

/** A writer who has just joined by an invitation: their recovery codes are showing. */
async function joined(server) {
  server.user = null;
  var ctx = open(server, 'http://localhost/#invite=abcdefghijklmnopqrstuvwxyz');
  await ctx.App.getState().accountReady;
  await settle();
  await register(ctx);
  return ctx;
}

test('HE-05: the recovery codes are downloaded as a text file named for the site and the writer, made in the page', async function () {
  var server = fakeServer(WRITER);
  var ctx = await joined(server);
  try {
    assert.equal(hidden(ctx, 'settingsModal'), false);
    var codes = Array.prototype.map.call($(ctx, 'accountCodesList').children, function (li) { return li.textContent; });
    assert.ok(codes.length > 0, 'the codes are shown');
    assert.equal($(ctx, 'accountDownloadCodesBtn').textContent, 'Download as a text file');
    assert.equal($(ctx, 'accountPrintCodesBtn').textContent, 'Print');
    var before = server.calls.length;
    $(ctx, 'accountDownloadCodesBtn').click();
    assert.equal(ctx.seen.downloads.length, 1);
    assert.equal(ctx.seen.downloads[0].name, 'write-on-recovery-codes-localhost-hazel-marsh.txt');
    assert.equal(ctx.seen.downloads[0].blob.type, 'text/plain;charset=utf-8');
    var text = await textOf(ctx, ctx.seen.downloads[0].blob);
    assert.match(text, /^drafti.ng recovery codes\nFor Hazel Marsh at localhost\nMade \d+ [A-Z][a-z]{2} \d{4}\n\nEach code signs you in once/);
    codes.forEach(function (code, i) { assert.ok(text.indexOf((i + 1) + '. ' + code + '\n') !== -1, code); });
    assert.equal(server.calls.length, before, 'nothing is sent');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-05: Print makes a sheet of the codes and what they are for, alone on the paper, and takes it away afterwards', async function () {
  var server = fakeServer(WRITER);
  var ctx = await joined(server);
  try {
    var codes = Array.prototype.map.call($(ctx, 'accountCodesList').children, function (li) { return li.textContent; });
    $(ctx, 'accountPrintCodesBtn').click();
    assert.equal(ctx.seen.printed, 1);
    assert.equal(ctx.seen.marked, true, 'the page is marked, so the print style shows the sheet alone');
    assert.equal(ctx.seen.sheet.parentNode, ctx.doc.body, 'a child of the body, so everything else can be left off the paper');
    assert.equal(ctx.seen.sheet.className, 'wo-print-sheet');
    assert.match(ctx.seen.sheetText, /^drafti.ng recovery codesFor Hazel Marsh at localhostMade .*Each code signs you in once if you lose your passkey\./);
    codes.forEach(function (code) { assert.ok(ctx.seen.sheetText.indexOf(code) !== -1, code); });
    ctx.win.dispatchEvent(new ctx.win.Event('afterprint'));
    assert.equal($(ctx, 'accountCodesSheet'), null, 'gone once printed');
    assert.equal(ctx.doc.documentElement.classList.contains('wo-print-codes'), false);

    $(ctx, 'accountPrintCodesBtn').click();
    $(ctx, 'accountPrintCodesBtn').click();
    assert.equal(ctx.doc.querySelectorAll('#accountCodesSheet').length, 1, 'printed twice: one sheet');
    $(ctx, 'accountCodesDoneBtn').click();
    assert.equal($(ctx, 'accountCodesSheet'), null, 'kept: the codes are nowhere left in the page');
    assert.equal(ctx.doc.documentElement.classList.contains('wo-print-codes'), false);
    ctx.win.dispatchEvent(new ctx.win.Event('afterprint'));
    assert.equal($(ctx, 'accountCodesSheet'), null, 'printing anything else changes nothing');
  } finally { await appDom.closeApp(ctx.dom); }
});

// Left from G2 (#265): Ghost and LinkedIn take no SVG, so a drawing goes to each as its PNG.
function withDrawing(ctx) {
  var Drawings = ctx.win.WriteOnDrawings;
  ctx.win.WriteOnDrawing = { toPng: function () { return Promise.resolve(new ctx.win.Blob([Buffer.from(PNG.split(',')[1], 'base64')], { type: 'image/png' })); } };
  ctx.App.getDoc().meta.images = { img_1: { id: 'img_1', filename: 'drawing-1.svg', dataUri: Drawings.dataUri(DRAWN) } };
  ctx.App.getDoc().blocks[1].variants[0] = 'A plan ![Figure 1](wo-img://img_1).';
  return Drawings;
}

test('a drawing goes to Ghost as a PNG, and the draft keeps its SVG and its Ghost post', async function () {
  var ctx = open(fakeServer(WRITER));
  try {
    await ready(ctx);
    var Drawings = withDrawing(ctx);
    var uploads = [];
    // The upload's boundary is random: held here to one that ends in "svg", as a run of CI's once did.
    ctx.win.Math.random = function () { return (parseInt('yaasvg', 36) + 0.5) / Math.pow(36, 6); };
    await ctx.App.publishCurrentDraftToBlog({ siteUrl: 'https://blog.example', adminApiKey: 'kid:0011223344556677', title: 'On walking', status: 'draft' }, async function (url, init) {
      if (url.includes('/images/upload/')) {
        uploads.push(Buffer.from(init.bodyBytes).toString('latin1'));
        return { ok: true, status: 200, text: JSON.stringify({ images: [{ url: 'https://blog.example/content/images/drawing-1.png' }] }) };
      }
      return { ok: true, status: 201, text: JSON.stringify({ posts: [{ id: 'g1', updated_at: '2026-12-23T00:00:00Z', status: 'draft', url: 'https://blog.example/p/g1/' }] }) };
    });
    assert.equal(uploads.length, 1);
    assert.match(uploads[0], /filename="drawing-1\.png"/);
    assert.match(uploads[0], /Content-Type: image\/png/);
    // Each part's headers and content are read, not the boundary between them, which is random.
    var parts = uploads[0].split(uploads[0].slice(0, uploads[0].indexOf('\r\n'))).slice(1, -1);
    assert.ok(parts.some(function (part) { return part.indexOf('filename="drawing-1.png"') !== -1; }), 'the file is one of the parts read');
    parts.forEach(function (part) { assert.doesNotMatch(part, /svg/i); });
    assert.equal(Drawings.svgOf(ctx.App.getDoc().meta.images.img_1.dataUri), DRAWN, 'the draft keeps its SVG');
    assert.equal(ctx.App.getDoc().meta.ghostPost.id, 'g1', 'and its post is noted on the draft itself');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a drawing goes to LinkedIn as a PNG', async function () {
  var ctx = open(fakeServer(WRITER));
  try {
    await ready(ctx);
    withDrawing(ctx);
    var bodies = [];
    await ctx.App.publishCurrentDraftToLinkedin({ accessToken: 'token-for-a-test', authorUrn: 'urn:li:person:hazel', commentary: 'A plan.', imageRef: 'wo-img://img_1' }, async function (url, init) {
      bodies.push({ url: url, init: init });
      if (/initializeUpload/.test(url)) return { ok: true, status: 200, text: JSON.stringify({ value: { uploadUrl: 'https://upload.example/put', image: 'urn:li:image:1' } }) };
      return { ok: true, status: 201, text: '{}', headers: { 'x-restli-id': 'urn:li:share:1' } };
    });
    var put = bodies.filter(function (b) { return b.url === 'https://upload.example/put'; })[0];
    assert.ok(put, 'the image was uploaded');
    assert.equal(Buffer.from(put.init.bodyBytes).subarray(1, 4).toString('latin1'), 'PNG');
  } finally { await appDom.closeApp(ctx.dom); }
});

// Found behind tests/publish-page.journey.test.js failing under load: the page must still be the draft's once the draft has synced.
test('a page published before its draft\'s first sync is still that draft\'s page afterwards: shown, published again at its address, and taken down', async function () {
  var server = fakeServer(WRITER);
  // Since H5 (ADR 0061) a draft is synced before its first publish; such a page is still made where that sync can't be: here it fails once.
  var real = server.fetch;
  var failing = true;
  server.fetch = function (route, init) {
    if (failing && init.method === 'POST' && route === '/api/drafts') return Promise.resolve({ status: 500, text: function () { return Promise.resolve('{"error":"server_error"}'); } });
    return real(route, init);
  };
  var ctx = open(server);
  try {
    await ctx.App.getState().accountReady;
    await settle();
    ctx.App.createNewDraft();
    var local = ctx.App.getDoc().id;
    ctx.App.getDoc().title = 'Just begun';
    ctx.App.getDoc().blocks[0].variants[0] = 'Begun a moment ago.';
    await openPage(ctx);
    $(ctx, 'pageHandleInput').value = 'hazel';
    await press(ctx, 'pagePublishBtn');
    var first = sent(server, 'POST /api/pages')[0].body.draftId;
    assert.equal(first, local, 'published before its first sync: under this device\'s id');
    failing = false;
    await ctx.App.syncNow();
    await settle();
    await closeDialog(ctx);
    await openPage(ctx);
    assert.match($(ctx, 'pageStatusLine').textContent, /^Published /, 'the tab still knows the draft\'s page');
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), false);
    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages')[1].body.draftId, first, 'published again as the same page, not a second one');
    assert.equal(server.pages.list.length, 1);
    await press(ctx, 'pageUnpublishBtn');
    assert.equal(sent(server, 'DELETE /api/pages/page')[0].route, '/api/pages/page?draftId=' + encodeURIComponent(local));
    assert.match($(ctx, 'pageStatusLine').textContent, /^Unpublished/);
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), true);
  } finally { await appDom.closeApp(ctx.dom); }
});
