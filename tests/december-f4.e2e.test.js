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

// A page is slow to open in jsdom, so the tests of a card share one, each leaving it as it found it
// (Write, the Lab closed, the bar lit, the first draft shown). The Checks job has 30 minutes.
var pages = {};
async function page(name, md, settings, more) {
  if (!pages[name]) pages[name] = await open(md, settings, more);
  var ctx = pages[name];
  ctx.at += 60000;
  return ctx;
}

test.after(async function () {
  for (var name of Object.keys(pages)) await appDom.closeApp(pages[name].dom);
});

/** Another draft shown in the page: `md` as the open draft. */
function show(ctx, md) {
  var next = ctx.Core.parseWorkingMarkdown(md, { title: 'Shown' });
  state(ctx).docs.unshift(next);
  ctx.App.switchDraft(next.id);
  return next;
}

/** Back to the page's first draft, in Write, with nothing open and the bar lit. */
function reset(ctx) {
  var docs = state(ctx).docs;
  ctx.App.switchDraft(docs[docs.length - 1].id);
  ctx.App.setViewMode('write', true);
  if (state(ctx).settings.chrome === 'minimal') ctx.App.toggleMinimalChrome(false);
  mouseTo(ctx, ctx.at % 997, 5);
  ctx.doc.getElementById('toastContainer').textContent = '';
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
  var ctx = await page('a');
  assert.equal($(ctx, 'addParagraphBtn'), null);
  assert.equal(ctx.doc.querySelector('.wo-hint-inline'), null);
  assert.doesNotMatch($(ctx, 'pageView').textContent, /Add paragraph|Select text for/);
  assert.ok($(ctx, 'starterBtn'), 'the Starter keeps its button there, when it is on');
});

test('a click on the empty page under the text puts the caret at the end of the last paragraph (FW-05)', async function () {
  var ctx = await page('a');
  var before = types(ctx);
  ['pageView', 'pageContainer', 'pageFootArea'].forEach(function (id) {
    ctx.doc.body.focus();
    clickUnderTheText(ctx, id);
    var list = editables(ctx);
    assert.equal(ctx.doc.activeElement, list[list.length - 1], id);
  });
  assert.deepEqual(types(ctx), before, 'no paragraph is added to a draft that ends in one');
});

test('a click on the text itself, or above the last block, is left alone (FW-05)', async function () {
  var ctx = await page('a');
  var last = ctx.doc.querySelector('#editorContainer').lastElementChild;
  last.getBoundingClientRect = function () { return { top: 400, bottom: 600 }; };
  ctx.doc.activeElement.blur();
  clickUnderTheText(ctx, 'pageView'); // at 500: beside the last block, not under it
  editables(ctx)[0].dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, clientY: 900 }));
  $(ctx, 'starterBtn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, clientY: 900 }));
  assert.equal(ctx.doc.activeElement, ctx.doc.body);
  delete last.getBoundingClientRect;
});

test('after a table, a rule or a figure the click makes the paragraph to type in (FW-05)', async function () {
  var ctx = await page('a');
  var endings = {
    table: '| Boat | Tons |\n| --- | --- |\n| Ann | 12 |\n',
    hr: '---\n',
    p: '![The quay](https://example.test/quay.png)\n'
  };
  Object.keys(endings).forEach(function (kind) {
    show(ctx, '# Harbour\n\nThe boats came in late.\n\n' + endings[kind]);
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
  });
  reset(ctx);
});

test('Down at the end of a draft that closes on a rule makes a paragraph after it (FW-05)', async function () {
  var ctx = await page('a');
  show(ctx, '# Harbour\n\nThe boats came in late.\n\n---\n');
  var para = editables(ctx)[1];
  caretAtEnd(ctx, para);
  var ev = key(ctx, para, 'ArrowDown');
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(types(ctx), ['h1', 'p', 'hr', 'p']);
  assert.equal(ctx.doc.activeElement, editables(ctx)[2]);
  reset(ctx);
});

test('in Skim view the page is not the draft\'s text: a click under it types nothing (FW-05)', async function () {
  var ctx = await page('a');
  show(ctx, '# Harbour\n\nThe boats came in late.\n\n---\n');
  choose(ctx, 'settingSkimView', true);
  ctx.App.setViewMode('skim');
  clickUnderTheText(ctx, 'pageView');
  assert.deepEqual(types(ctx), ['h1', 'p', 'hr']);
  choose(ctx, 'settingSkimView', false);
  reset(ctx);
});

