'use strict';

// Marketing laws (issue #166, slice ML1), in jsdom. L1: the prompt cards gain a Laws group, first
// for a marketing piece or a strategy, each card a law's title, the app's line and its questions,
// credited Ries & Trout, with a law at random when stuck. L5: a law a week, off until turned on in
// Settings; then the Library shows the week's law in a quiet line, a draft with the checks on is
// asked its one question in the Lab, the exercise opens as an ordinary draft, a one-line note is
// kept per law, and after 22 weeks the notes come out as a draft and the course can start again.
// Signed in, the start and notes sync with the shelves (docs/adr/0026); signed out nothing is sent.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var Laws = require('../src/marketing-laws.js');

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var SETTINGS_KEY = 'writeon_settings_v1';

function dateKey(daysAgo) {
  var d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function draft(meta) {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [], meta: meta,
    blocks: [
      { id: 'b0', type: 'h1', variants: ['Warm homes'], activeVariant: 0 },
      { id: 'b1', type: 'p', variants: ['We do retrofit, Passivhaus, air tests and training.'], activeVariant: 0 }
    ]
  };
}

function open(meta, settings, server) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  if (settings) storage[SETTINGS_KEY] = JSON.stringify(settings);
  var dom = appDom.openApp({
    url: 'http://localhost/',
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(node) {
  return !node.classList.contains('wo-hidden');
}

function lawWeek(ctx) {
  return JSON.parse(JSON.stringify(ctx.App.getState().settings.lawWeek));
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 20); });
}

