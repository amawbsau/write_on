'use strict';

// Words dragged with a real mouse in Chromium (stream #188, drop-words): from another page, from a mail
// or a document as another app drags its HTML, and within the page. They go in where they are dropped, as
// a paste of them would; words dragged from within the page move, whole, or are copied with the key that
// copies. One Undo takes a drop back.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage({ routes: { '/elsewhere': [
  '<body style="margin:0;font:16px/20px serif"><div id="words" style="height:180px;padding:10px;box-sizing:border-box"></div>',
  '<iframe src="/" style="width:1200px;height:700px;border:0"></iframe></body>'
].join('') } });

var PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
var TWO = '<p>One <b>end</b></p><p>Two start</p>';
var pages = {};

/** drafti.ng on its own, or in a frame under another page's words. */
async function open(where) {
  if (pages[where]) return pages[where];
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  var page = await context.newPage();
  await page.goto(app.baseUrl + (where === 'elsewhere' ? 'elsewhere' : ''));
  var frame = page.frames()[where === 'elsewhere' ? 1 : 0];
  await frame.waitForSelector('.wo-editable');
  await frame.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  pages[where] = { page: page, frame: frame };
  return pages[where];
}

/** A new draft of these blocks, [type, text] each, called Harbour. */
function show(at, blocks) {
  return at.frame.evaluate(function (list) {
    var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
    draft.blocks = list.map(function (b, i) { return { id: 'b' + i, type: b[0], variants: [b[1]], activeVariant: 0 }; });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
    window.WriteOnApp.getState().undoStack.length = 0;
  }, blocks);
}

function blocks(at) {
  return at.frame.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
  });
}

function title(at) { return at.frame.evaluate(function () { return window.WriteOnApp.getDoc().title; }); }

/**
 * Select `words` in the page's nth place to write (a paragraph, or a cell), or find where they start:
 * the point to press on, or to drop at.
 */
function find(at, selector, n, words, select) {
  return at.frame.evaluate(function (a) {
    var box = document.querySelectorAll(a.selector)[a.n];
    if (a.select) box.focus();
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    var all = [];
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      for (var i = 0; i < node.nodeValue.length; i += 1) all.push([node, i]);
    }
    var from = box.textContent.indexOf(a.words);
    var range = document.createRange();
    if (!all.length || from === -1) throw new Error('no ' + a.words + ' in ' + box.outerHTML);
    range.setStart(all[from][0], all[from][1]);
    var last = all[from + a.words.length - 1];
    range.setEnd(last[0], last[1] + 1);
    if (a.select) {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    var rects = range.getClientRects();
    var r = rects[0];
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: rects[rects.length - 1].right };
  }, { selector: selector, n: n, words: words, select: Boolean(select) });
}

var EDITABLE = '#editorContainer .wo-editable';
var CELL = '#editorContainer .wo-cell';

async function frameAt(at) {
  if (at.frame === at.page.mainFrame()) return { x: 0, y: 0 };
  return (await at.frame.frameElement()).boundingBox();
}

/** Press at one point, carry to another, and let go; `key` is held as it is dropped. */
async function drag(at, from, to, key) {
  var mouse = at.page.mouse;
  await mouse.move(from.x, from.y);
  await mouse.down();
  await mouse.move(from.x + 8, from.y + 2, { steps: 3 });
  if (key) await at.page.keyboard.down(key);
  await mouse.move(to.x, to.y, { steps: 5 });
  await mouse.up();
  if (key) await at.page.keyboard.up(key);
  await at.frame.evaluate(function () { return new Promise(function (r) { setTimeout(r, 30); }); });
}

/** Drag what another page shows (`html`) to just before `words` in the nth paragraph. */
async function dragIn(at, html, n, words, selector) {
  var from = await at.page.evaluate(function (h) {
    var holder = document.getElementById('words');
    holder.innerHTML = h;
    var link = holder.querySelector('[data-dragged]');
    if (!link) window.getSelection().selectAllChildren(holder);
    var range = document.createRange();
    range.selectNodeContents(link || holder);
    var r = Array.from(range.getClientRects()).pop();
    return { x: r.left + 6, y: r.top + r.height / 2 };
  }, html);
  var frame = await frameAt(at);
  var to = await find(at, selector || EDITABLE, n, words);
  await drag(at, from, { x: frame.x + to.left, y: frame.y + to.y });
}

/** Undo as the writer does it, until nothing is left to undo: how many steps there were, and what is there then. */
function undone(at) {
  return at.frame.evaluate(function () {
    var steps = 0;
    while (window.WriteOnApp.performUndo()) steps += 1;
    return [steps].concat(window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; }));
  });
}

