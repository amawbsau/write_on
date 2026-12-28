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

// fq-08: Chromium looks a word up, and main hears of it, only when the right-click is let go on.
test('in the desktop app a right-click goes on to the spellchecker, and the caret it moves goes back; in a browser it is the page\'s', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box) }, async function (ctx) {
    var sel = ctx.win.getSelection();
    select(ctx, 0, TEH + 1);
    assert.equal(rightClick(ctx, editableOf(ctx, 0), { clientX: 0, clientY: 0 }).defaultPrevented, false);
    assert.equal(hidden(ctx, 'contextMenu'), false, 'the page\'s own menu opens');
    select(ctx, 0, TEH, TEH + 3); // as Chromium selects the word it looked up
    box.report({ misspelledWord: 'teh', suggestions: ['tea'] });
    assert.equal(suggestions(ctx)[0], 'tea');
    assert.deepEqual([sel.toString(), sel.anchorOffset], ['', TEH + 1], 'no word is left selected for the next key to replace');

    menuOn(ctx, 0, TEH, TEH + 3); // the writer's own selection stays
    box.report({ misspelledWord: 'teh', suggestions: ['tea'] });
    assert.equal(sel.toString(), 'teh');

    select(ctx, 0, TEH + 1);
    rightClick(ctx, editableOf(ctx, 0), { clientX: 0, clientY: 0 });
    ctx.App.getState().contextTarget.caretRange = null;
    select(ctx, 0, 0, 2);
    box.report({ misspelledWord: '', suggestions: [] });
    assert.equal(sel.toString(), 'We', 'no place to go back to: left as it is');
  });
  await withApp({}, async function (ctx) {
    select(ctx, 0, 1);
    assert.equal(rightClick(ctx, editableOf(ctx, 0)).defaultPrevented, true);
  });
});

test('Shift and a right-click ask for the desktop\'s own menu once main has the word pointed at, not the last one', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box) }, async function (ctx) {
    rightClick(ctx, editableOf(ctx, 0), { shiftKey: true, clientX: 12, clientY: 34 });
    assert.deepEqual(box.native, [], 'main does not have the word yet');
    box.report({ misspelledWord: 'teh', suggestions: ['the'] });
    assert.deepEqual(JSON.parse(JSON.stringify(box.native)), [{ x: 12, y: 34 }]);
    assert.equal(hidden(ctx, 'contextMenu'), true);
    box.report({ misspelledWord: '', suggestions: [] });
    assert.equal(box.native.length, 1, 'once for each time it is asked for');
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

/** What each block of the draft is and says. */
function draftWords(ctx) {
  return Array.from(ctx.App.getDoc().blocks, function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
}

async function choosePaste(ctx) {
  press(ctx, 'ctxPasteBtn');
  await tick();
}

/** Ctrl+V: the browser's paste event at the live selection. */
function keyPaste(ctx, target, words) {
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], getData: function () { return words; } };
  target.dispatchEvent(ev);
  return ev;
}

/** The caret in the first text inside the piece, where a click or the pointer can put it. */
function caretInside(ctx, piece) {
  var node = ctx.doc.createTreeWalker(piece, ctx.win.NodeFilter.SHOW_TEXT).nextNode();
  ctx.win.getSelection().setBaseAndExtent(node || piece, node ? 1 : 0, node || piece, node ? 1 : 0);
}

function blocksSelected(ctx, from, to) {
  ctx.App.setMultiBlockSelection('b' + from, 'b' + to);
}

test('Paste goes over the selection, at the caret, or at the paragraph\'s end, and one Undo reverses it', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box), texts: ['Alpha beta.', 'Gamma'] }, async function (ctx) {
    box.clip = 'two\r\n';
    menuOn(ctx, 0, 0, 5);
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 0), 'two  beta.', 'a copied line\'s break is a space');
    assert.match(toasts(ctx), /Pasted/);
    ctx.App.performUndo();
    assert.equal(blockText(ctx, 0), 'Alpha beta.');
    box.clip = 'X';
    menuOn(ctx, 0, 0);
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 0), 'XAlpha beta.');
    // The caret's place has left the page, or there was none: the end of the paragraph, a space between.
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.caretRange = ctx.doc.createRange();
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 1), 'Gamma X');
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.caretRange = null;
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 1), 'Gamma X X');
    box.clip = '';
    menuOn(ctx, 1, 0);
    await choosePaste(ctx);
    assert.match(toasts(ctx), /Clipboard empty or unavailable/);
  });
});

