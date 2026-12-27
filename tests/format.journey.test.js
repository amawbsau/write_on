'use strict';

// Formats in Chromium (stream #188, app-split step 6 part 29: src/format-ui.js), with real keys, clicks and
// typing: bold, italic, strikethrough, quote and the kinds of block from a caret, a word, part of one, across
// formats, a whole paragraph, several paragraphs, a table's cell, code and Source; the letters typed next, the
// same command again, and Undo. tests/format-stored.e2e.test.js holds many more, in jsdom, which has no typing
// or focus of its own. Written on the code as it stood in app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_FORMAT=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   FORMAT_SEEDS=300   runs that many seeds, from FORMAT_FROM (1); FORMAT_OUT=<file> writes what each did,
//                      to compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var madeUp = require('./helpers/made-up-paragraphs.js');
var app = require('./helpers/chromium.js').staticPage();

var COMMITTED = 8;
var ACTS = 16;
var FROM = Number(process.env.FORMAT_FROM) || 1;
var SEEDS = Number(process.env.FORMAT_SEEDS) || COMMITTED;
var KEPT = path.join(__dirname, 'fixtures', 'format-chromium.json');

var LINES = ['The boats came in late and the gulls waited.', 'The **boats came** in *late* and ***the gulls*** waited.', '**The whole of it is bold.**',
  '*The whole of it slants.*', '~~All of it struck.~~', 'The [old *quay*](https://example.com/q) at **[night](https://example.com/n)**.',
  'It’s a well-known `code span` and {now || >later} {~~gone~~}.', 'A ~~struck *and slanted*~~ line.', '', '“The gulls *sat* there.”'];
var TYPES = ['p', 'p', 'p', 'p', 'quote', 'h2', 'ul', 'ol'];