// FW-06 -----------------------------------------------------------------------------------------

test('the bar rests after two seconds of typing, not before (FW-06)', async function () {
  var ctx = await page('b');
  type(ctx, 'a');
  assert.equal(resting(ctx), false, 'one key rests nothing');
  typeFor(ctx, 1500);
  assert.equal(resting(ctx), false, 'nor does a second and a half');
  typeFor(ctx, 500);
  assert.equal(resting(ctx), true, 'the run is now past its two seconds');
  assert.equal(ctx.doc.querySelector('.wo-topbar button[tabindex="-1"]:not([role="radio"])'), null, 'nothing leaves the Tab order');
  reset(ctx);
});

test('the mouse brings it back at once; the page shifting under a still mouse does not (FW-06)', async function () {
  var ctx = await page('b');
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
});

test('Esc and the palette\'s key bring it back; so does the focus moving into the bar (FW-06)', async function () {
  var ctx = await page('b');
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
  reset(ctx);
});

test('a tap outside the text brings it back; a tap in the text leaves it resting (FW-06, by touch)', async function () {
  var ctx = await page('b');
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
});

// F4's leftover, done in F6: a mouse left over a control the resting bar has faded presses it with
// no move first. That press only brings the bar back, as a tap does.
test('a press on a control the resting bar hides brings the bar back and presses nothing; what still shows is pressed', async function () {
  var ctx = await page('b');
  function pressAndClick(target) {
    press(ctx, target);
    var click = new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true });
    target.dispatchEvent(click);
    return click.defaultPrevented;
  }
  typeFor(ctx, 2400);
  assert.equal(pressAndClick($(ctx, 'draftsMenuBtn')), true, 'the click is swallowed');
  assert.equal(resting(ctx), false, 'and the bar is back');
  assert.equal(shown(ctx, 'draftsSidebar'), false, 'the Library did not open under a faded button');
  assert.equal(pressAndClick($(ctx, 'draftsMenuBtn')), false, 'on the lit bar a click is a click');
  assert.equal(shown(ctx, 'draftsSidebar'), true);
  $(ctx, 'draftsMenuBtn').click();
  typeFor(ctx, 2400);
  assert.equal(pressAndClick($(ctx, 'docTitleInput')), false, 'the dimmed title still shows: its click is its own');
  typeFor(ctx, 2400);
  assert.equal(pressAndClick($(ctx, 'minWinControls')), false, 'and so do the window\'s controls');
  typeFor(ctx, 2400);
  press(ctx, $(ctx, 'draftsMenuBtn'));
  press(ctx, $(ctx, 'pageContainer'));
  $(ctx, 'draftsMenuBtn').click();
  assert.equal(shown(ctx, 'draftsSidebar'), true, 'a press that ended elsewhere swallows no later click');
  $(ctx, 'draftsMenuBtn').click();
  reset(ctx);
});

test('a pause brings it back, and the next run of typing has to last its two seconds again (FW-06)', async function () {
  var ctx = await page('b');
  var was = ctx.win.WriteOnQuietPage.WAKE_AFTER_MS;
  ctx.win.WriteOnQuietPage.WAKE_AFTER_MS = 40;
  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  await settle(90);
  assert.equal(resting(ctx), false);
  typeFor(ctx, 1000);
  assert.equal(resting(ctx), false);
  await settle(90);
  ctx.win.WriteOnQuietPage.WAKE_AFTER_MS = was;
});

test('typing in the title, or in a box that is not the page, rests nothing (FW-06)', async function () {
  var ctx = await page('b');
  for (var i = 0; i < 3; i += 1) {
    $(ctx, 'docTitleInput').dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true }));
    ctx.at += 1500;
  }
  assert.equal(resting(ctx), false);
});

