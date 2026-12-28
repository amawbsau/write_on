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

function editables(ctx) { return ctx.doc.querySelectorAll('#editorContainer .wo-editable'); }

function caretAt(ctx, n, offset) {
  var box = editables(ctx)[n];
  box.focus();
  var range = ctx.doc.createRange();
  range.setStart(box.firstChild, offset);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

/** Where the keyboard is: [paragraph, letters before the caret], or the id of the control that has it. */
function caret(ctx) {
  var at = ctx.doc.activeElement;
  var n = Array.prototype.indexOf.call(editables(ctx), at);
  if (n === -1) return at === ctx.doc.body ? 'nowhere' : at.id || at.tagName;
  var sel = ctx.win.getSelection();
  var range = ctx.doc.createRange();
  range.selectNodeContents(at);
  range.setEnd(sel.focusNode, sel.focusOffset);
  return [n, range.toString().length];
}

function tick() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

/** The caret in the third paragraph, then the takes list of the second paragraph's word opened and the keyboard in it. */
function openTakes(ctx, offset) {
  caretAt(ctx, 2, offset);
  ctx.doc.querySelectorAll('#editorContainer .wo-block')[1].querySelector('.wo-alt').click();
  assert.equal(appDom.shown(ctx, 'altPopover'), true);
  byId(ctx, 'altNewInput').focus();
}

test('the takes list closed by its ×, by Keep this take or by setting the others aside: the keyboard is back at the caret (fq-34)', async function () {
  var ctx = open();
  var closers = ['altCloseBtn', 'altSettleBtn', 'altStashUnusedBtn'];
  for (var i = 0; i < closers.length; i += 1) {
    openTakes(ctx, 5 + i);
    byId(ctx, closers[i]).focus();
    byId(ctx, closers[i]).click();
    await tick();
    assert.equal(appDom.shown(ctx, 'altPopover'), false, closers[i]);
    assert.deepEqual(caret(ctx), [2, 5 + i], closers[i] + ': typing goes on where it was');
    if (i === 0) assert.equal(raw(ctx, 1), 'The {old || >new || grey} boat came in at dusk.', '× keeps the takes');
    else assert.equal(raw(ctx, 1), 'The new boat came in at dusk.');
    draft(ctx).blocks[1].variants = ['The {old || >new || grey} boat came in at dusk.'];
    ctx.App.switchDraft(ctx.id);
  }
  await appDom.closeApp(ctx.dom);
});

test('a list closed by going somewhere else leaves the keyboard there; with no caret known it is left alone (fq-34)', async function () {
  var ctx = open();
  openTakes(ctx, 7);
  // The writer clicks into the title: the list closes under it, and the title keeps the keyboard.
  byId(ctx, 'docTitleInput').focus();
  byId(ctx, 'altCloseBtn').click();
  await tick();
  assert.equal(caret(ctx), 'docTitleInput');

  var fresh = open();
  fresh.doc.querySelectorAll('#editorContainer .wo-block')[1].querySelector('.wo-alt').click();
  byId(fresh, 'altCloseBtn').focus();
  byId(fresh, 'altCloseBtn').click();
  await tick();
  assert.notEqual(Array.isArray(caret(fresh)), true, 'no caret was ever in the page: none is made up');
  await appDom.closeApp(ctx.dom);
  await appDom.closeApp(fresh.dom);
});

// The review of #400: the caret kept through a take's change, in jsdom (real typing is the Chromium journey's).

var GREY = '# Boats\n\nThe {old || >new || greyish} boat came in at dusk.\n\nNets were drying on the wall.\n';

/** The caret in paragraph `n`, just before `word` in its own words (not a take's). */
function caretBefore(ctx, n, word) {
  var box = editables(ctx)[n];
  box.focus();
  var walker = ctx.doc.createTreeWalker(box, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node.nodeValue.indexOf(word) === -1 || node.parentElement.closest('[contenteditable="false"]')) node = walker.nextNode();
  var range = ctx.doc.createRange();
  range.setStart(node, node.nodeValue.indexOf(word));
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
}

/** A press on the take as a mouse gives it: the caret goes onto the take, then the click opens its list. */
function pressTake(ctx) {
  var take = ctx.doc.querySelector('#editorContainer .wo-alt');
  take.dispatchEvent(new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  var range = ctx.doc.createRange();
  range.setStart(take.querySelector('.wo-alt-label').firstChild, 1);
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  take.click();
  assert.equal(appDom.shown(ctx, 'altPopover'), true);
}

/** The words of the paragraph the caret is in, with | where it stands; a take's dots and joiner left out. */
function around(ctx) {
  var sel = ctx.win.getSelection();
  var box = ctx.doc.activeElement;
  var before = ctx.doc.createRange();
  before.selectNodeContents(box);
  before.setEnd(sel.anchorNode, sel.anchorOffset);
  var after = ctx.doc.createRange();
  after.selectNodeContents(box);
  after.setStart(sel.anchorNode, sel.anchorOffset);
  return (before.toString() + '|' + after.toString()).replace(/\u2060/g, '');
}

test('after Keep, a new pick then ×, or Cancel-like closing, the caret is at the same word of the take\'s own paragraph (review of #400)', async function () {
  var cases = [
    { word: 'dusk', close: 'altSettleBtn', at: 'The new boat came in at |dusk.' },
    { word: 'The', close: 'altSettleBtn', at: '|The new boat came in at dusk.' },
    { word: 'dusk', close: 'altStashUnusedBtn', at: 'The new boat came in at |dusk.' },
    { word: 'dusk', close: 'altCloseBtn', at: 'The new boat came in at |dusk.' }
  ];
  for (var i = 0; i < cases.length; i += 1) {
    var ctx = open(GREY);
    caretBefore(ctx, 1, cases[i].word);
    pressTake(ctx);
    await tick();
    byId(ctx, cases[i].close).click();
    await tick();
    assert.equal(around(ctx), cases[i].at, cases[i].close + ' with the caret before ' + cases[i].word);
    await appDom.closeApp(ctx.dom);
  }
});

test('a pick that makes the take longer leaves the caret at its word; with the kept place out of sight the caret goes after the take (review of #400)', async function () {
  var ctx = open(GREY);
  caretBefore(ctx, 1, 'dusk');
  pressTake(ctx);
  await tick();
  ctx.App.activateAltIndex ? ctx.App.activateAltIndex(2) : null;
  draft(ctx).blocks[1].variants = ['The {old || new || >greyish} boat came in at dusk.'];
  ctx.App.getState().altTarget = null;
  ctx.doc.querySelectorAll('#editorContainer .wo-alt-label')[0].textContent = 'greyish';
  byId(ctx, 'altCloseBtn').click();
  await tick();
  assert.equal(around(ctx).replace(/\d\/\d/, ''), 'The greyish boat came in at |dusk.');
  await appDom.closeApp(ctx.dom);

  // The caret was in the third paragraph, which is now far off screen: closing must not scroll to it.
  var far = open(GREY);
  caretBefore(far, 2, 'drying');
  editables(far)[2].getBoundingClientRect = function () { return { top: -900, bottom: -860 }; };
  pressTake(far);
  await tick();
  byId(far, 'altCloseBtn').click();
  await tick();
  assert.equal(around(far), 'The new| boat came in at dusk.', '× : straight after the take, which is still there');
  editables(far)[1].blur();
  caretBefore(far, 2, 'drying');
  editables(far)[2].getBoundingClientRect = function () { return { top: 5000, bottom: 5040 }; };
  pressTake(far);
  await tick();
  byId(far, 'altSettleBtn').click();
  await tick();
  assert.equal(around(far), 'The new| boat came in at dusk.', 'Keep: where the take ended, now words');
  await appDom.closeApp(far.dom);
});

test('a paragraph\'s own takes: the caret kept in that paragraph goes to its end when its list closes (review of #400)', async function () {
  var ctx = open('# Boats\n\nThe boat came in at dusk.\n\nNets were drying on the wall.\n');
  var block = draft(ctx).blocks[1];
  block.variants.push('A boat came in late.');
  ctx.App.switchDraft(ctx.id);
  caretBefore(ctx, 1, 'boat');
  ctx.App.openBlockAltPopover(block.id);
  byId(ctx, 'altNewInput').focus();
  await tick();
  byId(ctx, 'altCloseBtn').focus();
  byId(ctx, 'altCloseBtn').click();
  await tick();
  assert.equal(around(ctx).replace(/\d\/\d/, ''), 'The boat came in at dusk.|');
  await appDom.closeApp(ctx.dom);
});
