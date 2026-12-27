'use strict';

// Words cut and copied with the real keys, the right-click menu and the browser's own clipboard (stream
// #188, cut-keeps; docs/adr/0089): pasted in the app they are as they were written, with every take, note,
// link and picture; another app gets the words that show, and nothing a writer hasn't shown.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
var PIECES = 'a {red || blue} b ^[An aside.] c [the *tide*](https://example.com/) d {~~gone~~} e $x^2$ [@heron] f';
var EDITABLE = '#editorContainer .wo-editable';
var CELL = '#editorContainer .wo-cell';
var TABLE = '| Boat | Berth |\n|---|---|\n| Curlew | 4 |';
var shared = null;

test.after(function () { return shared && shared.context().close(); });

async function newPage(context) {
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return page;
}

async function open() {
  if (!shared) shared = await newPage(await app.browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }));
  return shared;
}

/** A new draft of these blocks: [type, text], or a block's own fields. */
function show(page, list) {
  return page.evaluate(function (given) {
    var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
    draft.blocks = given.map(function (b, i) {
      return Object.assign({ id: 'b' + i + Math.random(), activeVariant: 0 }, Array.isArray(b) ? { type: b[0], variants: [b[1]] } : b);
    });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
    window.WriteOnApp.getState().undoStack.length = 0;
    return draft.id;
  }, list);
}

function blocks(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
  });
}

/** Undo until nothing is left: how many steps there were, and what is there then. */
function undone(page) {
  return page.evaluate(function () {
    var steps = 0;
    while (window.WriteOnApp.performUndo()) steps += 1;
    return [steps].concat(window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; }));
  });
}

/** Select from the first of `words` to the last of `until` (or of `words`) in the nth place to write. */
function select(page, n, words, until, selector) {
  return page.evaluate(function (a) {
    var box = document.querySelectorAll(a.selector)[a.n];
    box.focus();
    var all = [];
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      for (var i = 0; i < node.nodeValue.length; i += 1) all.push([node, i]);
    }
    var text = box.textContent;
    var from = text.indexOf(a.words);
    var last = a.until ? text.lastIndexOf(a.until) + a.until.length : from + a.words.length;
    if (from === -1 || last < from) throw new Error('no ' + a.words + ' in ' + text);
    var range = document.createRange();
    range.setStart(all[from][0], all[from][1]);
    range.setEnd(all[last - 1][0], all[last - 1][1] + 1);
    // A selection that goes on past a piece begins before it: a browser starts none inside one.
    var piece = a.until && range.startContainer.parentElement.closest('[contenteditable="false"]');
    if (piece) range.setStartBefore(piece);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  }, { selector: selector || EDITABLE, n: n, words: words, until: until });
}

/** The caret just before `words` in the nth place to write, or at its end. */
async function caret(page, n, words, selector) {
  if (words) await select(page, n, words, '', selector);
  else await page.evaluate(function (a) { document.querySelectorAll(a[0])[a[1]].focus(); window.getSelection().selectAllChildren(document.querySelectorAll(a[0])[a[1]]); }, [selector || EDITABLE, n]);
  await page.evaluate(function (start) { window.getSelection()[start ? 'collapseToStart' : 'collapseToEnd'](); }, Boolean(words));
}

function keys(page, combination) { return page.keyboard.press(combination); }

