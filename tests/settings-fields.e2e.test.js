'use strict';

// The fields that hold a writer's lists, while another window (or a sync) changes the same list (ADR 0081,
// stream #188 `settings-fields`), in jsdom: two windows on one localStorage. An edit stores what was added,
// changed or taken out since the field was drawn; the open fields show what came in, except the one the
// writer is in, which is drawn again once they leave it; and nothing is told. Two real tabs:
// tests/settings-fields.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

function draft(id, meta) {
  return { id: id, title: id, createdAt: 1, updatedAt: 5, editedAt: 5, overflow: [], meta: Object.assign({ clearWriting: true }, meta), blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: ['The boats.'], activeVariant: 0 }] };
}

async function open(at, beforeParse) {
  var ctx = appDom.open({ beforeParse: function (win) {
    at.shared.install(win);
    at.idb.install(win);
    if (beforeParse) beforeParse(win);
  } });
  ctx.state = ctx.App.getState();
  at.windows.push(ctx);
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  return ctx;
}

function place(settings, drafts) {
  var data = {};
  data[appDom.KEYS.docs] = JSON.stringify({ activeDocId: 'Harbour', docs: drafts || [draft('Harbour')] });
  data[appDom.KEYS.settings] = JSON.stringify(settings || {});
  return { shared: sharedStorage({ data: data }), idb: memoryIdb(), windows: [] };
}

/** `run` with two windows, A and B, on the same `settings`; both are closed after it. */
async function two(settings, run, drafts) {
  var at = place(settings, drafts);
  var a = await open(at);
  var b = await open(at);
  try {
    await run(a, b, at);
    [a, b].forEach(function (ctx) {
      assert.deepEqual(Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).map(function (n) { return n.textContent; })
        .filter(function (t) { return /window/.test(t); }), [], 'nothing is told');
    });
  } finally {
    for (var i = 0; i < at.windows.length; i += 1) {
      await at.windows[i].state.snapshotQueue;
      await appDom.closeApp(at.windows[i].dom);
      at.shared.leave(at.windows[i].win);
    }
  }
}

function fire(ctx, node, type) { node.dispatchEvent(new ctx.win.Event(type, { bubbles: true, cancelable: true })); }
function click(ctx, node) { node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true })); }
function plain(value) { return JSON.parse(JSON.stringify(value)); }
function setting(ctx, name) { return plain(ctx.state.settings[name]); }
function stored(at, name) { return JSON.parse(at.shared.data[appDom.KEYS.settings])[name]; }
function value(ctx, id) { return byId(ctx, id).value; }

/** Typed in a field, which the writer then leaves. */
function put(ctx, id, text, type) {
  var node = byId(ctx, id);
  node.focus();
  node.value = text;
  fire(ctx, node, 'input');
  if (type !== 'input') fire(ctx, node, 'change');
  node.blur();
}

function openSettings(ctx) { click(ctx, byId(ctx, 'settingsBtn')); }

function openIdeas(ctx, tab) {
  if (byId(ctx, 'ideasModal').classList.contains('wo-hidden')) click(ctx, byId(ctx, 'labIdeasBtn'));
  click(ctx, ctx.doc.querySelector('[data-ideas-tab="' + tab + '"]'));
}

function button(ctx, id, label) {
  return Array.from(byId(ctx, id).querySelectorAll('button')).filter(function (b) { return (b.getAttribute('aria-label') || b.textContent) === label; })[0];
}

function submit(ctx, id) { fire(ctx, byId(ctx, id), 'submit'); }

/* Settings, Checks ----------------------------------------------------------------------------- */

var CHECKS = [
  { id: 'settingPhraseWatchList', name: 'phraseWatchList', start: ['utilise', 'leverage'], theirs: 'utilise\nleverage\nrobust', mine: 'Utilise\nsynergy',
    both: ['Utilise', 'robust', 'synergy'] },
  { id: 'settingPhraseNeverCheck', name: 'phraseNeverCheck', start: ['very', 'just'], theirs: 'just\nreally', mine: 'very\njust\nquite',
    both: ['just', 'really', 'quite'] },
  { id: 'settingJargonGlossary', name: 'jargonGlossary', start: [{ term: 'MVHR', gloss: 'a fan' }, { term: 'n50', gloss: '' }], theirs: 'MVHR = a fan\nn50\nPHPP = a spreadsheet', mine: 'MVHR = a quiet fan\nn50',
    both: [{ term: 'MVHR', gloss: 'a quiet fan' }, { term: 'n50', gloss: '' }, { term: 'PHPP', gloss: 'a spreadsheet' }] }
];

