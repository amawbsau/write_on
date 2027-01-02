'use strict';

// Each account keeps its own drafts on a browser two people use (ADR 0086), in jsdom: one localStorage
// and one IndexedDB, and a stand-in server with an account each. Whoever is signed in sees and syncs
// their own work and what was written while nobody was; the other's waits on the device, whole. In any
// order, at random, at the end. Real tabs and the real server: tests/whose-drafts.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var fakeAccounts = require('./helpers/fake-drafts-server.js').fakeAccounts;
var random = require('./helpers/windows-sim.js').random;
var core = require('../src/core.js');

var KEYS = appDom.KEYS;

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function browser(names, data) {
  return { server: fakeAccounts(names || ['Ann', 'Ben']), shared: sharedStorage({ data: data || {} }), idb: memoryIdb() };
}

async function open(at) {
  var ctx = appDom.open({ beforeParse: function (win) {
    at.shared.install(win);
    at.idb.install(win);
    win.fetch = function (route, init) { return at.server.fetch(route, init); };
  } });
  ctx.at = at;
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await ctx.state.accountReady;
  await pause(5);
  return ctx;
}

async function close(ctx) {
  await pause(240); // a save waiting is made
  await ctx.App.saveNow(); // the saves begun before it land before it: none ends in a page that is gone
  await ctx.state.snapshotQueue;
  await appDom.closeApp(ctx.dom);
  ctx.at.shared.leave(ctx.win);
}

function el(ctx, id) { return ctx.doc.getElementById(id); }

async function signIn(ctx, name) {
  el(ctx, 'accountRecoveryCode').value = 'CODE-' + name;
  el(ctx, 'accountRecoverBtn').click();
  await pause(10);
  await ctx.App.syncNow();
  await ctx.state.goalsReady;
  await pause(5);
}

async function signOut(ctx, remove) {
  el(ctx, 'accountSignOutRemove').checked = Boolean(remove);
  el(ctx, 'accountSignOutBtn').click();
  var turns = 0; // taking the drafts off first checks that they are all in the account, however long that takes
  do { await pause(30); turns += 1; } while (turns < 300 && /^Checking/.test(el(ctx, 'accountStatus').textContent));
}

function write(ctx, words) {
  ctx.App.createNewDraft();
  return edit(ctx, ctx.App.getDoc(), words);
}

function edit(ctx, doc, words) {
  doc.blocks[1].variants[0] = words;
  ctx.App.saveNow();
  return doc;
}

