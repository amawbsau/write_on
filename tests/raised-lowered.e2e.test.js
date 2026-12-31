'use strict';

// Superscript and subscript on the page (stream #420, brief S1; ADR 0096), in jsdom: what is drawn for m^2^ and
// CO~2~ in each kind of block, read back to the same Markdown, and kept by takes, ghosts, links, notes, formats,
// Find, Source and Undo. Real keys and layout are in tests/raised-lowered.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md, { title: 'Report' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  return ctx;
}

function block(ctx, i) { return ctx.App.getDoc().blocks[i]; }
function raw(ctx, i) { return block(ctx, i).variants[block(ctx, i).activeVariant]; }
function saved(ctx) { return ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()).replace(/^<!-- title:.*-->\n+/, ''); }
function box(ctx, i) { return ctx.doc.querySelector('.wo-block[data-block-id="' + block(ctx, i).id + '"] .wo-editable'); }
function html(node) { return node.innerHTML.replace(/\u200B/g, ''); }

/** The paragraph told of a letter typed, with nothing changed: what is on the page is read and stored. */
function typed(ctx, i) { box(ctx, i).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' })); }
function left(ctx, i) { box(ctx, i).dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true })); }

/** The caret, or a selection, from one place to another. */
function select(ctx, from, at, to, end) {
  var range = ctx.doc.createRange();
  range.setStart(from, at);
  range.setEnd(to || from, to ? end : at);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return { blockId: from.parentElement.closest('.wo-editable').getAttribute('data-block-id'), text: range.toString(), range: range.cloneRange(), editable: from.parentElement.closest('.wo-editable') };
}

var REPORT = ['# On CO~2~', '15 kWh/m^2^a at {10^-3^ || >10^-4^}^[Per m^2^.] and{~~ H~2~~~} [H~2~O](https://example.com/w).', '- **m^2^** and *H~2~O*', '1. x^a\\^b^ and \\~a~', '> 1^st^ of [May^1^]{.newthought}',
  '::: {.fullwidth}\nSO~4~^2-^ in `m^2^`\n:::', '~~x^2^~~ ~~H~2~O~~ ^_^', ':::alt [2]\nOne CO~2~\n---\nTwo m^2^\n:::'];

test('the marks are drawn in every kind of block, and read back as they were', async function () {
  var ctx = await open(REPORT.join('\n\n') + '\n');
  assert.equal(saved(ctx), REPORT.join('\n\n') + '\n');
  assert.equal(html(box(ctx, 0)), 'On CO<sub>2</sub>');
  assert.match(html(box(ctx, 1)), /^15 kWh\/m<sup>2<\/sup>a at .*10<sup>-4<\/sup>/);
  assert.match(html(box(ctx, 1)), /H<sub>2<\/sub><\/span>.*<a [^>]*>H<sub>2<\/sub>O<\/a>\.$/);
  assert.equal(html(box(ctx, 2)), '<strong>m</strong><strong><sup>2</sup></strong> and <em>H</em><em><sub>2</sub></em><em>O</em>');
  assert.equal(html(box(ctx, 3)), 'x<sup>a<span class="wo-esc">^</span>b</sup> and <span class="wo-esc">~</span>a~');
  assert.match(html(box(ctx, 4)), /^1<sup>st<\/sup> of <span class="wo-newthought">May<sup>1<\/sup><\/span>$/);
  assert.equal(html(box(ctx, 5)), 'SO<sub>4</sub><sup>2-</sup> in <code>m^2^</code>');
  assert.equal(html(box(ctx, 6)), '<s>x</s><s><sup>2</sup></s> ~~H~2~O~~ ^_^');
  for (var i = 0; i < 8; i += 1) typed(ctx, i);
  assert.equal(saved(ctx), REPORT.join('\n\n') + '\n', 'after typing in each');
});

