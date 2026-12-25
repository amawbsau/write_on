'use strict';

// Sending a paragraph to Overflow takes its other takes and ghosted text with it (stream #188,
// sweep-whole; ADR 0075), in jsdom: from the block menu, the right-click menu, the selection toolbar
// and the keys alike; Use gives it back as it was, and Undo the draft exactly; the card says quietly
// that it holds more; Edit, Copy, a drag, Delete, Source and a reopened file keep it whole.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

/** These blocks ([type, takes, fields]) as the draft, with nothing to undo; Overflow holds `overflow`. */
function put(ctx, blocks, overflow) {
  var doc = ctx.App.getDoc();
  doc.blocks = blocks.map(function (b, i) { return Object.assign(ctx.win.WriteOnCore.createBlock(b[0], b[1]), { id: 'b' + i }, b[2]); });
  doc.overflow = overflow || [];
  ctx.App.getState().undoStack.length = 0;
  ctx.App.switchDraft(doc.id);
}

/** The app in Edits with these blocks, and Overflow open. */
function open(blocks, overflow) {
  var ctx = appDom.open();
  ctx.App.createNewDraft();
  ctx.App.getState().settings.viewMode = 'edits';
  put(ctx, blocks, overflow);
  ctx.App.toggleOverflowDrawer(true);
  return ctx;
}

