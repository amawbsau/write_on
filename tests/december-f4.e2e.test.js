'use strict';

// F4 of stream #259 (the focused writing review's cards on typing and the way into review, the
// owner's choices; ADR 0068), in jsdom. FW-05 A: no hint line and no "+ Add paragraph"; the empty
// page under a draft and Down past a closing rule still give somewhere to type. FW-06 A: the bar
// rests after two seconds of typing and is back at the mouse, a pause, Esc, the palette, the focus
// in the bar or a tap outside the text; a switch in Settings › Writing. FW-07 B: focus mode opens
// with no notice, rests at the first key, and dims all but the paragraph until chosen otherwise.
// FW-08: a line length in Settings › Appearance. FW-16 A: room under the line being written.
// FW-09 A: Review is one move, offered at the foot of the draft, with the Lab's way back.
// Layout, real focus, the fade and the measure in characters: december-f4.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var core = require('../src/core.js');

var SENTENCE = 'The boats came in late and nobody waited on the quay for them. ';
var LONG = '# Harbour\n\n' + SENTENCE.repeat(4).trim() + '\n\n' + SENTENCE.repeat(3).trim() + '\n';
var SHORT = '# Letters\n\nDear Ann, the roof is fixed.\n';

function $(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return appDom.shown(ctx, id); }
function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }
function state(ctx) { return ctx.App.getState(); }
function html(ctx) { return ctx.doc.documentElement; }
function resting(ctx) { return html(ctx).classList.contains('wo-bar-resting'); }

function draft(md, title) {
  return core.parseWorkingMarkdown(md, { title: title });
}

/** The app on a stored draft (a return, not a first launch), with whatever settings are given. */
async function open(md, settings, more) {
  var options = Object.assign({ firstRun: true, drafts: [draft(md || LONG, 'Harbour')] }, more);
  if (settings) options.settings = settings;
  var ctx = appDom.open(options);
  await state(ctx).recoveryReady;
  await settle();
  ctx.at = 1000000;
  ctx.win.Date.now = function () { return ctx.at; }; // the clock the resting bar reads, moved by hand
  return ctx;
}

function editables(ctx) {
  return ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable');
}

function caretAtEnd(ctx, editable) {
  editable.focus();
  var range = ctx.doc.createRange();
  range.selectNodeContents(editable);
  range.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

/** One key typed at the end of paragraph `n` (the last when not given). */
function type(ctx, text, n) {
  var list = editables(ctx);
  var editable = list[n === undefined ? list.length - 1 : n];
  editable.textContent = editable.textContent + text;
  caretAtEnd(ctx, editable);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  return editable;
}

/**
 * A run of typing `ms` long: its first key and its last, the clock moved between them (a key in
 * jsdom costs most of a second of the test's own time; src/quiet-page.js's own test types at
 * every pace).
 */
function typeFor(ctx, ms) {
  var list = editables(ctx);
  var editable = list[list.length - 1];
  caretAtEnd(ctx, editable);
  [0, ms].forEach(function (step) {
    ctx.at += step;
    editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'a' }));
  });
  ctx.at += 100;
}

function key(ctx, target, k, more) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, more));
  target.dispatchEvent(ev);
  return ev;
}

function mouseTo(ctx, x, y) {
  ctx.doc.body.dispatchEvent(new ctx.win.MouseEvent('mousemove', { bubbles: true, screenX: x, screenY: y }));
}

function press(ctx, target) {
  var ev = new ctx.win.Event('pointerdown', { bubbles: true });
  target.dispatchEvent(ev);
}

function choose(ctx, id, value) {
  var node = $(ctx, id);
  if (node.type === 'checkbox') node.checked = value;
  else node.value = value;
  node.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.textContent; });
}

function types(ctx) {
  return Array.from(ctx.App.getDoc().blocks, function (b) { return b.type; });
}

function clickUnderTheText(ctx, id) {
  $(ctx, id).dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, clientY: 500 }));
}

