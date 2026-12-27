'use strict';

// The paragraph's menu and the ghosted words' popover (stream #188, app-split step 6 part 31:
// src/paragraph-menu-ui.js), where the seeds of tests/selection-stored.e2e.test.js, which pin them, don't reach:
// marks that meet once the ghost between them is gone, a paragraph with two or three takes, and the draft's only one.
var test = require('node:test');
var assert = require('node:assert/strict');
var pin = require('./helpers/editing-pin.js');

function put(ctx, takes) {
  pin.show(ctx, { blocks: takes.map(function (variants, i) { return { id: 'b' + i, type: 'p', variants: variants, activeVariant: 0 }; }), meta: {} }, 1, false);
}

function shown(ctx, id) { return !pin.byId(ctx, id).classList.contains('wo-hidden'); }
function first(ctx) { return ctx.App.getDoc().blocks[0]; }

async function ghost(ctx, text, button) {
  put(ctx, [[text]]);
  pin.page(ctx).querySelector('.wo-ghost').click();
  pin.byId(ctx, button).click();
  await pin.settled();
  return first(ctx).variants[0];
}

async function menu(ctx, takes, button) {
  put(ctx, [takes]);
  // With Shift: without it, the handle of a paragraph with takes opens those.
  pin.page(ctx).querySelector('.wo-gutter-btn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, shiftKey: true }));
  pin.byId(ctx, button).click();
  await pin.settled();
  return JSON.parse(JSON.stringify(first(ctx))); // the page's arrays are of its own kind
}

test('the words on each side of a ghost meet as one run when it goes, and as it comes back', async function () {
  var ctx = await pin.open();
  assert.equal(await ghost(ctx, 'One {~~two~~} three.', 'ghostDeleteBtn'), 'One three.');
  assert.equal(await ghost(ctx, '~~One ~~{~~two~~}~~ three~~', 'ghostDeleteBtn'), '~~One three~~');
  assert.equal(await ghost(ctx, '**One**{~~**two**~~}.', 'ghostRestoreBtn'), '**Onetwo**.');
  await pin.close(ctx);
});

test('a ghost clicked with the paragraph\'s menu open closes the menu', async function () {
  var ctx = await pin.open();
  put(ctx, [['One {~~two~~} three.']]);
  pin.page(ctx).querySelector('.wo-gutter-btn').click();
  assert.equal(shown(ctx, 'blockMenu'), true);
  pin.page(ctx).querySelector('.wo-ghost').click();
  assert.deepEqual([shown(ctx, 'blockMenu'), shown(ctx, 'ghostPopover')], [false, true]);
  await pin.close(ctx);
});

test('two takes are enough for the menu to flip, settle and stash; flipping goes on to the next', async function () {
  var ctx = await pin.open();
  assert.equal((await menu(ctx, ['One.', 'Two.', 'Three.'], 'blkFlipAltBtn')).activeVariant, 1);
  assert.deepEqual((await menu(ctx, ['One.', 'Two.'], 'blkSettleAltBtn')).variants, ['One.']);
  assert.equal(ctx.App.getDoc().overflow.length, 0);
  assert.deepEqual((await menu(ctx, ['One.', 'Two.'], 'blkStashUnusedBtn')).variants, ['One.']);
  assert.deepEqual(Array.from(ctx.App.getDoc().overflow, function (card) { return card.text; }), ['Two.']);
  await pin.close(ctx);
});

test('the draft\'s only paragraph, deleted from its menu, leaves an empty one', async function () {
  var ctx = await pin.open();
  assert.deepEqual((await menu(ctx, ['One.'], 'blkDeleteBtn')).variants, ['']);
  assert.equal(ctx.App.getDoc().blocks.length, 1);
  await pin.close(ctx);
});

test('a paragraph or a ghost gone from the draft while its menu or popover is open, as another window can take it: the buttons do nothing', async function () {
  var ctx = await pin.open();
  function draft() { return JSON.stringify([ctx.App.getDoc().blocks, ctx.App.getDoc().overflow, ctx.state.undoStack.length]); }
  function presses(node, buttons) {
    var was = draft();
    node.click();
    buttons.forEach(function (id) { pin.byId(ctx, id).click(); });
    assert.equal(draft(), was);
  }
  var GHOST = ['ghostRestoreBtn', 'ghostToOverflowBtn', 'ghostDeleteBtn'];

  put(ctx, [['One {~~two~~} three.'], ['Four.']]);
  var words = pin.page(ctx).querySelector('.wo-ghost');
  var handle = pin.page(ctx).querySelector('.wo-gutter-btn');
  words.click();
  first(ctx).variants[0] = 'One three.';
  GHOST.forEach(function (id) { presses(pin.byId(ctx, id), []); });
  presses(words, GHOST); // clicked again, the page not drawn again yet

  handle.click();
  ctx.App.getDoc().blocks.shift();
  presses(pin.byId(ctx, 'blkDeleteBtn'), []);
  presses(handle, ['blkDeleteBtn']);
  assert.equal(shown(ctx, 'blockMenu'), false);
  presses(words, GHOST);
  await pin.close(ctx);
});