async function withApp(blocks, run, overflow) {
  var ctx = open(blocks, overflow);
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

/** The draft's paragraphs, less their ids: the page's own objects, as plain ones. */
function facts(ctx, all) {
  return JSON.parse(JSON.stringify(ctx.App.getDoc().blocks)).filter(function (b) { return all || b.variants.join(''); })
    .map(function (b) { delete b.id; return b; });
}

/** The draft's words, cards and meta: what Undo must restore exactly. */
function whole(ctx) {
  var doc = ctx.App.getDoc();
  return JSON.stringify([doc.title, doc.blocks, doc.overflow]);
}

function cardTexts(ctx) {
  return Array.from(ctx.App.getDoc().overflow, function (c) { return c.text; });
}

function editableOf(ctx, i) {
  return ctx.doc.querySelector('.wo-block[data-block-id="b' + i + '"] .wo-editable');
}

function select(ctx, from, fromAt, to, toAt) {
  var range = ctx.doc.createRange();
  range.setStart(from, fromAt);
  range.setEnd(to, toAt);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function selectAll(ctx, i) {
  var ed = editableOf(ctx, i);
  select(ctx, ed, 0, ed, ed.childNodes.length);
}

function firstText(ctx, node) {
  return ctx.doc.createTreeWalker(node, ctx.win.NodeFilter.SHOW_TEXT).nextNode();
}

function click(ctx, id) {
  ctx.doc.getElementById(id).click();
}

function card(ctx) {
  return ctx.doc.querySelector('#overflowList .wo-card');
}

function cardButton(ctx, label) {
  return Array.prototype.filter.call(card(ctx).querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

function rightClick(ctx, i) {
  editableOf(ctx, i).dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 9, clientY: 9 }));
}

function sweepKeys(ctx) {
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'O', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
}

var RICH = ['p', ['First take.', 'The {old || >new} boat{~~ of wood~~}.', 'A {#k:third || last}.'], { activeVariant: 1 }];
var RICH_CARD = '<!-- kept whole -->\n:::alt [2]\nFirst take.\n---\nThe {old || >new} boat{~~ of wood~~}.\n---\nA {#k:third || last}.\n:::';

test('the block menu, the right-click menu, the selection toolbar and the keys all send the paragraph whole', async function () {
  var ways = {
    'the block menu': function (ctx) {
      ctx.doc.querySelector('.wo-block[data-block-id="b1"] .wo-gutter-btn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, shiftKey: true }));
      click(ctx, 'blkSweepOverflowBtn');
    },
    'the right-click menu': function (ctx) { rightClick(ctx, 1); click(ctx, 'ctxOverflowBtn'); },
    'the right-click menu on the selected paragraph': function (ctx) { selectAll(ctx, 1); rightClick(ctx, 1); click(ctx, 'ctxOverflowBtn'); },
    'the selection toolbar': function (ctx) { selectAll(ctx, 1); click(ctx, 'selOverflowBtn'); },
    'the keys': function (ctx) { ctx.App.getState().activeBlockId = 'b1'; sweepKeys(ctx); },
    'the keys, on the selected paragraph': function (ctx) { selectAll(ctx, 1); sweepKeys(ctx); }
  };
  await withApp([['p', ['Words.']]], async function (ctx) {
    Object.keys(ways).forEach(function (way) {
      put(ctx, [['p', ['Before.']], RICH, ['p', ['After.']]]);
      var before = whole(ctx);
      var words = facts(ctx);
      ways[way](ctx);
      assert.deepEqual(cardTexts(ctx), [RICH_CARD], way);
      assert.deepEqual(facts(ctx), [words[0], words[2]], way + ': off the page');
      ctx.App.performUndo();
      assert.equal(whole(ctx), before, way + ': Undo restores the draft');
    });
  });
});

test('Use gives back every kind of block as it was, and Undo takes that back', async function () {
  var kinds = [
    RICH, ['h2', ['A heading', 'Another']], ['quote', ['\u201CSaid.\u201D', 'Told.']], ['ul', ['An item {~~gone~~}'], { indent: 1 }],
    ['ol', ['Third'], { start: 3 }], ['code', ['{a || b}\n\n  x'], { lang: 'js' }], ['table', ['| a | b |\n|---|---|\n| {c || >d} | e |']],
    ['p', ['Wide.'], { fullwidth: true }], ['p', ['Faded.'], { ghosted: true }], ['hr', ['---']], ['p', ['Plain.']], ['p', ['1986. A year.']]
  ];
  await withApp([['p', ['Words.']]], async function (ctx) {
    kinds.forEach(function (kind) {
      put(ctx, [['p', ['Before.']], kind, ['p', ['After.']]]);
      var words = facts(ctx);
      ctx.App.sweepBlockToOverflow('b1');
      var swept = whole(ctx);
      ctx.App.getState().activeBlockId = 'b0';
      cardButton(ctx, 'Use').click();
      assert.deepEqual(facts(ctx), words);
      assert.deepEqual(cardTexts(ctx), []);
      ctx.App.performUndo();
      assert.equal(whole(ctx), swept, 'Undo after Use: the card is back');
    });
  });
});

test('several paragraphs: whole ones whole, and the part of one that was selected', async function () {
  await withApp([['p', ['Keep this. {a || >b} moves.', 'Stays.']], RICH, ['p', ['Faded.'], { ghosted: true }], ['p', ['{~~x~~} goes. This stays.']]], async function (ctx) {
    var before = whole(ctx);
    var last = editableOf(ctx, 3);
    select(ctx, firstText(ctx, editableOf(ctx, 0)), 'Keep this. '.length, last.lastChild, ' goes.'.length);
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx).map(function (b) { return b.variants; }), [['Keep this.', 'Stays.'], ['This stays.']]);
    ctx.App.getState().activeBlockId = 'b0';
    cardButton(ctx, 'Use').click();
    assert.deepEqual(facts(ctx).slice(1, 5).map(function (b) { return [b.variants, b.activeVariant, b.ghosted]; }),
      [[['{a || >b} moves.'], 0, false], [RICH[1], 1, false], [['Faded.'], 0, true], [['{~~x~~} goes.'], 0, false]]);
    ctx.App.performUndo();
    ctx.App.performUndo();
    assert.equal(whole(ctx), before);
  });
});

test('a list chosen by its paragraphs comes back as the list, and the only paragraph leaves an empty page', async function () {
  await withApp([['ul', ['One', 'Uno']], ['ul', ['Two']], ['ul', ['Three']]], async function (ctx) {
    var words = facts(ctx);
    ctx.App.setMultiBlockSelection('b0', 'b2');
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx, true).map(function (b) { return b.variants; }), [['']]);
    assert.equal(card(ctx).querySelector('.wo-card-text').textContent, '- One\n- Two\n- Three');
    cardButton(ctx, 'Use').click();
    assert.deepEqual(facts(ctx), words);
  });
});

test('part of a paragraph keeps the take the selection reaches into, once', async function () {
  await withApp([['p', ['We {row || >sail} home{~~ at last~~} now.', 'Other.']]], async function (ctx) {
    var ed = editableOf(ctx, 0);
    var take = firstText(ctx, ed.querySelector('.wo-alt-label'));
    select(ctx, take, 2, ed.lastChild, 0);
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx).map(function (b) { return b.variants; }), [['We now.', 'Other.']]);
    assert.deepEqual(cardTexts(ctx), ['<!-- kept whole -->\n{row || >sail} home{~~ at last~~}']);
    assert.equal(card(ctx).querySelector('.wo-card-more').textContent, 'With 1 other take and ghosted text');
  });
});