// FW-05 -----------------------------------------------------------------------------------------

test('the hint line and "+ Add paragraph" are off the page (FW-05)', async function () {
  var ctx = await open();
  assert.equal($(ctx, 'addParagraphBtn'), null);
  assert.equal(ctx.doc.querySelector('.wo-hint-inline'), null);
  assert.doesNotMatch($(ctx, 'pageView').textContent, /Add paragraph|Select text for/);
  assert.ok($(ctx, 'starterBtn'), 'the Starter keeps its button there, when it is on');
  await appDom.closeApp(ctx.dom);
});

test('a click on the empty page under the text puts the caret at the end of the last paragraph (FW-05)', async function () {
  var ctx = await open();
  var before = types(ctx);
  ['pageView', 'pageContainer', 'pageFootArea'].forEach(function (id) {
    ctx.doc.body.focus();
    clickUnderTheText(ctx, id);
    var list = editables(ctx);
    assert.equal(ctx.doc.activeElement, list[list.length - 1], id);
  });
  assert.deepEqual(types(ctx), before, 'no paragraph is added to a draft that ends in one');
  await appDom.closeApp(ctx.dom);
});

test('a click on the text itself, or above the last block, is left alone (FW-05)', async function () {
  var ctx = await open();
  var last = ctx.doc.querySelector('#editorContainer').lastElementChild;
  last.getBoundingClientRect = function () { return { top: 400, bottom: 600 }; };
  ctx.doc.body.focus();
  clickUnderTheText(ctx, 'pageView'); // at 500: beside the last block, not under it
  editables(ctx)[0].dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, clientY: 900 }));
  $(ctx, 'starterBtn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, clientY: 900 }));
  assert.equal(ctx.doc.activeElement, ctx.doc.body);
  await appDom.closeApp(ctx.dom);
});

test('after a table, a rule or a figure the click makes the paragraph to type in (FW-05)', async function () {
  var endings = {
    table: '| Boat | Tons |\n| --- | --- |\n| Ann | 12 |\n',
    hr: '---\n',
    p: '![The quay](https://example.test/quay.png)\n'
  };
  for (var kind of Object.keys(endings)) {
    var ctx = await open('# Harbour\n\nThe boats came in late.\n\n' + endings[kind]);
    assert.equal(types(ctx).pop(), kind);
    var count = types(ctx).length;
    clickUnderTheText(ctx, 'pageView');
    assert.equal(types(ctx).length, count + 1, kind + ': a paragraph is added');
    assert.equal(types(ctx).pop(), 'p');
    var list = editables(ctx);
    assert.equal(ctx.doc.activeElement, list[list.length - 1], kind + ': and the caret is in it');
    assert.equal(ctx.doc.activeElement.textContent, '');
    ctx.App.performUndo();
    assert.equal(types(ctx).length, count, kind + ': Undo takes it away');
    await appDom.closeApp(ctx.dom);
  }
});

test('Down at the end of a draft that closes on a rule makes a paragraph after it (FW-05)', async function () {
  var ctx = await open('# Harbour\n\nThe boats came in late.\n\n---\n');
  var para = editables(ctx)[1];
  caretAtEnd(ctx, para);
  var ev = key(ctx, para, 'ArrowDown');
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(types(ctx), ['h1', 'p', 'hr', 'p']);
  assert.equal(ctx.doc.activeElement, editables(ctx)[2]);
  await appDom.closeApp(ctx.dom);
});

test('in Skim view the page is not the draft\'s text: a click under it types nothing (FW-05)', async function () {
  var ctx = await open('# Harbour\n\nThe boats came in late.\n\n---\n', { skimView: true });
  ctx.App.setViewMode('skim');
  clickUnderTheText(ctx, 'pageView');
  assert.deepEqual(types(ctx), ['h1', 'p', 'hr']);
  await appDom.closeApp(ctx.dom);
});