test('Paste and Ctrl+V on a take, ghosted words, a note, a citation, maths or a picture put the words after it', async function () {
  var box = bridge();
  box.clip = 'new';
  var pieces = {
    'Say {one || two} now.': '.wo-alt',
    'Say {#a:one || two} and {#a:uno || dos}.': '.wo-alt',
    'Keep {~~this one~~} word.': '.wo-ghost',
    'A line^[side words] here.': '.wo-note',
    'Said [@smith2020] so.': '.wo-cite',
    'An $x^2$ sum.': '.wo-math',
    'A ![gull](https://example.com/g.png) here.': '.wo-inline-image'
  };
  var texts = Object.keys(pieces);
  await withApp({ beforeParse: desktop(box), texts: texts }, async function (ctx) {
    for (var i = 0; i < texts.length; i += 1) {
      var expected = texts[i].replace(/(\|\| two\}|~~\}|words\]|2020\]|\^2\$|png\))/, '$1new');
      assert.notEqual(expected, texts[i]);
      caretInside(ctx, editableOf(ctx, i).querySelector(pieces[texts[i]]));
      rightClick(ctx, editableOf(ctx, i).querySelector(pieces[texts[i]]), { clientX: 0, clientY: 0 });
      await choosePaste(ctx);
      assert.equal(blockText(ctx, i), expected, 'the menu');
      ctx.App.performUndo();
      assert.equal(blockText(ctx, i), texts[i], 'one Undo');
      caretInside(ctx, editableOf(ctx, i).querySelector(pieces[texts[i]]));
      assert.equal(keyPaste(ctx, editableOf(ctx, i), 'new').defaultPrevented, true);
      assert.equal(blockText(ctx, i), expected, 'Ctrl+V');
      ctx.App.performUndo();
    }
  });
});

test('Paste over a selection takes whole any take or citation it reaches into, as Ctrl+V does', async function () {
  var box = bridge();
  box.clip = 'X';
  await withApp({ beforeParse: desktop(box), texts: ['Say {one || two} now.', 'Said [@smith2020] so.'] }, async function (ctx) {
    async function both(i, selectIt, expected) {
      selectIt();
      rightClick(ctx, editableOf(ctx, i));
      await choosePaste(ctx);
      assert.equal(blockText(ctx, i), expected, 'the menu');
      ctx.App.performUndo();
      selectIt();
      keyPaste(ctx, editableOf(ctx, i), 'X');
      assert.equal(blockText(ctx, i), expected, 'Ctrl+V');
      ctx.App.performUndo();
    }
    function part() {
      var label = editableOf(ctx, 0).querySelector('.wo-alt-label');
      var words = ctx.doc.createTreeWalker(label, ctx.win.NodeFilter.SHOW_TEXT).nextNode();
      ctx.win.getSelection().setBaseAndExtent(editableOf(ctx, 0).firstChild, 0, words, 2);
    }
    function cover() {
      ctx.win.getSelection().setBaseAndExtent(editableOf(ctx, 0).firstChild, 2, editableOf(ctx, 0).lastChild, 2);
    }
    function inCitation() {
      var words = editableOf(ctx, 1).querySelector('.wo-cite-item').firstChild;
      ctx.win.getSelection().setBaseAndExtent(words, 1, words, 4);
    }
    await both(0, part, 'X now.');
    await both(0, cover, 'SaXow.');
    await both(1, inCitation, 'Said X so.');
  });
});