CHECKS.forEach(function (f) {
  test(f.name + ': an edit in a field drawn before the other window’s keeps both’s entries', async function () {
    await two(Object.fromEntries([[f.name, f.start]]), async function (a, b, at) {
      openSettings(a);
      openSettings(b);
      byId(a, f.id).focus(); // the writer is in it, so it isn't drawn again
      var was = value(a, f.id);
      put(b, f.id, f.theirs);
      await pause();
      assert.equal(value(a, f.id), was);
      byId(a, f.id).value = f.mine;
      fire(a, byId(a, f.id), 'change');
      byId(a, f.id).blur();
      await pause();
      assert.deepEqual(stored(at, f.name), f.both);
      assert.deepEqual([setting(a, f.name), setting(b, f.name)], [f.both, f.both]);
      assert.equal(value(a, f.id), value(b, f.id), 'and both windows show them');
      assert.equal(value(a, f.id).split('\n').length, f.both.length);
    });
  });
});

test('the open fields show another window’s lists at once, and store nothing for it', async function () {
  await two({ phraseWatchList: ['utilise'] }, async function (a, b, at) {
    openSettings(a);
    openSettings(b);
    put(b, 'settingPhraseWatchList', 'utilise\nrobust');
    put(b, 'settingJargonGlossary', 'n50 = leaks');
    var writes = at.shared.writes[appDom.KEYS.settings];
    await pause();
    assert.deepEqual([value(a, 'settingPhraseWatchList'), value(a, 'settingJargonGlossary')], ['utilise\nrobust', 'n50 = leaks']);
    assert.equal(at.shared.writes[appDom.KEYS.settings], writes);
  });
});

test('the field the writer is in keeps its text, caret and selection, and is drawn again once they leave it', async function () {
  await two({ phraseWatchList: ['utilise', 'leverage'] }, async function (a, b) {
    openSettings(a);
    openSettings(b);
    var field = byId(a, 'settingPhraseWatchList');
    field.focus();
    field.setSelectionRange(2, 5);
    put(b, 'settingPhraseWatchList', 'robust\nutilise\nleverage');
    await pause();
    assert.deepEqual([field.value, field.selectionStart, field.selectionEnd, a.doc.activeElement === field], ['utilise\nleverage', 2, 5, true]);
    byId(a, 'settingPhraseNeverCheck').focus();
    await pause();
    assert.equal(field.value, 'robust\nutilise\nleverage');
  });
});

test('a window the writer has left shows the lists in the field they were in, the caret kept', async function () {
  await two({ phraseWatchList: ['utilise'] }, async function (a, b) {
    openSettings(a);
    openSettings(b);
    var field = byId(a, 'settingPhraseWatchList');
    field.focus();
    field.setSelectionRange(3, 3);
    a.doc.hasFocus = function () { return false; };
    put(b, 'settingPhraseWatchList', 'utilise\nrobust');
    await pause();
    assert.deepEqual([field.value, field.selectionStart], ['utilise\nrobust', 3]);
  });
});

test('an entry both windows took out stays out; one taken out here goes though the other still has it', async function () {
  await two({ phraseWatchList: ['a1', 'b1', 'c1'] }, async function (a, b, at) {
    openSettings(a);
    openSettings(b);
    byId(a, 'settingPhraseWatchList').focus();
    put(b, 'settingPhraseWatchList', 'b1\nc1\nd1');
    await pause();
    byId(a, 'settingPhraseWatchList').value = 'c1';
    fire(a, byId(a, 'settingPhraseWatchList'), 'change');
    await pause();
    assert.deepEqual(stored(at, 'phraseWatchList'), ['c1', 'd1']);
  });
});

test('goals coming from the account while a watch list is typed leave the field alone', async function () {
  await two({ phraseWatchList: ['utilise'] }, async function (a) {
    openSettings(a);
    var field = byId(a, 'settingPhraseWatchList');
    field.focus();
    field.value = 'utilise\nhalf a wo';
    fire(a, byId(a, 'settingProvider'), 'change'); // draws every field of Settings again, as the goals do
    assert.equal(field.value, 'utilise\nhalf a wo');
  });
});

/* Ticks ---------------------------------------------------------------------------------------- */