test('across paragraphs, a take the selection starts inside goes once, and is not left on the page', async function () {
  await withApp([['p', ['We {row || >sail}']], ['p', ['home now.']]], async function (ctx) {
    select(ctx, firstText(ctx, editableOf(ctx, 0).querySelector('.wo-alt-label')), 2, firstText(ctx, editableOf(ctx, 1)), 4);
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx).map(function (b) { return b.variants[0]; }), ['We', 'now.']);
    assert.match(cardTexts(ctx)[0], /^<!-- kept whole -->\n\{row \|\| >sail\}\n\nhome$/);
  });
});

test('a selection in a paragraph that has gone from the draft sweeps nothing', async function () {
  await withApp([['p', ['One.']], ['p', ['Two.']]], async function (ctx) {
    selectAll(ctx, 0);
    ctx.App.getState().selectionState.startBlockId = 'gone';
    var before = whole(ctx);
    click(ctx, 'selOverflowBtn');
    assert.equal(whole(ctx), before);
  });
});

test('code: part of it goes and stays as code', async function () {
  await withApp([['p', ['Before.']], ['code', ['a  b\n{c || d}'], { lang: 'js' }]], async function (ctx) {
    select(ctx, firstText(ctx, editableOf(ctx, 0)), 0, firstText(ctx, editableOf(ctx, 1)), 4);
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx).map(function (b) { return [b.type, b.variants[0]]; }), [['code', '\n{c || d}']]);
    cardButton(ctx, 'Use').click();
    assert.deepEqual(facts(ctx).slice(1).map(function (b) { return [b.type, b.variants[0], b.lang]; }), [['p', 'Before.', undefined], ['code', 'a  b', 'js']]);
  });
});

test('in Write, where ghosted text is out of sight, a paragraph with only that left goes whole', async function () {
  await withApp([['p', ['{~~Hidden.~~} Seen.']], ['p', ['After.']]], async function (ctx) {
    ctx.App.getState().settings.viewMode = 'write';
    var ed = editableOf(ctx, 0);
    select(ctx, ed.lastChild, 0, ed.lastChild, ed.lastChild.nodeValue.length);
    click(ctx, 'selOverflowBtn');
    assert.deepEqual(facts(ctx).map(function (b) { return b.variants[0]; }), ['After.']);
    assert.deepEqual(cardTexts(ctx), ['<!-- kept whole -->\n{~~Hidden.~~} Seen.']);
  });
});

test('the card shows the words that were showing and a quiet line; Copy and a drag give plain words', async function () {
  await withApp([RICH, ['p', ['After.']]], async function (ctx) {
    var copied = [];
    Object.defineProperty(ctx.win.navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { copied.push(t); return Promise.resolve(); } } });
    ctx.App.sweepBlockToOverflow('b0');
    assert.equal(card(ctx).querySelector('.wo-card-text').textContent, 'The new boat.');
    assert.equal(card(ctx).querySelector('.wo-card-more').textContent, 'With 3 other takes and ghosted text');
    cardButton(ctx, 'Copy').click();
    assert.deepEqual(copied, ['The new boat.']);
    var drag = new ctx.win.Event('dragstart', { bubbles: true });
    var given = {};
    drag.dataTransfer = { setData: function (kind, words) { given[kind] = words; } };
    card(ctx).dispatchEvent(drag);
    assert.equal(given['text/plain'], 'The new boat.');
    card(ctx).dispatchEvent(new ctx.win.Event('dragend'));
  });
});

test('a drag into the page puts the whole paragraph there', async function () {
  await withApp([RICH, ['p', ['After.']]], async function (ctx) {
    var words = facts(ctx);
    ctx.App.sweepBlockToOverflow('b0');
    card(ctx).dispatchEvent(new ctx.win.Event('dragstart', { bubbles: true }));
    var target = ctx.doc.querySelector('.wo-block[data-block-id="b1"]');
    target.dispatchEvent(new ctx.win.Event('drop', { bubbles: true, cancelable: true }));
    assert.deepEqual(facts(ctx), [words[1], words[0]]);
  });
});

