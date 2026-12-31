'use strict';

// Notes to develop tucked away in Write (stream #420, brief T2; ADR 0097), in Chromium with real keys, mouse,
// touch and the browser's clipboard: out of sight once the caret has left, the dot by each way in, and every way
// words are deleted, typed over, cut, moved, joined or swept, none of which may take a note that isn't in sight.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var draft = require('./helpers/noted-draft.js');

var SIZES = {
  desktop: { viewport: { width: 1280, height: 900 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
};
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];

async function open(md, size) {
  var context = await app.browser.newContext(Object.assign({ permissions: ['clipboard-read', 'clipboard-write'] }, SIZES[size || 'desktop']));
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  // CI's Chromium hints letters: places in words are the same everywhere only unhinted, in a face that has loaded.
  await page.addStyleTag({ content: '.wo-editor-blocks { text-rendering: geometricPrecision !important; }' });
  await show(page, md);
  await page.evaluate(function () { return document.fonts.ready; });
  return page;
}

async function show(page, md) {
  await page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
    window.WriteOnApp.setViewMode('write', true);
    document.activeElement.blur();
  }, md);
}

function block(page, i) { return page.locator('#editorContainer .wo-block').nth(i); }
function box(page, i) { return block(page, i).locator('.wo-editable'); }

/** The Markdown of every paragraph. */
function kept(page) {
  return page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant].replace(/\u00a0/g, ' '); }); });
}

/** What a place shows, as a reader sees it. */
function seen(where) {
  return where.evaluate(function (node) { return node.innerText.replace(/[\u200B\u2060]/g, '').replace(/\u00a0/g, ' '); });
}

/** Where some words stand on the screen. */
function rectOf(where, words) {
  return where.evaluate(function (node, text) {
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (var t = walker.nextNode(); t; t = walker.nextNode()) {
      var at = t.data.indexOf(text);
      if (at === -1) continue;
      var range = document.createRange();
      range.setStart(t, at);
      range.setEnd(t, at + text.length);
      var r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, y: (r.top + r.bottom) / 2 };
    }
    return null;
  }, words);
}

/** Drag from the left of `from` to the right of `until`; `held` leaves the button down. */
async function drag(page, where, from, until, held) {
  var a = await rectOf(where, from);
  var b = await rectOf(where, until);
  await page.mouse.move(a.left + 0.5, a.y);
  await page.mouse.down();
  await page.mouse.move(b.right - 1, b.y, { steps: 4 });
  await page.mouse.move(b.right, b.y);
  if (!held) await release(page);
}

/**
 * Waits until the page has answered a press, which it does a moment after the press is over: the notes of every
 * block the writer is in, or has chosen, are in sight, and, with no menu or find bar open, those of every other
 * block are not. With `on`, a place the press puts the focus in, that has happened too.
 */
async function answered(page, on) {
  if (on) await on.evaluate(function (node) {
    return new Promise(function (done) {
      (function look() { if (node.contains(document.activeElement)) done(); else requestAnimationFrame(look); })();
    });
  });
  await page.waitForFunction(function () {
    var sel = window.getSelection();
    var range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
    var open = ['contextMenu', 'blockMenu', 'altPopover', 'findBar'].some(function (id) { return !document.getElementById(id).classList.contains('wo-hidden'); });
    return Array.from(document.querySelectorAll('#editorContainer .wo-block')).every(function (block) {
      if (block.matches('.is-ghosted') || !block.querySelector('.wo-develop')) return true;
      var atWork = block.contains(document.activeElement) || block.matches('.is-multi-selected') || Boolean(range && range.intersectsNode(block));
      return atWork ? !block.matches('.is-tucked') : open || block.matches('.is-tucked');
    });
  });
}

/** A click on a place, answered. */
async function click(page, where, options) {
  await where.click(options);
  await answered(page, where);
}

/** The button let go, and the page has answered it. */
async function release(page) {
  await page.mouse.up();
  await answered(page);
}

/** Waits for the draft to be `want`, spaces apart, and asserts that it is. */
async function draftIs(page, want, why) {
  var got = null;
  for (var until = Date.now() + 8000; Date.now() < until; await page.waitForTimeout(20)) {
    got = tidy(await kept(page));
    if (JSON.stringify(got) === JSON.stringify(tidy(want))) break;
  }
  assert.deepEqual(got, tidy(want), why);
}

