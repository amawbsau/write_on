'use strict';

// "From Readwise…" in jsdom (src/readwise-picker-ui.js; stream #293, slice C3b; docs/adr/0070 and
// 0069), against the stand-in server: the button beside "+ New card" for a signed-in writer on the
// hosted app; not connected it leads to Settings' Connections; connected, the picker: the search and
// its line, the list as a listbox, a source's highlights with real checkboxes, ticks kept across
// sources, each thing that can go wrong said where it happens, the two steps of a phone, and the
// import: cards that are copies, grouped, saying "Readwise", opened there from "•••", never twice.
// The real server with a stand-in Readwise, layout and themes: readwise.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var MODAL = 'readwisePickerModal';

// A page is slow to open in jsdom, so the tests share one, in order.
var ctx;
var server;
test.before(async function () {
  server = fakeServer(WRITER);
  ctx = appDom.open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  await ready();
});
test.after(async function () { await appDom.closeApp(ctx.dom); });

function $(id) { return ctx.doc.getElementById(id); }
function shown(id) { return appDom.shown(ctx, id); }
function state() { return ctx.App.getState(); }
function activeDoc() { return state().docs.filter(function (d) { return d.id === state().activeDocId; })[0]; }
function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
async function ready() {
  await state().readwiseReady;
  await wait(20);
}
function key(node, name) { node.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); }
function text(id) { return $(id).textContent; }
function options() { return Array.prototype.slice.call($('readwiseSourceList').children); }
function option(title) { return options().filter(function (o) { return o.firstChild.textContent === title; })[0]; }
function rows() { return Array.prototype.slice.call($('readwiseHighlightList').children); }
function box(row) { return row.querySelector('input[type="checkbox"]'); }
function tick(row) { box(row).click(); }
function reads(pattern) { return server.calls.filter(function (c) { return pattern.test(c.route); }).length; }
function cards() { return Array.prototype.slice.call(ctx.doc.querySelectorAll('#sourceCardsList .wo-source-card')); }
function lastToast() { var all = ctx.doc.querySelectorAll('.wo-toast'); return all[all.length - 1]; }
async function search(words) {
  $('readwiseSearch').value = words;
  key($('readwiseSearch'), 'Enter');
  await ready();
}
async function choose(title) {
  option(title).click();
  await ready();
}
async function openPicker() {
  $('fromReadwiseBtn').click();
  await ready();
}

test('signed in, "From Readwise…" is beside "+ New card"; not connected, it leads to Settings\' Connections', async function () {
  $('sourcesToggleBtn').click();
  var btn = $('fromReadwiseBtn');
  assert.equal(shown('fromReadwiseBtn'), true);
  assert.equal(btn.previousElementSibling, $('newSourceCardBtn'));
  assert.deepEqual([btn.textContent, btn.getAttribute('aria-haspopup')], ['From Readwise…', 'dialog']);
  btn.click();
  assert.equal(shown(MODAL), false);
  assert.equal(shown('settingsModal'), true);
  assert.equal($('settingsTab-connections').getAttribute('aria-selected'), 'true');
  assert.equal(reads(/readwise\/sources/), 0, 'nothing was asked of the library');
  // Settings already open (the writer came from there): the section is shown again, not a second dialog.
  $('settingsTab-account').click();
  btn.click();
  assert.equal($('settingsTab-connections').getAttribute('aria-selected'), 'true');

  server.readwiseTokens = ['DUMMY-NOT-A-TOKEN-' + Date.now().toString(36)];
  $('readwiseToken').value = server.readwiseTokens[0];
  $('readwiseConnectBtn').click();
  await ready();
  assert.equal(text('readwiseLine'), 'Connected · 1,284 highlights in 212 sources');
  $('closeSettingsBtn').click();
});

