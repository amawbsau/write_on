'use strict';

// Insert glossary, and the tick that takes a note out of the text once it is done (stream #420, brief T3; ADR 0097),
// in jsdom: each from the Lab, as one Undo step, with its message, where the keyboard goes, what a finished draft
// refuses, and the check before an export. Real keys, touch, the looks and the sizes are in tests/glossary.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

async function open(md, options) {
  var ctx = appDom.open(options);
  await ctx.App.getState().recoveryReady;
  show(ctx, md);
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function show(ctx, md) {
  var piece = ctx.Core.parseWorkingMarkdown(md, { title: 'Report' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  ctx.doc.activeElement.blur();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }
/** Every take of every paragraph: the text as it is stored. */
function text(ctx) { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants.join(' | '); }); }
function stored(ctx) { return JSON.stringify(ctx.App.getDoc().blocks); }
function ticks(ctx) { return Array.from(ctx.doc.querySelectorAll('.wo-note-done')); }
function tick(ctx, n) { ticks(ctx)[n].click(); }
function insert(ctx) { $(ctx, 'labInsertGlossaryBtn').click(); }
function lastToast(ctx) { return $(ctx, 'toastContainer').lastElementChild; }
function said(ctx) { return lastToast(ctx).firstChild.textContent; }
function undoIn(toast) { toast.querySelector('button').click(); }
function focused(ctx) { return ctx.doc.activeElement.getAttribute('aria-label') || ctx.doc.activeElement.textContent; }

test('the tick says what it does, and takes that note out of the text and off the list', async function () {
  var ctx = await open('A cold corner [? find a reference], and more [? which?].\n\n| a [? j] | b [? j] |\n| --- | --- |\n| c | d |\n\nWall^[[? by whom]] on.');
  assert.equal(ticks(ctx)[0].textContent, '✓ Take out');
  assert.equal(ticks(ctx)[0].getAttribute('aria-label'), 'Take out of the text, as done: “find a reference”');
  assert.equal(ticks(ctx)[0].title, 'Done: takes this note out of the text');
  tick(ctx, 0);
  assert.equal(text(ctx)[0], 'A cold corner, and more [? which?].');
  assert.equal(said(ctx), 'Taken out of the text, as done: “find a reference”');
  assert.equal($(ctx, 'labDevelopCount').textContent, '4');
  tick(ctx, 2);
  assert.match(text(ctx)[1], /^\| a \[\? j\] \| b \|\n/, 'the second of two alike in a table');
  tick(ctx, 2);
  assert.equal(text(ctx)[2], 'Wall on.', 'a side note that was only the note goes with it');
  assert.equal(ctx.doc.querySelectorAll('.wo-note').length, 0);
  await appDom.closeApp(ctx.dom);
});

test('one Undo brings back the text exactly as it was, by the message or by Undo, and Redo takes the note out again', async function () {
  var ctx = await open('One  [? a]  two {x || >y [? a]}\n\n[? only]\n\n:::alt\nTen [? b]\n---\nEleven [? b]\n:::');
  var was = stored(ctx);
  for (var n = 0; n < 4; n += 1) {
    tick(ctx, n);
    assert.notEqual(stored(ctx), was);
    undoIn(lastToast(ctx));
    assert.equal(stored(ctx), was, 'the message\'s Undo, note ' + n);
    assert.equal(ctx.doc.activeElement, ticks(ctx)[n], 'the keyboard is on the note that came back');
  }
  tick(ctx, 2);
  assert.deepEqual(text(ctx).length, 2, 'a paragraph that was only the note goes');
  ctx.App.performUndo();
  assert.equal(stored(ctx), was);
  ctx.App.performRedo();
  assert.equal(text(ctx).length, 2);
  await appDom.closeApp(ctx.dom);
});

test('a message\'s Undo still means its own note after something else has changed', async function () {
  var ctx = await open('One [? a].\n\nTwo [? b].');
  tick(ctx, 0);
  var first = lastToast(ctx);
  tick(ctx, 0);
  assert.deepEqual(text(ctx), ['One.', 'Two.']);
  undoIn(first);
  assert.deepEqual(text(ctx), ['One [? a].', 'Two.'], 'the first note back, the second still done');
  tick(ctx, 0);
  var toast = lastToast(ctx);
  ctx.App.getDoc().blocks[0].variants[0] = 'One and a half.';
  ctx.App.toggleGhostBlock(ctx.App.getDoc().blocks[1].id);
  undoIn(toast);
  assert.deepEqual(text(ctx), ['One and a half.', 'Two.'], 'words typed since are never undone by it');
  assert.equal(said(ctx), 'The text has changed since: Undo goes back a step at a time');
  await appDom.closeApp(ctx.dom);
});

test('the keyboard goes to the next note, then the last, and then to the fold below', async function () {
  var ctx = await open('One [? a] [? b] [? c]');
  ticks(ctx)[1].focus();
  tick(ctx, 1);
  assert.match(focused(ctx), /“c”$/);
  tick(ctx, 1);
  assert.match(focused(ctx), /“a”$/);
  tick(ctx, 0);
  assert.match(focused(ctx), /^Reader’s report/, 'the Glossary is not there without a term');
  assert.ok($(ctx, 'labDevelop').classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});

test('a note that a copied take holds too goes from both, and the message says so; a long one is cut short', async function () {
  var ctx = await open(':::alt\nOne [? f]\n---\nTwo [? f]\n:::\n\n{cold || warm [? g]}\n\nThree [? ' + 'word '.repeat(20).trim() + ']');
  tick(ctx, 0);
  assert.equal(text(ctx)[0], 'One | Two');
  assert.equal(said(ctx), 'Taken out of the text and of a take that isn’t showing, as done: “f”');
  tick(ctx, 0);
  assert.equal(text(ctx)[1], '{cold || warm}');
  assert.equal(said(ctx), 'Taken out of a take that isn’t showing, as done: “g”');
  tick(ctx, 0);
  assert.ok(said(ctx).endsWith('word…”'));
  await appDom.closeApp(ctx.dom);
});

test('a draft that was only a note is left with a paragraph to write in', async function () {
  var ctx = await open('[? only]');
  tick(ctx, 0);
  assert.deepEqual(text(ctx), ['']);
  assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-editable').length, 1);
  await appDom.closeApp(ctx.dom);
});

test('Insert glossary puts the section in, the caret after the first term, as one Undo step', async function () {
  var ctx = await open('A [= thermal bridge] at the [= sill].');
  var was = stored(ctx);
  insert(ctx);
  assert.deepEqual(text(ctx), ['A [= thermal bridge] at the [= sill].', 'Glossary', '**sill**: ', '**thermal bridge**: ']);
  assert.equal(said(ctx), 'Glossary added at the end, with 2 terms to define');
  var line = ctx.doc.querySelectorAll('#editorContainer .wo-block')[2].querySelector('.wo-editable');
  assert.equal(ctx.doc.activeElement, line);
  var before = ctx.win.getSelection().getRangeAt(0).cloneRange();
  before.setStart(line, 0);
  assert.equal(before.toString().replace(/\u00a0/g, ' '), 'sill: ');
  ctx.App.performUndo();
  assert.equal(stored(ctx), was);
  await appDom.closeApp(ctx.dom);
});

test('the second press adds nothing and says so, a term marked since is added, and no line written is touched', async function () {
  var ctx = await open('A [= thermal bridge] at the [= sill].');
  insert(ctx);
  var steps = ctx.App.getState().undoStack.length;
  var was = stored(ctx);
  insert(ctx);
  assert.equal(said(ctx), 'Nothing added: every term is in your Glossary already');
  assert.equal(stored(ctx), was);
  assert.equal(ctx.App.getState().undoStack.length, steps, 'no step to undo');
  var blocks = ctx.App.getDoc().blocks;
  blocks[2].variants[0] = 'SILL – a ledge, *in my words*';
  blocks[0].variants[0] += ' And a [= reveal].';
  insert(ctx);
  assert.deepEqual(text(ctx).slice(1), ['Glossary', '**reveal**: ', 'SILL – a ledge, *in my words*', '**thermal bridge**: ']);
  assert.equal(said(ctx), '1 term added to your Glossary, to define');
  await appDom.closeApp(ctx.dom);
});

test('on a phone the Lab, which fills the screen, makes way for the first line', async function () {
  var ctx = await open('A [= sill].', { width: 390 });
  insert(ctx);
  assert.equal(ctx.App.getState().labOpen, false);
  assert.match(ctx.doc.activeElement.textContent, /^sill:/);
  await appDom.closeApp(ctx.dom);
});

test('the check before an export names the terms with no definition, and its Show me goes to the line', async function () {
  var ctx = await open('A [= thermal bridge] at the [= sill].');
  insert(ctx);
  ctx.App.getDoc().blocks[2].variants[0] += 'a ledge.';
  $(ctx, 'menuExportDocx').click();
  assert.equal($(ctx, 'preflightSummary').textContent, '1 thing is still open in this draft.');
  var row = ctx.doc.querySelector('.wo-preflight-item');
  assert.equal(row.querySelector('.wo-preflight-text').textContent, '¶ 3: “thermal bridge” has no definition yet');
  row.querySelector('button').click();
  assert.ok(ctx.doc.querySelectorAll('#editorContainer .wo-block')[3].classList.contains('is-pulse'));
  ctx.App.getDoc().blocks[3].variants[0] += 'a cold place.';
  $(ctx, 'menuExportDocx').click();
  assert.ok(!appDom.shown(ctx, 'preflightModal'), 'with every term defined nothing is asked');
  assert.equal(ctx.App.getState().lastExport.kind, 'docx');
  assert.match(Buffer.from(ctx.App.getState().lastExport.data).toString('latin1'), /Glossary[\s\S]*sill[\s\S]*a ledge\./);
  await appDom.closeApp(ctx.dom);
});

test('both are off in a finished draft, and say why', async function () {
  var ctx = await open('A [= sill] [? a].\n\nB [? b].');
  tick(ctx, 1);
  var toast = lastToast(ctx);
  ctx.App.toggleGhostBlock(ctx.App.getDoc().blocks[0].id);
  var was = stored(ctx);
  Object.assign(ctx.App.getDoc().meta, { finished: true, finishedAt: Date.now() });
  ctx.App.switchDraft(ctx.App.getDoc().id);
  ctx.App.toggleLabDrawer(true);
  undoIn(toast);
  assert.equal(stored(ctx), was, 'nor does the message of a tick from before put its note back');
  [ticks(ctx)[0], $(ctx, 'labInsertGlossaryBtn')].forEach(function (control) {
    assert.equal(control.getAttribute('aria-disabled'), 'true');
    assert.equal(control.getAttribute('aria-describedby'), 'finishedWhy');
    control.click();
    assert.equal(stored(ctx), was);
  });
  await appDom.closeApp(ctx.dom);
});

test('pressed while Source is open, what was typed there is taken in first and the page shows the change', async function () {
  var ctx = await open('A [= sill] [? a].');
  function source(typed) {
    $(ctx, 'sourceToggleBtn').click();
    if (typed) $(ctx, 'sourceTextarea').value = typed;
  }
  source('A [= sill] [= jamb] [? a].\n');
  tick(ctx, 0);
  assert.equal(ctx.App.getState().sourceMode, false);
  assert.deepEqual(text(ctx), ['A [= sill] [= jamb].']);
  source();
  insert(ctx);
  assert.deepEqual(text(ctx), ['A [= sill] [= jamb].', 'Glossary', '**jamb**: ', '**sill**: ']);
  source();
  assert.match($(ctx, 'sourceTextarea').value, /## Glossary/);
  source();
  show(ctx, 'B [? b] [? c].');
  source('C [? c].\n');
  tick(ctx, 0);
  assert.deepEqual(text(ctx), ['C [? c].'], 'the row pressed is no longer that note: nothing is taken out');
  assert.match(said(ctx), /^The draft has changed/);
  await appDom.closeApp(ctx.dom);
});

test('pressed while Time-Lapse shows an older text, the draft as it is now is back first', async function () {
  var ctx = await open('A [= sill] [? a].');
  ctx.App.openTimelapse();
  assert.ok(ctx.App.getState().timelapse);
  tick(ctx, 0);
  assert.equal(ctx.App.getState().timelapse, null);
  assert.deepEqual(Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable'), function (n) { return n.textContent.replace(/[\u200B\u2060]/g, ''); }), ['A [= sill].']);
  await appDom.closeApp(ctx.dom);
});

test('signed in, the account is sent the text and nothing more', async function () {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var ctx = await open('A [= sill] [? a].', { url: 'https://drafti.ng/', beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  var keys = Object.keys(ctx.App.getDoc().meta).sort();
  tick(ctx, 0);
  insert(ctx);
  await ctx.App.syncNow();
  assert.deepEqual(Object.keys(ctx.App.getDoc().meta).sort(), keys);
  ctx.App.getDoc().blocks.forEach(function (b) { assert.equal(Object.keys(b).sort().join(), 'activeVariant,ghosted,id,type,variants'); });
  var sent = Object.values(server.drafts).find(function (d) { return /sill/.test(d.text); });
  assert.equal(sent.text, '<!-- title: Report -->\n\nA [= sill].\n\n## Glossary\n\n**sill**: \n');
  await appDom.closeApp(ctx.dom);
});
