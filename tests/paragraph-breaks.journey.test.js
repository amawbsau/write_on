'use strict';

// Enter, Shift+Enter, Backspace and Delete in Chromium (stream #188, typing-fixes: src/paragraph-breaks-ui.js),
// by the two roads they come: a key by name, as from a keyboard, and as a phone's keyboard may send it, a key
// with no name and then `beforeinput`. First the bugs #392 found, one by one; then a rule held on made-up
// drafts: only the words chosen go, a key is one step for Undo, and Undo puts everything back.
//
//   BREAKS_SEEDS=300  runs that many seeds of the rule, from BREAKS_FROM (1)
var test = require('node:test');
var assert = require('node:assert/strict');
var madeUp = require('./helpers/made-up-paragraphs.js');
var app = require('./helpers/chromium.js').staticPage();

var FROM = Number(process.env.BREAKS_FROM) || 1;
var SEEDS = Number(process.env.BREAKS_SEEDS) || 8;
var ACTS = 14;
var LETTER = 'ß'; // in none of the made-up words
var COMMANDS = { Enter: 'insertNewline', 'Shift+Enter': 'insertLineBreak', Backspace: 'deleteBackward', Delete: 'deleteForward' };
var TABLE = '| Boat | Tide |\n|---|--:|\n| *Gull* | low |';

/** A page with keys by name (`phone` false), or as a phone sends them. */
async function open(phone) {
  var context = await app.browser.newContext({ viewport: { width: 1000, height: 800 } });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  var cdp = await context.newCDPSession(page);
  return {
    context: context,
    page: page,
    press: async function (key) {
      if (!phone) return page.keyboard.press(key);
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Unidentified', windowsVirtualKeyCode: 229, commands: [COMMANDS[key]] });
      return cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Unidentified', windowsVirtualKeyCode: 229 });
    }
  };
}

/** The draft shown afresh: each block is [type, take, other takes…], or a block already. */
function show(on, blocks, mode) {
  return on.page.evaluate(function (want) {
    var App = window.WriteOnApp;
    var state = App.getState();
    App.clearMultiBlockSelection();
    window.getSelection().removeAllRanges();
    document.activeElement.blur();
    App.setViewMode(want.mode);
    App.getDoc().title = 'Harbour';
    App.getDoc().blocks = want.blocks;
    App.toggleSpineView(false); // draws the page
    document.getElementById('toastContainer').innerHTML = '';
    state.undoStack.length = 0;
    state.redoStack.length = 0;
    state.lastTypingUndoAt = 0;
  }, { mode: mode || 'review', blocks: blocks.map(function (b, i) {
    return Array.isArray(b) ? { id: 'b' + i, type: b[0], variants: b.slice(1), activeVariant: 0 } : b;
  }) });
}

/** What is chosen in the nth paragraph, from one letter of its text to another (`to` left out: the caret; -1, its end). */
function choose(on, n, from, to) {
  return on.page.evaluate(function (want) {
    var root = window.WriteOnApp.getDoc().blocks[want.n];
    root = document.querySelector('.wo-editable[data-block-id="' + root.id + '"]');
    function at(letter) {
      if (letter === -1) return [root, root.childNodes.length];
      var walker = document.createTreeWalker(root, 4);
      while (walker.nextNode()) {
        var node = walker.currentNode;
        if (letter <= node.length) return [node, letter];
        letter -= node.length;
      }
      return [root, 0];
    }
    root.focus();
    var a = at(want.from);
    var b = at(want.to);
    window.getSelection().setBaseAndExtent(b[0], b[1], a[0], a[1]); // backwards: the moving end is the first
  }, { n: n, from: from, to: to === undefined ? from : to });
}

/** The draft as { blocks, said, steps }, a paragraph as its kind and its takes. */
function look(on) {
  return on.page.evaluate(function () {
    return {
      blocks: window.WriteOnApp.getDoc().blocks.map(function (b) { return [b.type].concat(b.variants); }),
      said: document.getElementById('toastContainer').textContent,
      steps: window.WriteOnApp.getState().undoStack.length
    };
  });
}

/** A key in one draft, then a letter typed where the caret is, so that its place is seen. */
async function after(on, blocks, chosen, key, mode) {
  await show(on, blocks, mode);
  await choose.apply(null, [on].concat(chosen));
  await on.press(key);
  var seen = await look(on);
  await on.page.keyboard.type('Z');
  seen.typed = (await look(on)).blocks;
  return seen;
}

