'use strict';

// Words dragged into the draft and within it (src/drop-ui.js, stream #188 drop-words), in jsdom. Real drags
// with a mouse are in drop-words.journey; these are the paths a real one takes seldom, and made-up drags.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var changes = require('./helpers/browser-changes.js');
var madeUp = require('./helpers/made-up-paragraphs.js');

var page = null; // one for every test: opening it is most of a test's time

test.after(function () { return page && appDom.closeApp(page.dom); });

/** Run on a new draft of these blocks, [type, text] each, called Harbour. */
async function withBlocks(blocks, run, meta) {
  if (!page) page = appDom.open({ drafts: [{ id: 'first', title: 'First', updatedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'f', type: 'p', variants: ['x'], activeVariant: 0 }] }] });
  await appDom.settle(page);
  var ctx = page;
  var state = ctx.App.getState();
  var doc = ctx.win.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
  doc.blocks = ctx.win.JSON.parse(JSON.stringify(blocks.map(function (b, i) { return { id: 'b' + i, type: b[0], variants: [b[1]], activeVariant: 0 }; })));
  Object.assign(doc.meta, meta);
  state.docs.push(doc);
  ctx.App.switchDraft(doc.id);
  state.undoStack.length = 0;
  ctx.doc.getElementById('overflowInput').value = '';
  delete ctx.doc.caretPositionFromPoint;
  await run(ctx);
  ctx.win.getSelection().removeAllRanges();
}

function boxes(ctx, selector) { return ctx.doc.querySelectorAll('#editorContainer ' + (selector || '.wo-editable')); }

function stored(ctx) {
  return Array.from(ctx.App.getDoc().blocks).map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
}

/** The place `offset` letters into an element's words. */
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

function select(ctx, box, start, end) {
  var range = ctx.doc.createRange();
  range.setStart.apply(range, pointIn(box, start));
  range.setEnd.apply(range, pointIn(box, end));
  return selectRange(ctx, range);
}

function selectRange(ctx, range) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return range;
}

/** What a browser's drag holds: its data by type, and whether the drop moves or copies. */
function transfer(data, effect, files) {
  return {
    types: Object.keys(data), files: files || [], dropEffect: effect || 'move',
    getData: function (type) { return data[type] || ''; }
  };
}

function send(ctx, node, type, data, more) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, { clientX: 1, clientY: 1 }, more);
  ev.dataTransfer = data;
  node.dispatchEvent(ev);
  return ev;
}

/** The pointer is over this place on the page: [node, offset], or nothing. */
function pointAt(ctx, place) {
  ctx.doc.caretPositionFromPoint = function () { return place && { offsetNode: place[0], offset: place[1] }; };
}

/** The browser's selection dragged from where it is, dropped in `box` `offset` letters in. */
function dragSelection(ctx, box, offset, effect, more) {
  var sel = ctx.win.getSelection();
  var data = transfer({ 'text/plain': sel.toString() }, effect);
  send(ctx, sel.getRangeAt(0).startContainer, 'dragstart', data);
  pointAt(ctx, pointIn(box, offset));
  return send(ctx, box, 'drop', data, more);
}

test('words are placed where the browser says the pointer is, however it says it, else at the end', async function () {
  await withBlocks([['p', 'One two.']], async function (ctx) {
    var data = transfer({ 'text/plain': 'new' });
    pointAt(ctx, pointIn(boxes(ctx)[0], 4));
    assert.equal(send(ctx, boxes(ctx)[0], 'drop', data).defaultPrevented, true);
    assert.deepEqual(stored(ctx), ['p:One new two.']);
    pointAt(ctx, null);
    send(ctx, boxes(ctx)[0], 'drop', data);
    assert.deepEqual(stored(ctx), ['p:One new two. new']);
    delete ctx.doc.caretPositionFromPoint;
    ctx.doc.caretRangeFromPoint = function () {
      var range = ctx.doc.createRange();
      range.setStart.apply(range, pointIn(boxes(ctx)[0], 0));
      return range;
    };
    send(ctx, boxes(ctx)[0], 'drop', data);
    assert.deepEqual(stored(ctx), ['p:new One new two. new']);
    delete ctx.doc.caretRangeFromPoint;
    send(ctx, boxes(ctx)[0], 'drop', data);
    assert.deepEqual(stored(ctx), ['p:new One new two. new new']);
  });
});

