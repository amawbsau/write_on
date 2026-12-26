'use strict';

// What an inline image, an equation and smart typography store (stream #188, app-split step 6 part
// 18: src/media-ui.js): the stored drafts, byte for byte, with the clock held. Written on the code
// as it stood in app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var NOW = 1800000000000;
var PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft(blocks, meta) {
  return { id: 'doc-a', title: 'Harbour', updatedAt: 2, overflow: [], meta: Object.assign({}, meta), blocks: blocks };
}

function pictured(meta) {
  var images = { img1: { id: 'img1', filename: 'boat.png', dataUri: PIXEL, cardWidth: 'regular', alt: 'A boat' } };
  return draft([block('b0', 'p', 'The boats ![A boat](wo-img://img1) came in.'), block('b1', 'p', '![A boat](wo-img://img1)')], Object.assign({ images: images }, meta));
}

function plain() {
  return draft([block('b0', 'h1', 'Harbour'), block('b1', 'p', 'Where $a+b$ and $c$ meet.'), block('b2', 'p', '')], {});
}

function prose() {
  return draft([
    block('b0', 'p', 'He said "go" -- and went... `a -- b` $x -- y$'),
    block('b1', 'table', '| a |\n| --- |\n| "b" |'),
    block('b2', 'p', 'Plain.')
  ], {});
}

function all(ctx, selector) { return Array.from(ctx.doc.querySelectorAll(selector)); }

function paragraph(ctx, id) { return ctx.doc.querySelector('.wo-block[data-block-id="' + id + '"] .wo-editable'); }

function click(ctx, node) { node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true })); }

function fire(ctx, id, type) { byId(ctx, id).dispatchEvent(new ctx.win.Event(type, { bubbles: true })); }

function caption(ctx, text) {
  byId(ctx, 'imgCaptionInput').value = text;
  fire(ctx, 'imgCaptionInput', 'input');
}

function width(ctx, name) { click(ctx, ctx.doc.querySelector('.js-img-width[data-width="' + name + '"]')); }

function openImage(ctx, n) { click(ctx, all(ctx, '.wo-inline-image')[n || 0]); }

function openMath(ctx, n) { click(ctx, all(ctx, '.wo-math')[n]); }

function tex(ctx, value, display) {
  byId(ctx, 'mathInput').value = value;
  byId(ctx, 'mathDisplayCheck').checked = Boolean(display);
  fire(ctx, 'mathInput', 'input');
  fire(ctx, 'mathDisplayCheck', 'change');
}

async function chooseFiles(ctx, files, targetId) {
  var input = byId(ctx, 'imageFileInput');
  ctx.App.getState().pendingImageBlockId = targetId;
  Object.defineProperty(input, 'files', { configurable: true, value: files.map(function (f) { return new ctx.win.File([f[1]], f[0], { type: f[2] }); }) });
  input.dispatchEvent(new ctx.win.Event('change'));
  for (var i = 0; i < 4; i += 1) await appDom.settle(ctx);
}

function typeAt(ctx, id, text) {
  var editable = paragraph(ctx, id);
  editable.focus();
  editable.textContent = text;
  ctx.win.getSelection().collapse(editable.firstChild, text.length);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

function selectWords(ctx, id, from, to) {
  var editable = paragraph(ctx, id);
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, from);
  range.setEnd(editable.firstChild, to);
  return { blockId: id, editable: editable, range: range, text: range.toString() };
}

