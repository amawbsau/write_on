'use strict';

// Choosing words and paragraphs in Chromium, and what is done with them (stream #188, app-split step 6 part 30:
// src/selection-ui.js), with a real mouse, keys and finger: words dragged over, forwards and backwards, a word
// double-clicked, paragraphs dragged over, chosen with Shift and a click or the arrows, a word held by touch; what
// the toolbar shows and on which side of the words; a take, a ghost, a sweep, a delete, a cut, typing over them,
// the ghosted words' popover and the paragraph's menu; and Undo. tests/selection-stored.e2e.test.js holds many
// more, in jsdom. Written on the code as it stood in app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_SELECTION=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   SELECTION_SEEDS=300   runs that many seeds, from SELECTION_FROM (1); SELECTION_OUT=<file> writes what each
//                         did, the toolbar's and the popovers' places to the pixel with it, to compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pin = require('./helpers/editing-pin.js');
var app = require('./helpers/chromium.js').staticPage();

var COMMITTED = 6;
var ACTS = 14;
var FROM = Number(process.env.SELECTION_FROM) || 1;
var SEEDS = Number(process.env.SELECTION_SEEDS) || COMMITTED;
var OUT = process.env.SELECTION_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'selection-chromium.json');

var LINES = ['The boats came in late and the gulls waited.', 'The **boats came** in *late* and ***the gulls*** waited.', 'He said {now || >later || soon} and {~~never~~} again.',
  'Very important words are utilized here in order to begin.', 'The [old *quay*](https://example.com/q) at **night**, {~~gone *quite* away~~}.', 'word', '', '“The gulls *sat* there.”',
  'The boats came in late, and all of the gulls on the quay were waiting for them there, as they had waited every evening since the harbour was built.'];
var TYPES = ['p', 'p', 'p', 'p', 'quote', 'h2', 'ul', 'ol'];