function wordsOf(doc) { return doc.blocks.map(function (b) { return b.variants[0]; }).join(' ').trim(); }
/** The words of the drafts on the page's lists, less the sample and empty ones. */
function seen(ctx) {
  return Array.from(ctx.state.docs, wordsOf).filter(function (t) { return t && !/Settling Into the Right Words/.test(t); }).sort();
}
function inAccount(at, name) {
  return at.server.of[name].texts().map(function (t) { return t.replace(/^# *\n/, '').trim(); }).sort();
}
/** All that the page says, its fields and labels too, but not its scripts and styles. */
function pageText(ctx) {
  var out = Array.from(ctx.doc.querySelectorAll('input, textarea'), function (f) { return f.value; });
  ctx.doc.querySelectorAll('body *:not(script):not(style)').forEach(function (node) {
    Array.from(node.attributes).forEach(function (attr) { out.push(attr.value); });
    node.childNodes.forEach(function (child) { if (child.nodeType === 3) out.push(child.nodeValue); });
  });
  return out.join(' ');
}
function stored(at, key) { return JSON.parse(at.shared.data[key]); }
function toasts(ctx) { return el(ctx, 'toastContainer').textContent; }

test('each account keeps its own drafts, those not synced yet included; the other’s are said to be here', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann, synced.');
  await ctx.App.syncNow();
  at.server.down = true;
  write(ctx, 'Ann, offline.');
  var first = ctx.state.docs.filter(function (d) { return wordsOf(d) === 'Ann, synced.'; })[0];
  edit(ctx, first, 'Ann, synced and gone on.');
  await ctx.App.syncNow();
  at.server.down = false;
  await signOut(ctx); // before another pass: the server has neither
  assert.deepEqual(seen(ctx), ['Ann, offline.', 'Ann, synced and gone on.'], 'signing out leaves them here');

  el(ctx, 'draftsMenuBtn').click();
  assert.match(pageText(ctx), /offline\./);
  await signIn(ctx, 'Ben');
  assert.deepEqual(inAccount(at, 'Ben'), []);
  assert.deepEqual(seen(ctx), []);
  assert.match(el(ctx, 'draftsApart').textContent, /^2 drafts/);
  assert.equal(el(ctx, 'draftsApart').textContent.indexOf('Ann'), -1, 'nobody is named');
  assert.equal(el(ctx, 'draftsApart').classList.contains('wo-hidden'), false);
  assert.equal(/offline\.|gone on\./.test(pageText(ctx)), false, 'and no words of theirs are left on the page');
  assert.equal(ctx.App.performUndo(), false, 'no Undo step brings another account’s words back');
  write(ctx, 'Ben, his own.');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual(seen(ctx), ['Ann, offline.', 'Ann, synced and gone on.']);
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann, offline.', 'Ann, synced and gone on.']);
  assert.deepEqual(inAccount(at, 'Ben'), ['Ben, his own.']);
  await close(ctx);
});

test('a draft written while nobody is signed in goes to the next person who signs in, and to no other', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await signOut(ctx);
  write(ctx, 'Nobody’s yet.');
  await signIn(ctx, 'Ben');
  assert.deepEqual(inAccount(at, 'Ben'), ['Nobody’s yet.']);
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s.']);
  await close(ctx);
});

test('what the last person cut is not kept for the next: a paste gives the words that show', async function () {
  var ctx = await open(browser());
  function clip(type, held) {
    var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
    ev.clipboardData = { items: [], getData: function (t) { return held[t] || ''; }, setData: function (t, v) { held[t] = v; } };
    ctx.doc.activeElement.dispatchEvent(ev);
    return held;
  }
  function select(collapse) {
    ctx.App.switchDraft(ctx.App.getDoc().id);
    var box = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
    box.focus();
    ctx.win.getSelection().selectAllChildren(box);
    if (collapse) ctx.win.getSelection().collapseToEnd();
  }
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann {said || meant} it.');
  select();
  var held = clip('copy', {});
  select(true);
  clip('paste', held);
  assert.equal(ctx.App.getDoc().blocks[1].variants[0].split('meant').length, 3, 'for Ann it is');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ben');
  write(ctx, 'Ben.');
  select(true);
  clip('paste', held);
  assert.match(ctx.App.getDoc().blocks[1].variants[0], /^Ben\.Ann said/);
  assert.doesNotMatch(ctx.App.getDoc().blocks[1].variants[0], /meant/);
  await close(ctx);
});

test('only its own account deletes a draft for good; taken out while signed out, it waits', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  var doc = write(ctx, 'Ann’s to delete.');
  var other = write(ctx, 'Ann’s to keep.');
  await ctx.App.syncNow();
  await signOut(ctx);
  ctx.App.removeDraft(other.id);
  ctx.App.deleteDraft(other.id);
  assert.deepEqual(seen(ctx), ['Ann’s to delete.']);
  assert.match(toasts(ctx), /still in the account/);
  await signIn(ctx, 'Ben');
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s to delete.', 'Ann’s to keep.']);
  assert.equal(typeof ctx.state.docs.filter(function (d) { return d.id === other.id; })[0].meta.deletedAt, 'number', 'in Recently deleted, as it was put');
  ctx.App.deleteDraft(doc.id);
  await ctx.App.syncNow();
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s to keep.']);
  await close(ctx);
});

