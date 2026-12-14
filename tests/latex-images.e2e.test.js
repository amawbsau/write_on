'use strict';

// Images in exports (writing help 14d, issue #22; the owner's decision "images in exports"), in
// jsdom. A LaTeX export (article, Tufte book, Tufte handout) of a draft that shows images is a zip:
// the .tex at its top, pointing at images/ with \includegraphics, and the images in images/; a draft
// without images still gives the plain .tex. Word and HTML keep their images. On the hosted app,
// signed in and with a compile worker answering, File offers PDF beside the LaTeX exports: the page
// sends the same zip to POST /api/pdf and saves the PDF it gets back; a failure says why. Opened as a
// file, or signed out, no PDF is offered and nothing is asked. The compile itself was checked with a
// local TeX Live (latexmk -pdf), as the pull request says.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
var WRITER = { id: 'u1', name: 'Writer', admin: false };
var PICTURED = '# Pictures\n\nThe tide ![Tide chart](wo-img://a) at dusk.\n';

function open(options) {
  var o = options || {};
  var dom = appDom.openApp({
    url: o.url,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: 1400, configurable: true });
      if (o.fetch) win.fetch = o.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

function openDraft(ctx, markdown) {
  var draft = ctx.Core.parseWorkingMarkdown(markdown, { title: 'Pictures' });
  draft.meta.images = { a: { id: 'a', filename: 'tide chart.png', dataUri: PNG } };
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

async function exportFrom(ctx, id) {
  ctx.doc.getElementById(id).click();
  await settle();
  return ctx.App.getLastExport();
}

function text(bytes) {
  return Buffer.from(bytes).toString('latin1');
}

test('a LaTeX export of a draft with images is a zip of the .tex and images/, for each LaTeX target', async function () {
  var ctx = open();
  openDraft(ctx, PICTURED);
  var targets = { menuExportLatex: ['tex', /\\documentclass\[11pt\]\{article\}/], menuExportTufteBook: ['tex-tufte-book', /tufte-book/], menuExportTufteHandout: ['tex-tufte-handout', /tufte-handout/] };
  for (var id of Object.keys(targets)) {
    var made = await exportFrom(ctx, id);
    assert.equal(made.kind, targets[id][0], id);
    assert.equal(made.filename, 'pictures.zip', id);
    var zip = text(made.data);
    assert.equal(zip.slice(0, 4), 'PK\u0003\u0004', id + ' is a zip');
    assert.ok(zip.indexOf('pictures.tex') !== -1 && zip.indexOf('images/tide-chart.png') !== -1, id);
    assert.match(zip, targets[id][1]);
    assert.match(zip, /\\usepackage\{graphicx\}/);
    assert.match(zip, /The tide ?\\includegraphics\[[^\]]*\]\{images\/tide-chart\.png\} at dusk\./);
    assert.ok(zip.indexOf('\u0089PNG') !== -1, id + ' holds the image itself');
  }
  await appDom.closeApp(ctx.dom);
});

test('a draft without images still gives the plain .tex', async function () {
  var ctx = open();
  openDraft(ctx, '# Pictures\n\nWords only.\n');
  var made = await exportFrom(ctx, 'menuExportLatex');
  assert.equal(made.filename, 'pictures.tex');
  assert.equal(typeof made.data, 'string');
  assert.doesNotMatch(made.data, /graphicx/);
  made = await exportFrom(ctx, 'menuExportTufteHandout');
  assert.equal(made.filename, 'pictures.tex');
  await appDom.closeApp(ctx.dom);
});

test('Word and HTML keep the draft\u2019s images', async function () {
  var ctx = open();
  openDraft(ctx, PICTURED);
  assert.match(text((await exportFrom(ctx, 'menuExportDocx')).data), /word\/media\/image1\.png/);
  assert.ok((await exportFrom(ctx, 'menuExportHtml')).data.indexOf('src="' + PNG + '"') !== -1);
  await appDom.closeApp(ctx.dom);
});

function hidden(ctx) {
  return ctx.doc.getElementById('filePdfSection').classList.contains('wo-hidden');
}

function hostedFetch(server, pdfReply) {
  return function (route, init) {
    if (route !== '/api/pdf' || !server.user) return server.fetch(route, init);
    if (init.method === 'GET') return server.fetch('/api/health', { method: 'GET' }).then(function () {
      return { status: 200, text: function () { return Promise.resolve(JSON.stringify({ available: server.pdfAvailable })); } };
    });
    server.calls.push({ key: 'POST /api/pdf', body: JSON.parse(init.body), headers: init.headers });
    return Promise.resolve(pdfReply());
  };
}

async function hosted(user, available, pdfReply) {
  var server = fakeServer(user);
  server.pdfAvailable = available;
  var ctx = open({ url: 'http://localhost/', fetch: hostedFetch(server, pdfReply || function () { return null; }) });
  await ctx.App.getState().accountReady;
  await ctx.App.getState().pdfReady;
  await settle();
  ctx.server = server;
  return ctx;
}

function pdfAnswer() {
  return {
    status: 200,
    arrayBuffer: function () { return Promise.resolve(Uint8Array.from(Buffer.from('%PDF-1.5 made')).buffer); }
  };
}

test('opened as a file, File offers no PDF and asks nothing', async function () {
  var asked = [];
  var ctx = open({ url: 'file:///write_on.html', fetch: function (route) { asked.push(route); return Promise.reject(new Error('offline')); } });
  await ctx.App.getState().accountReady;
  await settle();
  assert.equal(hidden(ctx), true);
  assert.deepEqual(asked, []);
  await appDom.closeApp(ctx.dom);
});

test('on the hosted app, PDF shows only signed in and with a compile worker answering', async function () {
  var out = await hosted(null, true);
  assert.equal(hidden(out), true, 'signed out');
  await appDom.closeApp(out.dom);
  var none = await hosted(WRITER, false);
  assert.equal(hidden(none), true, 'no worker');
  await appDom.closeApp(none.dom);
  var on = await hosted(WRITER, true);
  assert.equal(hidden(on), false);
  assert.deepEqual(Array.prototype.map.call(on.doc.querySelectorAll('#filePdfSection .wo-menu-item'), function (n) { return n.id; }),
    ['menuPdfArticle', 'menuPdfTufteBook', 'menuPdfTufteHandout']);
  await appDom.closeApp(on.dom);
});

test('PDF sends the export\u2019s zip to the server and saves the PDF it gets back', async function () {
  var ctx = await hosted(WRITER, true, pdfAnswer);
  openDraft(ctx, PICTURED);
  var made = await exportFrom(ctx, 'menuPdfTufteHandout');
  await settle();
  made = ctx.App.getLastExport();
  assert.equal(made.kind, 'pdf');
  assert.equal(made.filename, 'pictures-tufte-handout.pdf');
  assert.equal(text(made.data), '%PDF-1.5 made');
  var sent = ctx.server.calls.filter(function (c) { return c.key === 'POST /api/pdf'; })[0];
  assert.equal(sent.headers['X-Write-On'], '1');
  var zip = Buffer.from(sent.body.zip, 'base64').toString('latin1');
  assert.ok(zip.indexOf('images/tide-chart.png') !== -1);
  assert.match(zip, /tufte-handout/);
  await appDom.closeApp(ctx.dom);
});

test('a draft without images sends the LaTeX alone; a failed compile says where LaTeX stopped', async function () {
  var ctx = await hosted(WRITER, true, function () {
    return { status: 422, text: function () { return Promise.resolve(JSON.stringify({ error: 'latex_failed', lines: [{ line: 9, message: 'Undefined control sequence.' }] })); } };
  });
  openDraft(ctx, '# Pictures\n\nWords only.\n');
  var before = ctx.App.getLastExport();
  ctx.doc.getElementById('menuPdfArticle').click();
  await settle();
  await settle();
  var sent = ctx.server.calls.filter(function (c) { return c.key === 'POST /api/pdf'; })[0];
  assert.match(sent.body.tex, /\\documentclass\[11pt\]\{article\}/);
  assert.equal(sent.body.zip, undefined);
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /LaTeX stopped at line 9: Undefined control sequence\./);
  assert.equal(ctx.App.getLastExport(), before, 'nothing saved');
  await appDom.closeApp(ctx.dom);
});

