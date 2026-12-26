'use strict';

// The guards of the image, equation and typography part (stream #188, app-split step 6 part 18:
// src/media-ui.js): what it does when a picture or an equation is not there to be changed.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft(blocks) { return { id: 'doc-a', title: 'Harbour', updatedAt: 2, overflow: [], meta: {}, blocks: blocks }; }

async function withApp(blocks, act) {
  var ctx = appDom.open({ drafts: [draft(blocks)] });
  try {
    await appDom.settle(ctx);
    await act(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function activeDoc(ctx) { var s = ctx.App.getState(); return s.docs.filter(function (d) { return d.id === s.activeDocId; })[0]; }

function words(ctx) { return Array.from(activeDoc(ctx).blocks, function (b) { return b.variants[b.activeVariant]; }); }

function click(ctx, node) { node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true })); }

function paragraph(ctx, id) { return ctx.doc.querySelector('.wo-block[data-block-id="' + id + '"] .wo-editable'); }

function caption(ctx, text) {
  byId(ctx, 'imgCaptionInput').value = text;
  byId(ctx, 'imgCaptionInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function type(ctx, id, text) {
  var editable = paragraph(ctx, id);
  editable.focus();
  editable.textContent = text;
  ctx.win.getSelection().collapse(editable.firstChild, text.length);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

test('a backslash keeps the character after it from opening code or maths', async function () {
  await withApp([block('b0', 'p', '')], function (ctx) {
    type(ctx, 'b0', 'a \\` b --');
    assert.equal(words(ctx)[0].slice(-1), '\u2013');
    type(ctx, 'b0', '$a$ and $$b$$ then --');
    assert.equal(words(ctx)[0].slice(-1), '\u2013');
  });
});

test('a picture from an address is captioned and removed, and has no width to keep', async function () {
  await withApp([block('b0', 'p', 'See ![](https://a.test/p.png) here.')], function (ctx) {
    click(ctx, ctx.doc.querySelector('.wo-inline-image'));
    assert.equal(byId(ctx, 'imgCaptionInput').value, '');
    click(ctx, ctx.doc.querySelector('.js-img-width[data-width="wide"]'));
    assert.deepEqual(words(ctx), ['See ![](https://a.test/p.png) here.']);
    caption(ctx, 'Far off');
    assert.deepEqual(words(ctx), ['See ![Far off](https://a.test/p.png) here.']);
    assert.deepEqual(Object.keys(activeDoc(ctx).meta.images), []);
  });
});

test('a card whose picture has gone from the words changes nothing', async function () {
  await withApp([block('b0', 'p', '![a](wo-img://gone)')], function (ctx) {
    click(ctx, ctx.doc.querySelector('.wo-inline-image'));
    click(ctx, ctx.doc.querySelector('.js-img-width[data-width="wide"]'));
    activeDoc(ctx).blocks[0].variants[0] = '';
    caption(ctx, 'x');
    ctx.App.getState().imageTarget.blockId = 'nowhere';
    caption(ctx, 'y');
    assert.deepEqual(words(ctx), ['']);
  });
});

test('a card with nothing chosen does nothing', async function () {
  await withApp([block('b0', 'p', 'Plain.')], function (ctx) {
    ctx.App.openImagePopover('b0', null);
    ctx.App.openMathPopover('b0', null);
    ['imgSetFeatureBtn', 'imgDeleteBtn', 'mathApplyBtn'].forEach(function (id) { click(ctx, byId(ctx, id)); });
    assert.deepEqual(words(ctx), ['Plain.']);
    assert.equal(activeDoc(ctx).meta.featureImageRef, undefined);
  });
});

test('a picture with no name, and none at all', async function () {
  await withApp([block('b0', 'p', '')], function (ctx) {
    ctx.App.getState().activeBlockId = null;
    assert.equal(ctx.App.insertImageDataUri('', 'a.png', 'a'), null);
    var made = ctx.App.insertImageDataUri('data:image/png;base64,eA==');
    var images = activeDoc(ctx).meta.images;
    assert.deepEqual([images[made.id].filename, images[made.id].alt], ['image.png', '']);
    assert.equal(words(ctx)[1], '![](' + made.ref + ')');
  });
});

test('the equation editor previews nothing for no LaTeX, and only Ctrl or Cmd+Enter applies', async function () {
  await withApp([block('b0', 'p', 'So $$x$$ is.')], function (ctx) {
    click(ctx, ctx.doc.querySelector('.wo-math'));
    var input = byId(ctx, 'mathInput');
    input.value = '  ';
    input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    assert.match(byId(ctx, 'mathPreviewBox').textContent, /Type LaTeX to preview/);
    input.value = 'y';
    input.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.deepEqual(words(ctx), ['So $$x$$ is.']);
    input.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    assert.deepEqual(words(ctx), ['So $$y$$ is.']);
  });
});

test('an equation that has gone from the words is not written back', async function () {
  await withApp([block('b0', 'p', 'So $x$ is.')], function (ctx) {
    click(ctx, ctx.doc.querySelector('.wo-math'));
    activeDoc(ctx).blocks[0].variants[0] = 'So it is.';
    click(ctx, byId(ctx, 'mathApplyBtn'));
    ctx.App.getState().mathTarget.blockId = 'nowhere';
    click(ctx, byId(ctx, 'mathDeleteBtn'));
    assert.deepEqual(words(ctx), ['So it is.']);
  });
});

test('without KaTeX or smart typography the source is shown and the draft left alone', async function () {
  await withApp([block('b0', 'p', 'He said "go" $x$')], function (ctx) {
    ctx.win.WriteOnPublish.renderLatex = null;
    ctx.win.WriteOnPublish.applySmartTypography = null;
    click(ctx, ctx.doc.querySelector('.wo-math') || paragraph(ctx, 'b0'));
    ctx.App.openMathPopover('b0', ctx.doc.querySelector('.wo-math'));
    assert.equal(byId(ctx, 'mathPreviewBox').textContent, 'x');
    assert.equal(ctx.App.formatDocumentTypography(), 0);
    assert.deepEqual(words(ctx), ['He said "go" $x$']);
  });
});

test('words that are only dollar signs become the sample equation', async function () {
  await withApp([block('b0', 'p', 'a $$ b')], function (ctx) {
    var editable = paragraph(ctx, 'b0');
    var range = ctx.doc.createRange();
    range.selectNodeContents(editable);
    editable.textContent = '$$';
    range.selectNodeContents(editable);
    ctx.App.insertOrWrapMathSelection('b0', { blockId: 'b0', editable: editable, range: range, text: '$$' });
    assert.deepEqual(words(ctx), ['$E = mc^2$']);
  });
});

function drop(ctx, id, files) {
  var ev = new ctx.win.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { files: files } });
  paragraph(ctx, id).dispatchEvent(ev);
}

test('a picture that reads as nothing is not put in', async function () {
  await withApp([block('b0', 'p', '')], async function (ctx) {
    ctx.win.FileReader.prototype.readAsDataURL = function () { Object.defineProperty(this, 'result', { value: null }); this.onload(); };
    drop(ctx, 'b0', [new ctx.win.File(['x'], 'a.png', { type: 'image/png' })]);
    await appDom.settle(ctx);
    assert.deepEqual(words(ctx), ['']);
  });
});

test('a picture card for a span with nothing on it, and an equation in a paragraph not on the page', async function () {
  await withApp([block('b0', 'p', 'So $x$ is.')], function (ctx) {
    var bare = ctx.doc.createElement('span');
    ctx.App.openImagePopover('b0', bare);
    assert.equal(byId(ctx, 'imgCaptionInput').value, '');
    assert.equal(ctx.doc.querySelector('.js-img-width.is-current').getAttribute('data-width'), 'regular');
    ctx.App.openMathPopover('nowhere', bare);
    assert.equal(byId(ctx, 'mathInput').value, '');
  });
});