test('shelves, goals, the writing log, folders, starters and connections go with their account', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  var s = ctx.state.settings;
  s.customerWords = [{ text: 'Ann’s words', addedAt: 1 }];
  s.draftFolders = ['Ann’s folder'];
  s.dailyGoal = 700;
  s.ghost.siteUrl = 'https://ann.example';
  s.apiKey = 'session-only-ann';
  el(ctx, 'settingSprints').click(); // a change of the writer's saves them all
  ctx.win.localStorage.setItem(KEYS.starters, JSON.stringify({ kept: [{ id: 'k1', kind: 'work', title: 'Ann’s starter' }] }));
  write(ctx, 'Ann wrote five words today.');
  await ctx.App.syncNow();
  await pause(1100);
  assert.equal(at.server.of.Ann.goals.goals.dailyGoal, 700);
  await signOut(ctx);
  assert.equal(at.shared.data[KEYS.sync].indexOf('session-only-ann'), -1, 'a key is never kept');

  await signIn(ctx, 'Ben');
  assert.deepEqual([s.customerWords.length, s.draftFolders.length, s.dailyGoal, s.ghost.siteUrl, s.apiKey], [0, 0, 0, '', '']);
  assert.equal(JSON.stringify(at.server.of.Ben.shelves).indexOf('Ann'), -1);
  assert.notEqual((at.server.of.Ben.goals.goals || {}).dailyGoal, 700);
  assert.deepEqual(at.server.of.Ben.writingLogs, {}, 'no words of Ann’s are counted');
  assert.deepEqual(stored(at, KEYS.starters).kept, []);
  s.customerWords = [{ text: 'Ben’s words', addedAt: 2 }];
  el(ctx, 'settingSprints').click();
  write(ctx, 'Ben wrote four words.');
  await ctx.App.syncNow();
  await signOut(ctx);

  await signIn(ctx, 'Ann');
  assert.deepEqual(Array.from(s.customerWords, function (w) { return w.text; }), ['Ann’s words']);
  assert.deepEqual(Array.from(s.draftFolders), ['Ann’s folder']);
  assert.equal(s.dailyGoal, 700);
  assert.equal(s.ghost.siteUrl, 'https://ann.example');
  assert.equal(stored(at, KEYS.starters).kept[0].title, 'Ann’s starter');
  await ctx.App.syncNow();
  function sentWords(name) {
    var logs = at.server.of[name].writingLogs;
    return Object.keys(logs).reduce(function (n, d) { return n + Object.keys(logs[d].log.days).reduce(function (m, k) { return m + logs[d].log.days[k].words; }, 0); }, 0);
  }
  assert.deepEqual([sentWords('Ann'), sentWords('Ben')], [5, 4]);
  await close(ctx);
});

test('signing out can take the drafts off this device, once all of them are in the account', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  var doc = write(ctx, 'Ann’s, to be taken off.');
  await ctx.App.syncNow();
  edit(ctx, doc, 'Ann’s, written on.');
  at.server.down = true;
  await signOut(ctx, true);
  assert.match(el(ctx, 'accountStatus').textContent, /nothing was removed/i);
  assert.equal(at.server.who, 'Ann', 'still signed in');
  assert.deepEqual(seen(ctx), ['Ann’s, written on.']);
  at.server.down = false;
  await signOut(ctx, true);
  await pause(30);
  assert.equal(at.server.who, null);
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s, written on.']);
  assert.deepEqual(seen(ctx), []);
  await ctx.App.saveNow();
  assert.equal(at.shared.data[KEYS.docs].indexOf('written on'), -1);
  assert.equal(at.idb.data.get(KEYS.docs).indexOf('written on'), -1, 'nor in the recovery copy');
  await signIn(ctx, 'Ann');
  assert.deepEqual(seen(ctx), ['Ann’s, written on.'], 'they come from the account again');
  await close(ctx);
});

test('opened again, offline too, the page shows the account it last had, and a session that ended meanwhile changes nothing', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ben');
  write(ctx, 'Ben’s.');
  await ctx.App.syncNow();
  await close(ctx);
  at.server.down = true;
  ctx = await open(at);
  assert.deepEqual(seen(ctx), ['Ben’s.']);
  write(ctx, 'Ben, offline.');
  await close(ctx);
  at.server.down = false;
  at.server.who = null; // his session has ended
  ctx = await open(at);
  assert.deepEqual(seen(ctx), ['Ben, offline.', 'Ben’s.']);
  await signIn(ctx, 'Ann');
  assert.deepEqual(seen(ctx), ['Ann’s.']);
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s.']);
  await signOut(ctx);
  await signIn(ctx, 'Ben');
  assert.deepEqual(inAccount(at, 'Ben'), ['Ben, offline.', 'Ben’s.']);
  await close(ctx);
});

