'use strict';

// Notes to develop tucked away in Write, and both marks' lists in the Lab (stream #420, brief T2; ADR 0097), in
// jsdom: what is out of sight and when it is back, the dot and its name, the Lab's lists, and the check before an
// export. Real keys, touch, layout and the two looks are in tests/tucked-notes.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var draft = require('./helpers/noted-draft.js');

async function open(md, mode) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  show(ctx, md);
  ctx.App.setViewMode(mode || 'write');
  return ctx;
}

function show(ctx, md) {
  var piece = ctx.Core.parseWorkingMarkdown(md, { title: 'Report', meta: { references: draft.REFERENCES } });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  ctx.doc.activeElement.blur();
}

function node(ctx, i) { return ctx.doc.querySelectorAll('#editorContainer .wo-block')[i]; }
function box(ctx, i) { return node(ctx, i).querySelector('.wo-editable'); }
function dots(ctx) { return Array.from(ctx.doc.querySelectorAll('.wo-tucked-dot')); }

var HIDDEN = '.wo-ghost, .wo-ghost-gap, .wo-term-mark, .wo-alt-badge, .wo-alt-dots, .is-tucked .wo-develop, .is-tucked .wo-develop-gap, .is-tucked .wo-note.is-only-develop';

/** What Write shows of a place, by the stylesheet's own rules (src/styles/flow-marks.css, minimal-chrome.css). */
function shown(place) {
  var walker = place.ownerDocument.createTreeWalker(place, 4);
  var out = '';
  for (var text = walker.nextNode(); text; text = walker.nextNode()) if (!text.parentElement.closest(HIDDEN)) out += text.data;
  return out.replace(/[\u200B\u2060]/g, '');
}

function shownPage(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#editorContainer :is(.wo-editable, .wo-cell)'), shown).filter(Boolean);
}

test('in Write every note is out of sight, and the words close up as if none had been typed', async function () {
  var ctx = await open(draft.MD);
  var noted = shownPage(ctx);
  assert.equal(ctx.doc.querySelectorAll('.wo-note.is-only-develop').length, 0);
  show(ctx, draft.PLAIN);
  assert.deepEqual(noted, shownPage(ctx));
  assert.equal(dots(ctx).length, 0);
  show(ctx, 'One [? a]^[side]. (Two [? b]) “three [? c]” [? d] four.\n\n[? e] five $x$ [? f] $y$ six [? g]\n\nSeven^[[? h]] eight{~~ nine~~} [? i] ten');
  assert.deepEqual([shown(box(ctx, 0)), shown(box(ctx, 2))], ['Oneside. (Two) “three” four.', 'Seven eight ten']);
  assert.match(shown(box(ctx, 1)), /^five \S.*\S \S.*\S six$/); // an equation's letters are KaTeX's
});

test('the draft is as it was, read back from the page with its notes out of sight', async function () {
  var ctx = await open(draft.MD);
  ctx.App.getDoc().blocks.forEach(function (b, i) {
    if (b.type === 'table') return;
    var was = b.variants[b.activeVariant];
    box(ctx, i).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
    assert.equal(b.variants[b.activeVariant], was);
  });
});

