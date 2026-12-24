'use strict';

// Source cards, slice C1 of stream #293 (docs/adr/0069), in jsdom: the panel Overflow and Sources
// share (two tabs, the bar's two buttons, the tab remembered), a card made by hand, edited, given a
// note, removed and put back, grouped by source, stored with the draft and out of the working .md.
// Layout, real focus, touch and the themes: source-cards.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

// A page is slow to open in jsdom, so the tests share one, in order.
var ctx;
test.before(async function () {
  ctx = appDom.open();
  await appDom.settle(ctx);
});
test.after(async function () { await appDom.closeApp(ctx.dom); });

function $(id) { return ctx.doc.getElementById(id); }
function shown(id) { return appDom.shown(ctx, id); }
function state() { return ctx.App.getState(); }
function activeDoc() { return state().docs.filter(function (d) { return d.id === state().activeDocId; })[0]; }
function pressed(id) { return $(id).getAttribute('aria-pressed') === 'true'; }
function key(node, name) { node.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); }
function fill(values) { Object.keys(values).forEach(function (id) { $(id).value = values[id]; }); }
function submit() { $('sourceCardForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true })); }
function cards() { return Array.prototype.slice.call(ctx.doc.querySelectorAll('#sourceCardsList .wo-source-card')); }
function act(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}
function stored() {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs.filter(function (d) { return d.id === state().activeDocId; })[0];
}

test('one panel, two tabs: each bar button opens its tab, and a second press closes', function () {
  assert.equal(shown('overflowDrawer'), false);
  $('sourcesToggleBtn').click();
  assert.equal(shown('sourcesPanel'), true);
  assert.equal(shown('overflowPanel'), false);
  assert.equal(shown('sourcesSub'), true);
  assert.deepEqual([pressed('sourcesToggleBtn'), pressed('overflowToggleBtn')], [true, false]);
  assert.equal($('sourcesTab').getAttribute('aria-selected'), 'true');
  assert.match($('sourceCardsList').textContent, /No cards yet/);

  $('overflowToggleBtn').click();
  assert.equal(shown('overflowDrawer'), true, 'the other button changes the tab, the panel stays');
  assert.equal(shown('overflowList'), true);
  assert.equal(shown('sourcesPanel'), false);
  assert.deepEqual([pressed('sourcesToggleBtn'), pressed('overflowToggleBtn')], [false, true]);
  $('overflowToggleBtn').click();
  assert.equal(shown('overflowDrawer'), false);
  assert.deepEqual([pressed('sourcesToggleBtn'), pressed('overflowToggleBtn')], [false, false]);
});

test('the tabs are a tablist: one Tab stop, the arrows, Home and End move, and the tab is remembered', async function () {
  $('overflowToggleBtn').click();
  assert.deepEqual([$('overflowTab').tabIndex, $('sourcesTab').tabIndex], [0, -1]);
  key($('overflowTab'), 'ArrowRight');
  assert.equal(ctx.doc.activeElement, $('sourcesTab'));
  assert.equal(shown('sourcesPanel'), true);
  assert.deepEqual([$('overflowTab').tabIndex, $('sourcesTab').tabIndex], [-1, 0]);
  key($('sourcesTab'), 'ArrowRight');
  assert.equal(shown('overflowPanel'), true, 'round to the first');
  key($('overflowTab'), 'End');
  assert.equal(shown('sourcesPanel'), true);
  key($('sourcesTab'), 'End');
  key($('sourcesTab'), 'a');
  assert.equal(shown('sourcesPanel'), true, 'a key that moves nowhere changes nothing');
  key($('sourcesTab'), 'Home');
  assert.equal(shown('overflowPanel'), true);
  $('sourcesTab').click();
  assert.equal(state().settings.panelTab, 'sources');
  await appDom.settle(ctx);
  assert.equal(JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)).panelTab, 'sources');

  $('closeOverflowBtn').click();
  assert.equal(shown('overflowDrawer'), false);
  $('mobileBarOverflowBtn').click();
  assert.equal(shown('sourcesPanel'), true, 'the phone\'s button opens the tab last used');
  $('mobileBarOverflowBtn').click();
  assert.equal(shown('overflowDrawer'), false);
  $('minOverflowBtn').click();
  assert.equal(shown('overflowPanel'), true, 'Overflow\'s own ways in open Overflow');
  $('sourcesTab').click();
});

