'use strict';

// The AI's headline takes (issue #42, slice CM11), in jsdom. With the draft's checks on, a provider
// set up and the author asking each time: more takes on the Headlines tab. Nothing is sent without a
// provider, by itself, or with the checks off; only the heading's takes and the draft go, though the
// draft holds a brief stored before it was cut; with "AI gives feedback only" on, no take is offered.
// No journey reaches a real provider (the provider is a stand-in fetch) and no real key is used.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var shown = appDom.shown;
var byId = appDom.byId;

var BRIEF = { audience: 'homeowner', awareness: 'problem', problem: 'cold bedrooms', oneThing: 'comfort all year' };

function draft(meta) {
  var texts = [['h1', 'A warm terrace'], ['p', 'The terrace was cold and damp.'], ['p', 'After the retrofit it was the best house on the street.']];
  return {
    id: 'doc-a', title: 'A warm terrace', updatedAt: 2, overflow: [], meta: meta,
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta) {
  return appDom.open({ drafts: { activeDocId: 'doc-a', docs: [draft(meta)] } });
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 150); });
}

function texts(nodes) {
  return Array.from(nodes, function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); });
}

function toasts(ctx) {
  return texts(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).join(' | ');
}

/** A stand-in provider that answers `content` and records what was sent. */
function provider(ctx, content) {
  var asked = [];
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'stand-in-not-a-key';
  s.model = 'gpt-test';
  ctx.win.fetch = async function (url, init) {
    asked.push(JSON.parse(init.body).messages.map(function (m) { return m.content; }).join('\n'));
    return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: content } }] }); } };
  };
  return asked;
}

function noProvider(ctx) {
  var sent = { count: 0 };
  ctx.win.fetch = async function () { sent.count += 1; return { ok: false, status: 500, text: async function () { return ''; } }; };
  return sent;
}

function openHeadlines(ctx) {
  ctx.App.toggleLabDrawer(true);
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="headlines"]').click();
}

var ON = { clearWriting: true, brief: BRIEF };

var TAKES = JSON.stringify({ takes: ['Warm all winter in a Victorian terrace', 'A warm terrace', 'No more cold bedrooms'] });

test('with the checks off, there is no way to the takes, and asking for them sends nothing', async function () {
  var ctx = open({ brief: BRIEF });
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(ctx, 'labIdeasBtn'), false);
    var asked = provider(ctx, TAKES);
    assert.equal(await ctx.App.askAiTakes(), null);
    assert.equal(asked.length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('more takes: nothing is sent without a provider; it says where to choose one', async function () {
  var ctx = open(ON);
  try {
    var sent = noProvider(ctx);
    openHeadlines(ctx);
    assert.equal(shown(ctx, 'ideasAiTakes'), true);
    byId(ctx, 'ideasAiTakesBtn').click();
    await settle();
    assert.equal(sent.count, 0);
    assert.match(byId(ctx, 'ideasAiTakesStatus').textContent, /Settings, AI/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('more takes: asked for, they come back new to the heading, and one is added only when chosen', async function () {
  var ctx = open(ON);
  try {
    var asked = provider(ctx, TAKES);
    openHeadlines(ctx);
    assert.equal(asked.length, 0, 'nothing is sent until asked');
    byId(ctx, 'ideasAiTakesBtn').click();
    await settle();
    assert.equal(asked.length, 1);
    assert.match(asked[0], /takes so far:\n- A warm terrace/);
    assert.doesNotMatch(asked[0], /brief|Homeowner|cold bedrooms|comfort all year/i, 'nothing of the stored brief');
    assert.match(asked[0], /The terrace was cold and damp\./);
    var items = ctx.doc.querySelectorAll('#ideasAiTakesList .wo-shelf-item span');
    assert.deepEqual(texts(items), ['Warm all winter in a Victorian terrace', 'No more cold bedrooms']);
    var heading = ctx.App.getState().docs[0].blocks[0];
    assert.equal(heading.variants.length, 1, 'nothing is added by itself');
    assert.match(toasts(ctx), /2 new takes from your AI/);
    ctx.doc.querySelector('#ideasAiTakesList button').click();
    assert.deepEqual(Array.from(heading.variants), ['A warm terrace', 'Warm all winter in a Victorian terrace']);
    assert.deepEqual(texts(ctx.doc.querySelectorAll('#ideasAiTakesList .wo-shelf-item span')), ['No more cold bedrooms']);
    assert.equal(ctx.doc.querySelectorAll('#ideasTakesBody tr').length, 2);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with "AI gives feedback only" on, no takes are asked for: it says why', async function () {
  var ctx = open(ON);
  try {
    var asked = provider(ctx, TAKES);
    ctx.App.getState().settings.aiFeedbackOnly = true;
    openHeadlines(ctx);
    assert.equal(byId(ctx, 'ideasAiTakesBtn').disabled, true);
    assert.match(byId(ctx, 'ideasAiTakesStatus').textContent, /feedback only/);
    await ctx.App.askAiTakes();
    assert.equal(asked.length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a provider that fails gives no takes and says so', async function () {
  var ctx = open(ON);
  try {
    provider(ctx, TAKES);
    ctx.win.fetch = async function () { throw new Error('offline'); };
    openHeadlines(ctx);
    assert.equal(await ctx.App.askAiTakes(), null);
    assert.match(toasts(ctx), /didn’t answer/);
    assert.equal(ctx.doc.querySelectorAll('#ideasAiTakesList li').length, 0);
    assert.equal(byId(ctx, 'ideasAiTakesBtn').disabled, false, 'and can be asked again');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