test('a second window follows when another person signs in in the first, and sends nothing meanwhile', async function () {
  var at = browser();
  var a = await open(at);
  await signIn(a, 'Ann');
  write(a, 'Ann’s.');
  await a.App.syncNow();
  await a.App.saveNow();
  var b = await open(at);
  assert.deepEqual(seen(b), ['Ann’s.']);
  b.App.createNewDraft();
  await pause(20);
  b.App.getDoc().blocks[1].variants[0] = 'Ann, not saved yet in the other window.';
  // And words typed in a field of the settings there, not kept.
  var field = el(b, 'settingPhraseWatchList');
  el(b, 'settingsBtn').click();
  field.focus();
  field.value = 'Ann typed this';
  await signOut(a);
  await signIn(a, 'Ben');
  await b.App.syncNow();
  await pause(300);
  assert.equal(el(b, 'accountUserName').textContent, 'Ben');
  assert.equal(/Ann/.test(field.value + at.shared.data[KEYS.settings]), false);
  await a.App.syncNow();
  assert.deepEqual([seen(a), seen(b), inAccount(at, 'Ben')], [[], [], []]);
  await signOut(b);
  await pause(60);
  assert.equal(el(a, 'accountUserName').textContent, '');
  await signIn(b, 'Ann');
  await pause(60);
  assert.deepEqual([seen(a), seen(b)], [['Ann, not saved yet in the other window.', 'Ann’s.'], ['Ann, not saved yet in the other window.', 'Ann’s.']]);
  await close(b);
  await pause(500); // this one follows the last save of that
  await close(a);
});

test('a draft in two accounts’ books: each keeps it, and what is written next goes to one', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  var doc = write(ctx, 'In both.');
  await ctx.App.syncNow();
  await close(ctx);
  // The draft in each book, and no turn noted.
  var made = at.server.of.Ben.save({ title: '', text: at.server.of.Ann.texts()[0], meta: {} })[1].draft;
  var books = stored(at, KEYS.sync);
  delete books['id-Ann'].here;
  books['id-Ben'] = { map: {}, gone: [] };
  books['id-Ben'].map[doc.id] = { id: made.id, head: made.head, sum: books['id-Ann'].map[doc.id].sum };
  at.shared.data[KEYS.sync] = JSON.stringify(books);
  at.server.who = 'Ben';
  ctx = await open(at);
  await ctx.App.syncNow();
  edit(ctx, ctx.state.docs.filter(function (d) { return d.id === doc.id; })[0], 'In both, and Ben went on.');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual(seen(ctx), ['In both.']);
  assert.deepEqual([inAccount(at, 'Ann'), inAccount(at, 'Ben')], [['In both.'], ['In both, and Ben went on.']]);
  await close(ctx);
});

test('a draft only the recovery copy had goes to the account that was signed in when it was written', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await close(ctx);
  var both = JSON.parse(at.idb.data.get(KEYS.docs));
  var late = core.createDocument({ id: 'late', title: '', blocks: [core.createBlock('h1', ['']), core.createBlock('p', ['Only in the recovery copy.'])] });
  both.docs.push(Object.assign(late, { updatedAt: Date.now() + 5000, editedAt: Date.now() + 5000 }));
  at.idb.data.set(KEYS.docs, JSON.stringify(both));
  at.server.who = null;
  ctx = await open(at);
  await signIn(ctx, 'Ben');
  assert.deepEqual([seen(ctx), inAccount(at, 'Ben')], [[], []]);
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s.', 'Only in the recovery copy.']);
  await close(ctx);
});

test('a damaged copy is listed for the account it is of, and one of several accounts’ drafts gives each its own', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ben');
  write(ctx, 'Ben’s.');
  await ctx.App.syncNow();
  await close(ctx);
  var docs = stored(at, KEYS.docs);
  docs.docs.push({ id: 'broken', title: 7, blocks: 'no' });
  at.shared.data[KEYS.docs] = JSON.stringify(docs);
  ctx = await open(at);
  await pause(30);
  el(ctx, 'settingsBtn').click();
  el(ctx, 'settingsTab-drafts').click();
  await pause(30);
  var saved = null;
  ctx.win.Blob = function (parts) { saved = parts.join(''); };
  Array.from(el(ctx, 'damagedList').querySelectorAll('button')).filter(function (b) { return /Save/.test(b.textContent); })[0].click();
  await pause(10);
  assert.match(saved, /Ben’s\./);
  assert.equal(saved.indexOf('Ann’s.'), -1);
  await close(ctx);
});

test('a backup holds the drafts shown, and says that another account’s are not in it', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await signOut(ctx);
  await signIn(ctx, 'Ben');
  write(ctx, 'Ben’s.');
  el(ctx, 'backupDraftsBtn').click();
  await pause(20);
  var zip = Buffer.from(ctx.App.getLastExport().data).toString('utf8');
  assert.match(zip, /Ben’s\./);
  assert.equal(zip.indexOf('Ann’s.'), -1);
  assert.match(toasts(ctx), /another account.* not in it/);
  await close(ctx);
});

