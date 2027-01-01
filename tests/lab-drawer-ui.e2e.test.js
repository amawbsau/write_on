'use strict';

// The Lab drawer and its advice (src/lab-drawer-ui.js, ADR 0037), in jsdom: the guards the journeys for what
// each place does when all is well (ai-options.e2e, the Lab journeys) do not reach. The headline
// takes ask for one answer at a time and clear their "feedback only" line once that is off; the Lab
// drawer asks for its report when none is held.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var ON = { clearWriting: true };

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

test('no second answer is asked for while the takes asked for are awaited', async function () {
  var ctx = open();
  try {
    Object.assign(ctx.App.getState().settings, { provider: 'openai', apiKey: 'stand-in-not-a-key', model: 'gpt-test' });
    var calls = 0;
    var answer;
    ctx.win.fetch = function () {
      calls += 1;
      return new Promise(function (resolve) { answer = resolve; });
    };
    ideasTab(ctx, 'headlines');
    var first = ctx.App.askAiTakes();
    await appDom.settle(ctx);
    assert.equal(byId(ctx, 'ideasAiTakesBtn').disabled, true);
    assert.equal(await ctx.App.askAiTakes(), null);
    assert.equal(calls, 1);
    var content = JSON.stringify({ takes: ['Warm at last'] });
    answer({ ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: content } }] }); } });
    assert.deepEqual(Array.from((await first).takes), ['Warm at last']);
    assert.equal(byId(ctx, 'ideasAiTakesBtn').disabled, false);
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
