'use strict';

// The brief card and the draft's switch for the clear writing and marketing checks (issue #42,
// slice CM1), in jsdom: opened from the Lab and from Publish Studio, saved with the draft, read
// back at boot, closed with Esc to the button that opened it. A draft starts with the checks off,
// nothing of the stream shows while they are off, and turning them on in one draft leaves the
// others off.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';

function open(storage) {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function setField(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

function tick(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function escape(ctx) {
  var target = ctx.doc.activeElement || ctx.doc.body;
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

function openLab(ctx) {
  if (!shown(ctx, 'labDrawer')) byId(ctx, 'labToggleBtn').click();
}

async function storedDocs(ctx) {
  await new Promise(function (resolve) { setTimeout(resolve, 260); });
  return JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs;
}

function storedDoc(docs, id) {
  return docs.filter(function (d) { return d.id === id; })[0];
}

test('a new draft has the checks off, no brief, and nothing of the stream shows', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  var draft = ctx.App.getDoc();
  openLab(ctx);
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, false);
  assert.ok(byId(ctx, 'labBriefBtn'), 'the Brief button is in the Lab');
  assert.equal(shown(ctx, 'labBriefSummary'), false, 'no brief line while the checks are off');
  var stored = storedDoc(await storedDocs(ctx), draft.id);
  assert.equal('clearWriting' in stored.meta, false, 'nothing stored for a draft with the checks off');
  assert.equal('brief' in stored.meta, false, 'nothing stored for a draft without a brief');
  assert.equal(ctx.win.WriteOnBrief.forChecks(draft.meta), null, 'later checks get nothing');
  await appDom.closeApp(ctx.dom);
});

test('the Brief button in the Lab opens the form; a brief is saved with the draft, and Esc closes it to the button', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  var draft = ctx.App.getDoc();
  openLab(ctx);
  byId(ctx, 'labBriefBtn').click();
  assert.equal(shown(ctx, 'briefModal'), true);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'briefHeading'), 'focus moves into the form');
  assert.deepEqual(Array.prototype.map.call(byId(ctx, 'briefAudience').options, function (o) { return o.textContent; }),
    ['Not set', 'Homeowner', 'Architect', 'Developer', 'Housing association', 'Council', 'In my own words']);
  assert.deepEqual(Array.prototype.map.call(byId(ctx, 'briefAwareness').options, function (o) { return o.textContent; }),
    ['Not set', 'Unaware', 'Knows the problem', 'Knows the solutions', 'Knows this', 'Ready']);
  assert.equal(shown(ctx, 'briefAudienceOwn'), false, 'own words only once chosen');
  setField(ctx, 'briefAudience', 'own');
  assert.equal(shown(ctx, 'briefAudienceOwn'), true);
  setField(ctx, 'briefAudienceOwn', 'Self-builders');
  setField(ctx, 'briefAwareness', 'problem');
  setField(ctx, 'briefProblem', 'Our house is cold and the bills keep rising');
  setField(ctx, 'briefOneThing', 'A Passivhaus retrofit makes it warm for little heating');
  setField(ctx, 'briefProof', 'Measured: 18 kWh/m²a in the first winter');
  setField(ctx, 'briefCallToAction', 'Book a site visit');
  setField(ctx, 'briefTone', 'Warm, plain');
  byId(ctx, 'briefCallToAction').focus();
  escape(ctx);
  assert.equal(shown(ctx, 'briefModal'), false, 'Esc closes the form');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'labBriefBtn'), 'focus returns to the Brief button');
  assert.equal(shown(ctx, 'labDrawer'), true, 'the Lab stays open');

  var stored = storedDoc(await storedDocs(ctx), draft.id);
  assert.deepEqual(stored.meta.brief, {
    audience: 'own', audienceOwn: 'Self-builders', awareness: 'problem',
    problem: 'Our house is cold and the bills keep rising',
    oneThing: 'A Passivhaus retrofit makes it warm for little heating',
    proof: 'Measured: 18 kWh/m²a in the first winter', callToAction: 'Book a site visit', tone: 'Warm, plain'
  });
  assert.equal('clearWriting' in stored.meta, false, 'filling in a brief does not turn the checks on');
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, false);
  assert.equal(shown(ctx, 'labBriefSummary'), false, 'still nothing shows while the checks are off');
  await appDom.closeApp(ctx.dom);
});

test('turning the checks on in one draft leaves the others off, and the Lab shows the brief only for it', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  var first = ctx.App.getDoc();
  ctx.App.createNewDraft();
  var second = ctx.App.getDoc();
  openLab(ctx);
  byId(ctx, 'labBriefBtn').click();
  setField(ctx, 'briefAudience', 'architect');
  setField(ctx, 'briefOneThing', 'Warm rooms');
  tick(ctx, 'briefChecksToggle', true);
  escape(ctx);
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, true, 'the Lab’s switch follows the card’s');
  assert.equal(shown(ctx, 'labBriefSummary'), true);
  assert.match(byId(ctx, 'labBriefSummary').textContent, /For\s*Architect/);
  assert.match(byId(ctx, 'labBriefSummary').textContent, /One thing\s*Warm rooms/);
  assert.equal(ctx.win.WriteOnBrief.forChecks(second.meta).audienceLabel, 'Architect');

  ctx.App.switchDraft(first.id);
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, false, 'the other draft is still off');
  assert.equal(shown(ctx, 'labBriefSummary'), false);
  byId(ctx, 'labBriefBtn').click();
  assert.equal(byId(ctx, 'briefChecksToggle').checked, false);
  assert.equal(byId(ctx, 'briefOneThing').value, '', 'and has no brief');
  escape(ctx);

  var docs = await storedDocs(ctx);
  assert.equal(storedDoc(docs, second.id).meta.clearWriting, true);
  assert.equal('clearWriting' in storedDoc(docs, first.id).meta, false);

  ctx.App.switchDraft(second.id);
  tick(ctx, 'labClearWritingToggle', false);
  assert.equal(shown(ctx, 'labBriefSummary'), false, 'turned off the same way');
  assert.equal('clearWriting' in storedDoc(await storedDocs(ctx), second.id).meta, false);
  assert.equal(storedDoc(await storedDocs(ctx), second.id).meta.brief.oneThing, 'Warm rooms', 'the brief stays');
  await appDom.closeApp(ctx.dom);
});

