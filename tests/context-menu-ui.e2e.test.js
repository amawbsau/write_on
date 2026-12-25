'use strict';

// The right-click menu (src/context-menu-ui.js, ADR 0037), in jsdom: the spelling section, Cut, Copy
// and Paste, where the pointer or caret puts the menu's words, and each button's hand-off.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var PLAIN = 'We have teh best heating system. Another sentence follows here.';

function draft(texts) {
  return {
    id: 'doc-a', title: 'Menu', updatedAt: 2, overflow: [],
    blocks: (texts || [PLAIN, 'A second paragraph of words.']).map(function (t, i) {
      return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 };
    })
  };
}

async function withApp(options, run) {
  var ctx = appDom.open(Object.assign({ drafts: [draft(options.texts)] }, options));
  try {
    await appDom.settle(ctx);
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function tick() { return new Promise(function (r) { setTimeout(r, 15); }); }

function editableOf(ctx, i) {
  return ctx.doc.querySelector('.wo-block[data-block-id="b' + i + '"] .wo-editable');
}

function blockText(ctx, i) {
  var block = ctx.App.getDoc().blocks[i];
  return block.variants[block.activeVariant];
}

/** Select [start, end) of the block's first text node; a caret when they are equal. */
function select(ctx, i, start, end) {
  var node = editableOf(ctx, i).firstChild;
  var range = ctx.doc.createRange();
  range.setStart(node, start);
  range.setEnd(node, end === undefined ? start : end);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function rightClick(ctx, target, init) {
  var ev = new ctx.win.MouseEvent('contextmenu', Object.assign({ bubbles: true, cancelable: true, clientX: 40, clientY: 50 }, init));
  target.dispatchEvent(ev);
  return ev;
}

/** Select the word in the block and open the menu on it. */
function menuOn(ctx, i, start, end, init) {
  select(ctx, i, start, end);
  rightClick(ctx, editableOf(ctx, i), init);
}

function press(ctx, id) { byId(ctx, id).click(); }
function label(ctx, id) { return byId(ctx, id).textContent; }
function hidden(ctx, id) { return byId(ctx, id).classList.contains('wo-hidden'); }
function toasts(ctx) { return ctx.doc.body.textContent; }
function suggestions(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion')).map(function (b) { return b.textContent; });
}

var TEH = PLAIN.indexOf('teh');

/** A desktop bridge with a clipboard, a native menu and Chromium's spelling reports. */
function desktop(box) {
  return function (win) {
    win.electronAPI = {
      readClipboardText: async function () { return box.clip; },
      writeClipboardText: async function (t) { box.clip = t; },
      showNativeContextMenu: function (at) { box.native.push(at); },
      addSpellWord: function (w) { box.added.push(w); },
      onSpellcheckContext: function (fn) { box.report = fn; }
    };
  };
}
function bridge() { return { clip: '', native: [], added: [], report: null }; }

test('the spelling section suggests, keeps the word\'s punctuation and sentence capital, and replaces in one Undo', async function () {
  await withApp({ texts: ['Fine. Teh, cat sat.', 'x'] }, async function (ctx) {
    menuOn(ctx, 0, 6, 10); // "Teh,"
    assert.equal(hidden(ctx, 'ctxSpellSection'), false);
    assert.match(label(ctx, 'ctxSpellAddDictLabel'), /^Add "Teh" to Dictionary$/);
    assert.equal(suggestions(ctx)[0], 'The');
    ctx.doc.querySelector('.wo-ctx-spell-suggestion').click();
    assert.equal(blockText(ctx, 0), 'Fine. The, cat sat.');
    assert.equal(hidden(ctx, 'contextMenu'), true);
    assert.match(toasts(ctx), /Replaced with "The"/);
    ctx.App.performUndo();
    assert.equal(blockText(ctx, 0), 'Fine. Teh, cat sat.');
  });
});

test('a long misspelt word is shortened in the dictionary button; known, ghosted and many-word targets get no section', async function () {
  var long = 'antidisestablishentarianism';
  await withApp({ texts: ['A ' + long + ' word the cat.', '{~~teh~~} done'] }, async function (ctx) {
    menuOn(ctx, 0, 2, 2 + long.length);
    assert.equal(label(ctx, 'ctxSpellAddDictLabel'), 'Add "' + long.slice(0, 19) + '…" to Dictionary');
    menuOn(ctx, 0, 2 + long.length + 1, 2 + long.length + 5); // "word"
    assert.equal(hidden(ctx, 'ctxSpellSection'), true, 'spelt right');
    menuOn(ctx, 0, 0, 2 + long.length); // two words
    assert.equal(hidden(ctx, 'ctxSpellSection'), true, 'not one word');
    rightClick(ctx, editableOf(ctx, 1).querySelector('.wo-ghost'), { clientX: 0, clientY: 0 });
    assert.equal(hidden(ctx, 'ctxSpellSection'), true, 'ghosted words');
    assert.equal(label(ctx, 'ctxTokenLabel'), 'Ghosted text');
  });
});

test('with spelling off the section stays hidden', async function () {
  await withApp({ settings: { spellcheck: false } }, async function (ctx) {
    menuOn(ctx, 0, TEH, TEH + 3);
    assert.equal(hidden(ctx, 'ctxSpellSection'), true);
  });
});

test('the desktop\'s suggestions lead, arriving before or after the menu, and Add to Dictionary reaches it', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box), settings: { customDictionary: 'broken' } }, async function (ctx) {
    box.report(null); // a report with nothing in it, the menu closed
    box.report({ misspelledWord: 'teh', suggestions: ['tea', 'tea', 'teh', ''] });
    menuOn(ctx, 0, TEH, TEH + 3);
    assert.equal(suggestions(ctx)[0], 'tea');
    assert.equal(suggestions(ctx).filter(function (s) { return s === 'tea'; }).length, 1);
    assert.ok(!suggestions(ctx).includes('teh'));
    box.report({ misspelledWord: 'teh', suggestions: ['ten'] });
    assert.equal(suggestions(ctx)[0], 'ten', 'the open menu is drawn again');
    box.report({ misspelledWord: 'teh' });
    assert.ok(!suggestions(ctx).includes('ten'));
    press(ctx, 'ctxSpellAddDictBtn');
    assert.deepEqual(box.added, ['teh']);
    assert.ok(ctx.App.getState().settings.customDictionary.includes('teh'));
    assert.match(toasts(ctx), /Added "teh" to dictionary/);
  });
});