/** An item of the right-click menu, on what is selected or on the caret's place. */
async function menu(page, id) {
  var at = await page.evaluate(function () {
    var range = window.getSelection().getRangeAt(0);
    var r = Array.from(range.getClientRects()).pop() || (range.startContainer.parentElement || document.body).getBoundingClientRect();
    return { x: range.collapsed ? r.left : r.right - 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.locator(id).click();
  await page.waitForFunction(function () { return document.getElementById('contextMenu').classList.contains('wo-hidden'); });
  await page.waitForTimeout(60);
}

function clipboard(page) {
  return page.evaluate(async function () {
    var item = (await navigator.clipboard.read())[0];
    var out = {};
    for (var type of item.types) out[type] = await (await item.getType(type)).text();
    return out;
  });
}

function toast(page) { return page.locator('#toastContainer').textContent(); }

var WAYS = {
  'the keys': { cut: function (page) { return keys(page, 'Control+x'); }, copy: function (page) { return keys(page, 'Control+c'); }, paste: function (page) { return keys(page, 'Control+v'); } },
  'the menu': { cut: function (page) { return menu(page, '#ctxCutBtn'); }, copy: function (page) { return menu(page, '#ctxCopyBtn'); }, paste: function (page) { return menu(page, '#ctxPasteBtn'); } }
};

test('words cut or copied and pasted keep all they hold', async function (t) {
  var page = await open();
  for (var way of Object.keys(WAYS)) {
    var by = WAYS[way];
    await t.test('cut to another paragraph, by ' + way, async function () {
      var before = [['p', 'Zero ' + PIECES + ' end.'], ['p', 'Four five.']];
      await show(page, before);
      await select(page, 0, 'a ', ' f');
      await by.cut(page);
      assert.deepEqual(await blocks(page), ['p:Zero  end.', 'p:Four five.']);
      await caret(page, 1, 'five');
      await by.paste(page);
      assert.deepEqual(await blocks(page), ['p:Zero  end.', 'p:Four ' + PIECES + 'five.']);
      assert.deepEqual(await undone(page), [2, 'p:' + before[0][1], 'p:Four five.'], 'a step for the cut and one for the paste');
    });
    await t.test('copied and pasted twice, by ' + way, async function () {
      await show(page, [['p', 'One {two || too} three.'], ['p', 'End.']]);
      await select(page, 0, 'two', ' three');
      await by.copy(page);
      await caret(page, 1, 'End');
      await by.paste(page);
      await caret(page, 1, 'End');
      await by.paste(page);
      assert.deepEqual(await blocks(page), ['p:One {two || too} three.', 'p:{two || too} three{two || too} threeEnd.']);
    });
  }
  await t.test('cut and put back where they were', async function () {
    for (var held of ['{red || blue} b ^[An aside.] {~~gone~~} c', '**bold a [the](https://example.com/) *tide* b** c', '*one two* **a b** `c d`']) {
      await show(page, [['p', 'Zero ' + held + ' words end.']]);
      await caret(page, 0, 'words'); // a selection by the keys, from here
      for (var i = 0; i < 9; i += 1) await keys(page, 'Shift+ArrowLeft');
      await keys(page, 'Control+x');
      assert.notEqual((await blocks(page))[0], 'p:Zero ' + held + ' words end.');
      await keys(page, 'Control+v');
      assert.deepEqual(await blocks(page), ['p:Zero ' + held + ' words end.']);
    }
  });
  await t.test('part of a link: both parts keep the address, and put back it is one link', async function () {
    var WHOLE = ['Zero [the long tide](https://example.com/) end.', 'Zero **bold [the *long* tide](https://example.com/) b** end.', 'Zero ~~[the long tide](https://example.com/) b~~ end.'];
    for (var md of WHOLE) {
      for (var words of ['long', 'the ', ' tide']) {
        await show(page, [['p', md], ['p', 'End.']]);
        await select(page, 0, words);
        await keys(page, 'Control+x');
        assert.match((await blocks(page))[0], /\]\(https:\/\/example\.com\/\)/, 'what stays: ' + words);
        await keys(page, 'Control+v');
        assert.equal((await blocks(page))[0], 'p:' + md, 'put back: ' + words);
        await caret(page, 1, 'End');
        await keys(page, 'Control+v');
        assert.match((await blocks(page))[1], new RegExp('\\[.*' + words.trim() + '.*\\]\\(https://example\\.com/\\)'), 'elsewhere: ' + words);
      }
    }
  });
  await t.test('all of a paragraph, typed on from after a cut', async function () {
    await show(page, [['p', PIECES], ['p', 'Four']]);
    await caret(page, 0);
    await keys(page, 'Control+a');
    await keys(page, 'Control+x');
    assert.deepEqual(await blocks(page), ['p:', 'p:Four']);
    await page.keyboard.type('New');
    await caret(page, 1);
    await keys(page, 'Control+v');
    assert.deepEqual(await blocks(page), ['p:New', 'p:Four' + PIECES]);
  });
  await t.test('a piece the selection only reaches into goes whole', async function () {
    await show(page, [['p', 'One {two words || too} three.'], ['p', 'End.']]);
    await select(page, 0, 'One', 'two');
    await keys(page, 'Control+x');
    assert.deepEqual(await blocks(page), ['p: three.', 'p:End.']);
    await caret(page, 1, 'End');
    await keys(page, 'Control+v');
    assert.deepEqual(await blocks(page), ['p: three.', 'p:One {two words || too}End.']);
  });
  await t.test('but a word copied out of a take is a word', async function () {
    await show(page, [['p', 'One {two words || too} three.'], ['p', 'End.']]);
    await select(page, 0, 'words');
    await keys(page, 'Control+c');
    await caret(page, 1, 'End');
    await keys(page, 'Control+v');
    assert.equal((await blocks(page))[1], 'p:wordsEnd.');
  });
  await t.test('a picture on its own, with words under it or none', async function () {
    for (var picture of ['![Cap](' + PICTURE + ')', '![](' + PICTURE + ')', '![](wo-img://img_boat)']) {
      await show(page, [['p', 'One ' + picture + ' two.']]);
      await page.evaluate(function (uri) { window.WriteOnApp.getDoc().meta.images.img_boat = { id: 'img_boat', filename: 'boat.png', dataUri: uri }; }, PICTURE);
      await page.evaluate(function () {
        var box = document.querySelector('#editorContainer .wo-editable');
        var range = document.createRange();
        range.selectNode(box.querySelector('.wo-inline-image'));
        box.focus();
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
      });
      await keys(page, 'Control+x');
      assert.deepEqual(await blocks(page), ['p:One  two.']);
      await show(page, [['p', 'End.']]);
      await caret(page, 0, 'End');
      await keys(page, 'Control+v');
      assert.deepEqual(await blocks(page), ['p:' + picture + 'End.']);
      assert.equal(await page.evaluate(function () { return Object.keys(window.WriteOnApp.getDoc().meta.images).length; }), /wo-img/.test(picture) ? 1 : 0);
    }
  });
});

test('they go to and from every place to write', async function (t) {
  var page = await open();
  var HELD = '{two || too} [tide](https://example.com/) ^[Aside.] six';
  async function cutTo(list, n, words, selector) {
    await show(page, list);
    await select(page, 0, 'two', 'six');
    await keys(page, 'Control+x');
    await caret(page, n, words, selector);
    await keys(page, 'Control+v');
    return blocks(page);
  }
  for (var place of ['h2', 'ul', 'quote']) {
    await t.test('to and from ' + place, async function () {
      assert.deepEqual(await cutTo([['p', 'One ' + HELD + '.'], [place, 'Four five']], 1, 'five'), ['p:One .', place + ':Four ' + HELD + 'five']);
      assert.deepEqual(await cutTo([[place, 'One ' + HELD + '.'], ['p', 'Four five']], 1, 'five'), [place + ':One .', 'p:Four ' + HELD + 'five']);
    });
  }
  await t.test('to a table\'s cell', async function () {
    var now = await cutTo([['p', 'One ' + HELD + '.'], ['table', TABLE]], 3, '4', CELL);
    var cell = await page.evaluate(function () { return window.WriteOnTables.parse(window.WriteOnApp.getDoc().blocks[1].variants[0]).rows[1][1]; });
    assert.deepEqual([now[0], cell], ['p:One .', HELD + '4']);
  });
  await t.test('to code, as plain text, and it says what stayed behind', async function () {
    var now = await cutTo([['p', 'One ' + HELD + '.'], ['code', 'x;']], 1, 'x');
    assert.match(now[1], /^code:two tide *(Aside\.)? sixx;$/);
    assert.match(await toast(page), /Only the words went in/);
    await caret(page, 0);
    await keys(page, 'Control+v');
    assert.equal((await blocks(page))[0], 'p:One .' + HELD, 'and all of them are still there to paste');
  });
  await t.test('to the title, words only, and it says so', async function () {
    await show(page, [['p', 'One ' + HELD + '.']]);
    await select(page, 0, 'two', 'six');
    await keys(page, 'Control+x');
    await page.locator('#toastContainer').evaluate(function (node) { node.textContent = ''; });
    await page.locator('#docTitleInput').focus();
    await keys(page, 'End');
    await keys(page, 'Control+v');
    assert.match(await page.locator('#docTitleInput').inputValue(), /^Harbourtwo tide/);
    assert.match(await toast(page), /Only the words went in/);
  });
  await t.test('to an Overflow note and to Source, as they are written', async function () {
    await show(page, [['p', 'One ' + HELD + '.']]);
    await select(page, 0, 'two', 'six');
    await keys(page, 'Control+c');
    await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
    await page.waitForTimeout(400);
    await page.locator('#overflowInput').focus();
    await keys(page, 'Control+v');
    assert.equal(await page.locator('#overflowInput').inputValue(), HELD);
    await page.locator('#overflowInput').fill('');
    await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(false); window.WriteOnApp.toggleSourceMode(); });
    await page.locator('#sourceTextarea').focus();
    await keys(page, 'Control+End');
    await keys(page, 'Control+v');
    assert.equal((await page.locator('#sourceTextarea').inputValue()).split(HELD).length, 3);
    await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
    assert.match((await blocks(page)).join(' '), /Aside.*Aside/);
  });
  await t.test('to another draft, a picture\'s data with them', async function () {
    await show(page, [['p', 'One ![Cap](wo-img://img_boat) {two || too} three.']]);
    await page.evaluate(function (uri) {
      window.WriteOnApp.getDoc().meta.images.img_boat = { id: 'img_boat', filename: 'boat.png', dataUri: uri, cardWidth: 'wide' };
    }, PICTURE);
    await caret(page, 0);
    await keys(page, 'Control+a');
    await keys(page, 'Control+x');
    await show(page, [['p', 'Four.']]);
    await caret(page, 0, 'Four');
    await keys(page, 'Control+v');
    assert.deepEqual(await blocks(page), ['p:One ![Cap](wo-img://img_boat) {two || too} three.Four.']);
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.images.img_boat.cardWidth; }), 'wide');
  });
});

