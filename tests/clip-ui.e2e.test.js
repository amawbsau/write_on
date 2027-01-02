'use strict';

// Cut, Copy and Paste (src/clip-ui.js, docs/adr/0089) in jsdom: the seldom paths, and made-up cuts. The real
// keys, menu and clipboard are in cut-keeps.journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var changes = require('./helpers/browser-changes.js');
var madeUp = require('./helpers/made-up-paragraphs.js');

var page = null; // one for every test: opening it is most of a test's time

test.after(function () { return page && appDom.closeApp(page.dom); });

/** Run on a new draft of these blocks, [type, text] or a block's own fields, called Harbour. */
async function withBlocks(blocks, run) {
  if (!page) page = appDom.open({ drafts: [{ id: 'first', title: 'First', updatedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'f', type: 'p', variants: ['x'], activeVariant: 0 }] }] });
  await appDom.settle(page);
  show(page, blocks);
  await run(page);
  page.win.getSelection().removeAllRanges();
}

function show(ctx, blocks) {
  var doc = ctx.win.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
  doc.blocks = ctx.win.JSON.parse(JSON.stringify(blocks.map(function (b, i) {
    return Object.assign({ id: 'b' + i, activeVariant: 0 }, Array.isArray(b) ? { type: b[0], variants: [b[1]] } : b);
  })));
  ctx.App.getState().docs.push(doc);
  ctx.App.switchDraft(doc.id);
  ctx.App.getState().multiBlockSelection = null;
  ctx.App.getState().undoStack.length = 0;
  ctx.doc.getElementById('overflowInput').value = '';
  ctx.doc.getElementById('toastContainer').textContent = '';
}

function boxes(ctx, selector) { return ctx.doc.querySelectorAll('#editorContainer ' + (selector || '.wo-editable')); }

function stored(ctx) {
  return Array.from(ctx.App.getDoc().blocks).map(function (b) { return b.type + ':' + Array.from(b.variants).join(' / ') + (b.ghosted ? ' (ghosted)' : ''); });
}

function pointIn(box, offset) {
  var walker = box.ownerDocument.createTreeWalker(box, 4);
  var left = offset;
  var node = walker.nextNode();
  while (node && left > node.nodeValue.length) {
    left -= node.nodeValue.length;
    node = walker.nextNode();
  }
  return node ? [node, left] : [box, 0];
}

function selectRange(ctx, range) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return range;
}

/** Select from one count of a place's letters to another; a caret when only one is given. */
function select(ctx, box, start, end) {
  var range = ctx.doc.createRange();
  range.setStart.apply(range, pointIn(box, start));
  range.setEnd.apply(range, pointIn(box, end === undefined ? start : end));
  box.focus();
  return selectRange(ctx, range);
}

function selectAll(ctx, box) {
  var range = ctx.doc.createRange();
  range.selectNodeContents(box);
  box.focus();
  return selectRange(ctx, range);
}

function selectBlocks(ctx, first, last) {
  if (ctx.doc.activeElement) ctx.doc.activeElement.blur();
  ctx.App.getState().multiBlockSelection = { anchorBlockId: ctx.App.getDoc().blocks[first].id, focusBlockId: ctx.App.getDoc().blocks[last].id };
}

/** A clipboard event as a browser sends it, with what the page or the browser puts on the clipboard. */
function clip(ctx, type, node, data) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  var held = Object.assign({}, data);
  ev.clipboardData = {
    items: [], files: [], held: held,
    types: Object.keys(held),
    getData: function (t) { return held[t] || ''; },
    setData: function (t, v) { held[t] = v; }
  };
  (node || ctx.doc.activeElement).dispatchEvent(ev);
  return ev;
}

