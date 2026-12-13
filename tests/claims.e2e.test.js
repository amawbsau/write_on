'use strict';

// Claims that need proof, with green claims (issue #42, slice CM2), in jsdom. Nothing shows while
// a draft has the clear writing and marketing checks off, even a draft full of claims; turned on
// in one draft, its claims are Lab cards (the green ones with their one-line note) and the other
// drafts stay off. A tick marks a claim as backed: the draft keeps it, the Lab lists it, and it is
// asked no more until unticked.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';

var COPY = [
  'We are the best Passivhaus designers in Wales, with a guaranteed result.',
  'Our zero carbon homes are Passivhaus certified and have no heating bills.',
  'Airtightness of 0.3 ACH and bills cut by 90%.',
  'The blower door test measured 0.4 ACH at 50 Pa.'
];

function draft(id, title, meta) {
  return {
    id: id, title: title, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: meta || {},
    blocks: COPY.map(function (text, i) { return { id: id + '-b' + i, type: 'p', variants: [text], activeVariant: 0 }; })
  };
}

function open(docs, activeId) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: activeId || docs[0].id, docs: docs }) };
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function tick(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function openLab(ctx) {
  if (!shown(ctx, 'labDrawer')) byId(ctx, 'labToggleBtn').click();
}

function claimCards(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="claims"]'));
}

function legendHasClaims(ctx) {
  return Boolean(byId(ctx, 'labLensLegend').querySelector('[data-lens="claims"]'));
}

function badge(ctx) {
  return Number(byId(ctx, 'labBadge').textContent);
}

function button(card, pattern) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return pattern.test(b.textContent); })[0];
}

async function storedMeta(ctx, id) {
  await new Promise(function (resolve) { setTimeout(resolve, 260); });
  return JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs.filter(function (d) { return d.id === id; })[0].meta;
}

test('with the checks off, a draft full of claims shows no claim card, legend line, count or backed list', async function () {
  var ctx = open([draft('doc-a', 'Claims')]);
  openLab(ctx);
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, false);
  assert.deepEqual(claimCards(ctx), []);
  assert.equal(legendHasClaims(ctx), false);
  assert.equal(shown(ctx, 'labBackedClaims'), false);
  assert.doesNotMatch(byId(ctx, 'labFindingsList').textContent, /Green Claims Code|measured, modelled/);
  await appDom.closeApp(ctx.dom);
});

