'use strict';

// Where the caret goes once the takes list closes (src/takes-caret-ui.js; fq-34, stream #188), in jsdom: the rule's
// parts and every case in which the caret is left as it is. That a letter typed there is stored there, by every way
// of opening and closing, is in Chromium (tests/caret-after-takes.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var TAKE = 'The {old || >new} boat came.';

function block(id, md, type) { return { id: id, type: type || 'p', variants: Array.isArray(md) ? md : [md], activeVariant: 0 }; }

async function using(md, run, more) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [{ id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: [block('b0', 'Before it.'), Object.assign(block('b1', md), more), block('b2', 'After it.')] }]
  });
  ctx.state = ctx.App.getState();
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function text(ctx, id) { return ctx.doc.querySelector('.wo-editable[data-block-id="' + (id || 'b1') + '"]'); }

function press(ctx, node) {
  node.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  node.click();
}

function openTake(ctx, n) { press(ctx, text(ctx).querySelectorAll('.wo-alt')[n || 0]); }

/** What the observer of the list does comes in a microtask. */
function settled() { return new Promise(function (done) { setTimeout(done, 0); }); }

async function close(ctx, id) {
  var button = byId(ctx, id || 'altCloseBtn');
  button.focus();
  press(ctx, button);
  await settled();
}

async function escape(ctx) {
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settled();
}

/** The caret as the words that show before it and after it in the paragraph that has the focus, `|` for it; '' when there is none. */
function caret(ctx, id) {
  var box = text(ctx, id);
  var sel = ctx.win.getSelection();
  if (ctx.doc.activeElement !== box || !sel.rangeCount || !box.contains(sel.focusNode)) return '';
  var before = ctx.doc.createRange();
  before.setStart(box, 0);
  before.setEnd(sel.focusNode, sel.focusOffset);
  var after = ctx.doc.createRange();
  after.setStart(sel.focusNode, sel.focusOffset);
  after.setEnd(box, box.childNodes.length);
  return (before.toString() + '|' + after.toString()).replace(/[\u200B\u2060]/g, '');
}

function putCaret(ctx, node, at) {
  node.parentElement.closest('.wo-editable').focus();
  ctx.win.getSelection().collapse(node, at);
}

test('closed by × or Esc, the caret is straight after the take; by Keep, after its words, whatever stands beside them', async function () {
  var CASES = [
    [TAKE, 0, 'The new| boat came.', 'The new| boat came.'],
    ['Boats came {early || >late}', 0, 'Boats came late|', 'Boats came late|'],
    ['The {old || >new}{low || >high} tide.', 0, 'The new|high tide.', 'The new|high tide.'],
    ['The {old || >new} boat and the {old || >new} tide.', 1, 'The new boat and the new| tide.', 'The new boat and the new| tide.'],
    ['The {old || >new} {~~gone~~} boat.', 0, 'The new| gone boat.', 'The new| gone boat.'],
    ['{~~gone~~} { || >new}', 0, 'gone new|', 'gone new|'],
    ['The {**old** || >**new**} boat.', 0, 'The new| boat.', 'The new| boat.'],
    ['The **very **{**old** || >**new**}** boat** came.', 0, 'The very new| boat came.', 'The very new| boat came.'],
    ['One\\\n{old || >new} came.', 0, 'Onenew| came.', 'Onenew| came.']
  ];
  for (var one of CASES) {
    await using(one[0], async function (ctx) {
      openTake(ctx, one[1]);
      await close(ctx);
      assert.equal(caret(ctx), one[2], one[0]);
      openTake(ctx, one[1]);
      await close(ctx, 'altSettleBtn');
      assert.equal(caret(ctx), one[3], one[0] + ', kept');
    });
  }
});

test('words left empty: the caret is where they were, never in the space Write hides with a ghost, and at the start of a paragraph they began', async function () {
  await using('{~~gone~~} {old || }', async function (ctx) {
    openTake(ctx);
    ctx.App.cycleInlineAlt('b1', null, 1);
    await close(ctx, 'altSettleBtn');
    assert.equal(ctx.App.getDoc().blocks[1].variants[0], '{~~gone~~} ');
    assert.equal(ctx.win.getSelection().focusNode.parentElement.closest('.wo-ghost-gap'), null);
    assert.equal(caret(ctx), 'gone |');
  });
  await using('{old || } boats came.', async function (ctx) {
    openTake(ctx);
    ctx.App.cycleInlineAlt('b1', null, 1);
    await close(ctx, 'altSettleBtn');
    assert.equal(caret(ctx), '| boats came.');
  });
});

test('a paragraph\'s list: the caret at its end, or where it was when the list was opened from it', async function () {
  await using(['One take of it.', 'Another take.'], async function (ctx) {
    ctx.App.openBlockAltPopover('b1');
    await close(ctx);
    assert.equal(caret(ctx), 'One take of it.|');
    putCaret(ctx, text(ctx).firstChild, 3);
    ctx.App.openBlockAltPopover('b1');
    byId(ctx, 'altNewInput').focus();
    await escape(ctx);
    assert.equal(caret(ctx), 'One| take of it.', 'opened by a key and looked at, no more');
    ctx.App.openBlockAltPopover('b1');
    ctx.App.cycleBlockAlt('b1', 1);
    byId(ctx, 'altNewInput').focus();
    await escape(ctx);
    assert.equal(caret(ctx), 'Another take.|', 'another take shows: its end');
  });
});