function caretText(page) {
  return page.evaluate(function () {
    var at = window.getSelection().getRangeAt(0).cloneRange();
    at.setStart(document.activeElement, 0);
    return at.toString().replace(/[\u200B\u2060]/g, '');
  });
}

function copyIn(page, text) { return page.evaluate(function (t) { return navigator.clipboard.writeText(t); }, text); }

test('typed without stopping, a note is out of sight once the caret has left, and the dot brings it back', async function () {
  var page = await open('A cold corner\n\nNext');
  await click(page, box(page, 0));
  await page.keyboard.press('End');
  await page.keyboard.type(' [? find a reference], at the [= sill].');
  assert.equal(await seen(box(page, 0)), 'A cold corner [? find a reference], at the [= sill].');
  assert.equal(await page.locator('.wo-tucked-dot').count(), 0);
  await page.keyboard.press('ArrowDown');
  assert.equal(await seen(box(page, 0)), 'A cold corner, at the sill.');
  await page.getByRole('button', { name: 'Note to develop: find a reference' }).click();
  await answered(page, box(page, 0));
  assert.equal(await seen(box(page, 0)), 'A cold corner [? find a reference], at the [= sill].');
  assert.equal(await caretText(page), 'A cold corner [? find a reference]');
  await page.keyboard.type(' and more');
  await page.keyboard.press('ArrowDown');
  assert.equal(await seen(box(page, 0)), 'A cold corner and more, at the sill.', 'what is typed beside it is never hidden with it');
  assert.equal((await kept(page))[0], 'A cold corner [? find a reference] and more, at the [= sill].');
  await page.context().close();
});