function asGiven(list) { return list.map(function (b) { return b[0] + ':' + b[1]; }); }

// [what, the page's HTML, the draft, the paragraph and the words it is dropped before, what is then stored]
var FROM_ELSEWHERE = [
  ['two paragraphs', TWO, [['p', 'Alpha beta.']], 0, 'beta', ['p:Alpha One end', 'p:Two start beta.']],
  ['lines', 'One<br>Two', [['p', 'Alpha beta.']], 0, 'beta', ['p:Alpha One Two beta.']],
  ['words of one line', '<b>one</b> end', [['p', 'Alpha beta.']], 0, 'Alpha', ['p:one end Alpha beta.']],
  ['two paragraphs in a heading', TWO, [['h2', 'Alpha beta']], 0, 'beta', ['h2:Alpha One end', 'p:Two start beta']],
  ['two paragraphs in a list', TWO, [['ul', 'Alpha beta']], 0, 'beta', ['ul:Alpha One end', 'p:Two start beta']],
  ['two paragraphs in a quotation', TWO, [['quote', 'Alpha beta']], 0, 'beta', ['quote:Alpha One end', 'p:Two start beta']],
  ['code, as it stands', '<pre>a *b*\n  c</pre>', [['code', 'x = 1;\ny = 2;']], 0, 'y', ['code:x = 1;\na *b*\n  cy = 2;']],
  ['a link', '<a data-dragged href="https://example.com/a">the tide tables</a>', [['p', 'Alpha beta.']], 0, 'beta', ['p:Alpha [the tide tables](https://example.com/a) beta.']]
];

test('words dragged from another page go in as a paste of them does', async function (t) {
  var at = await open('elsewhere');
  for (var c of FROM_ELSEWHERE) {
    await t.test(c[0], async function () {
      await show(at, c[2]);
      await dragIn(at, c[1], c[3], c[4]);
      assert.deepEqual(await blocks(at), c[5]);
      assert.deepEqual(await undone(at), [1].concat(asGiven(c[2])), 'one step');
    });
  }
  await t.test('two paragraphs in a table\'s cell', async function () {
    await show(at, [['table', '| Boat | Berth |\n|---|---|\n| Curlew | 4 |']]);
    await dragIn(at, TWO, 2, 'Curlew', CELL);
    assert.deepEqual(await blocks(at), ['table:| Boat | Berth |\n|---|---|\n| One end Two start Curlew | 4 |']);
  });
});

test('HTML dragged from another app goes in as a paste of it does', async function (t) {
  var at = await open('alone');
  var cdp = await at.page.context().newCDPSession(at.page);
  async function drop(items, to, files) {
    var data = { items: Object.keys(items).map(function (type) { return { mimeType: type, data: items[type] }; }), files: files || [], dragOperationsMask: 1 };
    for (var type of ['dragEnter', 'dragOver', 'drop']) {
      await cdp.send('Input.dispatchDragEvent', { type: type, x: to.left, y: to.y, data: data });
    }
    await at.frame.evaluate(function () { return new Promise(function (r) { setTimeout(r, 30); }); });
  }
  await t.test('a mail\'s paragraphs', async function () {
    await show(at, [['p', 'Alpha beta.']]);
    await drop({ 'text/html': '<p class="MsoNormal">One end<o:p></o:p></p><p class="MsoNormal">Two start</p>', 'text/plain': 'One end\r\n\r\nTwo start\r\n' }, await find(at, EDITABLE, 0, 'beta'));
    assert.deepEqual(await blocks(at), ['p:Alpha One end', 'p:Two start beta.']);
  });
  await t.test('HTML with no plain text of its own: the browser puts it in, its words apart', async function () {
    await show(at, [['p', 'Alpha beta.']]);
    await drop({ 'text/html': TWO }, await find(at, EDITABLE, 0, 'beta'));
    assert.match((await blocks(at)).join(' '), /One \**end\** Two start/);
  });
  await t.test('nothing goes in a finished draft', async function () {
    await show(at, [['p', 'Alpha beta.']]);
    await at.frame.evaluate(function () { window.WriteOnApp.markDraftFinished(window.WriteOnApp.getDoc().id); });
    await drop({ 'text/html': TWO, 'text/plain': 'One end\n\nTwo start' }, await find(at, EDITABLE, 0, 'beta'));
    assert.deepEqual(await blocks(at), ['p:Alpha beta.']);
  });
});