test('in the desktop app the zip goes to the save dialog as bytes, named .zip', async function () {
  var ctx = open();
  openDraft(ctx, PICTURED);
  var asked = [];
  ctx.win.electronAPI = { exportFile: function (p) { asked.push(p); return Promise.resolve({ canceled: false }); } };
  await exportFrom(ctx, 'menuExportTufteBook');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].format, 'zip');
  assert.equal(asked[0].defaultName, 'pictures.zip');
  assert.equal(asked[0].content, undefined);
  assert.ok(Array.isArray(asked[0].bytes) && asked[0].bytes[0] === 0x50, 'the zip’s bytes');
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Exported LaTeX, Tufte book with images/);
  await appDom.closeApp(ctx.dom);
});

test('a PDF asked for after the session ended signs the page out and says so', async function () {
  var ctx = await hosted(WRITER, true, function () {
    return { status: 401, text: function () { return Promise.resolve(JSON.stringify({ error: 'not_signed_in' })); } };
  });
  openDraft(ctx, PICTURED);
  ctx.doc.getElementById('menuPdfArticle').click();
  await settle();
  await settle();
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Sign in again to make a PDF\./);
  assert.equal(hidden(ctx), true, 'no PDF offered once signed out');
  await appDom.closeApp(ctx.dom);
});