test('an account deleted here leaves its drafts to nobody, and says so', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann’s, once.');
  await ctx.App.syncNow();
  el(ctx, 'accountDeleteBtn').click();
  el(ctx, 'accountConfirmName').value = 'Ann';
  el(ctx, 'accountConfirmName').dispatchEvent(new ctx.win.Event('input'));
  el(ctx, 'accountConfirmBtn').click();
  await pause(20);
  assert.match(el(ctx, 'accountStatus').textContent, /belong to no account/);
  assert.deepEqual(seen(ctx), ['Ann’s, once.']);
  assert.equal(at.shared.data[KEYS.sync].indexOf('id-Ann'), -1);
  await close(ctx);
});

test('with no room to keep the other account’s lists apart, nothing of either is sent or lost, and it is said', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  ctx.state.settings.customerWords = [{ text: 'Ann’s words', addedAt: 1 }];
  el(ctx, 'settingSprints').click();
  write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  await signOut(ctx);
  at.shared.limit = at.shared.data[KEYS.sync].length - 1;
  await signIn(ctx, 'Ben');
  assert.match(el(ctx, 'accountSyncStatus').textContent, /storage for drafti.ng is full/);
  assert.deepEqual(seen(ctx), [], 'hers aren’t shown all the same');
  write(ctx, 'Ben’s.');
  await ctx.App.syncNow();
  assert.deepEqual([inAccount(at, 'Ben'), at.server.of.Ben.shelves.shelves, at.server.of.Ben.goals.goals], [[], null, null]);
  at.shared.limit = Infinity;
  await ctx.App.syncNow();
  assert.deepEqual([inAccount(at, 'Ben'), el(ctx, 'accountSyncStatus').textContent], [['Ben’s.'], '']);
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual([seen(ctx), ctx.state.settings.customerWords.length, inAccount(at, 'Ann')], [['Ann’s.'], 1, ['Ann’s.']]);
  await close(ctx);
});

test('one account alone on a full device syncs as before', async function () {
  var at = browser();
  var ctx = await open(at);
  at.shared.limit = 20;
  await signIn(ctx, 'Ann');
  var doc = write(ctx, 'Ann’s.');
  await ctx.App.syncNow();
  edit(ctx, doc, 'Ann’s, more.');
  await ctx.App.syncNow();
  ctx.App.deleteDraft(write(ctx, 'Short-lived.').id);
  await ctx.App.syncNow();
  assert.deepEqual(inAccount(at, 'Ann'), ['Ann’s, more.'], 'once each');
  await signOut(ctx);
  assert.deepEqual(seen(ctx), ['Ann’s, more.']);
  await close(ctx);
});

test('signed out while a pass is on its way: what it sent is known, and it goes on for nobody else', async function () {
  var at = browser();
  var ctx = await open(at);
  await signIn(ctx, 'Ann');
  write(ctx, 'Ann, one.');
  write(ctx, 'Ann, two.');
  var go;
  var gate = new Promise(function (resolve) { go = resolve; });
  var through = ctx.win.fetch;
  ctx.win.fetch = function (route, init) {
    var answer = through(route, init);
    return init.method === 'POST' && route === '/api/drafts' ? gate.then(function () { return answer; }) : answer;
  };
  var pass = ctx.App.syncNow();
  await pause(10);
  el(ctx, 'accountSignOutBtn').click();
  await pause(10);
  el(ctx, 'accountRecoveryCode').value = 'CODE-Ben';
  el(ctx, 'accountRecoverBtn').click();
  await pause(10);
  go();
  await pass;
  await ctx.App.syncNow();
  assert.deepEqual(inAccount(at, 'Ben'), []);
  await signOut(ctx);
  await signIn(ctx, 'Ann');
  assert.deepEqual([seen(ctx), inAccount(at, 'Ann')], [['Ann, one.', 'Ann, two.'], ['Ann, one.', 'Ann, two.']]);
  await close(ctx);
});

/* Any order --------------------------------------------------------------------------------- */

var FROM = Number(process.env.WRITE_ON_SEED) || 1;
var SEEDS = Number(process.env.WRITE_ON_SEEDS) || 4;

