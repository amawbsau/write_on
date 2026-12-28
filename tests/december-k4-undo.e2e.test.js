'use strict';

// Stream #259 slice K4, fq-19 B (docs/adr/0069, decision 14 as amended): the page's Undo after an
// edit to a source's details puts the details back, with the reference the app made from them, so
// the reference still follows the source afterwards. Redo makes the edit again. In jsdom.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var ctx;
test.before(async function () {
  ctx = appDom.open();
  await appDom.settle(ctx);
});
test.after(async function () { await appDom.closeApp(ctx.dom); });

function $(id) { return ctx.doc.getElementById(id); }
function state() { return ctx.App.getState(); }
function activeDoc() { return state().docs.filter(function (d) { return d.id === state().activeDocId; })[0]; }
function fill(values) { Object.keys(values).forEach(function (id) { $(id).value = values[id]; }); }
function submit() { $('sourceCardForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true })); }
function cards() { return Array.prototype.slice.call(ctx.doc.querySelectorAll('#sourceCardsList .wo-source-card')); }
function act(card, label) {
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}
function groupEdit(n) { return ctx.doc.querySelectorAll('.wo-source-group-top > button')[n]; }
function pageText() { return $('pageView').textContent; }
function source(n) { return JSON.parse(JSON.stringify(activeDoc().meta.sourceCards.sources[n])); }
function line(n) { return cards()[n].querySelector('.wo-source-card-line').textContent; }
function stored() {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs.filter(function (d) { return d.id === state().activeDocId; })[0];
}
function words() { return Array.from(activeDoc().blocks, function (b) { return ctx.Core.shownVariant(b); }); }

var ENTRY_2000 = '@misc{solnit2000,\n  title = {Wanderlust},\n  author = {Solnit, Rebecca},\n  year = {2000}\n}';

test('Undo after an edit to a cited source puts its details and its reference back; Redo edits it again', async function () {
  $('sourcesToggleBtn').click();
  $('newSourceCardBtn').click();
  fill({ sourceCardExcerpt: 'Walking keeps the body busy enough that the mind is left free.', sourceCardTitle: 'Wanderlust', sourceCardAuthor: 'Solnit, Rebecca', sourceCardYear: '2000', sourceCardPage: 'p. 14' });
  submit();
  act(cards()[0], 'Add to essay').click();
  assert.equal(activeDoc().meta.references, ENTRY_2000);
  var written = words();

  groupEdit(0).click();
  fill({ sourceCardYear: '2001', sourceCardTitle: 'Wanderlust: A History of Walking' });
  submit();
  assert.equal(source(0).year, '2001');
  assert.match(activeDoc().meta.references, /year = \{2001\}/);
  assert.match(pageText(), /\(Solnit, 2001, p\. 14\)/);
  // A card made after the edit, and words typed in its note: Undo is not for those.
  $('newSourceCardBtn').click();
  $('sourceCardSource').selectedIndex = 0;
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  fill({ sourceCardExcerpt: 'A city walked through is a city read.' });
  submit();
  assert.equal(cards().length, 2);

  assert.equal(ctx.App.performUndo(), true);
  assert.deepEqual(source(0), { id: source(0).id, title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '', key: 'solnit2000' }, 'the source is as it was before the edit');
  assert.equal(activeDoc().meta.references, ENTRY_2000, 'and so is its reference');
  assert.match(pageText(), /\(Solnit, 2000, p\. 14\)/);
  assert.equal(line(0), 'Solnit, Wanderlust (2000), p. 14', 'the panel shows it');
  assert.equal(cards().length, 2, 'the card made since is still here');
  assert.deepEqual(words(), written, 'no word of the page changed');
  await appDom.settle(ctx);
  assert.equal(stored().meta.sourceCards.sources[0].year, '2000', 'stored');

  assert.equal(ctx.App.performRedo(), true);
  assert.equal(source(0).title, 'Wanderlust: A History of Walking');
  assert.equal(source(0).year, '2001');
  assert.match(activeDoc().meta.references, /year = \{2001\}/);
  assert.equal(line(0), 'Solnit, Wanderlust: A History of Walking (2001), p. 14');
  assert.equal(cards().length, 2);

  assert.equal(ctx.App.performUndo(), true);
  assert.equal(activeDoc().meta.references, ENTRY_2000);
  // The reference is again what the app would write for the source, so the next edit rewrites it.
  groupEdit(0).click();
  fill({ sourceCardYear: '1999' });
  submit();
  assert.match(activeDoc().meta.references, /year = \{1999\}/, 'the reference follows the source again');
  var toasts = ctx.doc.querySelectorAll('.wo-toast');
  assert.doesNotMatch(toasts[toasts.length - 1].textContent, /reference keeps/);
});

test('a source with no reference: its edit is a step too, and Undo puts its details back', function () {
  $('newSourceCardBtn').click();
  $('sourceCardSource').value = '';
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  fill({ sourceCardExcerpt: 'People thought of more while walking.', sourceCardTitle: 'Give Your Ideas Some Legs', sourceCardAuthor: 'Oppezzo, Marily', sourceCardYear: '2014' });
  submit();
  var steps = state().undoStack.length;
  var references = activeDoc().meta.references;
  var written = words();
  groupEdit(1).click();
  fill({ sourceCardTitle: 'Give Your Ideas Some Legs: Walking and Creative Thinking', sourceCardUrl: 'https://example.org/legs' });
  submit();
  assert.equal(state().undoStack.length, steps + 1);
  assert.equal(source(1).url, 'https://example.org/legs');
  ctx.App.performUndo();
  assert.deepEqual(source(1), { id: source(1).id, title: 'Give Your Ideas Some Legs', author: 'Oppezzo, Marily', year: '2014', url: '' });
  assert.equal(activeDoc().meta.references, references);
  assert.deepEqual(words(), written);
  assert.equal(cards().length, 3);

  // Saved with nothing changed: no step, so the next Undo is not spent on nothing.
  steps = state().undoStack.length;
  groupEdit(1).click();
  submit();
  assert.equal(state().undoStack.length, steps);
});

test('an Undo of a change made after the edit leaves the edited source alone; its own step puts it back; an earlier one changes it no more', function () {
  var first = activeDoc().blocks[0].id;
  var second = activeDoc().blocks[1].id;
  function ghosted(id) { return Boolean(activeDoc().blocks.filter(function (b) { return b.id === id; })[0].ghosted); }
  ctx.App.toggleGhostBlock(first);
  groupEdit(1).click();
  fill({ sourceCardYear: '2015' });
  submit();
  ctx.App.toggleGhostBlock(second);
  assert.deepEqual([ghosted(first), ghosted(second)], [true, true]);
  ctx.App.performUndo();
  assert.equal(source(1).year, '2015', 'the change after it undone: the source is as edited');
  assert.deepEqual([ghosted(first), ghosted(second)], [true, false]);
  ctx.App.performUndo();
  assert.equal(source(1).year, '2014', 'its own step');
  assert.equal(ghosted(first), true);
  ctx.App.performUndo();
  assert.equal(source(1).year, '2014');
  assert.equal(ghosted(first), false);
  ctx.App.performRedo();
  assert.equal(source(1).year, '2014', 'Redo of the change before it: not yet');
  ctx.App.performRedo();
  assert.equal(source(1).year, '2015', 'Redo of its step edits it again');
  assert.equal(line(2), 'Oppezzo, Give Your Ideas Some Legs (2015)');
  ctx.App.performRedo();
  assert.deepEqual([ghosted(first), ghosted(second), source(1).year], [true, true, '2015']);
});

// The review of #400: details that have since changed from elsewhere (another device's sync, an import) are newer than the step.
test('Undo leaves a source alone when its details have changed since the edit by another hand, and says so; Redo too', async function () {
  groupEdit(1).click();
  fill({ sourceCardTitle: 'Legs, edited here' });
  submit();
  assert.equal(source(1).title, 'Legs, edited here');
  var written = words();
  // Another device corrects the same source and it arrives: the draft's words are the same, so the steps stay.
  activeDoc().meta.sourceCards.sources[1].title = 'Legs, corrected elsewhere';
  assert.equal(ctx.App.performUndo(), true);
  assert.equal(source(1).title, 'Legs, corrected elsewhere', 'the newer details stay');
  assert.deepEqual(words(), written);
  var said = Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (t) { return t.textContent; });
  assert.ok(said.some(function (text) { return /A source changed since then keeps its details/.test(text); }), said.join(' | '));
  assert.equal(ctx.App.performRedo(), true);
  assert.equal(source(1).title, 'Legs, corrected elsewhere', 'and Redo does not bring the edit back over them');

  // Untouched since, the same round trip moves the details as before.
  groupEdit(1).click();
  fill({ sourceCardTitle: 'Legs, edited again' });
  submit();
  ctx.App.performUndo();
  assert.equal(source(1).title, 'Legs, corrected elsewhere');
  ctx.App.performRedo();
  assert.equal(source(1).title, 'Legs, edited again');
  ctx.App.performUndo();
  assert.equal(source(1).title, 'Legs, corrected elsewhere');
});

test('a source edited, then its only card removed, then Undo: nothing is said of a source that is no longer here (second review of #400)', function () {
  $('newSourceCardBtn').click();
  $('sourceCardSource').value = '';
  $('sourceCardSource').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  fill({ sourceCardExcerpt: 'Only card of its source.', sourceCardTitle: 'Alone', sourceCardYear: '1990' });
  submit();
  var n = activeDoc().meta.sourceCards.sources.length - 1;
  groupEdit(n).click();
  fill({ sourceCardYear: '1991' });
  submit();
  var only = cards()[cards().length - 1];
  act(only, 'Remove').click();
  Array.from(ctx.doc.querySelectorAll('.wo-toast')).forEach(function (t) { t.remove(); });
  assert.equal(ctx.App.performUndo(), true);
  var said = Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (t) { return t.textContent; });
  assert.equal(said.some(function (text) { return /A source changed since then/.test(text); }), false, said.join(' | '));
});
