'use strict';

// What the page draws of a draft that names pictures kept elsewhere, in jsdom (docs/adr/0083): on the
// page and in table cells, words in each one's place with its address and caption, and the picture
// itself only when the draft holds it. The journey in Chromium holds that nothing is asked for.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var PNG = 'data:image/png;base64,iVBORw0KGgo=';
var AWAY = 'https://pictures.example/a.png';

function open(markdown, images) {
  var ctx = appDom.open();
  var doc = ctx.Core.parseWorkingMarkdown(markdown, { title: 'On pictures' });
  doc.meta.images = images || {};
  ctx.App.getState().docs.unshift(doc);
  ctx.App.switchDraft(doc.id);
  return ctx;
}

function srcs(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#editorContainer img'), function (img) { return img.getAttribute('src'); });
}

test('a picture kept elsewhere is said in words, with its caption, and the draft keeps it as written', async function () {
  var md = 'See ![The harbour](' + AWAY + ') and ![Held](wo-img://i1) and ![Stored](wo-img://i2) and ![Gone](wo-img://i3).';
  var ctx = open(md, { i1: { id: 'i1', dataUri: PNG }, i2: { id: 'i2', dataUri: 'photos/a.png' } });
  assert.deepEqual(srcs(ctx), [PNG]);
  assert.deepEqual(Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-inline-image'), function (span) { return Array.prototype.map.call(span.children, function (n) { return n.textContent; }); }), [
    ['Picture on the web, not loaded here: ' + AWAY, 'The harbour'], ['', 'Held'],
    ['Picture outside this draft, not loaded here: photos/a.png', 'Stored'], ['Missing image (wo-img://i3)', 'Gone']
  ]);
  assert.ok(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()).includes(md));
  await appDom.closeApp(ctx.dom);
});

test('a table cell shows the same, before and after it is typed in', async function () {
  var ctx = open('| One | Two |\n| --- | --- |\n| ![The harbour](' + AWAY + ') | ![Held](wo-img://i1) |', { i1: { id: 'i1', dataUri: PNG } });
  var cell = ctx.doc.querySelector('.wo-cell[data-r="1"][data-c="0"]');
  var said = 'Picture on the web, not loaded here: ' + AWAY + ' (The harbour)';
  assert.equal(cell.textContent, said);
  cell.focus();
  assert.equal(cell.textContent, '![The harbour](' + AWAY + ')');
  cell.blur();
  assert.equal(cell.textContent, said);
  assert.deepEqual(srcs(ctx), [PNG]);
  await appDom.closeApp(ctx.dom);
});