var PIECES = 'a {red || blue} b ^[An aside.] c [the *tide*](https://example.com/) d {~~gone~~} e ![Cap](' + PICTURE + ') f';
var CELLS = '| Boat | Berth |\n|---|---|\n| Curlew sold | 4 |';

/** From: [paragraph, words]. To: [paragraph, words it is dropped before], or 'end' for after them. */
var WITHIN = [
  ['forward in its paragraph', [['p', 'One two three four.']], [0, 'two'], [0, 'four'], ['p:One three two four.']],
  ['back in its paragraph', [['p', 'One two three four.']], [0, 'three'], [0, 'two'], ['p:One three two four.']],
  ['to the end of its paragraph', [['p', 'One two three']], [0, 'one'.toUpperCase()[0] + 'ne'], [0, 'three', 'end'], ['p:two three One']],
  ['onto itself', [['p', 'One two three.']], [0, 'two three'], [0, 'wo'], ['p:One two three.']],
  ['to another paragraph', [['p', 'One **two** three.'], ['p', 'Four five.']], [0, 'two'], [1, 'five'], ['p:One three.', 'p:Four **two** five.']],
  ['all of a paragraph', [['p', 'One *two*'], ['p', 'Three.']], [0, 'One two'], [1, 'Three'], ['p:', 'p:One *two* Three.']],
  ['part of a word', [['p', 'The boats come.'], ['p', 'Boat went.']], [0, 's'], [1, ' went'], ['p:The boat come.', 'p:Boats went.']],
  ['a hard line break to a heading', [['p', 'One\\\ntwo three.'], ['h2', 'Four']], [0, 'Onetwo'], [1, 'Four'], ['p:three.', 'h2:One two Four']],
  ['words of a quotation', [['quote', '“One two three.”'], ['p', 'Four.']], [0, 'two'], [1, 'Four'], ['quote:“One three.”', 'p:two Four.']],
  ['into a quotation', [['p', 'Four five.'], ['quote', '“One two.”']], [0, 'five'], [1, 'two'], ['p:Four.', 'quote:“One five two.”']],
  ['into code', [['p', 'One **two** three.'], ['code', 'x = 1;\ny;']], [0, 'two'], [1, 'y'], ['p:One three.', 'code:x = 1;\ntwoy;']],
  ['out of code', [['code', 'x = 1;\ny;'], ['p', 'One two.']], [0, 'x = 1'], [1, 'two'], ['code:;\ny;', 'p:One x = 1 two.']],
  ['within code', [['code', 'ab\ncd\nef']], [0, 'ab\n'], [0, 'ef'], ['code:cd\nab\nef']],
  ['from the first heading', [['h1', 'Harbour lights'], ['p', 'One.']], [0, 'lights'], [1, 'One'], ['h1:Harbour', 'p:lights One.']]
];

/** Words within the page: the points to press on and to drop at. */
async function within(at, from, to, selector) {
  var target = await find(at, (selector || [])[1] || EDITABLE, to[0], to[1]);
  var start = await find(at, (selector || [])[0] || EDITABLE, from[0], from[1], true);
  return [start, { x: to[2] === 'end' ? target.right : target.left, y: target.y }];
}

test('words dragged within the page move, neither lost nor doubled', async function (t) {
  var at = await open('alone');
  for (var c of WITHIN) {
    await t.test(c[0], async function () {
      await show(at, c[1]);
      await drag.apply(null, [at].concat(await within(at, c[2], c[3])));
      assert.deepEqual(await blocks(at), c[4]);
      if (c[0] !== 'onto itself') assert.deepEqual(await undone(at), [1].concat(asGiven(c[1])), 'one step');
    });
  }
  await t.test('the draft\'s name follows its first heading', async function () {
    await show(at, [['h1', 'Harbour lights'], ['p', 'One.']]);
    await drag.apply(null, [at].concat(await within(at, [0, 'lights'], [1, 'One'])));
    assert.equal(await title(at), 'Harbour');
  });
  await t.test('and moving the mouse afterwards selects no paragraphs', async function () {
    await at.page.mouse.move(700, 300, { steps: 4 });
    assert.equal(await at.frame.evaluate(function () { return Boolean(window.WriteOnApp.getState().multiBlockSelection); }), false);
  });
});

