'use strict';

// Typing in ghosted words (ADR 0098, stream #420) in Chromium, with real keys, a mouse, a finger and an input
// method's own events, at a phone's, an iPad's and a desktop's width, in Edits, Review and Write. What each place,
// key and paste leaves is held in tests/ghost-typing.e2e.test.js, and edits at random in
// tests/ghost-edits.journey.test.js; here it is what only a browser can say: where a press and an arrow put the
// caret, which side a letter goes, that the caret shows, and where the menu is.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var SIZES = {
  desktop: { viewport: { width: 1280, height: 900 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }
};
var M = 'front {~~ghost~~} and';
var LINE = 'ghosted words that go on over more than one line of the page, so that there are lines of them to go through ';

async function open(md, size, mode, theme) {
  var context = await app.browser.newContext(SIZES[size]);
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  if (theme) await page.addInitScript(function (name) { localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: name })); }, theme);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  // Letters' places are the same everywhere only unhinted, in a face that has loaded.
  await page.addStyleTag({ content: '.wo-editor-blocks { text-rendering: geometricPrecision !important; }' });
  await page.evaluate(function (given) {
    var App = window.WriteOnApp;
    var piece = window.WriteOnCore.parseWorkingMarkdown(given.md, { title: 'Harbour' });
    App.getState().docs.unshift(piece);
    App.switchDraft(piece.id);
    App.setViewMode(given.mode);
    App.toggleLabDrawer(false); // on a phone Review opens it over the page
  }, { md: md, mode: mode || 'edits' });
  await page.evaluate(function () { return document.fonts.ready; });
  await settled(page);
  return page;
}

/** Two frames: what follows a press has happened. */
function settled(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, 0); }); }); }); });
}

async function press(page, keys) {
  for (var key of [].concat(keys)) {
    await page.keyboard.press(key);
    await settled(page);
  }
}

function texts(page) { return page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; }); }); }

async function first(page) { return (await texts(page))[0]; }

/** What a paragraph shows, as it is read. */
function shown(page) { return page.evaluate(function () { return document.querySelector('.wo-editable').innerText.replace(/[\u200B\u00A0]/g, function (c) { return c === '\u200B' ? '' : ' '; }); }); }

/** Where letter `at` of the paragraph's text `words` is. */
function letter(page, words, at) {
  return page.evaluate(function (want) {
    var walker = document.createTreeWalker(document.getElementById('editorContainer'), 4);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      var from = node.data.indexOf(want.words);
      if (from === -1) continue;
      var range = document.createRange();
      range.setStart(node, from + want.at);
      range.setEnd(node, from + want.at + 1);
      var r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width, y: (r.top + r.bottom) / 2 };
    }
    return null;
  }, { words: words, at: at });
}