test('Settings › Writing has the switch, on; off, the bar never rests, and it is stored (FW-06)', async function () {
  var ctx = await page('b');
  var sw = $(ctx, 'settingRestBar');
  assert.ok($(ctx, 'settingsPanel-writing').contains(sw));
  assert.equal(sw.getAttribute('role'), 'switch');
  assert.equal(ctx.doc.querySelector('label[for="settingRestBar"]').textContent, 'Rest the toolbar while typing');
  $(ctx, 'settingsBtn').click();
  assert.equal(sw.checked, true);
  assert.equal(state(ctx).settings.restBar, true);
  key(ctx, ctx.doc.body, 'Escape');

  typeFor(ctx, 2400);
  assert.equal(resting(ctx), true);
  choose(ctx, 'settingRestBar', false);
  assert.equal(resting(ctx), false, 'turning it off brings the bar back');
  assert.equal(stored(ctx).restBar, false);
  typeFor(ctx, 3000);
  assert.equal(resting(ctx), false);
  choose(ctx, 'settingRestBar', true);
  assert.equal(stored(ctx).restBar, true);
});

// FW-07 -----------------------------------------------------------------------------------------

test('focus mode opens with no notice over the text; leaving still says the toolbar is back (FW-07)', async function () {
  var ctx = await page('b');
  reset(ctx);
  ctx.App.toggleMinimalChrome(true);
  assert.deepEqual(toasts(ctx), []);
  assert.equal(shown(ctx, 'minExpandChromeBtn'), true, '"Leave focus" is in its corner');
  ctx.App.toggleMinimalChrome(false);
  assert.deepEqual(toasts(ctx), ['Toolbar back']);
  reset(ctx);
});

test('in focus mode the first key rests the corners and the dock, whatever the switch says (FW-07)', async function () {
  var ctx = await page('b');
  choose(ctx, 'settingRestBar', false);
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
  choose(ctx, 'settingRestBar', true);
  reset(ctx);
});

test('"Dim all but" starts on the paragraph: a new install, and a stored off nobody chose (FW-07 B)', async function () {
  var fresh = appDom.open({ firstRun: true });
  await state(fresh).recoveryReady;
  assert.equal(state(fresh).settings.focusDim, 'paragraph');
  assert.equal(state(fresh).settings.focusDimChosen, false);
  assert.equal(state(fresh).settings.restBar, true);
  assert.equal(html(fresh).getAttribute('data-measure'), 'medium', 'and a new install\'s line is medium (FW-08)');
  fresh.App.toggleMinimalChrome(true);
  assert.equal(html(fresh).getAttribute('data-focus-dim'), 'paragraph');
  await appDom.closeApp(fresh.dom);

  var old = await page('old', LONG, { focusDim: 'off', chrome: 'minimal' });
  assert.equal(html(old).getAttribute('data-focus-dim'), 'paragraph', 'the off every copy stored before now');
  old.doc.getElementById('settingsBtn').click();
  assert.equal(old.doc.getElementById('settingFocusDim').value, 'paragraph');
});

test('a writer who chose keeps the choice, Nothing included; so with the switch and the line (FW-07 B, FW-06, FW-08)', async function () {
  var ctx = await page('old', LONG, { focusDim: 'off', chrome: 'minimal' });
  choose(ctx, 'settingFocusDim', 'sentence');
  assert.equal(stored(ctx).focusDim, 'sentence');
  choose(ctx, 'settingFocusDim', 'off');
  assert.equal(html(ctx).getAttribute('data-focus-dim'), null);
  assert.equal(stored(ctx).focusDim, 'off');
  assert.equal(stored(ctx).focusDimChosen, true);
  choose(ctx, 'settingRestBar', false);
  choose(ctx, 'settingLineLength', 'wide');
  var kept = stored(ctx);

  var again = await page('again', LONG, kept);
  assert.equal(state(again).settings.focusDim, 'off');
  assert.equal(html(again).getAttribute('data-focus-dim'), null, 'Nothing, chosen, is kept');
  assert.equal(html(again).getAttribute('data-measure'), 'wide');
  again.doc.getElementById('settingsBtn').click();
  assert.equal(again.doc.getElementById('settingLineLength').value, 'wide');
  assert.equal(again.doc.getElementById('settingRestBar').checked, false);
  again.App.toggleMinimalChrome(false);
  typeFor(again, 3000);
  assert.equal(resting(again), false, 'the switch, off, is kept');
});

// FW-08 -----------------------------------------------------------------------------------------