test('Ignore word, and the two spelling buttons with no word under the menu, do what they say', async function () {
  await withApp({ settings: { customDictionary: ['teh'] } }, async function (ctx) {
    press(ctx, 'ctxSpellAddDictBtn');
    press(ctx, 'ctxSpellIgnoreBtn');
    assert.deepEqual(Array.from(ctx.App.getState().settings.customDictionary), ['teh']);
    assert.deepEqual(Object.keys(ctx.App.getState().ignoredSpellWords), []);
    menuOn(ctx, 0, TEH, TEH + 3);
    ctx.App.getState().contextTarget.spellTarget = { text: 'Teh' };
    press(ctx, 'ctxSpellAddDictBtn'); // already there: not added twice
    assert.deepEqual(Array.from(ctx.App.getState().settings.customDictionary), ['teh']);
    menuOn(ctx, 0, TEH, TEH + 3);
    ctx.App.getState().contextTarget.spellTarget = { text: 'Heating' };
    press(ctx, 'ctxSpellIgnoreBtn');
    assert.equal(ctx.App.getState().ignoredSpellWords.heating, true);
    assert.match(toasts(ctx), /Ignored "Heating" for this session/);
  });
});

test('a suggestion whose paragraph or range has gone changes nothing', async function () {
  await withApp({}, async function (ctx) {
    [function (t) { t.spellTarget.blockId = 'gone'; t.blockId = 'gone'; },
      function (t) { t.spellTarget.range = null; },
      function (t) { t.spellTarget = null; }].forEach(function (spoil) {
      menuOn(ctx, 0, TEH, TEH + 3);
      var button = ctx.doc.querySelector('.wo-ctx-spell-suggestion');
      spoil(ctx.App.getState().contextTarget);
      button.click();
      assert.equal(blockText(ctx, 0), PLAIN);
    });
  });
});