test('a link dragged in keeps its words and its address; an address alone goes in as one', async function () {
  await withBlocks([['p', 'See .'], ['code', 'x']], async function (ctx) {
    var link = transfer({ 'text/uri-list': 'https://example.com/a\r\n', 'text/html': '<a href="https://example.com/a">the <b>tide</b>\n tables</a>', 'text/plain': 'https://example.com/a' });
    pointAt(ctx, pointIn(boxes(ctx)[0], 4));
    send(ctx, boxes(ctx)[0], 'drop', link);
    assert.equal(stored(ctx)[0], 'p:See [the tide tables](https://example.com/a).');
    pointAt(ctx, pointIn(boxes(ctx)[1], 0));
    send(ctx, boxes(ctx)[1], 'drop', link);
    assert.equal(stored(ctx)[1], 'code:https://example.com/ax');
    pointAt(ctx, pointIn(boxes(ctx)[0], 0));
    send(ctx, boxes(ctx)[0], 'drop', transfer({ 'text/uri-list': 'https://example.com/b' }));
    assert.match(stored(ctx)[0], /^p:https:\/\/example\.com\/b See /);
  });
});

test('HTML with no words of its own, a file and a drop beside the paragraphs are left to the browser', async function () {
  await withBlocks([['p', 'One.']], async function (ctx) {
    var box = boxes(ctx)[0];
    assert.equal(send(ctx, box, 'drop', transfer({ 'text/html': '<p>x</p>' })).defaultPrevented, false);
    assert.equal(send(ctx, box, 'drop', transfer({ 'text/plain': 'a.txt' }, 'copy', [{ type: 'text/plain' }])).defaultPrevented, false);
    assert.equal(send(ctx, box, 'drop', transfer({ Files: '', 'text/plain': 'a.txt' })).defaultPrevented, false);
    assert.equal(send(ctx, box, 'drop', undefined).defaultPrevented, false);
    assert.equal(send(ctx, boxes(ctx, '.wo-block-gutter')[0], 'drop', transfer({ 'text/plain': 'x' })).defaultPrevented, false);
    assert.deepEqual(stored(ctx), ['p:One.']);
  });
});

test('where the browser doesn\'t say whether a drop copies, the key that copies does', async function () {
  await withBlocks([['p', 'One two.'], ['p', 'Three.']], async function (ctx) {
    select(ctx, boxes(ctx)[0], 4, 7);
    dragSelection(ctx, boxes(ctx)[1], 0, 'none', { altKey: true });
    assert.deepEqual(stored(ctx), ['p:One two.', 'p:two Three.']);
    select(ctx, boxes(ctx)[0], 4, 7);
    dragSelection(ctx, boxes(ctx)[1], 0, 'none');
    assert.deepEqual(stored(ctx), ['p:One.', 'p:two two Three.']);
  });
});

test('words changed since they were picked up stay where they are, and nothing goes in', async function () {
  await withBlocks([['p', 'One two.'], ['p', 'Three.']], async function (ctx) {
    var sel = select(ctx, boxes(ctx)[0], 4, 7);
    var data = transfer({ 'text/plain': 'two' });
    send(ctx, sel.startContainer, 'dragstart', data);
    boxes(ctx)[0].textContent = 'Other.';
    pointAt(ctx, pointIn(boxes(ctx)[1], 0));
    assert.equal(send(ctx, boxes(ctx)[1], 'drop', data).defaultPrevented, true);
    assert.deepEqual(stored(ctx), ['p:One two.', 'p:Three.']);
  });
});

test('a drag that has ended is forgotten, and so is one whose end the page never heard of', async function () {
  await withBlocks([['p', 'One two.'], ['p', 'Three.']], async function (ctx) {
    var sel = select(ctx, boxes(ctx)[0], 4, 7);
    send(ctx, sel.startContainer, 'dragstart', transfer({ 'text/plain': 'two' }));
    pointAt(ctx, pointIn(boxes(ctx)[1], 0));
    send(ctx, boxes(ctx)[1], 'drop', transfer({ 'text/plain': 'from elsewhere' }));
    assert.deepEqual(stored(ctx), ['p:One two.', 'p:from elsewhere Three.']);
    send(ctx, sel.startContainer, 'dragstart', transfer({ 'text/plain': 'two' }));
    send(ctx, ctx.doc.body, 'dragend', undefined);
    pointAt(ctx, pointIn(boxes(ctx)[1], 0));
    send(ctx, boxes(ctx)[1], 'drop', transfer({ 'text/plain': 'two' }));
    assert.deepEqual(stored(ctx), ['p:One two.', 'p:two from elsewhere Three.']);
  });
});