[false, true].forEach(function (phone) {
  var road = phone ? 'from a phone’s keyboard' : 'from a keyboard';

  test('the keys that part and join paragraphs, ' + road, { timeout: 180000 }, async function (t) {
    var on = await open(phone);

    await t.test('Backspace never drops a paragraph’s other takes', async function () {
      var seen = await after(on, [['p', 'One.'], ['p', 'Shown.', 'Other take.']], [1, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['p', 'One.'], ['p', 'Shown.', 'Other take.']]);
      assert.match(seen.said, /other takes/);
      assert.equal(seen.steps, 0, 'nothing changed: no step for Undo');
      assert.deepEqual(seen.typed[1], ['p', 'ZShown.', 'Other take.'], 'the caret stays');
    });

    await t.test('an empty paragraph above gives its place, and the takes stay', async function () {
      var seen = await after(on, [['p', 'One.'], ['h2', ''], ['p', 'Shown.', 'Other take.']], [2, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['p', 'One.'], ['h2', 'Shown.', 'Other take.']]);
      assert.deepEqual(seen.typed[1], ['h2', 'ZShown.', 'Other take.']);
    });

    await t.test('the paragraph above keeps its takes, and the caret is where the two met', async function () {
      var seen = await after(on, [['p', 'One **two**', 'Else.'], ['p', '**three** four']], [1, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['p', 'One **twothree** four', 'Else.']]);
      assert.deepEqual(seen.typed, [['p', 'One **twoZthree** four', 'Else.']]);
      seen = await after(on, [['p', 'See $x^2$'], ['p', '{now || later} on']], [1, 0], 'Backspace');
      assert.deepEqual(seen.typed, [['p', 'See $x^2$Z{now || later} on']]);
      seen = await after(on, [['quote', '“Gulls waited”.'], ['p', ' They did.']], [1, 0], 'Backspace');
      assert.deepEqual(seen.typed, [['quote', '“Gulls waited.Z They did.”']], 'inside the quote’s marks, as typing there is');
    });

    await t.test('below code, the words join as they show, or not at all', async function () {
      var seen = await after(on, [['code', 'x = 1'], ['p', 'Say *this*.']], [1, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['code', 'x = 1Say this.']]);
      assert.deepEqual(seen.typed, [['code', 'x = 1ZSay this.']]);
      seen = await after(on, [['code', 'x = 1'], ['p', 'Say [this](https://example.com).']], [1, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['code', 'x = 1'], ['p', 'Say [this](https://example.com).']]);
      assert.match(seen.said, /code/);
    });

    await t.test('a paragraph never joins one that is ghosted, nor one out of sight', async function () {
      var ghost = { id: 'g', type: 'p', variants: ['Gone.'], activeVariant: 0, ghosted: true };
      var seen = await after(on, [['p', 'One.'], ghost, ['p', 'Three.']], [2, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['p', 'One.'], ['p', 'Gone.'], ['p', 'Three.']]);
      assert.match(seen.said, /ghosted/);
      seen = await after(on, [['p', 'One.'], ghost, ['p', 'Three.']], [2, 0], 'Backspace', 'write');
      assert.deepEqual(seen.typed, [['p', 'One.ZThree.'], ['p', 'Gone.']]);
    });

    await t.test('Enter puts the new line, or the new paragraph, in place of the words chosen', async function () {
      var seen = await after(on, [['code', 'let boat = late;']], [0, 4, 8], 'Enter');
      assert.deepEqual(seen.typed, [['code', 'let \nZ = late;']]);
      seen = await after(on, [['code', 'one two']], [0, 3, 7], 'Enter');
      assert.deepEqual(seen.typed, [['code', 'one\nZ']]);
      seen = await after(on, [['p', 'The **old boats** came.']], [0, 8, 13], 'Enter');
      assert.deepEqual(seen.typed, [['p', 'The **old** '], ['p', 'Z came.']]);
      seen = await after(on, [['p', 'All of it.']], [0, 0, -1], 'Enter');
      assert.deepEqual(seen.blocks, [['p', ''], ['p', '']]);
      seen = await after(on, [['ul', 'An item.']], [0, 0, -1], 'Enter');
      assert.deepEqual(seen.blocks, [['ul', ''], ['ul', '']], 'the list goes on');
      seen = await after(on, [['h1', 'Harbour town']], [0, 7, -1], 'Enter');
      assert.deepEqual(seen.blocks, [['h1', 'Harbour'], ['p', '']]);
    });

    // A caret inside a take is not one the browser gives; from a phone's keyboard it then does nothing.
    if (!phone) await t.test('Enter with the caret inside a take keeps it whole, and once', async function () {
      var seen = await after(on, [['p', 'Go {now || later} on']], [0, 6], 'Enter');
      assert.deepEqual(seen.blocks, [['p', 'Go {now || later}'], ['p', ' on']]);
    });

    await t.test('Enter at the very start of a quote keeps its marks with its words', async function () {
      var seen = await after(on, [['quote', '“Gulls waited”']], [0, 0], 'Enter');
      assert.deepEqual(seen.blocks, [['quote', ''], ['p', '“Gulls waited”']]);
    });

    await t.test('code or a table begun in a paragraph with takes goes below it', async function () {
      var seen = await after(on, [['p', '```js', 'Say *this*.'], ['p', 'Next.']], [0, -1], 'Enter');
      assert.deepEqual(seen.typed, [['p', '', 'Say *this*.'], ['code', 'Z'], ['p', 'Next.']]);
      assert.match(seen.said, /other takes/);
      seen = await after(on, [['p', '| A | B |', 'Say *this*.'], ['p', 'Next.']], [0, -1], 'Enter');
      assert.deepEqual(seen.blocks.map(function (b) { return b[0]; }), ['p', 'table', 'p']);
      assert.deepEqual(seen.blocks[0], ['p', '', 'Say *this*.']);
    });

    await t.test('Backspace after a picture or a line break that begins the paragraph is not at its start', async function () {
      var seen = await after(on, [['p', 'One.'], ['p', '\\\nTwo.']], [1, 0], 'Backspace');
      assert.deepEqual(seen.blocks, [['p', 'One.'], ['p', 'Two.']]);
    });

    await t.test('in Write, letters deleted beside ghosted words leave them be', async function () {
      var seen = await after(on, [['p', 'Say {~~never~~} now']], [0, 10], 'Backspace', 'write');
      assert.deepEqual(seen.typed, [['p', 'SayZ {~~never~~}now']]);
      seen = await after(on, [['p', 'Say {~~never~~} now']], [0, 0, 12], 'Enter', 'write');
      assert.deepEqual(seen.blocks, [['p', '{~~never~~}'], ['p', 'w']]);
      seen = await after(on, [['p', 'Say {~~never~~} now']], [0, 0, 12], 'Delete', 'write');
      assert.deepEqual(seen.blocks, [['p', '{~~never~~}w']]);
    });

    await on.context.close();
  });
});

