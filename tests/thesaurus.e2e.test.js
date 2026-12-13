'use strict';

// The offline thesaurus in the app (issue #21, slice U11b), in jsdom: ?? on a word the
// hand-written list lacks ("frequently") offers Open English WordNet's synonyms; a word's other
// takes are pooled in, the hand-written list first; and the source is credited in Settings.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: 1180, configurable: true });
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function openDraft(ctx, markdown) {
  var draft = ctx.win.WriteOnCore.parseWorkingMarkdown(markdown, { title: 'Thesaurus' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function selectWord(ctx, editable, word) {
  var walker = ctx.doc.createTreeWalker(editable, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node && node.nodeValue.indexOf(word) === -1) node = walker.nextNode();
  var at = node.nodeValue.indexOf(word);
  var range = ctx.doc.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + word.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function rows(doc) {
  return Array.prototype.map.call(doc.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (r) {
    return r.querySelector('.wo-alt-option-input').value + ':' + r.getAttribute('data-source');
  });
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 10); });
}

test('?? on "frequently", which the hand-written list lacks, offers WordNet\'s synonyms', async function () {
  var ctx = open();
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nIt rains frequently here.\n');
  var editable = doc.querySelectorAll('.wo-block .wo-editable')[1];
  selectWord(ctx, editable, 'frequently');
  editable.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
  var ask = doc.getElementById('ctxSuggestBtn');
  assert.ok(!ask.classList.contains('wo-hidden'), 'offered, now that there is something to offer');
  ask.click();
  await settle();
  assert.deepEqual(rows(doc), ['frequently:you', 'often:offline', 'oftentimes:offline', 'oft:offline']);
  assert.equal(doc.getElementById('altNewInput').placeholder, 'Add another take, or ?? to ask for one');
});

test('a word\'s own synonyms come first, then its other takes\' are pooled in', async function () {
  var ctx = open();
  var doc = ctx.doc;
  openDraft(ctx, '# Notes\n\nIt {Often || >Frequently} rains here.\n');
  doc.querySelector('.wo-alt').click();
  doc.getElementById('altAiSuggestBtn').click();
  await settle();
  assert.deepEqual(rows(doc), ['Often:you', 'Frequently:you', 'Oftentimes:offline', 'Oft:offline', 'Ofttimes:offline'],
    'WordNet\'s for "frequently"');
  doc.getElementById('altAiSuggestBtn').click();
  await settle();
  assert.deepEqual(rows(doc).slice(5), ['Routinely:offline', 'Regularly:offline', 'Time and again:offline'], 'then the hand-written list\'s for "often"');
});

test('Settings › Suggestions & AI credits Open English WordNet and carries the WordNet notice', function () {
  var ctx = open();
  var credit = ctx.doc.getElementById('thesaurusSource');
  assert.ok(credit.closest('#settingsPanel-ai'), 'in the Suggestions & AI panel');
  assert.match(credit.textContent, /Open English WordNet 2024/);
  assert.match(credit.textContent, /CC BY 4\.0/);
  assert.match(credit.textContent, /WordNet 3\.0 Copyright 2006 by Princeton University\. All rights reserved\./);
});