test('a brief and the switch are read back at boot; a draft without a brief, or with a bad one, reads as empty', async function () {
  var withBrief = {
    id: 'doc-brief', title: 'Retrofit', updatedAt: 2, blocks: [{ id: 'b1', type: 'p', variants: ['Warm'], activeVariant: 0 }],
    overflow: [], meta: { clearWriting: true, brief: { audience: 'council', awareness: 'ready', oneThing: 'Warm homes', tone: 7 } }
  };
  var bad = {
    id: 'doc-bad', title: 'Bad', updatedAt: 1, blocks: [{ id: 'b2', type: 'p', variants: ['Cold'], activeVariant: 0 }],
    overflow: [], meta: { clearWriting: 'yes', brief: 'not a brief' }
  };
  var bare = {
    id: 'doc-bare', title: 'Bare', updatedAt: 0, blocks: [{ id: 'b3', type: 'p', variants: ['Old'], activeVariant: 0 }], overflow: []
  };
  var ctx = open({ writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-brief', docs: [withBrief, bad, bare] }) });
  openLab(ctx);
  assert.equal(byId(ctx, 'labClearWritingToggle').checked, true);
  assert.match(byId(ctx, 'labBriefSummary').textContent, /For\s*Council/);
  byId(ctx, 'labBriefBtn').click();
  assert.equal(byId(ctx, 'briefAudience').value, 'council');
  assert.equal(byId(ctx, 'briefAwareness').value, 'ready');
  assert.equal(byId(ctx, 'briefOneThing').value, 'Warm homes');
  assert.equal(byId(ctx, 'briefTone').value, '7');
  assert.equal(byId(ctx, 'briefChecksToggle').checked, true);
  escape(ctx);

  ['doc-bad', 'doc-bare'].forEach(function (id) {
    ctx.App.switchDraft(id);
    assert.equal(byId(ctx, 'labClearWritingToggle').checked, false, id + ': off');
    assert.equal(shown(ctx, 'labBriefSummary'), false, id + ': nothing shows');
    byId(ctx, 'labBriefBtn').click();
    assert.equal(byId(ctx, 'briefAudience').value, '', id + ': empty');
    assert.equal(byId(ctx, 'briefProblem').value, '', id + ': empty');
    assert.equal(byId(ctx, 'briefChecksToggle').checked, false, id + ': off in the card');
    escape(ctx);
  });
  await appDom.closeApp(ctx.dom);
});

test('Publish Studio opens the brief; Esc closes the brief to its button and leaves Publish Studio open', async function () {
  var ctx = open();
  byId(ctx, 'publishModalBtn').click();
  assert.equal(shown(ctx, 'publishModal'), true);
  byId(ctx, 'publishBriefBtn').focus();
  byId(ctx, 'publishBriefBtn').click();
  assert.equal(shown(ctx, 'briefModal'), true);
  assert.equal(byId(ctx, 'publishModal').hasAttribute('inert'), true, 'Publish Studio waits behind the brief');
  setField(ctx, 'briefCallToAction', 'Subscribe');
  escape(ctx);
  assert.equal(shown(ctx, 'briefModal'), false);
  assert.equal(shown(ctx, 'publishModal'), true, 'Publish Studio is still open');
  assert.equal(byId(ctx, 'publishModal').hasAttribute('inert'), false);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'publishBriefBtn'), 'focus returns to the Brief button');
  assert.equal(ctx.App.getDoc().meta.brief.callToAction, 'Subscribe');
  escape(ctx);
  assert.equal(shown(ctx, 'publishModal'), false, 'a second Esc closes Publish Studio');
  assert.equal(byId(ctx, 'appRoot').querySelectorAll('[inert]').length, 0, 'nothing is left inert');
  await appDom.closeApp(ctx.dom);
});

test('the × closes the brief, and the brief and switch survive editing the draft in Source', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  openLab(ctx);
  byId(ctx, 'labBriefBtn').click();
  setField(ctx, 'briefOneThing', 'Warm rooms');
  tick(ctx, 'briefChecksToggle', true);
  byId(ctx, 'closeBriefBtn').click();
  assert.equal(shown(ctx, 'briefModal'), false);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'labBriefBtn'));
  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  assert.equal(ctx.App.getDoc().meta.brief.oneThing, 'Warm rooms');
  assert.equal(ctx.App.getDoc().meta.clearWriting, true);
  await appDom.closeApp(ctx.dom);
});