test('the phrase lists’ ticks and the rest days: a tick changes its own entry, and both windows show it', async function () {
  await two({ chainRestDays: [0, 6] }, async function (a, b, at) {
    openSettings(a);
    openSettings(b);
    function boxes(ctx) { return ctx.doc.querySelectorAll('#settingPhraseListChecks [data-phrase-list]'); }
    function day(ctx, n) { return ctx.doc.querySelector('[data-rest-day="' + n + '"]'); }
    click(b, boxes(b)[0]);
    click(b, day(b, 5));
    await pause();
    assert.deepEqual([boxes(a)[0].checked, day(a, 5).checked], [false, true]);
    // The same, before the other window's have come: its boxes are still the old ones.
    boxes(a)[0].checked = true;
    day(a, 5).checked = false;
    click(a, boxes(a)[1]);
    click(a, day(a, 3));
    await pause();
    var ids = Array.from(boxes(a)).map(function (n) { return n.getAttribute('data-phrase-list'); });
    assert.deepEqual(stored(at, 'phraseListsOff'), [ids[0], ids[1]]);
    assert.deepEqual(stored(at, 'chainRestDays'), [0, 3, 5, 6]);
    click(a, boxes(a)[0]);
    click(a, day(a, 0));
    await pause();
    assert.deepEqual([stored(at, 'phraseListsOff'), stored(at, 'chainRestDays')], [[ids[1]], [3, 5, 6]]);
    assert.deepEqual([boxes(b)[0].checked, boxes(b)[1].checked, day(b, 0).checked, day(b, 3).checked], [true, false, false, true]);
  });
});

/* The shelves ---------------------------------------------------------------------------------- */

var PROOF = [{ kind: 'result', text: 'Half the heat', source: 'Mold' }, { kind: 'result', text: 'No draughts', source: '' }];

test('an entry being edited on a shelf is the one saved, wherever the other window’s entries have moved it', async function () {
  await two({ proofShelf: PROOF, swipeFile: [{ text: 'A line', note: '' }], customerWords: ['cold feet'] }, async function (a, b, at) {
    openIdeas(a, 'proof');
    click(a, button(a, 'proofList', 'Edit “No draughts”'));
    openIdeas(b, 'proof');
    byId(b, 'proofText').value = 'A warm hall';
    submit(b, 'proofForm');
    await pause();
    assert.equal(byId(a, 'proofList').children.length, 3, 'the list shows it');
    assert.equal(value(a, 'proofText'), 'No draughts');
    byId(a, 'proofText').value = 'No draughts at all';
    submit(a, 'proofForm');
    await pause();
    assert.deepEqual(stored(at, 'proofShelf').map(function (e) { return e.text; }), ['A warm hall', 'Half the heat', 'No draughts at all']);
    // Words, which are entries by themselves.
    openIdeas(a, 'words');
    openIdeas(b, 'words');
    click(a, button(a, 'wordsList', 'Edit “cold feet”'));
    byId(b, 'wordsText').value = 'damp';
    submit(b, 'wordsForm');
    await pause();
    byId(a, 'wordsText').value = 'cold feet in bed';
    submit(a, 'wordsForm');
    assert.deepEqual(stored(at, 'customerWords'), ['damp', 'cold feet in bed']);
  });
});

test('one entry changed in both windows keeps the source from one and the text from the other', async function () {
  await two({ proofShelf: PROOF }, async function (a, b, at) {
    openIdeas(a, 'proof');
    openIdeas(b, 'proof');
    click(a, button(a, 'proofList', 'Edit “Half the heat”'));
    click(b, button(b, 'proofList', 'Edit “Half the heat”'));
    byId(b, 'proofSource').value = 'Mold, 2026';
    submit(b, 'proofForm');
    await pause();
    assert.equal(value(a, 'proofSource'), 'Mold, 2026', 'the open form shows it');
    byId(a, 'proofText').value = 'Half the heat of before';
    submit(a, 'proofForm');
    await pause();
    assert.deepEqual(stored(at, 'proofShelf')[0], { kind: 'result', text: 'Half the heat of before', source: 'Mold, 2026' });
  });
});