// FW-06 -----------------------------------------------------------------------------------------

test('the bar rests after two seconds of typing, not before (FW-06)', async function () {
  var ctx = await open();
  type(ctx, 'a');
  assert.equal(resting(ctx), false, 'one key rests nothing');
  typeFor(ctx, 1500);
  assert.equal(resting(ctx), false, 'nor does a second and a half');
  typeFor(ctx, 500);
  assert.equal(resting(ctx), true, 'the run is now past its two seconds');
  assert.equal(ctx.doc.querySelector('.wo-topbar button[tabindex="-1"]:not([role="radio"])'), null, 'nothing leaves the Tab order');
  await appDom.closeApp(ctx.dom);
});

test('the mouse brings it back at once; the page shifting under a still mouse does not (FW-06)', async function () {
  var ctx = await open();
  mouseTo(ctx, 300, 300);
  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  mouseTo(ctx, 300, 300);
  assert.equal(resting(ctx), true, 'a move that goes nowhere');
  mouseTo(ctx, 301, 300);
  assert.equal(resting(ctx), false);
  typeFor(ctx, 2400);
  ctx.doc.body.dispatchEvent(new ctx.win.Event('wheel', { bubbles: true }));
  assert.equal(resting(ctx), false, 'the wheel is the mouse too');
  await appDom.closeApp(ctx.dom);
});

test('Esc and the palette\'s key bring it back; so does the focus moving into the bar (FW-06)', async function () {
  var ctx = await open();
  typeFor(ctx, 2400);
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(resting(ctx), false, 'Esc');

  typeFor(ctx, 2400);
  key(ctx, ctx.doc.activeElement, 'k', { ctrlKey: true });
  assert.equal(resting(ctx), false, 'Ctrl+K');
  key(ctx, ctx.doc.activeElement, 'Escape');

  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  key(ctx, ctx.doc.activeElement, 'b', { ctrlKey: true });
  assert.equal(resting(ctx), true, 'bold is typing still');
  $(ctx, 'labToggleBtn').focus();
  assert.equal(resting(ctx), false, 'Tab into the bar');

  typeFor(ctx, 2400);
  $(ctx, 'pageFootReviewBtn').focus();
  assert.equal(resting(ctx), true, 'the focus elsewhere on the page leaves it resting');
  await appDom.closeApp(ctx.dom);
});

test('a tap outside the text brings it back; a tap in the text leaves it resting (FW-06, by touch)', async function () {
  var ctx = await open();
  typeFor(ctx, 2400);
  press(ctx, editables(ctx)[1]);
  assert.equal(resting(ctx), true, 'moving the caret is writing');
  press(ctx, $(ctx, 'docTitleInput'));
  assert.equal(resting(ctx), false, 'the dimmed title');
  var down = new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true });
  $(ctx, 'docTitleInput').dispatchEvent(down);
  assert.equal(down.defaultPrevented, true, 'the tap that brought the bar back takes no focus: the caret and the keyboard stay');
  press(ctx, $(ctx, 'docTitleInput'));
  var next = new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true });
  $(ctx, 'docTitleInput').dispatchEvent(next);
  assert.equal(next.defaultPrevented, false, 'on the lit bar a tap is a tap');
  typeFor(ctx, 2400);
  press(ctx, $(ctx, 'pageContainer'));
  assert.equal(resting(ctx), false, 'the page\'s edge');
  await appDom.closeApp(ctx.dom);
});

