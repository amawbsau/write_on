'use strict';

// The caret in Chromium, where lines wrap and pages scroll (stream #188, app-split step 6 part 31:
// src/caret-ui.js): Up and Down keeping their column over a run of presses, Left and Right across paragraphs,
// with real keys; code, lists and typing after the draft; focus mode's scrolling and the sentence left lit; and
// on a phone, by touch, the caret kept above a keyboard that takes half the window. tests/caret-stored.e2e.test.js
// holds many more, in jsdom. Written on the code as it stood in app.js, before the move. The fixture keeps short
// hashes, by seed: odd seeds are a small desktop window, even ones a phone.
//
//   PIN_CARET=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   CARET_SEEDS=100   runs that many seeds, from CARET_FROM (1); CARET_OUT=<file> writes what each did, how far
//                     the page scrolled to the pixel with it, to compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pin = require('./helpers/editing-pin.js');
var app = require('./helpers/chromium.js').staticPage();

var COMMITTED = 4;
var ACTS = 12;
var FROM = Number(process.env.CARET_FROM) || 1;
var SEEDS = Number(process.env.CARET_SEEDS) || COMMITTED;
var OUT = process.env.CARET_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'caret-chromium.json');

var LONG = 'The boats came in late, and all of the gulls on the quay were waiting for them there. They had waited every evening since the harbour was built, and *would wait* again tomorrow. Was it {~~only~~} the fish? Nobody could say.';
var LINES = ['The boats came in late and the gulls waited.', LONG, LONG, 'The **boats came** in *late*. And ***the gulls*** waited! Did they?', 'He said {now || >later || soon} and {~~never~~} again.', 'word', '', '“The gulls *sat* there.”'];
var CODE = ['let boat = late;\nreturn boat;', 'one\n', 'one line'];
var SIZE = { desktop: { width: 900, height: 620 }, phone: { width: 390, height: 700 } };

