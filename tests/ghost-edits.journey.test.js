'use strict';

// Made-up paragraphs with ghosted words in them, edited at random in Chromium with real keys, a real mouse and
// pastes (ADR 0098, stream #420). After every edit: the page, the draft, and the draft saved and opened again
// agree; a letter typed is on the side the page said the caret was on, and is there as typed; and ghosted words
// that weren't touched are as they were.
//
//   GHOST_SEEDS=200   runs that many seeds, from GHOST_FROM (1); GHOST_SAY=1 says each act
var test = require('node:test');
var assert = require('node:assert/strict');
var random = require('./helpers/made-up-paragraphs.js').random;
var app = require('./helpers/chromium.js').staticPage();

var FROM = Number(process.env.GHOST_FROM) || 1;
var SEEDS = Number(process.env.GHOST_SEEDS) || 24;
var ACTS = 26;

var GHOSTED = ['gone', 'a few more words', '**dim** end', 'see [the page](https://example.com/a) for it', 'a {one || >two} b', 'x^[a side note]', 'two  spaces', 'm^2^ of it', '[? find out] then',
  'word~', '{ open', 'ends in space ', 'don’t', '$a^2$', 'line\\\nnext'];
var PLAIN = ['Some words', ' ', ', ', ' and ', '.', ' **bold** ', ' *it* ', ' {now || >later} ', '^[note]', ' $x$ ', ' end', ''];
var ANYWHERE = ['q', 'w ', 'é', '🌊', '. ', '}', ']'];
var INSIDE = ['q', 'w ', '~', '}', '{', '|', '~~}', '||', '{a || b}', '~>', '^[', ']', '*', '. ', 'é', '🌊'];
var PASTED = ['new words', 'x ~~} y', '{a || b}', 'one\n\ntwo\n\nthree', '**b**', '~>'];

function paragraph(r) {
  var out = r.pick(PLAIN);
  for (var i = 0, n = 1 + r.int(3); i < n; i += 1) out += '{~~' + r.pick(GHOSTED) + '~~}' + r.pick(PLAIN);
  return out;
}

/** In the page: the draft opened afresh. */
function show(given) {
  var App = window.WriteOnApp;
  App.getDoc().blocks = given.map(function (text, i) { return { id: 'b' + i, type: 'p', variants: [text], activeVariant: 0 }; });
  App.getDoc().overflow = [];
  App.toggleSpineView(false);
  App.getState().undoStack.length = 0;
  App.getState().redoStack.length = 0;
}

/** In the page: each paragraph as the draft has it, as the page reads, and as it comes back saved and opened; the letters it shows, ghosted or not; and the caret's side. */
function look() {
  var App = window.WriteOnApp;
  var Core = window.WriteOnCore;
  function letters(text) { return text.replace(/[\u200B\u2060]/g, '').replace(/\u00A0/g, ' '); }
  function shown(box) {
    var out = { ghosted: '', plain: '' };
    (function walk(node, side) {
      node.childNodes.forEach(function (child) {
        if (child.nodeType === 3) out[side] += letters(child.data);
        else if (child.nodeType === 1 && !child.matches('.wo-math, .wo-note, .wo-alt')) walk(child, child.matches('.wo-ghost') ? 'ghosted' : side);
      });
    })(box, 'plain');
    return out;
  }
  var doc = App.getDoc();
  var again = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc)).blocks;
  var holder = document.createElement('div');
  var stray = 0;
  var rows = doc.blocks.map(function (block) {
    var box = document.querySelector('.wo-editable[data-block-id="' + block.id + '"]');
    var text = block.variants[block.activeVariant];
    holder.innerHTML = '';
    window.__app.renderBlockText(holder, { type: 'p', variants: [text], activeVariant: 0 });
    stray += Array.from(box.querySelectorAll('.wo-ghost')).filter(function (g) { return !letters(g.textContent).trim() && !g.querySelector('.wo-ghost-piece, .wo-math, .wo-cite'); }).length;
    return { text: text, ghosted: Boolean(block.ghosted), read: window.__app.serializeEditable(box), page: shown(box), drawn: shown(holder) };
  });
  var sel = window.getSelection();
  var at = sel.rangeCount && sel.focusNode ? (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentNode) : null;
  return {
    rows: rows,
    again: again.map(function (b) { return b.variants[b.activeVariant]; }),
    inside: Boolean(at && at.closest('.wo-ghost')),
    looks: document.querySelectorAll('.wo-ghost.is-in').length,
    chosen: !sel.isCollapsed,
    inEquation: Boolean(at && at.closest('.wo-math')),
    styled: Boolean(at && at.closest('strong, em, a')),
    editing: Boolean(at && document.activeElement.matches('.wo-editable')),
    stray: stray
  };
}

