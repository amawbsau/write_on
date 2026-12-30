'use strict';

// "Copy as HTML" under File (stream #420), in jsdom: where the item is, the two forms on the
// clipboard, the source alone where a browser takes only text, and the check before an export.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var SOURCE = '<p>A <strong>boat</strong>.</p>';

function draft(text) {
  return { id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'b0', type: 'p', variants: [text], activeVariant: 0 }] };
}

function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

async function withApp(text, run) {
  var ctx = appDom.open({ drafts: [draft(text || 'A **boat**.')] });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

async function press(ctx) {
  byId(ctx, 'fileMenuBtn').click();
  byId(ctx, 'menuCopyHtml').click();
  await tick();
}

/** A browser that takes HTML on its clipboard; `write` stands in for it, and what it is given is kept. */
function takesHtml(ctx, write) {
  var given = [];
  ctx.win.ClipboardItem = function (types) { this.types = types; };
  ctx.win.navigator.clipboard.write = write || async function (items) { given.push(items[0].types); };
  return given;
}

function text(ctx, blob) {
  return new Promise(function (resolve) {
    var reader = new ctx.win.FileReader();
    reader.onload = function () { resolve(reader.result); };
    reader.readAsText(blob);
  });
}

test('File has Copy as HTML beside Copy for LinkedIn, and the palette names it', function () {
  return withApp('', async function (ctx) {
    var item = byId(ctx, 'menuCopyHtml');
    assert.equal(item.textContent.trim(), 'Copy as HTML');
    assert.equal(item.parentElement, byId(ctx, 'fileMenu'));
    assert.equal(item.previousElementSibling, byId(ctx, 'menuCopyLinkedin'));
    var command = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'export.htmlCopy'; })[0];
    assert.equal(command.label + ' ' + command.controls.join(), 'Copy as HTML menuCopyHtml');
  });
});

test('it copies the HTML and its source together, and says so', function () {
  return withApp(null, async function (ctx) {
    var given = takesHtml(ctx);
    await press(ctx);
    assert.equal(await text(ctx, given[0]['text/html']), SOURCE);
    assert.equal(await text(ctx, given[0]['text/plain']), SOURCE);
    assert.match(byId(ctx, 'toastContainer').textContent, /Copied as HTML · 2 words/);
    assert.equal(ctx.App.getDoc().meta.wayOut, 'html-copy');
  });
});

[
  ['has no rich clipboard', function () {}],
  ['refuses HTML', function (ctx) { takesHtml(ctx, async function () { throw new Error('refused'); }); }]
].forEach(function (row) {
  test('where a browser ' + row[0] + ', the source is copied and the message says so', function () {
    return withApp(null, async function (ctx) {
      row[1](ctx);
      await press(ctx);
      assert.equal(await ctx.win.navigator.clipboard.readText(), SOURCE);
      assert.match(byId(ctx, 'toastContainer').textContent, /Copied as HTML source · 2 words/);
      assert.equal(ctx.App.getDoc().meta.wayOut, 'html-source-copy');
    });
  });
});

test('it lists what is still open first, as the other exports do', function () {
  return withApp('A boat [TK].', async function (ctx) {
    var given = takesHtml(ctx);
    await press(ctx);
    assert.equal(given.length, 0);
    assert.ok(appDom.shown(ctx, 'preflightModal'));
    byId(ctx, 'preflightGoBtn').click();
    await tick();
    assert.equal(given.length, 1);
  });
});
