'use strict';

// Notes to develop and terms on the page (stream #420, brief T1; ADR 0097), in jsdom: what is drawn for
// [? find it] and [= sill] in each kind of block, read back exactly as typed, and kept by takes, ghosts, formats,
// a paragraph cut in two, Source, Undo and Overflow. Real keys, copies and paper are in
// tests/terms-notes.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var draft = require('./helpers/noted-draft.js');

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md, { title: 'Report', meta: { references: draft.REFERENCES } });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  return ctx;
}

function block(ctx, i) { return ctx.App.getDoc().blocks[i]; }
function raw(ctx, i) { return block(ctx, i).variants[block(ctx, i).activeVariant]; }
function box(ctx, i) { return ctx.doc.querySelector('.wo-block[data-block-id="' + block(ctx, i).id + '"] .wo-editable'); }
function html(node) { return node.innerHTML.replace(/\u200B/g, '').replace(/ title="[^"]*"/g, ''); }
function typed(ctx, i) { box(ctx, i).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' })); }
function left(ctx, i) { box(ctx, i).dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true })); }

function select(ctx, from, at, to, end) {
  var range = ctx.doc.createRange();
  range.setStart(from, at);
  range.setEnd(to, end);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  var editable = from.parentElement.closest('.wo-editable');
  return { blockId: editable.getAttribute('data-block-id'), text: range.toString(), range: range.cloneRange(), editable: editable };
}

function note(words) { return '<span class="wo-develop">[? ' + words + ']</span>'; }
function term(words) { return '<span class="wo-term"><span class="wo-term-mark">[= </span>' + words + '<span class="wo-term-mark">]</span></span>'; }

test('both are drawn in every kind of block, and typing in each leaves the draft as it was', async function () {
  var ctx = await open(draft.MD);
  var was = ctx.App.getDoc().blocks.map(function (b) { return b.variants.slice(); });
  assert.equal(html(box(ctx, 0)), 'The ' + term('thermal bridge') + ' at the sill ' + note('check the drawing'));
  assert.equal(html(box(ctx, 2)), note('open with the client\'s own words') + ' It is <em>measured </em><em>' + term('at the junction') + '</em><em> each time</em> <strong>and </strong><strong>' + note('how often') + '</strong><strong> again</strong>.');
  assert.equal(html(box(ctx, 4)), note('only a note'));
  var side = box(ctx, 7);
  assert.equal(html(side.querySelector('.wo-note-side .wo-note-body')), 'On the ' + term('sill') + ', ' + note('find it') + ' not the frame.');
  assert.equal(html(side.querySelector('.wo-newthought')), 'May ' + note('or June?'));
  var takes = box(ctx, 8);
  assert.equal(html(takes.querySelector('.wo-alt-label')), 'cold ' + note('or cool?'));
  assert.equal(html(takes.querySelector('.wo-ghost')), ' words ' + note('why?'));
  assert.equal(takes.lastElementChild.className, 'wo-develop');
  assert.equal(takes.querySelector(':scope > .wo-term .wo-alt-label').textContent, 'lined', 'a term that holds a take is one all the same');
  assert.equal(takes.querySelector(':scope > .wo-term').textContent.replace(/[\u200B\u2060]/g, ''), '[= lined wall]');
  assert.equal(takes.querySelectorAll('.wo-cite').length, 1, 'a citation in a note is its words');
  var cells = Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-cell')).map(html);
  assert.deepEqual(cells, [term('Part'), 'Value ' + note('units'), 'sill ' + note('or frame'), '0.1']);
  ctx.App.getDoc().blocks.forEach(function (b, i) {
    if (b.type === 'table') return;
    typed(ctx, i);
    left(ctx, i);
  });
  assert.deepEqual(ctx.App.getDoc().blocks.map(function (b) { return b.variants; }), was);
});

test('marks typed are drawn once the caret leaves the paragraph, and drawn again when changed there', async function () {
  var ctx = await open('Next\n');
  box(ctx, 0).textContent = 'A [= sill] [? find it] and [ ] [? ';
  typed(ctx, 0);
  assert.equal(box(ctx, 0).querySelector('.wo-develop'), null, 'never while typing');
  left(ctx, 0);
  assert.equal(html(box(ctx, 0)), 'A ' + term('sill') + ' ' + note('find it') + ' and [ ] [? ');
  var drawn = box(ctx, 0);
  left(ctx, 0);
  assert.equal(box(ctx, 0), drawn, 'nothing typed since: not drawn again');
  box(ctx, 0).querySelector('.wo-develop').firstChild.data = '[? find it now, and more';
  typed(ctx, 0);
  assert.equal(raw(ctx, 0), 'A [= sill] [? find it now, and more and [ ] [? ');
  left(ctx, 0);
  assert.equal(box(ctx, 0).querySelector('.wo-develop'), null, 'without its bracket it is words again');
  assert.equal(box(ctx, 0).querySelectorAll('.wo-term').length, 1);
  assert.equal(raw(ctx, 0), 'A [= sill] [? find it now, and more and [ ] [? ');
});

test('a paragraph cut in two through a note keeps every letter, and joined again it is a note', async function () {
  var ctx = await open('Cold [? find it] here\n');
  var words = box(ctx, 0).querySelector('.wo-develop').firstChild;
  var parts = ctx.App.getState() && ctx.win.getSelection() && select(ctx, words, 5, words, 5);
  assert.equal(parts.text, '');
  box(ctx, 0).dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.equal(raw(ctx, 0) + '|' + raw(ctx, 1), 'Cold [? fi|nd it] here');
  ctx.App.runCommand({ run: 'undo' });
  assert.equal(raw(ctx, 0), 'Cold [? find it] here');
  assert.ok(box(ctx, 0).querySelector('.wo-develop'));
});