test('letters typed at each edge of a note, and in the space beside it, are in sight afterwards', async function () {
  var page = await open('One [? a] two [? b].\n\nNext');
  for (var step of [['One', 'X'], ['One ', 'Y'], ['One [? a]', 'Z'], ['One [? a] ', 'W']]) {
    await show(page, 'One [? a] two [? b].\n\nNext');
    await box(page, 0).evaluate(function (node, before) {
      node.focus();
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      var left = before.length;
      for (var t = walker.nextNode(); t && left > t.length; t = walker.nextNode()) left -= t.length;
      window.getSelection().collapse(t, left);
    }, step[0]);
    await page.keyboard.type(step[1]);
    await page.keyboard.press('ArrowDown');
    assert.equal((await kept(page))[0], step[0] + step[1] + 'One [? a] two [? b].'.slice(step[0].length));
    var there = await seen(box(page, 0));
    assert.ok(there.indexOf(step[1]) !== -1 && !/ {2}| \.|\[/.test(there), JSON.stringify([step, there]));
  }
  await page.context().close();
});

test('a click puts the caret at the letter pressed, though the notes come into sight', async function () {
  var words = 'The survey found that every corner was cold and that the frame was colder than the wall round it in each of the houses, whatever the age of the wall';
  var page = await open('[? this is a long note that takes a whole line or more of the page once it is in sight] ' + words + '\n\nNext');
  var at = await rectOf(box(page, 0), 'whatever');
  await page.mouse.move(at.left + 1, at.y);
  await page.mouse.down();
  await page.mouse.move(at.left + 2, at.y);
  assert.equal(await seen(box(page, 0)), words, 'nothing moves under the pointer');
  await release(page);
  assert.match(await seen(box(page, 0)), /^\[\? this is a long note/);
  assert.equal(await page.evaluate(function () { return window.getSelection().isCollapsed; }), true);
  assert.match(await caretText(page), /houses, $/);
  await page.context().close();
});

test('words chosen by a drag show the note among them before anything can act on it', async function () {
  var page = await open('A cold corner [? find it] at the sill\n\nNext');
  await drag(page, box(page, 0), 'corner', 'at');
  assert.equal(await seen(box(page, 0)), 'A cold corner [? find it] at the sill');
  assert.equal(await page.evaluate(function () { return window.getSelection().toString(); }), 'corner [? find it] at');
  // A key pressed with the button still down only shows it.
  for (var key of ['x', 'Backspace', 'Delete', 'Enter', 'Control+x', 'Control+v']) {
    await show(page, 'A cold corner [? find it] at the sill\n\nNext');
    await copyIn(page, 'pasted');
    await drag(page, box(page, 0), 'corner', 'at', true);
    assert.equal(await seen(box(page, 0)), 'A cold corner at the sill', key);
    await page.keyboard.press(key);
    assert.deepEqual(await kept(page), ['A cold corner [? find it] at the sill', 'Next'], key);
    assert.equal(await seen(box(page, 0)), 'A cold corner [? find it] at the sill', key);
    await release(page);
  }
  await page.context().close();
});

/*
 * Each way of acting on words beside a hidden note: what is done, and what is left. The note is in sight before
 * the way acts, or the way leaves it alone.
 */
var MD = 'A cold corner [? find it] at the sill\n\nNext one [? and this]\n\nLast';
var WAYS = {
  'a word beside it typed over': async function (page) {
    await drag(page, box(page, 0), 'corner', 'corner');
    await page.keyboard.type('edge');
    return ['A cold edge [? find it] at the sill', 'Next one [? and this]', 'Last'];
  },
  'a word beside it deleted by a key': async function (page) {
    await box(page, 0).dblclick({ position: await placeIn(page, 0, 'corner') });
    await answered(page, box(page, 0));
    await page.keyboard.press('Backspace');
    return ['A cold  [? find it] at the sill', 'Next one [? and this]', 'Last'];
  },
  'a word beside it cut from the right-click menu': async function (page) {
    await box(page, 0).dblclick({ position: await placeIn(page, 0, 'corner') });
    await answered(page, box(page, 0));
    await click(page, box(page, 0), { button: 'right', position: await placeIn(page, 0, 'corner') });
    await page.locator('#contextMenu').waitFor();
    assert.match(await seen(box(page, 0)), /find it/, 'in sight while the menu is open');
    await page.locator('#contextMenu').getByText('Cut', { exact: true }).click();
    return ['A cold  [? find it] at the sill', 'Next one [? and this]', 'Last'];
  },
  'a word dragged out of its paragraph': async function (page) {
    await drag(page, box(page, 0), 'corner', 'corner');
    await dragTo(page, 0, 'corner', 1, 'Next');
    return ['A cold [? find it] at the sill', 'corner Next one [? and this]', 'Last'];
  },
  'a word dragged to just beside another\'s': async function (page) {
    await drag(page, box(page, 0), 'cold', 'cold');
    var end = await rectOf(box(page, 1), 'one');
    await dragWords(page, await rectOf(box(page, 0), 'cold'), { x: end.right + 60, y: end.y });
    return ['A corner [? find it] at the sill', 'Next one cold [? and this]', 'Last'];
  },
  'a word swept to Overflow': async function (page) {
    await drag(page, box(page, 0), 'sill', 'sill');
    await page.locator('#selOverflowBtn').click();
    return ['A cold corner [? find it] at the', 'Next one [? and this]', 'Last'];
  },
  'a word ghosted': async function (page) {
    await drag(page, box(page, 0), 'sill', 'sill');
    await page.locator('#selGhostBtn').click();
    return ['A cold corner [? find it] at the {~~sill~~}', 'Next one [? and this]', 'Last'];
  },
  'the paragraph below joined to it': async function (page) {
    await click(page, box(page, 2));
    await page.keyboard.press('Home');
    await page.keyboard.press('Backspace');
    assert.match(await seen(box(page, 1)), /\[\? and this\]Last/, 'in sight, the caret being there');
    return ['A cold corner [? find it] at the sill', 'Next one [? and this]Last'];
  },
  'a paste into the paragraph': async function (page) {
    await copyIn(page, 'very ');
    var at = await rectOf(box(page, 0), 'cold');
    await page.mouse.click(at.left + 0.5, at.y);
    await answered(page, box(page, 0));
    await page.keyboard.press('Control+v');
    return ['A very cold corner [? find it] at the sill', 'Next one [? and this]', 'Last'];
  },
  'a word deleted backwards from just after it': async function (page) {
    var at = await rectOf(box(page, 0), 'at the');
    await page.mouse.click(at.left + 0.5, at.y);
    await answered(page, box(page, 0));
    assert.match(await seen(box(page, 0)), /find it/);
    await page.keyboard.press('Control+Backspace');
    return ['A cold corner [? find itat the sill', 'Next one [? and this]', 'Last'];
  }
};

async function placeIn(page, i, words) {
  var at = await rectOf(box(page, i), words);
  var on = await box(page, i).boundingBox();
  return { x: (at.left + at.right) / 2 - on.x, y: at.y - on.y };
}

async function dragWords(page, from, to) {
  await page.mouse.move((from.left + from.right) / 2, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x + 5, to.y, { steps: 5 });
  await page.mouse.move(to.x, to.y);
  await release(page);
}

async function dragTo(page, i, words, j, before) {
  var to = await rectOf(box(page, j), before);
  await dragWords(page, await rectOf(box(page, i), words), { x: to.left + 0.5, y: to.y });
}

function tidy(list) { return list.map(function (md) { return md.replace(/ +/g, ' ').trim(); }); }

Object.keys(WAYS).forEach(function (way) {
  test('no note is lost unseen: ' + way, async function () {
    var page = await open(MD);
    var left = await WAYS[way](page);
    await draftIs(page, left);
    await page.evaluate(function () { window.WriteOnApp.closeAllPopoversExcept && window.WriteOnApp.closeAllPopoversExcept(null); document.activeElement.blur(); window.getSelection().removeAllRanges(); });
    await page.context().close();
  });
});

test('several paragraphs chosen show their notes before a key, a cut, a paste or a sweep takes them', async function () {
  var page = await open(MD);
  for (var way of ['Backspace', 'Control+x', 'Control+v', 'overflow']) {
    await show(page, MD);
    await copyIn(page, 'pasted');
    var a = await rectOf(box(page, 0), 'cold');
    var b = await rectOf(box(page, 1), 'one');
    await page.mouse.move(a.left, a.y);
    await page.mouse.down();
    await page.mouse.move(b.right, b.y, { steps: 5 });
    if (way === 'Backspace') {
      await page.keyboard.press('Backspace');
      assert.equal((await kept(page)).length, 3, 'with the button still down, it only shows them');
    }
    await release(page);
    assert.deepEqual([await seen(box(page, 0)), await seen(box(page, 1))], ['A cold corner [? find it] at the sill', 'Next one [? and this]'], way);
    if (way === 'overflow') await page.locator('#selOverflowBtn').click();
    else await page.keyboard.press(way);
    assert.ok((await kept(page)).join().indexOf('[?') === -1, way);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await kept(page), MD.split('\n\n'), way);
  }
  // By Shift and an arrow, each as it is chosen.
  await show(page, MD);
  await click(page, box(page, 2));
  await page.keyboard.press('Shift+ArrowUp');
  assert.equal(await seen(box(page, 1)), 'Next one [? and this]');
  assert.equal(await seen(box(page, 0)), 'A cold corner at the sill');
  await page.keyboard.press('Shift+ArrowUp');
  assert.match(await seen(box(page, 0)), /find it/);
  await page.context().close();
});

test('a word composed by an input method over words chosen, or beside a note, keeps the note', async function () {
  var page = await open(MD);
  var client = await page.context().newCDPSession(page);
  await drag(page, box(page, 0), 'corner', 'corner');
  await client.send('Input.imeSetComposition', { text: '角', selectionStart: 1, selectionEnd: 1 });
  await client.send('Input.insertText', { text: '角' });
  await page.keyboard.press('ArrowDown');
  assert.equal((await kept(page))[0], 'A cold 角 [? find it] at the sill');
  assert.equal(await seen(box(page, 0)), 'A cold 角 at the sill');
  await page.context().close();
});

test('a table\'s notes are in sight before its cells or rows are changed', async function () {
  var md = '| a | b [? units] |\n| --- | --- |\n| c [? d] | e |\n| f | g |\n\nNext';
  var page = await open(md);
  var cell = function (n) { return page.locator('.wo-cell').nth(n); };
  assert.deepEqual([await seen(cell(1)), await seen(cell(2))], ['b', 'c']);
  await click(page, cell(3));
  assert.deepEqual([await seen(cell(1)), await seen(cell(2))], ['b [? units]', 'c [? d]']);
  await page.keyboard.press('Alt+Enter');
  assert.equal(await seen(cell(2)), 'c [? d]', 'while the menu that can delete its row is open');
  await page.keyboard.press('Escape');
  await click(page, box(page, 1));
  assert.deepEqual([await seen(cell(1)), await seen(cell(2))], ['b', 'c']);
  await page.locator('.wo-tucked-dot').focus();
  await page.keyboard.press('Enter');
  assert.equal(await caretText(page), 'b [? units]');
  await page.keyboard.type(' x');
  await click(page, box(page, 1));
  assert.match((await kept(page))[0], /\| b \[\? units\] x \|/);
  assert.equal(await seen(cell(1)), 'b x');
  await page.context().close();
});

test('a paragraph that is only a note keeps its line, and a click, an arrow, Tab and Enter each go in', async function () {
  var page = await open('One\n\n[? only a note]\n\nThree\n\n- item\n\n- [? only here]');
  var at = await box(page, 1).boundingBox();
  var line = await box(page, 0).boundingBox();
  assert.ok(Math.abs(at.height - line.height) < 1, JSON.stringify([at, line]));
  assert.equal(await seen(box(page, 1)), '');
  await page.mouse.click(at.x + 100, at.y + at.height / 2);
  await answered(page, box(page, 1));
  assert.equal(await seen(box(page, 1)), '[? only a note]');
  await page.keyboard.press('ArrowUp');
  assert.equal(await seen(box(page, 1)), '');
  assert.ok(await box(page, 0).evaluate(function (n) { return n === document.activeElement; }));
  await page.keyboard.press('ArrowDown');
  assert.ok(await box(page, 1).evaluate(function (n) { return n === document.activeElement; }));
  assert.equal(await seen(box(page, 1)), '[? only a note]');
  await page.keyboard.press('ArrowDown');
  assert.ok(await box(page, 2).evaluate(function (n) { return n === document.activeElement; }));
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }), 'Note to develop: only here. Show in the text');
  await page.keyboard.press('Enter');
  assert.equal(await caretText(page), '[? only here]');
  await page.context().close();
});

