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
  assert.deepEqual([$('sourceCardTitle').value, $('sourceCardAuthor').value, $('sourceCardYear').value], ['Wanderlust', 'Solnit, Rebecca', '2000'], 'its details, filled in');
  assert.equal(shown('sourceCardShared'), true, 'and that every card of it follows them');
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

/* Slice C2: a card into the essay (the quotation, its citation, the reference, "In the essay") --- */

function blocks() { return activeDoc().blocks; }
function texts() { return Array.from(blocks(), function (b) { return b.type + ': ' + ctx.Core.shownVariant(b); }); }
function editable(id) { return ctx.doc.querySelector('.wo-block[data-block-id="' + id + '"] .wo-editable'); }
function lastToast() { var all = ctx.doc.querySelectorAll('.wo-toast'); return all[all.length - 1]; }
function used(card) { return card.querySelector('.wo-source-card-used'); }
function references() { return Array.from(ctx.win.WriteOnReferences.of(activeDoc()).entries, function (e) { return e.key; }); }
function caretIn(blockIndex) {
  editable(blocks()[blockIndex].id).focus();
  assert.equal(state().activeBlockId, blocks()[blockIndex].id);
}

test('"Add to essay" comes first on a card; Edit and Remove are under "•••"', function () {
  var card = cards()[0];
  assert.equal(card.querySelector('.wo-source-card-actions button').textContent, 'Add to essay');
  // Leaving a paragraph draws the panel again between a button's press and its release: a list that
  // has not changed keeps its buttons, so the press is not lost.
  ctx.App.refreshStatsAndLabIndicators();
  $('sourcesTab').click();
  assert.equal(cards()[0], card);
  var more = card.querySelector('.wo-source-card-more > button');
  var menu = card.querySelector('.wo-source-card-menu');
  assert.equal(more.getAttribute('aria-label'), 'More for this card');
  assert.deepEqual([more.getAttribute('aria-expanded'), menu.classList.contains('wo-hidden')], ['false', true]);
  more.click();
  assert.deepEqual([more.getAttribute('aria-expanded'), menu.classList.contains('wo-hidden')], ['true', false]);
  assert.equal(ctx.doc.activeElement, act(card, 'Edit'), 'the keyboard is on its first choice');
  key(menu, 'a');
  assert.equal(menu.classList.contains('wo-hidden'), false);
  key(menu, 'Escape');
  assert.deepEqual([more.getAttribute('aria-expanded'), menu.classList.contains('wo-hidden')], ['false', true]);
  assert.equal(ctx.doc.activeElement, more);
  more.click();
  more.click();
  assert.equal(menu.classList.contains('wo-hidden'), true, 'a second press closes it');
  more.click();
  act(card, 'Edit').dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true, relatedTarget: act(card, 'Remove') }));
  assert.equal(menu.classList.contains('wo-hidden'), false, 'moving inside it keeps it open');
  act(card, 'Remove').dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true, relatedTarget: $('newSourceCardBtn') }));
  assert.equal(menu.classList.contains('wo-hidden'), true, 'the keyboard leaving it closes it');
});

test('Add to essay: the quotation after the caret\'s paragraph, its citation on the line below, the caret after it', async function () {
  caretIn(1);
  var had = texts();
  act(cards()[0], 'Add to essay').click();
  assert.deepEqual(texts().slice(0, 4), had.slice(0, 2).concat(['quote: Walking keeps the body busy enough that the mind is left free.', 'p: [@solnit2000, p. 14]']));
  assert.deepEqual(texts().slice(4), had.slice(2), 'nothing else moved');
  var cite = blocks()[3];
  assert.equal(editable(cite.id).querySelector('.wo-cite').textContent, '(Solnit, 2000, p. 14)');
  assert.equal(ctx.doc.activeElement, editable(cite.id), 'the caret is after the citation');
  assert.equal(lastToast().firstChild.textContent, 'Added');
  assert.equal(lastToast().querySelector('button').textContent, 'Undo');
  assert.deepEqual(references(), ['solnit2000'], 'the source is a reference of the draft');
  assert.equal(shown('sourcesPanel'), true, 'on a wide window the panel stays');
  // On paper the piece ends with it (OQ-17; src/citation-ui.js draws the list when the page is printed).
  ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
  assert.deepEqual(Array.from($('printReferences').children, function (node) { return node.textContent; }),
    ['References', 'Solnit, R. (2000). Wanderlust.']);

  var card = cards()[0];
  assert.equal(used(card).textContent, '\u2713 In the essay');
  assert.equal(card.classList.contains('is-used'), true);
  assert.equal(act(card, 'Add to essay'), undefined, 'a card in the essay is not offered again');
  assert.ok(act(card, 'Note') && act(card, 'Edit') && act(card, 'Remove'));
  assert.equal(used(cards()[1]), null);

  await appDom.settle(ctx);
  assert.equal(stored().meta.sourceCards.sources[0].key, 'solnit2000', 'the key is kept on the source');
  assert.equal('inEssay' in stored().meta.sourceCards.cards[0], false, 'that it is in the essay is not stored');
  assert.doesNotMatch(JSON.stringify(stored().meta.sourceCards.cards), /used|essay/i);
});

