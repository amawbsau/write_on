'use strict';

// The jargon translator and "compared with what?" (issue #42, slice CM4), in jsdom. Nothing shows
// while a draft has the clear writing and marketing checks off. Turned on, technical terms are
// asked about for the brief's reader, with a plain-English gloss; the author's glossary, kept as a
// setting, adds terms and replaces glosses, and a jargon card's "Edit the gloss" opens it there. A
// bare figure with a unit is asked "compared with what?", on its claim card when it has one.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var COPY = [
  'Our homes are tested to 0.3 ACH by an independent tester, with a U-value of 0.1 for the walls.',
  'Every home has MVHR and is modelled in PHPP.',
  'The walls hold 0.15 W/m²K.'
];

function draft(id, meta, copy) {
  return {
    id: id, title: id, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: meta || {},
    blocks: (copy || COPY).map(function (text, i) { return { id: id + '-b' + i, type: 'p', variants: [text], activeVariant: 0 }; })
  };
}

function open(docs, settings) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  if (settings) storage.writeon_settings_v1 = JSON.stringify(settings);
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function openLab(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
}

function cards(ctx, lens) {
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

function allText(ctx, lens) {
  return cards(ctx, lens).map(function (c) { return c.textContent; }).join('\n');
}

function button(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1'));
}

function setField(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function on(audience) {
  return { clearWriting: true, brief: { audience: audience } };
}

test('with the checks off, no jargon or “compared with what?” card or legend line shows', async function () {
  var ctx = open([draft('doc-a', { brief: { audience: 'homeowner' } })]);
  openLab(ctx);
  assert.deepEqual(cards(ctx, 'jargon'), []);
  assert.deepEqual(cards(ctx, 'compare'), []);
  assert.equal(byId(ctx, 'labLensLegend').querySelector('[data-lens="jargon"]'), null);
  assert.doesNotMatch(byId(ctx, 'labFindingsList').textContent, /compared with what|know it\?/i);
  await appDom.closeApp(ctx.dom);
});

test('for a homeowner, each paragraph’s jargon is one card with plain-English glosses', async function () {
  var ctx = open([draft('doc-a', on('homeowner'))]);
  openLab(ctx);
  var list = cards(ctx, 'jargon');
  assert.equal(list.length, 2, 'one card for each paragraph with jargon');
  assert.match(list[0].textContent, /“ACH”: will a homeowner know it\? In plain English: Air changes per hour/);
  assert.match(list[0].textContent, /“U-value”: will a homeowner know it\? In plain English: How much heat escapes/);
  assert.match(list[1].textContent, /“MVHR”: will a homeowner know it\?.*“PHPP”: will a homeowner know it\?/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="jargon"]'), 'its legend line shows');
  await appDom.closeApp(ctx.dom);
});

test('for an architect, only what an architect may not know is asked', async function () {
  var ctx = open([draft('doc-a', on('architect'))]);
  openLab(ctx);
  var text = allText(ctx, 'jargon');
  assert.match(text, /“PHPP”: will an architect know it\?/);
  assert.doesNotMatch(text, /U-value|MVHR|ACH/);
  await appDom.closeApp(ctx.dom);
});

test('with no audience in the brief, the reader is taken to be new to the subject', async function () {
  var ctx = open([draft('doc-a', { clearWriting: true })]);
  openLab(ctx);
  assert.match(allText(ctx, 'jargon'), /“MVHR”: will your reader know it\?/);
  await appDom.closeApp(ctx.dom);
});

test('a bare figure is asked “compared with what?”; a figure with no source is asked on its claim card', async function () {
  var ctx = open([draft('doc-a', on('homeowner'))]);
  openLab(ctx);
  var compare = cards(ctx, 'compare');
  assert.equal(compare.length, 1, 'only the tested 0.3 ACH has a card of its own; 0.1 has no unit');
  assert.match(compare[0].textContent, /“0\.3 ACH”: compared with what\? A typical home/);
  var claims = allText(ctx, 'claims');
  assert.match(claims, /“0\.15 W\/m²K”: where is it from: .*And compared with what\?/);
  await appDom.closeApp(ctx.dom);
});

test('the glossary is edited in Settings, kept with the settings, and read by the Lab', async function () {
  var ctx = open([draft('doc-a', on('homeowner'), ['Each home has a cavity closer and MVHR.'])]);
  openLab(ctx);
  byId(ctx, 'settingsBtn').click();
  byId(ctx, 'settingsTab-checks').click();
  var field = byId(ctx, 'settingJargonGlossary');
  assert.equal(field.tagName, 'TEXTAREA');
  assert.equal(field.value, '');
  setField(ctx, 'settingJargonGlossary', 'cavity closer = A strip that seals the gap round a window.\n\nMVHR = Fresh air in, warmth kept.\nmvhr = again');
  assert.equal(field.value, 'cavity closer = A strip that seals the gap round a window.\nMVHR = Fresh air in, warmth kept.', 'shown as kept');
  assert.deepEqual(storedSettings(ctx).jargonGlossary, [
    { term: 'cavity closer', gloss: 'A strip that seals the gap round a window.' },
    { term: 'MVHR', gloss: 'Fresh air in, warmth kept.' }
  ]);
  var text = allText(ctx, 'jargon');
  assert.match(text, /“cavity closer”: will a homeowner know it\? In plain English: A strip that seals the gap round a window\./);
  assert.match(text, /“MVHR”: will a homeowner know it\? In plain English: Fresh air in, warmth kept\./);
  await appDom.closeApp(ctx.dom);
});

test('“Edit the gloss” copies a term and its gloss into the glossary and opens it in Settings', async function () {
  var ctx = open([draft('doc-a', on('homeowner'), ['Every home has MVHR.'])]);
  openLab(ctx);
  var card = cards(ctx, 'jargon')[0];
  var edit = button(card, 'Edit the gloss of “MVHR”');
  assert.ok(edit, 'one for each term');
  edit.click();
  var saved = storedSettings(ctx).jargonGlossary;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].term, 'MVHR');
  assert.match(saved[0].gloss, /^Mechanical ventilation with heat recovery/);
  assert.equal(byId(ctx, 'settingsModal').classList.contains('wo-hidden'), false, 'Settings is open');
  assert.equal(byId(ctx, 'settingsTab-checks').getAttribute('aria-selected'), 'true', 'at Checks (DR6)');
  assert.equal(byId(ctx, 'settingsPanel-checks').classList.contains('wo-hidden'), false, 'Checks is shown');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'settingJargonGlossary'), 'at the glossary');
  assert.match(byId(ctx, 'settingJargonGlossary').value, /^MVHR = Mechanical ventilation/);
  await appDom.closeApp(ctx.dom);
});

test('the glossary is read back from storage, a bad value as none', async function () {
  var ctx = open([draft('doc-a', on('homeowner'), ['A cavity closer.'])], { jargonGlossary: [{ term: 'cavity closer', gloss: 'A seal.' }, 'junk'] });
  assert.equal(JSON.stringify(ctx.App.getState().settings.jargonGlossary), '[{"term":"cavity closer","gloss":"A seal."}]');
  openLab(ctx);
  assert.match(allText(ctx, 'jargon'), /In plain English: A seal\./);
  await appDom.closeApp(ctx.dom);
  var bad = open([draft('doc-a')], { jargonGlossary: 'cavity closer = x' });
  assert.equal(JSON.stringify(bad.App.getState().settings.jargonGlossary), '[]');
  await appDom.closeApp(bad.dom);
});
