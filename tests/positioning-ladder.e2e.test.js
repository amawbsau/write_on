'use strict';

// The positioning card read through the laws and the reader's ladder (issue #166, slice ML2,
// options L4 and L7; docs/adr/0026), in jsdom. The card gains four fields, each with its law's
// question (Focus, Category, Ladder, Sacrifice), and the words rivals hold (Exclusivity); once kept
// it asks its own questions in the margin notes' hand, credited to Ries & Trout; the problem log
// suggests the word. A marketing draft with the checks on that claims a rival's word is asked about
// it. The ladders are drawn by hand, names moved up and down by arrow, button or drag, asked by
// Ladder, Duality, Opposite, Category and Division, with an empty ladder offered for a narrower
// field; they are kept on the card and, signed in, sync with it.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var SETTINGS_KEY = 'writeon_settings_v1';

var ROWS = [
  ['h1', 'Warm homes'],
  ['p', 'Our eco retrofit keeps the back bedroom warm all winter, measured room by room in forty homes.'],
  ['p', 'Book a survey this month.']
];

function draft(meta) {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [], meta: meta,
    blocks: ROWS.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta, settings, server) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  if (settings) storage[SETTINGS_KEY] = JSON.stringify(settings);
  var dom = appDom.openApp({
    url: 'http://localhost/',
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(node) {
  return !node.classList.contains('wo-hidden');
}

function type(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

function submit(ctx, id) {
  byId(ctx, id).dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function tab(ctx, name) {
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="' + name + '"]').click();
}

function button(ctx, id, label) {
  return Array.from(byId(ctx, id).querySelectorAll('button')).filter(function (b) { return b.textContent === label; });
}

function settings(ctx) {
  return JSON.parse(JSON.stringify(ctx.App.getState().settings));
}

function lensTexts(ctx, lens) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'), function (c) {
    return c.querySelector('.wo-card-text').textContent;
  });
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 20); });
}

var ON = { clearWriting: true, pieceKind: 'marketing' };

function asks(ctx, holder) {
  return Array.from(holder.querySelectorAll('li'), function (li) {
    return li.querySelector('.wo-law-question').textContent + ' — ' + li.querySelector('.wo-law-source').textContent;
  });
}

function ladderBox(ctx, i) {
  return byId(ctx, 'ladderList').querySelector('[data-ladder="' + i + '"]');
}

function rungNames(ctx, i) {
  return Array.from(ladderBox(ctx, i).querySelectorAll('.wo-ladder-name'), function (b) { return b.textContent; });
}

function labelled(ctx, label) {
  return ctx.doc.querySelector('[aria-label="' + label + '"]');
}

