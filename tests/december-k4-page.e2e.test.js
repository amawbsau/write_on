'use strict';

// Stream #259 slice K4, in jsdom. fq-33 (from P5 #283 and F2 #287): a take's count ("2/2") is
// drawn beside the take and is no part of the page's text, so a heading with a take is not named
// "The quay2/2 by the sea" to a screen reader. fq-34: after a takes list or the Library is closed
// the keyboard is back at the caret where it was. The accessible names and real focus are
// tests/december-k4.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var QUAY = '# The {quay || >harbour} by the sea\n\nThe {old || >new || grey} boat came in at dusk.\n\nNets were drying on the wall.\n';

function open(markdown) {
  var ctx = appDom.open({ width: 1400 });
  var draft = ctx.Core.parseWorkingMarkdown(markdown || QUAY, { title: 'The quay' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.id = draft.id;
  return ctx;
}
function draft(ctx) { return ctx.App.getState().docs.filter(function (d) { return d.id === ctx.id; })[0]; }
function raw(ctx, i) { var b = draft(ctx).blocks[i]; return b.variants[b.activeVariant]; }
function editable(ctx, i) { return ctx.doc.querySelectorAll('#editorContainer .wo-editable')[i]; }
/** The text a screen reader takes a text box's value from, less the joiner that holds the dots to the word. */
function text(node) { return node.textContent.replace(/\u2060/g, ''); }

test('a take\'s count is drawn from an attribute: it is not in the text of the heading or the paragraph (fq-33)', function () {
  var ctx = open();
  assert.equal(text(editable(ctx, 0)), 'The harbour by the sea');
  assert.equal(text(editable(ctx, 1)), 'The new boat came in at dusk.');
  var badges = ctx.doc.querySelectorAll('#editorContainer .wo-alt-badge');
  assert.deepEqual(Array.from(badges, function (b) { return [b.textContent, b.getAttribute('data-count'), b.getAttribute('aria-hidden')]; }),
    [['', '2/2', 'true'], ['', '2/3', 'true']]);
  // The stylesheet draws it, with empty words for a screen reader where the browser takes them.
  var css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'styles', 'alternatives.css'), 'utf8');
  assert.match(css, /\.wo-alt-badge::after\s*\{[^}]*content:\s*attr\(data-count\);[^}]*content:\s*attr\(data-count\)\s*\/\s*"";/);
  // Settings' sample of each marker shows a count the same way.
  ctx.App.openSettings && ctx.App.openSettings();
  Array.prototype.forEach.call(ctx.doc.querySelectorAll('.wo-marker-sample .wo-alt-badge'), function (b) {
    assert.deepEqual([b.textContent, b.getAttribute('data-count')], ['', '1/2']);
  });
  return appDom.closeApp(ctx.dom);
});

test('typing in a heading with a take keeps the take and stores no count; the next take\'s count follows (fq-33)', function () {
  var ctx = open();
  var box = editable(ctx, 0);
  box.focus();
  box.appendChild(ctx.doc.createTextNode(' wall'));
  box.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' wall' }));
  assert.equal(raw(ctx, 0), 'The {quay || >harbour} by the sea wall');
  ctx.doc.querySelectorAll('#editorContainer .wo-alt')[1].click();
  ctx.App.cycleInlineAlt ? ctx.App.cycleInlineAlt(1) : null;
  var second = ctx.doc.querySelectorAll('#editorContainer .wo-block')[1].querySelector('.wo-alt-badge');
  assert.match(second.getAttribute('data-count'), /^[123]\/3$/);
  assert.equal(second.textContent, '');
  assert.doesNotMatch(ctx.Core.serializeWorkingMarkdown(draft(ctx)), /\d\/\d/);
  return appDom.closeApp(ctx.dom);
});

// fq-34 ------------------------------------------------------------------------------------------
// When a takes list closes by a control of its own or Esc, the caret goes straight after the take it
// was opened on, or after the words it has become. Real typing after each way is the Chromium journey's.

var GREY = '# Boats\n\nThe {old || >new || greyish} boat came in at dusk.\n\nNets were drying on the wall.\n';

function tick() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

/** The words of the paragraph the caret is in, with | where it stands; a take's count, dots and joiner left out. */
function around(ctx) {
  var sel = ctx.win.getSelection();
  var box = ctx.doc.activeElement;
  if (!box.classList || !box.classList.contains('wo-editable')) return box === ctx.doc.body ? 'nowhere' : box.id;
  var before = ctx.doc.createRange();
  before.selectNodeContents(box);
  before.setEnd(sel.anchorNode, sel.anchorOffset);
  var after = ctx.doc.createRange();
  after.selectNodeContents(box);
  after.setStart(sel.anchorNode, sel.anchorOffset);
  return (before.toString() + '|' + after.toString()).replace(/\u2060/g, '');
}

async function openTake(ctx, n) {
  ctx.doc.querySelectorAll('#editorContainer .wo-alt')[n || 0].click();
  assert.equal(appDom.shown(ctx, 'altPopover'), true);
  byId(ctx, 'altNewInput').focus();
  await tick();
}