function draft(seed, r) {
  var blocks = [0, 1, 2, 3].map(function (i) { return { id: 'b' + i, type: r.pick(TYPES), variants: [r.pick(LINES)], activeVariant: 0 }; });
  if (r.chance(0.5)) blocks[1].variants = [madeUp.made(seed).blocks.map(function (b) { return b.variants[0]; }).filter(function (t) { return t && t.length < 200; })[0] || 'Word.'];
  blocks.push({ id: 'table', type: 'table', variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'], activeVariant: 0 });
  blocks.push({ id: 'code', type: 'code', variants: ['let boat = *late*;\nreturn boat;'], activeVariant: 0 });
  return blocks;
}

/** In the page: the draft shown afresh in its draft, nothing left of the act before. */
function show(blocks) {
  var App = window.WriteOnApp;
  var state = App.getState();
  if (state.sourceMode) App.toggleSourceMode();
  window.getSelection().removeAllRanges();
  document.activeElement.blur();
  state.multiBlockSelection = null;
  state.selectionState = null;
  state.liveFormatEntered = null;
  state.hoveredAlt = null;
  App.getDoc().title = 'Harbour'; // Source may have changed it
  App.getDoc().blocks = blocks;
  App.toggleSpineView(false); // draws the page
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** In the page: the caret or the selection put at `spot`, `n` the numbers that choose within it. */
function place(want) {
  var root = document.querySelector(want.on);
  root.focus();
  var walker = document.createTreeWalker(root, 4);
  var texts = [];
  while (walker.nextNode()) if (!walker.currentNode.parentNode.closest('[contenteditable="false"]')) texts.push(walker.currentNode);
  var words = [];
  texts.forEach(function (node) {
    Array.from(node.nodeValue.matchAll(/[\p{L}\p{N}'\u2019-]+/gu)).forEach(function (m) { words.push([node, m.index, m.index + m[0].length]); });
  });
  function of(list, f) { return list[Math.floor(f * list.length)]; }
  var word = of(words, want.n[0]);
  var node = of(texts, want.n[1]);
  var other = of(texts, want.n[2]);
  var ends = [[root, 0], [root, root.childNodes.length]];
  if (!word) ends = [[root, 0], [root, 0]];
  else if (want.spot === 'in a word') ends = [0, 0].map(function () { return [word[0], word[1] + Math.floor(want.n[1] * (word[2] - word[1] + 1))]; });
  else if (want.spot === 'after a word') ends = [[word[0], word[2]], [word[0], word[2]]];
  else if (want.spot === 'a word') ends = [[word[0], word[1]], [word[0], word[2]]];
  else if (want.spot === 'part of a word') ends = [[word[0], word[1] + Math.floor((word[2] - word[1]) / 2)], [word[0], word[2]]];
  else if (want.spot === 'at the end') ends = [[root, root.childNodes.length], [root, root.childNodes.length]];
  else if (want.spot === 'across') ends = [[node, Math.floor(want.n[3] * (node.nodeValue.length + 1))], [other, Math.floor(want.n[4] * (other.nodeValue.length + 1))]];
  window.getSelection().setBaseAndExtent(ends[0][0], ends[0][1], ends[1][0], ends[1][1]);
}

/** In the page: everything held of it now. */
function look() {
  var state = window.WriteOnApp.getState();
  var page = document.getElementById('editorContainer');
  function at(node, offset) {
    var out = [];
    for (; node && node !== page; node = node.parentNode) {
      if (!node.parentNode) return 'elsewhere';
      out.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
    }
    return node ? out.join('.') + ':' + offset : 'elsewhere';
  }
  var sel = window.getSelection();
  // Undo draws the page again under the caret: none, or one at the page's own start, is chance.
  var chosen = sel.rangeCount > 0 && !state.sourceMode && !(sel.isCollapsed && sel.anchorNode === page);
  var ta = document.getElementById('sourceTextarea');
  // Of several paragraphs, the text the app keeps waits for the browser's next word of the selection: chance again.
  var focus = document.activeElement;
  return [
    window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ' ' + b.variants[b.activeVariant]; }),
    chosen ? [at(sel.anchorNode, sel.anchorOffset), at(sel.focusNode, sel.focusOffset), sel.toString()] : [],
    [!document.getElementById('selectionToolbar').classList.contains('wo-hidden'), state.selectionState && (state.multiBlockSelection ? 'several' : state.selectionState.text), state.liveFormatEntered && state.liveFormatEntered.marker],
    document.querySelectorAll('.is-multi-selected').length,
    focus.id || focus.getAttribute('data-block-id') || focus.tagName,
    state.sourceMode ? [ta.value, ta.selectionStart, ta.selectionEnd] : null,
    [state.undoStack.length, state.redoStack.length]
  ];
}

var BUTTONS = { bold: 'selBoldBtn', italic: 'selItalicBtn', strike: 'selStrikeBtn', quote: 'selQuoteBtn', h1: 'selH1Btn', h2: 'selH2Btn', ul: 'selBulletBtn', ol: 'selNumberBtn' };
var KEYS = { bold: 'Control+b', italic: 'Control+i', quote: 'Control+\'' };
var OFTEN = ['bold', 'bold', 'bold', 'italic', 'italic', 'italic', 'strike', 'strike'].concat(Object.keys(BUTTONS));
var SPOTS = ['in a word', 'after a word', 'a word', 'part of a word', 'at the end', 'across', 'whole'];

function hash(value) { return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16); }

test('formats given by keys and the toolbar, and what is typed next, store what they did', { timeout: 30 * 60 * 1000 }, async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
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
  });

  /** The browser has said the selection moved, and what the app does a moment after a click is done. */
  function settled(ms) {
    return page.evaluate(function (wait) {
      return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, wait); }); }); });
    }, ms);
  }

  /** One thing done, then the page looked at. */
  async function step(run) {
    await page.evaluate(function () { window.WriteOnApp.getState().lastTypingUndoAt = 0; });
    await run();
    await settled(0);
    return page.evaluate(look);
  }

  async function give(name) {
    var button = page.locator('#' + BUTTONS[name]);
    if (await button.isVisible()) {
      await button.click();
      await settled(50);
    } else if (KEYS[name]) await page.keyboard.press(KEYS[name]);
  }

  async function act(r, seed) {
    var name = r.pick(OFTEN);
    var where = r.pick(['page', 'page', 'page', 'page', 'page', 'page', 'page', 'several', 'cell', 'code', 'source']);
    var byKey = Boolean(KEYS[name]) && r.chance(0.6);
    var spot = r.pick(SPOTS);
    var n = [0, 1, 2, 3, 4].map(function () { return r.int(1000) / 1000; });
    var typedFirst = r.chance(0.5);
    var block = r.int(4);
    var blocks = draft(seed, r);
    // Several paragraphs, one of them only struck or only a link, lose it: a known bug the jsdom test tells of.
    if (where === 'several') blocks.forEach(function (b) { if (b.id === 'b1' || /^~~All/.test(b.variants[0])) b.variants = ['The *tide* turned.']; });
    await page.mouse.move(0, 0); // left over a take, the arrows would flip it
    await page.evaluate(show, blocks);
    if (where === 'source') {
      await page.evaluate(function (at) {
        window.WriteOnApp.toggleSourceMode();
        var ta = document.getElementById('sourceTextarea');
        var from = Math.floor(at[0] * ta.value.length);
        ta.focus();
        ta.setSelectionRange(from, from + Math.floor(at[1] * 10));
      }, n);
    } else {
      var on = { page: '.wo-editable[data-block-id="b' + block + '"]', several: '.wo-editable[data-block-id="b0"]', cell: '.wo-cell[data-r="1"][data-c="' + r.int(2) + '"]', code: '.wo-code' }[where];
      await page.evaluate(place, { on: on, spot: spot, n: n });
      // Shift and an arrow from the paragraph's end, as a writer chooses several.
      if (where === 'several') {
        await page.evaluate(place, { on: on, spot: 'at the end', n: n });
        for (var i = 0; i <= block % 3; i += 1) {
          await page.keyboard.press('Shift+ArrowDown');
          await settled(0);
        }
      }
    }
    await settled(0);
    var out = [[name, where, spot, byKey ? 'key' : 'toolbar'].join(', ')];
    async function command() { return byKey ? page.keyboard.press(KEYS[name]) : give(name); }
    out.push(await step(command));
    if (typedFirst) out.push(await step(function () { return page.keyboard.type('zy '); }));
    out.push(await step(command));
    if (!typedFirst) out.push(await step(function () { return page.keyboard.type('zy '); }));
    if (where !== 'source') for (var u = 0; u < 3; u += 1) out.push(await step(function () { return page.keyboard.press('Control+z'); }));
    return out;
  }

  var got = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var r = madeUp.random(seed + 13000000);
    got[seed] = [];
    for (var i = 0; i < ACTS; i += 1) got[seed].push(await act(r, seed));
  }
  await context.close();
  if (process.env.FORMAT_OUT) return void fs.writeFileSync(process.env.FORMAT_OUT, JSON.stringify(got) + '\n');
  var hashes = {};
  Object.keys(got).forEach(function (s) { hashes[s] = got[s].map(hash); });
  if (process.env.PIN_FORMAT) fs.writeFileSync(KEPT, JSON.stringify(hashes, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) { assert.equal(hashes[s][i], want, 'seed ' + s + ', act ' + i + ' now gives ' + JSON.stringify(got[s][i], null, 1)); });
  });
});