test('an entry deleted in the other window stays out if it wasn’t edited here, and is kept if it was', async function () {
  await two({ proofShelf: PROOF }, async function (a, b, at) {
    openIdeas(a, 'proof');
    openIdeas(b, 'proof');
    click(a, button(a, 'proofList', 'Edit “Half the heat”'));
    click(b, button(b, 'proofList', 'Delete “Half the heat”'));
    await pause();
    submit(a, 'proofForm');
    assert.deepEqual(stored(at, 'proofShelf'), [PROOF[1]]);
    await pause();
    click(a, button(a, 'proofList', 'Edit “No draughts”'));
    click(b, button(b, 'proofList', 'Delete “No draughts”'));
    await pause();
    byId(a, 'proofSource').value = 'The tenants';
    submit(a, 'proofForm');
    assert.deepEqual(stored(at, 'proofShelf'), [{ kind: 'result', text: 'No draughts', source: 'The tenants' }]);
  });
});

test('a problem heard again in the other window keeps its count when it is edited here', async function () {
  await two({ problemLog: [{ text: 'Mould', who: '', heard: 1, pain: 'costly', now: '', fit: 'fits' }] }, async function (a, b, at) {
    openIdeas(a, 'problems');
    openIdeas(b, 'problems');
    click(a, button(a, 'problemsList', 'Edit “Mould”'));
    click(b, button(b, 'problemsList', 'Heard “Mould” again'));
    await pause();
    byId(a, 'problemsWho').value = 'Tenants';
    submit(a, 'problemsForm');
    var kept = stored(at, 'problemLog')[0];
    assert.deepEqual([kept.who, kept.heard], ['Tenants', 2]);
  });
});

/* The positioning card -------------------------------------------------------------------------- */

test('the positioning card: each window’s fields, proofs, words and ladders are kept', async function () {
  await two({ positioning: [{ kind: 'who', text: 'Homeowners' }, { kind: 'proof', text: 'Half the heat' }, { kind: 'use', text: 'warm' }] }, async function (a, b, at) {
    openIdeas(a, 'positioning');
    openIdeas(b, 'positioning');
    put(a, 'positioningUse', 'warm, dry', 'input');
    put(a, 'positioningProof2', 'No mould', 'input');
    byId(a, 'positioningWord').focus();
    put(b, 'positioningProblem', 'Cold rooms', 'input');
    put(b, 'positioningUse', 'warm, quiet', 'input');
    put(b, 'positioningProof2', 'No draughts', 'input');
    submit(b, 'positioningForm');
    byId(b, 'ladderField').value = 'Consultants';
    submit(b, 'ladderForm');
    await pause();
    assert.deepEqual([value(a, 'positioningProblem'), value(a, 'positioningUse'), value(a, 'positioningProof2')], ['Cold rooms', 'warm, dry', 'No mould'],
      'a field shows what came in, and one with words not kept yet keeps them');
    assert.equal(byId(a, 'ladderList').children.length, 1);
    submit(a, 'positioningForm');
    var card = a.win.WriteOnPositioning.card(stored(at, 'positioning'));
    assert.deepEqual(plain([card.who, card.problem, card.use, card.proofs, card.ladders.length]),
      ['Homeowners', 'Cold rooms', ['warm', 'quiet', 'dry'], ['Half the heat', 'No draughts', 'No mould'], 1]);
    assert.equal(value(a, 'positioningUse'), 'warm, quiet, dry');
    await pause();
    // The one answer a card has room for: the last one kept.
    put(a, 'positioningWho', 'Tenants', 'input');
    put(b, 'positioningWho', 'Landlords', 'input');
    submit(b, 'positioningForm');
    await pause();
    submit(a, 'positioningForm');
    assert.equal(a.win.WriteOnPositioning.card(stored(at, 'positioning')).who, 'Tenants');
  });
});

test('a rival’s name being typed on a ladder stays, with the caret, while the other window adds a ladder', async function () {
  await two({ positioning: [{ kind: 'ladder', text: 'Consultants', rungs: '', you: 0 }] }, async function (a, b, at) {
    openIdeas(a, 'positioning');
    openIdeas(b, 'positioning');
    var rival = a.doc.querySelector('.wo-ladder-add input');
    rival.focus();
    rival.value = 'Acme Ltd';
    rival.setSelectionRange(2, 4);
    byId(b, 'ladderField').value = 'Architects';
    submit(b, 'ladderForm');
    await pause();
    var now = a.doc.activeElement;
    assert.deepEqual([now.getAttribute('aria-label'), now.value, now.selectionStart, now.selectionEnd], ['A rival in Consultants', 'Acme Ltd', 2, 4]);
    fire(a, now.closest('form'), 'submit');
    assert.deepEqual(stored(at, 'positioning').map(function (e) { return e.text + ': ' + e.rungs; }), ['Consultants: Acme Ltd', 'Architects: ']);
  });
});

