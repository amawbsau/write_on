'use strict';

// Deleting an Overflow card (stream #259, ED-02 B and C; ADR 0045), in jsdom: Delete sits at the
// right end of the card's row, apart from Copy; it shows "Card deleted · Undo" and Undo puts the
// card back where it was; a deleted card waits in "Recently deleted" at the foot of Overflow with
// Restore and Delete now, out of the count and the working .md, and is gone for good after 30
// days. The list after a reload, and the row's layout: tests/december-p1.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DAY = 24 * 60 * 60 * 1000;

function overflowWith(ctx, texts) {
  var docModel = ctx.App.getDoc();
  docModel.overflow = texts.map(function (t, i) { return { id: 'ov_p1_' + i, text: t, createdAt: i }; });
  ctx.App.toggleOverflowDrawer(true);
  return docModel;
}

function cardButton(ctx, label, index) {
  var card = ctx.doc.querySelectorAll('#overflowList .wo-card')[index || 0];
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

function cardTexts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#overflowList .wo-card .wo-card-text'), function (n) { return n.textContent; });
}

function deletedRows(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#overflowDeleted .wo-deleted-card'));
}

function toastButton(ctx, text) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast button')).filter(function (b) {
    return b.textContent === text;
  })[0];
}

function labelled(ctx, label) {
  return ctx.doc.querySelector('#overflowDeleted [aria-label="' + label + '"]');
}

test('Delete is the last button of a card\'s row, set apart from Copy', function () {
  var ctx = appDom.open();
  overflowWith(ctx, ['The tide was out.']);
  var buttons = ctx.doc.querySelectorAll('#overflowList .wo-card .wo-card-actions button');
  assert.deepEqual(Array.prototype.map.call(buttons, function (b) { return b.textContent; }), ['Use', 'Edit', 'Copy', 'Delete']);
  assert.ok(buttons[3].classList.contains('wo-card-delete'), 'the class that pushes it to the right end');
  assert.equal(buttons[3].getAttribute('aria-label'), 'Delete this card');
});

test('Delete shows "Card deleted · Undo", and Undo puts the card back where it was', async function () {
  var ctx = appDom.open();
  var docModel = overflowWith(ctx, ['The tide was out.', 'Gulls on the wall.', 'Nets drying.']);
  cardButton(ctx, 'Delete', 1).click();
  assert.deepEqual(cardTexts(ctx), ['The tide was out.', 'Nets drying.']);
  assert.equal(ctx.doc.getElementById('overflowBadge').textContent, '2', 'a deleted card is out of the count');
  var toast = ctx.doc.querySelector('#toastContainer .wo-toast:last-child');
  assert.match(toast.textContent, /^Card deleted/);
  toastButton(ctx, 'Undo').click();
  assert.deepEqual(cardTexts(ctx), ['The tide was out.', 'Gulls on the wall.', 'Nets drying.']);
  assert.equal(ctx.doc.getElementById('overflowBadge').textContent, '3');
  assert.equal(docModel.meta.deletedCards, undefined, 'nothing left waiting');
  assert.equal(ctx.doc.getElementById('overflowDeleted'), null, 'and no list of deleted cards');
  await appDom.closeApp(ctx.dom);
});

test('a deleted card waits at the foot of Overflow with Restore and Delete now', async function () {
  var ctx = appDom.open();
  var docModel = overflowWith(ctx, ['The tide was out.', 'Gulls on the wall.']);
  assert.equal(ctx.doc.getElementById('overflowDeleted'), null, 'no list while nothing is deleted');
  cardButton(ctx, 'Delete', 0).click();
  cardButton(ctx, 'Delete', 0).click();
  assert.match(ctx.doc.querySelector('#overflowList .wo-empty-state').textContent, /Overflow is empty/);
  var foot = ctx.doc.getElementById('overflowDeleted');
  assert.equal(foot, ctx.doc.getElementById('overflowList').lastElementChild, 'at the foot, after the cards');
  assert.equal(foot.querySelector('h3').textContent, 'Recently deleted (2)');
  var rows = deletedRows(ctx);
  assert.deepEqual(rows.map(function (r) { return r.querySelector('.wo-deleted-card-text').textContent; }), ['Gulls on the wall.', 'The tide was out.']);
  assert.match(rows[0].textContent, /Gone for good in 30 days/);
  assert.equal(ctx.Core.serializeWorkingMarkdown(docModel).indexOf('Gulls'), -1, 'the working .md leaves deleted cards out');

  labelled(ctx, 'Restore card: The tide was out.').click();
  assert.deepEqual(cardTexts(ctx), ['The tide was out.']);
  assert.equal(ctx.doc.querySelector('#overflowDeleted h3').textContent, 'Recently deleted (1)');
  labelled(ctx, 'Delete now, card: Gulls on the wall.').click();
  assert.equal(ctx.doc.getElementById('overflowDeleted'), null);
  assert.equal(docModel.meta.deletedCards, undefined, 'gone for good');
  assert.deepEqual(docModel.overflow.map(function (c) { return c.text; }), ['The tide was out.']);
  await appDom.closeApp(ctx.dom);
});

test('a long deleted card is named by its first words; ghosted words in it read as plain words', function () {
  var ctx = appDom.open();
  overflowWith(ctx, ['The boats came home late tonight and {~~nobody~~} waited on the quay for them at all.']);
  cardButton(ctx, 'Delete').click();
  var restore = ctx.doc.querySelector('#overflowDeleted button');
  assert.equal(restore.getAttribute('aria-label'), 'Restore card: The boats came home late tonight and…');
});

test('deleted cards are stored with the draft, and one deleted 30 days ago is gone at the next start', async function () {
  var first = appDom.open();
  var docModel = overflowWith(first, ['The tide was out.', 'Gulls on the wall.']);
  cardButton(first, 'Delete', 0).click();
  cardButton(first, 'Delete', 0).click();
  docModel.meta.deletedCards[1].deletedAt = Date.now() - 30 * DAY;
  var state = first.App.getState();
  var stored = JSON.stringify({ activeDocId: state.activeDocId, docs: state.docs });
  assert.match(first.win.localStorage.getItem(appDom.KEYS.docs), /"deletedCards"/, 'saved with the draft');
  await appDom.closeApp(first.dom);

  var again = appDom.open({ storage: { [appDom.KEYS.docs]: stored } });
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  again.App.toggleOverflowDrawer(true);
  assert.deepEqual(deletedRows(again).map(function (r) { return r.querySelector('.wo-deleted-card-text').textContent; }), ['Gulls on the wall.']);
  assert.equal(again.App.getDoc().meta.deletedCards.length, 1, 'the card deleted 30 days ago is gone for good');
  await appDom.closeApp(again.dom);
});

test('a trip through Source keeps the deleted cards', function () {
  var ctx = appDom.open();
  overflowWith(ctx, ['The tide was out.']);
  cardButton(ctx, 'Delete').click();
  ctx.App.toggleSourceMode();
  assert.equal(ctx.doc.getElementById('sourceTextarea').value.indexOf('The tide was out.'), -1, 'Source does not show them');
  ctx.App.toggleSourceMode();
  assert.equal(ctx.App.getDoc().meta.deletedCards[0].text, 'The tide was out.');
  assert.equal(deletedRows(ctx).length, 1);
});