test('Copy and Cut take the selection; with none they are off', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box) }, async function (ctx) {
    menuOn(ctx, 0, 3);
    assert.equal(byId(ctx, 'ctxCopyBtn').disabled, true);
    assert.equal(byId(ctx, 'ctxCutBtn').disabled, true);
    [ 'ctxCopyBtn', 'ctxCutBtn' ].forEach(function (id) {
      byId(ctx, id).disabled = false;
      press(ctx, id);
    });
    assert.equal(box.clip, '');
    menuOn(ctx, 0, 0, 2);
    press(ctx, 'ctxCopyBtn');
    await tick();
    assert.equal(box.clip, 'We');
    assert.match(toasts(ctx), /Copied selection/);
    menuOn(ctx, 0, 0, 3);
    press(ctx, 'ctxCutBtn');
    await tick();
    assert.equal(box.clip, 'We ');
    assert.equal(blockText(ctx, 0), PLAIN.slice(3));
    assert.match(toasts(ctx), /Cut selection/);
    assert.equal(ctx.App.getState().selectionState, null);
    assert.equal(hidden(ctx, 'selectionToolbar'), true);
    menuOn(ctx, 0, 0, 4);
    ctx.App.getState().contextTarget.blockId = 'gone';
    press(ctx, 'ctxCutBtn'); // the words leave the page; no paragraph to write them back to
    assert.match(toasts(ctx), /Cut selection/);
  });
});

test('Cut and Ghost on a selection across paragraphs', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box), texts: ['First one.', 'Second one.', 'Third one.'] }, async function (ctx) {
    ctx.App.getState().multiBlockSelection = { anchorBlockId: 'b0', focusBlockId: 'b1' };
    rightClick(ctx, editableOf(ctx, 0));
    assert.equal(label(ctx, 'ctxGhostLabel'), 'Ghost Selected Blocks');
    assert.equal(label(ctx, 'ctxOverflowLabel'), 'Sweep Selection to Overflow');
    press(ctx, 'ctxGhostBtn');
    assert.equal(ctx.App.getDoc().blocks[0].ghosted, true);
    assert.equal(ctx.App.getDoc().blocks[1].ghosted, true);
    ctx.App.performUndo();
    ctx.App.getState().multiBlockSelection = { anchorBlockId: 'b0', focusBlockId: 'b1' };
    rightClick(ctx, editableOf(ctx, 0));
    press(ctx, 'ctxCutBtn');
    await tick();
    assert.match(box.clip, /First one\.[\s\S]*Second one\./);
    assert.match(toasts(ctx), /Cut selected blocks/);
    assert.equal(ctx.App.getDoc().blocks.length, 1);
  });
});

test('Paste goes over the selection, at the caret, or at the paragraph\'s end', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box), texts: ['Alpha beta.', 'Gamma'] }, async function (ctx) {
    box.clip = 'two\r\nlines';
    menuOn(ctx, 0, 0, 5);
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.equal(blockText(ctx, 0), 'two lines beta.');
    assert.match(toasts(ctx), /Pasted/);
    box.clip = 'X';
    menuOn(ctx, 0, 0);
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.equal(blockText(ctx, 0), 'Xtwo lines beta.');
    // The caret's place has left the page: the words go at the end, as typed.
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.caretRange = ctx.doc.createRange();
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.equal(blockText(ctx, 1), 'GammaX');
    // No caret at all: a space between.
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.caretRange = null;
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.equal(blockText(ctx, 1), 'GammaX X');
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.blockId = 'gone';
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.equal(blockText(ctx, 1), 'GammaX X');
    box.clip = '';
    menuOn(ctx, 1, 0);
    press(ctx, 'ctxPasteBtn');
    await tick();
    assert.match(toasts(ctx), /Clipboard empty or unavailable/);
  });
});

test('the pointer chooses the word, by either of the browser\'s two ways of finding a caret', async function () {
  await withApp({}, async function (ctx) {
    var at = TEH + 1;
    function caretAt(node, offset) {
      var r = ctx.doc.createRange();
      r.setStart(node, offset);
      r.collapse(true);
      return r;
    }
    ctx.doc.caretRangeFromPoint = function () { return caretAt(editableOf(ctx, 0).firstChild, at); };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(label(ctx, 'ctxAddAltLabel'), '+ Take on "teh"');
    assert.equal(ctx.App.getState().contextTarget.blockId, 'b0');
    // A point on an element, not text: the caret but no word.
    ctx.win.getSelection().removeAllRanges();
    ctx.doc.caretRangeFromPoint = function () { return caretAt(editableOf(ctx, 1), 0); };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(label(ctx, 'ctxAddAltLabel'), '+ Paragraph take');
    // Outside any paragraph.
    ctx.doc.caretRangeFromPoint = function () { return caretAt(ctx.doc.body, 0); };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(ctx.App.getState().contextTarget.caretRange, null);
    ctx.doc.caretRangeFromPoint = function () { return null; };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(ctx.App.getState().contextTarget.caretRange, null);
    ctx.doc.caretRangeFromPoint = function () { throw new Error('no layout'); };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(ctx.App.getState().contextTarget.caretRange, null);
    delete ctx.doc.caretRangeFromPoint;
    ctx.doc.caretPositionFromPoint = function () { return { offsetNode: editableOf(ctx, 0).firstChild, offset: at }; };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(label(ctx, 'ctxAddAltLabel'), '+ Take on "teh"');
    ctx.doc.caretPositionFromPoint = function () { return null; };
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(label(ctx, 'ctxAddAltLabel'), '+ Paragraph take');
  });
});

