'use strict';

// Things to verify (writing help item 11, issue #22, WH11), in jsdom. The Lab lists the draft's
// numbers, dates, names, quotations and absolutes, headings left out, each once with a tick for
// "checked" and Show me. A tick is kept with the draft's backed claims (the claim cards' record),
// so ticking one there or here ticks it in both; the list follows every change to the draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';

var TEXTS = [
  ['h2', 'Report for Jane Smith'],
  ['p', 'On 12 December 2026 Jane Smith said “we are nearly there” at the Bank of England.'],
  ['p', 'It cost £1,200, the best price in 30 years.'],
  ['p', 'Jane Smith agreed.']
];

function draft(id, texts, meta) {
  return {
    id: id, title: id, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: meta || {},
    blocks: texts.map(function (t, i) { return { id: id + '-b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(docs) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function openLab(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
}

function rows(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'labVerifyList').querySelectorAll('.wo-verify-item'));
}

function lines(ctx) {
  return rows(ctx).map(function (r) {
    return r.querySelector('.wo-verify-kind').textContent + ': ' + r.querySelector('.wo-verify-words').textContent;
  });
}

function row(ctx, words) {
  return rows(ctx).filter(function (r) { return r.querySelector('.wo-verify-words').textContent.indexOf(words) === 0; })[0];
}

function tickRow(ctx, words, checked) {
  var box = row(ctx, words).querySelector('input');
  box.focus();
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function pulsed(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-block.is-pulse'), function (b) { return b.getAttribute('data-block-id'); });
}

function clearPulse(ctx) {
  ctx.doc.querySelectorAll('.wo-block.is-pulse').forEach(function (b) { b.classList.remove('is-pulse'); });
}

async function storedMeta(ctx, id) {
  await new Promise(function (resolve) { setTimeout(resolve, 260); });
  return JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs.filter(function (d) { return d.id === id; })[0].meta;
}

test('the Lab lists each thing to verify once, in the page’s order, headings left out, none checked', async function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  assert.equal(byId(ctx, 'labVerify').tagName, 'DETAILS');
  assert.deepEqual(lines(ctx), [
    'Date: 12 December 2026',
    'Name: Jane Smith (×2)',
    'Quotation: “we are nearly there”',
    'Name: Bank of England',
    'Number: £1,200',
    'Absolute: the best',
    'Number: 30'
  ]);
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '0 of 7 checked');
  assert.equal(byId(ctx, 'labVerifyCount').textContent, '7');
  assert.ok(rows(ctx).every(function (r) { return !r.querySelector('input').checked; }));
  assert.equal(row(ctx, 'Jane Smith').querySelector('button').getAttribute('aria-label'), 'Show me name “Jane Smith”');
  await appDom.closeApp(ctx.dom);
});

test('a tick is kept with the draft’s backed claims, keeps focus, and is undone by unticking', async function () {
  var ctx = open([draft('doc-a', TEXTS), draft('doc-b', TEXTS)]);
  openLab(ctx);
  tickRow(ctx, '12 December 2026', true);
  assert.equal(row(ctx, '12 December 2026').querySelector('input').checked, true);
  assert.ok(row(ctx, '12 December 2026').classList.contains('is-checked'));
  assert.equal(ctx.doc.activeElement, row(ctx, '12 December 2026').querySelector('input'), 'the tick keeps focus');
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '1 of 7 checked');
  assert.equal(byId(ctx, 'labVerifyCount').textContent, '6');
  assert.deepEqual((await storedMeta(ctx, 'doc-a')).backedClaims, ['12 december 2026']);
  assert.equal((await storedMeta(ctx, 'doc-b')).backedClaims, undefined, 'only this draft');

  ctx.App.switchDraft('doc-b');
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '0 of 7 checked');
  ctx.App.switchDraft('doc-a');
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '1 of 7 checked');

  tickRow(ctx, '12 December 2026', false);
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '0 of 7 checked');
  assert.equal((await storedMeta(ctx, 'doc-a')).backedClaims, undefined, 'nothing kept when nothing is ticked');
  await appDom.closeApp(ctx.dom);
});

test('ticks read back from the stored draft, and are shared with the claim cards', async function () {
  var ctx = open([draft('doc-a', TEXTS, { clearWriting: true, backedClaims: ['jane smith'] })]);
  openLab(ctx);
  assert.equal(row(ctx, 'Jane Smith').querySelector('input').checked, true);
  var claimText = function () {
    return Array.prototype.map.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="claims"]'), function (c) {
      return c.textContent;
    }).join('\n');
  };
  assert.match(claimText(), /“the best”/);
  tickRow(ctx, 'the best', true);
  assert.doesNotMatch(claimText(), /“the best”/, 'checked here, the claim card asks no more');
  assert.match(byId(ctx, 'labBackedClaimsList').textContent, /the best/);
  await appDom.closeApp(ctx.dom);
});

test('Show me goes to each paragraph a thing is in, in turn', async function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  var seen = [];
  for (var i = 0; i < 3; i += 1) {
    clearPulse(ctx);
    row(ctx, 'Jane Smith').querySelector('button').click();
    seen.push(pulsed(ctx).join(','));
  }
  assert.deepEqual(seen, ['doc-a-b1', 'doc-a-b3', 'doc-a-b1']);
  await appDom.closeApp(ctx.dom);
});

test('the list follows the draft: a ghosted paragraph’s things go; an empty draft says there is nothing', async function () {
  var ctx = open([draft('doc-a', TEXTS), draft('doc-b', [['p', 'all quiet here.']])]);
  openLab(ctx);
  ctx.App.toggleGhostBlock('doc-a-b2');
  assert.equal(row(ctx, '£1,200'), undefined);
  assert.equal(byId(ctx, 'labVerifySummary').textContent, '0 of 4 checked');
  ctx.App.switchDraft('doc-b');
  assert.deepEqual(rows(ctx), []);
  assert.equal(byId(ctx, 'labVerifySummary').textContent,
    'Nothing to verify in this draft: no numbers, dates, names, quotations or absolutes.');
  assert.equal(byId(ctx, 'labVerifyCount').textContent, '0');
  await appDom.closeApp(ctx.dom);
});