test('a take, a note, a link, ghosted words and a picture move with the words they are in', async function (t) {
  var at = await open('alone');
  async function all(to) {
    await show(at, [['p', 'Zero ' + PIECES + ' end.'], ['p', 'Four five.'], ['code', 'x;'], ['table', CELLS]]);
    // from "a " to " f": the picture stands on a line of its own, so the last words are pressed on
    var spot = to;
    await at.frame.evaluate(function () {
      var box = document.querySelector('#editorContainer .wo-editable');
      box.focus();
      var first = box.firstChild;
      while (first.nodeType !== 3 || first.nodeValue.indexOf('Zero') === -1) first = first.nextSibling || first.firstChild;
      var last = box.lastChild;
      while (last.nodeType !== 3 || last.nodeValue.indexOf(' end.') === -1) last = last.previousSibling;
      var range = document.createRange();
      range.setStart(first, first.nodeValue.indexOf('a'));
      range.setEnd(last, last.nodeValue.indexOf(' end.'));
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    var from = await at.frame.evaluate(function () {
      var r = window.getSelection().getRangeAt(0).getClientRects()[0];
      return { x: r.left + 4, y: r.top + r.height / 2 };
    });
    var target = typeof spot === 'string'
      ? await at.page.locator(spot).boundingBox().then(function (b) { return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })
      : await find(at, spot[2] || EDITABLE, spot[0], spot[1]).then(function (p) { return { x: p.left, y: p.y }; });
    await drag(at, from, target);
    return blocks(at);
  }
  await t.test('to another paragraph', async function () {
    assert.deepEqual((await all([1, 'five'])).slice(0, 2), ['p:Zero end.', 'p:Four ' + PIECES + ' five.']);
  });
  await t.test('within its own', async function () {
    assert.equal((await all([0, 'Zero']))[0], 'p:' + PIECES + ' Zero end.');
  });
  await t.test('to code, as they are written', async function () {
    var now = await all([2, 'x']);
    assert.deepEqual([now[0], now[2]], ['p:Zero end.', 'code:' + PIECES + 'x;']);
  });
  await t.test('to a table\'s cell', async function () {
    var now = await all([2, 'Curlew', CELL]);
    assert.equal(now[0], 'p:Zero end.');
    var cell = await at.frame.evaluate(function () { return window.WriteOnTables.parse(window.WriteOnApp.getDoc().blocks[3].variants[0]).rows[1][0]; });
    assert.equal(cell, PIECES + ' Curlew sold');
  });
  await t.test('but not to the title, which would lose them: nothing moves, and it says so', async function () {
    var now = await all('#docTitleInput');
    assert.equal(now[0], 'p:Zero ' + PIECES + ' end.');
    assert.equal(await title(at), 'Harbour');
    assert.match(await at.page.locator('#toastContainer').textContent(), /only words/);
  });
  await t.test('to an Overflow note, as they are written', async function () {
    await at.frame.evaluate(function () { if (document.getElementById('overflowDrawer').classList.contains('wo-hidden') || !document.getElementById('overflowInput').getClientRects().length) window.WriteOnApp.toggleOverflowDrawer(true); });
    await at.page.waitForTimeout(400);
    var now = await all('#overflowInput');
    assert.equal(now[0], 'p:Zero end.');
    assert.equal(await at.page.locator('#overflowInput').inputValue(), PIECES);
    await at.page.locator('#overflowInput').fill('');
    await at.frame.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(false); });
  });
});

test('with the key that copies, words dragged within the page are copied', async function () {
  var at = await open('alone');
  await show(at, [['p', 'One {two || too} three.'], ['p', 'Four five.']]);
  await drag.apply(null, [at].concat(await within(at, [0, 'three'], [1, 'five']), 'Control'));
  assert.deepEqual(await blocks(at), ['p:One {two || too} three.', 'p:Four three five.']);
  await drag.apply(null, [at].concat(await within(at, [0, 'three'], [0, 'One']), 'Control'));
  assert.deepEqual(await blocks(at), ['p:three One {two || too} three.', 'p:Four three five.']);
});