test('Paste in a link stays a link on both sides; an address over a selection links it; lines become blocks', async function () {
  var box = bridge();
  await withApp({ beforeParse: desktop(box), texts: ['See [the harbour](https://example.com/h) today.', 'Alpha beta.'] }, async function (ctx) {
    box.clip = 'X';
    caretInside(ctx, editableOf(ctx, 0).querySelector('a.wo-link'));
    rightClick(ctx, editableOf(ctx, 0).querySelector('a.wo-link'), { clientX: 0, clientY: 0 });
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 0), 'See [t](https://example.com/h)X[he harbour](https://example.com/h) today.');
    box.clip = 'https://example.com/a';
    menuOn(ctx, 1, 0, 5);
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 1), '[Alpha](https://example.com/a) beta.');
    ctx.App.performUndo();
    box.clip = 'one\r\n\r\n- two';
    menuOn(ctx, 1, 0, 5);
    await choosePaste(ctx);
    assert.deepEqual(draftWords(ctx).slice(1), ['p:one', 'ul:two beta.']);
    ctx.App.performUndo();
    assert.deepEqual(draftWords(ctx).slice(1), ['p:Alpha beta.']);
  });
});

test('Paste and Ctrl+V over a selection across paragraphs replace them, in one Undo', async function () {
  var box = bridge();
  var texts = ['First one.', 'Second {a || b}.', 'Third one.'];
  await withApp({ beforeParse: desktop(box), texts: texts }, async function (ctx) {
    var before = draftWords(ctx);
    async function menuPaste(words) {
      box.clip = words;
      blocksSelected(ctx, 0, 1);
      rightClick(ctx, editableOf(ctx, 0));
      await choosePaste(ctx);
    }
    function undone() {
      ctx.App.performUndo();
      assert.deepEqual(draftWords(ctx), before);
    }
    await menuPaste('New.');
    assert.deepEqual(draftWords(ctx), ['p:New.', 'p:Third one.']);
    assert.equal(ctx.App.getState().multiBlockSelection, null);
    assert.equal(ctx.App.getState().selectionState, null);
    assert.equal(ctx.doc.querySelector('.is-multi-selected'), null);
    undone();
    await menuPaste('# Head\n\n```js\na\n```');
    assert.deepEqual(draftWords(ctx), ['h1:Head', 'code:a', 'p:Third one.']);
    assert.equal(ctx.App.getDoc().blocks[1].lang, 'js');
    undone();
    blocksSelected(ctx, 1, 0);
    assert.equal(keyPaste(ctx, editableOf(ctx, 0), 'New.').defaultPrevented, true);
    assert.deepEqual(draftWords(ctx), ['p:New.', 'p:Third one.']);
    undone();
    blocksSelected(ctx, 0, 1);
    keyPaste(ctx, editableOf(ctx, 0), '');
    assert.deepEqual(draftWords(ctx), before, 'nothing copied, nothing replaced');
  });
});

test('Paste looks again after the clipboard is read: a selection that has gone, a paragraph that has gone', async function () {
  var box = bridge();
  box.clip = 'X';
  await withApp({ beforeParse: desktop(box), texts: ['First one.', 'Second one.', 'Third one.'] }, async function (ctx) {
    function said() { return (toasts(ctx).match(/Pasted/g) || []).length; }
    // The paragraph is drawn again while the clipboard is read: its words all stay, the new ones at its end.
    menuOn(ctx, 0, 0, 5);
    press(ctx, 'ctxPasteBtn');
    editableOf(ctx, 0).textContent = 'First one.';
    await tick();
    assert.equal(blockText(ctx, 0), 'First one. X');
    // The selection across paragraphs is dropped, but both are still there.
    blocksSelected(ctx, 0, 1);
    rightClick(ctx, editableOf(ctx, 0));
    press(ctx, 'ctxPasteBtn');
    ctx.App.getState().multiBlockSelection = null;
    await tick();
    assert.deepEqual(draftWords(ctx), ['p:X', 'p:Third one.']);
    ctx.App.performUndo();
    var times = said();
    var before = draftWords(ctx);
    // One of the two has gone.
    blocksSelected(ctx, 0, 1);
    rightClick(ctx, editableOf(ctx, 0));
    ctx.App.getState().contextTarget.selectionInfo.endBlockId = 'gone';
    await choosePaste(ctx);
    ctx.App.getState().multiBlockSelection = null;
    // The paragraph itself has gone.
    menuOn(ctx, 1, 0);
    ctx.App.getState().contextTarget.blockId = 'gone';
    await choosePaste(ctx);
    assert.deepEqual(draftWords(ctx), before);
    assert.equal(said(), times, 'never "Pasted" when nothing was');
    assert.match(toasts(ctx), /Nothing pasted/);
  });
});