function put(want) {
  var boxes = Array.from(document.querySelectorAll('#editorContainer .wo-editable'));
  var box = boxes[Math.floor(want.which * boxes.length)];
  box.focus();
  var walker = document.createTreeWalker(box, 4);
  var at = Math.round(want.f * box.textContent.length);
  for (var node = walker.nextNode(); node; node = walker.nextNode()) {
    if (/[\uDC00-\uDFFF]/.test(node.data[at] || '')) at += 1; // never in the middle of an emoji
    if (at <= node.length && !node.parentNode.closest('[contenteditable="false"]')) return void window.getSelection().collapse(node, at);
    at = Math.max(0, at - node.length);
  }
}

function paste(text) {
  var data = new DataTransfer();
  data.setData('text/plain', text);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}

function settled(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { setTimeout(done, 0); }); }); });
}

function all(seen, side) { return seen.rows.map(function (row) { return row.page[side]; }).join(''); }

/** One edit: its name, and what must be so after it, given what was seen before. */
async function act(page, r, was) {
  var roll = r.int(20);
  if (roll < 7) {
    var letters = r.pick(was.inside && !was.chosen ? INSIDE : ANYWHERE); // marks typed in ordinary words make takes and the like: not for here
    await page.keyboard.type(letters);
    return ['type ' + letters, letters];
  }
  if (roll < 12) return [await pressed(page, r.pick(['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Control+ArrowRight']), 1 + r.int(3))];
  if (roll < 15) return [await pressed(page, r.pick(['Backspace', 'Backspace', 'Delete', 'Control+Backspace']), 1 + r.int(3))];
  if (roll < 16) return [await pressed(page, r.pick(['Shift+ArrowRight', 'Shift+ArrowLeft']), 1 + r.int(6))];
  if (roll < 17) return [await pressed(page, 'Enter', 1)];
  if (roll < 18) return [await pressed(page, r.pick(['Control+z', 'Control+y', was.styled ? 'Control+z' : 'Shift+Enter']), 1)];
  if (roll < 19) {
    if (was.styled && !was.inside) return ['nothing'];
    var text = r.pick(was.inside && !was.chosen ? PASTED : PASTED.filter(function (words) { return !/[{*~]/.test(words); }));
    await page.evaluate(paste, text);
    return ['paste ' + text];
  }
  var place = { which: r.int(1000) / 1000, f: r.int(1000) / 1000 };
  await page.evaluate(put, place);
  return ['put ' + JSON.stringify(place)];
}

async function pressed(page, key, times) {
  for (var i = 0; i < times; i += 1) await page.keyboard.press(key);
  return key + ' x' + times;
}

/** Letters without the marks typed as such, which are drawn as what they make once the paragraph is drawn again. */
function unmarked(text) { return text.replace(/\\?\n|[*~^]/g, ''); }

/** As a saved file gives it back: no spaces at the ends of its lines. */
function edged(text) { return text.trim().replace(/[ \t]*\\\n[ \t]*/g, '\\\n'); }

function check(was, now, letters, said) {
  now.rows.forEach(function (row, i) {
    // A paste in ordinary words leaves the spaces in the bold round it, and a line break at the paragraph's end, as they are until the next edit there.
    var loose = now.pasted ? /\*|(?:\\\n)+$/g : /(?:\\\n)+$/g;
    assert.equal(row.read.replace(loose, ''), row.text.replace(loose, ''), said + ': the page reads as the draft has it');
    // A ^ typed straight before a link begins a side note there, as it does in any paragraph: nothing can part the two.
    // Beside an equation the browser leaves a line break for a word deleted, read as a space, as in any paragraph (typing-fixes.journey).
    var same = /\$/.test(row.text) ? function (text) { return unmarked(text).replace(/\s/g, ''); } : unmarked;
    if (!/\^\[[^\]]*\]\(/.test(row.text)) assert.equal(same(row.drawn.ghosted), same(row.page.ghosted), said + ': drawn again, the same words are ghosted, in ' + JSON.stringify(row.text));
    assert.ok(!/[\u200B\u2060]/.test(row.text), said + ': nothing of the page’s own is stored');
    if (row.text.trim()) assert.ok(now.again.map(edged).indexOf(edged(row.text)) !== -1, said + ': saved and opened, paragraph ' + i + ' ' + JSON.stringify(row.text) + ' is in ' + JSON.stringify(now.again));
  });
  assert.equal(now.stray, 0, said + ': no ghosted words without letters');
  if (now.editing && !now.chosen) assert.equal(now.looks, now.inside ? 1 : 0, said + ': the look says where the caret is');
  // Typed letters are on the caret's side, as typed: but where the marks typed made something, or typography changed them.
  // (Home before an equation that begins a paragraph can put the caret in it, as it did before ghosts were typed in.)
  if (letters && was.editing && !was.chosen && !was.inEquation && /^[qwé🌊]/u.test(letters)) {
    assert.equal(all(now, 'ghosted').length - all(was, 'ghosted').length, was.inside ? letters.length : 0, said + ': ghosted letters');
    assert.equal(all(now, 'plain').length - all(was, 'plain').length, was.inside ? 0 : letters.length, said + ': ordinary letters');
  }
}

async function open() {
  var context = await app.browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce' });
  var page = await context.newPage();
  page.on('pageerror', function (err) { page.broke = err; });
  await page.addInitScript(function () { // the app context, to draw and read a paragraph by
    var part;
    Object.defineProperty(window, 'WriteOnPageBlocksUi', { configurable: true, get: function () { return part; }, set: function (made) {
      part = { install: function (context) { window.__app = context; return made.install(context); } };
    } });
  });
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(async function () {
    var App = window.WriteOnApp;
    await App.getState().recoveryReady;
    App.setViewMode('edits');
  });
  return page;
}

test('ghosted words, and those beside them, edited at random: the page, the draft and a save and reopen agree', { timeout: 60 * 60 * 1000 }, async function () {
  var page = await open();
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var r = random(seed + 41000000);
    var drawn = [paragraph(r), paragraph(r)];
    await page.evaluate(show, drawn);
    await page.evaluate(put, { which: 0, f: r.int(1000) / 1000 });
    await settled(page);
    var was = await page.evaluate(look);
    assert.deepEqual(was.rows.map(function (row) { return row.read; }), drawn, 'seed ' + seed + ': read as it was written');
    var log = [];
    for (var i = 0; i < ACTS; i += 1) {
      var did = await act(page, r, was);
      await settled(page);
      log.push(did[0]);
      if (process.env.GHOST_SAY) console.log(seed, i, did[0]);
      var said = 'seed ' + seed + ' ' + JSON.stringify(drawn) + ' after ' + log.slice(-6).join(', ') + ' from ' + JSON.stringify(was.rows.map(function (row) { return row.text; })) + (was.inside ? ' inside' : '');
      assert.equal(page.broke, undefined, said);
      var now = await page.evaluate(look);
      now.pasted = was.pasted || (/^paste/.test(did[0]) && !was.inside);
      check(was, now, did[1], said);
      was = now;
    }
  }
  await page.context().close();
});
