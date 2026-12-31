'use strict';

// The shelves are cut (stream #420, removal 11; docs/CUT.md), in jsdom: no Proof shelf, Customer
// words or Swipe file tab, no offer from them on a claim's or a feature's card, no starter card
// made from customer words, and no switch that sends them to an AI provider. What is stored stays:
// all six synced lists are carried as they are (src/synced-lists.js, ADR 0094), on the device and
// through sync, though no screen reads any of them.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var NAMES = ['proofShelf', 'customerWords', 'swipeFile', 'problemLog', 'positioning', 'lawWeek'];

// As the screens stored them, with what their tidiers would have dropped or rewritten: a field
// they never had, a kind they didn't know, spaces, a repeat in another case, a blank.
function mine() {
  return {
    proofShelf: [{ kind: 'measured', text: 'PROOF-ON-THE-SHELF  here', source: 'PHPP', more: 1 }, { kind: 'result', text: 'proof-on-the-shelf  HERE', source: '' }],
    customerWords: ['WORDS-OF-THE-READER', '  cold feet  ', ''],
    swipeFile: [{ text: 'SWIPED-LINE', note: 'Bernbach' }, { note: 'only a note' }],
    problemLog: [{ text: 'PROBLEM-IN-THE-LOG', heard: 'twice' }],
    positioning: [{ kind: 'word', text: 'CARD-WORD' }],
    lawWeek: [{ kind: 'note', law: 'focus', text: 'LAW-NOTE' }]
  };
}

var THEIRS = {
  proofShelf: [{ kind: 'result', text: 'From the phone.', source: '' }], customerWords: ['from the phone'],
  swipeFile: [{ text: 'Think small.', note: '' }], problemLog: [{ text: 'their problem' }],
  positioning: [{ kind: 'for', text: 'landlords' }], lawWeek: [{ kind: 'start', text: '2026-12-01' }]
};

var MARK = /PROOF-ON-THE-SHELF|proof-on-the-shelf|WORDS-OF-THE-READER|cold feet|SWIPED-LINE|PROBLEM-IN-THE-LOG|CARD-WORD|LAW-NOTE/;

var COPY = [
  'We are the best retrofit designers in Wales.',
  'Triple-glazed timber windows.'
];

function draft() {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [],
    meta: { clearWriting: true, pieceKind: 'marketing', brief: { audience: 'homeowner', awareness: 'problem', problem: 'cold bedrooms' } },
    blocks: COPY.map(function (t, i) { return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 }; })
  };
}

