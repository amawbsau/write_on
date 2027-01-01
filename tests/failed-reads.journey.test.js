'use strict';

// Nothing stored is written over by an app that couldn't read it (stream #188, failed-reads; ADR 0080),
// in Chromium with its real IndexedDB: a read made to fail (its transaction aborted, as a browser ends
// one it can't finish), and two tabs archiving at once. The rest is in tests/failed-reads.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });
var DOCS = 'writeon_docs_v1';
var ARCHIVE = 'writeon_snapshots_v1:';

/** In the page: every read of a key that starts with window.__failReads fails, until it is cleared. */
function failingReads() {
  window.__failReads = sessionStorage.getItem('failReads') || '';
  var get = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function (key) {
    var req = get.call(this, key);
    if (window.__failReads && String(key).indexOf(window.__failReads) === 0) this.transaction.abort();
    return req;
  };
}

async function open(context) {
  var page = await context.newPage();
  await page.addInitScript(failingReads);
  await page.goto(app.baseUrl);
  await booted(page);
  return page;
}

async function booted(page) {
  await page.waitForSelector('.wo-editable');
  return page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

/** A stored value, read past the app, by its own connection. */
function storedValue(page, key) {
  return page.evaluate(function (k) {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('writeon_idb_v1');
      req.onerror = reject;
      req.onsuccess = function () {
        var got = req.result.transaction('kv').objectStore('kv').getAll(IDBKeyRange.only(k));
        got.onsuccess = function () { req.result.close(); resolve(got.result[0]); };
      };
    });
  }, key);
}

/** Typed on the page's first paragraph, and saved. */
async function type(page, words) {
  await page.locator('.wo-editable').nth(1).click();
  await page.keyboard.type(words);
  await page.waitForFunction(function (w) { return (localStorage.getItem('writeon_docs_v1') || '').indexOf(w) !== -1; }, words);
}

test('localStorage cleared and the recovery copy unread: typing loses neither the stored drafts nor the new words', async function () {
  var context = await app.browser.newContext();
  var page = await open(context);
  await type(page, 'Years of work');
  await page.evaluate(function () { return window.WriteOnApp.saveNow(); });
  var before = await storedValue(page, DOCS);
  assert.match(before, /Years of work/);
  await page.evaluate(function (key) { localStorage.clear(); sessionStorage.setItem('failReads', key); }, DOCS);
  await page.reload();
  assert.equal(await booted(page), 'unread');
  await page.evaluate(function (key) { localStorage.clear(); window.__failReads = key; }, DOCS); // what the page saved on its way out
  assert.match(await page.textContent('#toastContainer'), /Nothing will be written over them/);
  await type(page, 'Typed meanwhile');
  assert.equal(await storedValue(page, DOCS), before, 'the recovery copy is byte for byte as it was');
  await page.evaluate(function () { window.__failReads = ''; });
  await page.waitForFunction(function () { return /Years of work/.test(JSON.stringify(window.WriteOnApp.getState().docs)); });
  await page.keyboard.type(' and on');
  await page.waitForFunction(function () { return /Typed meanwhile and on/.test(localStorage.getItem('writeon_docs_v1')); }, null, { timeout: 5000 });
  await page.evaluate(function () { return window.WriteOnApp.saveNow(); });
  var after = await storedValue(page, DOCS);
  assert.match(after, /Years of work/);
  assert.match(after, /Typed meanwhile and on/, 'the caret stayed where the writer was typing');
  await context.close();
});

test('two tabs archive the same draft’s snapshots at once, and a failed read between: none is lost', async function () {
  var context = await app.browser.newContext();
  var a = await open(context);
  await type(a, 'Shared');
  await a.evaluate(function () { return window.WriteOnApp.saveNow(); });
  var b = await open(context);
  var id = await a.evaluate(function () { return window.WriteOnApp.getDoc().id; });
  assert.equal(await b.evaluate(function () { return window.WriteOnApp.getDoc().id; }), id);
  async function take(page, name, n) {
    await page.evaluate(async function (o) {
      window.WriteOnApp.getDoc().meta.historySnapshots = [];
      for (var i = 0; i < 30 + o.n; i += 1) window.WriteOnApp.recordHistorySnapshot(o.name + i, true);
      await window.WriteOnApp.getState().snapshotQueue;
    }, { name: name, n: n });
  }
  await Promise.all([take(a, 'a', 3), take(b, 'b', 3)]);
  await Promise.all([take(a, 'c', 3), take(b, 'd', 3)]);
  function labels(raw) { return JSON.parse(raw).map(function (s) { return s.label; }); }
  var expected = ['a0', 'a1', 'a2', 'b0', 'b1', 'b2', 'c0', 'c1', 'c2', 'd0', 'd1', 'd2'];
  var archived = labels(await storedValue(a, ARCHIVE + id));
  assert.deepEqual(expected.filter(function (l) { return archived.indexOf(l) === -1; }), []);
  var before = await storedValue(a, ARCHIVE + id);
  await a.evaluate(function (key) { window.__failReads = key; }, ARCHIVE);
  await take(a, 'e', 1);
  assert.equal(await storedValue(a, ARCHIVE + id), before);
  await a.evaluate(function () { window.WriteOnApp.openTimelapse(); return window.WriteOnApp.getState().timelapseReady; });
  assert.ok(await a.isVisible('#timelapseUnread'));
  assert.equal(await a.evaluate(function () { return document.getElementById('timelapseList').options.length; }), 31, 'the 31 that stayed with the draft');
  await context.close();
});
