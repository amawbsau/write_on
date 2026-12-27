'use strict';

// The rule for bold, italic and strikethrough in Chromium (stream #188, format-words), with real keys and clicks:
// the format shows on the words chosen and nowhere else, the same command again takes it off, and every letter,
// star, address, equation, piece of code, table and take stays what it was. tests/format-rule.e2e.test.js holds
// it on many more drafts, in jsdom; both are held to what the page shows (tests/helpers/shown-letters.js).
//
//   RULE_SEEDS=300  runs that many seeds, from RULE_FROM (1)
var test = require('node:test');
var assert = require('node:assert/strict');
var madeUp = require('./helpers/made-up-paragraphs.js');
var model = require('./helpers/shown-letters.js');
var app = require('./helpers/chromium.js').staticPage();

var FROM = Number(process.env.RULE_FROM) || 1;
var SEEDS = Number(process.env.RULE_SEEDS) || 6;
var ACTS = 12;
var TABLE = '| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |';
var KEYS = { bold: 'Control+b', italic: 'Control+i' };
var BUTTONS = { bold: 'selBoldBtn', italic: 'selItalicBtn', struck: 'selStrikeBtn' };

/** In the page: the draft shown afresh. */
function show(blocks) {
  var App = window.WriteOnApp;
  var state = App.getState();
  window.getSelection().removeAllRanges();
  document.activeElement.blur();
  state.multiBlockSelection = null;
  state.selectionState = null;
  state.liveFormatEntered = null;
  App.getDoc().blocks = blocks;
  App.toggleSpineView(false); // draws the page
  state.undoStack.length = 0;
}

/** In the page: some of the paragraph's letters selected, from the `n[0]`th part of them to the `n[1]`th. */
function choose(want) {
  var root = document.querySelector('.wo-editable[data-block-id="' + want.id + '"]');
  root.focus();
  var walker = document.createTreeWalker(root, 4);
  var places = [];
  while (walker.nextNode()) {
    if (walker.currentNode.parentNode.closest('[contenteditable="false"]')) continue;
    for (var i = 0; i <= walker.currentNode.nodeValue.length; i += 1) places.push([walker.currentNode, i]);
  }
  if (!places.length) places = [[root, 0]];
  var ends = want.n.slice(0, 2).map(function (n) { return places[Math.floor(n * places.length)]; });
  if (want.whole) ends = [[root, 0], [root, root.childNodes.length]];
  window.getSelection().setBaseAndExtent(ends[0][0], ends[0][1], ends[1][0], ends[1][1]);
}

/** In the page: what each paragraph shows, and what is chosen in it; code and tables as they are stored. */
function look(shownLetters) {
  var read = new Function('return ' + shownLetters)();
  var state = window.WriteOnApp.getState();
  var sel = window.getSelection();
  var out = { blocks: {}, steps: state.undoStack.length, chosen: Boolean(state.multiBlockSelection || (sel.rangeCount && sel.toString().trim())), stored: [] };
  window.WriteOnApp.getDoc().blocks.forEach(function (b) {
    var text = b.variants[b.activeVariant];
    var node = document.querySelector('.wo-block[data-block-id="' + b.id + '"]');
    var editable = node.querySelector('.wo-editable');
    out.stored.push(text);
    if (/^(?:code|table)$/.test(b.type)) return void (out.blocks[b.id] = text);
    var range = sel.rangeCount && !state.multiBlockSelection ? sel.getRangeAt(0) : null;
    if (node.classList.contains('is-multi-selected')) {
      range = document.createRange();
      range.selectNodeContents(editable);
    }
    out.blocks[b.id] = read(editable, range && editable.contains(range.startContainer) ? range : null);
  });
  return out;
}

function wrongIn(before, after, format, on) {
  return Object.keys(before.blocks).map(function (id) {
    if (typeof before.blocks[id] === 'string') return before.blocks[id] === after.blocks[id] ? '' : id + ' was changed';
    var said = model.wrong(before.blocks[id], after.blocks[id], format, on);
    return said && id + ': ' + said;
  }).filter(Boolean).join('; ');
}

