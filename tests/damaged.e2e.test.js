'use strict';

// A stored value that can't all be read is set aside before anything is written over it (stream #188,
// keep-damaged; docs/adr/0082), in jsdom with an IndexedDB in memory and a localStorage that can be
// full: at launch and later, each of the app's own values, with room for a copy, with little and with
// none, and with another window open. Chromium's own storage is in tests/damaged.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var core = require('../src/core.js');
var Damaged = require('../src/damaged.js');

var K = appDom.KEYS;
var KEY = Damaged.KEY;
var CUT = '{"activeDocId":"Harbour","docs":[{"id":"Harbour","title":"Harb\ud83d'; // cut off in the middle of a character

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 60); }); }

function draft(id, words, at) {
  var doc = core.createDocument({ id: id, title: id, updatedAt: at || 5, blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [words || 'Words.'], activeVariant: 0 }] });
  return Object.assign(doc, { createdAt: 1, editedAt: at || 5 });
}

function stored(drafts) { return JSON.stringify({ activeDocId: drafts[0] && drafts[0].id, docs: drafts }); }

/**
 * Open on one localStorage (`shared`) and database (`idb`), settled. `total`, when given, is how much
 * localStorage holds in all, as a browser counts it.
 */
async function open(shared, idb, options) {
  var opts = options || {};
  var ctx = appDom.open({ firstRun: opts.firstRun !== false, beforeParse: function (win) {
    shared.install(win);
    if (idb) idb.install(win);
    if (opts.total) limitTotal(win, shared, opts.total);
  } });
  Object.assign(ctx, { state: ctx.App.getState(), shared: shared, idb: idb });
  if (opts.slow) await pause(300);
  else ctx.source = await ctx.state.recoveryReady;
  if (!opts.slow) await appDom.settle(ctx);
  return ctx;
}

function limitTotal(win, shared, total) {
  var set = win.Storage.prototype.setItem;
  win.Storage.prototype.setItem = function (key, value) {
    var used = Object.keys(shared.data).reduce(function (sum, k) { return k === key ? sum : sum + shared.data[k].length; }, 0);
    if (used + String(value).length > total) throw new win.DOMException('full', 'QuotaExceededError');
    set.call(this, key, value);
  };
}

function shut(ctx) {
  ctx.shared.leave(ctx.win);
  return appDom.closeApp(ctx.dom);
}