test('what isn\'t the page\'s own words is copied: a drag of nothing selected, or of words beside the draft', async function () {
  await withBlocks([['p', 'One.']], async function (ctx) {
    ctx.win.getSelection().removeAllRanges();
    send(ctx, ctx.doc.getElementById('overflowToggleBtn'), 'dragstart', undefined);
    pointAt(ctx, pointIn(boxes(ctx)[0], 0));
    send(ctx, boxes(ctx)[0], 'drop', transfer({ 'text/plain': 'x' }));
    select(ctx, boxes(ctx)[0], 0, 1);
    send(ctx, ctx.doc.getElementById('overflowToggleBtn'), 'dragstart', transfer({ 'text/plain': 'x' }));
    pointAt(ctx, pointIn(boxes(ctx)[0], 0));
    send(ctx, boxes(ctx)[0], 'drop', transfer({ 'text/plain': 'x' }));
    assert.deepEqual(stored(ctx), ['p:x x One.']);
  });
});

test('all the words of a link take its address with them, whether the browser selected the link or only its words', async function () {
  await withBlocks([['p', 'See [here](https://e.com/) now.'], ['p', 'Go.']], async function (ctx) {
    select(ctx, boxes(ctx)[0].querySelector('a'), 0, 4);
    dragSelection(ctx, boxes(ctx)[1], 0);
    assert.deepEqual(stored(ctx), ['p:See now.', 'p:[here](https://e.com/) Go.']);
  });
});

test('part of a link dragged keeps its address, and so do part of struck words and of a new thought their marks', async function () {
  var u = '](https://e.com/)';
  async function drags(md, words, to, want) {
    await withBlocks([['p', md], ['p', 'Three.']], async function (ctx) {
      var box = boxes(ctx)[0];
      var at = box.textContent.indexOf(words);
      select(ctx, box, at, at + words.length);
      dragSelection(ctx, boxes(ctx)[to[0]], to[1]);
      assert.deepEqual(stored(ctx), want.map(function (text) { return 'p:' + text; }));
      ctx.App.performUndo();
      assert.deepEqual(stored(ctx), ['p:' + md, 'p:Three.']);
    });
  }
  await drags('See the [long blue link' + u + ' now.', 'blue', [1, 0], ['See the [long link' + u + ' now.', '[blue' + u + ' Three.']);
  await drags('See the [long blue link' + u + ' now.', 'long', [0, 0], ['[long' + u + ' See the [blue link' + u + ' now.', 'Three.']);
  await drags('See the ~~struck old words~~ now.', 'old', [1, 0], ['See the ~~struck words~~ now.', '~~old~~ Three.']);
  await drags('[A new thought]{.newthought} here.', 'new', [1, 0], ['[A thought]{.newthought} here.', '[new]{.newthought} Three.']);
});

/** What the browser does at a drop in a text field: tells the page it takes the words out, then that it puts them in. */
function dropInField(ctx, field, at, effect) {
  var sel = ctx.win.getSelection();
  var from = sel.getRangeAt(0).startContainer;
  var words = sel.toString();
  var data = transfer({ 'text/plain': words }, effect);
  send(ctx, from, 'dragstart', data);
  if (send(ctx, field, 'drop', data).defaultPrevented) return 'refused';
  function tell(node, type) {
    var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: type, data: words });
    node.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  var ours = [effect === 'copy' ? '' : tell(from.parentElement, 'deleteByDrag')];
  field.setSelectionRange(at, at);
  ours.push(tell(field, 'insertFromDrop'));
  send(ctx, ctx.doc.body, 'dragend', undefined);
  return ours;
}

test('words go to the title apart from its own, and one Undo brings them and the title back', async function () {
  await withBlocks([['p', 'One **two** three.']], async function (ctx) {
    var title = ctx.doc.getElementById('docTitleInput');
    select(ctx, boxes(ctx)[0], 4, 7);
    assert.deepEqual(dropInField(ctx, title, 7), [true, true]);
    assert.deepEqual([ctx.App.getDoc().title].concat(stored(ctx)), ['Harbour two', 'p:One three.']);
    ctx.App.performUndo();
    assert.deepEqual([ctx.App.getDoc().title].concat(stored(ctx)), ['Harbour', 'p:One **two** three.']);
  });
});