test('while the find bar is open every note is in sight, so Replace all changes none unseen', async function () {
  var page = await open('A corner [? which corner]\n\nNext');
  await page.keyboard.press('Control+h');
  assert.equal(await seen(box(page, 0)), 'A corner [? which corner]');
  await page.locator('#findInput').fill('corner');
  await page.locator('#replaceInput').fill('edge');
  await page.locator('#replaceAllBtn').click();
  assert.equal(await seen(box(page, 0)), 'A edge [? which edge]');
  await page.keyboard.press('Escape');
  await click(page, box(page, 1));
  assert.equal(await seen(box(page, 0)), 'A edge');
  await page.context().close();
});

test('printed from Write, the paper is that of the draft without the marks, and the notes are tucked again after', async function () {
  async function paper(page, name) {
    await page.emulateMedia({ media: name });
    await page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(done); }); }); });
    return page.evaluate(function () {
      return Array.from(document.querySelectorAll('#editorContainer .wo-block')).filter(function (b) { return b.checkVisibility(); }).map(function (b) {
        return Array.from(b.querySelectorAll('.wo-editable, .wo-cell'), function (n) { return n.innerText.replace(/[\u200B\u2060]/g, ''); }).join('|');
      });
    });
  }
  var page = await open(draft.MD);
  await page.setViewportSize({ width: 1280, height: 3000 });
  var before = await paper(page, 'screen');
  var noted = await paper(page, 'print');
  assert.deepEqual(await paper(page, 'screen'), before);
  await show(page, draft.PLAIN);
  assert.deepEqual(before.filter(Boolean), await paper(page, 'screen'), 'and the screen shows the same words');
  assert.deepEqual(noted, await paper(page, 'print'));
  await page.context().close();
});