/** A press at `x`, `y`, and what the page does for it done: the focus is in the words. */
async function pressAt(page, size, x, y) {
  if (SIZES[size].hasTouch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.waitForFunction(function () { return document.activeElement.matches('.wo-editable') && window.getSelection().rangeCount; });
  await settled(page);
}

/** The menu's box and the caret's line, or null when the menu is shut; and whether the look says the caret is in. */
function state(page) {
  return page.evaluate(function () {
    var menu = document.getElementById('ghostPopover');
    var box = menu.getBoundingClientRect();
    var rects = window.getSelection().getRangeAt(0).getClientRects();
    var line = rects[rects.length - 1];
    return {
      menu: menu.classList.contains('wo-hidden') ? null : { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      caret: line ? { left: line.left, top: line.top, bottom: line.bottom } : null,
      inside: document.querySelectorAll('.wo-ghost.is-in').length,
      focus: document.activeElement.className,
      view: { width: window.innerWidth, height: window.innerHeight }
    };
  });
}

/** Puts the caret at the start of the paragraph. */
async function start(page, size) {
  var at = await letter(page, 'front', 0);
  await pressAt(page, size, at.left + 1, at.y);
  await press(page, 'Home');
}

Object.keys(SIZES).forEach(function (size) {
  ['edits', 'review'].forEach(function (mode) {
    test('the arrows go in and out one place at a time, and a letter goes where the look says, ' + size + ', ' + mode, async function () {
      var page = await open(M, size, mode);
      await start(page, size);
      await press(page, Array(6).fill('ArrowRight'));
      assert.equal((await state(page)).inside, 0, 'before them');
      await page.keyboard.type('1');
      await press(page, 'ArrowRight');
      assert.equal((await state(page)).inside, 1, 'in them, at the same place');
      await page.keyboard.type('2');
      await press(page, Array(5).fill('ArrowRight'));
      assert.equal((await state(page)).inside, 1, 'at their end');
      await page.keyboard.type('3');
      await press(page, 'ArrowRight');
      assert.equal((await state(page)).inside, 0, 'after them');
      await page.keyboard.type('4');
      assert.equal(await first(page), 'front 1{~~2ghost3~~}4 and');
      await press(page, ['ArrowLeft', 'ArrowLeft', 'ArrowLeft']); // over the 4, in, over the 3
      await page.keyboard.type('5');
      await press(page, ['ArrowLeft'].concat(Array(7).fill('ArrowLeft')));
      await page.keyboard.type('6');
      assert.equal(await first(page), 'front 16{~~2ghost53~~}4 and');
      await page.context().close();
    });

    test('a press on a ghosted letter is in them, with the menu by the caret; one beside them is not, ' + size + ', ' + mode, async function () {
      var page = await open('front {~~' + LINE + '~~} and after\n\nNext', size, mode);
      var spots = [['ghosted', 0, 0.2], ['there are', 2, 0.3], ['through ', 6, 0.7]];
      for (var spot of spots) {
        await press(page, 'Escape'); // the menu, where it is over the next line
        var at = await letter(page, spot[0], spot[1]);
        await pressAt(page, size, at.left + at.width * spot[2], at.y);
        var now = await state(page);
        assert.equal(now.inside, 1, spot[0]);
        assert.ok(now.menu, 'the menu is open');
        assert.match(now.focus, /wo-editable/, 'and hasn’t taken the focus');
        assert.ok(now.menu.bottom <= now.caret.top || now.menu.top >= now.caret.bottom, 'nor covered the caret: ' + JSON.stringify(now));
        assert.ok(now.menu.left >= 0 && now.menu.right <= now.view.width && now.menu.top >= 0 && now.menu.bottom <= now.view.height, 'and is on the screen: ' + JSON.stringify(now));
      }
      await page.keyboard.type('Z');
      await settled(page);
      assert.equal((await state(page)).menu, null, 'gone as soon as something is typed');
      assert.equal(await first(page), 'front {~~' + LINE.replace('through ', 'throughZ ') + '~~} and after');
      var beside = await letter(page, ' and after', 1);
      await pressAt(page, size, beside.left - 1, beside.y);
      now = await state(page);
      assert.deepEqual([now.inside, now.menu], [0, null]);
      await page.keyboard.type('Y');
      assert.match(await first(page), /~~\} ?Y ?and after$/);
      await page.context().close();
    });
  });

  test('in Write, what is typed beside ghosted words shows at once, and nothing reaches them, ' + size, async function () {
    var page = await open('front, {~~ghost~~} and', size, 'write');
    await start(page, size);
    await press(page, Array(6).fill('ArrowRight'));
    await page.keyboard.type(' one');
    assert.equal(await shown(page), 'front, one and');
    await press(page, ['ArrowRight']);
    await page.keyboard.type('two ');
    assert.equal(await shown(page), 'front, one two and');
    assert.match(await first(page), /\{~~ghost~~\}/);
    await press(page, Array(4).fill('Backspace'));
    await press(page, Array(3).fill('Delete'));
    await press(page, Array(30).fill('Backspace'));
    assert.equal((await first(page)).trim(), '{~~ghost~~}');
    await page.keyboard.type('New');
    assert.equal(await shown(page), 'New');
    assert.match(await first(page), /^(New ?\{~~ghost~~\}| ?\{~~ghost~~\}New)$/);
    await page.context().close();
  });
});

test('a letter typed in Edits by ghosted words, where the space hidden with them is, shows in Write without a redraw', async function () {
  var page = await open('front, {~~ghost~~} and', 'desktop');
  await start(page, 'desktop');
  await press(page, Array(7).fill('ArrowRight'));
  await page.keyboard.type('Zed');
  await page.evaluate(function () { window.WriteOnApp.setViewMode('write'); });
  assert.equal(await shown(page), 'front, Zed and');
  await page.context().close();
});

/** The colour the caret is drawn in: looked for as the browser draws it, for it blinks; null when none is found in `tries`. */
async function caretInk(page, tries) {
  var at = (await state(page)).caret;
  var clip = { x: Math.floor(at.left) - 1, y: Math.ceil(at.top) + 2, width: 4, height: Math.floor(at.bottom - at.top) - 4 };
  var seen = null;
  for (var i = 0; i < tries && !(seen && seen.runs); i += 1) {
    var shot = await page.screenshot({ clip: clip, caret: 'initial' });
    seen = await page.evaluate(async function (png) {
      var image = new Image();
      image.src = 'data:image/png;base64,' + png;
      await image.decode();
      var canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      var draw = canvas.getContext('2d');
      draw.drawImage(image, 0, 0);
      var probe = document.createElement('span');
      probe.style.color = 'var(--wo-ink)';
      document.body.appendChild(probe);
      var ink = getComputedStyle(probe).color.match(/\d+/g).slice(0, 3).map(Number);
      probe.remove();
      // A column that is all the page's ink, top to bottom: no letter of these is, and no faint one.
      var runs = 0;
      for (var x = 0; x < image.width; x += 1) {
        var data = draw.getImageData(x, 0, 1, image.height).data;
        var whole = true;
        for (var p = 0; p < data.length; p += 4) whole = whole && ink.every(function (c, k) { return Math.abs(c - data[p + k]) < 24; });
        if (whole) runs += 1;
      }
      return { runs: runs };
    }, shot.toString('base64'));
  }
  return seen && seen.runs > 0;
}

test('the caret in ghosted words is in full ink in every look, and in a paragraph ghosted whole', async function () {
  for (var theme of ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark']) {
    var page = await open('front {~~ghost~~} and\n\n:::ghost\nwhole words\n:::', 'desktop', 'edits', theme);
    await page.evaluate(function () { document.documentElement.style.setProperty('--wo-ghost-opacity', '0.35'); }); // the faintest there is
    for (var words of ['ghost', 'whole']) {
      var at = await letter(page, words, 1);
      await pressAt(page, 'desktop', at.right - 1, at.y);
      await press(page, 'ArrowLeft'); // a key shows it, and shuts the menu
      await page.mouse.move(5, 5);
      assert.ok(await caretInk(page, 30), theme + ', ' + words);
    }
    await page.context().close();
  }
});

test('Up and Down go through a long ghosted passage line by line, and the caret is in it', async function () {
  for (var size of Object.keys(SIZES)) {
    var page = await open('front {~~' + LINE + LINE + '~~} and after\n\nNext', size);
    await start(page, size);
    await press(page, ['ArrowRight', 'ArrowRight']);
    var lines = await page.evaluate(function () {
      var range = document.createRange();
      range.selectNodeContents(document.querySelector('.wo-editable'));
      return window.WriteOnLineNav.groupLines(range.getClientRects()).map(function (l) { return (l.top + l.bottom) / 2; });
    });
    for (var i = 1; i < lines.length - 1; i += 1) {
      await press(page, 'ArrowDown');
      var now = await state(page);
      assert.ok(Math.abs((now.caret.top + now.caret.bottom) / 2 - lines[i]) < 6, size + ', line ' + i + ': ' + JSON.stringify([now.caret, lines]));
      assert.equal(now.inside, 1, size + ', line ' + i);
    }
    await press(page, Array(lines.length - 2).fill('ArrowUp'));
    now = await state(page);
    assert.ok(Math.abs((now.caret.top + now.caret.bottom) / 2 - lines[0]) < 6, size + ', back to the first');
    await page.context().close();
  }
});

test('an input method composes in ghosted words, at their edges, and over words chosen', async function () {
  // [what, the paragraph, the keys before; the words as they are composed; the draft after, `¦` typed then]
  var CASES = [
    ['in them', M, 8, 0, ['h', 'ha'], 'front {~~ghaâ¦host~~} and'],
    ['at their start', M, 7, 0, ['h', 'ha'], 'front {~~haâ¦ghost~~} and'],
    ['before them', M, 6, 0, ['h', 'ha'], 'front haâ¦{~~ghost~~} and'],
    ['at their end', M, 12, 0, ['h', 'ha'], 'front {~~ghosthaâ¦~~} and'],
    ['after them', M, 13, 0, ['h', 'ha'], 'front {~~ghost~~}haâ¦ and'],
    ['over all of them', M, 7, 5, ['h', 'ha'], 'front {~~haâ¦~~} and'],
    ['over their end', M, 10, 4, ['h', 'ha'], 'front {~~ghohaâ¦~~}nd'],
    ['over their start', M, 4, 4, ['h', 'ha'], 'fronhaâ¦{~~ost~~} and']
  ];
  for (var size of ['phone', 'desktop']) {
    for (var one of CASES) {
      var page = await open(one[1], size);
      await start(page, size);
      await press(page, Array(one[2]).fill('ArrowRight'));
      await press(page, Array(one[3]).fill('Shift+ArrowRight'));
      var ime = await page.context().newCDPSession(page);
      for (var words of one[4]) {
        await ime.send('Input.imeSetComposition', { text: words, selectionStart: words.length, selectionEnd: words.length });
        await settled(page);
      }
      await ime.send('Input.insertText', { text: one[4][one[4].length - 1] + 'â' });
      await settled(page);
      await page.keyboard.type('¦');
      await settled(page);
      assert.equal(await first(page), one[5], size + ', ' + one[0]);
      await press(page, 'Control+z');
      assert.equal(await first(page), one[1], size + ', ' + one[0] + ', undone');
      await page.context().close();
    }
  }
});

test('a phone’s keyboard takes a word back to change it: deleted letter by letter, ghosted words go, and the word beside them alone', async function () {
  // [what, the text composed again: from, to; the draft once it is all gone]
  for (var one of [['all of them', 6, 11, 'front  and'], ['the word after them', 12, 15, 'front {~~ghost~~} '], ['the word before them', 0, 5, ' {~~ghost~~} and']]) {
    var page = await open(M, 'phone');
    await start(page, 'phone');
    await press(page, Array(one[1] === 6 ? 9 : one[1] ? 15 : 2).fill('ArrowRight'));
    var ime = await page.context().newCDPSession(page);
    var left = ['abc', 'ab', 'a', ''];
    for (var i = 0; i < left.length; i += 1) {
      var how = { text: left[i], selectionStart: left[i].length, selectionEnd: left[i].length };
      if (!i) Object.assign(how, { replacementStart: one[1], replacementEnd: one[2] });
      await ime.send('Input.imeSetComposition', how);
      await settled(page);
    }
    await ime.send('Input.insertText', { text: '' });
    await settled(page);
    assert.equal(await first(page), one[3], one[0]);
    await page.context().close();
  }
});

test('the menu’s buttons act with the caret still in the page, and Undo and Redo put it back', async function () {
  for (var size of Object.keys(SIZES)) {
    var page = await open(M, size);
    var at = await letter(page, 'ghost', 2);
    await pressAt(page, size, at.left + 1, at.y);
    var button = await page.locator('#ghostRestoreBtn').boundingBox();
    if (SIZES[size].hasTouch) await page.touchscreen.tap(button.x + 10, button.y + 10);
    else await page.mouse.click(button.x + 10, button.y + 10);
    await page.waitForFunction(function () { return window.WriteOnApp.getDoc().blocks[0].variants[0] === 'front ghost and'; });
    await settled(page);
    await page.keyboard.type('X');
    assert.equal(await first(page), 'front ghXost and', size);
    await press(page, ['Control+z', 'Control+z']);
    assert.equal(await first(page), M);
    await page.evaluate(function () { window.WriteOnApp.getState().lastTypingUndoAt = 0; }); // as after a pause: a step of its own
    await page.keyboard.type('Y');
    assert.equal(await first(page), 'front {~~ghYost~~} and', size + ': the caret is in them again');
    await press(page, ['Enter', 'Control+z', 'Control+z', 'Control+y']);
    await page.keyboard.type('Z');
    assert.equal(await first(page), 'front {~~ghYZost~~} and', size);
    await page.context().close();
  }
});