test('a take is refused by the title, moves to an Overflow note as it is written, and may be copied anywhere', async function () {
  await withBlocks([['p', 'One {red || blue} three.']], async function (ctx) {
    var title = ctx.doc.getElementById('docTitleInput');
    var note = ctx.doc.getElementById('overflowInput');
    function pick() { select(ctx, boxes(ctx)[0], 0, boxes(ctx)[0].textContent.indexOf(' three')); }
    pick();
    assert.equal(dropInField(ctx, title, 0), 'refused');
    assert.match(ctx.doc.getElementById('toastContainer').textContent, /that field holds only words/);
    assert.deepEqual(stored(ctx), ['p:One {red || blue} three.']);
    pick();
    dropInField(ctx, note, 0, 'copy');
    assert.equal(note.value, 'One {red || blue}');
    assert.deepEqual(stored(ctx), ['p:One {red || blue} three.']);
    note.value = '';
    pick();
    dropInField(ctx, note, 0);
    assert.equal(note.value, 'One {red || blue}');
    assert.deepEqual(stored(ctx), ['p:three.']);
  });
});

test('a field with no room for the words, or for words at all, is given none of them', async function () {
  await withBlocks([['p', 'One two three.']], async function (ctx) {
    var folder = ctx.doc.getElementById('newFolderInput');
    folder.value = 'x'.repeat(folder.maxLength - 3);
    ['newFolderInput', 'targetWordsInput'].forEach(function (id) {
      select(ctx, boxes(ctx)[0], 4, 7);
      assert.equal(dropInField(ctx, ctx.doc.getElementById(id), 0), 'refused', id);
    });
    assert.match(ctx.doc.getElementById('toastContainer').textContent, /has no room for these words/);
    assert.deepEqual(stored(ctx), ['p:One two three.']);
    folder.value = '';
    select(ctx, boxes(ctx)[0], 4, 7);
    assert.deepEqual(dropInField(ctx, folder, 0), [true, true]);
    assert.deepEqual([folder.value].concat(stored(ctx)), ['two', 'p:One three.']);
    folder.value = '';
  });
});

test('scratch notes dragged to the page leave the notes, and one Undo gives them back', async function () {
  await withBlocks([['p', 'One.']], async function (ctx) {
    var notes = ctx.doc.getElementById('overflowScratchpad');
    var data = transfer({ 'text/plain': 'spare' });
    notes.value = 'some spare words';
    notes.setSelectionRange(5, 10);
    send(ctx, notes, 'dragstart', data);
    pointAt(ctx, pointIn(boxes(ctx)[0], 0));
    send(ctx, boxes(ctx)[0], 'drop', data);
    assert.equal(ctx.App.getDoc().meta.overflowNotes, 'some words');
    assert.deepEqual(stored(ctx), ['p:spare One.']);
    ctx.App.performUndo();
    assert.deepEqual(stored(ctx), ['p:One.']);
    assert.equal(ctx.App.getDoc().meta.overflowNotes, 'some spare words');
  }, { overflowNotes: 'some spare words' });
});

test('words of a field that can\'t be changed are copied', async function () {
  await withBlocks([['p', 'One.']], async function (ctx) {
    var field = ctx.doc.getElementById('overflowInput');
    var data = transfer({ 'text/plain': 'spare' });
    field.value = 'spare';
    field.readOnly = true;
    field.setSelectionRange(0, 5);
    send(ctx, field, 'dragstart', data);
    pointAt(ctx, pointIn(boxes(ctx)[0], 0));
    send(ctx, boxes(ctx)[0], 'drop', data);
    field.readOnly = false;
    assert.deepEqual([field.value].concat(stored(ctx)), ['spare', 'p:spare One.']);
  });
});

test('code words dropped on a field, and words the browser takes out of a finished draft, are the browser\'s and the draft\'s own affair', async function () {
  await withBlocks([['code', 'let a;'], ['p', 'One.']], async function (ctx) {
    var title = ctx.doc.getElementById('docTitleInput');
    select(ctx, boxes(ctx)[0], 0, 3);
    dropInField(ctx, title, 0);
    assert.deepEqual([ctx.App.getDoc().title].concat(stored(ctx)), ['let Harbour', 'code: a;', 'p:One.']);
    ctx.App.markDraftFinished(ctx.App.getDoc().id);
    select(ctx, boxes(ctx)[1], 0, 3);
    dropInField(ctx, ctx.doc.getElementById('overflowInput'), 0);
    assert.deepEqual(stored(ctx), ['code: a;', 'p:One.']);
  });
});

