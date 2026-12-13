'use strict';

// "Used often" (writing help, item 6, issue #22), in jsdom. Off by default. Turned on under the
// Lab's craft lenses, each word or phrase used often across the draft is a card in the Lab with
// its count and paragraphs; Show me goes to each paragraph in turn; the author can say never to
// check it. Headings and quoted words aren't counted. Neither it nor Echo Radar offers other words:
// Echo Radar's offline synonym chips are gone.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TEXTS = [
  ['h2', 'The garden'],
  ['p', 'The garden was quiet that year. Our net zero homes stood beside it.'],
  ['p', 'Nobody came to the garden. A net zero home costs less to run.'],
  ['p', '“Garden, garden,” she said. We build net zero houses by the garden.']
];

function draft(id, texts) {
  return {
    id: id, title: id, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: id + '-b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(docs) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  return { win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function tick(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function openLab(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
}

function usedOften(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="repeats"]'));
}

function texts(cards) {
  return cards.map(function (c) { return c.querySelector('.wo-card-text').textContent; });
}

function buttons(card) {
  return Array.prototype.map.call(card.querySelectorAll('button'), function (b) { return b.textContent; });
}

function button(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

function pulsed(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-block.is-pulse'), function (b) { return b.getAttribute('data-block-id'); });
}

function clearPulse(ctx) {
  ctx.doc.querySelectorAll('.wo-block.is-pulse').forEach(function (b) { b.classList.remove('is-pulse'); });
}

test('off by default: no used-often cards', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  assert.equal(byId(ctx, 'craftRepeatsToggle').checked, false);
  assert.deepEqual(usedOften(ctx), []);
});

test('on: a card for each word or phrase used often, its count and paragraphs, headings and quotations left out', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftRepeatsToggle', true);
  assert.match(byId(ctx, 'craftRepeatsToggle').parentNode.textContent, /Used often/);
  assert.deepEqual(texts(usedOften(ctx)), [
    '“net zero”: used 3 times, in ¶ 2, 3 and 4. Is each one needed?',
    '“garden”: used 3 times, in ¶ 2, 3 and 4. Is each one needed?'
  ], 'as often: the longer first');
  assert.deepEqual(buttons(usedOften(ctx)[1]), ['Show me', 'Ignore', 'Never check “garden”']);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="repeats"]'), 'the legend names the lens');
});

test('Show me goes to each paragraph the word is in, in turn, then back to the first', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftRepeatsToggle', true);
  var seen = [];
  for (var i = 0; i < 4; i += 1) {
    clearPulse(ctx);
    button(usedOften(ctx)[1], 'Show me').click();
    seen.push(pulsed(ctx).join(','));
  }
  assert.deepEqual(seen, ['doc-a-b1', 'doc-a-b2', 'doc-a-b3', 'doc-a-b1']);
});

test('Never check sets the word aside as a setting; Ignore sets the card aside', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftRepeatsToggle', true);
  button(usedOften(ctx)[1], 'Never check “garden”').click();
  assert.equal(JSON.stringify(ctx.App.getState().settings.phraseNeverCheck), '["garden"]');
  assert.deepEqual(texts(usedOften(ctx)), ['“net zero”: used 3 times, in ¶ 2, 3 and 4. Is each one needed?']);
  button(usedOften(ctx)[0], 'Ignore').click();
  assert.deepEqual(usedOften(ctx), []);
});

test('the list follows the draft: a change, another draft, and off again', function () {
  var ctx = open([draft('doc-a', TEXTS), draft('doc-b', [['p', 'Rain. Rain fell. Rain again.']])]);
  openLab(ctx);
  tick(ctx, 'craftRepeatsToggle', true);
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[0] = 'The lawn was quiet that year.';
  ctx.App.switchDraft(doc.id);
  assert.deepEqual(texts(usedOften(ctx)), [], 'two uses each are no longer often');
  ctx.App.switchDraft('doc-b');
  assert.deepEqual(texts(usedOften(ctx)), ['“Rain”: used 3 times, in ¶ 1. Is each one needed?']);
  tick(ctx, 'craftRepeatsToggle', false);
  assert.deepEqual(usedOften(ctx), []);
});

test('neither a used-often card nor an Echo Radar card offers other words', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftRepeatsToggle', true);
  var echoCards = Array.prototype.slice.call(byId(ctx, 'echoRadarList').querySelectorAll('.wo-finding-card'));
  assert.ok(echoCards.length >= 1, 'Echo Radar, on by default, finds “garden” used again nearby');
  echoCards.concat(usedOften(ctx)).forEach(function (card) {
    buttons(card).forEach(function (label) {
      assert.ok(['Show me', 'Ignore'].indexOf(label) !== -1 || /^Never check /.test(label), 'only questions and Show me: ' + label);
    });
    assert.doesNotMatch(card.textContent, /\+ Alt|synonym/i);
  });
  button(echoCards[0], 'Show me').click();
  assert.equal(pulsed(ctx).length, 1, 'Echo Radar’s Show me goes to the paragraph');
});