test('where the menu opens: the pointer\'s place, kept on screen, and not in Source view', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box) }, async function (ctx) {
    rightClick(ctx, editableOf(ctx, 0), { clientX: 5000, clientY: 5000 });
    var menu = byId(ctx, 'contextMenu');
    assert.equal(menu.style.left, (ctx.win.innerWidth - 288 - 8) + 'px');
    assert.equal(menu.style.top, (ctx.win.innerHeight - 420 - 8) + 'px');
    // Shift asks for the desktop's own menu.
    var ev = rightClick(ctx, editableOf(ctx, 0), { shiftKey: true, clientX: 7, clientY: 9 });
    assert.equal(ev.defaultPrevented, true);
    assert.equal(box.native.length, 1);
    assert.equal(box.native[0].x, 7);
    // On the page but outside any paragraph: the active one, or the first.
    rightClick(ctx, byId(ctx, 'pageView'), { clientX: 0, clientY: 0 });
    assert.equal(ctx.App.getState().contextTarget.blockId, 'b0');
    ctx.App.getState().activeBlockId = null;
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, byId(ctx, 'pageView'), { clientX: 0, clientY: 0 });
    assert.equal(ctx.App.getState().contextTarget.blockId, 'b0');
    ctx.App.toggleSourceMode();
    var inSource = rightClick(ctx, byId(ctx, 'pageView'));
    assert.equal(inSource.defaultPrevented, false);
  });
});

test('a long press on a touch screen shows the selection toolbar, not the menu', async function () {
  await withApp({}, async function (ctx) {
    ctx.App.getState().lastPointerType = 'touch';
    var ev = rightClick(ctx, editableOf(ctx, 0));
    await tick();
    assert.equal(ev.defaultPrevented, true);
    assert.equal(hidden(ctx, 'contextMenu'), true);
  });
});