test('a card already in the essay goes in again from "•••", at the caret, with the same Undo; "In the essay" stays (OQ-23)', function () {
  var had = texts();
  var was = state().activeBlockId;
  var card = cards()[0];
  card.querySelector('.wo-source-card-more > button').click();
  var again = act(card, 'Add to essay again');
  assert.equal(ctx.doc.activeElement, again, 'it is the first choice under "•••"');
  assert.equal(again.getAttribute('aria-label'), 'Add this card to the essay again as a quotation');
  again.click();
  assert.deepEqual(texts().slice(0, 6), had.slice(0, 4).concat(['quote: Walking keeps the body busy enough that the mind is left free.', 'p: [@solnit2000, p. 14]']), 'after the block the caret was in');
  assert.deepEqual(texts().slice(6), had.slice(4));
  assert.equal(ctx.doc.activeElement, editable(blocks()[5].id));
  assert.deepEqual(references(), ['solnit2000'], 'the same reference, not a second');
  assert.equal(used(cards()[0]).textContent, '\u2713 In the essay');
  assert.equal(lastToast().firstChild.textContent, 'Added');
  lastToast().querySelector('button').click();
  assert.deepEqual(texts(), had, 'Undo takes out the second quotation alone');
  assert.deepEqual(references(), ['solnit2000'], 'and leaves the reference the first one made');
  assert.equal(state().activeBlockId, was);
  assert.equal(used(cards()[0]).textContent, '\u2713 In the essay');
  assert.equal(act(cards()[1], 'Add to essay again'), undefined, 'a card not in the essay has "Add to essay" alone');
});

test('a second card from the source cites the same reference; Undo takes out both blocks, and the reference only if this made it', function () {
  var had = texts();
  act(cards()[1], 'Add to essay').click();
  assert.deepEqual(texts().slice(4, 6), ['quote: A city walked through is a city read.', 'p: [@solnit2000]'], 'after the citation the caret was left in');
  assert.deepEqual(references(), ['solnit2000'], 'one entry for the two');
  assert.ok(used(cards()[1]));
  lastToast().querySelector('button').click();
  assert.deepEqual(texts(), had);
  assert.deepEqual(references(), ['solnit2000'], 'the first card made it: it stays');
  assert.equal(used(cards()[1]), null);
  assert.ok(used(cards()[0]));
  assert.equal(ctx.doc.activeElement, editable(blocks()[3].id), 'the caret is back where it was');

  act(cards()[2], 'Add to essay').click();
  assert.deepEqual(references(), ['oppezzo2014', 'solnit2000']);
  assert.equal(ctx.Core.shownVariant(blocks()[5]), '[@oppezzo2014, p. 1142]');
  lastToast().querySelector('button').click();
  assert.deepEqual(texts(), had);
  assert.deepEqual(references(), ['solnit2000'], 'this one made its reference, so Undo takes it back');
  ctx.App.performUndo();
  assert.equal(texts().length, had.length + 2, 'and the page\'s own Undo brings the quotation back');
  ctx.App.performUndo();
  assert.deepEqual(texts(), had);

  // The page's Undo is for the words: a card made after the quotation went in is still here when it is undone.
  act(cards()[1], 'Add to essay').click();
  $('newSourceCardBtn').click();
  $('sourceCardSource').selectedIndex = 0;
  fill({ sourceCardExcerpt: 'Made after the quotation went in.' });
  submit();
  ctx.App.performUndo();
  assert.deepEqual(texts(), had);
  assert.equal(cards().length, 4);
  act(cards()[2], 'Remove').click();
  assert.equal(cards().length, 3);
});