test('Settings › Appearance has "Line length": narrow, medium (the default) and wide (FW-08)', async function () {
  var ctx = await page('a');
  var select = $(ctx, 'settingLineLength');
  assert.ok($(ctx, 'settingsPanel-appearance').contains(select));
  assert.equal(ctx.doc.querySelector('label[for="settingLineLength"]').textContent, 'Line length');
  assert.deepEqual(Array.prototype.map.call(select.options, function (o) { return [o.value, o.textContent]; }),
    [['narrow', 'Narrow (about 62 characters)'], ['medium', 'Medium (about 70)'], ['wide', 'Wide (about 80)']]);
  $(ctx, 'settingsBtn').click();
  assert.equal(select.value, 'medium');
  assert.equal(html(ctx).getAttribute('data-measure'), 'medium');
  key(ctx, ctx.doc.body, 'Escape');
});

test('the chosen length is on the page at once and stored; one that is none of the three is medium (FW-08)', async function () {
  var ctx = await page('a');
  choose(ctx, 'settingLineLength', 'narrow');
  assert.equal(html(ctx).getAttribute('data-measure'), 'narrow');
  assert.equal(stored(ctx).lineLength, 'narrow');
  choose(ctx, 'settingLineLength', 'wide');
  assert.equal(html(ctx).getAttribute('data-measure'), 'wide');
  $(ctx, 'settingLineLength').value = '';
  $(ctx, 'settingLineLength').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(html(ctx).getAttribute('data-measure'), 'medium');
  assert.equal(stored(ctx).lineLength, 'medium');
});

// FW-16 -----------------------------------------------------------------------------------------

/** Before the page parses: the caret's line ends where the test says, in an 800 px window. */
function caretLine(win) {
  win.__caretBottom = 760;
  win.Range.prototype.getClientRects = function () { return [{ top: win.__caretBottom - 20, bottom: win.__caretBottom }]; };
  Object.defineProperty(win, 'innerHeight', { value: 800, configurable: true });
}

/** A page 6000 px long in an 800 px window, scrolled to 1000; the scrolls asked for are recorded, afresh for each test. */
async function scrollable() {
  var ctx = await page('room', LONG, null, { beforeParse: caretLine });
  var scroller = $(ctx, 'pageContainer');
  if (!ctx.scrolls) {
    Object.defineProperty(scroller, 'scrollHeight', { value: 6000 });
    Object.defineProperty(scroller, 'clientHeight', { value: 800 });
    scroller.scrollTo = function (to) { ctx.scrolls.push(to.top); ctx.how = to.behavior; };
  }
  scroller.scrollTop = 1000;
  ctx.scrolls = [];
  ctx.win.__caretBottom = 760;
  return ctx;
}

test('typing at the end, a line in the bottom two-fifths of the window is lifted out of it (FW-16)', async function () {
  var ctx = await scrollable();
  type(ctx, 'a');
  // The band starts at 480 of 800: the line ending at 760 is lifted by 280.
  assert.deepEqual(ctx.scrolls, [1280]);
  assert.equal(ctx.how, 'smooth');
  editables(ctx)[editables(ctx).length - 1].dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
  assert.deepEqual(ctx.scrolls, [1280, 1280], 'Enter\'s new line too');
  state(ctx).lastPointerType = 'touch';
  type(ctx, 'b');
  assert.equal(ctx.how, 'auto', 'by touch at once: the keyboard\'s own scroll would cut a smooth one short');
  state(ctx).lastPointerType = 'mouse';
});

test('a line above the band is left alone, and so is typing in the middle of a draft (FW-16)', async function () {
  var ctx = await scrollable();
  ctx.win.__caretBottom = 400;
  type(ctx, 'a');
  assert.deepEqual(ctx.scrolls, [], 'above the band');
  ctx.win.__caretBottom = 760;
  type(ctx, 'a', 1);
  assert.deepEqual(ctx.scrolls, [], 'the last block is paragraph 2');
  ctx.doc.activeElement.blur();
  ctx.win.getSelection().removeAllRanges();
  editables(ctx)[2].dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
  assert.deepEqual(ctx.scrolls, [], 'nor with no caret in the page');
});

test('typewriter scrolling holds the line its own way: the room does not fight it (FW-16)', async function () {
  var ctx = await scrollable();
  ctx.App.toggleMinimalChrome(true);
  type(ctx, 'a');
  // Typewriter: the line's middle (750) to two-fifths of 800 (320): one scroll, to 1430.
  assert.deepEqual(ctx.scrolls, [1430]);
  choose(ctx, 'settingTypewriter', false);
  type(ctx, 'a');
  assert.deepEqual(ctx.scrolls, [1430, 1280], 'with it off, focus mode keeps the room as the page does');
});