/* A law a week, contacts, folders and tags -------------------------------------------------------- */

test('a law a week: the note and the switch show the other window’s', async function () {
  var today = new Date();
  var start = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
  await two({}, async function (a, b, at) {
    openSettings(b);
    click(b, byId(b, 'settingLawWeek'));
    await pause();
    assert.equal(byId(a, 'settingLawWeek').checked, true, 'so a click in A turns it off, and doesn’t start it again');
    click(a, byId(a, 'lawWeekLine'));
    var note = byId(a, 'lawWeekNote');
    note.focus();
    note.value = 'Be first ';
    fire(a, note, 'input');
    assert.equal(note.value, 'Be first ', 'typing isn’t tidied under the writer');
    await pause();
    a.doc.hasFocus = function () { return false; };
    click(b, byId(b, 'lawWeekLine'));
    put(b, 'lawWeekNote', 'Be first, then loud', 'input');
    await pause();
    assert.equal(note.value, 'Be first, then loud');
    assert.deepEqual(stored(at, 'lawWeek').map(function (e) { return e.text; }), [start, 'Be first, then loud']);
  });
});

test('LinkedIn contacts: one saved in the other window shows, and both stay', async function () {
  await two({}, async function (a, b, at) {
    function add(ctx, name) {
      byId(ctx, 'liContactNameInput').value = name;
      byId(ctx, 'liContactUrnInput').value = 'urn:li:person:' + name;
      click(ctx, byId(ctx, 'liAddContactBtn'));
    }
    add(b, 'Ann');
    await pause();
    assert.match(byId(a, 'liMentionChips').textContent, /Ann/);
    add(a, 'Bea');
    assert.deepEqual(stored(at, 'linkedinContacts').map(function (c) { return c.name; }), ['Ann', 'Bea']);
  });
});

test('the Ghost address and the LinkedIn ids: a field typed in one window stays when the other is typed in', async function () {
  await two({}, async function (a, b, at) {
    put(b, 'blogSiteUrlInput', 'https://ghost.example', 'input');
    fire(b, byId(b, 'blogSiteUrlInput'), 'change');
    await pause();
    put(a, 'blogProxyUrlInput', 'https://proxy.example', 'input');
    fire(a, byId(a, 'blogProxyUrlInput'), 'change');
    var ghost = stored(at, 'ghost');
    assert.deepEqual([ghost.siteUrl, ghost.proxyUrl, ghost.adminApiKey], ['https://ghost.example', 'https://proxy.example', '']);
  });
});

test('Undo of a deleted folder keeps a folder made meanwhile in the other window', async function () {
  await two({ draftFolders: ['Coast', 'Shed'] }, async function (a, b, at) {
    click(a, byId(a, 'draftsMenuBtn'));
    click(b, byId(b, 'draftsMenuBtn'));
    click(a, button(a, 'draftsList', 'Delete folder Coast'));
    await pause();
    click(b, byId(b, 'newFolderBtn'));
    byId(b, 'newFolderInput').value = 'Attic';
    submit(b, 'newFolderForm');
    await pause();
    click(a, a.doc.querySelector('#toastContainer .wo-toast button'));
    assert.deepEqual(stored(at, 'draftFolders'), ['Coast', 'Shed', 'Attic']);
  });
});

test('a tag being typed on a draft’s row stays, with the caret, while the other window’s list comes in', async function () {
  await two({}, async function (a, b) {
    click(a, byId(a, 'draftsMenuBtn'));
    click(a, Array.from(a.doc.querySelectorAll('#draftsList button')).filter(function (n) { return /^Tags/.test(n.getAttribute('aria-label') || ''); })[0]);
    var field = a.doc.querySelector('#draftsList .wo-tag-input');
    field.focus();
    field.value = 'coun';
    field.setSelectionRange(1, 2);
    click(b, byId(b, 'draftsMenuBtn'));
    click(b, byId(b, 'newFolderBtn'));
    byId(b, 'newFolderInput').value = 'Attic';
    submit(b, 'newFolderForm');
    await pause();
    var now = a.doc.activeElement;
    assert.ok(button(a, 'draftsList', 'Delete folder Attic'), 'the list was drawn again');
    assert.deepEqual([now.className, now.value, now.selectionStart, now.selectionEnd], ['wo-tag-input', 'coun', 1, 2]);
  });
});