test('the card stops saying "In the essay" when its quotation is rewritten or taken out', async function () {
  var quote = editable(blocks()[2].id);
  quote.textContent = 'Something of my own instead.';
  quote.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.ok(used(cards()[0]), 'the panel waits for a pause in typing');
  await new Promise(function (resolve) { setTimeout(resolve, 400); });
  assert.equal(used(cards()[0]), null);
  assert.ok(act(cards()[0], 'Add to essay'));
  assert.equal(cards()[0].classList.contains('is-used'), false);
});

test('the export has the quotation, its citation and the reference list, and no trace of the cards', function () {
  editable(blocks()[3].id).focus();
  act(cards()[0], 'Add to essay').click();
  var html = ctx.win.WriteOnNotes.html(activeDoc(), ctx.Core, ctx.win.WriteOnPublish.renderHtmlRuns);
  assert.match(html, /<blockquote>\s*(<p>)?Walking keeps the body busy enough that the mind is left free\.(<\/p>)?\s*<\/blockquote>\s*<p>\(Solnit, 2000, p\. 14\)<\/p>/);
  assert.match(html, /<h2>References<\/h2>\n<p>Solnit, R\. \(2000\)\. <em>Wanderlust<\/em>\.<\/p>/);
  assert.doesNotMatch(html, /A city walked through|People thought of more|For the ending|sourceCards|In the essay/, 'a card not added, a note, the panel: none of it');
  var md = ctx.Core.serializeWorkingMarkdown(activeDoc());
  assert.match(md, /> Walking keeps the body busy enough that the mind is left free\.\n\n\[@solnit2000, p\. 14\]/);
  assert.doesNotMatch(md, /A city walked through|For the ending/);
});

test('in a list the quotation goes after the list; with no caret, at the end; from Source, on the page; on a phone the panel closes', function () {
  var first = activeDoc();
  var other = ctx.Core.parseWorkingMarkdown('# Lists\n\nOpening.\n\n- one\n- two\n\nAfter.\n', { title: 'Lists' });
  other.meta.sourceCards = { sources: [{ id: 's1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' }, { id: 's2', title: '', author: '', year: '', url: '' }], cards: [
    { id: 'c1', sourceId: 's1', excerpt: 'First *starred* excerpt.', page: '', note: '', createdAt: 1 },
    { id: 'c2', sourceId: 's2', excerpt: 'Said by nobody known.', page: '', note: '', createdAt: 2 },
    { id: 'c3', sourceId: 's1', excerpt: 'Third excerpt.', page: 'p. 3', note: '', createdAt: 3 },
    { id: 'c4', sourceId: 's1', excerpt: 'Fourth excerpt.', page: '', note: '', createdAt: 4 }
  ] };
  state().docs.unshift(other);
  ctx.App.switchDraft(other.id);
  var one = texts().indexOf('ul: one');
  caretIn(one);
  act(cards()[0], 'Add to essay').click();
  assert.deepEqual(texts().slice(one), ['ul: one', 'ul: two', 'quote: First \\*starred\\* excerpt.', 'p: [@solnit2000]', 'p: After.']);
  assert.equal(editable(blocks()[one + 2].id).textContent.trim(), 'First *starred* excerpt.', 'its marks are words, not Markdown');
  assert.ok(used(cards()[0]));

  // A card with no named source: the quotation alone, the caret at its end; and with no caret's block, at the draft's end.
  state().activeBlockId = null;
  act(cards()[3], 'Add to essay').click();
  assert.deepEqual(texts().slice(-2), ['p: After.', 'quote: Said by nobody known.']);
  assert.equal(ctx.doc.activeElement, editable(blocks()[blocks().length - 1].id));
  assert.deepEqual(references(), ['solnit2000']);
  lastToast().querySelector('button').click();
  assert.equal(texts()[texts().length - 1], 'p: After.');

  // From Source the page comes back first, so the quotation is not lost when Source is left.
  ctx.App.toggleSourceMode();
  assert.equal(state().sourceMode, true);
  act(cards()[1], 'Add to essay').click();
  assert.equal(state().sourceMode, false);
  assert.deepEqual(texts().slice(-2), ['quote: Third excerpt.', 'p: [@solnit2000, p. 3]']);

  // On a phone the panel covers the page: it closes, and the page shows the quotation with the toast.
  Object.defineProperty(ctx.win, 'innerWidth', { value: 390, configurable: true });
  act(cards()[2], 'Add to essay').click();
  assert.equal(shown('overflowDrawer'), false);
  assert.equal(lastToast().firstChild.textContent, 'Added');
  assert.deepEqual(texts().slice(-2), ['quote: Fourth excerpt.', 'p: [@solnit2000]']);
  Object.defineProperty(ctx.win, 'innerWidth', { value: 1024, configurable: true });
  ctx.App.switchDraft(first.id);
});

