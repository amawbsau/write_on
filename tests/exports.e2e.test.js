'use strict';

// Every file export and share, in jsdom (stream #188, slice 6 `exports`). One table of formats
// and one exportDraft(id, { share }) carry them all: each leaves Source view, builds the file,
// records it as the last export and hands it to the one writer (Electron's save dialog, the
// share sheet in the installed app, or a download). These pin what each one does today: its
// file name, its kind, the type it is written as, and the words the toast says.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
var MD_MIME = 'text/markdown;charset=utf-8';
var TEX_MIME = 'application/x-tex;charset=utf-8';

// menu item, desktop action, kind, file name, type, toast after a download, toast after the save dialog
var FORMATS = [
  ['menuExportCleanMd', 'export-clean-md', 'clean-md', 'pinned.clean.md', MD_MIME, 'Clean Markdown', 'Clean Markdown'],
  ['menuExportDocx', 'export-docx', 'docx', 'pinned.docx', DOCX_MIME, 'Microsoft Word', 'Microsoft Word (.docx)'],
  ['menuExportLatex', 'export-tex', 'tex', 'pinned.tex', TEX_MIME, 'LaTeX', 'LaTeX (.tex)'],
  ['menuExportTufteBook', 'export-tufte-book', 'tex-tufte-book', 'pinned.tex', TEX_MIME, 'LaTeX, Tufte book', 'LaTeX, Tufte book'],
  ['menuExportTufteHandout', 'export-tufte-handout', 'tex-tufte-handout', 'pinned.tex', TEX_MIME, 'LaTeX, Tufte handout', 'LaTeX, Tufte handout'],
  ['menuExportHtml', 'export-html', 'html', 'pinned.html', 'text/html;charset=utf-8', 'HTML', 'HTML'],
  ['menuExportCritic', 'export-critic-md', 'critic-md', 'pinned.critic.md', MD_MIME, 'CriticMarkup', 'CriticMarkup']
];

var SETTLED = '# Pinned\n\nAll settled.\n';

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

/** The app with downloads and the share sheet watched: ctx.downloads and ctx.shared. */
function open(extra) {
  var downloads = [];
  var shared = [];
  var ctx = appDom.open({
    width: 1400,
    beforeParse: function (win) {
      var blobs = [];
      win.URL.createObjectURL = function (blob) { blobs.push(blob); return 'blob:test-url'; };
      win.HTMLAnchorElement.prototype.click = function () {
        downloads.push({ name: this.download, type: blobs[blobs.length - 1].type });
      };
      if (extra) extra(win, shared);
    }
  });
  var draft = ctx.Core.parseWorkingMarkdown(SETTLED, { title: 'Pinned' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.downloads = downloads;
  ctx.shared = shared;
  return ctx;
}

function toast(ctx) {
  return ctx.doc.getElementById('toastContainer').textContent;
}

/** A share sheet that takes any file, and (standalone) the installed app on the iPad. */
function sharing(standalone) {
  return function (win, shared) {
    if (standalone) Object.defineProperty(win.navigator, 'standalone', { value: true, configurable: true });
    win.navigator.canShare = function () { return true; };
    win.navigator.share = function (data) {
      shared.push({ name: data.files[0].name, type: data.files[0].type });
      return Promise.resolve();
    };
  };
}

FORMATS.forEach(function (f) {
  test('File, ' + f[1] + ': downloads ' + f[3] + ' and says so', async function () {
    var ctx = open();
    ctx.doc.getElementById(f[0]).click();
    await settle();
    var made = ctx.App.getLastExport();
    assert.equal(made.kind, f[2]);
    assert.equal(made.filename, f[3]);
    assert.deepEqual(ctx.downloads, [{ name: f[3], type: f[4] }]);
    assert.match(toast(ctx), new RegExp('Exported ' + f[5].replace(/[()]/g, '\\$&') + ' \\(' + f[3].replace(/\./g, '\\.') + '\\)'));
    await appDom.closeApp(ctx.dom);
  });

  test('desktop menu, ' + f[1] + ': out of Source view, to the save dialog, and says so', async function () {
    var menu = null;
    var saved = [];
    var ctx = open(function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { menu = cb; },
        exportFile: function (payload) { saved.push(payload); return Promise.resolve({ canceled: false }); }
      };
    });
    ctx.App.toggleSourceMode();
    menu(f[1]);
    await settle();
    assert.equal(ctx.App.getState().sourceMode, false, 'Source view is left first');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].format, f[3].split('.').pop());
    assert.equal(saved[0].defaultName, f[3]);
    assert.equal(f[2] === 'docx' ? Array.isArray(saved[0].bytes) : typeof saved[0].content === 'string', true, 'text as content, Word as bytes');
    assert.equal(ctx.App.getLastExport().kind, f[2]);
    assert.ok(toast(ctx).indexOf('Exported ' + f[6]) !== -1, toast(ctx));
    assert.ok(toast(ctx).indexOf('Exported ' + f[6] + ' (') === -1 || f[6].slice(-1) === ')', 'no file name after the dialog');
    assert.equal(ctx.downloads.length, 0);
    await appDom.closeApp(ctx.dom);
  });

  test('installed on the iPad, ' + f[1] + ': to the share sheet as ' + f[4], async function () {
    var ctx = open(sharing(true));
    ctx.doc.getElementById(f[0]).click();
    await settle();
    assert.deepEqual(ctx.shared, [{ name: f[3], type: f[4] }]);
    assert.equal(ctx.App.getLastExport().kind, f[2]);
    assert.match(toast(ctx), new RegExp('Shared ' + f[3].replace(/\./g, '\\.')));
    await appDom.closeApp(ctx.dom);
  });
});