test('connected, it opens the picker: a labelled dialog, the search with the keyboard, the library read once and listed', async function () {
  $('fromReadwiseBtn').click();
  assert.equal(shown(MODAL), true);
  var modal = $(MODAL);
  assert.deepEqual([modal.getAttribute('role'), modal.getAttribute('aria-modal'), $(modal.getAttribute('aria-labelledby')).textContent, $(modal.getAttribute('aria-describedby')).textContent],
    ['dialog', 'true', 'From Readwise', 'Choose highlights to keep with this essay as source cards.']);
  assert.equal(ctx.doc.activeElement, $('readwiseSearch'));
  assert.equal(ctx.doc.querySelector('label[for="readwiseSearch"]').textContent, 'Search your Readwise library');
  assert.equal(text('readwiseMatchLine'), 'Reading your Readwise library…');
  assert.equal($('readwiseSourceList').getAttribute('aria-busy'), 'true');
  await ready();
  assert.equal(text('readwiseMatchLine'), '4 sources in your Readwise library');
  assert.equal($('readwiseSourceList').hasAttribute('aria-busy'), false);
  assert.equal($('readwiseSourceList').getAttribute('role'), 'listbox');
  assert.deepEqual(options().map(function (o) { return [o.getAttribute('role'), o.getAttribute('aria-selected'), o.tabIndex, o.firstChild.textContent, o.lastChild.textContent]; }), [
    ['option', 'false', 0, 'Wanderlust: A History of Walking', 'Rebecca Solnit · book · 3 highlights'],
    ['option', 'false', -1, 'A Philosophy of Walking', 'Frédéric Gros · book · 2 highlights'],
    ['option', 'false', -1, 'Notes on Walking to Work', 'article · 1 highlight'],
    ['option', 'false', -1, 'An Emptied Book', 'Nobody Now · book · 1 highlight']]);
  assert.equal(text('readwiseSourceLine'), 'Choose a source to see its highlights.');
  assert.equal(text('readwiseChosen'), 'No highlights chosen');
  assert.deepEqual([text('readwiseAddBtn'), $('readwiseAddBtn').disabled], ['Add cards', true]);
  assert.match($(MODAL).textContent, /Cards are copies: they stay if you disconnect Readwise\./);
});

test('typing searches after a pause, Enter at once; the line says how many match, and a list that is the same is not drawn again', async function () {
  var before = reads(/readwise\/sources/);
  $('readwiseSearch').value = 'walk';
  $('readwiseSearch').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  $('readwiseSearch').value = 'walking';
  $('readwiseSearch').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(reads(/readwise\/sources/), before, 'not at each key');
  await wait(380);
  await ready();
  assert.equal(reads(/readwise\/sources/), before + 1);
  assert.equal(text('readwiseMatchLine'), '3 sources match “walking”');
  assert.equal(options().length, 3);
  var first = options()[0];
  key($('readwiseSearch'), 'a'); // any other key is the box's own
  $('readwiseSearch').value = 'WALKING ';
  key($('readwiseSearch'), 'Enter');
  assert.equal(text('readwiseMatchLine'), 'Searching…');
  assert.equal(options()[0], first, 'the list stays while the answer is awaited');
  await ready();
  assert.equal(options()[0], first, 'and is not drawn again for the same sources');
  await search('zebra');
  assert.equal(text('readwiseMatchLine'), 'Nothing in your Readwise library matches “zebra”.');
  assert.equal(options().length, 0);
  await search('');
  assert.equal(options().length, 4);
});

test('the list is a listbox: the arrows, Home and End move along it, Enter or Space chooses, and the source\'s highlights are read', async function () {
  var all = options();
  all[0].focus();
  key(all[0], 'ArrowDown');
  assert.equal(ctx.doc.activeElement, all[1]);
  key(all[1], 'End');
  assert.equal(ctx.doc.activeElement, all[3]);
  key(all[3], 'ArrowDown');
  assert.equal(ctx.doc.activeElement, all[3], 'the end is the end');
  key(all[3], 'Home');
  assert.equal(ctx.doc.activeElement, all[0]);
  key(all[0], 'ArrowUp');
  key(all[0], 'x');
  assert.equal(ctx.doc.activeElement, all[0]);
  assert.equal(reads(/readwise\/highlights/), 0, 'moving reads nothing');
  key(all[0], 'Enter');
  assert.equal(text('readwiseSourceTitle'), 'Wanderlust: A History of Walking');
  assert.equal(text('readwiseSourceLine'), 'Reading its highlights…');
  assert.equal($('readwiseHighlightList').getAttribute('aria-busy'), 'true');
  await ready();
  assert.equal($('readwiseHighlightList').hasAttribute('aria-busy'), false);
  assert.deepEqual(options().map(function (o) { return [o.getAttribute('aria-selected'), o.tabIndex]; }), [['true', 0], ['false', -1], ['false', -1], ['false', -1]]);
  assert.equal(text('readwiseSourceLine'), 'Rebecca Solnit · 3 highlights');
  assert.equal($(MODAL).getAttribute('data-step'), 'highlights');
  assert.deepEqual(rows().map(function (r) { return Array.prototype.map.call(r.querySelectorAll('.wo-rw-highlight-says > span'), function (s) { return s.textContent; }); }), [
    ['Thinking is usually counted as doing nothing, and doing nothing is hard to do.', 'p. 5'],
    ['Walking keeps the body busy enough that the mind is left free to wander.', 'Note: For the opening.', 'p. 14'],
    ['A city walked through is a city read, one street at a time.']]);
  assert.ok(rows().every(function (r) { return box(r).closest('label').contains(r.querySelector('.wo-rw-highlight-text')) && !box(r).disabled; }), 'each box is a real checkbox, labelled by its highlight');
  key(all[1], ' ');
  await ready();
  assert.equal(text('readwiseSourceTitle'), 'A Philosophy of Walking');
  assert.equal(rows().length, 2);
});