/** Ctrl+X or Ctrl+C: the event, and then, where the page left it to the browser, what the browser does. What is on the clipboard. */
function take(ctx, type) {
  var node = ctx.doc.activeElement;
  var words = ctx.win.getSelection().toString();
  var ev = clip(ctx, type, node);
  if (ev.defaultPrevented) return ev.clipboardData.held;
  if (type === 'cut') node.dispatchEvent(new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteByCut' }));
  return { 'text/plain': words, 'text/html': '<b>' + words + '</b>' };
}

function toast(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

var HELD = 'two {now || later} [tide](https://e.com/)';

test('whole paragraphs go in whole: before, after, between the words, or in an empty one\'s place', async function () {
  var THREE = [['p', 'One two.'], { type: 'p', variants: ['Shown', 'Other'] }, { type: 'quote', variants: ['Gone'], ghosted: true }];
  var KEPT = ['p:One two.', 'p:Shown / Other', 'quote:Gone (ghosted)'];
  async function pasted(more, at, letters) {
    var now;
    await withBlocks(THREE.concat(more), async function (ctx) {
      selectBlocks(ctx, 0, 2);
      var held = take(ctx, 'cut');
      assert.equal(stored(ctx).length, more.length);
      var box = boxes(ctx)[at];
      select(ctx, box, letters);
      clip(ctx, 'paste', box, held);
      now = stored(ctx);
      ctx.App.performUndo();
      assert.equal(stored(ctx).length, more.length, 'one step');
    });
    return now;
  }
  assert.deepEqual(await pasted([['p', 'Four five']], 0, 0), KEPT.concat('p:Four five'));
  assert.deepEqual(await pasted([['p', 'Four five']], 0, 9), ['p:Four five'].concat(KEPT));
  assert.deepEqual(await pasted([['ul', 'Four five']], 0, 5), ['ul:Four '].concat(KEPT, 'ul:five'));
  assert.deepEqual(await pasted([['h2', 'Four five']], 0, 5), ['h2:Four '].concat(KEPT, 'p:five'));
  assert.deepEqual(await pasted([{ type: 'ul', variants: ['Zero'] }, { type: 'ul', variants: ['Four five'], indent: 1 }], 1, 5), ['ul:Zero', 'ul:Four '].concat(KEPT, 'ul:five'));
  assert.deepEqual(await pasted([['p', ''], ['p', 'End']], 0, 0), KEPT.concat('p:End'));
  assert.deepEqual(await pasted([['h2', ''], ['p', 'End']], 0, 0), ['h2:One two.'].concat(KEPT.slice(1), 'p:End'));
  assert.deepEqual(await pasted([['ul', 'Zero'], { type: 'ul', variants: [''], indent: 1 }], 1, 0), ['ul:Zero', 'ul:One two.'].concat(KEPT.slice(1)));
  assert.deepEqual(await pasted([{ type: 'p', variants: ['', 'Another take'] }], 0, 0), ['p: / Another take'].concat(KEPT));
});

test('whole paragraphs in a cell, code, a title and Overflow: what each can hold, and it says when that isn\'t all', async function () {
  await withBlocks([['p', 'One {two || too}.'], { type: 'p', variants: ['Shown', 'Other'] }, ['code', 'x;'], ['table', '| A |\n|---|\n| 4 |']], async function (ctx) {
    selectBlocks(ctx, 0, 1);
    var held = take(ctx, 'cut');
    assert.equal(held['text/plain'], 'One two.\n\nShown');
    function into(node) {
      ctx.doc.getElementById('toastContainer').textContent = '';
      var ev = clip(ctx, 'paste', node, held);
      return [ev.defaultPrevented, /Only the words went in/.test(toast(ctx))];
    }
    select(ctx, boxes(ctx)[0], 0);
    assert.deepEqual(into(boxes(ctx)[0]), [true, true]);
    select(ctx, boxes(ctx, '.wo-cell')[1], 0);
    assert.deepEqual(into(boxes(ctx, '.wo-cell')[1]), [true, true]);
    assert.deepEqual(stored(ctx), ['code:One two.\n\nShownx;', 'table:| A |\n|---|\n| One {two || too}. Shown4 |']);
    ctx.doc.getElementById('docTitleInput').focus();
    assert.deepEqual(into(ctx.doc.getElementById('docTitleInput')), [false, true], 'the browser puts the words in');
    var note = ctx.doc.getElementById('overflowInput');
    note.focus();
    assert.deepEqual(into(note), [true, false]);
    var blocks = ctx.win.WriteOnOverflowCards.read(note.value);
    assert.deepEqual(Array.from(blocks).map(function (b) { return Array.from(b.variants).join(' / '); }), ['One {two || too}.', 'Shown / Other'], 'a card that gives them back whole');
    note.value = 'Mine: ';
    into(note);
    assert.match(note.value, /^Mine: One \{two \|\| too\}\.[\s\S]*Shown[\s\S]*Other/);
    note.readOnly = true;
    assert.deepEqual(into(note), [false, false]);
    note.readOnly = false;
  });
});

test('only words that were cut are said to stay behind: a copy\'s are still in the draft', async function () {
  await withBlocks([['p', 'One ' + HELD + '.']], async function (ctx) {
    selectAll(ctx, boxes(ctx)[0]);
    var held = take(ctx, 'copy');
    ctx.doc.getElementById('docTitleInput').focus();
    clip(ctx, 'paste', null, held);
    assert.equal(toast(ctx), '');
  });
});

test('words over selected paragraphs take their place, and name the draft where they are its first heading', async function () {
  await withBlocks([['p', 'One ' + HELD + '.'], ['p', 'Four'], ['p', 'Five']], async function (ctx) {
    selectAll(ctx, boxes(ctx)[0]);
    var held = take(ctx, 'copy');
    selectBlocks(ctx, 1, 2);
    clip(ctx, 'paste', boxes(ctx)[1], held);
    assert.deepEqual(stored(ctx), ['p:One ' + HELD + '.', 'p:One ' + HELD + '.']);
  });
  await withBlocks([['h1', 'Harbour {lights || lamps}'], ['p', 'Four'], ['p', 'Five']], async function (ctx) {
    selectBlocks(ctx, 0, 1);
    var held = take(ctx, 'copy');
    show(ctx, [['p', ''], ['p', 'End']]);
    select(ctx, boxes(ctx)[0], 0);
    clip(ctx, 'paste', null, held);
    assert.equal(ctx.App.getDoc().title, 'Harbour lights');
  });
});

test('linked takes pasted beside their own kind flip apart from them', async function () {
  await withBlocks([['p', 'One {#1:a || b} and {#1:c || d} end.']], async function (ctx) {
    selectAll(ctx, boxes(ctx)[0]);
    var held = take(ctx, 'copy');
    select(ctx, boxes(ctx)[0], 0);
    clip(ctx, 'paste', null, held);
    assert.deepEqual(stored(ctx), ['p:One {#2:a || b} and {#2:c || d} end.One {#1:a || b} and {#1:c || d} end.']);
  });
  await withBlocks([['p', '{#1:a || b} and {#1:c || d} end.']], async function (ctx) {
    var range = ctx.doc.createRange();
    range.selectNode(boxes(ctx)[0].querySelector('.wo-alt'));
    boxes(ctx)[0].focus();
    selectRange(ctx, range);
    var held = take(ctx, 'cut');
    assert.deepEqual(stored(ctx), ['p: and {#1:c || d} end.']);
    select(ctx, boxes(ctx)[0], 0);
    clip(ctx, 'paste', null, held);
    assert.deepEqual(stored(ctx), ['p:{#1:a || b} and {#1:c || d} end.']);
  });
});

test('a paste of the words alone, of a file or of other words is not this one', async function () {
  await withBlocks([['p', 'One ' + HELD + '.'], ['p', 'End']], async function (ctx) {
    selectAll(ctx, boxes(ctx)[0]);
    var held = take(ctx, 'copy');
    function now(data, before) {
      show(ctx, [['p', 'End']]);
      select(ctx, boxes(ctx)[0], 0);
      if (before) before();
      clip(ctx, 'paste', null, data);
      return stored(ctx)[0].replace('End', '');
    }
    assert.equal(now(held), 'p:One ' + HELD + '.');
    assert.doesNotMatch(now(held, function () {
      ctx.doc.activeElement.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true, bubbles: true }));
    }), /later|e\.com/, 'Ctrl+Shift+V');
    assert.equal(now(held), 'p:One ' + HELD + '.', 'and the next Ctrl+V has all of them again');
    assert.doesNotMatch(now({ 'text/plain': held['text/plain'] }), /later|e\.com/, 'Paste as plain text, from the desktop\'s menu');
    assert.equal(now({ 'text/plain': 'Else', 'text/html': 'Else' }), 'p:Else');
    show(ctx, [['p', 'End']]);
    select(ctx, boxes(ctx)[0], 0);
    var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
    ev.clipboardData = { items: [], files: [{}], getData: function () { return held['text/plain']; } };
    boxes(ctx)[0].dispatchEvent(ev);
    assert.doesNotMatch(stored(ctx)[0], /later/);
    boxes(ctx)[0].dispatchEvent(new ctx.win.Event('paste', { bubbles: true, cancelable: true })); // no clipboard at all
  });
});