function draft(r) {
  var blocks = [];
  function add(type, text) { blocks.push({ id: 'b' + blocks.length, type: type, variants: [text], activeVariant: 0 }); }
  if (r.chance(0.2)) {
    add('h1', 'Harbour');
    add('p', '');
  }
  for (var i = 0; i < 5; i += 1) add(r.pick(['p', 'p', 'p', 'quote', 'h2', 'ul', 'ol']), r.pick(LINES));
  blocks.splice(1 + r.int(3), 0, { id: 'code', type: 'code', variants: [r.pick(CODE)], activeVariant: 0 }, { id: 'rule', type: 'hr', variants: ['---'], activeVariant: 0 });
  if (r.chance(0.5)) blocks.splice(r.int(4), 0, { id: 'table', type: 'table', variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'], activeVariant: 0 });
  var last = r.pick(['p', 'p', 'code', 'hr']);
  add(last, last === 'hr' ? '---' : last === 'code' ? 'end();' : r.pick(LINES));
  return blocks;
}

/** In the page: the draft shown afresh, in focus mode or not. */
function show(made) {
  var App = window.WriteOnApp;
  var state = App.getState();
  App.clearMultiBlockSelection();
  window.getSelection().removeAllRanges();
  document.activeElement.blur();
  Object.assign(state.settings, made.settings, { focusDimChosen: true });
  Object.assign(state, { activeBlockId: null, lineGoalX: null, hoveredAlt: null, hoveredPara: null, lastPointerType: null, selectionState: null });
  App.getDoc().title = 'Harbour';
  App.getDoc().blocks = made.blocks;
  App.getDoc().overflow = [];
  App.toggleMinimalChrome(made.focus);
  document.documentElement.style.removeProperty('--wo-kb-offset');
  App.toggleSpineView(false); // draws the page
  document.getElementById('toastContainer').innerHTML = '';
  document.querySelectorAll('*').forEach(function (node) { if (node.scrollTop) node.scrollTop = 0; });
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** In the page: the caret put before the letter `f` of the way through a paragraph's words, and the paragraph's middle. */
function put(want) {
  var all = Array.from(document.querySelectorAll(want.on));
  if (!all.length) all = Array.from(document.querySelectorAll('#editorContainer .wo-editable'));
  var root = all[Math.floor(want.which * all.length)];
  root.focus();
  var walker = document.createTreeWalker(root, 4);
  var at = Math.round(want.f * root.textContent.length);
  var place = [root, want.f === 1 ? root.childNodes.length : 0];
  while (walker.nextNode()) {
    place = [walker.currentNode, Math.min(at, walker.currentNode.length)];
    if (at <= walker.currentNode.length) break;
    at -= walker.currentNode.length;
  }
  window.getSelection().collapse(place[0], place[1]);
}

/** In the page: everything held of it now; `exact`, how far it scrolled to the pixel. */
function look(exact) {
  var state = window.WriteOnApp.getState();
  var page = document.getElementById('editorContainer');
  var html = document.documentElement;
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
  var held = sel.rangeCount > 0 && !(sel.isCollapsed && sel.anchorNode === page);
  var lit = window.CSS.highlights.get('wo-current-sentence');
  var focus = document.activeElement;
  var doc = window.WriteOnApp.getDoc();
  return [
    doc.blocks.map(function (b) { return [b.type, b.variants, b.indent, b.start, b.lang]; }),
    held ? [at(sel.anchorNode, sel.anchorOffset), at(sel.focusNode, sel.focusOffset)] : [],
    focus.id || [focus.tagName, focus.closest('.wo-block') ? Array.prototype.indexOf.call(page.children, focus.closest('.wo-block')) : -1],
    Array.from(page.querySelectorAll('.is-caret'), function (n) { return Array.prototype.indexOf.call(page.children, n); }),
    page.querySelectorAll('.is-multi-selected').length,
    lit ? Array.from(lit).join('/') : null,
    ['data-typewriter', 'data-focus-dim', 'data-pointer'].map(function (name) { return html.getAttribute(name); }),
    document.getElementById('pageContainer').scrollTop > 0,
    exact ? [document.getElementById('pageContainer').scrollTop, state.lineGoalX, html.style.getPropertyValue('--wo-kb-offset')] : null,
    [state.undoStack.length, state.redoStack.length]
  ];
}

/** The page has scrolled as far as it is going to, and what follows a key has been done. */
function settled(page) {
  return page.evaluate(function () {
    var scroller = document.getElementById('pageContainer');
    return new Promise(function (done) {
      var still = 0;
      var was = null;
      (function frame() {
        still = scroller.scrollTop === was ? still + 1 : 0;
        was = scroller.scrollTop;
        if (still === 3) done();
        else requestAnimationFrame(frame);
      })();
    });
  });
}

test('the caret moved, typed at and kept in view by real keys, a mouse and a finger goes where it went', { timeout: 60 * 60 * 1000 }, async function () {
  /** A page in a small window or a phone's, on a draft of its own. */
  async function open(kind) {
    var phone = kind === 'phone';
    var context = await app.browser.newContext({ viewport: SIZE[kind], hasTouch: phone, isMobile: phone, reducedMotion: 'reduce' });
    var page = await context.newPage();
    await page.clock.setFixedTime(1800000000000); // whatever day it runs on; timers go on
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.evaluate(async function () {
      await window.WriteOnApp.getState().recoveryReady;
      var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
      window.WriteOnApp.getState().docs.push(draft);
      window.WriteOnApp.switchDraft(draft.id);
      window.WriteOnApp.setViewMode('write');
      await window.WriteOnApp.saveNow();
      // Which letter is above which is the font's to say, and code is drawn in one of the machine's own:
      // here everything is in one the page carries, its widths not rounded to the machine's taste, so that
      // every machine says the same.
      var face = new CSSStyleSheet();
      face.replaceSync("* { font-family: 'IBM Plex Mono' !important; text-rendering: geometricPrecision !important; }");
      document.adoptedStyleSheets = [face];
      await Promise.all(Array.from(document.fonts).filter(function (f) { return /IBM Plex Mono/.test(f.family); }).map(function (f) { return f.load(); }));
      await document.fonts.ready;
    });
    return { kind: kind, context: context, page: page };
  }

  function actions(on) {
    var page = on.page;

    async function caret(r, selector, f) {
      await page.evaluate(put, { on: '#editorContainer ' + (selector || '.wo-editable'), which: r.int(100) / 100, f: f === undefined ? r.pick([0, 1, r.int(100) / 100, r.int(100) / 100]) : f });
      await settled(page);
    }
    /** Each key waits for the one before: Chromium scrolls to the caret a moment after it. */
    async function keys(names) {
      for (var i = 0; i < names.length; i += 1) {
        await page.keyboard.press(names[i]);
        await settled(page);
      }
    }
    function type(text) { return keys(text.split('')); }
    function presses(names) {
      return async function (r) {
        await caret(r);
        var how = r.pick(['', '', '', '', 'Shift+', 'Control+']);
        var run = [];
        for (var i = 0; i < 2 + r.int(6); i += 1) run.push(how + r.pick(names));
        await keys(run);
      };
    }
    /** A click or a tap on the paragraph; with `under`, on the empty page that far below it. */
    async function press(where, under) {
      var box = await page.locator(where).last().boundingBox();
      var x = box.x + box.width / 3;
      var y = under ? box.y + box.height + under : Math.min(box.y + box.height / 2, SIZE[on.kind].height - 90);
      if (on.kind === 'phone') await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      await settled(page);
    }

    return {
      'Up and Down': presses(['ArrowUp', 'ArrowDown']),
      'Down': presses(['ArrowDown']),
      'Up': presses(['ArrowUp']),
      'the arrows': presses(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']),
      'Right at the end': async function (r) {
        await caret(r, null, 1);
        await keys([r.pick(['ArrowRight', 'Control+ArrowRight', 'Shift+ArrowRight']), 'ArrowDown']);
      },
      'Left at the start': async function (r) {
        await caret(r, null, 0);
        await keys([r.pick(['ArrowLeft', 'Control+ArrowLeft', 'Shift+ArrowLeft']), 'ArrowUp']);
      },
      'code': async function (r) {
        await caret(r, '.wo-code', r.pick([1, 1, 0.5]));
        await keys(['Enter'].concat(r.pick([[], ['Enter'], ['Enter', 'Enter'], ['Shift+Enter', 'Shift+Enter']])));
        await type('z');
      },
      'code begun': async function (r) {
        await caret(r, null, 1);
        await keys(['Enter']);
        await type(r.pick(['```', '```js']));
        await keys(['Enter']);
        await type('zy');
      },
      'a list': async function (r) {
        await caret(r, '.wo-block[data-type="ul"] .wo-editable, .wo-block[data-type="ol"] .wo-editable');
        await keys(r.pick([['Tab'], ['Tab', 'Tab', 'Shift+Tab'], ['Enter', 'Tab'], ['Home', 'Backspace']]));
        await type('z');
      },
      'paragraphs joined': async function (r) {
        await caret(r, null, 0);
        await keys(['Backspace', 'ArrowDown']);
      },
      'under the draft': async function () {
        await page.evaluate(function () { document.getElementById('pageContainer').scrollTop = 1e6; });
        await press('#editorContainer .wo-block', 14);
        await type('zy. Words');
      },
      'typing at the end': async function (r) {
        await caret(r, '.wo-block:nth-last-child(-n+3) .wo-editable', 1);
        for (var i = 0; i < 4; i += 1) {
          await keys(['Enter']);
          await type(r.pick(['z', 'Two words. And three more']));
        }
      },
      'focus mode': async function (r) {
        await caret(r);
        await page.evaluate(function () { window.WriteOnApp.toggleMinimalChrome(); });
        await settled(page);
        await type('z. Now ');
      },
      'a press, then keys': async function (r) {
        await press('.wo-block[data-block-id="b' + r.int(4) + '"] .wo-editable');
        await keys(['ArrowDown', 'ArrowDown', 'ArrowUp']);
      },
      'the keyboard opens': async function (r) {
        await press('.wo-block[data-block-id="b' + (2 + r.int(3)) + '"] .wo-editable');
        await caret(r, '.wo-block:nth-last-child(-n+4) .wo-editable', 1);
        await page.setViewportSize({ width: SIZE[on.kind].width, height: 380 });
        await settled(page);
        await type('z');
      }
    };
  }

  var pages = { desktop: null, phone: null };
  var got = {};
  var reached = {};
  var EVERY = null;

  async function act(on, r, seed, i) {
    var page = on.page;
    var all = actions(on);
    EVERY = Object.keys(all);
    var name = EVERY[(seed - 1) * ACTS + i] || r.pick(EVERY); // each once, before chance chooses

    async function step(run) {
      await page.evaluate(function () { window.WriteOnApp.getState().lastTypingUndoAt = 0; });
      await run();
      await settled(page);
      return page.evaluate(look, Boolean(OUT));
    }

    await page.setViewportSize(SIZE[on.kind]);
    await page.mouse.move(0, 0); // left over a take, the arrows would flip it
    await page.evaluate(show, { blocks: draft(r), focus: r.chance(0.5), settings: { typewriter: r.chance(0.7), focusDim: r.pick(['sentence', 'sentence', 'paragraph', 'off']) } });
    await settled(page);
    var out = [name];
    out.push(await step(function () { return all[name](r); }));
    out.push(await step(function () { return page.keyboard.press(r.pick(['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowRight'])); }));
    out.push(await step(function () { return page.keyboard.type('y'); }));
    for (var u = 0; u < 2; u += 1) out.push(await step(function () { return page.evaluate(function () { window.WriteOnApp.performUndo(); }); }));
    reached[name] = true;
    return out;
  }

  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var kind = seed % 2 ? 'desktop' : 'phone';
    pages[kind] = pages[kind] || await open(kind);
    var r = pin.madeUp.random(seed + 29000000);
    got[seed] = [];
    for (var i = 0; i < ACTS; i += 1) got[seed].push(await act(pages[kind], r, seed, i));
  }
  if (pages.desktop) await pages.desktop.context.close();
  if (pages.phone) await pages.phone.context.close();
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');
  EVERY.forEach(function (what) { assert.ok(reached[what], what + ' never came up'); });
  var hashes = {};
  Object.keys(got).forEach(function (s) { hashes[s] = got[s].map(pin.hash); });
  if (process.env.PIN_CARET) fs.writeFileSync(KEPT, JSON.stringify(hashes, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) { assert.equal(hashes[s][i], want, 'seed ' + s + ', act ' + i + ' now gives ' + JSON.stringify(got[s][i], null, 1)); });
  });
});
