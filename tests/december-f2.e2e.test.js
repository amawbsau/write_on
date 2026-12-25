'use strict';

// The focused-writing review's three Lab cards (docs/reviews/2026-12-24-focused-writing.md; stream
// #259, F2), in jsdom. FW-12: "Ghost these" never ghosts the "kind of" of "every kind of weather",
// says how many words went with Undo, and lights each ghost. FW-10: a long sentence's card quotes
// it and lights that sentence alone; on a phone, choosing a card folds the Lab to that one card.
// FW-11: "Try a shorter take" opens the copy for rewriting under the sentence as written, with an
// instruction, word counts, "Keep the shorter take" and Cancel. Layout, the lit sentence's place
// and focus are checked in Chromium (tests/december-f2.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var HERON = 'There is a heron that stands on the same lock gate nearly every day, and a man who paints the same bridge in every kind of weather.';
var PARA = 'The long way is basically different. ' + HERON + ' Most of them, like me, are not really in a hurry.';
var WALK = '# The slow walk\n\n' + PARA + '\n\nThe report was written by the council, and it was kind of long.\n';

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

/** The app on a draft, the Lab open; with rects, every run of text measures as one 30 px line. */
async function open(md, options) {
  var opts = options || {};
  var ctx = appDom.open({
    width: opts.width || 1400,
    beforeParse: function (win) {
      if (!opts.rects) return;
      win.Element.prototype.getClientRects = function () { return [{ left: 0, top: 0, right: 10, bottom: 10, width: 10 }]; };
      win.Range.prototype.getClientRects = function () { return [{ left: 340, top: 104, right: 370, bottom: 126, width: 30 }]; };
      win.Element.prototype.scrollIntoView = function () { win.scrolledTo = this; };
    }
  });
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md || WALK, { title: 'Walk' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await wait(20);
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function text(ctx, i) {
  var b = ctx.App.getDoc().blocks[i];
  return b.variants[b.activeVariant];
}

function cards(ctx, within) {
  return Array.from(ctx.doc.querySelectorAll((within || '#labFindingsList') + ' .wo-finding-card'));
}

function card(ctx, start, within) {
  return cards(ctx, within).filter(function (c) { return c.querySelector('.wo-card-text').textContent.indexOf(start) === 0; })[0];
}

function button(node, label) {
  return Array.from(node.querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0];
}

function toasts(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast'));
}

function press(ctx, target, key) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
}

function rows(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row'));
}

function labels(ctx) {
  return rows(ctx).map(function (r) { return r.querySelector('.wo-alt-prov').textContent; });
}

function type(ctx, input, value) {
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function openTakes(ctx) {
  return ctx.Core.computeDocumentStats(ctx.App.getDoc()).alternativeCount;
}

/* ---- FW-12 ---- */

test('the filler card leaves out the "kind of" of "every kind of weather", and Ghost these ghosts only the filler (FW-12)', async function () {
  var ctx = await open();
  var filler = card(ctx, 'Filler: “basically”');
  assert.equal(filler.querySelector('.wo-card-text').textContent, 'Filler: “basically”, “really”. Cut them and see if it reads better.');
  button(filler, 'Ghost these').click();
  assert.equal(text(ctx, 1), PARA.replace('basically', '{~~basically~~}').replace('really', '{~~really~~}'));
  assert.ok(text(ctx, 1).indexOf('in every kind of weather') !== -1);
  await appDom.closeApp(ctx.dom);
});

test('Ghost these says how many words went, lights each ghost for a while, and Undo brings them all back in one step (FW-12)', async function () {
  var ctx = await open();
  ctx.win.WriteOnShowWords.LASTS = 40;
  button(card(ctx, 'Filler: “basically”'), 'Ghost these').click();
  var toast = toasts(ctx).filter(function (t) { return t.textContent.indexOf('ghosted') !== -1; })[0];
  assert.equal(toast.firstChild.nodeValue, '2 words ghosted');
  var lit = Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-ghost.is-just-ghosted'));
  assert.deepEqual(lit.map(function (g) { return g.textContent; }), ['basically', 'really']);
  await wait(80);
  assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-ghost.is-just-ghosted').length, 0, 'the light goes after a few seconds');
  assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-ghost').length, 2, 'the ghosts stay');
  button(toast, 'Undo').click();
  assert.equal(text(ctx, 1), PARA);
  assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-ghost').length, 0);
  await appDom.closeApp(ctx.dom);
});

test('a ghost that was there already is not lit again, and where the words are both noun and hedge the hedge goes (FW-12)', async function () {
  var ctx = await open('# Rain\n\nIt is {~~really~~} wet. In every kind of weather it is kind of cold, really.\n');
  var filler = card(ctx, 'Filler:');
  assert.equal(filler.querySelector('.wo-card-text').textContent, 'Filler: “kind of”, “really”. Cut them and see if it reads better.');
  button(filler, 'Ghost these').click();
  assert.equal(text(ctx, 1), 'It is {~~really~~} wet. In every kind of weather it is {~~kind of~~} cold, {~~really~~}.');
  var ghosts = Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-ghost'));
  assert.deepEqual(ghosts.map(function (g) { return g.classList.contains('is-just-ghosted'); }), [false, true, true]);
  assert.equal(toasts(ctx).pop().firstChild.nodeValue, '3 words ghosted', 'a phrase counts each of its words');
  await appDom.closeApp(ctx.dom);
});

test('filler that cannot be ghosted as plain words says nothing (FW-12)', async function () {
  var ctx = await open('# Rain\n\nIt is rea**lly** wet and that is all there is to say.\n');
  var before = toasts(ctx).length;
  button(card(ctx, 'Filler: “really”'), 'Ghost these').click();
  assert.equal(text(ctx, 1), 'It is rea**lly** wet and that is all there is to say.');
  assert.equal(toasts(ctx).length, before);
  await appDom.closeApp(ctx.dom);
});

/* ---- FW-10 ---- */

test('a long sentence\'s card quotes its first dozen words; other cards quote nothing more (FW-10)', async function () {
  var ctx = await open();
  var long = card(ctx, 'A long sentence: 27 words.');
  assert.equal(long.querySelector('q.wo-finding-quote').textContent, 'There is a heron that stands on the same lock gate nearly…');
  assert.equal(card(ctx, 'Filler:').querySelector('.wo-finding-quote'), null);
  await appDom.closeApp(ctx.dom);
});

test('choosing a long sentence\'s card lights that sentence alone, with the fill only, and brings it into view (FW-10)', async function () {
  var ctx = await open(WALK, { rects: true });
  card(ctx, 'A long sentence').click();
  var state = ctx.App.getState();
  assert.equal(state.shownWords.words.words.join('|'), HERON);
  assert.equal(byId(ctx, 'shownWords').getAttribute('data-layout'), 'A');
  assert.equal(byId(ctx, 'shownWords').querySelectorAll('.wo-shown-fill').length, 1);
  assert.equal(byId(ctx, 'shownWords').querySelectorAll('.wo-shown-circle, .wo-shown-note').length, 0);
  assert.equal(ctx.doc.querySelectorAll('.wo-block.is-pulse').length, 0, 'the paragraph is not lit');
  assert.ok(ctx.win.scrolledTo.classList.contains('wo-shown-fill'));
  assert.ok(state.shownWordsTimer, 'off a phone the light goes after a few seconds');
  assert.equal(byId(ctx, 'labDrawer').classList.contains('is-folded'), false, 'nothing folds off a phone');
  await appDom.closeApp(ctx.dom);
});

test('any other card, and a sentence that is not on the page as written, light the paragraph as before (FW-10)', async function () {
  var ctx = await open(WALK, { rects: true });
  card(ctx, 'Filler: “basically”').click();
  assert.equal(ctx.doc.querySelectorAll('.wo-block.is-pulse').length, 1);
  assert.equal(ctx.App.getState().shownWords, null);
  await appDom.closeApp(ctx.dom);

  var plain = await open();
  card(plain, 'A long sentence').click();
  assert.equal(plain.doc.querySelectorAll('.wo-block.is-pulse').length, 1, 'no rects to light: the paragraph');
  await appDom.closeApp(plain.dom);
});

test('on a phone, choosing a card folds the Lab to it: its place, its remedy, Ignore, All and Next (FW-10)', async function () {
  var ctx = await open(WALK, { width: 390, rects: true });
  var total = cards(ctx).length;
  assert.ok(total >= 4, 'the draft has a long sentence, two filler cards and a passive: ' + total);
  assert.equal(shown(ctx, 'labFold'), false);
  cards(ctx)[0].click();
  assert.equal(byId(ctx, 'labDrawer').classList.contains('is-folded'), true);
  assert.equal(shown(ctx, 'labFold'), true);
  var fold = byId(ctx, 'labFold');
  assert.equal(fold.getAttribute('aria-label'), 'Finding 1 of ' + total);
  assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, '1 of ' + total);
  assert.equal(fold.querySelector('.wo-card-text').textContent, 'A long sentence: 27 words.');
  assert.deepEqual(Array.from(fold.querySelectorAll('button')).map(function (b) { return b.textContent; }),
    ['Try a shorter take', 'Ignore', 'All ' + total, 'Next ›']);
  assert.equal(ctx.doc.activeElement, button(fold, 'Next ›'), 'the focus is on Next');
  assert.ok(ctx.App.getState().shownWords, 'the sentence is lit');
  assert.equal(ctx.App.getState().shownWordsTimer, null, 'and stays lit while the card is there');
  await appDom.closeApp(ctx.dom);
});

test('Next walks the findings and comes round; a tap on the folded card lights it again; All brings the list back at that card (FW-10)', async function () {
  var ctx = await open(WALK, { width: 390, rects: true });
  var total = cards(ctx).length;
  var texts = cards(ctx).map(function (c) { return c.querySelector('.wo-card-text').textContent; });
  cards(ctx)[0].click();
  var fold = byId(ctx, 'labFold');
  for (var i = 1; i < total; i += 1) {
    button(fold, 'Next ›').click();
    assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, (i + 1) + ' of ' + total);
    assert.equal(fold.querySelector('.wo-card-text').textContent, texts[i]);
    assert.equal(ctx.doc.activeElement, button(fold, 'Next ›'));
  }
  button(fold, 'Next ›').click();
  assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, '1 of ' + total, 'after the last, the first');
  var drawn = fold.querySelector('.wo-finding-card');
  ctx.App.getState().shownWords = null;
  drawn.click();
  assert.equal(fold.querySelector('.wo-finding-card'), drawn, 'the same card: not drawn again');
  assert.ok(ctx.App.getState().shownWords, 'lit again');
  button(fold, 'Next ›').click();
  button(fold, 'All ' + total).click();
  assert.equal(byId(ctx, 'labDrawer').classList.contains('is-folded'), false);
  assert.equal(shown(ctx, 'labFold'), false);
  assert.equal(ctx.doc.activeElement, cards(ctx)[1].querySelector('button'), 'the focus is in the card that was folded');
  await appDom.closeApp(ctx.dom);
});

