'use strict';

// drafti.ng open in two real tabs (ADR 0081), in Chromium with its own localStorage, storage events and
// IndexedDB: words typed in both are kept, an idle tab follows, a draft typed in at once in both is kept
// twice and typing goes on, a tab closed keeps its last words, and what a save costs with a large library.
// The rest is in tests/two-windows.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });
var DOCS = 'writeon_docs_v1';

function draft(id, words) {
  return { id: id, title: id, createdAt: 1, updatedAt: 5, editedAt: 5, filePath: null, overflow: [], meta: {}, blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [words], activeVariant: 0 }] };
}

async function tabs(drafts) {
  var context = await app.browser.newContext();
  var first = await context.newPage();
  await first.goto(app.baseUrl);
  await first.evaluate(async function (given) {
    await window.WriteOnApp.getState().recoveryReady;
    window.addEventListener('pagehide', function () { localStorage.setItem(given[0], given[1]); }); // after the page's own last save
  }, [DOCS, JSON.stringify({ activeDocId: drafts[0].id, docs: drafts.map(function (d) { return Object.assign(d, { updatedAt: Date.now() + 60000 }); }) })]);
  await first.reload();
  var second = await context.newPage();
  await second.goto(app.baseUrl);
  for (var page of [first, second]) {
    await page.waitForSelector('.wo-editable');
    await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  }
  return { context: context, a: first, b: second };
}

function words(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getState().docs.map(function (d) { return d.title + ': ' + d.blocks[1].variants[0]; }).sort();
  });
}

function stored(page) {
  return page.evaluate(function (key) {
    return JSON.parse(localStorage.getItem(key)).docs.map(function (d) { return d.title + ': ' + d.blocks[1].variants[0]; }).sort();
  }, DOCS);
}

function recovery(page) {
  return page.evaluate(function (key) {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('writeon_idb_v1');
      req.onerror = reject;
      req.onsuccess = function () {
        var got = req.result.transaction('kv').objectStore('kv').get(key);
        got.onsuccess = function () {
          req.result.close();
          resolve(JSON.parse(got.result).docs.map(function (d) { return d.title + ': ' + d.blocks[1].variants[0]; }).sort());
        };
      };
    });
  }, DOCS);
}

async function until(page, title, text) {
  await page.waitForFunction(function (want) {
    return window.WriteOnApp.getState().docs.some(function (d) { return d.title === want[0] && d.blocks[1].variants[0].indexOf(want[1]) !== -1; });
  }, [title, text], { timeout: 8000 });
}

async function type(page, text) {
  await page.bringToFront();
  await page.locator('#editorContainer .wo-editable').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}

test('two tabs: words in different drafts are both kept, the idle one follows, and the caret stays in the one typed in', async function () {
  var w = await tabs([draft('Harbour', 'The boats.'), draft('Quay', 'The quay.')]);
  await w.b.evaluate(function () { window.WriteOnApp.switchDraft('Quay'); });
  await type(w.a, ' From A.');
  await type(w.b, ' From B.');
  await until(w.a, 'Quay', 'From B.');
  await until(w.b, 'Harbour', 'From A.');
  await w.b.keyboard.type(' And on.');
  await until(w.a, 'Quay', 'And on.');
  var both = ['Harbour: The boats. From A.', 'Quay: The quay. From B. And on.'];
  assert.deepEqual([await words(w.a), await words(w.b), await stored(w.a), await recovery(w.b)], [both, both, both, both]);
  await w.context.close();
});

test('the same draft, first in one tab and then in the other: one draft, and the idle tab shows the words', async function () {
  var w = await tabs([draft('Harbour', 'The boats.')]);
  await type(w.a, ' From A.');
  await until(w.b, 'Harbour', 'From A.');
  await type(w.b, ' Then B.');
  await until(w.a, 'Harbour', 'Then B.');
  assert.match(await w.a.textContent('#editorContainer'), /The boats\. From A\. Then B\./);
  assert.deepEqual(await stored(w.a), ['Harbour: The boats. From A. Then B.']);
  assert.equal(await w.a.locator('.wo-toast', { hasText: 'two windows' }).count(), 0);
  await w.context.close();
});