test('several paragraphs keep their other takes, their ghosted text and all in them', async function (t) {
  var page = await open();
  var THREE = [
    ['p', 'One {two || too}.'],
    { type: 'p', variants: ['Second.', 'Another second.'], activeVariant: 1 },
    { type: 'quote', variants: ['Ghosted.'], ghosted: true },
    ['p', 'Four five.']
  ];
  function facts() {
    return page.evaluate(function () {
      return window.WriteOnApp.getDoc().blocks.map(function (b) { return [b.type, b.variants, b.activeVariant, Boolean(b.ghosted)]; });
    });
  }
  var KEPT = [['p', ['One {two || too}.'], 0, false], ['p', ['Second.', 'Another second.'], 1, false], ['quote', ['Ghosted.'], 0, true]];
  var FOUR = ['p', ['Four five.'], 0, false];
  async function chooseThree() {
    await caret(page, 0);
    await keys(page, 'Shift+ArrowDown');
    await keys(page, 'Shift+ArrowDown');
  }
  await t.test('cut and pasted after another, by the keys', async function () {
    await show(page, THREE);
    await chooseThree();
    await keys(page, 'Control+x');
    assert.deepEqual(await facts(), [FOUR]);
    await caret(page, 0);
    await keys(page, 'Control+v');
    assert.deepEqual(await facts(), [FOUR].concat(KEPT));
    assert.equal((await undone(page))[0], 2);
    assert.deepEqual(await facts(), KEPT.concat([FOUR]));
  });
  await t.test('copied by the menu and pasted before it, then over some of them: each with an id of its own', async function () {
    await show(page, THREE);
    await chooseThree();
    await page.locator(EDITABLE).first().click({ button: 'right' });
    await page.locator('#ctxCopyBtn').click();
    await page.locator(EDITABLE).nth(3).click(); // no paragraph is selected now
    await caret(page, 3, 'Four');
    await menu(page, '#ctxPasteBtn');
    assert.deepEqual(await facts(), KEPT.concat(KEPT, [FOUR]));
    await chooseThree();
    await keys(page, 'Control+v');
    assert.deepEqual(await facts(), KEPT.concat(KEPT, [FOUR]));
    var ids = await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.id; }); });
    assert.equal(new Set(ids).size, 7);
  });
});

