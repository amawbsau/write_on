'use strict';

// Prompt cards and idea tools (issue #42, slice CM9), in jsdom. "Ideas…" in the Lab, and "Idea
// tools" in the palette, show only while the draft has the clear writing and marketing checks on
// (the owner's "Opt in, per draft"); nothing opens by itself. The dialog holds a deck of prompt
// cards in three groups, frameworks to insert as headed blocks, a headline workshop on the
// heading's takes, and a shrink ladder. Nothing is written for the author, and nothing new is
// stored: takes are the heading's own, and the rungs go to Overflow only when the author keeps one.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function draft(meta) {
  var texts = [['h1', 'A warm terrace'], ['p', 'The terrace was cold and damp.'], ['p', 'After the retrofit it was warm.']];
  return {
    id: 'doc-a', title: 'A warm terrace', updatedAt: 2, overflow: [], meta: meta,
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function openIdeas(ctx) {
  ctx.App.toggleLabDrawer(true);
  byId(ctx, 'labIdeasBtn').click();
}

function tab(ctx, name) {
  ctx.doc.querySelector('[data-ideas-tab="' + name + '"]').click();
}

function setField(ctx, field, value) {
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function paletteLabels(ctx, query) {
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  assert.equal(shown(ctx, 'commandPalette'), true);
  setField(ctx, byId(ctx, 'paletteInput'), query);
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList .wo-palette-label'), function (n) { return n.textContent; });
}

var ON = { clearWriting: true };

test('with the checks off, there is no way into the idea tools, in the Lab or the palette', async function () {
  var ctx = open({});
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(ctx, 'labIdeasBtn'), false);
    assert.equal(shown(ctx, 'ideasModal'), false, 'nothing opens by itself');
    assert.equal(paletteLabels(ctx, 'idea tools').indexOf('Idea tools: prompt cards, scaffolds, headlines'), -1);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with the checks on, Ideas… opens the prompt cards; the groups and Next and Previous move through them', async function () {
  var ctx = open(ON);
  try {
    assert.equal(shown(ctx, 'ideasModal'), false, 'nothing opens by itself');
    openIdeas(ctx);
    assert.equal(shown(ctx, 'ideasModal'), true);
    assert.equal(shown(ctx, 'ideasCards'), true);
    assert.equal(byId(ctx, 'ideasTabCards').getAttribute('aria-selected'), 'true');
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Clarity · 1 of \d+/);
    var first = byId(ctx, 'ideasCardText').textContent;
    byId(ctx, 'ideasNextBtn').click();
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Clarity · 2 of /);
    byId(ctx, 'ideasPrevBtn').click();
    byId(ctx, 'ideasPrevBtn').click();
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Clarity · (\d+) of \1/, 'it wraps to the last card');
    byId(ctx, 'ideasDecks').querySelector('[data-deck="marketing"]').click();
    assert.equal(byId(ctx, 'ideasDecks').querySelector('[data-deck="marketing"]').getAttribute('aria-pressed'), 'true');
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Marketing · 1 of \d+ · after Ogilvy$/);
    assert.notEqual(byId(ctx, 'ideasCardText').textContent, first);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a card can go to Overflow to be answered there; the draft itself is unchanged', async function () {
  var ctx = open(ON);
  try {
    openIdeas(ctx);
    var text = byId(ctx, 'ideasCardText').textContent;
    byId(ctx, 'ideasCardOverflowBtn').click();
    var doc = ctx.App.getDoc();
    assert.equal(doc.overflow[0].text, text);
    assert.equal(doc.blocks.length, 3);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a scaffold goes in after the caret’s paragraph as headed blocks, a level below the heading above', async function () {
  var ctx = open(ON);
  try {
    ctx.App.getState().activeBlockId = 'b1';
    openIdeas(ctx);
    tab(ctx, 'scaffolds');
    assert.equal(shown(ctx, 'ideasScaffolds'), true);
    assert.equal(shown(ctx, 'ideasCards'), false);
    var names = Array.prototype.map.call(byId(ctx, 'ideasFrameworks').querySelectorAll('h3'), function (h) { return h.textContent; });
    assert.deepEqual(names, ['Problem · Agitate · Solve', 'AIDA', 'Before · After · Bridge', 'Diagnosis · Policy · Actions'], 'the strategy kernel joins them (issue #147, TS1)');
    byId(ctx, 'ideasFrameworks').querySelector('[data-framework="bab"] button').click();
    assert.equal(shown(ctx, 'ideasModal'), false, 'the dialog closes for writing');
    var blocks = ctx.App.getDoc().blocks;
    assert.equal(blocks.length, 9);
    assert.deepEqual(Array.from(blocks.slice(2, 8), function (b) { return b.type; }), ['h2', 'p', 'h2', 'p', 'h2', 'p']);
    assert.match(blocks[2].variants[0], /^Before: /);
    assert.equal(blocks[3].variants[0], '');
    assert.equal(blocks[8].id, 'b2', 'the rest of the draft follows');
    ctx.App.performUndo();
    assert.equal(ctx.App.getDoc().blocks.length, 3, 'one undo takes it out');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the headline workshop rates the heading’s takes; a new take is added, and Use shows it', async function () {
  var ctx = open(ON);
  try {
    openIdeas(ctx);
    tab(ctx, 'headlines');
    assert.equal(byId(ctx, 'ideasWorkshopNote').textContent, '1 take. Write 10 to 25, then compare.');
    var rows = byId(ctx, 'ideasTakesBody').querySelectorAll('tr');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].cells[0].textContent, 'A warm terrace');
    assert.equal(rows[0].cells[1].textContent, '14');
    assert.equal(rows[0].cells[4].textContent, 'Showing');

    setField(ctx, byId(ctx, 'ideasTakeInput'), 'Your heating bill, cut by 90%');
    byId(ctx, 'ideasTakeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(byId(ctx, 'ideasTakeInput').value, '');
    rows = byId(ctx, 'ideasTakesBody').querySelectorAll('tr');
    assert.equal(rows.length, 2);
    assert.equal(rows[1].cells[2].textContent, 'Yes');
    assert.equal(rows[1].cells[3].textContent, 'Yes');
    var heading = ctx.App.getDoc().blocks[0];
    assert.deepEqual(Array.from(heading.variants), ['A warm terrace', 'Your heating bill, cut by 90%']);
    assert.equal(heading.activeVariant, 0);

    setField(ctx, byId(ctx, 'ideasTakeInput'), 'The best retrofit in Britain');
    byId(ctx, 'ideasTakeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(byId(ctx, 'ideasTakesBody').querySelectorAll('tr')[2].cells[3].textContent, 'Claim');

    byId(ctx, 'ideasTakesBody').querySelectorAll('tr')[1].querySelector('button').click();
    assert.equal(ctx.App.getDoc().blocks[0].activeVariant, 1, 'the winner becomes the heading; the rest stay as takes');
    assert.equal(byId(ctx, 'ideasTakesBody').querySelectorAll('tr')[1].cells[4].textContent, 'Showing');
    assert.match(ctx.doc.querySelector('.wo-block[data-block-id="b0"]').textContent, /Your heating bill, cut by 90%/);

    setField(ctx, byId(ctx, 'ideasTakeInput'), 'a warm TERRACE');
    byId(ctx, 'ideasTakeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(ctx.App.getDoc().blocks[0].variants.length, 3, 'a take already there is not added twice');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with no heading in the draft, the workshop says to add one first', async function () {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [{
    id: 'doc-a', title: 'Untitled', updatedAt: 2, overflow: [], meta: ON,
    blocks: [{ id: 'p0', type: 'p', variants: ['Just a paragraph.'], activeVariant: 0 }]
  }] }) };
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  try {
    openIdeas(ctx);
    tab(ctx, 'headlines');
    assert.match(byId(ctx, 'ideasWorkshopNote').textContent, /^Add a heading to the draft first/);
    assert.equal(shown(ctx, 'ideasTakeForm'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the shrink ladder counts each rung, and a rung can be kept in Overflow', async function () {
  var ctx = open(ON);
  try {
    openIdeas(ctx);
    tab(ctx, 'ladder');
    assert.match(byId(ctx, 'ideasLadderNote').textContent, /^Your piece is \d+ words\./);
    var rungs = byId(ctx, 'ideasRungs').querySelectorAll('[data-rung]');
    assert.deepEqual(Array.prototype.map.call(rungs, function (r) { return r.getAttribute('data-rung'); }), ['100', '50', '25', '10']);
    var ten = byId(ctx, 'ideasRung10');
    setField(ctx, ten, 'A cold damp terrace made warm, and cheap to heat, for good.');
    assert.equal(byId(ctx, 'ideasRungCount10').textContent, '12 words: 2 over 10');
    assert.equal(rungs[3].getAttribute('data-over'), 'true');
    setField(ctx, ten, 'A cold terrace made warm and cheap to heat.');
    assert.equal(byId(ctx, 'ideasRungCount10').textContent, '9 of 10 words');
    rungs[3].querySelector('button').click();
    assert.equal(ctx.App.getDoc().overflow[0].text, 'A cold terrace made warm and cheap to heat.');

    tab(ctx, 'cards');
    tab(ctx, 'ladder');
    assert.equal(byId(ctx, 'ideasRung10').value, 'A cold terrace made warm and cheap to heat.', 'the rung stays while the app is open');
    assert.equal(ctx.App.getDoc().meta.ideas, undefined, 'nothing new is stored with the draft');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the palette offers the idea tools while the checks are on, and Esc closes them', async function () {
  var ctx = open(ON);
  try {
    var command = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.ideas'; })[0];
    ctx.App.runCommand(command);
    assert.equal(shown(ctx, 'ideasModal'), true);
    ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(shown(ctx, 'ideasModal'), false);
    assert.notEqual(paletteLabels(ctx, 'idea tools').indexOf('Idea tools: prompt cards, scaffolds, headlines'), -1);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