test('Edits and Review have no dot and hide nothing, and going back to Write tucks the notes again', async function () {
  var ctx = await open('Cold [? find it].', 'edits');
  ['edits', 'review'].forEach(function (mode) {
    ctx.App.setViewMode(mode);
    assert.equal(ctx.doc.querySelectorAll('.wo-tucked-dot, .is-tucked, .wo-develop-gap').length, 0, mode);
    assert.equal(box(ctx, 0).innerHTML.replace(/ title="[^"]*"/, ''), 'Cold <span class="wo-develop">[? find it]</span>.', mode);
  });
  ctx.App.setViewMode('write');
  assert.equal(shown(box(ctx, 0)), 'Cold.');
  assert.equal(dots(ctx).length, 1);
});

test('the dot says what it is, how many, and in whose words; one of them is a Tab stop, the next after the caret', async function () {
  var ctx = await open('One [? find a  reference] and [? which?]\n\nTwo\n\n[? only this]\n\nThree {~~gone [? no]~~}\n\nFour [? last]\n\n:::ghost\nFive [? away]\n:::');
  assert.deepEqual(dots(ctx).map(function (d) { return d.getAttribute('aria-label'); }), [
    '2 notes to develop: find a  reference; which?. Show in the text', 'Note to develop: only this. Show in the text', 'Note to develop: last. Show in the text'
  ]);
  assert.deepEqual(dots(ctx).map(function (d) { return d.textContent; }), ['2', '', '']);
  assert.ok(dots(ctx).every(function (d) { return d.tagName === 'BUTTON' && d.querySelectorAll(':scope > :not([aria-hidden])').length === 0; }));
  function stops() { return dots(ctx).map(function (d) { return d.tabIndex; }); }
  box(ctx, 1).focus();
  assert.deepEqual(stops(), [-1, 0, -1]);
  box(ctx, 4).focus();
  assert.deepEqual(stops(), [0, -1], 'past the last it is the first again');
});

test('pressing the dot puts the notes in sight with the caret after the first, and leaving tucks them again', async function () {
  var ctx = await open('One [? a], two [? b].\n\nNext\n\nSide^[x [? c]] end\n\n[? only]');
  function caret() {
    var range = ctx.win.getSelection().getRangeAt(0).cloneRange();
    range.setStart(ctx.doc.activeElement, 0);
    return range.toString().replace(/\u200B/g, '');
  }
  dots(ctx)[0].click();
  assert.equal(ctx.doc.activeElement, box(ctx, 0));
  assert.equal(caret(), 'One [? a]');
  assert.equal(shown(box(ctx, 0)), 'One [? a], two [? b].');
  assert.equal(node(ctx, 0).querySelector('.wo-tucked-dot'), null);
  box(ctx, 1).focus();
  assert.equal(shown(box(ctx, 0)), 'One, two.');
  dots(ctx)[1].click();
  assert.equal(caret(), 'Sidex [? c]', 'after the side note it is in, where a letter can go');
  dots(ctx)[1].click();
  assert.equal(caret(), '[? only]');
  ctx.doc.activeElement.blur();
  assert.equal(dots(ctx).length, 3);
});

test('a table\'s notes have one dot, which goes to the cell with the first, and show while the caret is in any cell', async function () {
  var ctx = await open('| a | b [? units] |\n| --- | --- |\n| c [? d] | e |');
  var cells = function () { return Array.from(ctx.doc.querySelectorAll('.wo-cell'), shown); };
  assert.deepEqual(cells(), ['a', 'b', 'c', 'e']);
  assert.equal(dots(ctx)[0].textContent, '2');
  dots(ctx)[0].click();
  assert.equal(ctx.doc.activeElement.getAttribute('data-c'), '1');
  assert.deepEqual(cells(), ['a', 'b [? units]', 'c [? d]', 'e']);
  ctx.doc.activeElement.blur();
  assert.deepEqual(cells(), ['a', 'b', 'c', 'e']);
});

test('a paragraph chosen with others, one with a menu open from it, and any while Find is open, show their notes', async function () {
  var ctx = await open('One [? a]\n\nTwo [? b]\n\nThree [? c]');
  var ids = ctx.App.getDoc().blocks.map(function (b) { return b.id; });
  ctx.App.setMultiBlockSelection(ids[0], ids[1]);
  assert.deepEqual(shownPage(ctx), ['One [? a]', 'Two [? b]', 'Three']);
  ctx.App.clearMultiBlockSelection();
  assert.deepEqual(shownPage(ctx), ['One', 'Two', 'Three']);
  box(ctx, 2).focus();
  node(ctx, 2).querySelector('.wo-gutter-btn').click();
  ctx.doc.activeElement.blur();
  assert.equal(shown(box(ctx, 2)), 'Three [? c]', 'the menu acts on it');
  ctx.doc.getElementById('blockMenu').classList.add('wo-hidden');
  box(ctx, 0).focus();
  ctx.doc.activeElement.blur();
  assert.deepEqual(shownPage(ctx), ['One', 'Two', 'Three']);
  ctx.doc.getElementById('menuFind').click();
  assert.deepEqual(shownPage(ctx), ['One [? a]', 'Two [? b]', 'Three [? c]']);
  assert.equal(dots(ctx).length, 0);
  ctx.doc.getElementById('findCloseBtn').click();
  assert.equal(dots(ctx).length, 3);
});

test('a key that comes while a press is still down shows the notes first, and deletes nothing', async function () {
  var ctx = await open('One [? a] two\n\nThree');
  ctx.doc.dispatchEvent(new ctx.win.MouseEvent('pointerdown', { bubbles: true }));
  box(ctx, 0).focus();
  assert.equal(shown(box(ctx, 0)), 'One two', 'the words don\'t move under the pointer');
  ctx.win.getSelection().selectAllChildren(box(ctx, 0));
  function press(key) {
    var ev = new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
    box(ctx, 0).dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  assert.equal(press('Control'), false);
  assert.equal(shown(box(ctx, 0)), 'One two', 'a key that does nothing alone changes nothing');
  assert.equal(press('x'), true);
  assert.equal(shown(box(ctx, 0)), 'One [? a] two');
  ctx.doc.activeElement.blur();
  ctx.win.getSelection().removeAllRanges();
  box(ctx, 1).focus();
  ctx.doc.dispatchEvent(new ctx.win.MouseEvent('pointerdown', { bubbles: true }));
  box(ctx, 0).focus();
  ctx.win.getSelection().selectAllChildren(box(ctx, 0));
  assert.equal(press('Backspace'), true, 'it only shows them');
  assert.equal(shown(box(ctx, 0)), 'One [? a] two');
  assert.equal(ctx.App.getDoc().blocks[0].variants[0], 'One [? a] two');
});

/* ---- The Lab ---- */

function lines(ctx, id) { return Array.from(ctx.doc.querySelectorAll('#' + id + ' li'), function (li) { return li.querySelector('.wo-open-note-words').textContent; }); }
function isThere(ctx, id) { return !ctx.doc.getElementById(id).classList.contains('wo-hidden'); }

test('the Lab lists each note and each term once, and has neither list when there is nothing in it', async function () {
  var ctx = await open('## Head [? a]\n\nA [= Sill] {cold || warm [? b]} [? c]\n\nThe [= sill] and {~~[= jamb]~~}', 'review');
  ctx.App.toggleLabDrawer(true);
  assert.deepEqual(lines(ctx, 'labDevelopList'), ['a in a heading', 'b ¶ 1, in a take that isn’t showing', 'c ¶ 1']);
  assert.deepEqual(lines(ctx, 'labGlossaryList'), ['jamb ¶ 2, in ghosted text', 'sill']);
  assert.equal(ctx.doc.getElementById('labDevelopCount').textContent, '3');
  show(ctx, '| a [? x] |\n| --- |\n| b |');
  assert.deepEqual(lines(ctx, 'labDevelopList'), ['x in a table']);
  show(ctx, 'Plain words');
  assert.deepEqual([isThere(ctx, 'labDevelop'), isThere(ctx, 'labGlossary')], [false, false]);
  show(ctx, 'Plain\n\n<!-- overflow -->\n\naside [? d]');
  assert.deepEqual([isThere(ctx, 'labDevelop'), ctx.doc.getElementById('labDevelopOverflow').textContent], [true, '1 more is in Overflow.']);
});

test('Show me lights the very note asked for, and the paragraph of one the page doesn\'t show', async function () {
  var ctx = await open('One [? a] and [? a]\n\n{cold || warm [? b]}\n\n:::ghost\nGone [? c]\n:::\n\n| x [? d] |\n| --- |\n| y |', 'review');
  ctx.App.toggleLabDrawer(true);
  function press(n) {
    ctx.doc.querySelectorAll('#labDevelopList button:not(.wo-note-done)')[n].click();
    return Array.from(ctx.doc.querySelectorAll('.wo-develop')).map(function (s) { return s.classList.contains('is-shown'); }).indexOf(true);
  }
  assert.equal(press(1), 1);
  ctx.doc.querySelector('.is-shown').classList.remove('is-shown');
  assert.equal(press(2), -1);
  assert.ok(node(ctx, 1).classList.contains('is-pulse'));
  assert.equal(press(3), 2, 'ghosted text is in sight in Review');
  ctx.doc.querySelector('.is-shown').classList.remove('is-shown');
  assert.equal(press(4), 3);
  ctx.App.setViewMode('write');
  press(0);
  assert.equal(shown(box(ctx, 0)), 'One [? a] and [? a]', 'and in Write it brings the note back');
});

test('a term\'s Show me marks it, and a list drawn again keeps the focus where it was', async function () {
  var ctx = await open('A [= sill] here.\n\nAnother [= sill] and [? a] [? b]', 'review');
  ctx.App.toggleLabDrawer(true);
  ctx.doc.querySelector('#labGlossaryList button').click();
  assert.ok(ctx.doc.querySelector('.is-pulse') || ctx.App.getState().shownWords);
  ctx.doc.querySelectorAll('#labDevelopList button:not(.wo-note-done)')[1].focus();
  ctx.App.toggleLabDrawer(true);
  assert.equal(ctx.doc.activeElement.getAttribute('aria-label'), 'Show me the note “b”');
});

/* ---- Before an export ---- */

test('the check before an export counts the open notes, and its Show me brings one back in Write', async function () {
  var ctx = await open('TK [? a] [? b]\n\nPlain');
  ctx.doc.getElementById('menuExportCleanMd').click();
  assert.equal(ctx.doc.getElementById('preflightSummary').textContent, '2 things are still open in this draft. Notes still to develop: 2.');
  var rows = Array.from(ctx.doc.querySelectorAll('.wo-preflight-item'));
  assert.deepEqual(rows.map(function (r) { return r.querySelector('.wo-preflight-text').textContent; }), ['¶ 1: 2 notes to develop', '¶ 1: “TK” still in the text']);
  rows[0].querySelector('button').click();
  assert.equal(ctx.doc.activeElement, box(ctx, 0));
  assert.equal(shown(box(ctx, 0)), 'TK [? a] [? b]');
});