test('a copy from anywhere else on the page ends what was kept, even of the same words; a copy of nothing doesn\'t', async function () {
  await withBlocks([['p', 'One ' + HELD + '.'], ['p', 'End'], ['code', 'x;'], ['table', '| A |\n|---|\n| 4 |']], async function (ctx) {
    var note = ctx.doc.getElementById('overflowInput');
    var ELSEWHERE = {
      'a field': function () { note.focus(); clip(ctx, 'copy', note); },
      'a field\'s cut': function () { note.focus(); clip(ctx, 'cut', note); },
      'code': function () { selectAll(ctx, boxes(ctx)[2]); take(ctx, 'copy'); },
      'code, cut': function () { select(ctx, boxes(ctx)[2], 0, 1); clip(ctx, 'cut'); },
      'a cell': function () { selectAll(ctx, boxes(ctx, '.wo-cell')[1]); take(ctx, 'copy'); },
      'words off the page': function () {
        ctx.doc.activeElement.blur();
        var range = ctx.doc.createRange();
        range.selectNodeContents(ctx.doc.querySelector('#toastContainer').parentNode);
        selectRange(ctx, range);
        clip(ctx, 'copy', ctx.doc.body);
      }
    };
    async function after(act) {
      selectAll(ctx, boxes(ctx)[0]);
      var held = take(ctx, 'copy');
      await act();
      select(ctx, boxes(ctx)[1], 0);
      clip(ctx, 'paste', null, held);
      var now = stored(ctx)[1];
      ctx.App.performUndo();
      return /later/.test(now);
    }
    for (var name of Object.keys(ELSEWHERE)) assert.equal(await after(ELSEWHERE[name]), false, name);
    assert.equal(await after(function () { select(ctx, boxes(ctx)[1], 1); clip(ctx, 'copy'); clip(ctx, 'cut'); }), true, 'only a caret');
  });
});