[['menuShareCleanMd', 'shareCleanMarkdown', 'share-clean-md', 'pinned.clean.md', MD_MIME],
  ['menuShareDocx', 'shareDocxFile', 'share-docx', 'pinned.docx', DOCX_MIME]].forEach(function (s) {
  test('Share, ' + s[2] + ': the share sheet even in a browser tab, out of Source view', async function () {
    var ctx = open(sharing(false));
    ctx.App.toggleSourceMode();
    await ctx.App[s[1]]();
    assert.equal(ctx.App.getState().sourceMode, false);
    assert.deepEqual(ctx.shared, [{ name: s[3], type: s[4] }]);
    assert.equal(ctx.App.getLastExport().kind, s[2]);
    assert.equal(ctx.App.getLastExport().filename, s[3]);
    assert.equal(ctx.downloads.length, 0);
    await appDom.closeApp(ctx.dom);
  });

  test('Share, ' + s[2] + ': with no share sheet it downloads', async function () {
    var ctx = open();
    if (!ctx.doc.getElementById(s[0])) return appDom.closeApp(ctx.dom);
    await ctx.App[s[1]]();
    assert.deepEqual(ctx.downloads, [{ name: s[3], type: s[4] }]);
    assert.equal(ctx.App.getLastExport().kind, s[2]);
    return appDom.closeApp(ctx.dom);
  });
});

[['exportCleanMarkdown', 'clean-md', 'string'], ['exportDocxFile', 'docx', 'object'], ['exportLatexFile', 'tex', 'string']].forEach(function (w) {
  test('App.' + w[0] + ' leaves Source view, exports and hands back what it wrote', async function () {
    var ctx = open();
    ctx.App.toggleSourceMode();
    var data = await ctx.App[w[0]]();
    assert.equal(ctx.App.getState().sourceMode, false);
    assert.equal(typeof data, w[2]);
    assert.equal(ctx.App.getLastExport().kind, w[1]);
    assert.equal(ctx.App.getLastExport().data, data);
    await appDom.closeApp(ctx.dom);
  });
});

test('the export is recorded as soon as it is asked for, before the file is written', async function () {
  var ctx = open();
  var running = ctx.App.exportCleanMarkdown();
  assert.equal(ctx.App.getLastExport().kind, 'clean-md');
  await running;
  await appDom.closeApp(ctx.dom);
});

test('Copy Clean Markdown copies the body only, with no tag front matter (ADR 0015)', async function () {
  var ctx = open();
  ctx.App.getState().docs[0].meta.tags = ['essay'];
  ctx.doc.getElementById('menuCopyCleanMd').click();
  await settle();
  var made = ctx.App.getLastExport();
  assert.equal(made.kind, 'clean-md-copy');
  assert.equal(made.data.indexOf('---'), -1);
  await appDom.closeApp(ctx.dom);
});