test('words move between a paragraph, a table\'s cells, the title and Overflow', async function (t) {
  var at = await open('alone');
  async function box(selector) { return at.page.locator(selector).boundingBox(); }
  await t.test('a paragraph to a cell and back', async function () {
    await show(at, [['p', 'One **two** three.'], ['table', CELLS]]);
    await drag.apply(null, [at].concat(await within(at, [0, 'two'], [2, 'sold'], [EDITABLE, CELL])));
    assert.deepEqual(await blocks(at), ['p:One three.', 'table:| Boat | Berth |\n|---|---|\n| Curlew **two** sold | 4 |']);
    await at.page.locator(CELL).nth(2).click();
    await drag.apply(null, [at].concat(await within(at, [2, 'Curlew'], [0, 'three'], [CELL, EDITABLE])));
    assert.deepEqual(await blocks(at), ['p:One Curlew three.', 'table:| Boat | Berth |\n|---|---|\n| **two** sold | 4 |']);
  });
  await t.test('one cell to another, and within one', async function () {
    await show(at, [['table', CELLS]]);
    await at.page.locator(CELL).nth(2).click();
    await drag.apply(null, [at].concat(await within(at, [2, 'sold'], [3, '4'], [CELL, CELL])));
    assert.deepEqual(await blocks(at), ['table:| Boat | Berth |\n|---|---|\n| Curlew | sold 4 |']);
    await drag.apply(null, [at].concat(await within(at, [3, '4'], [3, 'sold'], [CELL, CELL])));
    assert.deepEqual(await blocks(at), ['table:| Boat | Berth |\n|---|---|\n| Curlew | 4 sold |']);
    assert.equal((await undone(at))[0], 2);
  });
  await t.test('a paragraph to the title', async function () {
    await show(at, [['p', 'One **two** three.']]);
    var bar = await box('#docTitleInput');
    var move = await within(at, [0, 'two'], [0, 'three']);
    await drag(at, move[0], { x: bar.x + 1, y: bar.y + bar.height / 2 });
    assert.deepEqual([await title(at)].concat(await blocks(at)), ['two Harbour', 'p:One three.']);
    assert.deepEqual(await undone(at), [1, 'p:One **two** three.']);
    assert.equal(await title(at), 'Harbour');
  });
  await t.test('the title to a paragraph', async function () {
    await show(at, [['p', 'One three.']]);
    await at.frame.evaluate(function () { var f = document.getElementById('docTitleInput'); f.value = 'Harbour lights'; f.dispatchEvent(new Event('input', { bubbles: true })); f.focus(); f.setSelectionRange(0, 7); });
    var bar = await box('#docTitleInput');
    var to = await find(at, EDITABLE, 0, 'three');
    await drag(at, { x: bar.x + 12, y: bar.y + bar.height / 2 }, { x: to.left, y: to.y });
    assert.deepEqual([await title(at)].concat(await blocks(at)), ['lights', 'p:One Harbour three.']);
    assert.deepEqual(await undone(at), [1, 'p:One three.']);
    assert.equal(await title(at), 'Harbour lights');
  });
  await t.test('an Overflow card\'s words to a paragraph: part of them, then the rest, and the card goes', async function () {
    await show(at, [['p', 'One three.']]);
    await at.frame.evaluate(function () {
      window.WriteOnApp.getDoc().overflow.push({ id: 'card', text: 'spare words', createdAt: 1 });
      window.WriteOnApp.toggleOverflowDrawer(true);
    });
    await at.page.waitForTimeout(400);
    async function fromCard(start, end) {
      await at.page.locator('.wo-card-text').first().click();
      await at.frame.evaluate(function (r) { document.querySelector('.wo-card-editor').setSelectionRange(r[0], r[1]); }, [start, end]);
      var card = await box('.wo-card-editor');
      var to = await find(at, EDITABLE, 0, 'three');
      await drag(at, { x: card.x + 20, y: card.y + 16 }, { x: to.left, y: to.y });
    }
    function cards() { return at.frame.evaluate(function () { return window.WriteOnApp.getDoc().overflow.map(function (c) { return c.text; }); }); }
    await fromCard(0, 5);
    assert.deepEqual([await cards()].concat(await blocks(at)), [['words'], 'p:One spare three.']);
    await fromCard(0, 5);
    assert.deepEqual([await cards()].concat(await blocks(at)), [[], 'p:One spare words three.']);
    assert.deepEqual(await undone(at), [2, 'p:One three.']);
    assert.deepEqual(await cards(), ['spare words'], 'Undo gives the card its words back');
  });
});

test('a picture\'s file goes in as it did', async function () {
  var at = await open('alone');
  await show(at, [['p', 'One three.']]);
  await at.frame.evaluate(function (uri) {
    var bytes = Uint8Array.from(window.atob(uri.split(',')[1]), function (c) { return c.charCodeAt(0); });
    var data = new DataTransfer();
    data.items.add(new File([bytes], 'boat.png', { type: 'image/png' }));
    document.querySelector('#editorContainer .wo-editable').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, PICTURE);
  await at.frame.waitForFunction(function () { return JSON.stringify(window.WriteOnApp.getDoc().blocks).indexOf('![boat]') !== -1; });
});