test('a remedy in the folded card leaves the fold on the finding now in its place; with none left the list is back (FW-10)', async function () {
  var ctx = await open('# Rain\n\nIt is really wet today.\n\nIt is very cold too.\n', { width: 390 });
  assert.equal(cards(ctx).length, 2);
  cards(ctx)[0].click();
  var fold = byId(ctx, 'labFold');
  assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, '1 of 2');
  button(fold, 'Ignore').click();
  assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, '1 of 1');
  assert.equal(fold.querySelector('.wo-card-text').textContent, 'Filler: “very”. Cut it and see if it reads better.');
  assert.equal(button(fold, 'Next ›').disabled, true, 'one finding: nothing is next');
  assert.equal(ctx.doc.activeElement, button(fold, 'All 1'), 'the focus stays in the fold');
  button(fold, 'Ghost these').click();
  assert.equal(byId(ctx, 'labDrawer').classList.contains('is-folded'), false, 'nothing left to show');
  assert.equal(shown(ctx, 'labFold'), false);
  assert.equal(text(ctx, 2), 'It is {~~very~~} cold too.');
  await appDom.closeApp(ctx.dom);
});

test('the fold follows the draft when the focus is elsewhere, goes when the Lab closes, and when the window is no longer a phone\'s (FW-10)', async function () {
  var ctx = await open('# Rain\n\nIt is really wet today.\n\nIt is very cold too.\n', { width: 390 });
  cards(ctx)[1].click();
  var fold = byId(ctx, 'labFold');
  ctx.doc.querySelector('#editorContainer .wo-editable').focus();
  ctx.App.toggleLabDrawer(true);
  assert.equal(fold.querySelector('.wo-lab-folded-count').textContent, '2 of 2', 'drawn again where it was');
  assert.notEqual(ctx.doc.activeElement, button(fold, 'Next ›'), 'the focus is not taken from the page');

  button(fold, 'All 2').click();
  assert.equal(shown(ctx, 'labFold'), false, 'All, where nothing can scroll');
  var stale = cards(ctx)[1];
  cards(ctx)[1].click();
  assert.equal(shown(ctx, 'labFold'), true);

  ctx.App.toggleLabDrawer(false);
  assert.equal(byId(ctx, 'labDrawer').classList.contains('is-folded'), false);
  ctx.App.toggleLabDrawer(true);
  assert.equal(shown(ctx, 'labFold'), false, 'the Lab opens on its list');

  cards(ctx)[0].click();
  assert.equal(shown(ctx, 'labFold'), true);
  Object.defineProperty(ctx.win, 'innerWidth', { value: 1200, configurable: true });
  ctx.App.toggleLabDrawer(true);
  assert.equal(shown(ctx, 'labFold'), false);
  cards(ctx)[0].click();
  assert.equal(shown(ctx, 'labFold'), false, 'and nothing folds at that width');

  Object.defineProperty(ctx.win, 'innerWidth', { value: 390, configurable: true });
  button(cards(ctx)[1], 'Ignore').click();
  stale.click();
  assert.equal(shown(ctx, 'labFold'), false, 'a card whose finding has gone folds nothing');
  await appDom.closeApp(ctx.dom);
});

