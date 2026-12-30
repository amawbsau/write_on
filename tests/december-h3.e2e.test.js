'use strict';

// H3 of stream #259 (the owner's choices of 23 December 2026, ADR 0054) in jsdom, against the
// stand-in server: the recovery codes can be downloaded as a text file and printed as a sheet of
// their own (HE-05). The published pages' parts of H3 were cut with the pages (docs/CUT.md).
// The real server in Chromium: december-h3.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };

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
    assert.equal(ctx.seen.downloads[0].name, 'drafting-recovery-codes-localhost-hazel-marsh.txt');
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
