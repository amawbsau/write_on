'use strict';

// What the app may take away or leave out by itself (stream #188, takes-untouched), in jsdom: only a
// take that is, exactly as stored, a copy of the first. Two takes that read the same but differ in
// bold, a link's address, a note, ghosted text, an inner choice, spacing or a picture are both kept,
// and so is a linked choice, whose link is the writer's.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var LINKED = 'See [this](https://example.com).';

function block(id, takes, active) {
  return { id: id, type: 'p', variants: takes, activeVariant: active || 0 };
}

async function using(blocks, run) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [
      { id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: blocks },
      { id: 'doc-b', title: 'Other', updatedAt: 1, overflow: [], meta: {}, blocks: [block('c0', ['Another draft.'])] }
    ]
  });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function draft(ctx) {
  return ctx.App.getState().docs.filter(function (d) { return d.id === 'doc-a'; })[0];
}

function takes(ctx, i) {
  return Array.from(draft(ctx).blocks[i || 0].variants);
}

function cards(ctx) {
  return Array.from(draft(ctx).overflow, function (card) { return card.text; });
}

function steps(ctx) {
  return ctx.App.getState().undoStack.length;
}

/** All of the draft that is the writer's. */
function written(ctx) {
  return JSON.stringify({ blocks: draft(ctx).blocks, overflow: draft(ctx).overflow });
}