test('the same draft typed in at once in both tabs: both versions are kept, and typing goes on in its own', async function () {
  var w = await tabs([draft('Harbour', 'The boats.')]);
  function put(text) { // both tabs in the same moment: past the keyboard, which only one tab has
    var editable = document.querySelectorAll('#editorContainer .wo-editable')[1];
    editable.textContent = text;
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  }
  await Promise.all([w.a.evaluate(put, 'Words of A.'), w.b.evaluate(put, 'Words of B.')]);
  await until(w.a, 'Harbour', 'Words of B.');
  await until(w.b, 'Harbour', 'Words of A.');
  await type(w.a, ' More.');
  await type(w.b, ' More.');
  await until(w.a, 'Harbour', 'Words of B. More.');
  await until(w.b, 'Harbour', 'Words of A. More.');
  var both = ['Harbour: Words of A. More.', 'Harbour: Words of B. More.'];
  assert.deepEqual([await words(w.a), await words(w.b), await stored(w.b), await recovery(w.a)], [both, both, both, both]);
  await w.context.close();
});

test('a tab closed straight after typing: its last words are in the other, and stay', async function () {
  var w = await tabs([draft('Harbour', 'The boats.'), draft('Quay', 'The quay.')]);
  await w.b.evaluate(function () { window.WriteOnApp.switchDraft('Quay'); });
  await type(w.a, ' Last words.');
  await w.a.close({ runBeforeUnload: true });
  await type(w.b, ' From B.');
  await until(w.b, 'Harbour', 'Last words.');
  await w.b.evaluate(function () { return window.WriteOnApp.saveNow(); });
  assert.deepEqual(await stored(w.b), ['Harbour: The boats. Last words.', 'Quay: The quay. From B.']);
  await w.context.close();
});

test('a library of four million characters: a save costs little more alone, and typing isn’t held up by the other tab', async function (t) {
  var paragraph = 'The boats came in with the tide and the quay was loud with them. '.repeat(8);
  var drafts = Array.from({ length: 80 }, function (_, n) {
    var d = draft('Draft ' + n, 'Start.');
    for (var i = 0; i < 80; i += 1) d.blocks.push({ id: d.id + '-' + (i + 2), type: 'p', variants: [paragraph + i], activeVariant: 0 });
    return d;
  });
  var w = await tabs(drafts);
  await w.b.evaluate(function () { window.WriteOnApp.switchDraft('Draft 1'); });
  function saves(n) { // the part of a save that holds the page up: until its promise is handed back
    var took = [];
    return (async function () {
      for (var i = 0; i < n; i += 1) {
        window.WriteOnApp.getDoc().blocks[1].variants[0] += ' word';
        var from = performance.now();
        var saved = window.WriteOnApp.saveNow();
        took.push(performance.now() - from);
        await saved;
        await new Promise(function (r) { setTimeout(r, 200); });
      }
      return took.sort(function (a, b) { return a - b; })[Math.floor(n / 2)];
    })();
  }
  var size = await w.a.evaluate(function (key) { return localStorage.getItem(key).length; }, DOCS);
  var alone = await w.a.evaluate(saves, 8);
  var both = await Promise.all([w.a.evaluate(saves, 8), w.b.evaluate(saves, 8)]);
  t.diagnostic('library ' + (size / 1e6).toFixed(1) + ' M characters; a save holds the page ' + alone.toFixed(0) + ' ms, joining another tab’s ' + both.map(function (ms) { return ms.toFixed(0); }).join(' and ') + ' ms');
  assert.ok(size > 3.5e6, size);
  assert.ok(Math.max.apply(null, both) < 1000, both.join());
  await w.context.close();
});