/* ---- FW-11 ---- */

var SHORT = 'A heron stands on the lock gate most days.';

test('"Try a shorter take" opens the copy for rewriting: the instruction, both rows with their word counts, the caret in the copy (FW-11)', async function () {
  var ctx = await open();
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  assert.equal(shown(ctx, 'altPopover'), true);
  assert.equal(shown(ctx, 'altShorterNote'), true);
  assert.equal(byId(ctx, 'altShorterNote').textContent, 'Shorten the copy. The first stays as it is until you keep one.');
  assert.equal(rows(ctx).length, 2);
  assert.deepEqual(labels(ctx), ['as written · 27 words', 'yours · 27 words · showing']);
  var copy = rows(ctx)[1].querySelector('.wo-alt-option-input');
  assert.equal(copy.tagName, 'TEXTAREA', 'a sentence of 27 words has room to wrap');
  assert.equal(ctx.doc.activeElement, copy);
  assert.equal(copy.value, HERON);
  assert.equal(copy.selectionStart, HERON.length, 'the caret is at the end of the copy');
  assert.equal(rows(ctx)[0].querySelector('.wo-alt-sentence'), null, 'the sentence is not shown inside its paragraph\'s words');
  assert.equal(byId(ctx, 'altSettleBtn').textContent, 'Keep the shorter take');
  assert.equal(shown(ctx, 'altCancelBtn'), true);
  assert.equal(byId(ctx, 'altCancelBtn').textContent, 'Cancel');
  assert.equal(byId(ctx, 'altPopover').classList.contains('is-shorter'), true);
  await appDom.closeApp(ctx.dom);
});

