'use strict';

// The Lab drawer and its advice (src/lab-drawer-ui.js, ADR 0037), in jsdom: the guards the journeys for what
// each place does when all is well (ai-options.e2e, the Lab journeys) do not reach. The AI options fold
// stays quiet while one answer is awaited and clears its "feedback only" line once that is off; the Lab
// drawer asks for its report when none is held.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var ON = { clearWriting: true, pieceKind: 'marketing', brief: { audience: 'homeowner', awareness: 'problem', problem: 'cold bedrooms', oneThing: 'comfort all year' } };

function draft() {
  var rows = [['h1', 'A warm terrace'], ['p', 'The terrace was cold and damp.'], ['p', 'After the retrofit it was the best house on the street.']];
  return {
    id: 'doc-a', title: 'A warm terrace', updatedAt: 2, overflow: [], meta: ON,
    blocks: rows.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open() {
  return appDom.open({ drafts: { activeDocId: 'doc-a', docs: [draft()] } });
}

function ideasTab(ctx, name) {
  ctx.App.toggleLabDrawer(true);
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="' + name + '"]').click();
}

test('the "feedback only" line on the headline takes goes once the setting is off', async function () {
  var ctx = open();
  try {
    ctx.App.getState().settings.aiFeedbackOnly = true;
    ideasTab(ctx, 'headlines');
    assert.match(byId(ctx, 'ideasAiTakesStatus').textContent, /feedback only/);
    ctx.App.getState().settings.aiFeedbackOnly = false;
    ctx.doc.querySelector('[data-ideas-tab="headlines"]').click();
    assert.equal(byId(ctx, 'ideasAiTakesStatus').textContent, '');
    assert.equal(byId(ctx, 'ideasAiTakesBtn').disabled, false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a reader is not asked for while another answer is awaited, and none is asked for without a draft', async function () {
  var ctx = open();
  try {
    var state = ctx.App.getState();
    state.aiAsking = true;
    assert.equal(await ctx.App.askAiReader('sceptic'), null);
    assert.equal(byId(ctx, 'aiReadersStatus').textContent, '', 'it says nothing: the answer awaited is still coming');
    state.aiAsking = false;
    assert.equal(await ctx.App.askAiReader('sceptic'), null, 'with no provider set up, it says so');
    assert.match(byId(ctx, 'aiReadersStatus').textContent, /Choose an AI provider/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the Lab drawer asks for its report when none is held', async function () {
  var ctx = open();
  try {
    ctx.App.toggleLabDrawer(false);
    ctx.App.getState().labReport = null;
    ctx.App.toggleLabDrawer(true);
    assert.ok(ctx.App.getState().labReport, 'the report is made when the drawer opens');
    assert.ok(byId(ctx, 'labScores').children.length > 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