test('a take\'s own actions reach the takes', async function () {
  var two = 'Say {one || two || >three} now.';
  function onTake(ctx) { rightClick(ctx, editableOf(ctx, 0).querySelector('.wo-alt'), { clientX: 0, clientY: 0 }); }
  await withApp({ texts: [two, 'x'] }, async function (ctx) {
    onTake(ctx);
    assert.equal(label(ctx, 'ctxTokenLabel'), 'Take');
    assert.equal(hidden(ctx, 'ctxTextSection'), true);
    press(ctx, 'ctxFlipAltBtn');
    assert.equal(blockText(ctx, 0), 'Say {one || two || three} now.', 'from the last take round to the first');
    ['ctxEditAltBtn', 'ctxAddAltBtn', 'ctxSuggestBtn', 'ctxBlindAltBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'].forEach(function (id) {
      onTake(ctx);
      press(ctx, id);
      assert.equal(hidden(ctx, 'contextMenu'), true, id);
      ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    onTake(ctx);
    press(ctx, 'ctxStashUnusedBtn');
    assert.equal(blockText(ctx, 0), 'Say one now.');
    assert.equal(ctx.App.getDoc().overflow.length > 0, true);
    ctx.App.performUndo();
    onTake(ctx);
    press(ctx, 'ctxSettleAltBtn');
    assert.equal(blockText(ctx, 0), 'Say one now.');
    // With no take under the menu the same buttons do nothing.
    menuOn(ctx, 0, 0, 3);
    ['ctxEditAltBtn', 'ctxFlipAltBtn', 'ctxSettleAltBtn', 'ctxBlindAltBtn'].forEach(function (id) { press(ctx, id); });
    assert.equal(blockText(ctx, 0), 'Say one now.');
  });
});

test('ghosted words\' own actions', async function () {
  await withApp({ texts: ['Keep {~~this~~} word.', 'x'] }, async function (ctx) {
    function onGhost() { rightClick(ctx, editableOf(ctx, 0).querySelector('.wo-ghost'), { clientX: 0, clientY: 0 }); }
    onGhost();
    press(ctx, 'ctxRestoreGhostBtn');
    assert.equal(blockText(ctx, 0), 'Keep this word.');
    ctx.App.performUndo();
    onGhost();
    press(ctx, 'ctxGhostToOverflowBtn');
    assert.equal(ctx.App.getDoc().overflow.length, 1);
    ctx.App.performUndo();
    onGhost();
    press(ctx, 'ctxDeleteGhostBtn');
    assert.doesNotMatch(blockText(ctx, 0), /this/);
    menuOn(ctx, 0, 0, 2);
    var before = blockText(ctx, 0);
    ['ctxRestoreGhostBtn', 'ctxGhostToOverflowBtn', 'ctxDeleteGhostBtn'].forEach(function (id) { press(ctx, id); });
    assert.equal(blockText(ctx, 0), before);
  });
});

test('take, suggest, ghost, Overflow, strike and equation act on the selection, the word or the paragraph', async function () {
  await withApp({ texts: ['Alpha beta gamma.', 'Delta words.'] }, async function (ctx) {
    function undo() {
      ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      ctx.App.performUndo();
    }
    ['ctxAddAltBtn', 'ctxSuggestBtn'].forEach(function (id) {
      menuOn(ctx, 0, 0, 5); // a selection
      press(ctx, id);
      assert.match(blockText(ctx, 0), /\{.*Alpha/);
      undo();
      menuOn(ctx, 0, 7, undefined, { clientX: 0, clientY: 0 }); // the caret's word
      press(ctx, id);
      assert.match(blockText(ctx, 0), /\{.*beta/);
      undo();
      ctx.win.getSelection().removeAllRanges(); // the paragraph
      rightClick(ctx, editableOf(ctx, 0), { clientX: 0, clientY: 0 });
      press(ctx, id);
      assert.equal(hidden(ctx, 'altPopover'), false);
      undo();
    });
    menuOn(ctx, 0, 0, 5);
    assert.equal(label(ctx, 'ctxGhostLabel'), 'Ghost Selection');
    press(ctx, 'ctxGhostBtn');
    assert.equal(blockText(ctx, 0), '{~~Alpha~~} beta gamma.');
    undo();
    menuOn(ctx, 0, 0, 6);
    press(ctx, 'ctxOverflowBtn');
    assert.equal(ctx.App.getDoc().overflow.length, 1);
    undo();
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, editableOf(ctx, 1), { clientX: 0, clientY: 0 });
    press(ctx, 'ctxOverflowBtn');
    assert.equal(ctx.App.getDoc().overflow.length, 1);
    undo();
    rightClick(ctx, editableOf(ctx, 1), { clientX: 0, clientY: 0 });
    press(ctx, 'ctxGhostBtn');
    assert.equal(ctx.App.getDoc().blocks[1].ghosted, true);
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, editableOf(ctx, 1), { clientX: 0, clientY: 0 });
    assert.equal(label(ctx, 'ctxGhostLabel'), 'Restore paragraph');
    undo();
    menuOn(ctx, 0, 0, 5);
    press(ctx, 'ctxStrikeBtn');
    assert.match(blockText(ctx, 0), /~~Alpha~~/);
    undo();
    menuOn(ctx, 0, 0, 5);
    press(ctx, 'ctxInsertMathBtn');
    assert.match(blockText(ctx, 0), /\$Alpha\$/);
    undo();
  });
});

test('with no target left, each button only closes the menu', async function () {
  await withApp({}, async function (ctx) {
    ['ctxEditAltBtn', 'ctxFlipAltBtn', 'ctxSettleAltBtn', 'ctxBlindAltBtn', 'ctxRestoreGhostBtn', 'ctxGhostToOverflowBtn',
      'ctxDeleteGhostBtn', 'ctxAddAltBtn', 'ctxSuggestBtn', 'ctxGhostBtn', 'ctxOverflowBtn', 'ctxStrikeBtn', 'ctxCopyBtn',
      'ctxCutBtn', 'ctxPasteBtn'].forEach(function (id) {
      ctx.App.getState().contextTarget = null;
      byId(ctx, id).disabled = false;
      press(ctx, id);
      assert.equal(blockText(ctx, 0), PLAIN, id);
    });
    var down = new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true });
    byId(ctx, 'contextMenu').dispatchEvent(down);
    assert.equal(down.defaultPrevented, true, 'the selection is kept');
    press(ctx, 'menuFullScreen');
    press(ctx, 'settingFullScreenBtn');
  });
});