test('other apps get the words that show, and nothing else', async function (t) {
  var page = await open();
  var SECRETS = /SECRET|HIDDEN|%7B|data-|\|\||~~/;
  await t.test('one paragraph: the words and their look, no unused take, ghosted text or note in any form', async function () {
    await show(page, [['p', 'Say **bold** {one || SECRET} now {~~HIDDEN~~} side^[SECRET note] $x^2$ [link](https://example.com/) end.']]);
    for (var key of ['Control+c', 'Control+x']) {
      await caret(page, 0);
      await page.evaluate(function () { window.WriteOnApp.setViewMode && window.WriteOnApp.setViewMode('write'); });
      await keys(page, 'Control+a');
      await keys(page, key);
      var held = await clipboard(page);
      assert.deepEqual(Object.keys(held).sort(), ['text/html', 'text/plain']);
      assert.match(held['text/plain'], /^Say bold one now side/);
      assert.doesNotMatch(held['text/html'], /%22|data-|title=/, 'no attribute of the page\'s');
      assert.doesNotMatch(JSON.stringify(held).replace(/SECRET note/g, ''), SECRETS);
      assert.match(held['text/html'], /<strong[^>]*>bold<\/strong>/);
      assert.match(held['text/html'], /<a href="https:\/\/example.com\/"[^>]*>link<\/a>/);
    }
  });
  await t.test('the plain text is what the browser itself writes, to the letter', async function () {
    var TEXTS = { // as Chromium wrote them before the page wrote any
      'One {a || b} two  \u00a0three': 'One a two   three',
      '> \u201COne {a || b}\u201D two^[Aside.] end': 'One a\u201D twoAside. end'
    };
    TEXTS['One {a || b} ![Cap](' + PICTURE + ') two.'] = 'One a Cap\nCap\n two.';
    TEXTS['One {a || b}\\\nnew [@heron] `code` two $x^2$ {~~far ![Cap](' + PICTURE + ') off~~}.'] = 'One a\nnew (heron?) code two \nx\n2\n far Cap\nCap\n off.';
    for (var md of Object.keys(TEXTS)) {
      await show(page, [['p', 'x']]);
      await page.evaluate(function (text) {
        var draft = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Harbour' });
        window.WriteOnApp.getState().docs.push(draft);
        window.WriteOnApp.switchDraft(draft.id);
        window.WriteOnApp.setViewMode('edits');
      }, md);
      await caret(page, 0);
      await keys(page, 'Control+a');
      await keys(page, 'Control+c');
      assert.equal((await clipboard(page))['text/plain'], TEXTS[md]);
    }
  });
  await t.test('and the right-click menu gives the same words, with no ghosted text that Write view hides', async function () {
    await show(page, [['p', 'One {two || SECRET} and {~~HIDDEN~~} three.']]);
    await page.evaluate(function () { window.WriteOnApp.setViewMode('write'); });
    for (var id of ['#ctxCopyBtn', '#ctxCutBtn']) {
      await caret(page, 0);
      await keys(page, 'Control+a');
      await menu(page, id);
      assert.equal((await clipboard(page))['text/plain'].replace(/ +/g, ' '), 'One two and three.');
    }
    await keys(page, 'Control+v');
    assert.deepEqual(await blocks(page), ['p:One {two || SECRET} and {~~HIDDEN~~} three.']);
    await page.evaluate(function () { window.WriteOnApp.setViewMode('edits'); });
  });
  await t.test('several paragraphs: the Markdown that shows', async function () {
    await show(page, [['p', 'One {two || SECRET}.'], { type: 'p', variants: ['Shown.', 'SECRET.'] }, ['p', 'End.']]);
    await caret(page, 0);
    await keys(page, 'Shift+ArrowDown');
    await keys(page, 'Control+c');
    await page.waitForTimeout(50);
    var held = await clipboard(page);
    assert.equal(held['text/plain'], 'One two.\n\nShown.');
    assert.doesNotMatch(JSON.stringify(held), SECRETS);
  });
  await t.test('a later copy elsewhere wins', async function () {
    await show(page, [['p', 'One {two || too} three.'], ['p', 'End.']]);
    await select(page, 0, 'two');
    await keys(page, 'Control+c');
    await page.evaluate(function () { return navigator.clipboard.writeText('new'); });
    await caret(page, 1, 'End');
    await keys(page, 'Control+v');
    assert.equal((await blocks(page))[1], 'p:newEnd.');
  });
  await t.test('Ctrl+Shift+V, another window and a reload give the words that show', async function () {
    await show(page, [['p', 'One {two || too} three.'], ['p', 'End.']]);
    await select(page, 0, 'two');
    await keys(page, 'Control+c');
    await caret(page, 1, 'End');
    await keys(page, 'Control+Shift+v');
    assert.equal((await blocks(page))[1], 'p:twoEnd.');
    var other = await newPage(page.context());
    await show(other, [['p', 'End.']]);
    await caret(other, 0, 'End');
    await keys(other, 'Control+v');
    assert.deepEqual(await blocks(other), ['p:twoEnd.']);
    await other.close();
  });
  await t.test('nothing of what was cut is stored', async function () {
    await show(page, [['p', 'One {two || KEPTASIDE} three.']]);
    await select(page, 0, 'two');
    await keys(page, 'Control+x');
    assert.equal(await page.evaluate(function () {
      window.WriteOnApp.getState().undoStack.length = 0; // Undo and the day's first copy have it, as after any change
      window.WriteOnApp.getDoc().meta.historySnapshots = [];
      window.WriteOnApp.saveNow();
      return /KEPTASIDE/.test(JSON.stringify(localStorage) + JSON.stringify(window.WriteOnApp.getState()));
    }), false);
  });
});

test('a finished draft and Source copy as they did', async function () {
  var page = await open();
  await show(page, [['p', 'One {two || too} three.']]);
  await page.evaluate(function () { window.WriteOnApp.markDraftFinished(window.WriteOnApp.getDoc().id); });
  await select(page, 0, 'two');
  await keys(page, 'Control+c');
  await show(page, [['p', 'End.']]);
  await caret(page, 0, 'End');
  await keys(page, 'Control+v');
  assert.deepEqual(await blocks(page), ['p:twoEnd.']);
});

test('the draft is named after its first heading when words are pasted in it, or cut from it', async function () {
  var page = await open();
  function title() { return page.evaluate(function () { return window.WriteOnApp.getDoc().title; }); }
  await show(page, [['h1', 'Harbour lights'], ['p', 'One.']]);
  await page.evaluate(function () { return navigator.clipboard.writeText('old '); });
  await caret(page, 0, 'lights');
  await keys(page, 'Control+v');
  assert.equal(await title(), 'Harbour old lights');
  await select(page, 0, 'old ');
  await keys(page, 'Control+x');
  assert.equal(await title(), 'Harbour lights');
});