function open(settings, server, drafts) {
  return appDom.open({
    drafts: drafts || [draft()],
    settings: settings,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
}

function record(lists) {
  return { shelves: JSON.parse(JSON.stringify(lists)), head: 'p1', updatedAt: 1 };
}

function lists(from) {
  var out = {};
  NAMES.forEach(function (name) { out[name] = JSON.parse(JSON.stringify(from[name])); });
  return out;
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

/** A change to the settings made from a screen that stays. */
function changeASetting(ctx) {
  byId(ctx, 'settingAiFeedbackOnly').click();
}

async function synced(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await appDom.settle(ctx);
}

function puts(server) {
  return server.calls.filter(function (c) { return c.key === 'PUT /api/shelves'; });
}

function cards(ctx, lens) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

function buttons(card) {
  return Array.from(card.querySelectorAll('button'), function (b) { return b.textContent; });
}

test('nothing of the shelves is in the app, though all of them are full', async function () {
  var ctx = open(mine());
  try {
    ctx.App.toggleLabDrawer(true);
    byId(ctx, 'labIdeasBtn').click();
    var tabs = Array.from(ctx.doc.querySelectorAll('[data-ideas-tab]'), function (b) { return b.textContent; });
    assert.deepEqual(tabs, ['Prompt cards', 'Scaffolds', 'Headlines', 'Shrink ladder']);
    assert.equal(ctx.doc.querySelector('[id^="proof"], [id^="words"], [id^="swipe"], #settingAiSendShelves, #ideasProof, #ideasWords, #ideasSwipe'), null);
    assert.equal(ctx.win.WriteOnShelves, undefined);
    var page = ctx.doc.body.cloneNode(true);
    Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
    assert.doesNotMatch(page.textContent, /proof shelf|customer words|swipe file/i);
    assert.doesNotMatch(page.textContent, MARK);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('claim and feature cards keep their question and actions, with no offer; a claim with no proof still asks who else says so', async function () {
  var ctx = open(mine());
  try {
    ctx.App.toggleLabDrawer(true);
    var claim = cards(ctx, 'claims')[0];
    var feature = cards(ctx, 'benefits')[0];
    assert.equal(ctx.doc.querySelector('.wo-shelf-offer'), null);
    assert.match(claim.querySelector('.wo-social-proof').textContent, /^Who else says so\? Name a client, a measured result or a certificate.*\(Cialdini, social proof\)\.$/);
    assert.equal(feature.querySelector('.wo-social-proof'), null);
    assert.ok(buttons(claim).indexOf('Ignore') !== -1, buttons(claim).join(' | '));
    assert.ok(buttons(claim).some(function (b) { return /Backed/.test(b); }), buttons(claim).join(' | '));
    assert.ok(buttons(feature).indexOf('Ignore') !== -1);
    assert.equal(buttons(claim).concat(buttons(feature)).filter(function (b) { return /shelf|words…|Add after/i.test(b); }).length, 0);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a claim that names who vouches for it is not asked', async function () {
  var named = draft();
  named.blocks[0].variants = ['Certified by the Passivhaus Institute, we are the best retrofit designers in Wales.'];
  var ctx = open({}, null, [named]);
  try {
    ctx.App.toggleLabDrawer(true);
    assert.equal(cards(ctx, 'claims').length, 1);
    assert.equal(ctx.doc.querySelector('.wo-social-proof'), null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('all six lists are carried on the device: a change to the settings leaves every entry and field as it was', async function () {
  var ctx = open(Object.assign({ aiSendShelves: true }, mine()));
  try {
    changeASetting(ctx);
    await appDom.settle(ctx);
    var stored = storedSettings(ctx);
    assert.equal(stored.aiFeedbackOnly, true, 'the settings were written');
    assert.deepEqual(lists(stored), mine());
    assert.equal(stored.aiSendShelves, true, 'the switch’s setting stays stored');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('this device’s lists still go to the account, and a save never empties or changes what is there', async function () {
  var server = fakeServer(WRITER);
  server.shelves = record(THEIRS);
  var ctx = open(mine(), server);
  try {
    await synced(ctx);
    changeASetting(ctx);
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    assert.equal(puts(server).length, 1, 'saved once, from this page');
    NAMES.forEach(function (name) {
      var there = server.shelves.shelves[name];
      THEIRS[name].concat(mine()[name]).forEach(function (entry) {
        // Two entries of one name are one to the merge (src/synced-lists.js): none goes missing.
        assert.ok(there.some(function (e) { return JSON.stringify(e) === JSON.stringify(entry); }), name + ' ' + JSON.stringify(entry));
      });
      assert.deepEqual(storedSettings(ctx)[name], there, name + ' here is what the account has');
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a device with nothing on it takes the account’s lists and saves nothing over them, at any later pass', async function () {
  var server = fakeServer(WRITER);
  server.shelves = record(mine());
  var ctx = open({}, server);
  try {
    await synced(ctx);
    changeASetting(ctx);
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    assert.deepEqual(puts(server), []);
    assert.deepEqual(server.shelves.shelves, mine());
    assert.deepEqual(lists(storedSettings(ctx)), mine());
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the sceptic and the persona reader send the draft and its brief, and nothing from the lists, though the old switch is stored on', async function () {
  var ctx = open(Object.assign({ aiSendShelves: true }, mine()));
  try {
    var asked = [];
    var s = ctx.App.getState().settings;
    Object.assign(s, { provider: 'openai', apiKey: 'stand-in-not-a-key', model: 'gpt-test' });
    ctx.win.fetch = async function (url, init) {
      asked.push(init.body);
      var reply = JSON.stringify({ saying: 'Hm.', comments: [] });
      return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: reply } }] }); } };
    };
    ctx.App.toggleLabDrawer(true);
    await ctx.App.askAiReader('sceptic');
    await ctx.App.askAiReader('persona');
    assert.equal(asked.length, 2);
    asked.forEach(function (body) {
      assert.match(body, /best retrofit designers in Wales/);
      assert.match(body, /Their problem, in their words: cold bedrooms/);
      assert.doesNotMatch(body, /PROOF-ON-THE-SHELF|proof-on-the-shelf|WORDS-OF-THE-READER|cold feet|SWIPED-LINE|PROBLEM-IN-THE-LOG|CARD-WORD|LAW-NOTE|proof shelf|own words are given/);
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the starter deals no card from customer words kept before', async function () {
  var blank = { id: 'doc-a', title: 'Untitled', updatedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'b0', type: 'h1', variants: [''], activeVariant: 0 }] };
  var ctx = open({ starter: true, customerWords: ['Will it be cold upstairs?'] }, null, [blank]);
  try {
    ctx.win.Math.random = function () { return 0.3; };
    byId(ctx, 'starterDealBtn').click();
    var dealt = byId(ctx, 'starterCards').textContent;
    assert.ok(byId(ctx, 'starterCards').querySelector('.wo-starter-card'), 'cards are dealt');
    assert.doesNotMatch(dealt, /customer|cold upstairs/i);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