test('the copy\'s count follows the typing, the first row keeps the sentence, and Keep the shorter take keeps the copy (FW-11)', async function () {
  var ctx = await open();
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  type(ctx, rows(ctx)[1].querySelector('.wo-alt-option-input'), SHORT);
  assert.deepEqual(labels(ctx), ['as written · 27 words', 'yours · 9 words · showing']);
  assert.equal(rows(ctx)[0].querySelector('.wo-alt-option-input').value, HERON);
  assert.ok(text(ctx, 1).indexOf(SHORT) !== -1, 'the copy is in the draft as it is typed');

  rows(ctx)[0].querySelector('.wo-alt-radio').click();
  assert.deepEqual(labels(ctx), ['as written · 27 words · showing', 'yours · 9 words']);
  assert.notEqual(byId(ctx, 'altSettleBtn').textContent, 'Keep the shorter take', 'the button names what it would keep');
  rows(ctx)[1].querySelector('.wo-alt-radio').click();
  assert.equal(byId(ctx, 'altSettleBtn').textContent, 'Keep the shorter take');

  byId(ctx, 'altSettleBtn').click();
  assert.equal(text(ctx, 1), PARA.replace(HERON, SHORT));
  assert.equal(openTakes(ctx), 0);
  assert.equal(shown(ctx, 'altPopover'), false);
  await appDom.closeApp(ctx.dom);
});

test('Cancel takes the copy away, changed or not, and Undo brings it back; Esc removes only a copy left unchanged (FW-11)', async function () {
  var ctx = await open();
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  byId(ctx, 'altCancelBtn').click();
  assert.equal(text(ctx, 1), PARA);
  assert.equal(shown(ctx, 'altPopover'), false);
  assert.equal(openTakes(ctx), 0);

  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  type(ctx, rows(ctx)[1].querySelector('.wo-alt-option-input'), SHORT);
  byId(ctx, 'altCancelBtn').click();
  assert.equal(text(ctx, 1), PARA, 'the sentence as written');
  ctx.App.performUndo();
  assert.ok(text(ctx, 1).indexOf(SHORT) !== -1, 'Undo: the copy is back');
  ctx.App.performUndo();
  assert.equal(openTakes(ctx), 1, 'then the typing is undone, a step of its own');
  ctx.App.performUndo();
  assert.equal(text(ctx, 1), PARA);

  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(text(ctx, 1), PARA, 'Esc on an unchanged copy leaves no take');
  assert.equal(openTakes(ctx), 0);

  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  type(ctx, rows(ctx)[1].querySelector('.wo-alt-option-input'), SHORT);
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(openTakes(ctx), 1, 'a copy that was changed stays a take');
  await appDom.closeApp(ctx.dom);
});

