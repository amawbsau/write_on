'use strict';

// Feature or benefit, and you vs we (issue #42, slice CM3), in jsdom. Nothing shows while a draft
// has the clear writing and marketing checks off: no card, legend line, count or meter. Turned on,
// each paragraph's spec sentences with no "so what" are one Lab card, a spec line that says what
// it means for the reader is left alone, and the Marketing meter counts "you" against "we".
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var COPY = [
  'We design Passivhaus homes. Our homes reach 0.3 ACH airtightness. We fit MVHR with 90% heat recovery.',
  'Triple glazing, U-value 0.8 W/m²K, keeps you warm by the window, so you can sit there in January.',
  'The blower door test measured 0.4 ACH, so there are no draughts in your home.'
];

function draft(id, title, meta, copy) {
  return {
    id: id, title: title, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: meta || {},
    blocks: (copy || COPY).map(function (text, i) { return { id: id + '-b' + i, type: 'p', variants: [text], activeVariant: 0 }; })
  };
}

function open(docs) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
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

function benefitCards(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="benefits"]'));
}

function legendHasBenefits(ctx) {
  return Boolean(byId(ctx, 'labLensLegend').querySelector('[data-lens="benefits"]'));
}

function badge(ctx) {
  return Number(byId(ctx, 'labBadge').textContent);
}

test('with the checks off, spec copy shows no benefit card, legend line, count or meter', async function () {
  var ctx = open([draft('doc-a', 'Specs')]);
  openLab(ctx);
  assert.deepEqual(benefitCards(ctx), []);
  assert.equal(legendHasBenefits(ctx), false);
  assert.equal(shown(ctx, 'labMarketing'), false);
  assert.doesNotMatch(byId(ctx, 'labFindingsList').textContent, /so what/);
  await appDom.closeApp(ctx.dom);
});

test('turned on, a paragraph’s specs with no “so what” are one card; a spec that says what it means is not asked', async function () {
  var ctx = open([draft('doc-a', 'Specs'), draft('doc-b', 'Other')]);
  openLab(ctx);
  var before = badge(ctx);
  tick(ctx, 'labClearWritingToggle', true);
  var cards = benefitCards(ctx);
  assert.equal(cards.length, 1, 'only the first paragraph’s spec lines');
  assert.match(cards[0].textContent, /“0\.3 ACH”, “MVHR”: so what does that let them do or feel\?/);
  assert.doesNotMatch(cards[0].textContent, /Triple glazing|0\.4 ACH/);
  assert.equal(legendHasBenefits(ctx), true);
  assert.ok(badge(ctx) > before, 'the Lab’s count includes it');

  ctx.App.switchDraft('doc-b');
  assert.deepEqual(benefitCards(ctx), [], 'the other draft stays off');
  assert.equal(shown(ctx, 'labMarketing'), false);
  ctx.App.switchDraft('doc-a');
  tick(ctx, 'labClearWritingToggle', false);
  assert.deepEqual(benefitCards(ctx), [], 'turned off the same way, the cards go at once');
  assert.equal(shown(ctx, 'labMarketing'), false);
  await appDom.closeApp(ctx.dom);
});

test('the Marketing meter counts you and your against we, our and us', async function () {
  var ctx = open([draft('doc-a', 'Specs', { clearWriting: true })]);
  openLab(ctx);
  assert.equal(shown(ctx, 'labMarketing'), true);
  var meter = byId(ctx, 'labYouWe');
  assert.equal(meter.getAttribute('role'), 'meter');
  assert.equal(meter.getAttribute('aria-valuenow'), '50');
  assert.equal(meter.getAttribute('aria-valuetext'), '3 “you”, 3 “we”');
  assert.equal(byId(ctx, 'labYouWeCounts').textContent, 'you 3 · we 3');
  assert.equal(byId(ctx, 'labYouWeFill').style.width, '50%');
  assert.equal(byId(ctx, 'labYouWeText').textContent, 'Reader first: as much “you” as “we”.');
  await appDom.closeApp(ctx.dom);
});

test('a “we” draft is asked to turn round to the reader, and headings are not asked “so what”', async function () {
  var copy = ['We are architects. Our team has 20 years of experience. We love our work.'];
  var doc = draft('doc-a', 'We', { clearWriting: true }, copy);
  doc.blocks.unshift({ id: 'doc-a-h', type: 'h2', variants: ['Triple glazing'], activeVariant: 0 });
  var ctx = open([doc]);
  openLab(ctx);
  assert.equal(byId(ctx, 'labYouWeCounts').textContent, 'you 0 · we 4');
  assert.equal(byId(ctx, 'labYouWeFill').style.width, '0%');
  assert.match(byId(ctx, 'labYouWeText').textContent, /More “we” than “you”/);
  var text = benefitCards(ctx).map(function (c) { return c.textContent; }).join('\n');
  assert.match(text, /“years of experience”/);
  assert.doesNotMatch(text, /Triple glazing/, 'a heading names a topic; it is not asked');
  await appDom.closeApp(ctx.dom);
});