function draft(r) {
  var blocks = [0, 1, 2, 3].map(function (i) {
    var takes = r.chance(0.2) ? [r.pick(LINES), 'Another.'] : [r.pick(LINES)];
    return { id: 'b' + i, type: r.pick(TYPES), variants: takes, activeVariant: 0 };
  });
  blocks.push({ id: 'code', type: 'code', variants: ['let boat = late;\nreturn boat;'], activeVariant: 0 });
  blocks.push({ id: 'table', type: 'table', variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'], activeVariant: 0 });
  return blocks;
}

/** In the page: the draft shown afresh, nothing left of the act before. */
function show(blocks) {
  var App = window.WriteOnApp;
  var state = App.getState();
  if (state.sourceMode) App.toggleSourceMode();
  App.clearMultiBlockSelection();
  window.getSelection().removeAllRanges();
  document.activeElement.blur();
  // One left open covers what the next act clicks.
  ['altPopover', 'ghostPopover', 'blockMenu', 'contextMenu', 'linkPopover'].forEach(function (id) { document.getElementById(id).classList.add('wo-hidden'); });
  Object.assign(state, { altTarget: null, ghostTarget: null, linkTarget: null, blockMenuId: null, selectionState: null, activeBlockId: null, hoveredAlt: null, hoveredPara: null, contextTarget: null, lastPointerType: null });
  App.getDoc().title = 'Harbour';
  App.getDoc().blocks = blocks;
  App.getDoc().overflow = [];
  App.toggleSpineView(false); // draws the page
  document.getElementById('toastContainer').innerHTML = '';
  // Whatever a click or a caret scrolled, a panel included.
  document.querySelectorAll('*').forEach(function (node) { if (node.scrollTop) node.scrollTop = 0; });
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** In the page: the middle of a letter's near side in the paragraph, `f` of the way through its words, as { x, y }; null when it is empty. */
function spot(want) {
  var root = document.querySelector(want.on);
  root.scrollIntoView({ block: 'nearest' });
  var walker = document.createTreeWalker(root, 4);
  var places = [];
  while (walker.nextNode()) {
    var node = walker.currentNode;
    if (node.parentNode.closest('[contenteditable="false"], .wo-quote-mark')) continue;
    Array.from(node.nodeValue.matchAll(/[\p{L}\p{N}]+/gu)).forEach(function (m) {
      for (var i = m.index; i < m.index + m[0].length; i += 1) places.push([node, i]);
    });
  }
  if (!places.length) {
    var box = root.getBoundingClientRect();
    // Clear of the paragraph's counter of takes: by touch it is pressed across 44 px, so it reaches a few px
    // over the start of the words, how many by the width of its figures.
    return { x: box.left + 12, y: box.top + box.height / 2 };
  }
  var at = places[Math.floor(want.f * places.length)];
  var range = document.createRange();
  range.setStart(at[0], at[1]);
  range.setEnd(at[0], at[1] + 1);
  var letter = range.getClientRects()[0];
  return { x: letter.left + Math.min(1, letter.width / 4), y: letter.top + letter.height / 2 };
}

/** In the page: everything held of it now; `exact`, the places on it to the pixel. */
function look(exact) {
  var state = window.WriteOnApp.getState();
  var page = document.getElementById('editorContainer');
  function shown(id) { return !document.getElementById(id).closest('.wo-hidden'); }
  function at(node, offset) {
    var out = [];
    for (; node && node !== page; node = node.parentNode) {
      if (!node.parentNode) return 'elsewhere';
      out.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
    }
    return node ? out.join('.') + ':' + offset : 'elsewhere';
  }
  /** Which side of `rect` a floating thing is, and whether it is on the screen. */
  function side(id, rect) {
    if (!shown(id)) return 'hidden';
    var box = document.getElementById(id).getBoundingClientRect();
    var where = box.bottom <= rect.top ? 'above' : box.top >= rect.bottom ? 'below' : 'over';
    return [where, box.left >= 0 && box.right <= window.innerWidth, exact ? [box.left, box.top, box.width, box.height] : null];
  }
  var sel = window.getSelection();
  // Undo draws the page again under the caret: none, or one at the page's own start, is chance.
  var chosen = sel.rangeCount > 0 && !(sel.isCollapsed && sel.anchorNode === page);
  var several = page.querySelectorAll('.is-multi-selected');
  var from = several.length ? several[0].getBoundingClientRect() : sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : page.getBoundingClientRect();
  var s = state.selectionState;
  var focus = document.activeElement;
  var doc = window.WriteOnApp.getDoc();
  return [
    doc.blocks.map(function (b) { return [b.type, b.variants, b.activeVariant, Boolean(b.ghosted)]; }),
    doc.overflow.map(function (c) { return c.text; }),
    chosen ? [at(sel.anchorNode, sel.anchorOffset), at(sel.focusNode, sel.focusOffset), sel.toString()] : [],
    [side('selectionToolbar', from), document.getElementById('selectionToolbar').classList.contains('is-touch'), shown('selSuggestBtn'), s && [Boolean(s.multiBlock), s.text]],
    Array.from(several, function (n) { return n.getAttribute('data-block-id'); }),
    ['altPopover', 'ghostPopover', 'blockMenu', 'contextMenu', 'linkPopover'].filter(shown),
    shown('ghostPopover') ? document.querySelector('.wo-ghost[data-ghost-id="' + state.ghostTarget.ghostId + '"]').textContent.replace(/\u200B/g, '') : '',
    focus.id || focus.getAttribute('data-block-id') || focus.tagName,
    Array.from(document.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }),
    [state.undoStack.length, state.redoStack.length]
  ];
}

test('words and paragraphs chosen by mouse, keys and touch, and what is done with them, store what they did', { timeout: 60 * 60 * 1000 }, async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true });
  var page = await context.newPage();
  await page.clock.setFixedTime(1800000000000); // whatever day it runs on; timers go on
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(async function () {
    await window.WriteOnApp.getState().recoveryReady;
    var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
    await window.WriteOnApp.saveNow();
    // Which letter a press lands on, and how far a counter reaches, is the font's to say: here everything is in
    // one the page carries, its widths not rounded to the machine's taste, so that every machine says the same.
    var face = new CSSStyleSheet();
    face.replaceSync("* { font-family: 'Inter' !important; text-rendering: geometricPrecision !important; }");
    document.adoptedStyleSheets = [face];
    await Promise.all(Array.from(document.fonts).filter(function (f) { return /Inter/.test(f.family); }).map(function (f) { return f.load(); }));
    await document.fonts.ready;
  });

  /** The browser has said the selection moved, and what the app does a moment after a click or a touch is done. */
  function settled() {
    return page.evaluate(function () {
      return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, 45); }); }); });
    });
  }

  async function step(run) {
    await page.evaluate(function () { window.WriteOnApp.getState().lastTypingUndoAt = 0; });
    await run();
    await settled();
    return page.evaluate(look, Boolean(OUT));
  }

  function at(id, f) { return page.evaluate(spot, { on: '.wo-editable[data-block-id="' + id + '"], .wo-block[data-block-id="' + id + '"] .wo-cell', f: f }); }

  async function drag(from, to) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 2 });
    await page.mouse.move(to.x, to.y, { steps: 2 });
    await page.mouse.up();
  }

  var WAYS = {
    'words dragged over': async function (r) {
      var id = 'b' + r.int(4);
      await drag(await at(id, r.int(100) / 100), await at(id, r.int(100) / 100));
    },
    'a word double-clicked': async function (r) {
      var to = await at('b' + r.int(4), r.int(100) / 100);
      await page.mouse.dblclick(to.x, to.y);
    },
    'paragraphs dragged over': async function (r) {
      var a = r.int(4);
      await drag(await at('b' + a, r.int(100) / 100), await at('b' + (a + 1 + r.int(3)) % 4, r.int(100) / 100));
    },
    'a click, then one with Shift': async function (r) {
      var a = await at('b' + r.int(4), r.int(100) / 100);
      await page.mouse.click(a.x, a.y);
      var b = await at('b' + r.int(4), r.int(100) / 100);
      await page.keyboard.down('Shift');
      await page.mouse.click(b.x, b.y);
      await page.keyboard.up('Shift');
    },
    'Shift and the arrows': async function (r) {
      var a = await at('b' + r.int(4), r.int(100) / 100);
      await page.mouse.click(a.x, a.y);
      var keys = r.pick([['ArrowRight', 'ArrowRight', 'ArrowRight'], ['ArrowLeft', 'ArrowLeft'], ['End'], ['Home'], ['ArrowDown', 'ArrowDown'], ['ArrowUp', 'ArrowUp'], ['ArrowDown', 'ArrowDown', 'ArrowUp'], ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown']]);
      for (var i = 0; i < keys.length; i += 1) {
        await page.keyboard.press('Shift+' + keys[i]);
        await settled();
      }
    },
    'a caret': async function (r) {
      var a = await at('b' + r.int(4), r.int(100) / 100);
      await page.mouse.click(a.x, a.y);
    },
    'in code or a cell': async function (r) {
      var to = await at(r.pick(['code', 'code', 'table']), r.int(100) / 100);
      await page.mouse.dblclick(to.x, to.y);
    },
    // Chromium's own long press isn't Playwright's to give: the tap is real, and the word is chosen as the press chooses it.
    'a word by touch': async function (r) {
      var to = await at('b' + r.int(4), r.int(100) / 100);
      await page.touchscreen.tap(to.x, to.y);
      await page.evaluate(function () {
        var sel = window.getSelection();
        sel.modify('move', 'backward', 'word');
        sel.modify('extend', 'forward', 'word');
      });
      await settled();
      await page.evaluate(function () { document.dispatchEvent(new Event('touchend')); });
    }
  };

  function button(id) {
    return async function (r, byTouch) {
      var on = page.locator('#' + id);
      if (!(await on.isVisible()) || await on.isDisabled()) return;
      // Where it is, whatever covers it: a person's press lands there too.
      if (byTouch) await on.tap({ force: true });
      else await on.click({ force: true });
    };
  }
  function key(name) { return function () { return page.keyboard.press(name); }; }

  function ghosted(id) {
    return async function (r) {
      var all = page.locator('#editorContainer .wo-ghost');
      var n = await all.count();
      if (!n) return;
      await all.nth(r.int(n)).click({ force: true });
      if (id === 'Escape') await key(id)();
      else if (id) await button(id)();
    };
  }

  function menu(id) {
    return async function (r) {
      var block = page.locator('.wo-block[data-block-id="b' + r.int(4) + '"]');
      await block.hover({ force: true });
      await block.locator('.wo-gutter-btn').first().click({ force: true });
      if (id) await button(id)();
    };
  }

  var ACTIONS = {
    'take': button('selAltBtn'), 'take by key': key('Control+/'), 'suggest': button('selSuggestBtn'), 'ghost': button('selGhostBtn'), 'ghost by key': key('Control+Shift+G'),
    'sweep': button('selOverflowBtn'), 'Backspace': key('Backspace'), 'Delete': key('Delete'), 'cut': key('Control+x'), 'type': function () { return page.keyboard.type('zy '); },
    'more': button('selMoreBtn'), 'link': button('selLinkBtn'), 'escape': key('Escape'),
    'ghosted: open': ghosted(''), 'ghosted: restore': ghosted('ghostRestoreBtn'), 'ghosted: sweep': ghosted('ghostToOverflowBtn'), 'ghosted: remove': ghosted('ghostDeleteBtn'), 'ghosted: close': ghosted('Escape'),
    'menu: open': menu(''), 'menu: take': menu('blkAddAltBtn'), 'menu: ghost': menu('blkGhostToggleBtn'), 'menu: sweep': menu('blkSweepOverflowBtn'), 'menu: remove': menu('blkDeleteBtn')
  };
  var EVERY = Object.keys(ACTIONS);
  var OFTEN = EVERY.concat(['take', 'take', 'ghost', 'ghost', 'Backspace', 'cut', 'type', 'type']);

  async function act(r, seed, i, reached) {
    var name = EVERY[(seed - 1) * ACTS + i] || r.pick(OFTEN); // each once, before chance chooses
    var how = r.pick(Object.keys(WAYS));
    await page.mouse.move(0, 0); // left over a take, the arrows would flip it
    await page.evaluate(show, draft(r));
    await settled();
    var out = [[name, how].join(', ')];
    out.push(await step(function () { return WAYS[how](r); }));
    out.push(await step(function () { return ACTIONS[name](r, how === 'a word by touch'); }));
    await page.mouse.move(0, 0);
    out.push(await step(function () { return page.keyboard.type('z'); }));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    for (var u = 0; u < 3; u += 1) out.push(await step(function () { return page.evaluate(function () { window.WriteOnApp.performUndo(); }); }));
    reached[name] = reached[how] = true;
    return out;
  }

  var got = {};
  var reached = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var r = pin.madeUp.random(seed + 19000000);
    got[seed] = [];
    for (var i = 0; i < ACTS; i += 1) got[seed].push(await act(r, seed, i, reached));
  }
  await context.close();
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');
  EVERY.concat(Object.keys(WAYS)).forEach(function (what) { assert.ok(reached[what], what + ' never came up'); });
  var hashes = {};
  Object.keys(got).forEach(function (s) { hashes[s] = got[s].map(pin.hash); });
  if (process.env.PIN_SELECTION) fs.writeFileSync(KEPT, JSON.stringify(hashes, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) { assert.equal(hashes[s][i], want, 'seed ' + s + ', act ' + i + ' now gives ' + JSON.stringify(got[s][i], null, 1)); });
  });
});