/* Slice C1b: a source's details edited, alone or with a card; the reference made from it follows --- */

function groupEdit(n) { return ctx.doc.querySelectorAll('.wo-source-group-top > button')[n]; }
function pageText() { return ctx.doc.getElementById('pageView').textContent; }
function details() { return ['sourceCardTitle', 'sourceCardAuthor', 'sourceCardYear', 'sourceCardUrl'].map(function (id) { return $(id).value; }); }

test('a source\'s details are edited from its heading: its cards, its reference and the citations on the page follow', function () {
  $('sourcesToggleBtn').click();
  assert.match(pageText(), /\(Solnit, 2000, p\. 14\)/);
  groupEdit(0).click();
  assert.deepEqual([$('sourceCardFormTitle').textContent, $('sourceCardSave').textContent], ['Edit source', 'Save source']);
  assert.deepEqual([shown('sourceCardExcerptField'), shown('sourceCardSourceField'), shown('sourceCardCardRow'), $('sourceCardExcerpt').required], [false, false, false, false], 'the details alone');
  assert.deepEqual(details(), ['Wanderlust', 'Solnit, Rebecca', '2000', '']);
  assert.equal(ctx.doc.activeElement, $('sourceCardTitle'));
  assert.match($('sourceCardNew').textContent, /An organisation as author goes in braces/);
  fill({ sourceCardYear: '2001', sourceCardUrl: 'https://example.org/wanderlust' });
  submit();
  assert.equal(shown('sourceCardForm'), false);
  assert.equal(ctx.doc.activeElement, $('newSourceCardBtn'));
  assert.equal(cards()[0].querySelector('.wo-source-card-line').textContent, 'Solnit, Wanderlust (2001), p. 14');
  assert.equal(cards()[1].querySelector('.wo-source-card-line').textContent, 'Solnit, Wanderlust (2001)');
  assert.equal(activeDoc().meta.references, '@misc{solnit2000,\n  title = {Wanderlust},\n  author = {Solnit, Rebecca},\n  year = {2001},\n  url = {https://example.org/wanderlust}\n}');
  assert.match(pageText(), /\(Solnit, 2001, p\. 14\)/, 'the citation follows its entry at once');
  assert.equal(activeDoc().meta.sourceCards.sources[0].key, 'solnit2000', 'the key stays');
  assert.doesNotMatch(lastToast().textContent, /reference keeps/);
  var html = ctx.win.WriteOnNotes.html(activeDoc(), ctx.Core, ctx.win.WriteOnPublish.renderHtmlRuns);
  assert.match(html, /Solnit, R\. \(2001\)\. <em>Wanderlust<\/em>\./);
});

test('with a card, the chosen source\'s details are in the form and saved with it; "Edit source…" is under "•••"', function () {
  act(cards()[1], 'Edit').click();
  assert.deepEqual([shown('sourceCardExcerptField'), $('sourceCardExcerpt').required, shown('sourceCardShared')], [true, true, true]);
  assert.deepEqual(details().slice(0, 3), ['Wanderlust', 'Solnit, Rebecca', '2001']);
  $('sourceCardSource').value = '';
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.deepEqual([details().join(''), shown('sourceCardShared')], ['', false], 'a new source starts empty');
  $('sourceCardSource').selectedIndex = 0;
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  fill({ sourceCardYear: '2000', sourceCardPage: 'p. 20' });
  submit();
  assert.equal(cards()[1].querySelector('.wo-source-card-line').textContent, 'Solnit, Wanderlust (2000), p. 20');
  assert.match(pageText(), /\(Solnit, 2000, p\. 14\)/);

  // A source with no reference: nothing to rewrite, and its other details stay.
  act(cards()[2], 'Edit source\u2026').click();
  assert.equal($('sourceCardFormTitle').textContent, 'Edit source');
  fill({ sourceCardTitle: 'Give Your Ideas Some Legs: Walking and Creative Thinking' });
  submit();
  assert.match(ctx.doc.querySelectorAll('.wo-source-group-head')[1].textContent, /^Oppezzo & Schwartz, Give Your Ideas Some Legs: Walking and Creative Thinking/);
  assert.equal(activeDoc().meta.sourceCards.sources[1].year, '2014');
  assert.doesNotMatch(activeDoc().meta.references, /oppezzo/);
});