async function anyOrder(seed) {
  var pick = random(seed);
  var at = browser();
  var ctx = await open(at);
  var words = {}; // word: whose it is, null while nobody's
  var deleted = {};
  var who = null; // signed in, by the server
  var turn = null; // signed in as far as the page can know: opened offline, it goes by whom it last had
  var n = 0;
  var trail = [];
  function mine() { return ctx.state.docs.filter(function (d) { return !d.meta.deletedAt && /\bw\d+x\b/.test(wordsOf(d)); }); }
  function one() { var list = mine(); return list[pick(list.length || 1)]; }
  function add(doc) {
    var word = 'w' + (n += 1) + 'x';
    // A draft belongs to whoever has it; words put in it while signed out go with it.
    var had = (wordsOf(doc).match(/w\d+x/g) || []).map(function (w) { return words[w]; }).filter(Boolean)[0];
    words[word] = turn || had || null;
    edit(ctx, doc, (doc.blocks[1].variants[0] + ' ' + word).trim());
  }
  var moves = {
    write: async function () { ctx.App.createNewDraft(); add(ctx.App.getDoc()); },
    edit: async function () { var d = one(); if (d) add(d); },
    sync: async function () { await ctx.App.syncNow(); },
    line: async function () { at.server.down = !at.server.down; },
    remove: async function () { var d = one(); if (d && mine().length > 1) ctx.App.removeDraft(d.id); },
    deleteNow: async function () {
      var d = one();
      if (!d || mine().length < 2) return;
      (wordsOf(d).match(/w\d+x/g) || []).forEach(function (w) { if (turn || !words[w]) deleted[w] = true; });
      ctx.App.deleteDraft(d.id);
    },
    out: async function () {
      if (!who || at.server.down) return;
      await signOut(ctx, !pick(3));
      if (!at.server.who) who = turn = null;
    },
    ended: async function () {
      if (!who || at.server.down) return;
      at.server.who = who = null;
      if (!el(ctx, 'settingsTab-account').classList.contains('wo-hidden')) turn = null; // opened with the server there, the page hears of it
      await ctx.App.syncNow();
    },
    in: async function () {
      if (who || at.server.down) return;
      who = turn = pick(2) ? 'Ann' : 'Ben';
      Object.keys(words).forEach(function (w) { if (!words[w]) words[w] = who; });
      await signIn(ctx, who);
    },
    reload: async function () { await close(ctx); ctx = await open(at); if (!at.server.down) turn = who; }
  };
  var bag = ['write', 'write', 'edit', 'edit', 'edit', 'sync', 'line', 'remove', 'deleteNow', 'out', 'out', 'ended', 'in', 'in', 'in', 'in', 'reload'];
  function check(final) {
    ['Ann', 'Ben'].forEach(function (name) {
      var text = at.server.of[name].texts().join(' ');
      Object.keys(words).forEach(function (w) {
        var there = new RegExp('\\b' + w + '\\b').test(text);
        var said = 'seed ' + seed + ': ' + w + ' (' + words[w] + ') after ' + trail.join(' ');
        if (there) assert.equal(words[w], name, said + ' is in ' + name + '’s account');
        if (final && words[w] === name && !deleted[w]) assert.ok(there, said + ' is lost');
      });
    });
    var shown = ctx.state.docs.map(wordsOf).join(' ');
    if (who) (shown.match(/w\d+x/g) || []).forEach(function (w) { assert.equal(words[w], who, 'seed ' + seed + ': ' + w + ' is shown to ' + who + ' after ' + trail.join(' ')); });
  }
  for (var i = 0; i < 45; i += 1) {
    var move = bag[pick(bag.length)];
    trail.push(move);
    await moves[move]();
    check(false);
  }
  at.server.down = false;
  for (var name of ['Ann', 'Ben', 'Ann', 'Ben']) {
    await ctx.App.syncNow();
    if (at.server.who) await signOut(ctx);
    if (!who) Object.keys(words).forEach(function (w) { if (!words[w]) words[w] = name; });
    who = name;
    await signIn(ctx, name);
    await ctx.App.syncNow();
  }
  check(true);
  await close(ctx);
}

test('two people taking turns in any order: nothing of one’s reaches the other, and nothing is lost', { timeout: 60000 + 40000 * SEEDS }, async function () {
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    try {
      await anyOrder(seed);
    } catch (err) {
      if (err.message.indexOf('seed ') !== 0) err.message = 'seed ' + seed + ': ' + err.message;
      throw err;
    }
  }
});
test('seed 302: a draft taken out of the Library while signed out, its account back before the other', function () { return anyOrder(302); });