test('bold goes round both; words in a note can\'t be ghosted or made a take, and nothing is lost by asking', async function () {
  var ctx = await open('Cold [? find it] at the [= sill] here\n');
  ctx.App.getState().selectionState = select(ctx, box(ctx, 0).firstChild, 0, box(ctx, 0).lastChild, box(ctx, 0).lastChild.length);
  ctx.App.runCommand({ run: 'bold' });
  assert.equal(raw(ctx, 0), '**Cold [? find it] at the [= sill] here**');
  ctx.App.runCommand({ run: 'undo' });
  var words = box(ctx, 0).querySelector('.wo-develop').firstChild;
  ctx.App.getState().selectionState = select(ctx, words, 3, words, 7);
  appDom.byId(ctx, 'selGhostBtn').click();
  assert.equal(raw(ctx, 0), 'Cold [? find it] at the [= sill] here');
  ctx.App.getState().selectionState = select(ctx, words, 3, words, 7);
  appDom.byId(ctx, 'selAltBtn').click();
  assert.equal(raw(ctx, 0), 'Cold [? find it] at the [= sill] here');
});

test('Source shows both as they are saved, and what is typed there is drawn', async function () {
  var ctx = await open('Cold [? find it] here\n');
  ctx.App.toggleSourceMode();
  var source = appDom.byId(ctx, 'sourceTextarea');
  assert.ok(source.value.indexOf('Cold [? find it] here') !== -1);
  source.value = source.value.replace('here', 'at the [= sill]');
  source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  ctx.App.toggleSourceMode();
  assert.equal(html(box(ctx, 0)), 'Cold ' + note('find it') + ' at the ' + term('sill'));
});

test('a paragraph swept to Overflow keeps its note in sight there, and brings it back', async function () {
  var ctx = await open('Cold [? find it] at the [= sill]\n\nNext\n');
  ctx.App.sweepBlockToOverflow(block(ctx, 0).id);
  assert.equal(ctx.App.getDoc().overflow[0].text, 'Cold [? find it] at the [= sill]');
  ctx.App.toggleOverflowDrawer(true);
  assert.equal(html(ctx.doc.querySelector('.wo-card-text')), 'Cold ' + note('find it') + ' at the ' + term('sill'));
});

test('the pass that reads aloud says a term\'s words and never a note', async function () {
  var ctx = await open('Cold [? find it] at the [= sill]. [? a note] Then more.\n');
  var cues = ctx.win.WriteOnGuides.buildEarScript(ctx.App.getDoc());
  assert.deepEqual(Array.from(cues, function (c) { return c.text; }), ['Cold at the sill.', 'Then more.']);
});

/** What a place would print, for a DOM that lays nothing out: its words less what the stylesheet keeps off paper. */
function onPaper(node) {
  var copy = node.cloneNode(true);
  Array.from(copy.querySelectorAll('.wo-develop, .wo-develop-gap, .wo-term-mark, .wo-ghost, .wo-ghost-gap')).forEach(function (n) { n.remove(); });
  return copy.textContent.replace(/[\u200B\u2060]/g, '');
}

test('turning to paper draws what is being typed, closes the gaps the notes leave, and turning back undoes it', async function () {
  var ctx = await open('Cold\n\nA [? one] [? two], and *more [? three]* so.\n\n[? only a note]\n\n| a | b |\n| --- | --- |\n| c [? d] | e |\n');
  box(ctx, 0).focus();
  box(ctx, 0).textContent = 'Cold [= sill] [? find it].';
  typed(ctx, 0);
  ctx.App.placeCaretAt && ctx.App.placeCaretAt(box(ctx, 0), 4);
  ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
  assert.equal(onPaper(box(ctx, 0)), 'Cold sill.');
  assert.equal(onPaper(box(ctx, 1)), 'A, and more so.');
  assert.ok(box(ctx, 2).closest('.wo-block').classList.contains('is-only-notes'));
  assert.equal(box(ctx, 1).closest('.wo-block').classList.contains('is-only-notes'), false);
  ctx.win.dispatchEvent(new ctx.win.Event('afterprint'));
  assert.equal(ctx.doc.querySelector('.wo-develop-gap'), null);
  assert.equal(raw(ctx, 0), 'Cold [= sill] [? find it].');
  var cell = ctx.doc.querySelectorAll('#editorContainer .wo-cell')[2];
  cell.focus();
  assert.equal(cell.textContent, 'c [? d]');
  ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
  assert.equal(onPaper(cell), 'c');
  assert.notEqual(ctx.doc.activeElement, cell);
});

test('what another app is given as HTML has neither mark, unless a note is all that was chosen', async function () {
  var ctx = await open('A **cold [? find it]** corner [? why?], at the [= sill] `[? x]`.\n');
  var Places = ctx.win.WriteOnWordPlaces;
  var place = box(ctx, 0);
  var all = ctx.doc.createRange();
  all.selectNodeContents(place);
  function given(range) {
    var at = ctx.doc.createElement('div');
    at.innerHTML = Places.shownHtml(place, range);
    return at.textContent;
  }
  assert.equal(given(all), 'A cold corner, at the sill [? x].');
  var one = ctx.doc.createRange();
  one.selectNodeContents(place.querySelector('.wo-develop'));
  assert.equal(given(one), '[? find it]');
  assert.equal(Places.givenWords('a [? n] b', 'a [? n] b'), 'a b');
  assert.equal(Places.givenWords('[? n]', '[? n]'), '[? n]');
  assert.equal(Places.givenWords('a [? n]', 'a `[? n]`'), 'a [? n]');
});