test('turning the checks on asks each claim as a question, the green card with its note, and counts them', async function () {
  var ctx = open([draft('doc-a', 'Claims'), draft('doc-b', 'Other')]);
  openLab(ctx);
  var before = badge(ctx);
  tick(ctx, 'labClearWritingToggle', true);
  var cards = claimCards(ctx);
  assert.equal(cards.length, 3, 'a card for paragraph 1’s claims, and for paragraph 2’s green ones and paragraph 3’s figures');
  var text = cards.map(function (c) { return c.textContent; }).join('\n');
  assert.match(text, /“the best”: by what measure, against whom, and can you show it\?/);
  assert.match(text, /“guaranteed”/);
  assert.match(text, /“zero carbon”: measured, modelled \(in PHPP, say\) or hoped for\? Does it count the whole life/);
  assert.match(text, /“Passivhaus certified”: certified, by whom and for which building\?/);
  assert.match(text, /“no heating bills”/);
  assert.match(text, /“0\.3 ACH”: where is it from/);
  assert.match(text, /“90%”/);
  assert.doesNotMatch(text, /0\.4 ACH/, 'a measured figure is not asked');
  var green = cards.filter(function (c) { return /zero carbon/.test(c.textContent); })[0];
  assert.match(green.querySelector('.wo-card-note').textContent, /CMA’s Green Claims Code and ASA practice/);
  assert.equal(green.querySelectorAll('a').length, 0, 'no link out of the page');
  assert.equal(cards[0].querySelector('.wo-card-note'), null, 'only the green card carries the note');
  assert.equal(legendHasClaims(ctx), true);
  var benefits = byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="benefits"]').length;
  assert.equal(benefits, 1, 'CM3 asks the measured 0.4 ACH “so what?”, a question the claim lens does not ask');
  var jargon = byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="jargon"]').length;
  assert.equal(jargon, 3, 'CM4 asks whether the reader knows “Passivhaus”, “Airtightness”, “ACH” and “blower door”');
  var compare = byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="compare"]').length;
  assert.equal(compare, 1, 'CM4 asks the measured 0.4 ACH “compared with what?”');
  assert.equal(badge(ctx), before + 3 + benefits + jargon + compare, 'the Lab’s count includes them');

  ctx.App.switchDraft('doc-b');
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, false, 'the other draft stays off');
  assert.deepEqual(claimCards(ctx), []);
  assert.equal(badge(ctx), before);

  ctx.App.switchDraft('doc-a');
  tick(ctx, 'labClearWritingToggle', false);
  assert.deepEqual(claimCards(ctx), [], 'turned off the same way, the claims go at once');
  assert.equal(legendHasClaims(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('the brief card’s switch turns the claims on and off too', async function () {
  var ctx = open([draft('doc-a', 'Claims')]);
  openLab(ctx);
  byId(ctx, 'labBriefBtn').click();
  tick(ctx, 'briefChecksToggle', true);
  assert.equal(claimCards(ctx).length, 3);
  tick(ctx, 'briefChecksToggle', false);
  assert.deepEqual(claimCards(ctx), []);
  await appDom.closeApp(ctx.dom);
});

test('a tick marks a claim as backed: kept with the draft, listed in the Lab, asked no more until unticked', async function () {
  var ctx = open([draft('doc-a', 'Claims', { clearWriting: true })]);
  openLab(ctx);
  var green = claimCards(ctx).filter(function (c) { return /zero carbon/.test(c.textContent); })[0];
  button(green, /Backed: “zero carbon”/).click();
  var text = claimCards(ctx).map(function (c) { return c.textContent; }).join('\n');
  assert.doesNotMatch(text, /“zero carbon”: measured/, 'the ticked claim is not asked');
  assert.match(text, /“Passivhaus certified”/, 'the others still are');
  assert.equal(shown(ctx, 'labBackedClaims'), true);
  assert.match(byId(ctx, 'labBackedClaims').textContent, /zero carbon/);
  assert.deepEqual((await storedMeta(ctx, 'doc-a')).backedClaims, ['zero carbon'], 'only what is ticked is stored');

  button(byId(ctx, 'labBackedClaims'), /zero carbon/).click();
  assert.match(claimCards(ctx).map(function (c) { return c.textContent; }).join('\n'), /“zero carbon”: measured/);
  assert.equal(shown(ctx, 'labBackedClaims'), false);
  assert.equal('backedClaims' in (await storedMeta(ctx, 'doc-a')), false, 'none ticked, nothing stored');
  await appDom.closeApp(ctx.dom);
});

test('backed claims are read back at boot, and hidden with everything else while the checks are off', async function () {
  var ctx = open([draft('doc-a', 'Claims', { clearWriting: true, backedClaims: ['the best', 'guaranteed', 'zero carbon'] })]);
  openLab(ctx);
  var text = claimCards(ctx).map(function (c) { return c.textContent; }).join('\n');
  assert.doesNotMatch(text, /the best|guaranteed|“zero carbon”/);
  assert.match(text, /Passivhaus certified/);
  assert.match(byId(ctx, 'labBackedClaims').textContent, /the best/);
  tick(ctx, 'labClearWritingToggle', false);
  assert.equal(shown(ctx, 'labBackedClaims'), false);
  assert.deepEqual((await storedMeta(ctx, 'doc-a')).backedClaims, ['the best', 'guaranteed', 'zero carbon'], 'kept while off');
  await appDom.closeApp(ctx.dom);
});