test('a word out of a take is a word; a take all of whose words are chosen is the take', async function () {
  await withBlocks([['p', 'One {two words || too} three'], ['p', 'End']], async function (ctx) {
    function copied(from, to) {
      var label = boxes(ctx)[0].querySelector('.wo-alt-label').firstChild;
      var range = ctx.doc.createRange();
      range.setStart(label, from);
      range.setEnd(label, to);
      boxes(ctx)[0].focus();
      selectRange(ctx, range);
      var held = take(ctx, 'copy');
      assert.doesNotMatch(JSON.stringify(held), /too|data-/);
      select(ctx, boxes(ctx)[1], 0);
      clip(ctx, 'paste', null, held);
      var now = stored(ctx)[1];
      ctx.App.performUndo();
      return now;
    }
    assert.equal(copied(4, 9), 'p:wordsEnd');
    assert.equal(copied(0, 9), 'p:{two words || too}End');
  });
});

test('a finished draft can be copied from, words only, and not cut or pasted in', async function () {
  await withBlocks([['p', 'One ' + HELD + '.'], ['p', 'Two']], async function (ctx) {
    ctx.App.markDraftFinished(ctx.App.getDoc().id);
    var was = stored(ctx);
    selectAll(ctx, boxes(ctx)[0]);
    var held = take(ctx, 'copy');
    assert.doesNotMatch(JSON.stringify(held), /later/);
    selectBlocks(ctx, 0, 1);
    take(ctx, 'copy');
    clip(ctx, 'cut', ctx.doc.body);
    assert.deepEqual(stored(ctx), was);
    show(ctx, [['p', 'End']]);
    select(ctx, boxes(ctx)[0], 0);
    clip(ctx, 'paste', null, held);
    assert.doesNotMatch(stored(ctx)[0], /later/);
    selectAll(ctx, boxes(ctx)[0]);
    held = take(ctx, 'copy');
    ctx.App.markDraftFinished(ctx.App.getDoc().id);
    was = stored(ctx);
    clip(ctx, 'paste', boxes(ctx)[0], held);
    assert.deepEqual(stored(ctx), was);
  });
});