test('ticks are kept from one source to the next, the foot counts them all, and a source is read once', async function () {
  tick(rows()[0]);
  assert.equal(text('readwiseChosen'), '1 highlight chosen');
  assert.deepEqual([text('readwiseAddBtn'), $('readwiseAddBtn').disabled], ['Add 1 card', false]);
  await choose('Wanderlust: A History of Walking');
  assert.equal(reads(/highlights\?source=101/), 1, 'read once while the picker is open');
  tick(rows()[2]);
  tick(rows()[0]);
  tick(rows()[1]);
  assert.equal(text('readwiseChosen'), '4 highlights chosen');
  tick(rows()[2]);
  assert.deepEqual([text('readwiseChosen'), text('readwiseAddBtn')], ['3 highlights chosen', 'Add 3 cards']);
  await choose('A Philosophy of Walking');
  assert.deepEqual(rows().map(function (r) { return box(r).checked; }), [true, false]);
  await choose('An Emptied Book');
  assert.equal(text('readwiseSourceLine'), 'Nobody Now · This source has no highlights in Readwise now.');
  assert.equal(rows().length, 0);
  assert.equal(text('readwiseChosen'), '3 highlights chosen');
});

test('what can go wrong with a source is said in its pane, with a way on; the ticks stay', async function () {
  server.readwiseReadFails = [503, 'readwise_busy', 30];
  await choose('Notes on Walking to Work');
  assert.equal(shown('readwiseHighlightsProblem'), true);
  assert.equal(text('readwiseHighlightsSaid'), 'Readwise asks us to wait 30 seconds. Then try again.');
  assert.equal($('readwiseHighlightsSaid').getAttribute('role'), 'alert');
  assert.deepEqual([text('readwiseHighlightsAct'), text('readwiseSourceTitle'), text('readwiseSourceLine'), rows().length], ['Try again', 'Notes on Walking to Work', '', 0]);
  assert.equal(shown('readwiseSourcesProblem'), false, 'the list of sources is as it was');
  server.readwiseReadFails = null;
  $('readwiseHighlightsAct').click();
  await ready();
  assert.equal(shown('readwiseHighlightsProblem'), false);
  assert.deepEqual([text('readwiseSourceLine'), rows().length, text('readwiseChosen')], ['1 highlight', 1, '3 highlights chosen']);
  server.readwiseBooks[0].title = '';
});

test('what can go wrong with a search is said over the list; only the latest answer is shown; Esc while the box waits asks nothing', async function () {
  server.readwiseReadFails = [502, 'readwise_unreachable'];
  await search('gros');
  assert.equal(text('readwiseSourcesSaid'), 'drafti.ng’s server couldn’t reach Readwise. Try again in a moment.');
  assert.deepEqual([text('readwiseSourcesAct'), text('readwiseMatchLine'), options().length], ['Try again', '', 0]);
  server.readwiseReadFails = null;
  $('readwiseSourcesAct').click();
  await ready();
  assert.equal(shown('readwiseSourcesProblem'), false);
  assert.equal(text('readwiseMatchLine'), '1 source matches “gros”');

  // A slow answer to an earlier search arrives after a later one's: it is not drawn.
  var release;
  server.readwiseSlow = new Promise(function (resolve) { release = resolve; });
  $('readwiseSearch').value = 'notes';
  key($('readwiseSearch'), 'Enter');
  var slow = state().readwiseReady;
  server.readwiseSlow = null;
  await search('solnit');
  release();
  await slow;
  await wait(20);
  assert.equal(text('readwiseMatchLine'), '1 source matches “solnit”');
  assert.deepEqual(options().map(function (o) { return o.firstChild.textContent; }), ['Untitled'], 'a source with no title still has a name to press');

  // The same for a source's highlights: the one chosen last is the one shown.
  server.readwiseBooks[0].title = 'Wanderlust: A History of Walking';
  await search('');
  server.readwiseSlow = new Promise(function (resolve) { release = resolve; });
  option('Notes on Walking to Work').click(); // read already: shown at once
  option('An Emptied Book').click();
  server.readwiseBooks.push({ id: 106, title: 'A Late Answer', author: '', category: '', url: '', list: [] });
  release();
  await ready();
  assert.equal(text('readwiseSourceTitle'), 'An Emptied Book');

  var before = reads(/readwise\/sources/);
  $('readwiseSearch').value = 'walking';
  $('readwiseSearch').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  key($('readwiseSearch'), 'Escape');
  assert.equal(shown(MODAL), false);
  await wait(380);
  assert.equal(reads(/readwise\/sources/), before);
  assert.equal(ctx.doc.activeElement, $('fromReadwiseBtn'), 'the keyboard is back where the picker was opened');
});

