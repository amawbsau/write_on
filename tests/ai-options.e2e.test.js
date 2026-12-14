'use strict';

// The AI-key options (issue #42, slice CM11), in jsdom. With the draft's checks on, a provider
// set up and the author asking each time: more headline takes on the Headlines tab, a sceptic's
// objections and the brief's reader under the Lab's Marketing meter. Nothing is sent without a
// provider, by itself, or with the checks off; the proof shelf and customer words go only while
// their own setting (off by default) is on; with "AI gives feedback only" on, no take is offered.
// No journey reaches a real provider (the provider is a stand-in fetch) and no real key is used.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var BRIEF = { audience: 'homeowner', awareness: 'problem', problem: 'cold bedrooms', oneThing: 'comfort all year' };

function draft(meta) {
  var texts = [['h1', 'A warm terrace'], ['p', 'The terrace was cold and damp.'], ['p', 'After the retrofit it was the best house on the street.']];
  return {
    id: 'doc-a', title: 'A warm terrace', updatedAt: 2, overflow: [], meta: meta,
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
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

var REPORT = JSON.stringify({
  saying: 'I doubt it is really the best. Try: "A warmer house".',
  comments: [
    { quote: 'the best house on the street', comment: 'Best by what measure? Was it measured?', suggestion: 'a warmer house' },
    { quote: 'nothing like this', comment: 'Not in the draft.' }
  ]
});

test('with the checks off, the AI options are nowhere to be seen', async function () {
  var ctx = open({ brief: BRIEF });
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(ctx, 'labMarketing'), false);
    assert.equal(shown(ctx, 'labIdeasBtn'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the shelves setting is off by default and says what it sends and where', async function () {
  var ctx = open(ON);
  try {
    assert.equal(ctx.App.getState().settings.aiSendShelves, false);
    assert.equal(byId(ctx, 'settingAiSendShelves').checked, false);
    var note = byId(ctx, 'settingAiSendShelvesNote').textContent;
    assert.match(note, /proof shelf/);
    assert.match(note, /customer words/);
    assert.match(note, /AI provider/);
    assert.match(note, /Write_On’s server/);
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
    assert.match(asked[0], /For: Homeowner/);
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

test('a sceptic’s objections: the draft and brief go, not the shelves; comments are pinned and carry no wording', async function () {
  var ctx = open(ON);
  try {
    var asked = provider(ctx, REPORT);
    var s = ctx.App.getState().settings;
    s.proofShelf = [{ kind: 'measured', text: 'PROOF-ON-THE-SHELF', source: '' }];
    s.customerWords = ['WORDS-OF-THE-READER'];
    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(ctx, 'labAiReaders'), true);
    assert.equal(asked.length, 0, 'nothing is sent by itself');
    byId(ctx, 'aiScepticBtn').click();
    await settle();
    assert.equal(asked.length, 1);
    assert.match(asked[0], /sceptical reader/);
    assert.match(asked[0], /For: Homeowner/);
    assert.match(asked[0], /the best house on the street/);
    assert.doesNotMatch(asked[0], /PROOF-ON-THE-SHELF|WORDS-OF-THE-READER/, 'the shelves stay until their setting is on');
    assert.equal(shown(ctx, 'aiReadersBody'), true);
    assert.equal(byId(ctx, 'aiReadersTitle').textContent, 'A sceptic’s objections');
    assert.equal(byId(ctx, 'aiReadersSaying').textContent, 'I doubt it is really the best.');
    assert.deepEqual(texts(ctx.doc.querySelectorAll('#aiReadersList .wo-reader-comment')), ['Best by what measure? Was it measured?']);
    assert.doesNotMatch(byId(ctx, 'aiReadersBody').textContent, /warmer house|nothing like this/);
    assert.match(toasts(ctx), /Sceptic’s objections: 1 comment/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with the shelves setting on, the sceptic gets the proof shelf and the brief’s reader the customer words', async function () {
  var ctx = open(ON);
  try {
    var asked = provider(ctx, REPORT);
    var s = ctx.App.getState().settings;
    s.proofShelf = [{ kind: 'measured', text: 'PROOF-ON-THE-SHELF', source: 'PHPP' }];
    s.customerWords = ['WORDS-OF-THE-READER'];
    var box = byId(ctx, 'settingAiSendShelves');
    box.checked = true;
    box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(s.aiSendShelves, true);
    ctx.App.toggleLabDrawer(true);
    byId(ctx, 'aiScepticBtn').click();
    await settle();
    assert.match(asked[0], /PROOF-ON-THE-SHELF \(PHPP\)/);
    assert.doesNotMatch(asked[0], /WORDS-OF-THE-READER/);
    assert.equal(byId(ctx, 'aiPersonaBtn').textContent, 'Read as: Homeowner');
    byId(ctx, 'aiPersonaBtn').click();
    await settle();
    assert.match(asked[1], /as this reader: Homeowner \(Knows the problem\)/);
    assert.match(asked[1], /WORDS-OF-THE-READER/);
    assert.doesNotMatch(asked[1], /PROOF-ON-THE-SHELF/);
    assert.equal(byId(ctx, 'aiReadersTitle').textContent, 'The brief’s reader: Homeowner');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the brief’s reader needs an audience in the brief, and nothing goes without a provider', async function () {
  var ctx = open({ clearWriting: true });
  try {
    var sent = noProvider(ctx);
    ctx.App.toggleLabDrawer(true);
    byId(ctx, 'aiPersonaBtn').click();
    await settle();
    assert.equal(sent.count, 0);
    assert.match(byId(ctx, 'aiReadersStatus').textContent, /Settings, AI/);
    provider(ctx, REPORT);
    var fetched = 0;
    var real = ctx.win.fetch;
    ctx.win.fetch = function (u, i) { fetched += 1; return real(u, i); };
    assert.equal(byId(ctx, 'aiPersonaBtn').textContent, 'The brief’s reader');
    byId(ctx, 'aiPersonaBtn').click();
    await settle();
    assert.equal(fetched, 0);
    assert.match(byId(ctx, 'aiReadersStatus').textContent, /who it’s for in the brief/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a provider that fails leaves the report as it was and says so', async function () {
  var ctx = open(ON);
  try {
    provider(ctx, REPORT);
    ctx.win.fetch = async function () { throw new Error('offline'); };
    ctx.App.toggleLabDrawer(true);
    var report = await ctx.App.askAiReader('sceptic');
    assert.equal(report, null);
    assert.equal(shown(ctx, 'aiReadersBody'), false);
    assert.match(toasts(ctx), /didn’t answer/);
    var res = await ctx.App.askAiTakes();
    assert.equal(res, null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a sceptic’s objections from a Claude reply with a thinking block first are shown; a cut-off one says so (WH12b)', async function () {
  var ctx = open(ON);
  try {
    var s = ctx.App.getState().settings;
    s.provider = 'anthropic';
    s.apiKey = 'stand-in-not-a-key';
    s.model = 'claude-opus-5-5';
    var stop = 'end_turn';
    var sent = [];
    ctx.win.fetch = async function (url, init) {
      sent.push(JSON.parse(init.body));
      var reply = { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: stop === 'end_turn' ? REPORT : REPORT.slice(0, 40) }], stop_reason: stop };
      return { ok: true, status: 200, text: async function () { return JSON.stringify(reply); } };
    };
    ctx.App.toggleLabDrawer(true);
    var report = await ctx.App.askAiReader('sceptic');
    assert.equal(report.comments.length, 1);
    assert.equal(sent[0].max_tokens, 8000, 'the AI readers ask for the report’s limit (WH12c)');
    assert.equal(byId(ctx, 'aiReadersSaying').textContent, 'I doubt it is really the best.');

    stop = 'max_tokens';
    assert.equal(await ctx.App.askAiReader('sceptic'), null);
    assert.match(toasts(ctx), /cut off before it finished/);
    assert.equal(byId(ctx, 'aiReadersSaying').textContent, 'I doubt it is really the best.', 'the report is as it was');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