test('the menu\'s Cut, Copy and Paste by the browser\'s clipboard, and where the browser refuses it', async function () {
  await withBlocks([['p', 'One ' + HELD + '.'], ['p', 'End'], ['code', 'x = 1;']], async function (ctx) {
    var held = '';
    function clipboard(value) { Object.defineProperty(ctx.win.navigator, 'clipboard', { configurable: true, value: value }); }
    var before = ctx.win.navigator.clipboard;
    async function choose(id, box) {
      var rect = { bubbles: true, cancelable: true, clientX: 0, clientY: 0 };
      box.dispatchEvent(new ctx.win.MouseEvent('contextmenu', rect));
      ctx.doc.getElementById(id).click();
      await new Promise(function (r) { setTimeout(r, 5); });
    }
    clipboard({ writeText: async function (t) { held = t; }, readText: async function () { return held; } });
    selectAll(ctx, boxes(ctx)[0]);
    await choose('ctxCutBtn', boxes(ctx)[0]);
    assert.match(held, /^One two now/);
    assert.doesNotMatch(held, /later|e\.com/);
    select(ctx, boxes(ctx)[1], 0);
    await choose('ctxPasteBtn', boxes(ctx)[1]);
    assert.deepEqual(stored(ctx), ['p:', 'p:One ' + HELD + '.End', 'code:x = 1;']);
    select(ctx, boxes(ctx)[2], 0, 4);
    await choose('ctxCutBtn', boxes(ctx)[2]);
    assert.deepEqual([held, stored(ctx)[2]], ['x = ', 'code:1;']);
    clipboard({ writeText: async function () { throw new Error('refused'); }, readText: async function () { throw new Error('refused'); } });
    selectBlocks(ctx, 1, 2);
    await choose('ctxCopyBtn', boxes(ctx)[1]);
    ctx.App.getState().multiBlockSelection = null;
    select(ctx, boxes(ctx)[0], 0);
    await choose('ctxPasteBtn', boxes(ctx)[0]);
    assert.deepEqual(stored(ctx), ['p:One ' + HELD + '.End', 'code:1;', 'p:One ' + HELD + '.End', 'code:1;']);
    clipboard(before);
  });
});

test('a note\'s mark alone is known by the HTML the page gave', async function () {
  await withBlocks([['p', 'One ^[Aside.] two'], ['p', 'End']], async function (ctx) {
    var note = boxes(ctx)[0].querySelector('.wo-note');
    note.querySelector('.wo-note-body').style.display = 'none'; // a browser's selection then has none of its words
    var range = ctx.doc.createRange();
    range.selectNode(note);
    boxes(ctx)[0].focus();
    selectRange(ctx, range);
    var sel = ctx.win.getSelection();
    sel.toString = function () { return ''; };
    var held = take(ctx, 'cut');
    delete sel.toString;
    assert.equal(held['text/plain'], '');
    assert.doesNotMatch(held['text/html'], /Aside/);
    select(ctx, boxes(ctx)[1], 0);
    clip(ctx, 'paste', null, { 'text/plain': '', 'text/html': '<img src="data:,">' });
    assert.equal(stored(ctx)[1], 'p:End', 'a picture copied since is not it');
    clip(ctx, 'paste', null, held);
    assert.equal(stored(ctx)[1], 'p:^[Aside.]End');
  });
});