test('a reference the writer has changed keeps its details, and a line says so with a way to References…', async function () {
  activeDoc().meta.references = activeDoc().meta.references.replace('@misc', '@book');
  var kept = activeDoc().meta.references;
  groupEdit(0).click();
  fill({ sourceCardYear: '1999' });
  submit();
  assert.equal(activeDoc().meta.references, kept);
  assert.equal(cards()[0].querySelector('.wo-source-card-line').textContent, 'Solnit, Wanderlust (1999), p. 14');
  assert.match(pageText(), /\(Solnit, 2000, p\. 14\)/, 'the citation is the entry\'s');
  assert.equal(lastToast().firstChild.textContent, 'The reference keeps its own details');
  lastToast().querySelector('button').click();
  assert.equal(shown('referencesModal'), true);
  assert.equal($('referencesInput').value, kept);
  $('closeReferencesBtn').click();
  await appDom.settle(ctx);
  assert.equal(stored().meta.sourceCards.sources[0].year, '1999', 'stored with the draft');
});

test('a source with no year opens at the year; the form for a source closes when another draft is on the page', function () {
  $('newSourceCardBtn').click();
  assert.deepEqual([shown('sourceCardExcerptField'), $('sourceCardExcerpt').required, $('sourceCardFormTitle').textContent], [true, true, 'New card'], 'a card\'s form again');
  fill({ sourceCardExcerpt: 'Mile by mile.', sourceCardTitle: 'Notes', sourceCardAuthor: '{The Towpath Review}' });
  submit();
  assert.equal(ctx.doc.querySelectorAll('.wo-source-group-head')[2].textContent, 'The Towpath Review, Notes1');
  groupEdit(2).click();
  assert.equal(ctx.doc.activeElement, $('sourceCardYear'));
  var essay = activeDoc().id;
  ctx.App.switchDraft(state().docs.filter(function (d) { return d.title === 'Lists'; })[0].id);
  assert.equal(shown('sourceCardForm'), false);
  ctx.App.switchDraft(essay);
});

test('"Sources" is a command: the palette lists it, and it opens the panel at Sources and closes it', function () {
  $('overflowToggleBtn').click();
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  $('paletteInput').value = 'sources';
  $('paletteInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var option = Array.prototype.filter.call(ctx.doc.querySelectorAll('#paletteList [role="option"]'), function (o) { return /^Sources: passages from your reading/.test(o.textContent); })[0];
  option.click();
  assert.equal(shown('commandPalette'), false);
  assert.deepEqual([shown('overflowDrawer'), shown('sourcesPanel'), pressed('sourcesToggleBtn')], [true, true, true], 'from Overflow\'s tab it moves to Sources');
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.sources'; })[0];
  ctx.App.runCommand(cmd);
  assert.equal(shown('overflowDrawer'), false, 'run again, the panel closes');
});

test('the Sources tab no longer reads a backup: that is at the Library\'s foot (OQ-25)', function () {
  assert.equal($('sourceCardsBackBtn'), null);
  assert.doesNotMatch($('sourcesPanel').textContent, /backup/i);
  assert.ok($('restoreBackupBtn'));
});

test('the phone\'s button, and More\'s entry, are named for the tab last open and open on it (OQ-22)', function () {
  $('closeOverflowBtn').click();
  $('overflowToggleBtn').click();
  assert.deepEqual([$('mobileBarOverflowBtn').textContent, $('mobileOverflowBtn').textContent], ['Overflow', 'Overflow']);
  key($('overflowTab'), 'ArrowRight');
  assert.deepEqual([$('mobileBarOverflowBtn').textContent, $('mobileOverflowBtn').textContent], ['Sources', 'Sources'], 'the name follows the tab');
  assert.equal($('mobileBarOverflowBtn').getAttribute('aria-label'), null, 'its words are its accessible name');
  $('closeOverflowBtn').click();
  assert.equal($('mobileBarOverflowBtn').textContent, 'Sources', 'closed, it still says where it opens');
  $('mobileBarOverflowBtn').click();
  assert.deepEqual([shown('overflowDrawer'), shown('sourcesPanel')], [true, true]);
  $('mobileBarOverflowBtn').click();
  assert.equal(shown('overflowDrawer'), false);
  $('mobileOverflowBtn').click();
  assert.deepEqual([shown('overflowDrawer'), shown('sourcesPanel')], [true, true], 'More\'s entry opens the same tab');
  $('overflowTab').click();
  assert.deepEqual([$('mobileBarOverflowBtn').textContent, $('mobileOverflowBtn').textContent], ['Overflow', 'Overflow']);
  $('closeOverflowBtn').click();
});