function lettersIn(shown) {
  return Object.keys(shown.blocks).reduce(function (all, id) { return typeof shown.blocks[id] === 'string' ? all : all.concat(shown.blocks[id]); }, []);
}

test('formats given by keys and the toolbar change the look of the words chosen, and nothing else', { timeout: 30 * 60 * 1000 }, async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(async function () {
    await window.WriteOnApp.getState().recoveryReady;
    var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
  });
  function settled() {
    return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, 0); }); }); }); });
  }
  async function looked() {
    await settled();
    return page.evaluate(look, model.shownLetters.toString());
  }
  async function give(format, byKey) {
    if (byKey) await page.keyboard.press(KEYS[format]);
    else await page.locator('#' + BUTTONS[format]).click();
  }

  var did = { changed: 0, stayed: 0 };
  async function act(r) {
    var several = r.chance(0.35);
    var format = r.pick(several ? ['bold', 'italic'] : ['bold', 'italic', 'struck']);
    var byKey = Boolean(KEYS[format]) && r.chance(0.6);
    var blocks = [0, 1, 2, 3].map(function (i) { return { id: 'b' + i, type: r.pick(['p', 'p', 'quote', 'h2', 'ul']), variants: [r.pick(model.LINES)], activeVariant: 0 }; });
    blocks.splice(r.int(4), 0, { id: 'table', type: 'table', variants: [TABLE], activeVariant: 0 });
    blocks.splice(1 + r.int(4), 0, { id: 'code', type: 'code', variants: ['let boat = *late*;'], activeVariant: 0 });
    await page.mouse.move(0, 0);
    await page.evaluate(show, blocks);
    var n = [r.int(1000) / 1000, r.int(1000) / 1000];
    await page.evaluate(choose, { id: several ? blocks.find(function (b) { return /^b/.test(b.id); }).id : r.pick(blocks.filter(function (b) { return b.id !== 'table'; })).id, n: several ? [0.999, 0.999] : n, whole: !several && r.chance(0.2) });
    for (var i = several ? 1 + r.int(4) : 0; i > 0; i -= 1) {
      await page.keyboard.press('Shift+ArrowDown');
      await settled();
    }
    var before = await looked();
    if (!before.chosen || !(byKey || await page.locator('#' + BUTTONS[format]).isVisible())) return;
    var on = model.goesOn(lettersIn(before), format);
    await give(format, byKey);
    var after = await looked();
    var said = JSON.stringify([format, byKey, before.stored, after.stored, lettersIn(before).filter(function (l) { return l.chosen; }).map(function (l) { return l.at; }).join('')]);
    var changed = JSON.stringify(before.stored) !== JSON.stringify(after.stored);
    assert.equal(after.steps, changed ? 1 : 0, 'one undo step for a change, none for nothing: ' + said);
    if (on && wrongIn(before, after, format, true) && !wrongIn(before, after, format, false)) on = false; // no more could have it
    assert.equal(wrongIn(before, after, format, on), '', said);
    if (!changed) return;
    did.changed += 1;
    did.stayed += lettersIn(before).some(function (l, i) { return l.word && l.chosen && lettersIn(after)[i][format] !== on; }) ? 1 : 0;
    if (!lettersIn(before).some(function (l) { return l.chosen; })) return; // only an equation struck: the selection is put back by the letters that show
    await give(format, byKey);
    assert.equal(wrongIn(before, await looked(), format, !on), '', 'given again: ' + said);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    assert.deepEqual((await looked()).stored, before.stored, 'undone: ' + said);
  }

  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var r = madeUp.random(seed + 19000000);
    for (var i = 0; i < ACTS; i += 1) await act(r);
  }
  await context.close();
  if (process.env.RULE_SEEDS) console.log(JSON.stringify(did));
  assert.ok(did.changed > SEEDS * ACTS / 3 && did.stayed * 10 < did.changed, JSON.stringify(did));
});