test('the menu holds up with a keyboard\'s event, an empty draft and missing settings', async function () {
  await withApp({}, async function (ctx) {
    var state = ctx.App.getState();
    // A keyboard's context-menu event has no pointer.
    select(ctx, 0, TEH + 1);
    editableOf(ctx, 0).firstChild.dispatchEvent(new ctx.win.Event('contextmenu', { bubbles: true, cancelable: true }));
    assert.equal(state.contextTarget.x, 120);
    assert.equal(state.contextTarget.y, 120);
    assert.equal(label(ctx, 'ctxAddAltLabel'), '+ Take on "teh"');
    press(ctx, 'ctxStrikeBtn');
    assert.match(blockText(ctx, 0), /~~teh~~/);
    ctx.App.performUndo();
    select(ctx, 0, TEH + 1);
    rightClick(ctx, editableOf(ctx, 0), { clientX: 0, clientY: 0 });
    press(ctx, 'ctxInsertMathBtn');
    assert.match(blockText(ctx, 0), /\$teh\$/);
    ctx.App.performUndo();
    state.contextTarget = null;
    press(ctx, 'ctxInsertMathBtn'); // nothing to act on: the active paragraph's caret
    ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // Settings and the ignored list not there yet.
    state.settings.customDictionary = undefined;
    state.ignoredSpellWords = null;
    menuOn(ctx, 1, 2, 8); // "second"
    assert.equal(hidden(ctx, 'ctxSpellSection'), true);
    menuOn(ctx, 1, 2, 8);
    state.contextTarget.spellTarget = { text: 'Second' };
    press(ctx, 'ctxSpellAddDictBtn');
    assert.deepEqual(Array.from(state.settings.customDictionary), ['second']);
    // A report that names the word as `word`, and a target that kept no paragraph of its own.
    state.ignoredSpellWords = {};
    ctx.App.getState().pendingElectronSpell = { word: 'second', suggestions: ['third'], at: Date.now() };
    menuOn(ctx, 1, 2, 8);
    state.contextTarget.spellTarget.blockId = '';
    ctx.doc.querySelector('.wo-ctx-spell-suggestion').click();
    assert.equal(blockText(ctx, 1), 'A third paragraph of words.');
    ctx.App.getDoc().blocks = [];
    var ev = rightClick(ctx, byId(ctx, 'pageView'));
    assert.equal(ev.defaultPrevented, true);
    assert.equal(hidden(ctx, 'contextMenu'), true);
  });
});

test('paste into an empty paragraph, a browser with no checker, and a page whose selection will not move', async function () {
  var box = bridge();
  box.clip = 'new';
  await withApp({ beforeParse: desktop(box), texts: ['', PLAIN] }, async function (ctx) {
    var state = ctx.App.getState();
    async function pasteWith(spoil) {
      rightClick(ctx, ctx.doc.querySelector('.wo-block[data-block-id="b0"]'), { clientX: 0, clientY: 0 });
      spoil(state.contextTarget);
      press(ctx, 'ctxPasteBtn');
      await tick();
    }
    ctx.win.getSelection().removeAllRanges();
    await pasteWith(function (t) { t.caretRange = ctx.doc.createRange(); });
    assert.equal(blockText(ctx, 0), 'new');
    ctx.App.getDoc().blocks[0].variants[0] = '';
    await pasteWith(function (t) { t.caretRange = null; });
    assert.equal(blockText(ctx, 0), 'new');
    delete ctx.win.WriteOnSpellcheck;
    menuOn(ctx, 1, TEH, TEH + 3);
    assert.equal(hidden(ctx, 'ctxSpellSection'), true);
    var sel = ctx.win.getSelection();
    sel.removeAllRanges();
    var addRange = sel.addRange;
    sel.addRange = function () { throw new Error('refused'); };
    ctx.doc.caretRangeFromPoint = function () {
      var r = ctx.doc.createRange();
      r.setStart(editableOf(ctx, 1).firstChild, TEH);
      r.collapse(true);
      return r;
    };
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(state.contextTarget.wordInfo, null);
    sel.addRange = addRange;
    byId(ctx, 'ctxSpellSuggestionsList').remove();
    rightClick(ctx, editableOf(ctx, 1));
    assert.equal(hidden(ctx, 'contextMenu'), false);
  });
});