/* A draft's own form: the brief --------------------------------------------------------------------- */

test('the brief open in one window shows the other’s, so an edit there keeps both’s words', async function () {
  await two({}, async function (a, b, at) {
    click(a, byId(a, 'labBriefBtn'));
    byId(a, 'closeBriefBtn').focus();
    click(b, byId(b, 'labBriefBtn'));
    put(b, 'briefProblem', 'Cold rooms', 'input');
    await b.App.saveNow();
    await pause(700);
    assert.equal(value(a, 'briefProblem'), 'Cold rooms');
    put(a, 'briefProof', 'Half the heat', 'input');
    await a.App.saveNow();
    var docs = JSON.parse(at.shared.data[appDom.KEYS.docs]).docs;
    assert.deepEqual(docs.map(function (d) { return [d.meta.brief.problem, d.meta.brief.proof]; }), [['Cold rooms', 'Half the heat']]);
  });
});

/* A sync, in one window ------------------------------------------------------------------------------ */

async function signedIn(settings, run) {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var at = place(settings);
  var a = await open(at, function (win) { win.fetch = server.fetch; });
  await a.state.accountReady;
  await a.App.syncNow();
  try {
    await run(a, server);
  } finally {
    await a.state.snapshotQueue;
    await appDom.closeApp(a.dom);
  }
}

test('shelves that a sync brings: the entry being edited is the one saved, and the open forms show what came', async function () {
  await signedIn({ proofShelf: PROOF, positioning: [{ kind: 'use', text: 'warm' }] }, async function (a, server) {
    openIdeas(a, 'proof');
    click(a, button(a, 'proofList', 'Edit “No draughts”'));
    var there = server.shelves.shelves;
    there.proofShelf = [{ kind: 'result', text: 'A warm hall', source: '' }].concat(there.proofShelf);
    there.positioning = there.positioning.concat({ kind: 'use', text: 'quiet' });
    server.shelves.head = 'other';
    await a.App.syncNow();
    byId(a, 'proofText').value = 'No draughts at all';
    submit(a, 'proofForm');
    assert.deepEqual(setting(a, 'proofShelf').map(function (e) { return e.text; }), ['A warm hall', 'Half the heat', 'No draughts at all']);
    openIdeas(a, 'positioning');
    assert.equal(value(a, 'positioningUse'), 'quiet, warm', 'in the order the sync has them');
  });
});

test('a draft that a sync brings shows in the open brief and Overflow’s note, and waits while the writer is in one', async function () {
  await signedIn({}, async function (a, server) {
    var id = Object.keys(server.drafts)[0];
    function elsewhere(meta) {
      var d = server.drafts[id];
      server.save({ id: id, base: d.head, title: d.title, text: d.text, meta: Object.assign({}, d.meta, meta) });
    }
    click(a, byId(a, 'labBriefBtn'));
    byId(a, 'closeBriefBtn').focus();
    elsewhere({ brief: { problem: 'Cold rooms' } });
    await a.App.syncNow();
    assert.equal(value(a, 'briefProblem'), 'Cold rooms');
    byId(a, 'briefProof').focus();
    elsewhere({ brief: { problem: 'Cold, damp rooms' } });
    await a.App.syncNow();
    assert.equal(value(a, 'briefProblem'), 'Cold rooms', 'not under the writer');
    byId(a, 'closeBriefBtn').focus();
    await a.App.syncNow();
    assert.equal(value(a, 'briefProblem'), 'Cold, damp rooms');
    click(a, byId(a, 'closeBriefBtn'));
    click(a, byId(a, 'overflowToggleBtn'));
    var note = byId(a, 'overflowScratchpad');
    note.focus();
    note.value = 'Ask Ann';
    fire(a, note, 'input');
    await a.App.saveNow();
    await a.App.syncNow();
    elsewhere({ overflowNotes: 'Ask Ann and Bea' });
    await a.App.syncNow();
    assert.equal(note.value, 'Ask Ann');
    note.blur();
    await a.App.syncNow();
    assert.equal(note.value, 'Ask Ann and Bea');
    assert.equal(a.state.docs.length, 1, 'one draft all along');
  });
});
