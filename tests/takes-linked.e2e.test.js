'use strict';

// Linked choices once their lists are out of step (stream #188, linked-remove; the owner's decision of
// 26 December 2026): removing a take, or anything else but choosing one, changes what shows in no other
// choice, and choosing one switches only the choices whose lists still match it (Alternatives.linkedPlace).
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

function block(id, take) {
  return { id: id, type: 'p', variants: [take], activeVariant: 0 };
}

async function using(takes, run) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [{
      id: 'doc-a', title: 'Hats', updatedAt: 2, overflow: [], meta: {},
      blocks: takes.map(function (take, i) { return block('b' + i, take); })
    }]
  });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function draft(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0];
}

function raw(ctx, i) {
  return draft(ctx).blocks[i || 0].variants[0];
}

/** What each paragraph shows, in clean Markdown, as every export reads it. */
function showing(ctx) {
  return Array.from(draft(ctx).blocks, function (blk) { return Core.resolveInlineClean(blk.variants[blk.activeVariant]); });
}

function openChoice(ctx, n) {
  ctx.doc.querySelectorAll('.wo-alt')[n || 0].click();
}

function remove(ctx, i) {
  ctx.doc.querySelectorAll('#altOptionsList [title="Remove option"]')[i].click();
}

function choose(ctx, i) {
  ctx.doc.querySelectorAll('#altOptionsList .wo-alt-radio')[i].click();
}

var TWO = ['{#1:He || >She || They} waved.', 'I saw {#1:his || >her || their} hat.'];
var THREE = TWO.concat('It was {#1:his || >hers || theirs}.');

[
  ['before the one showing', 0, '{#1:>She || They}', 'She waved.'],
  ['showing', 1, '{#1:He || >They}', 'They waved.'],
  ['after the one showing', 2, '{#1:He || >She}', 'She waved.']
].forEach(function (c) {
  test('× on the take ' + c[0] + ' changes nothing in two linked choices, and one Undo and Redo go back and forth', async function () {
    await using(THREE, async function (ctx) {
      openChoice(ctx);
      remove(ctx, c[1]);
      var after = c[2].replace(':>', ':') + ' waved.';
      assert.equal(raw(ctx), after);
      assert.deepEqual([raw(ctx, 1), raw(ctx, 2)], THREE.slice(1));
      assert.deepEqual(showing(ctx), [c[3], 'I saw her hat.', 'It was hers.']);
      ctx.App.performUndo();
      assert.deepEqual([raw(ctx, 0), raw(ctx, 1), raw(ctx, 2)], THREE);
      ctx.App.performRedo();
      assert.deepEqual([raw(ctx, 0), raw(ctx, 1), raw(ctx, 2)], [after].concat(THREE.slice(1)));
    });
  });
});

test('× in one of two linked choices in the same paragraph leaves the other as it shows', async function () {
  await using(['{#1:He || >She || They} took {#1:his || >her || their} hat.'], async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    assert.equal(raw(ctx), '{#1:She || They} took {#1:his || >her || their} hat.');
  });
});

test('× in a choice with fewer takes than the others changes nothing in them', async function () {
  await using(['{#1:He || >She} waved.', TWO[1]], async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    assert.deepEqual([raw(ctx, 0), raw(ctx, 1)], ['She waved.', TWO[1]], 'the last but one leaves plain words');
  });
});

test('× in a choice with more takes than the others changes nothing in them', async function () {
  await using(['{#1:He || She || >They} waved.', 'I saw {#1:his || >her} hat.'], async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    assert.deepEqual(showing(ctx), ['They waved.', 'I saw her hat.']);
  });
});

test('after a removal, choosing a take leaves the others until their matching take is removed too', async function () {
  await using(THREE, async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    choose(ctx, 1);
    assert.deepEqual(showing(ctx), ['They waved.', 'I saw her hat.', 'It was hers.']);
    choose(ctx, 0);
    assert.deepEqual(showing(ctx), ['She waved.', 'I saw her hat.', 'It was hers.']);

    openChoice(ctx, 1);
    choose(ctx, 2);
    assert.deepEqual(showing(ctx), ['She waved.', 'I saw their hat.', 'It was theirs.'], 'those still in step switch together');
    choose(ctx, 1);
    remove(ctx, 0);
    openChoice(ctx, 0);
    choose(ctx, 1);
    assert.deepEqual(showing(ctx), ['They waved.', 'I saw their hat.', 'It was hers.'], 'and the first two are in step again');
  });
});

test('after a removal, a name used in several places still switches by its words', async function () {
  await using(['{#1:Ann || >Bea || Cleo} waved.', 'I saw {#1:Ann || >Bea || Cleo}.'], async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    choose(ctx, 1);
    assert.deepEqual(showing(ctx), ['Cleo waved.', 'I saw Cleo.']);
    openChoice(ctx, 1);
    choose(ctx, 0);
    assert.deepEqual(showing(ctx), ['Cleo waved.', 'I saw Ann.'], 'the one without Ann stays');
  });
});