function switchTo(ctx, on) {
  var input = byId(ctx, 'settingLawWeek');
  input.checked = on;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function texts(ctx, id) {
  return Array.from(byId(ctx, id).children, function (n) { return n.textContent; });
}

test('the Laws group opens first for a marketing piece: a law’s title, line and questions, credited; a law at random', async function () {
  var ctx = open({ clearWriting: true, pieceKind: 'marketing' });
  try {
    ctx.App.toggleLabDrawer(true);
    byId(ctx, 'labIdeasBtn').click();
    assert.equal(ctx.doc.querySelector('[data-deck="laws"]').getAttribute('aria-pressed'), 'true');
    assert.equal(byId(ctx, 'ideasCardTitle').textContent, 'Leadership');
    assert.equal(byId(ctx, 'ideasCardText').textContent, Laws.law('leadership').line);
    assert.deepEqual(texts(ctx, 'ideasCardQuestions'), Laws.law('leadership').questions);
    assert.equal(byId(ctx, 'ideasCardLine').textContent, 'Laws · 1 of 22 · after Ries & Trout, Leadership');
    byId(ctx, 'ideasCardOverflowBtn').click();
    assert.match(ctx.App.getDoc().overflow[0].text, /^Leadership \(after Ries & Trout\): What field/);

    ctx.doc.querySelector('[data-deck="stuck"]').click();
    assert.equal(shown(byId(ctx, 'ideasCardTitle')), false, 'a plain card has no title');
    assert.equal(shown(byId(ctx, 'ideasCardQuestions')), false);
    ctx.win.Math.random = function () { return 0.57; };
    byId(ctx, 'ideasRandomLawBtn').click();
    assert.equal(ctx.doc.querySelector('[data-deck="laws"]').getAttribute('aria-pressed'), 'true');
    assert.equal(byId(ctx, 'ideasCardTitle').textContent, 'Sacrifice', 'the 13th of 22');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a law a week is off until turned on: no line in the Library, no question in the Lab', async function () {
  var ctx = open({ clearWriting: true });
  try {
    byId(ctx, 'draftsMenuBtn').click();
    ctx.App.toggleLabDrawer(true);
    assert.equal(byId(ctx, 'settingLawWeek').checked, false);
    assert.equal(shown(byId(ctx, 'lawWeekLine')), false);
    assert.equal(shown(byId(ctx, 'labLawWeek')), false);
    assert.deepEqual(lawWeek(ctx), []);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('turned on: the week’s law in the Library, its question in a draft with the checks on, a note kept, the exercise a new draft', async function () {
  var ctx = open({ clearWriting: true });
  try {
    byId(ctx, 'draftsMenuBtn').click();
    switchTo(ctx, true);
    assert.deepEqual(lawWeek(ctx), [{ kind: 'start', text: dateKey(0) }]);
    assert.equal(JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)).lawWeek[0].kind, 'start', 'kept on the device');
    var line = byId(ctx, 'lawWeekLine');
    assert.equal(shown(line), true);
    assert.equal(line.textContent, 'Week 1 of 22 · Leadership · after Ries & Trout');

    ctx.App.toggleLabDrawer(true);
    assert.equal(shown(byId(ctx, 'labLawWeek')), true);
    assert.equal(byId(ctx, 'labLawWeekText').textContent, 'Week 1 · Leadership: ' + Laws.law('leadership').questions[0]);
    assert.equal(byId(ctx, 'labLawWeekSource').textContent, 'after Ries & Trout, Leadership');
    byId(ctx, 'labClearWritingToggle').click();
    assert.equal(shown(byId(ctx, 'labLawWeek')), false, 'the checks off, no question');

    line.click();
    assert.equal(shown(byId(ctx, 'lawWeekModal')), true);
    assert.equal(byId(ctx, 'lawWeekTitle').textContent, 'Leadership');
    assert.equal(byId(ctx, 'lawWeekText').textContent, Laws.law('leadership').line);
    assert.match(byId(ctx, 'lawWeekCredit').textContent, /Al Ries and Jack Trout, The 22 Immutable Laws of Marketing \(1993\)/);
    assert.deepEqual(texts(ctx, 'lawWeekQuestions'), Laws.law('leadership').questions);
    var note = byId(ctx, 'lawWeekNote');
    note.value = 'First in homes checked a year after handover.';
    note.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    assert.deepEqual(lawWeek(ctx)[1], { kind: 'note', law: 'leadership', text: 'First in homes checked a year after handover.' });

    var before = ctx.App.getState().docs.length;
    byId(ctx, 'lawWeekExerciseBtn').click();
    assert.equal(ctx.App.getState().docs.length, before + 1, 'a new draft; the one open is untouched');
    assert.equal(ctx.App.getDoc().title, 'Week 1 of 22: Leadership');
    assert.equal(shown(byId(ctx, 'lawWeekModal')), false);

    switchTo(ctx, false);
    assert.equal(shown(line), false);
    assert.deepEqual(lawWeek(ctx), [{ kind: 'note', law: 'leadership', text: 'First in homes checked a year after handover.' }], 'turned off, the notes stay');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('after 22 weeks the notes come out as a draft, and the course starts again keeping them', async function () {
  var list = [{ kind: 'start', text: dateKey(22 * 7 + 3) }, { kind: 'note', law: 'focus', text: 'Measured.' }];
  var ctx = open({}, { lawWeek: list });
  try {
    byId(ctx, 'draftsMenuBtn').click();
    assert.equal(byId(ctx, 'lawWeekLine').textContent, '22 weeks done · your notes on the laws');
    assert.equal(byId(ctx, 'settingLawWeek').checked, true);
    byId(ctx, 'lawWeekLine').click();
    assert.equal(shown(byId(ctx, 'lawWeekDone')), true);
    assert.equal(shown(byId(ctx, 'lawWeekLaw')), false);
    byId(ctx, 'lawWeekNotesBtn').click();
    assert.equal(ctx.App.getDoc().title, 'My notes on the 22 laws');
    assert.ok(ctx.App.getDoc().blocks.some(function (b) { return b.variants[0] === 'Measured.'; }));

    byId(ctx, 'lawWeekLine').click();
    byId(ctx, 'lawWeekAgainBtn').click();
    assert.deepEqual(lawWeek(ctx), [{ kind: 'start', text: dateKey(0) }, { kind: 'note', law: 'focus', text: 'Measured.' }]);
    assert.equal(byId(ctx, 'lawWeekLine').textContent, 'Week 1 of 22 · Leadership · after Ries & Trout');
    assert.equal(shown(byId(ctx, 'lawWeekLaw')), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('signed in, the course goes to the account with the shelves and another device’s comes in; signed out nothing is sent', async function () {
  var server = fakeServer(WRITER);
  var theirs = { kind: 'note', law: 'ladder', text: 'Third, behind two larger practices.' };
  server.shelves = { shelves: { proofShelf: [], customerWords: [], swipeFile: [], lawWeek: [theirs] }, head: 'p1', updatedAt: 1 };
  var mine = { kind: 'start', text: dateKey(7) };
  var ctx = open({}, { lawWeek: [mine] }, server);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await settle();
    assert.deepEqual(server.shelves.shelves.lawWeek, [theirs, mine]);
    assert.deepEqual(lawWeek(ctx), [theirs, mine]);
    byId(ctx, 'draftsMenuBtn').click();
    byId(ctx, 'lawWeekLine').click();
    assert.equal(byId(ctx, 'lawWeekTitle').textContent, 'Category', 'week 2');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
  var out = fakeServer(null);
  var off = open({}, { lawWeek: [mine] }, out);
  try {
    await off.App.getState().accountReady;
    await off.App.syncNow();
    assert.deepEqual(out.calls.filter(function (c) { return /shelves/.test(c.key); }), []);
    assert.deepEqual(lawWeek(off), [mine]);
  } finally {
    await appDom.closeApp(off.dom);
  }
});