test('marks typed are drawn once the caret leaves the paragraph, and only then', async function () {
  var ctx = await open('Next\n\nIn code\n');
  box(ctx, 0).textContent = '15 kWh/m^2^a, CO~2~ and \\~5';
  typed(ctx, 0);
  assert.equal(box(ctx, 0).querySelector('sup'), null);
  left(ctx, 0);
  assert.equal(html(box(ctx, 0)), '15 kWh/m<sup>2</sup>a, CO<sub>2</sub> and <span class="wo-esc">~</span>5');
  assert.equal(raw(ctx, 0), '15 kWh/m^2^a, CO~2~ and \\~5');
  var drawn = box(ctx, 0);
  left(ctx, 0);
  assert.equal(box(ctx, 0), drawn, 'nothing typed since: not drawn again');
  block(ctx, 1).type = 'code';
  ctx.App.toggleSpineView(false); // draws the page
  box(ctx, 1).textContent = 'a^2^\n';
  left(ctx, 1);
  assert.equal(box(ctx, 1).querySelector('sup'), null, 'code is code');
});

test('a table draws them in its cells', async function () {
  var ctx = await open('| Use | m^2^ |\n| --- | --- |\n| CO~2~ | 10^3^ |\n');
  var cells = Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-cell')).map(html);
  assert.deepEqual(cells, ['Use', 'm<sup>2</sup>', 'CO<sub>2</sub>', '10<sup>3</sup>']);
});

test('elements a browser leaves are read back as marks that hold', async function () {
  var ctx = await open('x\n');
  var cases = {
    'm<sup>2 per year</sup>': 'm^2^ per year',
    'C<sub>1</sub><sub>2</sub>': 'C~12~',
    'm<sup></sup>a': 'ma',
    'm<sup> 2</sup>a': 'm ^2^a',
    'x<sup>a^b</sup>': 'x^a\\^b^',
    'm<sup><span class="wo-lens-mark">2</span></sup>': 'm^2^',
    '<strong>m<sup>2</sup></strong> a': '**m^2^** a',
    '<sup><strong>2</strong></sup>': '^**2**^',
    'm<sup>2<br class="wo-br">3</sup>': 'm^2^\\\n3'
  };
  Object.keys(cases).forEach(function (given) {
    box(ctx, 0).innerHTML = given;
    typed(ctx, 0);
    assert.equal(raw(ctx, 0), cases[given], given);
  });
});

test('a paragraph cut, formatted, linked and noted beside the marks reads right after', async function () {
  var ctx = await open('Use 15 kWh/m^2^a of CO~2~ now\n');
  var app = ctx.App;
  function mark(name) { return box(ctx, 0).querySelector(name).firstChild; }
  function after(name) { return box(ctx, 0).querySelector(name).nextSibling; }
  app.getState().selectionState = select(ctx, mark('sup'), 0, after('sup'), 1);
  app.runCommand({ run: 'bold' });
  assert.equal(raw(ctx, 0), 'Use 15 kWh/m**^2^a** of CO~2~ now');
  app.getState().selectionState = select(ctx, box(ctx, 0).firstChild, 0, box(ctx, 0).lastChild, 4);
  appDom.byId(ctx, 'selStrikeBtn').click();
  assert.equal(raw(ctx, 0).replace(/[*~^]/g, ''), 'Use 15 kWh/m2a of CO2 now');
  assert.equal(box(ctx, 0).textContent.replace(/\u200B/g, ''), 'Use 15 kWh/m2a of CO2 now', 'no mark shows');
  app.runCommand({ run: 'undo' });
  app.runCommand({ run: 'undo' });
  assert.equal(raw(ctx, 0), 'Use 15 kWh/m^2^a of CO~2~ now');
});

test('Source shows the marks as they are saved, and what is typed there is drawn', async function () {
  var ctx = await open('H~2~O\n');
  appDom.byId(ctx, 'sourceToggleBtn').click();
  var field = appDom.byId(ctx, 'sourceTextarea');
  assert.match(field.value, /H~2~O/);
  field.value = 'H~2~O and m^3^\n';
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  appDom.byId(ctx, 'sourceToggleBtn').click();
  assert.equal(html(box(ctx, 0)), 'H<sub>2</sub>O and m<sup>3</sup>');
});
