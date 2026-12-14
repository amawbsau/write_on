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
    '“net zero”: used 3 times, in ¶ 1, 2 and 3. Is each one needed?',
    '“garden”: used 3 times, in ¶ 1, 2 and 3. Is each one needed?'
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
  assert.deepEqual(texts(usedOften(ctx)), ['“net zero”: used 3 times, in ¶ 1, 2 and 3. Is each one needed?']);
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

// The owner's decision of 13 December 2026: the offline synonyms stay, and nothing is shown that
// isn't available. An Echo Radar card has a "+ Take" chip only for a word with a synonym; ??, in the
// selection toolbar, the right-click menu and the takes list, is offered offline only for words the
// offline generator has a take for, and always once an AI provider is set up.
var SYNONYMS = [['p', 'The garden was quiet. Then the garden grew quiet again, and so on.']];

function selectWord(ctx, editable, word) {
  var walker = ctx.doc.createTreeWalker(editable, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node && node.nodeValue.indexOf(word) === -1) node = walker.nextNode();
  var at = node.nodeValue.indexOf(word);
  var range = ctx.doc.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + word.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function rightClick(ctx, target) {
  target.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
}

function offered(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function setUpAi(ctx) {
  var settings = ctx.App.getState().settings;
  settings.provider = 'openai';
  settings.apiKey = 'sk-offered-test';
}

test('an Echo Radar card has a “+ Take” chip only for a word with a synonym, and Show me beside it', function () {
  var ctx = open([draft('doc-a', SYNONYMS)]);
  openLab(ctx);
  var cards = Array.prototype.slice.call(byId(ctx, 'echoRadarList').querySelectorAll('.wo-finding-card'));
  var garden = cards.filter(function (c) { return /“?"?garden"? repeats/.test(c.textContent); })[0];
  var quiet = cards.filter(function (c) { return /"quiet" repeats/.test(c.textContent); })[0];
  assert.ok(garden && quiet, cards.map(function (c) { return c.textContent; }).join(' | '));
  assert.deepEqual(buttons(garden), ['Show me'], 'no synonym for “garden”, so no chip');
  assert.deepEqual(buttons(quiet), ['+ Take: calm', '+ Take: muted', '+ Take: still', 'Show me']);
  button(garden, 'Show me').click();
  assert.deepEqual(pulsed(ctx), ['doc-a-b0']);
});

test('on the welcome draft the Lab lists no echo for “five” or “Without”, and no chip from another sense (DR11)', function () {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var ctx = { win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  openLab(ctx);
  assert.equal(byId(ctx, 'craftEchoToggle').checked, true, 'Echo Radar is on by default');
  var cards = Array.prototype.slice.call(byId(ctx, 'echoRadarList').querySelectorAll('.wo-finding-card'));
  var said = texts(cards);
  assert.ok(said.length > 0, 'some echoes are still found');
  assert.ok(said.every(function (t) { return !/^"(five|Without|places)"/i.test(t); }), said.join(' | '));
  var phrase = cards.filter(function (c) { return /^"phrase"/.test(c.querySelector('.wo-card-text').textContent); })[0];
  assert.ok(phrase, said.join(' | '));
  assert.deepEqual(buttons(phrase), ['Show me'], 'no “musical phrase”: the noun\'s first sense has no synonym');
});

test('offline, ?? is offered in the selection toolbar and the right-click menu only for a word with a take', function () {
  var ctx = open([draft('doc-a', SYNONYMS)]);
  var editable = ctx.doc.querySelector('.wo-block .wo-editable');
  selectWord(ctx, editable, 'garden');
  assert.equal(offered(ctx, 'selectionToolbar'), true);
  assert.equal(offered(ctx, 'selSuggestBtn'), false, 'no synonym for “garden”');
  rightClick(ctx, editable);
  assert.equal(offered(ctx, 'ctxSuggestBtn'), false);
  selectWord(ctx, editable, 'quiet');
  assert.equal(offered(ctx, 'selSuggestBtn'), true, '“quiet” has synonyms');
  rightClick(ctx, editable);
  assert.equal(offered(ctx, 'ctxSuggestBtn'), true);
  setUpAi(ctx);
  selectWord(ctx, editable, 'garden');
  assert.equal(offered(ctx, 'selSuggestBtn'), true, 'with AI set up, ?? is always offered');
  rightClick(ctx, editable);
  assert.equal(offered(ctx, 'ctxSuggestBtn'), true);
});

test('offline, the takes list offers ?? Suggest only when the offline generator has a take', function () {
  var ctx = open([draft('doc-a', [['p', 'The {lawn || >garden} was {hushed || >quiet}.']])]);
  var alts = ctx.doc.querySelectorAll('.wo-alt');
  alts[0].click();
  assert.equal(offered(ctx, 'altPopover'), true);
  assert.equal(offered(ctx, 'altAiSuggestBtn'), false, 'no synonym for “garden”');
  var input = ctx.doc.getElementById('altNewInput');
  assert.equal(input.placeholder, 'Add another take', 'the add box doesn\'t offer ?? when it has nothing (#21, U11b)');
  ctx.doc.querySelectorAll('.wo-alt')[1].click();
  assert.equal(offered(ctx, 'altAiSuggestBtn'), true, '“quiet” has synonyms');
  assert.equal(input.placeholder, 'Add another take, or ?? to ask for one');
  setUpAi(ctx);
  ctx.doc.querySelectorAll('.wo-alt')[0].click();
  assert.equal(offered(ctx, 'altAiSuggestBtn'), true, 'with AI set up, ?? is always offered');
  assert.equal(input.placeholder, 'Add another take, or ?? to ask for one');
});