var KINDS = '# Title [? a]\n\n## Second [? b]\n\n### Third [? c]\n\nWords of a paragraph [? d] and [? e] in it, long enough to go on to a second line on every one of the screens it is drawn on here\n\n- item [? f]\n\n> Quoted [? g]\n\n[? only]\n\n| head [? h] | b |\n| --- | --- |\n| c | d |';

test('in both looks, light and dark, on each screen, the dot is seen, is told apart, and is a 44 px target clear of the words', async function () {
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var page = await open(KINDS, size);
    for (var theme of THEMES) {
      await page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme);
      await lookSettled(page);
      var dots = await page.evaluate(function () {
        function light(color) {
          var c = color.match(/[\d.]+/g).slice(0, 3).map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        }
        return Array.from(document.querySelectorAll('.wo-tucked-dot'), function (dot) {
          var ground = dot.parentElement;
          while (/, 0\)$|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
          var a = light(getComputedStyle(dot).color);
          var b = light(getComputedStyle(ground).backgroundColor);
          var target = dot.getBoundingClientRect();
          var ring = dot.querySelector('.wo-tucked-mark').getBoundingClientRect();
          var place = dot.parentElement.querySelector('.wo-editable, .wo-cell');
          var line = document.createRange();
          line.selectNodeContents(place);
          var first = Array.from(line.getClientRects()).find(function (r) { return r.width > 1; }) || place.getBoundingClientRect();
          return {
            type: dot.parentElement.dataset.type, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
            width: target.width, height: target.height, left: ring.left, clear: dot.parentElement.getBoundingClientRect().left - target.right,
            off: (ring.top + ring.bottom) / 2 - (first.top + first.bottom) / 2
          };
        });
      });
      assert.equal(dots.length, 8);
      dots.forEach(function (dot) {
        var where = [size, theme, JSON.stringify(dot)].join(' ');
        assert.ok(dot.contrast >= 3, where);
        assert.ok(dot.width >= 44 && dot.height >= 44 && dot.clear >= 0 && dot.left >= 8, where);
        assert.ok(Math.abs(dot.off) <= 5, where);
      });
    }
    await page.context().close();
  }));
});