test('the Lab\'s other takes are as they were: the words once over the box for the take to write (FW-11)', async function () {
  var ctx = await open();
  button(card(ctx, 'Passive voice'), 'Add an active take').click();
  assert.equal(shown(ctx, 'altShorterNote'), false);
  assert.equal(shown(ctx, 'altCancelBtn'), false);
  assert.equal(rows(ctx).length, 1);
  assert.equal(ctx.doc.activeElement.id, 'altNewInput');
  assert.equal(text(ctx, 2), 'The report {was written || was written} by the council, and it was kind of long.');
  await appDom.closeApp(ctx.dom);
});

test('a paragraph that has takes already keeps its list as it is: nothing is dressed and nothing can be cancelled away (FW-11)', async function () {
  var bold = PARA.replace('heron', '**heron**');
  var ctx = await open('# The slow walk\n\n' + bold + '\n');
  var blk = ctx.App.getDoc().blocks[1];
  blk.variants.push('A second take of the whole paragraph, written before.');
  ctx.App.toggleLabDrawer(true);
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  assert.equal(shown(ctx, 'altPopover'), true);
  assert.equal(shown(ctx, 'altShorterNote'), false);
  assert.equal(shown(ctx, 'altCancelBtn'), false);
  assert.equal(blk.variants.length, 2);
  await appDom.closeApp(ctx.dom);
});

test('a take opened any other way is as it was: no instruction, no Cancel, its own labels (FW-11)', async function () {
  var ctx = await open('# Notes\n\nA {nice || fine} morning came.\n');
  ctx.doc.querySelector('#editorContainer .wo-alt').click();
  assert.equal(shown(ctx, 'altShorterNote'), false);
  assert.equal(shown(ctx, 'altCancelBtn'), false);
  assert.equal(byId(ctx, 'altPopover').classList.contains('is-shorter'), false);
  assert.deepEqual(labels(ctx), ['you · showing', 'you']);
  assert.equal(rows(ctx)[0].querySelector('.wo-alt-option-input').tagName, 'INPUT');
  assert.equal(byId(ctx, 'altSettleBtn').textContent, 'Keep “nice”');
  type(ctx, rows(ctx)[0].querySelector('.wo-alt-option-input'), 'bright');
  assert.deepEqual(labels(ctx), ['you · showing', 'you'], 'typing in it changes no label');
  await appDom.closeApp(ctx.dom);
});

test('a sentence with formatting in it gets a paragraph\'s copy, dressed the same, and Cancel takes it away (FW-11)', async function () {
  var bold = PARA.replace('heron', '**heron**');
  var ctx = await open('# The slow walk\n\n' + bold + '\n');
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  assert.equal(ctx.App.getDoc().blocks[1].variants.length, 2);
  assert.equal(shown(ctx, 'altShorterNote'), true);
  assert.deepEqual(labels(ctx), ['as written · 44 words', 'yours · 44 words · showing']);
  assert.equal(ctx.doc.activeElement, rows(ctx)[1].querySelector('.wo-alt-option-input'));
  assert.equal(byId(ctx, 'altSettleBtn').textContent, 'Keep the shorter take');
  byId(ctx, 'altCancelBtn').click();
  assert.equal(ctx.App.getDoc().blocks[1].variants.length, 1);
  assert.equal(text(ctx, 1), bold);
  assert.equal(shown(ctx, 'altPopover'), false);
  await appDom.closeApp(ctx.dom);
});

test('"Try a shorter take" on a sentence a take can\'t hold copies the paragraph instead (stream #188, takes-marks)', async function () {
  var odd = HERON.replace('lock gate', 'lock} gate');
  var ctx = await open('# The slow walk\n\n' + odd + '\n');
  button(card(ctx, 'A long sentence'), 'Try a shorter take').click();
  assert.deepEqual(Array.from(ctx.App.getDoc().blocks[1].variants), [odd, odd]);
  assert.equal(byId(ctx, 'altPopover').classList.contains('is-shorter'), true);
});