test('Edit shows what the card holds, keeps it when nothing is changed, and keeps a change', async function () {
  await withApp([RICH, ['p', ['After.']]], async function (ctx) {
    ctx.App.sweepBlockToOverflow('b0');
    cardButton(ctx, 'Edit').click();
    var box = card(ctx).querySelector('.wo-card-editor');
    assert.equal(box.value, RICH_CARD.replace('<!-- kept whole -->\n', ''));
    box.blur();
    assert.deepEqual(cardTexts(ctx), [RICH_CARD]);
    cardButton(ctx, 'Edit').click();
    box = card(ctx).querySelector('.wo-card-editor');
    box.value = box.value.replace('boat', 'ship');
    box.blur();
    assert.deepEqual(cardTexts(ctx), [RICH_CARD.replace('boat', 'ship')]);
    assert.equal(card(ctx).querySelector('.wo-card-text').textContent, 'The new ship.');
  });
});

test('Delete and Restore, Source and a reopened file keep the card whole', async function () {
  await withApp([RICH, ['p', ['After.']]], async function (ctx) {
    ctx.App.sweepBlockToOverflow('b0');
    cardButton(ctx, 'Delete').click();
    var row = ctx.doc.querySelector('#overflowDeleted .wo-deleted-card');
    assert.equal(row.querySelector('.wo-deleted-card-text').textContent, 'The new boat.');
    assert.ok(row.querySelector('[aria-label="Restore card: The new boat."]'));
    row.querySelector('button').click();
    assert.deepEqual(cardTexts(ctx), [RICH_CARD]);
    click(ctx, 'sourceToggleBtn');
    assert.ok(ctx.doc.getElementById('sourceTextarea').value.includes('\n' + RICH_CARD + '\n'));
    click(ctx, 'applySourceBtn');
    assert.deepEqual(cardTexts(ctx), [RICH_CARD]);
    cardButton(ctx, 'Use').click();
    assert.deepEqual(facts(ctx).filter(function (b) { return b.variants.length === 3; }).map(function (b) { return [b.variants, b.activeVariant]; }), [[RICH[1], 1]]);
  });
});

test('a card that was there before is shown, edited, copied and used as it was', async function () {
  var old = ['{a || >b} {~~c~~}', 'One.\n\nTwo | three', ':::alt [2]\na\n---\nb\n:::', '## Head'];
  await withApp([['p', ['Words.']]], async function (ctx) {
    var shown = ['b c', 'One.\n\nTwo | three', ':::alt [2]\na\n---\nb\n:::', '## Head'];
    var used = [['p', '{a || >b} {~~c~~}'], ['p', 'One.\n\nTwo | three'], ['p', ':::alt [2]\na\n---\nb\n:::'], ['h2', 'Head']];
    old.forEach(function (text, i) {
      assert.equal(card(ctx).querySelector('.wo-card-text').textContent, shown[i]);
      assert.equal(card(ctx).querySelector('.wo-card-more'), null);
      cardButton(ctx, 'Edit').click();
      assert.equal(card(ctx).querySelector('.wo-card-editor').value, text);
      card(ctx).querySelector('.wo-card-editor').blur();
      assert.equal(cardTexts(ctx)[0], text);
      cardButton(ctx, 'Use').click();
    });
    assert.deepEqual(facts(ctx).slice(1).map(function (b) { return [b.type, b.variants[0]]; }).sort(), used.sort());
  }, old.map(function (text, i) { return { id: 'o' + i, text: text, createdAt: i }; }));
});

test('the starter reads a whole card by its words', async function () {
  await withApp([['p', ['Page.']], ['p', ['The quay smelt of diesel and rope and nobody waited for the boats.', 'Other.']]], async function (ctx) {
    ctx.App.sweepBlockToOverflow('b1');
    ctx.App.getState().settings.starter = true;
    ctx.App.getState().docs.splice(0, Infinity, ctx.App.getDoc());
    assert.match(cardTexts(ctx)[0], /kept whole/);
    ctx.win.Math.random = function () { return 0.1; };
    click(ctx, 'starterBtn');
    var dealt = Array.from(ctx.doc.querySelectorAll('.wo-starter-card'), function (c) { return c.textContent; }).join('\n');
    assert.match(dealt, /The quay smelt/);
    assert.doesNotMatch(dealt, /kept whole|:::|Other\./);
  });
});