test('a whole table\'s cell can be given another\'s words, its marks and all', async function () {
  await withBlocks([['table', '| A | B |\n|---|---|\n| **bold** x | [a](https://e.com/) |']], async function (ctx) {
    var cell = boxes(ctx, '.wo-cell')[2];
    pointAt(ctx, pointIn(cell, 5));
    send(ctx, cell, 'drop', transfer({ 'text/plain': 'new\nline' }));
    assert.deepEqual(stored(ctx), ['table:| A | B |\n|---|---|\n| **bold** new line x | [a](https://e.com/) |']);
  });
});

var KEEPS = ['data-options', 'data-ghost-text', 'data-note-text', 'data-cite', 'data-math-tex', 'data-img-src'];

/** All the draft shows and its pieces hold, in any order: a take, a note or a picture as what it keeps, words as their letters. */
function allOf(ctx) {
  var out = [];
  function walk(node) {
    if (node.nodeType === 3) return void out.push.apply(out, node.nodeValue.replace(/[\s\u200B\u2060]/g, '').split(''));
    var kept = KEEPS.filter(function (name) { return node.hasAttribute(name); })[0];
    if (kept) return void out.push(kept + node.getAttribute(kept));
    ['data-quote-open', 'data-quote-close'].forEach(function (name) { out.push.apply(out, (node.getAttribute(name) || '').trim().split('')); });
    Array.from(node.childNodes).forEach(walk);
  }
  boxes(ctx, '.wo-editable, #editorContainer .wo-cell').forEach(walk);
  return out.sort();
}

var DRAFT = [
  ['p', 'Late **boats and *gulls*** {came || >went *in*} and ^[An aside.] the [long *tide*](https://e.com/), {~~gone ![Cap](a.png) far~~}\\\nthen ~~off~~.'],
  ['quote', '“They *waited*, $x^2$ of them”.'],
  ['h2', 'Harbour `code` and [@smith2000] lights'],
  ['ul', 'One ***two*** three'],
  ['p', 'Four ![Sea](b.png) [five]{.newthought} six.'],
  ['table', '| Boat | Berth |\n|---|---|\n| Curlew sold | 4 |']
];

test('made-up drags within the page lose nothing and double nothing, and one Undo takes each back', async function () {
  await withBlocks(DRAFT, async function (ctx) {
    for (var seed = 1; seed <= Number(process.env.DROP_SEEDS || 60); seed += 1) {
      var r = madeUp.random(seed + 41000);
      var all = Array.from(boxes(ctx, '.wo-editable, #editorContainer .wo-cell'));
      var from = r.pick(all.slice(0, 5));
      var to = r.pick(all);
      var range = selectRange(ctx, changes.range(r, from));
      if (range.collapsed) continue;
      var was = allOf(ctx);
      var before = stored(ctx);
      var place = changes.place(r, to);
      var data = transfer({ 'text/plain': range.toString() });
      send(ctx, range.startContainer, 'dragstart', data);
      pointAt(ctx, [place.node, place.offset]);
      send(ctx, to, 'drop', data);
      var now = JSON.stringify(stored(ctx));
      if (to.matches('.wo-editable')) assert.deepEqual(allOf(ctx), was, 'seed ' + seed + ': ' + JSON.stringify(before) + ' became ' + now);
      ctx.win.getSelection().removeAllRanges();
      if (now !== JSON.stringify(before)) ctx.App.performUndo();
      assert.deepEqual(stored(ctx), before, 'seed ' + seed + ', undone');
    }
  });
});

test('a paste with the caret in a picture inside ghosted words keeps both', async function () {
  await withBlocks([['p', 'One {~~far ![Cap](a.png) off~~} two.']], async function (ctx) {
    var range = ctx.doc.createRange();
    range.setStart(boxes(ctx)[0].querySelector('.wo-inline-image'), 0);
    selectRange(ctx, range);
    var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
    ev.clipboardData = { items: [], getData: function () { return 'new'; } };
    boxes(ctx)[0].dispatchEvent(ev);
    assert.deepEqual(stored(ctx), ['p:One {~~far ![Cap](a.png)new off~~} two.'], 'and the words are ghosted too (ADR 0098)');
  });
});