test('a phone shows one step at a time: the sources, then a source\'s highlights with a way back', async function () {
  ctx.win.innerWidth = 390;
  await openPicker();
  assert.equal(text('readwiseChosen'), 'No highlights chosen', 'a picker opened again starts from nothing');
  assert.equal($(MODAL).getAttribute('data-step'), 'sources');
  await choose('A Philosophy of Walking');
  assert.equal($(MODAL).getAttribute('data-step'), 'highlights');
  assert.equal(ctx.doc.activeElement, $('readwiseSourceTitle'));
  $('readwiseBackBtn').click();
  assert.equal($(MODAL).getAttribute('data-step'), 'sources');
  assert.equal(ctx.doc.activeElement, option('A Philosophy of Walking'));
  ctx.win.innerWidth = 1024;
  await search('zebra');
  $('readwiseBackBtn').click();
  assert.equal(ctx.doc.activeElement, $('readwiseSearch'), 'with no source in the list, back is the search');
  $('readwisePickerCancel').click();
  assert.equal(shown(MODAL), false);
});

test('the chosen highlights become cards: copies grouped by source, each saying "Readwise", stored with where they are from', async function () {
  var had = cards().length;
  await openPicker();
  await choose('Wanderlust: A History of Walking');
  tick(rows()[1]);
  tick(rows()[0]);
  await choose('Notes on Walking to Work');
  tick(rows()[0]);
  assert.equal(text('readwiseAddBtn'), 'Add 3 cards');
  $('readwiseAddBtn').click();
  assert.equal(shown(MODAL), false);
  assert.equal(shown('sourcesPanel'), true);
  assert.equal(lastToast().textContent.replace(/Undo.*/, ''), '3 cards added');
  assert.equal(cards().length, had + 3);
  assert.deepEqual(Array.prototype.map.call(ctx.doc.querySelectorAll('#sourceCardsList .wo-source-group-head'), function (h) { return h.textContent; }),
    ['Solnit, Wanderlust: A History of Walking2', 'Notes on Walking to Work1']);
  assert.deepEqual(cards().map(function (c) { return [c.querySelector('.wo-source-card-text').textContent.slice(0, 12), c.querySelector('.wo-source-card-ref').textContent, c.querySelector('.wo-source-card-from').textContent]; }), [
    ['Thinking is ', 'Solnit, Wanderlust: A History of Walking, p. 5', 'Readwise'],
    ['Walking keep', 'Solnit, Wanderlust: A History of Walking, p. 14', 'Readwise'],
    ['The towpath ', 'Notes on Walking to Work', 'Readwise']]);
  assert.match(cards()[1].querySelector('.wo-source-card-note').textContent, /For the opening\./);
  var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs.filter(function (d) { return d.id === state().activeDocId; })[0].meta.sourceCards;
  assert.deepEqual(stored.sources.map(function (s) { return [s.title, s.author, s.year, s.url, s.readwise]; }), [
    ['Wanderlust: A History of Walking', 'Rebecca Solnit', '', '', '101'], ['Notes on Walking to Work', '', '', 'https://towpath.example/walking-to-work', '103']]);
  assert.deepEqual(stored.cards.map(function (c) { return [c.page, c.from]; }), [
    ['p. 5', { kind: 'readwise', id: '9001', url: 'https://readwise.io/open/9001' }],
    ['p. 14', { kind: 'readwise', id: '9002', url: 'https://readwise.io/open/9002' }],
    ['', { kind: 'readwise', id: '9201', url: 'https://readwise.io/open/9201' }]]);
});