// FW-09 -----------------------------------------------------------------------------------------

test('the foot of a draft says nothing until there is something to read back (FW-09)', async function () {
  var ctx = await page('a');
  show(ctx, SHORT);
  assert.equal(shown(ctx, 'pageFoot'), false);
  reset(ctx);
  assert.equal(shown(ctx, 'pageFoot'), true);
});

test('then it says the length, the reading time and the ways to read it back (FW-09)', async function () {
  var ctx = await page('a');
  ctx.App.refreshStatsAndLabIndicators();
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(shown(ctx, 'pageFoot'), true);
  assert.equal($(ctx, 'pageFoot').getAttribute('role'), 'group');
  assert.equal($(ctx, 'pageFoot').getAttribute('aria-label'), 'Read it back');
  assert.equal($(ctx, 'pageFootCount').textContent, stats.activeWords + ' words · 1 minute to read');
  assert.equal($(ctx, 'pageFootLead').textContent, 'Read it back:');
  assert.deepEqual(Array.prototype.map.call(ctx.doc.querySelectorAll('#pageFoot button'), function (b) { return b.textContent; }),
    ['Review', 'Read aloud', 'Outline']);
  var found = $(ctx, 'labBadge').textContent;
  assert.equal($(ctx, 'pageFootFindings').textContent, found === '0' ? '' : found + (found === '1' ? ' thing' : ' things') + ' worth a look');
  assert.equal($(ctx, 'pageFootReviewBtn').getAttribute('aria-describedby'), 'pageFootFindings');
});

test('the foot counts on a pause, not at each key (FW-09, F3)', async function () {
  var ctx = await page('a');
  var before = $(ctx, 'pageFootCount').textContent;
  type(ctx, ' one more word here');
  assert.equal($(ctx, 'pageFootCount').textContent, before, 'not while typing');
  await settle(ctx.win.WriteOnTypingPause.WAIT_MS + 80);
  assert.notEqual($(ctx, 'pageFootCount').textContent, before);
  reset(ctx);
});

test('Review at the foot is one move: the marks and the Lab beside the page (FW-09)', async function () {
  var ctx = await page('a');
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
  reset(ctx);
});

test('the view switch does the same: Review opens the Lab, Write and Edits close it (FW-09)', async function () {
  var ctx = await page('a');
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
  reset(ctx);
});

test('the Lab has "Back to writing": Write, the Lab closed, the caret where it was (FW-09)', async function () {
  var ctx = await page('a');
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
});

test('opened by its own button the Lab still shows Review, and "Back to writing" leaves both (FW-09)', async function () {
  var ctx = await page('a');
  $(ctx, 'labToggleBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review');
  $(ctx, 'labBackBtn').click();
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(shown(ctx, 'labDrawer'), false);
});

test('in focus mode choosing Review shows the marks and opens nothing: the page alone (FW-09, FW-07)', async function () {
  var ctx = await page('a');
  ctx.App.toggleMinimalChrome(true);
  $(ctx, 'minMarksBtn').click();
  $(ctx, 'minMarksBtn').click();
  assert.equal(ctx.App.getViewMode(), 'review');
  assert.equal(shown(ctx, 'labDrawer'), false);
  reset(ctx);
});

test('Read aloud and Outline at the foot are the Tools menu\'s own (FW-09)', async function () {
  var ctx = await page('a');
  var pressed = [];
  function note(ev) { ev.stopImmediatePropagation(); pressed.push(ev.currentTarget.id); }
  ['earPassBtn', 'spineViewBtn'].forEach(function (id) { $(ctx, id).addEventListener('click', note, true); });
  $(ctx, 'pageFootAloudBtn').click();
  $(ctx, 'pageFootOutlineBtn').click();
  assert.deepEqual(pressed, ['earPassBtn', 'spineViewBtn']);
  ['earPassBtn', 'spineViewBtn'].forEach(function (id) { $(ctx, id).removeEventListener('click', note, true); });
});

test('on a phone Review opens the Lab as its own button does, and "Back to writing" closes it (FW-09, F2)', async function () {
  var ctx = await page('phone', LONG, null, { width: 390 });
  $(ctx, 'pageFootReviewBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), true);
  assert.equal(shown(ctx, 'labBackBtn'), true);
  $(ctx, 'labBackBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), false);
  assert.equal(ctx.App.getViewMode(), 'write');
});