/* ---- The rule, on made-up drafts ---- */

/** In the page: what the draft shows, block by block, one entry a letter (or mark) and one a piece; `chosen`, those the selection covers. */
function readDraft() {
  var sel = window.getSelection();
  var range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
  var writes = document.documentElement.classList.contains('wo-mode-write');
  var PIECE = '.wo-alt, .wo-ghost, .wo-note, .wo-cite, .wo-math, .wo-inline-image';
  var HOLDS = ['data-options', 'data-ghost-text', 'data-note-text', 'data-cite', 'data-math-tex', 'data-img-src'];
  function bare(text) { return text.replace(/[\s\u200B\u2060\u201C\u201D\u2018\u2019\u00AB\u00BB"']/g, ''); }
  function read(root) {
    var out = { all: [], chosen: [] };
    function add(what, chosen) {
      out.all.push(what);
      if (chosen) out.chosen.push(what);
    }
    (function walk(node) {
      Array.from(node.childNodes).forEach(function (child, i) {
        if (child.nodeType === 3) {
          for (var at = 0; at < child.length; at += 1) {
            if (bare(child.data[at])) add(child.data[at], range && range.comparePoint(child, at) >= 0 && range.comparePoint(child, at + 1) <= 0);
          }
        } else if (child.matches(PIECE)) {
          var held = HOLDS.map(function (name) { return child.getAttribute(name); }).filter(Boolean)[0] || '';
          var covered = range && range.comparePoint(node, i) >= 0 && range.comparePoint(node, i + 1) <= 0;
          if (!child.closest('.wo-code')) add('<' + held + '>', covered && !(writes && child.matches('.wo-ghost')));
        } else walk(child);
      });
    })(root);
    return out;
  }
  var state = window.WriteOnApp.getState();
  var blocks = window.WriteOnApp.getDoc().blocks;
  var out = { all: [], chosen: [], others: [], links: [], steps: state.undoStack.length, stored: JSON.stringify(blocks), said: document.getElementById('toastContainer').textContent };
  blocks.forEach(function (b) {
    var root = document.querySelector('.wo-block[data-block-id="' + b.id + '"] .wo-editable');
    if (!root) return void out.all.push('<' + b.variants[b.activeVariant] + '>');
    var one = read(root);
    out.all = out.all.concat(one.all);
    out.chosen = out.chosen.concat(one.chosen);
    out.links = out.links.concat(Array.from(root.querySelectorAll('a[data-href]'), function (a) { return a.getAttribute('data-href'); }));
    b.variants.forEach(function (v, i) { if (i !== b.activeVariant && v) out.others.push(v); });
  });
  return out;
}

/** What is in `list` and not in `from`, each counted. */
function missing(list, from) {
  var left = from.slice();
  return list.filter(function (one) {
    var at = left.indexOf(one);
    if (at !== -1) left.splice(at, 1);
    return at === -1;
  });
}

/** What the key did that it shouldn't, '' for nothing. */
function wrong(key, type, before, after) {
  var gone = missing(before.all, after.all);
  var made = missing(after.all, before.all);
  if (missing(before.others, after.others).length) return 'another take is gone: ' + missing(before.others, after.others);
  if (made.join('') !== (key === LETTER ? LETTER : '')) return 'something new shows: ' + made.join('');
  if (key === 'Shift+Enter' && before.stored === after.stored && !/^(p|quote)$/.test(type)) return ''; // no line breaks in a heading or an item
  if (before.chosen.length) {
    // A flag chosen in half goes whole.
    if (missing(gone, before.chosen).filter(function (one) { return !/^\p{RI}$/u.test(one); }).length) return 'gone, and not chosen: ' + missing(gone, before.chosen).join('');
    if (missing(before.chosen, gone).length) return 'chosen, and not gone: ' + missing(before.chosen, gone).join('');
  } else if (/Enter/.test(key) || /^Not joined/.test(after.said)) {
    if (gone.length) return 'gone: ' + gone.join('');
  } else if (key === LETTER ? gone.length : gone.length > 1 && !/^[\p{M}\p{Extended_Pictographic}\p{RI}\p{Cs}\u200D]+$/u.test(gone.join(''))) return 'more than one gone: ' + gone.join('');
  if (/^Not joined/.test(after.said) && before.stored !== after.stored) return 'not joined, yet changed';
  if (before.stored !== after.stored && after.steps !== 1) return after.steps + ' steps for Undo';
  return '';
}

/**
 * In the page: each paragraph's Markdown as the app writes it once a letter is typed there, so that what a key
 * does isn't mixed up with that. One it goes on writing another way, or that shows a mark left open, which may
 * find its other half when paragraphs are parted or joined, is made plain words.
 */
function settleWords() {
  var App = window.WriteOnApp;
  var doc = App.getDoc();
  for (var round = 0; round < 3; round += 1) {
    var was = doc.blocks.map(function (b) { return b.variants[b.activeVariant]; });
    document.querySelectorAll('#editorContainer .wo-editable').forEach(function (n) {
      n.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    });
    App.toggleSpineView(false);
  }
  doc.blocks.forEach(function (b, i) {
    var root = document.querySelector('.wo-editable:not(.wo-code)[data-block-id="' + b.id + '"]');
    if (!root) return;
    var words = root.cloneNode(true);
    words.querySelectorAll('[contenteditable="false"], code, .wo-esc').forEach(function (n) { n.remove(); });
    if (b.variants[b.activeVariant] !== was[i] || /[*_~`{}|[\]^$\\<]/.test(words.textContent)) b.variants[b.activeVariant] = 'Plain words.';
  });
  App.toggleSpineView(false);
  App.getState().undoStack.length = 0;
  App.getState().lastTypingUndoAt = 0;
}

function draftFor(r, seed) {
  var made = madeUp.made(seed).blocks.filter(function (b) { return b.variants.join('').length < 400; });
  var from = r.int(Math.max(1, made.length - 4));
  var blocks = made.slice(from, from + 4);
  function put(type, texts, more) {
    blocks.splice(r.int(blocks.length + 1), 0, Object.assign({ id: 'x' + seed + '-' + blocks.length, type: type, variants: texts, activeVariant: 0 }, more));
  }
  put('p', [r.pick(['Say {~~never~~} now, {~~or later~~}', '{~~Gone~~} words [here](https://example.com/a) and there.', 'A take.'])].concat(r.chance(0.5) ? ['Its *other* take.'] : []));
  put('code', [r.pick(['let boat = late;\nreturn boat;', 'one\n', '', '{a || b} *c*', '# `d` {~~e~~}\n[f](https://example.com/f) ^[g]'])]);
  put(r.pick(['ul', 'ol']), [r.pick(['An item', '', 'Two **bold words**'])], r.chance(0.5) ? { indent: 1 } : {});
  if (r.chance(0.4)) put('table', [TABLE]);
  if (r.chance(0.4)) put('p', ['']);
  if (r.chance(0.3)) put('p', ['All of this is ghosted.'], { ghosted: true });
  if (r.chance(0.3)) put('hr', ['---']);
  return blocks;
}

/** In the page: the caret, or a selection, between things that show in a paragraph, its very start and end likelier. */
function chooseIn(want) {
  var roots = Array.from(document.querySelectorAll('#editorContainer .wo-editable')).filter(function (n) { return n.getClientRects().length; });
  var root = roots[Math.floor(want.which * roots.length)];
  if (!root) return null;
  var places = [[root, 0]];
  (function walk(node) {
    Array.from(node.childNodes).forEach(function (child, i) {
      if (child.nodeType === 3) for (var at = 0; at <= child.length; at += 1) if (!/[\uDC00-\uDFFF\u200D]/.test((child.data[at] || '') + (child.data[at - 1] || '').replace(/[\uDC00-\uDFFF]/, ''))) places.push([child, at]);
      else if (child.nodeType === 1 && child.getAttribute('contenteditable') === 'false') places.push([node, i + 1]);
      else walk(child);
    });
  })(root);
  places.push([root, root.childNodes.length]);
  function at(n) { return places[Math.min(places.length - 1, Math.floor(n * places.length))]; }
  root.focus();
  window.getSelection().setBaseAndExtent(at(want.a)[0], at(want.a)[1], at(want.b)[0], at(want.b)[1]);
  return root.closest('.wo-block').getAttribute('data-block-id');
}

test('on made-up drafts only the words chosen go, a key is one step for Undo, and Undo puts everything back', { timeout: 60 * 60 * 1000 }, async function () {
  var roads = [await open(false), await open(true)];
  var bad = [];
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var on = roads[seed % 2];
    var r = madeUp.random(seed * 7 + 3);
    for (var act = 0; act < ACTS; act += 1) {
      var blocks = draftFor(r, seed);
      var mode = r.pick(['review', 'review', 'write']);
      var key = r.pick(['Enter', 'Enter', 'Shift+Enter', 'Backspace', 'Backspace', 'Backspace', 'Delete', LETTER, LETTER]);
      await show(on, blocks, mode);
      await on.page.evaluate(settleWords);
      var a = r.pick([0, 0, 1, r.int(100) / 100, r.int(100) / 100]);
      var id = await on.page.evaluate(chooseIn, { which: r.int(100) / 100, a: a, b: r.chance(0.6) ? a : r.int(101) / 100 });
      if (!id) continue;
      var before = await on.page.evaluate(readDraft);
      if (key === LETTER) await on.page.keyboard.type(key);
      else await on.press(key);
      var now = await on.page.evaluate(readDraft);
      // Chromium neither deletes nor tells of a key when an equation on a line of its own is first or last in what is chosen,
      // and types nothing before one, or before a picture, that begins a paragraph.
      var same = now.stored === before.stored;
      var untold = before.chosen.length ? same && /\$\$/.test(before.stored) && (on === roads[1] || !/Enter/.test(key)) : same && key === LETTER && /\$\$|!\[/.test(before.stored);
      var why = untold ? '' : wrong(key, JSON.parse(before.stored).find(function (b) { return b.id === id; }).type, before, now);
      if (now.stored !== before.stored) {
        await on.page.evaluate(function () { window.WriteOnApp.performUndo(); });
        if ((await on.page.evaluate(readDraft)).stored !== before.stored) why += ' Undo does not put it back';
      }
      if (why) bad.push(['seed ' + seed + ' act ' + act, mode, key, id, why, before.stored, now.stored].join(' | '));
    }
  }
  if (process.env.BREAKS_OUT) require('node:fs').writeFileSync(process.env.BREAKS_OUT, bad.join('\n\n'));
  await Promise.all(roads.map(function (road) { return road.context.close(); }));
  assert.deepEqual(bad, []);
});