test('"Open in Readwise" is under "•••" for an imported card: a new tab, at the https address the server sent; a card by hand has neither', function () {
  var link = cards()[0].querySelector('.wo-source-card-menu a');
  assert.deepEqual([link.textContent, link.getAttribute('href'), link.target, link.rel], ['Open in Readwise', 'https://readwise.io/open/9001', '_blank', 'noopener noreferrer']);
  $('newSourceCardBtn').click();
  $('sourceCardExcerpt').value = 'A passage typed by hand.';
  $('sourceCardTitle').value = 'A Notebook';
  $('sourceCardForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  var byHand = cards()[cards().length - 1];
  assert.equal(byHand.querySelector('.wo-source-card-from'), null);
  assert.equal(byHand.querySelector('.wo-source-card-menu a'), null);
  assert.equal(byHand.querySelector('.wo-source-card-line').textContent, 'A Notebook');
});

test('a highlight that is already a card in this essay is dimmed, says so and cannot be ticked; nothing is imported twice', async function () {
  await openPicker();
  await choose('Wanderlust: A History of Walking');
  assert.deepEqual(rows().map(function (r) { return [r.classList.contains('is-card'), box(r).disabled, box(r).checked, r.querySelector('.wo-rw-highlight-meta') && r.querySelector('.wo-rw-highlight-meta').textContent]; }), [
    [true, true, false, 'p. 5 · Already a card in this essay'],
    [true, true, false, 'p. 14 · Already a card in this essay'],
    [false, false, false, null]]);
  // Ticked here, and made a card elsewhere before Add is pressed (another device's sync): it is not added again.
  tick(rows()[2]);
  var held = activeDoc().meta.sourceCards;
  held.cards.push({ id: 'elsewhere', sourceId: held.sources[0].id, excerpt: 'A city walked through.', page: '', note: '', createdAt: 1, from: { kind: 'readwise', id: '9003', url: '' } });
  var had = ctx.doc.querySelectorAll('.wo-toast').length;
  $('readwiseAddBtn').click();
  assert.equal(shown(MODAL), false);
  assert.equal(ctx.doc.querySelectorAll('.wo-toast').length, had, 'nothing was added, so nothing is said');
  assert.equal(activeDoc().meta.sourceCards.cards.length, 5);
});

test('Undo on the toast takes back the cards an add made, and they can be chosen again', async function () {
  await openPicker();
  await choose('A Philosophy of Walking');
  tick(rows()[0]);
  $('readwiseAddBtn').click();
  assert.equal(activeDoc().meta.sourceCards.cards.length, 6);
  assert.equal(lastToast().textContent.replace(/Undo.*/, ''), '1 card added');
  lastToast().querySelector('button').click();
  assert.equal(activeDoc().meta.sourceCards.cards.length, 5);
  assert.equal(cards().length, 5);
  await openPicker();
  await choose('A Philosophy of Walking');
  assert.equal(box(rows()[0]).disabled, false);
  $('readwisePickerClose').click();
  assert.equal(shown(MODAL), false);
});

test('a connection Readwise no longer takes, or one removed elsewhere, leads to Connections from the picker', async function () {
  server.readwiseReadFails = [409, 'readwise_refused'];
  await openPicker();
  assert.equal(text('readwiseSourcesSaid'), 'Readwise no longer takes the token kept for you. Disconnect in Settings, Connections, then connect again.');
  assert.equal(text('readwiseSourcesAct'), 'Open Connections');
  $('readwiseSourcesAct').click();
  assert.equal(shown(MODAL), false);
  assert.equal(shown('settingsModal'), true);
  assert.equal($('settingsTab-connections').getAttribute('aria-selected'), 'true');
  server.readwiseReadFails = null;

  // Disconnected: the cards stay, and the button leads to Connections again.
  $('readwiseDisconnectBtn').click();
  await ready();
  $('closeSettingsBtn').click();
  assert.equal(cards().length, 5);
  assert.equal(cards()[0].querySelector('.wo-source-card-from').textContent, 'Readwise');
  $('fromReadwiseBtn').click();
  assert.equal(shown(MODAL), false);
  assert.equal(shown('settingsModal'), true);
  $('closeSettingsBtn').click();
});

test('signed out, the button goes', async function () {
  $('settingsBtn').click();
  $('settingsTab-account').click();
  server.user = null;
  ctx.App.getState();
  $('accountSignOutBtn').click();
  await wait(40);
  assert.equal(shown('fromReadwiseBtn'), false);
});