test('the arrows and blind A/B follow the same rule, and A/B shows the others as they will be', async function () {
  await using(['{#1:She || They} took {#1:his || >her || their} hat.'], async function (ctx) {
    openChoice(ctx);
    ctx.App.cycleInlineAlt('b0', ctx.doc.querySelector('.wo-alt').getAttribute('data-alt-id'), 1);
    assert.deepEqual(showing(ctx), ['They took her hat.']);
    ctx.App.startBlindSettle();
    ['blindCardLeft', 'blindCardRight'].forEach(function (id) {
      assert.match(byId(ctx, id).textContent, /took her hat/);
    });
    byId(ctx, 'blindChooseLeftBtn').click();
    assert.match(showing(ctx)[0], /took her hat/);
  });
});

test('editing, adding without showing, clearing suggestions and keeping a take switch no other choice', async function () {
  await using(['{#1:She || They} waved.', TWO[1], 'And {#1:his || >hers}.'], async function (ctx) {
    var others = [raw(ctx, 1), raw(ctx, 2)];
    function same(what) { assert.deepEqual([raw(ctx, 1), raw(ctx, 2)], others, what); }
    openChoice(ctx);
    var field = ctx.doc.querySelector('#altOptionsList .wo-alt-option-input');
    field.value = 'Sheila';
    field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    same('editing');
    ctx.App.appendAltOptions(['We'], false, 'ai');
    same('adding');
    choose(ctx, 1);
    others = [raw(ctx, 1), raw(ctx, 2)];
    ctx.App.clearBotAlternatives();
    assert.equal(raw(ctx), '{#1:Sheila || >They} waved.', 'the take showing still shows');
    same('clearing');
    ctx.App.settleActiveAlt(false);
    assert.equal(raw(ctx), 'They waved.');
    same('keeping');
  });
});

test('keeping a linked take doesn\'t make the choice after it switch the rest', async function () {
  await using(['{#1:She || They} took {#1:his || >her || their} hat.', 'It was {#1:his || hers || >theirs}.'], async function (ctx) {
    openChoice(ctx);
    ctx.App.settleActiveAlt(false);
    assert.deepEqual([raw(ctx, 0), raw(ctx, 1)], ['She took {#1:his || >her || their} hat.', 'It was {#1:his || hers || >theirs}.']);
  });
});

/** Removing Ann's place from the first choice, then choosing in it: the others keep what they show. */
function stillOutOfStep(ctx) {
  assert.deepEqual(showing(ctx), ['She waved.', 'I saw her hat.', 'It was hers.']);
  openChoice(ctx);
  choose(ctx, 1);
  assert.deepEqual(showing(ctx), ['They waved.', 'I saw her hat.', 'It was hers.']);
}

test('what shows after a removal, and the rule, hold through Source', async function () {
  await using(THREE, async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    ctx.App.toggleSourceMode();
    ctx.App.toggleSourceMode();
    stillOutOfStep(ctx);
  });
});

test('and in the draft opened again, from its saved .md or as stored and synced', async function () {
  var stored = '';
  await using(THREE, async function (ctx) {
    openChoice(ctx);
    remove(ctx, 0);
    stored = JSON.stringify(draft(ctx));
  });
  var fromFile = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(JSON.parse(stored)), {});
  [JSON.parse(stored), fromFile].forEach(function (doc) {
    assert.deepEqual(Array.from(doc.blocks, function (b) { return b.variants[0]; }), ['{#1:She || They} waved.'].concat(THREE.slice(1)));
  });
  await using(JSON.parse(stored).blocks.map(function (b) { return b.variants[0]; }), async function (ctx) { stillOutOfStep(ctx); });
  await using(fromFile.blocks.map(function (b) { return b.variants[0]; }), async function (ctx) { stillOutOfStep(ctx); });
});

test('and every export of the words that show is the same after a removal', async function () {
  await using(THREE, async function (ctx) {
    ctx.win.URL.createObjectURL = function () { return 'blob:test-url'; };
    ctx.win.URL.revokeObjectURL = function () {};
    ctx.win.HTMLAnchorElement.prototype.click = function () {};
    async function exported() {
      var files = {};
      for (var id of ['menuExportCleanMd', 'menuExportDocx', 'menuExportLatex', 'menuExportTufteBook', 'menuExportTufteHandout', 'menuExportHtml']) {
        byId(ctx, id).click();
        byId(ctx, 'preflightGoBtn').click(); // the draft has takes still open
        await new Promise(function (r) { setTimeout(r, 20); });
        var made = ctx.App.getLastExport();
        files[made.kind] = Buffer.from(made.data).toString('latin1');
      }
      return files;
    }
    var before = await exported();
    assert.equal(Object.keys(before).length, 6);
    openChoice(ctx);
    remove(ctx, 0);
    assert.deepEqual(await exported(), before);
  });
});