function esc(ctx) {
  ctx.doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

function rows(ctx) {
  return ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
}

function openWord(ctx) {
  ctx.doc.querySelector('.wo-alt').click();
}

function addTyped(ctx, words) {
  byId(ctx, 'altNewInput').value = words;
  byId(ctx, 'altAddForm').dispatchEvent(new ctx.win.Event('submit', { cancelable: true }));
}

/* Paragraphs whose takes the writer made, each pair reading the same as plain words. */
var PARAGRAPHS = {
  'plain, one take': ['A boat sails.'],
  'plain, two takes': ['A boat sails.', 'A ship sails.'],
  'bold': ['A **new** boat.', 'A new boat.'],
  'italic': ['A new boat.', 'A *new* boat.'],
  'a link': [LINKED, 'See this.'],
  'two addresses': [LINKED, 'See [this](https://example.org).'],
  'a note': ['A boat.{^^Built in 1902.^^}', 'A boat.'],
  'ghosted text': ['A{~~ very~~} new boat.', 'A new boat.'],
  'an inner choice': ['A {new || old} boat.', 'A new boat.'],
  'inner choices that differ': ['A {new || old} boat.', 'A {new || red} boat.'],
  'spacing': ['A new boat.', 'A new  boat.'],
  'pictures': ['![](a.png)', '![](b.png)'],
  'a word in bold': ['A {**new** || >new} boat.'],
  'a word in italic': ['A {new || *new*} boat.'],
  'a word\'s link': ['See {[this](https://example.com) || >this} now.'],
  'a word\'s inner choice': ['A {{new || old} || >new} boat.'],
  'a word\'s ghosted text': ['A {new{~~ red~~} || >new} boat.'],
  'a word\'s spacing': ['A {brand  new || >brand new} boat.'],
  'a word\'s pictures': ['A {![](a.png) || >![](b.png)} boat.'],
  'a word beside a note': ['A {**new** || >new} boat.{^^Built in 1902.^^}'],
  'linked choices': ['{#1: He || >They} {#1: was || >was} there.'],
  'a sentence': ['It rained. {The **new** boat sails out today. || >The new boat sails out today.} We left.']
};

/** Every list a paragraph has: its own, each of its words', and each word's Sentence tab. */
function listsOf(ctx, id) {
  var words = '[data-block-id="' + id + '"] .wo-alt';
  var lists = [function () { ctx.App.openBlockAltPopover(id); }];
  Array.from(ctx.doc.querySelectorAll(words)).forEach(function (_, i) {
    function word() { ctx.doc.querySelectorAll(words)[i].click(); }
    lists.push(word, function () {
      word();
      ctx.App.switchAltGranularityTab('sentence');
    });
  });
  return lists;
}

var CLOSES = {
  'Esc': esc,
  '×': function (ctx) { byId(ctx, 'altCloseBtn').click(); },
  'a click outside': function (ctx) { byId(ctx, 'pageView').click(); },
  'opening another draft': function (ctx) { ctx.App.switchDraft('doc-b'); },
  'leaving the page': function (ctx) { ctx.win.dispatchEvent(new ctx.win.Event('pagehide')); }
};

test('opening a list and closing it, however it is closed, leaves the writer\'s takes as they were', async function () {
  var kinds = Object.keys(PARAGRAPHS);
  await using(kinds.map(function (kind, i) { return block('b' + i, PARAGRAPHS[kind]); }), async function (ctx) {
    var before = written(ctx);
    for (var kind of kinds) {
      for (var open of listsOf(ctx, 'b' + kinds.indexOf(kind))) {
        for (var close of Object.keys(CLOSES)) {
          open();
          assert.ok(shown(ctx, 'altPopover'), kind + ': the list opens');
          CLOSES[close](ctx);
          await new Promise(function (resolve) { setTimeout(resolve, 0); });
          assert.equal(written(ctx), before, kind + ', closed by ' + close);
          assert.equal(steps(ctx), 0, kind + ': nothing to undo after ' + close);
          ctx.App.switchDraft('doc-a');
        }
      }
    }
  });
});

test('a copy just made and not changed still goes with Esc; one written in bold since is kept', async function () {
  await using([block('b0', ['A new boat.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    esc(ctx);
    assert.deepEqual(takes(ctx), ['A new boat.']);
    assert.equal(steps(ctx), 0, 'as if it had never been made');

    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    var field = rows(ctx)[1].querySelector('.wo-alt-option-input');
    field.value = 'A **new** boat.';
    field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    esc(ctx);
    assert.deepEqual(takes(ctx), ['A new boat.', 'A **new** boat.']);
  });
});

test('a copy the draft was opened with goes with Esc, and one Undo brings it back', async function () {
  await using([block('b0', ['A boat.', 'A boat.']), block('b1', ['A {new || >new} boat.'])], async function (ctx) {
    var before = written(ctx);
    openWord(ctx);
    esc(ctx);
    assert.deepEqual(takes(ctx, 1), ['A new boat.']);
    assert.equal(steps(ctx), 1);
    ctx.App.performUndo();
    assert.equal(written(ctx), before);

    ctx.App.openBlockAltPopover('b0');
    before = written(ctx); // the copy is open for editing, so it is the one showing
    esc(ctx);
    assert.deepEqual(takes(ctx, 0), ['A boat.']);
    ctx.App.performUndo();
    assert.equal(written(ctx), before);
  });
});

test('a word\'s list shows both of two takes that differ only in bold, and both of a linked choice', async function () {
  await using([block('b0', ['A {**new** || >new} boat.'])], async function (ctx) {
    openWord(ctx);
    assert.equal(rows(ctx).length, 2);
  });
  await using([block('b0', ['{#1: was || >was} he, {#1: I || >you}?'])], async function (ctx) {
    openWord(ctx);
    assert.equal(rows(ctx).length, 2);
  });
});

test('a new take is added beside two that differ only in a link or bold, never in place of one', async function () {
  await using([
    block('b0', ['A {**new** || >new} boat.']), block('b1', [LINKED, 'See this.']), block('b2', ['{#1: was || >was} he, {#1: I || >you}?'])
  ], async function (ctx) {
    openWord(ctx);
    addTyped(ctx, 'red');
    assert.deepEqual(takes(ctx, 0), ['A {**new** || new || >red} boat.']);
    ctx.App.openBlockAltPopover('b1');
    addTyped(ctx, 'See that.');
    assert.deepEqual(takes(ctx, 1), [LINKED, 'See this.', 'See that.']);
    ctx.doc.querySelector('[data-block-id="b2"] .wo-alt').click();
    addTyped(ctx, 'were');
    assert.match(takes(ctx, 2)[0], /was \|\| was \|\| >were\}/, 'linked choices match by place, so each take keeps its own');
  });
});

test('typing one of two takes that differ only in bold shows that one, and changes neither', async function () {
  await using([block('b0', ['A new boat.', 'A **new** boat.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    addTyped(ctx, 'A **new** boat.');
    assert.deepEqual(takes(ctx), ['A new boat.', 'A **new** boat.']);
    assert.equal(draft(ctx).blocks[0].activeVariant, 1);
  });
});

test('a paragraph that is one choice keeps both of its takes when the Paragraph tab makes them its own', async function () {
  await using([block('b0', ['{' + LINKED + ' || >See this.}'])], async function (ctx) {
    var before = written(ctx);
    ctx.App.openBlockAltPopover('b0');
    esc(ctx);
    assert.deepEqual(takes(ctx), [LINKED, 'See this.']);
    assert.equal(draft(ctx).blocks[0].activeVariant, 1);
    ctx.App.performUndo();
    assert.equal(written(ctx), before);
  });
});

test('asking for takes when none come leaves two that differ only in bold; a copy goes, and Undo brings it back', async function () {
  await using([
    block('b0', ['The {**zyzzq** || >zyzzq} boat.']), block('b1', ['Zyzzq.', '**Zyzzq.**']),
    block('b2', ['The {zyzzq || >zyzzq} boat.']), block('b3', ['Zyzzq.', 'Zyzzq.'])
  ], async function (ctx) {
    async function askFor(i) {
      if (i % 2) ctx.App.openBlockAltPopover('b' + i);
      else ctx.doc.querySelector('[data-block-id="b' + i + '"] .wo-alt').click();
      await ctx.App.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true });
    }
    await askFor(0);
    assert.deepEqual(takes(ctx, 0), ['The {**zyzzq** || >zyzzq} boat.']);
    await askFor(1);
    assert.deepEqual(takes(ctx, 1), ['Zyzzq.', '**Zyzzq.**']);
    await askFor(2);
    assert.deepEqual(takes(ctx, 2), ['The zyzzq boat.']);
    ctx.App.performUndo();
    assert.deepEqual(takes(ctx, 2), ['The {zyzzq || >zyzzq} boat.']);
    await askFor(3);
    assert.deepEqual(takes(ctx, 3), ['Zyzzq.']);
    ctx.App.performUndo();
    assert.deepEqual(takes(ctx, 3), ['Zyzzq.', 'Zyzzq.']);
  });
});

test('"Set the others aside" sends to Overflow a take that differs only in its link or bold, each once', async function () {
  await using([
    block('b0', ['See this.', LINKED, 'See **this**.', LINKED, 'See this.']), block('b1', ['A {new || >**new** || new} boat.'])
  ], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    ctx.App.settleActiveAlt(true);
    assert.deepEqual(takes(ctx, 0), ['See this.']);
    assert.deepEqual(cards(ctx).sort(), ['See **this**.', LINKED]);
    openWord(ctx);
    ctx.App.settleActiveAlt(true);
    assert.deepEqual(takes(ctx, 1), ['A **new** boat.']);
    assert.equal(cards(ctx)[0], 'new');
    assert.equal(cards(ctx).length, 3);
  });
});

test('"Write another take" on the Sentence tab sends to Overflow what differs only in its link or bold', async function () {
  await using([
    block('b0', ['The {old || >new || [new](https://example.com)} {boat || **boat**} sails.'])
  ], async function (ctx) {
    openWord(ctx);
    ctx.App.switchAltGranularityTab('sentence');
    byId(ctx, 'altAnotherBtn').click();
    assert.deepEqual(takes(ctx), ['{The old boat sails. || >The new boat sails.}']);
    assert.deepEqual(cards(ctx).sort(), ['**boat**', '[new](https://example.com)']);
  });
});
