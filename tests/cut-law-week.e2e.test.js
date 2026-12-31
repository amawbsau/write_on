'use strict';

// A law a week is cut (stream #420, removal 10; docs/CUT.md), in jsdom: no line in the Library,
// no entry in its menu, no question in the Lab, no dialog and no switch. What is stored stays: the
// `lawWeek` list, notes included, is carried as it is (src/synced-lists.js, ADR 0094), on the
// device and through sync, though no screen reads it. The 22 laws stay as the Laws deck of the
// idea tools' prompt cards, and are all read in one list under it.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var Laws = require('../src/marketing-laws.js');
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

// As the course stored it, with what its tidier would have dropped: a note on a law it doesn't
// know, a field it never had, a second start.
var WEEK = [
  { kind: 'start', text: '2026-12-01' },
  { kind: 'note', law: 'focus', text: 'Measured.' },
  { kind: 'note', law: 'a law no longer in the app', text: 'Kept all the same.', more: 1 },
  { kind: 'start', text: 'soon' }
];

function draft() {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [], meta: { clearWriting: true, pieceKind: 'marketing' },
    blocks: [{ id: 'b0', type: 'p', variants: ['We do retrofit and air tests.'], activeVariant: 0 }]
  };
}

function week() {
  return JSON.parse(JSON.stringify(WEEK));
}

function open(settings, server) {
  var ctx = appDom.open({
    drafts: [draft()],
    settings: settings,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

/** Keep a line in the swipe file: a change to the settings and to what syncs, made from a screen that stays. */
function keepLine(ctx, text) {
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="swipe"]').click();
  byId(ctx, 'swipeText').value = text;
  byId(ctx, 'swipeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

test('nothing of the course is in the app, though one was under way', async function () {
  var ctx = open({ lawWeek: week() });
  try {
    byId(ctx, 'draftsMenuBtn').click();
    byId(ctx, 'libraryMoreBtn').click();
    assert.equal(ctx.doc.querySelector('[id^="lawWeek"], [id^="labLawWeek"], [id^="settingLawWeek"]'), null);
    assert.equal(ctx.win.WriteOnLawWeek, undefined);
    var page = ctx.doc.body.cloneNode(true);
    Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
    assert.doesNotMatch(page.textContent, /a law a week|Week \d+ of 22/i);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the course’s list is carried on the device: a change to the settings leaves every entry and field as it was', async function () {
  var ctx = open({ lawWeek: week() });
  try {
    keepLine(ctx, 'Think small.');
    await appDom.settle(ctx);
    var stored = storedSettings(ctx);
    assert.equal(stored.swipeFile.length, 1, 'the settings were written');
    assert.deepEqual(stored.lawWeek, WEEK);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a save from this page never empties or changes the course’s list on the account', async function () {
  var theirs = { kind: 'note', law: 'ladder', text: 'Third, behind two larger practices.' };
  var server = fakeServer(WRITER);
  server.shelves = { shelves: { proofShelf: [], customerWords: [], swipeFile: [], problemLog: [], positioning: [], lawWeek: WEEK.slice(0, 3).concat([theirs]) }, head: 'p1', updatedAt: 1 };
  var ctx = open({}, server);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    keepLine(ctx, 'Think small.');
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    assert.equal(server.shelves.shelves.swipeFile.length, 1, 'the record was saved from this page');
    assert.deepEqual(server.shelves.shelves.lawWeek, WEEK.slice(0, 3).concat([theirs]));
    assert.deepEqual(storedSettings(ctx).lawWeek, WEEK.slice(0, 3).concat([theirs]));
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the Laws deck reads all 22 in one list: title, line, questions, exercise, credited; drawn one at a time as before', async function () {
  var ctx = open({});
  try {
    byId(ctx, 'labIdeasBtn').click();
    var all = byId(ctx, 'ideasAllLaws');
    assert.equal(all.classList.contains('wo-hidden'), false, 'the Laws deck opens first for a marketing piece');
    assert.equal(all.tagName, 'DETAILS');
    assert.equal(all.open, false, 'closed until asked for, so the card is what the panel shows');
    assert.equal(all.closest('[data-ideas-panel]').getAttribute('data-ideas-panel'), 'cards');
    assert.equal(all.querySelector('summary').textContent, 'Read all 22 laws');
    var items = Array.from(all.querySelectorAll('ol > li'));
    assert.equal(items.length, 22);
    items.forEach(function (li, i) {
      var law = Laws.LAWS[i];
      assert.equal(li.querySelector('h3').textContent, law.title);
      assert.deepEqual(Array.from(li.querySelectorAll('p'), function (p) { return p.textContent; }), [law.line, 'Ten minutes: ' + law.exercise]);
      assert.deepEqual(Array.from(li.querySelectorAll('ul > li'), function (q) { return q.textContent; }), law.questions);
    });
    assert.match(all.textContent, /After Ries & Trout: Al Ries and Jack Trout, The 22 Immutable Laws of Marketing \(1993\)\. In drafti\.ng’s own words\./);
    assert.equal(byId(ctx, 'ideasCardTitle').textContent, 'Leadership', 'the deck still deals one card');

    ctx.doc.querySelector('[data-deck="stuck"]').click();
    assert.equal(all.classList.contains('wo-hidden'), true, 'the other decks have no list');
    byId(ctx, 'ideasRandomLawBtn').click();
    assert.equal(all.classList.contains('wo-hidden'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