test('by touch the dot brings the note back, and a tap in the words does too, the caret where it was put', async function () {
  await Promise.all(['phone', 'ipad'].map(async function (size) {
    var page = await open('A cold corner [? find it] at the sill\n\nNext [? this]', size);
    await page.locator('.wo-tucked-dot').first().tap();
    await answered(page, box(page, 0));
    assert.equal(await seen(box(page, 0)), 'A cold corner [? find it] at the sill');
    assert.equal(await caretText(page), 'A cold corner [? find it]');
    var at = await rectOf(box(page, 1), 'Next');
    await page.touchscreen.tap(at.right - 1, at.y);
    await answered(page, box(page, 1));
    assert.match(await seen(box(page, 1)), /this/);
    assert.equal(await seen(box(page, 0)), 'A cold corner at the sill');
    await page.keyboard.type('!');
    assert.match((await kept(page))[1], /^Next! \[\? this\]$|^Nex!t \[\? this\]$/);
    await page.context().close();
  }));
});

test('Show me in the Lab brings a note into view on every screen, the Lab out of its way on a phone', async function () {
  var filler = Array.from({ length: 30 }, function (_, i) { return 'Paragraph ' + i + ' of a report about walls.'; }).join('\n\n');
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var page = await open(filler + '\n\nThe end [? find it] here, at the [= sill].', size);
    for (var from of ['write', 'edits', 'review']) {
      await page.evaluate(function (mode) {
        window.WriteOnApp.setViewMode(mode, true);
        document.getElementById('pageContainer').scrollTop = 0;
        window.WriteOnApp.toggleLabDrawer(true);
      }, from);
      await page.getByRole('button', { name: 'Show me the note “find it”' }).click();
      await page.waitForFunction(function () {
        var r = document.querySelector('.wo-develop.is-shown').getBoundingClientRect();
        var on = document.elementFromPoint(r.left + 3, (r.top + r.bottom) / 2);
        return Boolean(on) && on.matches('.wo-develop');
      });
      await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(false); });
    }
    await page.context().close();
  }));
});