function toasts(ctx) { return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')); }
function said(ctx, what) { return toasts(ctx).filter(function (t) { return what.test(t.textContent); }); }
function told(ctx) { return said(ctx, /was damaged and couldn’t all be read/); }
function press(node, label) { Array.from(node.querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0].click(); }
function rows(ctx) { return Array.from(ctx.doc.querySelectorAll('#damagedList li')); }
function inDb(idb) { return JSON.parse(idb.data.get(KEY) || '[]'); }
function here(shared) { return JSON.parse(shared.data[KEY] || '[]'); }
function ids(ctx) { return Array.from(ctx.state.docs, function (d) { return d.id; }); }
function values(list) { return list.map(function (c) { return [c.of, c.raw]; }); }

async function inSettings(ctx) {
  press(told(ctx)[0], 'Show in Settings');
  await pause();
  assert.ok(appDom.shown(ctx, 'damagedCopies'));
  assert.equal(appDom.byId(ctx, 'settingsTab-drafts').getAttribute('aria-selected'), 'true');
}

/** What was put in the files saved, in order. */
function savedFiles(ctx) {
  var files = [];
  ctx.win.URL.createObjectURL = function (blob) {
    var file = {};
    files.push(file);
    var reader = new ctx.win.FileReader();
    file.read = new Promise(function (resolve) { reader.onload = function () { resolve(reader.result); }; });
    reader.readAsText(blob);
    return 'blob:x';
  };
  ctx.win.HTMLAnchorElement.prototype.click = function () { files[files.length - 1].name = this.download; };
  return files;
}

/* At launch ------------------------------------------------------------------------------------- */

test('each value that can’t be parsed is set aside as it was found, and the writer is told once of all of them', async function () {
  var data = {};
  data[K.docs] = CUT;
  data[K.settings] = '{"theme":"dark","proofShelf":[{"text":"Ten perc';
  data[K.log] = '{"days":{"2026-12-01":{"wor';
  data[K.starters] = '{"kept":[{"id"';
  data[K.place] = '\u0000\u0000';
  var shared = sharedStorage({ data: data });
  var idb = memoryIdb();
  var before = Date.now();
  var ctx = await open(shared, idb);
  assert.deepEqual(values(inDb(idb)), [['docs', data[K.docs]], ['settings', data[K.settings]], ['log', data[K.log]], ['starters', data[K.starters]], ['place', data[K.place]]]);
  assert.ok(inDb(idb).every(function (c) { return c.at >= before && c.at <= Date.now(); }));
  assert.deepEqual(here(shared), Damaged.index(inDb(idb)), 'localStorage keeps their names, not their text');
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true');
  assert.equal(ctx.state.docs.length, 2, 'a first launch’s drafts, as before');
  assert.equal(JSON.parse(shared.data[K.docs]).docs.length, 2, 'stored, now that the damaged value is kept');
  assert.equal(JSON.parse(shared.data[K.settings]).theme, 'system');
  assert.equal(told(ctx).length, 1);
  assert.match(told(ctx)[0].textContent, /: your drafts, your settings, your writing log, the starters you kept and where you left off\. A copy is kept as it was found/);
  await shut(ctx);
  var again = await open(shared, idb);
  assert.equal(told(again).length, 0, 'told once');
  assert.equal(inDb(idb).length, 5);
  await shut(again);
});

test('damaged drafts with a recovery copy: its drafts open, and the damaged value is kept', async function () {
  var idb = memoryIdb();
  idb.data.set(K.docs, stored([draft('Harbour'), draft('Tides')]));
  var shared = sharedStorage({ data: { [K.docs]: CUT } });
  var ctx = await open(shared, idb);
  assert.equal(ctx.source, 'recovery');
  assert.deepEqual(ids(ctx), ['Harbour', 'Tides']);
  assert.deepEqual(values(inDb(idb)), [['docs', CUT]]);
  await shut(ctx);
});

test('one bad draft among good ones: the launch goes on with the others, and what was stored is kept whole', async function () {
  var raw = JSON.stringify({ activeDocId: 'Bad', docs: [draft('Harbour'), { id: 'Bad', title: 'Bad', words: 'not lost' }, draft('Tides')] });
  var idb = memoryIdb();
  idb.data.set(K.docs, raw); // both copies written alike
  var shared = sharedStorage({ data: { [K.docs]: raw } });
  var ctx = await open(shared, idb);
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true');
  assert.deepEqual(ids(ctx), ['Harbour', 'Tides']);
  await ctx.App.saveNow();
  assert.deepEqual(values(inDb(idb)), [['docs', raw]], 'once, though both copies had it');
  assert.equal(told(ctx).length, 1);
  assert.ok(idb.data.get(K.docs).indexOf('not lost') === -1, 'saves go on in both copies');
  await shut(ctx);
});

test('a draft damaged in the newer copy comes back from the older one', async function () {
  var idb = memoryIdb();
  idb.data.set(K.docs, stored([draft('Harbour', 'Old.', 5), draft('Tides', 'Whole.', 5)]));
  var shared = sharedStorage({ data: { [K.docs]: JSON.stringify({ activeDocId: 'Harbour', docs: [draft('Harbour', 'New.', 9), { id: 'Tides', blocks: 'x' }] }) } });
  var ctx = await open(shared, idb);
  assert.deepEqual(ids(ctx), ['Harbour', 'Tides']);
  assert.equal(ctx.state.docs[0].blocks[1].variants[0], 'New.');
  assert.match(shared.data[K.docs], /Whole\./, 'and is stored again');
  await shut(ctx);
});

test('a recovery copy damaged in part is set aside too before a save writes over it', async function () {
  var raw = JSON.stringify({ activeDocId: 'Harbour', docs: [draft('Harbour'), { id: 'Bad', words: 'only here' }] });
  var idb = memoryIdb();
  idb.data.set(K.docs, raw);
  var ctx = await open(sharedStorage({ data: { [K.docs]: stored([draft('Harbour')]) } }), idb);
  await ctx.App.saveNow();
  assert.deepEqual(values(inDb(idb)), [['docs', raw]]);
  assert.ok(idb.data.get(K.docs).indexOf('only here') === -1);
  await shut(ctx);
});

test('a key in damaged settings is taken out before the copy is kept, and is nowhere on the device after', async function () {
  var raw = '{"theme":"dark","apiKey":"sk-ant-secret-0123456789","customerWords":["cold feet"],"swipeFi';
  var shared = sharedStorage({ data: { [K.settings]: raw } });
  var idb = memoryIdb();
  var ctx = await open(shared, idb);
  assert.deepEqual(values(inDb(idb)), [['settings', raw.replace('sk-ant-secret-0123456789', '')]]);
  assert.ok((JSON.stringify(shared.data) + JSON.stringify(Array.from(idb.data))).indexOf('sk-ant') === -1);
  await inSettings(ctx);
  assert.match(rows(ctx)[0].textContent, /A key or password in it was taken out/);
  await shut(ctx);
});

test('with nothing damaged, nothing is said, shown or stored', async function () {
  var shared = sharedStorage();
  var idb = memoryIdb();
  var ctx = await open(shared, idb);
  appDom.byId(ctx, 'settingsTab-drafts').click();
  await pause();
  assert.ok(!appDom.shown(ctx, 'damagedCopies'));
  assert.equal(told(ctx).length, 0);
  assert.ok(!(KEY in shared.data) && !idb.data.has(KEY));
  await shut(ctx);
});

/* Where it is kept ------------------------------------------------------------------------------ */

test('with no database the copy stays in localStorage, and moves once there is one', async function () {
  var shared = sharedStorage({ data: { [K.log]: '{"days' } });
  var ctx = await open(shared, null);
  assert.deepEqual(values(here(shared)), [['log', '{"days']]);
  assert.equal(told(ctx).length, 1);
  await inSettings(ctx);
  assert.equal(rows(ctx).length, 1);
  await shut(ctx);
  var idb = memoryIdb();
  var later = await open(shared, idb);
  assert.deepEqual(values(inDb(idb)), [['log', '{"days']]);
  assert.equal('raw' in here(shared)[0], false);
  assert.equal(told(later).length, 0);
  await shut(later);
});

test('with localStorage too full for a copy, nothing is written over the value until the database has it', async function () {
  var raw = CUT + 'x'.repeat(60000);
  var shared = sharedStorage({ data: { [K.docs]: raw } });
  var idb = memoryIdb();
  idb.hold = true; // the database is slow
  var ctx = await open(shared, idb, { total: 100000, slow: true });
  assert.equal(shared.data[K.docs], raw);
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true', 'the page is open meanwhile');
  assert.equal(told(ctx).length, 0);
  ctx.App.getDoc().blocks[1].variants[0] = 'Typed meanwhile';
  ctx.App.saveNow();
  await pause();
  assert.equal(shared.data[K.docs], raw);
  idb.release();
  await ctx.state.recoveryReady;
  await pause(300);
  assert.deepEqual(values(inDb(idb)), [['docs', raw]]);
  assert.match(shared.data[K.docs], /Typed meanwhile/, 'what waited is stored');
  assert.equal(ctx.state.saveShown.state, 'saved');
  assert.match(told(ctx)[0].textContent, /A copy is kept/);
  await shut(ctx);
});

test('with room nowhere the value is left alone, writing goes on, and the writer decides', async function () {
  var raw = CUT + 'x'.repeat(60000);
  var shared = sharedStorage({ data: { [K.docs]: raw } });
  var ctx = await open(shared, null, { total: 100000 });
  assert.equal(shared.data[K.docs], raw);
  assert.match(told(ctx)[0].textContent, /no room to put a copy aside, so it is left as it is/);
  ctx.App.getDoc().blocks[1].variants[0] = 'Typed meanwhile';
  assert.equal(await ctx.App.saveNow(), false, 'and the save says that it was not made');
  assert.equal(shared.data[K.docs], raw);
  var files = savedFiles(ctx);
  await inSettings(ctx);
  assert.match(rows(ctx)[0].textContent, /Not set aside: nothing is saved over it yet/);
  press(rows(ctx)[0], 'Save as a file');
  await pause();
  assert.match(await files[0].read, /x{60000}$/);
  assert.equal(shared.data[K.docs], raw, 'saving it as a file changes nothing');
  press(rows(ctx)[0], 'Let it be replaced');
  await pause(300);
  assert.match(shared.data[K.docs], /Typed meanwhile/);
  assert.ok(!appDom.shown(ctx, 'damagedCopies'));
  await shut(ctx);
});

test('the other values held for want of room: what they would be is kept in the window, and stored once the writer lets it', async function () {
  var pad = 'x'.repeat(3000);
  var data = { [K.log]: '{"days' + pad, [K.starters]: '{"kept' + pad, [K.place]: '{"places' + pad, [K.docs]: stored([draft('Harbour')]) };
  var shared = sharedStorage({ data: data });
  var ctx = await open(shared, null, { total: 12500 });
  ctx.App.getDoc().blocks[1].variants[0] = 'Words and three more.';
  await ctx.App.saveNow();
  ctx.App.getDoc().blocks[1].variants[0] = 'Words and three more, then two.';
  await ctx.App.saveNow();
  assert.equal(shared.data[K.log], data[K.log]);
  var today = Object.values(ctx.App.getWritingLog().days)[0];
  assert.equal(today.words, 5, 'counted together, though the log isn’t stored');
  await inSettings(ctx);
  assert.equal(rows(ctx).length, 3);
  for (var i = 0; i < 3; i += 1) {
    press(rows(ctx)[0], 'Let it be replaced');
    await pause();
  }
  assert.equal(Object.values(JSON.parse(shared.data[K.log]).days)[0].words, 5);
  assert.ok(!(K.starters in shared.data), 'nothing to put in its place: it goes');
  await shut(ctx);
});

test('at the limit the earlier copies stay, the next value is held, and deleting one gives it their place', async function () {
  var idb = memoryIdb();
  var kept = Array.from({ length: Damaged.LIMIT }, function (_, i) { return Damaged.copyOf('log', '{"days' + i, i + 1); });
  idb.data.set(KEY, JSON.stringify(kept));
  var raw = '{"theme":"dark","swipeFi';
  var shared = sharedStorage({ data: { [K.settings]: raw, [KEY]: JSON.stringify(Damaged.index(kept)) } });
  var ctx = await open(shared, idb);
  assert.deepEqual(inDb(idb), kept);
  assert.equal(shared.data[K.settings], raw);
  await inSettings(ctx);
  assert.equal(rows(ctx).length, Damaged.LIMIT + 1);
  press(rows(ctx)[1], 'Delete');
  await pause(200);
  assert.equal(inDb(idb).length, Damaged.LIMIT);
  assert.deepEqual(values(inDb(idb)).pop(), ['settings', raw]);
  assert.equal(JSON.parse(shared.data[K.settings]).theme, 'system', 'and the settings are stored again');
  press(said(ctx, /^Damaged copy deleted/)[0], 'Undo');
  await pause();
  assert.equal(said(ctx, /no room to put the damaged copy back/).length, 1);
  await shut(ctx);
});

test('a list of copies that is damaged itself is never written over', async function () {
  var idb = memoryIdb();
  idb.data.set(KEY, '[{"id":"docs-1","raw":"years of w');
  var shared = sharedStorage({ data: { [KEY]: '[{"id', [K.log]: '{"days' } });
  var ctx = await open(shared, idb);
  assert.equal(idb.data.get(KEY), '[{"id":"docs-1","raw":"years of w');
  assert.equal(shared.data[KEY], '[{"id');
  assert.equal(shared.data[K.log], '{"days');
  await shut(ctx);
});

test('a copy that the database has lost is kept again, not taken as kept by its name', async function () {
  var raw = '{"days';
  var shared = sharedStorage({ data: { [K.log]: raw, [KEY]: JSON.stringify(Damaged.index([Damaged.copyOf('log', raw, 5)])) } });
  var idb = memoryIdb(); // cleared by the browser since
  var ctx = await open(shared, idb);
  assert.deepEqual(values(inDb(idb)), [['log', raw]]);
  await shut(ctx);
});

test('a value held here that another window has dealt with is held no more', async function () {
  var raw = CUT + 'x'.repeat(60000);
  var shared = sharedStorage({ data: { [K.docs]: raw } });
  var ctx = await open(shared, null, { total: 100000 });
  ctx.win.localStorage.setItem(K.docs, stored([draft('Harbour')])); // as the other window stored it
  assert.equal(await ctx.App.saveNow(), true);
  assert.ok(ids(ctx).indexOf('Harbour') !== -1, 'its drafts are joined');
  assert.match(shared.data[K.docs], /Harbour/);
  await shut(ctx);
});

/* In Settings ----------------------------------------------------------------------------------- */

test('Settings › Library & backup lists the copies: saved as a file, deleted, and put back by Undo', async function () {
  var idb = memoryIdb();
  var shared = sharedStorage({ data: { [K.log]: '{"days":{"2026', [K.place]: '{"places' } });
  var ctx = await open(shared, idb);
  var files = savedFiles(ctx);
  await inSettings(ctx);
  assert.equal(ctx.doc.activeElement, rows(ctx)[0].querySelector('button'), 'the keyboard is on the first');
  assert.match(rows(ctx)[0].textContent, /^Your writing log, found today at \d\d:\d\d \(1 KB\)/);
  press(rows(ctx)[0], 'Save as a file');
  await pause();
  assert.equal(await files[0].read, '{"days":{"2026');
  assert.match(files[0].name, /^drafting-damaged-writing-log-\d{4}-\d\d-\d\d\.txt$/);
  press(rows(ctx)[0], 'Delete');
  await pause();
  assert.deepEqual(values(inDb(idb)), [['place', '{"places']]);
  assert.deepEqual(here(shared), Damaged.index(inDb(idb)));
  press(said(ctx, /^Damaged copy deleted/)[0], 'Undo');
  await pause();
  assert.equal(inDb(idb).length, 2);
  assert.equal(rows(ctx).length, 2);
  assert.equal(told(ctx).length, 0, 'nothing is told again');
  idb.failWrites = true;
  press(rows(ctx)[0], 'Delete');
  await pause();
  assert.equal(said(ctx, /couldn’t be deleted just now/).length, 1);
  assert.equal(inDb(idb).length, 2);
  await shut(ctx);
});

test('a copy is in no backup and nothing that is synced or sent holds one', async function () {
  var fs = require('node:fs');
  var path = require('node:path');
  var src = path.join(__dirname, '..', 'src');
  var users = fs.readdirSync(src).filter(function (name) { return /\.js$/.test(name) && /writeon_damaged|WriteOnDamaged\b|Damaged\.KEY/.test(fs.readFileSync(path.join(src, name), 'utf8')); });
  assert.deepEqual(users.sort(), ['damaged-ui.js', 'damaged.js', 'windows-ui.js']);
});

/* Later, and in several windows ------------------------------------------------------------------ */

test('a value damaged while the page is open is set aside by the next write, and where you left off turned off sets it aside too', async function () {
  var idb = memoryIdb();
  var shared = sharedStorage({ data: { [K.docs]: stored([draft('Harbour')]) } });
  var ctx = await open(shared, idb);
  ctx.win.localStorage.setItem(K.docs, CUT);
  ctx.win.localStorage.setItem(K.settings, '[1');
  ctx.win.localStorage.setItem(K.place, '[2');
  await ctx.App.saveNow();
  var off = appDom.byId(ctx, 'settingLeftOff');
  off.checked = false;
  off.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await pause();
  assert.deepEqual(values(inDb(idb)).sort(), [['docs', CUT], ['place', '[2'], ['settings', '[1']]);
  assert.deepEqual(JSON.parse(shared.data[K.docs]).docs.map(function (d) { return d.id; }), ['Harbour']);
  assert.ok(!(K.place in shared.data));
  await shut(ctx);
});

test('two windows opened on the same damaged value keep it once and tell of it once', async function () {
  var idb = memoryIdb();
  var shared = sharedStorage({ data: { [K.docs]: CUT }, lag: 5 });
  var both = await Promise.all([open(shared, idb), open(shared, idb)]);
  await pause(600);
  assert.deepEqual(values(inDb(idb)), [['docs', CUT]]);
  assert.equal(told(both[0]).length + told(both[1]).length, 1);
  await Promise.all(both.map(shut));
});

test('a window that starts afresh on damaged drafts takes nothing from a window that still holds them', async function () {
  var shared = sharedStorage({ data: { [K.docs]: stored([draft('Harbour'), draft('Tides')]) } });
  var a = await open(shared, null);
  shared.data[K.docs] = CUT; // damaged on the disk: no window is told
  var b = await open(shared, null);
  await b.App.saveNow();
  assert.ok(ids(b).indexOf('Harbour') === -1 || shared.data[K.docs].indexOf('Harbour') !== -1);
  await pause(4000); // each follows the other, and the moment that both allow for has passed
  [a, b].forEach(function (ctx) { ['Harbour', 'Tides'].forEach(function (id) { assert.ok(ids(ctx).indexOf(id) !== -1, id); }); });
  assert.match(shared.data[K.docs], /"Harbour"[^]*"Tides"/);
  assert.equal(here(shared).length, 1);
  a.App.deleteDraft('Tides'); // and a deletion after it is a deletion
  await a.App.saveNow();
  await pause(1200);
  assert.equal(ids(b).indexOf('Tides'), -1);
  await Promise.all([shut(a), shut(b)]);
});

test('a window that couldn’t open one draft doesn’t delete it in the window that still holds it', async function () {
  var shared = sharedStorage({ data: { [K.docs]: stored([draft('Harbour'), draft('Tides')]) } });
  var a = await open(shared, null);
  shared.data[K.docs] = JSON.stringify({ activeDocId: 'Harbour', docs: [draft('Harbour'), { id: 'Tides', blocks: 7 }] });
  var b = await open(shared, null);
  assert.deepEqual(ids(b), ['Harbour']);
  await b.App.saveNow();
  await pause(1200);
  assert.deepEqual([ids(a).sort(), ids(b).sort()], [['Harbour', 'Tides'], ['Harbour', 'Tides']]);
  await Promise.all([shut(a), shut(b)]);
});

test('another window’s damaged write is answered with the drafts this one holds', async function () {
  var shared = sharedStorage({ data: { [K.docs]: stored([draft('Harbour')]) } });
  var idb = memoryIdb();
  var a = await open(shared, idb);
  var other = appDom.openApp({ beforeParse: function (win) { shared.install(win); } });
  shared.leave(other.window);
  shared.data[K.docs] = CUT;
  a.win.localStorage.setItem(K.docs, CUT);
  a.win.dispatchEvent(new a.win.StorageEvent('storage', { key: K.docs, newValue: CUT }));
  await pause(700);
  assert.match(shared.data[K.docs], /Harbour/);
  JSON.parse(shared.data[K.docs]);
  assert.deepEqual(values(inDb(idb)), [['docs', CUT]]);
  await shut(a);
});