test('a pause brings it back, and the next run of typing has to last its two seconds again (FW-06)', async function () {
  var ctx = await open();
  ctx.win.WriteOnQuietPage.WAKE_AFTER_MS = 40;
  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  await settle(90);
  assert.equal(resting(ctx), false);
  typeFor(ctx, 1000);
  assert.equal(resting(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('typing in the title, or in a box that is not the page, rests nothing (FW-06)', async function () {
  var ctx = await open();
  for (var i = 0; i < 3; i += 1) {
    $(ctx, 'docTitleInput').dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true }));
    ctx.at += 1500;
  }
  assert.equal(resting(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('Settings › Writing has the switch, on; off, the bar never rests, and it is stored (FW-06)', async function () {
  var ctx = await open();
  var sw = $(ctx, 'settingRestBar');
  assert.ok($(ctx, 'settingsPanel-writing').contains(sw));
  assert.equal(sw.getAttribute('role'), 'switch');
  assert.equal(ctx.doc.querySelector('label[for="settingRestBar"]').textContent, 'Rest the toolbar while typing');
  $(ctx, 'settingsBtn').click();
  assert.equal(sw.checked, true);
  assert.equal(state(ctx).settings.restBar, true);

  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  choose(ctx, 'settingRestBar', false);
  assert.equal(resting(ctx), false, 'turning it off brings the bar back');
  assert.equal(stored(ctx).restBar, false);
  typeFor(ctx, 3000);
  assert.equal(resting(ctx), false);
  await appDom.closeApp(ctx.dom);

  var again = await open(LONG, { restBar: false });
  again.doc.getElementById('settingsBtn').click();
  assert.equal(again.doc.getElementById('settingRestBar').checked, false);
  typeFor(again, 3000);
  assert.equal(resting(again), false);
  await appDom.closeApp(again.dom);
});

// FW-07 -----------------------------------------------------------------------------------------

test('focus mode opens with no notice over the text; leaving still says the toolbar is back (FW-07)', async function () {
  var ctx = await open();
  ctx.App.toggleMinimalChrome(true);
  assert.deepEqual(toasts(ctx), []);
  assert.equal(shown(ctx, 'minExpandChromeBtn'), true, '"Leave focus" is in its corner');
  ctx.App.toggleMinimalChrome(false);
  assert.deepEqual(toasts(ctx), ['Toolbar back']);
  await appDom.closeApp(ctx.dom);
});

test('in focus mode the first key rests the corners and the dock, whatever the switch says (FW-07)', async function () {
  var ctx = await open(LONG, { restBar: false });
  ctx.App.toggleMinimalChrome(true);
  assert.equal(resting(ctx), false);
  type(ctx, 'a');
  assert.equal(resting(ctx), true);
  mouseTo(ctx, 10, 10);
  assert.equal(resting(ctx), false, 'they return as the bar does');
  type(ctx, 'a');
  $(ctx, 'minExpandChromeBtn').focus();
  assert.equal(resting(ctx), false, 'and when the focus reaches them');
  type(ctx, 'a');
  ctx.App.toggleMinimalChrome(false);
  assert.equal(resting(ctx), false, 'leaving focus mode shows the bar');
  await appDom.closeApp(ctx.dom);
});

test('"Dim all but" starts on the paragraph: a new install, and a stored off nobody chose (FW-07 B)', async function () {
  var fresh = appDom.open({ firstRun: true });
  await state(fresh).recoveryReady;
  assert.equal(state(fresh).settings.focusDim, 'paragraph');
  assert.equal(state(fresh).settings.focusDimChosen, false);
  fresh.App.toggleMinimalChrome(true);
  assert.equal(html(fresh).getAttribute('data-focus-dim'), 'paragraph');
  await appDom.closeApp(fresh.dom);

  var old = await open(LONG, { focusDim: 'off', chrome: 'minimal' });
  assert.equal(html(old).getAttribute('data-focus-dim'), 'paragraph', 'the off every copy stored before now');
  old.doc.getElementById('settingsBtn').click();
  assert.equal(old.doc.getElementById('settingFocusDim').value, 'paragraph');
  await appDom.closeApp(old.dom);
});

test('a writer who chose keeps the choice, Nothing included (FW-07 B)', async function () {
  var sentence = await open(LONG, { focusDim: 'sentence', chrome: 'minimal' });
  assert.equal(state(sentence).settings.focusDim, 'sentence');
  await appDom.closeApp(sentence.dom);

  var ctx = await open(LONG, { chrome: 'minimal' });
  choose(ctx, 'settingFocusDim', 'off');
  assert.equal(html(ctx).getAttribute('data-focus-dim'), null);
  assert.equal(stored(ctx).focusDim, 'off');
  assert.equal(stored(ctx).focusDimChosen, true);
  var kept = stored(ctx);
  await appDom.closeApp(ctx.dom);

  var again = await open(LONG, kept);
  assert.equal(state(again).settings.focusDim, 'off');
  assert.equal(html(again).getAttribute('data-focus-dim'), null);
  await appDom.closeApp(again.dom);
});

// FW-08 -----------------------------------------------------------------------------------------

test('Settings › Appearance has "Line length": narrow, medium (the default) and wide (FW-08)', async function () {
  var ctx = await open();
  var select = $(ctx, 'settingLineLength');
  assert.ok($(ctx, 'settingsPanel-appearance').contains(select));
  assert.equal(ctx.doc.querySelector('label[for="settingLineLength"]').textContent, 'Line length');
  assert.deepEqual(Array.prototype.map.call(select.options, function (o) { return [o.value, o.textContent]; }),
    [['narrow', 'Narrow (about 62 characters)'], ['medium', 'Medium (about 70)'], ['wide', 'Wide (about 80)']]);
  $(ctx, 'settingsBtn').click();
  assert.equal(select.value, 'medium');
  assert.equal(html(ctx).getAttribute('data-measure'), 'medium');
  await appDom.closeApp(ctx.dom);
});

test('the chosen length is on the page at once, stored, and there on the next launch (FW-08)', async function () {
  var ctx = await open();
  choose(ctx, 'settingLineLength', 'narrow');
  assert.equal(html(ctx).getAttribute('data-measure'), 'narrow');
  assert.equal(stored(ctx).lineLength, 'narrow');
  choose(ctx, 'settingLineLength', 'wide');
  assert.equal(html(ctx).getAttribute('data-measure'), 'wide');
  await appDom.closeApp(ctx.dom);

  var again = await open(LONG, { lineLength: 'wide' });
  assert.equal(html(again).getAttribute('data-measure'), 'wide');
  again.doc.getElementById('settingsBtn').click();
  assert.equal(again.doc.getElementById('settingLineLength').value, 'wide');
  await appDom.closeApp(again.dom);

  var odd = await open(LONG, { lineLength: 'vast' });
  assert.equal(html(odd).getAttribute('data-measure'), 'medium', 'a length that is none of the three is medium');
  await appDom.closeApp(odd.dom);
});

// FW-16 -----------------------------------------------------------------------------------------

/** Before the page parses: the caret's line ends at `bottom` in an 800 px window. */
function caretLineAt(bottom) {
  return function (win) {
    win.Range.prototype.getClientRects = function () { return [{ top: bottom - 20, bottom: bottom }]; };
    Object.defineProperty(win, 'innerHeight', { value: 800, configurable: true });
  };
}

/** A page 6000 px long in an 800 px window, scrolled to 1000; the scrolls asked for are recorded. */
function scrollable(ctx) {
  var scrolls = [];
  var scroller = $(ctx, 'pageContainer');
  Object.defineProperty(scroller, 'scrollHeight', { value: 6000 });
  Object.defineProperty(scroller, 'clientHeight', { value: 800 });
  scroller.scrollTop = 1000;
  scroller.scrollTo = function (to) { scrolls.push(to.top); scrolls.how = to.behavior; };
  return scrolls;
}

test('typing at the end, a line in the bottom two-fifths of the window is lifted out of it (FW-16)', async function () {
  var ctx = await open(LONG, null, { beforeParse: caretLineAt(760) });
  var scrolls = scrollable(ctx);
  type(ctx, 'a');
  // The band starts at 480 of 800: the line ending at 760 is lifted by 280.
  assert.deepEqual(Array.from(scrolls), [1280]);
  assert.equal(scrolls.how, 'smooth');
  editables(ctx)[editables(ctx).length - 1].dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
  assert.deepEqual(Array.from(scrolls), [1280, 1280], 'Enter\'s new line too');
  state(ctx).lastPointerType = 'touch';
  type(ctx, 'b');
  assert.equal(scrolls.how, 'auto', 'by touch at once: the keyboard\'s own scroll would cut a smooth one short');
  await appDom.closeApp(ctx.dom);
});

test('a line above the band is left alone, and so is typing in the middle of a draft (FW-16)', async function () {
  var above = await open(LONG, null, { beforeParse: caretLineAt(400) });
  var none = scrollable(above);
  type(above, 'a');
  assert.deepEqual(Array.from(none), []);
  await appDom.closeApp(above.dom);

  var middle = await open(LONG, null, { beforeParse: caretLineAt(760) });
  var scrolls = scrollable(middle);
  type(middle, 'a', 1);
  assert.deepEqual(Array.from(scrolls), [], 'the last block is paragraph 2');
  await appDom.closeApp(middle.dom);
});

test('typewriter scrolling holds the line its own way: the room does not fight it (FW-16)', async function () {
  var ctx = await open(LONG, { chrome: 'minimal' }, { beforeParse: caretLineAt(760) });
  var scrolls = scrollable(ctx);
  type(ctx, 'a');
  // Typewriter: the line's middle (750) to two-fifths of 800 (320): one scroll, to 1430.
  assert.deepEqual(Array.from(scrolls), [1430]);
  choose(ctx, 'settingTypewriter', false);
  type(ctx, 'a');
  assert.deepEqual(Array.from(scrolls), [1430, 1280], 'with it off, focus mode keeps the room as the page does');
  await appDom.closeApp(ctx.dom);
});

// FW-09 -----------------------------------------------------------------------------------------

test('the foot of a draft says nothing until there is something to read back (FW-09)', async function () {
  var ctx = await open(SHORT);
  assert.equal(shown(ctx, 'pageFoot'), false);
  await appDom.closeApp(ctx.dom);
});

test('then it says the length, the reading time and the ways to read it back (FW-09)', async function () {
  var ctx = await open();
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(shown(ctx, 'pageFoot'), true);
  assert.equal($(ctx, 'pageFoot').getAttribute('role'), 'group');
  assert.equal($(ctx, 'pageFoot').getAttribute('aria-label'), 'Read it back');
  assert.equal($(ctx, 'pageFootCount').textContent, stats.activeWords + ' words · 1 minute to read');
  assert.equal($(ctx, 'pageFootLead').textContent, 'Read it back:');
  assert.deepEqual(Array.prototype.map.call(ctx.doc.querySelectorAll('#pageFoot button'), function (b) { return b.textContent; }),
    ['Review', 'Read aloud', 'Outline']);
  var found = state(ctx).labReport ? ctx.doc.getElementById('labBadge').textContent : '0';
  assert.equal($(ctx, 'pageFootFindings').textContent, found === '0' ? '' : found + (found === '1' ? ' thing' : ' things') + ' worth a look');
  assert.equal($(ctx, 'pageFootReviewBtn').getAttribute('aria-describedby'), 'pageFootFindings');
  await appDom.closeApp(ctx.dom);
});

test('the foot counts on a pause, not at each key (FW-09, F3)', async function () {
  var ctx = await open();
  var before = $(ctx, 'pageFootCount').textContent;
  type(ctx, ' one more word here');
  assert.equal($(ctx, 'pageFootCount').textContent, before, 'not while typing');
  await settle(ctx.win.WriteOnTypingPause.WAIT_MS + 80);
  assert.notEqual($(ctx, 'pageFootCount').textContent, before);
  await appDom.closeApp(ctx.dom);
});

test('Review at the foot is one move: the marks and the Lab beside the page (FW-09)', async function () {
  var ctx = await open();
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(shown(ctx, 'labDrawer'), false);
  $(ctx, 'pageFootReviewBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review');
  assert.equal(shown(ctx, 'labDrawer'), true);
  assert.equal(stored(ctx).viewMode, 'review');
  $(ctx, 'closeLabBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review', 'the Lab\'s × closes the Lab only');
  $(ctx, 'pageFootReviewBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), true, 'Review again opens it again');
  await appDom.closeApp(ctx.dom);
});

test('the view switch does the same: Review opens the Lab, Write and Edits close it (FW-09)', async function () {
  var ctx = await open();
  function radio(mode) { return ctx.doc.querySelector('#viewModeSwitch [data-mode="' + mode + '"]'); }
  radio('review').click();
  assert.equal(shown(ctx, 'labDrawer'), true);
  radio('write').click();
  assert.equal(shown(ctx, 'labDrawer'), false);
  assert.equal(ctx.App.getViewMode(), 'write');
  ctx.doc.querySelector('#mobileViewModeSwitch [data-mode="review"]').click();
  assert.equal(shown(ctx, 'labDrawer'), true, 'More\'s switch too');
  radio('edits').click();
  assert.equal(shown(ctx, 'labDrawer'), false);
  await appDom.closeApp(ctx.dom);
});

test('the Lab has "Back to writing": Write, the Lab closed, the caret where it was (FW-09)', async function () {
  var ctx = await open();
  var para = editables(ctx)[1];
  caretAtEnd(ctx, para);
  var back = $(ctx, 'labBackBtn');
  assert.ok($(ctx, 'labDrawer').contains(back));
  assert.equal(back.textContent, '← Back to writing');
  assert.equal(back.getAttribute('aria-label'), 'Back to writing');
  $(ctx, 'pageFootReviewBtn').focus();
  $(ctx, 'pageFootReviewBtn').click();
  back.focus();
  back.click();
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(shown(ctx, 'labDrawer'), false);
  assert.equal(ctx.doc.activeElement, editables(ctx)[1]);
  await appDom.closeApp(ctx.dom);
});

test('opened by its own button the Lab still shows Review, and "Back to writing" leaves both (FW-09)', async function () {
  var ctx = await open();
  $(ctx, 'labToggleBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review');
  $(ctx, 'labBackBtn').click();
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(shown(ctx, 'labDrawer'), false);
  await appDom.closeApp(ctx.dom);
});

test('in focus mode choosing Review shows the marks and opens nothing: the page alone (FW-09, FW-07)', async function () {
  var ctx = await open(LONG, { chrome: 'minimal' });
  $(ctx, 'minMarksBtn').click();
  $(ctx, 'minMarksBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review');
  assert.equal(shown(ctx, 'labDrawer'), false);
  await appDom.closeApp(ctx.dom);
});

test('Read aloud and Outline at the foot are the Tools menu\'s own (FW-09)', async function () {
  var ctx = await open();
  var pressed = [];
  ['earPassBtn', 'spineViewBtn'].forEach(function (id) {
    $(ctx, id).addEventListener('click', function (ev) { ev.stopImmediatePropagation(); pressed.push(id); }, true);
  });
  $(ctx, 'pageFootAloudBtn').click();
  $(ctx, 'pageFootOutlineBtn').click();
  assert.deepEqual(pressed, ['earPassBtn', 'spineViewBtn']);
  await appDom.closeApp(ctx.dom);
});

test('on a phone Review opens the Lab as its own button does, and a card still folds it (FW-09, F2)', async function () {
  var ctx = await open(LONG, null, { width: 390 });
  $(ctx, 'pageFootReviewBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), true);
  assert.equal(shown(ctx, 'labBackBtn'), true);
  $(ctx, 'labBackBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), false);
  assert.equal(ctx.App.getViewMode(), 'write');
  await appDom.closeApp(ctx.dom);
});