test('Paste in a table goes in the cell with the caret; on a rule it says nothing was pasted; in code it stays code', async function () {
  var box = bridge();
  var table = '| a | b |\n|---|---|\n| one | two |';
  var kinds = draft(['Lead.', table, '---', 'aa bb']);
  ['p', 'table', 'hr', 'code'].forEach(function (type, i) { kinds.blocks[i].type = type; });
  await withApp({ beforeParse: desktop(box), drafts: [kinds] }, async function (ctx) {
    var before = draftWords(ctx);
    function block(i) { return ctx.doc.querySelector('.wo-block[data-block-id="b' + i + '"]'); }
    box.clip = 'X\nY';
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, block(1), { clientX: 0, clientY: 0 });
    await choosePaste(ctx);
    assert.deepEqual(draftWords(ctx), before, 'no caret in a cell');
    assert.match(toasts(ctx), /Nothing pasted/);
    var cell = block(1).querySelector('.wo-cell[data-r="1"][data-c="0"]');
    cell.focus();
    caretInside(ctx, cell);
    rightClick(ctx, cell, { clientX: 0, clientY: 0 });
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 1), '| a | b |\n|---|---|\n| oX Yne | two |');
    ctx.App.performUndo();
    assert.deepEqual(draftWords(ctx), before);
    ctx.win.getSelection().removeAllRanges();
    rightClick(ctx, block(2), { clientX: 0, clientY: 0 });
    await choosePaste(ctx);
    assert.deepEqual(draftWords(ctx), before, 'a rule holds no words');
    assert.match(toasts(ctx), /Nothing pasted/);
    box.clip = '# one\n\ntwo';
    menuOn(ctx, 3, 0, 2);
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 3), '# one\n\ntwo bb');
    ctx.App.performUndo();
    assert.deepEqual(draftWords(ctx), before);
  });
});

test('Ctrl+V in code puts the text in as it was copied; with nothing to paste or no caret in it, the browser is left to it', async function () {
  var code = draft(['aa bb', 'Below.']);
  code.blocks[0].type = 'code';
  await withApp({ drafts: [code] }, async function (ctx) {
    function pasteKeys(text) {
      var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
      ev.clipboardData = { items: [], getData: function () { return text; } };
      editableOf(ctx, 0).dispatchEvent(ev);
      return ev.defaultPrevented;
    }
    select(ctx, 0, 2, 3);
    assert.equal(pasteKeys(''), false);
    assert.equal(pasteKeys('# one\r\n\r\nb\tc\n'), true);
    assert.deepEqual(draftWords(ctx), ['code:aa# one\n\nb\tc\nbb', 'p:Below.']);
    ctx.App.performUndo();
    assert.deepEqual(draftWords(ctx), ['code:aa bb', 'p:Below.']);
    select(ctx, 1, 0);
    assert.equal(pasteKeys('x'), false, 'the caret is elsewhere');
    // The code as the browser may leave it: lines in <div> and <br>.
    editableOf(ctx, 0).innerHTML = 'one<div>two<br>three</div>\n';
    var range = ctx.doc.createRange();
    range.setStart(editableOf(ctx, 0).querySelector('div').lastChild, 2);
    ctx.win.getSelection().removeAllRanges();
    ctx.win.getSelection().addRange(range);
    assert.equal(pasteKeys('X'), true);
    assert.equal(blockText(ctx, 0), 'one\ntwo\nthXree');
  });
});

test('Paste from the menu in code whose place has gone goes at its end, with no line break added', async function () {
  var box = bridge();
  var code = draft(['aa bb']);
  code.blocks[0].type = 'code';
  await withApp({ beforeParse: desktop(box), drafts: [code] }, async function (ctx) {
    box.clip = '\tx\n';
    menuOn(ctx, 0, 0, 2);
    editableOf(ctx, 0).textContent = 'cc bb\n';
    await choosePaste(ctx);
    assert.equal(blockText(ctx, 0), 'cc bb\tx\n');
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
    assert.equal(ev.defaultPrevented, false, 'let go on, so that main has the word (fq-08)');
    box.report({ misspelledWord: '', suggestions: [] });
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
    ctx.App.performUndo();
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