test('the takes list closed by ×, Keep, Set the others aside or Esc: the caret is straight after the take, or the words it became (fq-34)', async function () {
  var ways = [
    ['altCloseBtn', 'The new| boat came in at dusk.', 'The {old || >new || greyish} boat came in at dusk.'],
    ['altSettleBtn', 'The new| boat came in at dusk.', 'The new boat came in at dusk.'],
    ['altStashUnusedBtn', 'The new| boat came in at dusk.', 'The new boat came in at dusk.'],
    ['Escape', 'The new| boat came in at dusk.', 'The {old || >new || greyish} boat came in at dusk.']
  ];
  for (var i = 0; i < ways.length; i += 1) {
    var ctx = open(GREY);
    await openTake(ctx);
    if (ways[i][0] === 'Escape') ctx.doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    else byId(ctx, ways[i][0]).click();
    await tick();
    assert.equal(appDom.shown(ctx, 'altPopover'), false, ways[i][0]);
    assert.equal(around(ctx), ways[i][1], ways[i][0]);
    assert.equal(raw(ctx, 1), ways[i][2]);
    await appDom.closeApp(ctx.dom);
  }
});

test('the second of two takes, a take looked at on the Paragraph tab, and a list moved to another take (fq-34)', async function () {
  var ctx = open('# Boats\n\nThe {old || >new} boat and the {low || >high} tide came.\n');
  await openTake(ctx, 1);
  byId(ctx, 'altSettleBtn').click();
  await tick();
  assert.equal(around(ctx), 'The new boat and the high| tide came.', 'Keep on the second: after its words, the first untouched');
  assert.equal(raw(ctx, 1), 'The {old || >new} boat and the high tide came.');
  await appDom.closeApp(ctx.dom);

  var first = open('# Boats\n\nThe {old || >new} boat and the {low || >high} tide came.\n');
  await openTake(first, 0);
  byId(first, 'altSettleBtn').click();
  await tick();
  assert.equal(around(first), 'The new| boat and the high tide came.', 'Keep on the first: the take left is not taken for it');
  await appDom.closeApp(first.dom);

  var tabbed = open(GREY);
  await openTake(tabbed);
  tabbed.App.switchAltGranularityTab('paragraph');
  await tick();
  byId(tabbed, 'altCloseBtn').click();
  await tick();
  assert.equal(around(tabbed), 'The new| boat came in at dusk.', 'a tab of the same list is the same take');
  await appDom.closeApp(tabbed.dom);

  var moved = open('# Boats\n\nThe {old || >new} boat and the {low || >high} tide came.\n');
  await openTake(moved, 0);
  await openTake(moved, 1);
  byId(moved, 'altCloseBtn').click();
  await tick();
  assert.equal(around(moved), 'The new boat and the high| tide came.', 'the list moved to another take: after that one');
  await appDom.closeApp(moved.dom);
});

test('a paragraph\'s own takes: the caret at the paragraph\'s end; a list closed by something else moves nothing; a paragraph gone, nothing (fq-34)', async function () {
  var ctx = open('# Boats\n\nThe boat came in at dusk.\n\nNets were drying on the wall.\n');
  var block = draft(ctx).blocks[1];
  block.variants.push('A boat came in late.');
  ctx.App.switchDraft(ctx.id);
  ctx.App.openBlockAltPopover(block.id);
  await tick();
  byId(ctx, 'altCloseBtn').click();
  await tick();
  assert.equal(around(ctx), 'The boat came in at dusk.|');
  await appDom.closeApp(ctx.dom);

  var other = open(GREY);
  byId(other, 'docTitleInput').focus();
  await openTake(other);
  byId(other, 'docTitleInput').focus();
  other.App.closeAllPopovers ? other.App.closeAllPopovers() : byId(other, 'altPopover').classList.add('wo-hidden');
  await tick();
  assert.equal(around(other), 'docTitleInput', 'closed by something else: the keyboard stays where it is');
  await openTake(other);
  draft(other).blocks.splice(1, 1);
  other.App.switchDraft(other.id);
  byId(other, 'altPopover').classList.remove('wo-hidden');
  byId(other, 'altCloseBtn').click();
  await tick();
  assert.notEqual(around(other).indexOf('|'), 0, 'its paragraph gone: no caret is made up at a start');
  await appDom.closeApp(other.dom);
});

test('Add a take with the caret straight after a take (where closing its list leaves it) opens that take\'s list again, and wraps nothing (ED-01, fq-34)', async function () {
  var ctx = open(GREY);
  await openTake(ctx);
  byId(ctx, 'altCloseBtn').click();
  await tick();
  assert.equal(around(ctx), 'The new| boat came in at dusk.');
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.equal(appDom.shown(ctx, 'altPopover'), true);
  assert.equal(ctx.doc.activeElement.id, 'altNewInput');
  assert.equal(raw(ctx, 1), 'The {old || >new || greyish} boat came in at dusk.');
  byId(ctx, 'altCloseBtn').click();
  await tick();

  // The caret at the start of the words after the take is beside it too; a selection, or a caret elsewhere, is not.
  var box = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  var range = ctx.doc.createRange();
  range.setStart(box.lastChild, 0);
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.equal(ctx.doc.activeElement.id, 'altNewInput');
  assert.equal(raw(ctx, 1), 'The {old || >new || greyish} boat came in at dusk.');
  byId(ctx, 'altCloseBtn').click();
  await tick();
  range.setStart(box.lastChild, 6);
  range.setEnd(box.lastChild, 10);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.match(raw(ctx, 1), /boat \{came \|\| >?came\} in at dusk\.$/, 'chosen words become a take as before');
  await appDom.closeApp(ctx.dom);
});