async function run(doc, act, settings) {
  var ctx = appDom.open({ drafts: [doc], settings: settings, beforeParse: function (win) { win.Date.now = function () { return NOW; }; } });
  try {
    await appDom.settle(ctx);
    await act(ctx);
    await appDom.settle(ctx);
    return ctx.win.localStorage.getItem(appDom.KEYS.docs);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

var CASES = {
  'pictures chosen for an empty paragraph, one after the other': [plain(), function (ctx) {
    return chooseFiles(ctx, [['my boat_1.png', 'one', 'image/png'], ['notes.txt', 'no', 'text/plain'], ['two.gif', 'two', 'image/gif']], 'b2');
  }],
  'a picture chosen after words': [plain(), function (ctx) {
    return chooseFiles(ctx, [['quay [1].jpg', 'q', 'image/jpeg']], 'b1');
  }],
  'no picture among the files': [plain(), function (ctx) {
    return chooseFiles(ctx, [['notes.txt', 'no', 'text/plain']], 'b2');
  }],
  'a caption typed': [pictured(), function (ctx) {
    openImage(ctx);
    caption(ctx, 'The [last]\nboat');
  }],
  'a width chosen, the same one again, and undone': [pictured(), function (ctx) {
    openImage(ctx);
    caption(ctx, 'Home');
    width(ctx, 'wide');
    width(ctx, 'wide');
    width(ctx, 'full');
    ctx.App.performUndo();
  }],
  'the feature image set': [pictured(), function (ctx) {
    openImage(ctx);
    click(ctx, byId(ctx, 'imgSetFeatureBtn'));
  }],
  'the feature image cleared': [pictured({ featureImageRef: 'wo-img://img1' }), function (ctx) {
    openImage(ctx);
    click(ctx, byId(ctx, 'imgSetFeatureBtn'));
  }],
  'a picture removed from among words, and one that was its paragraph': [pictured(), function (ctx) {
    openImage(ctx, 0);
    click(ctx, byId(ctx, 'imgDeleteBtn'));
    openImage(ctx, 0);
    click(ctx, byId(ctx, 'imgDeleteBtn'));
  }],
  'the picture card closed, then typed into': [pictured(), function (ctx) {
    openImage(ctx);
    click(ctx, byId(ctx, 'imgCloseBtn'));
    caption(ctx, 'Nothing');
    width(ctx, 'wide');
  }],
  'a finished draft takes no caption, width or removal': [pictured({ finished: true }), function (ctx) {
    openImage(ctx);
    caption(ctx, 'Changed');
    width(ctx, 'wide');
    click(ctx, byId(ctx, 'imgDeleteBtn'));
  }],
  'an equation edited and made display, from the button': [plain(), function (ctx) {
    openMath(ctx, 1);
    tex(ctx, '  c^2  ', true);
    click(ctx, byId(ctx, 'mathApplyBtn'));
  }],
  'an equation edited with Ctrl+Enter': [plain(), function (ctx) {
    openMath(ctx, 0);
    tex(ctx, 'x', false);
    byId(ctx, 'mathInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  }],
  'an equation removed': [plain(), function (ctx) {
    openMath(ctx, 0);
    click(ctx, byId(ctx, 'mathDeleteBtn'));
  }],
  'the equation card closed, then applied': [plain(), function (ctx) {
    openMath(ctx, 0);
    click(ctx, byId(ctx, 'mathCloseBtn'));
    click(ctx, byId(ctx, 'mathApplyBtn'));
  }],
  'an equation put at the end of a paragraph': [plain(), function (ctx) {
    ctx.App.insertOrWrapMathSelection('b1');
  }],
  'an equation from the menu, in an empty paragraph': [plain(), function (ctx) {
    ctx.App.getState().activeBlockId = 'b2';
    click(ctx, byId(ctx, 'insertMathBtn'));
  }],
  'an equation asked for in a table, put after it': [prose(), function (ctx) {
    ctx.App.insertOrWrapMathSelection('b1');
  }],
  'selected words made an equation': [plain(), function (ctx) {
    ctx.App.insertOrWrapMathSelection('b0', selectWords(ctx, 'b0', 0, 4));
  }],
  'the draft typography formatted': [prose(), function (ctx) {
    click(ctx, byId(ctx, 'menuFormatTypography'));
  }],
  'typography formatted twice, from Settings': [prose(), function (ctx) {
    click(ctx, byId(ctx, 'formatDraftTypographyBtn'));
    click(ctx, byId(ctx, 'formatDraftTypographyBtn'));
  }],
  'two hyphens typed become a dash': [prose(), function (ctx) { typeAt(ctx, 'b2', 'Wait--'); }],
  'an en dash and a hyphen typed become an em dash': [prose(), function (ctx) { typeAt(ctx, 'b2', 'Wait\u2013-'); }],
  'three hyphens typed become a dash': [prose(), function (ctx) { typeAt(ctx, 'b2', 'Wait---'); }],
  'three dots typed become an ellipsis': [prose(), function (ctx) { typeAt(ctx, 'b2', 'Wait...'); }],
  'quotes typed are curled': [prose(), function (ctx) {
    typeAt(ctx, 'b2', '"');
    typeAt(ctx, 'b0', 'He said "');
  }],
  'an apostrophe typed is curled': [prose(), function (ctx) { typeAt(ctx, 'b2', "don'"); }],
  'typed in code, maths, an address or a rule, nothing is changed': [prose(), function (ctx) {
    typeAt(ctx, 'b2', '`a --');
    typeAt(ctx, 'b0', '$$ a --');
  }],
  'typed after an address, a picture link or as a rule, nothing is changed': [prose(), function (ctx) {
    typeAt(ctx, 'b2', 'https://a.test/x--');
    typeAt(ctx, 'b0', '![a](b--');
  }],
  'with smart typography off, nothing is changed': [prose(), function (ctx) { typeAt(ctx, 'b2', 'Wait--'); }, { smartTypography: false }]
};

var STORED = require('./fixtures/media-stored.json');

Object.keys(CASES).forEach(function (name) {
  test('stored byte for byte: ' + name, async function () {
    var got = await run(CASES[name][0], CASES[name][1], CASES[name][2]);
    if (process.env.PIN) require('node:fs').appendFileSync(process.env.PIN, JSON.stringify([name, got]) + '\n');
    else assert.equal(got, STORED[name]);
  });
});