function addRival(ctx, i, name) {
  var form = ladderBox(ctx, i).querySelector('.wo-ladder-add');
  form.querySelector('input').value = name;
  form.dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function ladderAsks(ctx, i) {
  return asks(ctx, ladderBox(ctx, i).querySelector('.wo-ladder-asks'));
}

test('the card read through the laws: each field with its law, the card\'s own questions, credited, and a word from the problem log', async function () {
  var log = [{ text: 'mould behind the wardrobes', heard: 5 }, { text: 'cold bedrooms', heard: 1 }];
  var ctx = open(ON, { problemLog: log, reviewPen: 'blue' });
  try {
    tab(ctx, 'positioning');
    assert.equal(ctx.doc.querySelector('[data-law-field="word"]').textContent, 'Focus · Which one word should bring your name to a buyer’s mind?');
    assert.match(ctx.doc.querySelector('[data-law-field="givenUp"]').textContent, /^Sacrifice · /);
    assert.match(ctx.doc.querySelector('[data-law-field="rivalWords"]').textContent, /^Exclusivity · /);
    assert.deepEqual(asks(ctx, byId(ctx, 'positioningAsks')), [], 'an empty card asks nothing yet');

    var suggested = Array.from(byId(ctx, 'positioningWordSuggest').querySelectorAll('button'), function (b) { return b.textContent; });
    assert.deepEqual(suggested, ['Use “mould”', 'Use “wardrobes”', 'Use “cold”']);
    button(ctx, 'positioningWordSuggest', 'Use “mould”')[0].click();
    assert.equal(byId(ctx, 'positioningWord').value, 'mould');
    assert.equal(ctx.doc.activeElement, byId(ctx, 'positioningWord'));
    type(ctx, 'positioningWho', 'self-builders');
    type(ctx, 'positioningRung', 'third, behind two larger practices');
    type(ctx, 'positioningRivalWords', 'certified, Mould');
    submit(ctx, 'positioningForm');

    var kept = settings(ctx).positioning;
    assert.deepEqual(kept.filter(function (e) { return ['word', 'rung', 'rivalWord'].indexOf(e.kind) !== -1; }), [
      { kind: 'word', text: 'mould' }, { kind: 'rung', text: 'third, behind two larger practices' },
      { kind: 'rivalWord', text: 'certified' }, { kind: 'rivalWord', text: 'Mould' }
    ]);
    assert.deepEqual(asks(ctx, byId(ctx, 'positioningAsks')), [
      'Your card lists “mould” as a rival’s word too. Can you take it by saying it louder, or is there a word nobody holds yet? — Ries & Trout, Exclusivity',
      'Which field, however narrow, could you be first in? — Ries & Trout, Category',
      'You’re “third, behind two larger practices”. What can that rung say that the top one can’t? — Ries & Trout, Ladder',
      'Nothing given up yet. What will you turn away to stand for your word? — Ries & Trout, Sacrifice'
    ]);
    assert.ok(byId(ctx, 'positioningAsks').classList.contains('wo-pen-blue'), 'in the pen picked for the margin notes');
    assert.equal(byId(ctx, 'positioningRivalWords').value, 'certified, Mould');
    assert.equal(byId(ctx, 'positioningWho').value, 'self-builders', 'the card\'s other fields are kept as they were');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

var RIVAL_CARD = [{ kind: 'who', text: 'self-builders' }, { kind: 'rivalWord', text: 'measured' }];

test('a marketing draft with the checks on that claims a rival\'s word is asked about it; the checks off, nothing', async function () {
  var ctx = open(ON, { positioning: RIVAL_CARD });
  try {
    assert.deepEqual(lensTexts(ctx, 'positioning'), [
      'Your positioning card lists “measured” as a rival’s word. Saying it louder won’t take it from them (Exclusivity, after Ries & Trout). Which word is yours?'
    ]);
    var text = ctx.App.getDoc().blocks[1].variants[0];
    assert.ok(text.indexOf('measured room by room') !== -1, 'the draft is not rewritten');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
  var off = open({ pieceKind: 'marketing' }, { positioning: RIVAL_CARD });
  try {
    assert.deepEqual(lensTexts(off, 'positioning'), []);
  } finally {
    await appDom.closeApp(off.dom);
  }
});

test('the reader\'s ladder: drawn by hand, names moved by arrow, button and drag, asked by the laws, a narrower ladder offered', async function () {
  var ctx = open(ON, {});
  try {
    tab(ctx, 'positioning');
    assert.equal(byId(ctx, 'ladderList').children.length, 0);
    type(ctx, 'ladderField', 'Passivhaus consultants, Wales');
    submit(ctx, 'ladderForm');
    assert.deepEqual(rungNames(ctx, 0), ['You']);
    assert.equal(ladderBox(ctx, 0).querySelectorAll('svg path').length, 4, 'two rails and a rung above and below');
    assert.deepEqual(ladderAsks(ctx, 0), ['Nobody else on this ladder yet. Whose name would a buyer give before yours? — Ries & Trout, Ladder']);

    addRival(ctx, 0, 'Hafod Building Physics');
    addRival(ctx, 0, 'Tyddyn Energy');
    assert.deepEqual(rungNames(ctx, 0), ['You', 'Hafod Building Physics', 'Tyddyn Energy'], 'a rival goes on the bottom rung');
    assert.equal(ctx.doc.activeElement, ladderBox(ctx, 0).querySelector('.wo-ladder-add input'), 'ready for the next rival');

    var you = ladderBox(ctx, 0).querySelector('.is-you .wo-ladder-name');
    you.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.deepEqual(rungNames(ctx, 0), ['Hafod Building Physics', 'You', 'Tyddyn Energy']);
    assert.equal(ctx.doc.activeElement.textContent, 'You', 'the moved name keeps the focus');
    labelled(ctx, 'Move You down').click();
    assert.deepEqual(rungNames(ctx, 0), ['Hafod Building Physics', 'Tyddyn Energy', 'You']);
    assert.equal(ladderBox(ctx, 0).querySelectorAll('svg path').length, 6);

    assert.deepEqual(ladderAsks(ctx, 0), [
      'Rung three. What can a third rung say that the top one can’t? — Ries & Trout, Ladder',
      'Most fields come down to two names. Can you be one of the two here, or is this the wrong ladder? — Ries & Trout, Duality',
      'Is there a narrower ladder where you’d be first? — Ries & Trout, Category'
    ]);

    var tyddyn = ladderBox(ctx, 0).querySelector('[data-rung="1"] .wo-ladder-name');
    var top = ladderBox(ctx, 0).querySelector('[data-rung="0"] .wo-ladder-name');
    tyddyn.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    top.dispatchEvent(new ctx.win.Event('pointerup', { bubbles: true }));
    assert.deepEqual(rungNames(ctx, 0), ['Tyddyn Energy', 'Hafod Building Physics', 'You'], 'dragged to the top rung');

    labelled(ctx, 'Move You up').click();
    assert.match(ladderAsks(ctx, 0)[1], /^Second to Tyddyn Energy\. .* — Ries & Trout, Opposite$/);

    var stored = settings(ctx).positioning.filter(function (e) { return e.kind === 'ladder'; });
    assert.deepEqual(stored, [{ kind: 'ladder', text: 'Passivhaus consultants, Wales', rungs: 'Tyddyn Energy\nHafod Building Physics', you: 1 }]);

    button(ctx, 'ladderList', 'Sketch an empty ladder for a narrower field')[0].click();
    assert.equal(ctx.doc.activeElement, byId(ctx, 'ladderField'));
    assert.equal(byId(ctx, 'ladderField').placeholder, 'A narrower field than “Passivhaus consultants, Wales”');
    type(ctx, 'ladderField', 'Passivhaus self-build in Gwynedd');
    submit(ctx, 'ladderForm');
    assert.deepEqual(rungNames(ctx, 1), ['You'], 'you on the top rung of the narrower ladder');
    type(ctx, 'ladderField', 'passivhaus self-build in gwynedd');
    submit(ctx, 'ladderForm');
    assert.equal(byId(ctx, 'ladderList').children.length, 2, 'one ladder a field');

    labelled(ctx, 'Take Hafod Building Physics off the ladder').click();
    assert.deepEqual(rungNames(ctx, 0), ['Tyddyn Energy', 'You']);
    labelled(ctx, 'Remove the ladder for Passivhaus self-build in Gwynedd').click();
    assert.equal(byId(ctx, 'ladderList').children.length, 1);

    type(ctx, 'positioningWord', 'measured');
    submit(ctx, 'positioningForm');
    assert.equal(settings(ctx).positioning.filter(function (e) { return e.kind === 'ladder'; }).length, 1, 'keeping the card keeps its ladders');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a ladder full of rivals takes no more; five ladders at most', async function () {
  var full = { kind: 'ladder', text: 'Crowded', rungs: 'a\nb\nc\nd\ne\nf\ng', you: 7 };
  var five = ['one', 'two', 'three', 'four'].map(function (f) { return { kind: 'ladder', text: f, rungs: '', you: 0 }; });
  var ctx = open(ON, { positioning: [full].concat(five) });
  try {
    tab(ctx, 'positioning');
    assert.equal(ladderBox(ctx, 0).querySelector('.wo-ladder-add'), null);
    assert.match(ladderAsks(ctx, 0).join('\n'), /Eight names on one ladder\. .* — Ries & Trout, Division/);
    assert.equal(shown(byId(ctx, 'ladderForm')), false, 'no sixth ladder');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('signed in, the ladders and the laws\' fields go to the account with the card, and another device\'s come in', async function () {
  var server = fakeServer(WRITER);
  var theirs = { kind: 'ladder', text: 'Retrofit assessors', rungs: 'Coed', you: 1 };
  server.shelves = { shelves: { proofShelf: [], customerWords: [], swipeFile: [], problemLog: [], positioning: [theirs] }, head: 'p1', updatedAt: 1 };
  var mine = [{ kind: 'word', text: 'measured' }, { kind: 'ladder', text: 'Passivhaus consultants', rungs: 'Hafod', you: 0 }];
  var ctx = open(ON, { positioning: mine }, server);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await settle();
    assert.deepEqual(server.shelves.shelves.positioning, [theirs].concat(mine));
    tab(ctx, 'positioning');
    assert.deepEqual(rungNames(ctx, 0), ['Coed', 'You'], 'the other device\'s ladder is drawn');
    assert.deepEqual(rungNames(ctx, 1), ['You', 'Hafod']);
    assert.equal(byId(ctx, 'positioningWord').value, 'measured');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