/** What of a draft's pieces is kept, whatever shows: ghosted words are words, which a cut can part (ADR 0098). */
var KEEPS = ['data-options', 'data-note-text', 'data-cite', 'data-math-tex', 'data-img-src'];

/** A take or a note in ghosted words, as the one it is outside them. */
function pieceOf(ctx, md) {
  var tok = ctx.Core.parseInlineTokens(md)[0];
  return tok.kind === 'alt' ? 'data-options' + encodeURIComponent(JSON.stringify(tok.options)) : 'data-note-text' + encodeURIComponent(tok.text);
}

/** All the draft shows and its pieces hold, in any order: a take, a note or a picture as what it keeps, words as their letters. */
function allOf(ctx) {
  var out = [];
  function walk(node) {
    if (node.nodeType === 3) return void out.push.apply(out, node.nodeValue.replace(/[\s\u200B\u2060]/g, '').split(''));
    if (node.hasAttribute('data-piece')) return void out.push(pieceOf(ctx, decodeURIComponent(node.getAttribute('data-piece'))));
    var held = KEEPS.filter(function (name) { return node.hasAttribute(name); })[0];
    if (held) return void out.push(held + node.getAttribute(held));
    ['data-quote-open', 'data-quote-close'].forEach(function (name) { out.push.apply(out, (node.getAttribute(name) || '').trim().split('')); });
    Array.from(node.childNodes).forEach(walk);
  }
  boxes(ctx).forEach(walk);
  return out.sort();
}

var DRAFT = [
  ['p', 'Late **boats and *gulls*** {came || >went *in*} and ^[An aside.] the [long *tide*](https://e.com/), {~~gone ![Cap](a.png) far~~}\\\nthen ~~off~~.'],
  ['quote', '“They *waited*, $x^2$ of them”.'],
  ['h2', 'Harbour `code` and [@smith2000] lights'],
  ['ul', 'One ***two*** three'],
  ['p', 'Four ![Sea](b.png) [five]{.newthought} six.']
];

test('made-up cuts pasted back lose nothing and double nothing, and Undo takes each step back', async function () {
  await withBlocks(DRAFT, async function (ctx) {
    var tried = 0;
    for (var seed = 1; seed <= Number(process.env.CUT_SEEDS || 60); seed += 1) {
      var r = madeUp.random(seed + 52000);
      var from = r.pick(Array.from(boxes(ctx)));
      from.focus();
      if (selectRange(ctx, changes.range(r, from)).collapsed) continue;
      var was = allOf(ctx);
      var before = stored(ctx);
      var held = take(ctx, 'cut');
      if (!held['text/plain'].trim()) { // nothing for a paste to be known by: Undo has it
        while (ctx.App.performUndo());
        continue;
      }
      tried += 1;
      var place = changes.place(r, r.pick(Array.from(boxes(ctx))));
      var caret = ctx.doc.createRange();
      caret.setStart(place.node, place.offset);
      caret.collapse(true);
      (place.node.closest ? place.node : place.node.parentElement).closest('.wo-editable').focus();
      selectRange(ctx, caret);
      clip(ctx, 'paste', null, held);
      assert.deepEqual(allOf(ctx), was, 'seed ' + seed + ': ' + JSON.stringify(before) + ' became ' + JSON.stringify(stored(ctx)));
      ctx.App.performUndo();
      ctx.App.performUndo();
      assert.deepEqual(stored(ctx), before, 'seed ' + seed + ', undone');
    }
    assert.ok(tried > 20);
  });
});