test('a caret the writer has put somewhere since stays there: pressed, moved by a key, or words chosen', async function () {
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    text(ctx, 'b2').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    putCaret(ctx, text(ctx, 'b2').firstChild, 2);
    text(ctx, 'b2').click();
    await settled();
    assert.equal(caret(ctx, 'b2'), 'Af|ter it.');
    openTake(ctx);
    putCaret(ctx, text(ctx).lastChild, 3);
    await escape(ctx);
    assert.equal(caret(ctx), 'The new bo|at came.');
    openTake(ctx);
    text(ctx).focus();
    ctx.win.getSelection().setBaseAndExtent(text(ctx).firstChild, 0, text(ctx).firstChild, 3);
    await escape(ctx);
    assert.equal(ctx.win.getSelection().toString(), 'The');
  });
});

test('a press beside the page is no place for the caret: what the browser made of it goes, what the app makes of it stays', async function () {
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    byId(ctx, 'pageContainer').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    putCaret(ctx, text(ctx, 'b0').firstChild, 0); // as Chromium does for a press in the margin
    byId(ctx, 'pageContainer').click();
    await settled();
    // jsdom lays nothing out, so every press is under the text: the caret goes after the draft (FW-05).
    assert.equal(caret(ctx, 'b2'), 'After it.|');
    openTake(ctx);
    var bar = ctx.doc.querySelector('.wo-topbar');
    bar.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    putCaret(ctx, text(ctx, 'b0').firstChild, 0);
    bar.click();
    await settled();
    assert.equal(caret(ctx), 'The new| boat came.');
  });
});

test('left alone: by touch, with a field, a menu or a dialog in front, in another draft, in Source, and on a finished page', async function () {
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    ctx.state.lastPointerType = 'touch';
    await close(ctx);
    assert.equal(caret(ctx), '', 'by touch');
    openTake(ctx);
    byId(ctx, 'altNewInput').focus();
    await escape(ctx);
    assert.equal(caret(ctx), 'The new| boat came.', 'by a key, though a finger opened it');
    ctx.state.lastPointerType = 'mouse';
    openTake(ctx);
    byId(ctx, 'docTitleInput').focus();
    byId(ctx, 'altPopover').classList.add('wo-hidden');
    await settled();
    assert.equal(ctx.doc.activeElement.id, 'docTitleInput');
    openTake(ctx);
    byId(ctx, 'fileMenuBtn').focus();
    byId(ctx, 'fileMenuBtn').click();
    await settled();
    assert.equal(caret(ctx), '', 'a menu');
    openTake(ctx);
    ctx.App.toggleSourceMode();
    await settled();
    ctx.App.toggleSourceMode();
    assert.equal(caret(ctx), '', 'Source');
  });
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    text(ctx).setAttribute('contenteditable', 'false');
    await close(ctx);
    assert.equal(caret(ctx), '', 'words that can\'t be written in');
  });
});

test('never guessed: the caret is left when the take, its words or the paragraph are no longer what the list left', async function () {
  await using('The {old || >new} boat and the {low || >high} tide.', async function (ctx) {
    openTake(ctx);
    text(ctx).querySelector('.wo-alt').remove();
    await close(ctx);
    assert.equal(caret(ctx), '', 'another take stands at its place');
  });
  await using('The {old || >new} boat and the {low || >high} tide.', async function (ctx) {
    openTake(ctx, 1);
    text(ctx).querySelector('.wo-alt').remove();
    await close(ctx);
    assert.equal(caret(ctx), '', 'none does');
  });
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    byId(ctx, 'altSettleBtn').click();
    ctx.App.getDoc().blocks[1].variants[0] = 'Other words.';
    await settled();
    assert.equal(caret(ctx), '', 'other words are stored');
  });
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    byId(ctx, 'altSettleBtn').click();
    text(ctx).firstChild.nodeValue = 'Other words. ';
    await settled();
    assert.equal(caret(ctx), '', 'other words show');
  });
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    ctx.App.getDoc().blocks.splice(1, 1);
    byId(ctx, 'altPopover').classList.add('wo-hidden');
    await settled();
    assert.equal(caret(ctx), '', 'the paragraph is gone');
  });
  await using(TAKE, async function (ctx) {
    openTake(ctx);
    ctx.App.toggleSpineView(false); // the page drawn afresh
    byId(ctx, 'altPopover').classList.add('wo-hidden');
    await settled();
    assert.equal(caret(ctx), '');
  });
});

test('Ctrl+/ straight after a take opens its list, and wraps nothing; anywhere else it is as it was (ED-01)', async function () {
  await using('The {old || >new}er boat and the {low || >high} tide.', async function (ctx) {
    var box = text(ctx);
    var after = box.querySelector('.wo-alt').nextSibling;
    putCaret(ctx, after, 0);
    ctx.App.runCommand({ run: 'inlineAlt' });
    assert.deepEqual([ctx.state.altTarget.mode, ctx.state.altTarget.domOrder], ['inline', 0]);
    await escape(ctx);
    assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The {old || >new}er boat and the {low || >high} tide.');
    putCaret(ctx, after, 5); // in "boat"
    ctx.App.runCommand({ run: 'inlineAlt' });
    assert.match(ctx.App.getDoc().blocks[1].variants[0], /er \{boat \|\| boat\} and/);
  });
});