test('a card by hand: the passage, a new source, a page and a note', async function () {
  $('newSourceCardBtn').click();
  assert.equal(shown('sourceCardForm'), true);
  assert.equal(shown('newSourceCardBtn'), false);
  assert.equal(ctx.doc.activeElement, $('sourceCardExcerpt'));
  assert.equal(shown('sourceCardNew'), true, 'with no source yet, the new source\'s fields');
  submit();
  assert.equal(cards().length, 0, 'no excerpt, no card');
  assert.equal(shown('sourceCardForm'), true);

  fill({ sourceCardExcerpt: 'Walking keeps the body busy enough that the mind is left free.', sourceCardTitle: 'Wanderlust', sourceCardAuthor: 'Solnit, Rebecca', sourceCardYear: '2000', sourceCardPage: 'p. 14' });
  submit();
  assert.equal(shown('sourceCardForm'), false);
  assert.equal(ctx.doc.activeElement, $('newSourceCardBtn'));
  assert.equal(cards().length, 1);
  assert.equal(cards()[0].querySelector('.wo-source-card-text').textContent, 'Walking keeps the body busy enough that the mind is left free.');
  assert.equal(cards()[0].querySelector('.wo-source-card-line').textContent, 'Solnit, Wanderlust (2000), p. 14');
  assert.equal(cards()[0].querySelector('cite').textContent, 'Wanderlust');
  assert.equal(ctx.doc.querySelector('.wo-source-group-head').textContent, 'Solnit, Wanderlust1');
  assert.deepEqual([$('sourcesBadge').textContent, $('sourcesTabCount').textContent], ['1', '1']);

  await appDom.settle(ctx);
  assert.equal(stored().meta.sourceCards.cards[0].page, 'p. 14', 'stored with the draft');
  assert.doesNotMatch(ctx.Core.serializeWorkingMarkdown(activeDoc()), /Walking keeps|Wanderlust/, 'never in the working .md');
});

test('a second card names the source already here, or a new one; cards are grouped by source', function () {
  $('newSourceCardBtn').click();
  assert.equal($('sourceCardSource').options.length, 2);
  assert.equal($('sourceCardSource').value, '', 'New source… until one is chosen');
  $('sourceCardSource').selectedIndex = 0;
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(shown('sourceCardNew'), false);
  fill({ sourceCardExcerpt: 'A city walked through is a city read.' });
  submit();
  $('newSourceCardBtn').click();
  fill({ sourceCardExcerpt: 'People thought of more while walking.', sourceCardTitle: 'Give Your Ideas Some Legs', sourceCardAuthor: 'Oppezzo, Marily and Schwartz, Daniel L.', sourceCardYear: '2014' });
  submit();
  var heads = Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-source-group-head'), function (h) { return h.textContent; });
  assert.deepEqual(heads, ['Solnit, Wanderlust2', 'Oppezzo & Schwartz, Give Your Ideas Some Legs1']);
  assert.equal($('sourcesBadge').textContent, '3');
});

test('a card is given a note, edited and cancelled', function () {
  var card = cards()[2];
  assert.equal(card.querySelector('.wo-source-card-note'), null);
  act(card, 'Note').click();
  assert.equal($('sourceCardFormTitle').textContent, 'Edit card');
  assert.equal($('sourceCardSave').textContent, 'Save card');
  assert.equal(ctx.doc.activeElement, $('sourceCardNote'));
  assert.equal($('sourceCardExcerpt').value, 'People thought of more while walking.');
  fill({ sourceCardNote: 'For the ending' });
  submit();
  assert.equal(cards()[2].querySelector('.wo-source-card-note').textContent, 'Note For the ending');
  assert.ok(act(cards()[2], 'Edit note'));

  act(cards()[2], 'Edit').click();
  fill({ sourceCardExcerpt: 'Changed, then not.' });
  $('sourceCardCancel').click();
  assert.equal(shown('sourceCardForm'), false);
  assert.equal(ctx.doc.activeElement, $('newSourceCardBtn'));
  assert.equal(cards()[2].querySelector('.wo-source-card-text').textContent, 'People thought of more while walking.');

  act(cards()[2], 'Edit').click();
  fill({ sourceCardExcerpt: 'Asked for new uses, people thought of more while walking.', sourceCardPage: 'p. 1142' });
  submit();
  assert.equal(cards()[2].querySelector('.wo-source-card-line').textContent, 'Oppezzo & Schwartz, Give Your Ideas Some Legs (2014), p. 1142');
});

test('a card is removed, and Undo puts it back; the form closes when its card goes or the draft changes', function () {
  act(cards()[1], 'Edit').click();
  act(cards()[1], 'Remove').click();
  assert.equal(shown('sourceCardForm'), false, 'the form was on the card removed');
  assert.equal(cards().length, 2);
  assert.match(ctx.doc.querySelector('.wo-toast').textContent, /Card removed/);
  ctx.doc.querySelector('.wo-toast button').click();
  assert.equal(cards().length, 3);
  assert.equal(cards()[1].querySelector('.wo-source-card-text').textContent, 'A city walked through is a city read.');

  act(cards()[0], 'Edit').click();
  var first = activeDoc();
  var other = ctx.Core.parseWorkingMarkdown('# Other\n\nNothing here.\n', { title: 'Other' });
  state().docs.unshift(other);
  ctx.App.switchDraft(other.id);
  assert.equal(shown('sourceCardForm'), false);
  assert.equal(cards().length, 0, 'another draft has its own cards');
  assert.equal($('sourcesBadge').textContent, '0');
  ctx.App.switchDraft(first.id);
  assert.equal(cards().length, 3);
});
