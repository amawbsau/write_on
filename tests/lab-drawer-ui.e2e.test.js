'use strict';

// The Lab drawer and its advice (src/lab-drawer-ui.js, ADR 0037), in jsdom: the guards the journeys for what
// each place does when all is well (ai-options.e2e, problems-positioning.e2e, positioning-ladder.e2e, the
// Lab journeys) do not reach. The AI options fold stays quiet while one answer is awaited and clears its
// "feedback only" line once that is off; a typed positioning card is not overwritten by a redraw; the
// ladders ignore an empty field, a key that is no arrow, a press that is not on a name and a drop with no
// element under it; the Lab drawer asks for its report when none is held.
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

function addLadder(ctx, field) {
  byId(ctx, 'ladderField').value = field;
  byId(ctx, 'ladderForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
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

test('the positioning card keeps what is typed while a ladder redraws the tab', async function () {
  var ctx = open();
  try {
    ideasTab(ctx, 'positioning');
    var who = byId(ctx, 'positioningWho');
    who.value = 'Homeowners with a cold back bedroom';
    byId(ctx, 'positioningForm').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    addLadder(ctx, 'Passivhaus consultants, Wales');
    assert.equal(byId(ctx, 'ladderList').children.length, 1);
    assert.equal(who.value, 'Homeowners with a cold back bedroom', 'the redraw leaves the unsaved words');
    byId(ctx, 'positioningForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(ctx.win.WriteOnPositioning.card(ctx.App.getState().settings.positioning).who, 'Homeowners with a cold back bedroom');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the ladders ignore an empty field, a key that is no arrow, a press off a name and a drop with nothing under it', async function () {
  var ctx = open();
  try {
    ideasTab(ctx, 'positioning');
    addLadder(ctx, '   ');
    assert.equal(byId(ctx, 'ladderList').children.length, 0, 'an empty field draws nothing');
    addLadder(ctx, 'Passivhaus consultants, Wales');
    var form = byId(ctx, 'ladderList').querySelector('.wo-ladder-add');
    form.querySelector('input').value = 'Hafod Building Physics';
    form.dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    var names = function () {
      return Array.from(byId(ctx, 'ladderList').querySelectorAll('.wo-ladder-name'), function (b) { return b.textContent; });
    };
    assert.deepEqual(names(), ['You', 'Hafod Building Physics']);
    var you = byId(ctx, 'ladderList').querySelector('.is-you .wo-ladder-name');
    you.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    assert.deepEqual(names(), ['You', 'Hafod Building Physics'], 'a letter moves nothing');
    byId(ctx, 'ladderList').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    byId(ctx, 'ladderList').querySelector('.wo-ladder-head').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    assert.equal(ctx.doc.querySelector('.is-dragging'), null, 'a press off a name starts no drag');
    you.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
    assert.ok(ctx.doc.querySelector('.is-dragging'));
    ctx.doc.elementFromPoint = undefined;
    ctx.doc.dispatchEvent(new ctx.win.Event('pointerup', { bubbles: true }));
    assert.equal(ctx.doc.querySelector('.is-dragging'), null);
    assert.deepEqual(names(), ['You', 'Hafod Building Physics'], 'dropped on nothing, the name stays put');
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
