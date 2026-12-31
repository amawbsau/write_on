'use strict';

// Plan checks are cut (stream #420, removal 8; docs/CUT.md), in jsdom: the Lab has no Plan section,
// a draft's experiment cards and other readers (meta.experiments, meta.readers, ADR 0020) are
// carried untouched, and an estimate pad already in a draft is an ordinary code block.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Core = require('../src/core.js');
var byId = appDom.byId;

// As stored before the cut, with fields and a role the app never knew.
var CARDS = [{ id: 'x1', belief: 'Architects will pay', result: '', later: 1 }];
var READERS = [{ role: 'blocks', who: 'Planning officer', cares: 'street elevation', later: 1 }, { role: 'audits', who: 'Auditor' }];
var PAD = '```estimate\nHousing associations in Wales: 30 to 40 · NHF list\n× fee: £8k to £20k · our fees\n```';

function draft(meta) {
  var blocks = [{ id: 'b0', type: 'p', variants: ['We survey before we design.'], activeVariant: 0 }];
  var pad = Core.parseWorkingMarkdown('# T\n\n' + PAD, { id: 'tmp' }).blocks.filter(function (b) { return b.type === 'code'; });
  return { id: 'doc-a', title: 'Retrofit proposal', updatedAt: 2, overflow: [], meta: meta, blocks: blocks.concat(pad) };
}

function meta() {
  return JSON.parse(JSON.stringify({ clearWriting: true, brief: { oneThing: 'Retrofit now' }, experiments: CARDS, readers: READERS }));
}

function open(m) {
  var ctx = appDom.open({ drafts: [draft(m || meta())] });
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

async function storedDoc(ctx) {
  await appDom.settle(ctx);
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0];
}

function plain(v) {
  return JSON.parse(JSON.stringify(v)); // out of the page's realm
}

test('the Lab has no Plan section, and nothing of experiment cards or estimate pads is in the app', async function () {
  var ctx = open();
  try {
    assert.equal(byId(ctx, 'labPlan'), null);
    assert.equal(ctx.doc.querySelector('[id^="plan"]'), null);
    assert.equal(ctx.win.WriteOnExperiments, undefined);
    assert.equal(ctx.win.WriteOnEstimates, undefined);
    assert.doesNotMatch(ctx.doc.body.textContent, /Experiment card|Estimate pad|Lab’s Plan/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the cards and the other readers are carried untouched: a change in Source view, the checks turned off and on, a backup', async function () {
  var ctx = open();
  try {
    byId(ctx, 'sourceToggleBtn').click();
    var source = byId(ctx, 'sourceTextarea');
    assert.doesNotMatch(source.value, /Architects will pay|Planning officer/, 'they are not in the text');
    source.value = source.value.replace('survey', 'measure');
    source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    byId(ctx, 'sourceToggleBtn').click();
    byId(ctx, 'labClearWritingToggle').click();
    byId(ctx, 'labClearWritingToggle').click();
    byId(ctx, 'backupDraftsBtn').click();
    var doc = await storedDoc(ctx);
    assert.match(JSON.stringify(doc.blocks), /We measure before/);
    assert.deepEqual(doc.meta.experiments, CARDS);
    assert.deepEqual(doc.meta.readers, READERS);
    assert.deepEqual(plain(ctx.App.getDoc().meta.experiments), CARDS);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('an estimate pad already in a draft stays as fenced text through opening, editing, saving and exporting', async function () {
  var ctx = open();
  try {
    var code = ctx.doc.querySelector('.wo-block[data-block-id="' + ctx.App.getDoc().blocks[1].id + '"]');
    assert.match(code.textContent, /Housing associations in Wales: 30 to 40 · NHF list/);
    byId(ctx, 'sourceToggleBtn').click();
    var source = byId(ctx, 'sourceTextarea');
    assert.ok(source.value.indexOf(PAD) !== -1, 'the pad is in the source');
    source.value = source.value.replace('£20k', '£25k');
    source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    byId(ctx, 'sourceToggleBtn').click();
    var doc = await storedDoc(ctx);
    assert.equal(doc.blocks[1].type, 'code');
    assert.equal(doc.blocks[1].lang, 'estimate');
    var edited = PAD.replace('£20k', '£25k');
    assert.ok(Core.serializeWorkingMarkdown(doc).indexOf(edited) !== -1, 'the working .md');
    assert.ok(Core.serializeCleanMarkdown(doc).indexOf(edited) !== -1, 'the clean export');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
