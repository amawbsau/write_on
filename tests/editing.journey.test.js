'use strict';

// Typing in a paragraph in Chromium, and what comes with it (stream #188, app-split step 6 part 33:
// src/editing-ui.js), with real keys, a real mouse, the clipboard and an IME's own events: what a paragraph's
// first letters make of it, quotation marks, typography and an address as they are typed, bold and italic, Tab
// and the arrows, several paragraphs chosen by Shift and deleted, a paragraph left while its marks show, clicks
// on what is in it and the arrows with the pointer over a take, words and pictures pasted and dropped, and Undo.
// tests/editing-stored.e2e.test.js holds many more, in jsdom. Written on the code as it stood in app.js, before
// the move. The fixture keeps short hashes, by seed: odd seeds are a desktop window, even ones a phone.
//
//   PIN_EDITING=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   EDITING_SEEDS=100   runs that many seeds, from EDITING_FROM (1); EDITING_OUT=<file> writes what each did, to
//                       compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pin = require('./helpers/editing-pin.js');
var app = require('./helpers/chromium.js').staticPage();

var COMMITTED = 4;
var ACTS = 14;
var FROM = Number(process.env.EDITING_FROM) || 1;
var SEEDS = Number(process.env.EDITING_SEEDS) || COMMITTED;
var OUT = process.env.EDITING_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'editing-chromium.json');

var LINES = ['The boats came in late and the gulls waited.', 'The **boats came** in *late*. And ***the gulls*** waited!', 'He said {now || >later || soon} and {~~never~~} again.', 'word', '',
  'A note^[of the *tide*] here, and^[another] there.', 'The [old *quay*](https://example.com/q) at `night`, $x^2$ too.', '{a [link](https://example.com/in) || none} and more.', 'Look: ![a boat](wo-img://here) there.'];
var QUOTES = ['“The gulls *sat* there.”', '“Gulls waited”.', 'No marks', ''];
var PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
var SIZE = { desktop: { width: 1000, height: 800 }, phone: { width: 390, height: 800 } };

function draft(r) {
  var blocks = [];
  function add(type, takes) { blocks.push({ id: 'b' + blocks.length, type: type, variants: takes, activeVariant: 0 }); }
  if (r.chance(0.3)) add('h1', [r.pick(['Harbour', ''])]);
  LINES.slice(5).forEach(function (line) { if (r.chance(0.5)) add('p', [line]); });
  add('p', [LINES[2]]);
  for (var i = 0; i < 2; i += 1) add(r.pick(['p', 'p', 'h2']), r.chance(0.2) ? [r.pick(LINES), 'Another.'] : [r.pick(LINES)]);
  add('p', ['']);
  add('quote', [r.pick(QUOTES)]);
  add('ul', ['One item']);
  add('ol', ['Another, *later*']);
  if (r.chance(0.5)) add('code', ['let boat = late;\nreturn boat;']);
  add('p', [r.pick(LINES)]);
  if (r.chance(0.4)) add('hr', ['---']);
  return blocks;
}

/** In the page: the draft shown afresh, nothing left of the act before. */
function show(made) {
  var App = window.WriteOnApp;
  var state = App.getState();
  var doc = App.getDoc();
  App.clearMultiBlockSelection();
  window.getSelection().removeAllRanges();
  document.activeElement.blur();
  document.querySelectorAll('.wo-popover').forEach(function (n) { n.classList.add('wo-hidden'); });
  Object.assign(state, { altTarget: null, ghostTarget: null, linkTarget: null, noteTarget: null, imageTarget: null, mathTarget: null, selectionState: null, activeBlockId: null, lineGoalX: null,
    hoveredAlt: null, hoveredPara: null, lastPointerType: null, activeStyleGuides: made.guides, styleReport: null, sessionTouchedBlocks: {} });
  doc.title = 'Harbour';
  doc.blocks = made.blocks;
  doc.overflow = [];
  doc.meta.images = { here: { id: 'here', filename: 'here.png', dataUri: made.picture, alt: 'a boat' } };
  App.toggleSpineView(false); // draws the page
  document.getElementById('toastContainer').innerHTML = '';
  document.querySelectorAll('*').forEach(function (node) { if (node.scrollTop) node.scrollTop = 0; });
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** In the page: the caret put `f` of the way through a paragraph's words, or `over` the words from there on. */
function put(want) {
  var all = Array.from(document.querySelectorAll('#editorContainer ' + want.on));
  if (!all.length) all = Array.from(document.querySelectorAll('#editorContainer .wo-editable'));
  var root = all[Math.floor(want.which * all.length)];
  root.focus();
  function place(f) {
    var walker = document.createTreeWalker(root, 4);
    var at = Math.round(f * root.textContent.length);
    var out = [root, f === 1 ? root.childNodes.length : 0];
    while (walker.nextNode()) {
      out = [walker.currentNode, Math.min(at, walker.currentNode.length)];
      if (at <= walker.currentNode.length) break;
      at -= walker.currentNode.length;
    }
    return out;
  }
  var from = place(want.f);
  var to = want.over ? place(want.over) : from;
  window.getSelection().setBaseAndExtent(from[0], from[1], to[0], to[1]);
}

/** In the page: files or words given to the paragraph the caret is in, as a paste or a drop brings them. */
function bring(given) {
  var root = document.activeElement.closest('.wo-editable');
  var data = new DataTransfer();
  given.files.forEach(function (f) {
    data.items.add(new File([Uint8Array.from(atob(given.picture.split(',')[1]), function (c) { return c.charCodeAt(0); })], f[0], { type: f[1] }));
  });
  if (given.words) data.setData('text/plain', given.words);
  var box = root.getBoundingClientRect();
  var how = { bubbles: true, cancelable: true, clientX: box.left + 5, clientY: box.top + 10 };
  root.dispatchEvent(given.type === 'paste' ? new ClipboardEvent('paste', Object.assign({ clipboardData: data }, how)) : new DragEvent('drop', Object.assign({ dataTransfer: data }, how)));
}

/** In the page: everything held of it now. */
function look() {
  var state = window.WriteOnApp.getState();
  var page = document.getElementById('editorContainer');
  function at(node, offset) {
    // The start of a paragraph and of its first words are one place: which of them Chromium names is chance.
    while (node && node.nodeType === 1 && offset === 0 && node.firstChild && node.firstChild.nodeType === 3) node = node.firstChild;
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
  var focus = document.activeElement;
  var doc = window.WriteOnApp.getDoc();
  return [
    doc.blocks.map(function (b) { return [b.type, b.variants, b.indent, b.start, b.lang]; }),
    [doc.title, document.getElementById('docTitleInput').value, document.title],
    Object.values(doc.meta.images).map(function (i) { return [i.filename, i.alt, i.dataUri.length]; }),
    held ? [at(sel.anchorNode, sel.anchorOffset), at(sel.focusNode, sel.focusOffset)] : [],
    focus.id || [focus.tagName, focus.closest('.wo-block') ? Array.prototype.indexOf.call(page.children, focus.closest('.wo-block')) : -1],
    Array.from(page.querySelectorAll('.is-caret'), function (n) { return Array.prototype.indexOf.call(page.children, n); }),
    Array.from(page.querySelectorAll('.is-session-touched'), function (n) { return Array.prototype.indexOf.call(page.children, n); }),
    page.querySelectorAll('.is-multi-selected').length,
    page.querySelectorAll('.wo-editable [class*="mark"]').length,
    Array.from(document.querySelectorAll('.wo-popover:not(.wo-hidden)'), function (n) { return n.id; }),
    Array.from(document.querySelectorAll('#altPopover:not(.wo-hidden) .wo-alt-option-input'), function (n) { return n.value; }),
    Boolean(state.hoveredAlt),
    Array.from(document.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }),
    [state.undoStack.length, state.redoStack.length]
  ];
}

/** What a key or a click put off for a moment has been done. */
function settled(page) {
  return page.evaluate(function () {
    return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(done, 0); }); }); });
  });
}

test('typing, the keys, clicks, pastes and drops in a paragraph do what they did', { timeout: 60 * 60 * 1000 }, async function () {
  async function open(kind) {
    var phone = kind === 'phone';
    var context = await app.browser.newContext({ viewport: SIZE[kind], hasTouch: phone, isMobile: phone, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
    var page = await context.newPage();
    await page.clock.setFixedTime(pin.NOW); // whatever day it runs on; timers go on
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.evaluate(async function () {
      await window.WriteOnApp.getState().recoveryReady;
      var made = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
      window.WriteOnApp.getState().docs.push(made);
      window.WriteOnApp.switchDraft(made.id);
      window.WriteOnApp.setViewMode('review');
      await window.WriteOnApp.saveNow();
      window.open = function () {};
      // Up and Down go by where letters are: a font the page carries, its widths not rounded (tests/caret.journey.test.js).
      var face = new CSSStyleSheet();
      face.replaceSync("* { font-family: 'Inter' !important; text-rendering: geometricPrecision !important; }");
      document.adoptedStyleSheets = [face];
      await Promise.all(Array.from(document.fonts).filter(function (f) { return /Inter/.test(f.family); }).map(function (f) { return f.load(); }));
      await document.fonts.ready;
    });
    return { kind: kind, context: context, page: page, cdp: await context.newCDPSession(page) };
  }

  function actions(on) {
    var page = on.page;
    var EMPTY = '.wo-block[data-type="p"] .wo-editable:not(:has(*)):empty';

    async function caret(r, selector, f, over) {
      await page.evaluate(put, { on: selector || '.wo-editable', which: r.int(100) / 100, f: f === undefined ? r.pick([0, 1, r.int(100) / 100]) : f, over: over });
      await settled(page);
    }
    async function keys(names) {
      for (var i = 0; i < names.length; i += 1) {
        await page.keyboard.press(names[i]);
        await settled(page);
      }
    }
    function type(text) { return keys(Array.from(text).map(function (one) { return one === ' ' ? 'Space' : one; })); }
    /** Letters no key gives, as an input method or a phone's keyboard puts them in. */
    async function insert(text) {
      await page.keyboard.insertText(text);
      await settled(page);
    }
    async function brings(kind, r, files, words) {
      await caret(r);
      await page.evaluate(bring, { type: kind, files: files, words: words, picture: PICTURE });
      var pictures = kind === 'paste' && words ? [] : files.filter(function (f) { return /^image/.test(f[1]); }); // pasted with words, they are of the words
      await page.waitForFunction(function (n) { return Object.keys(window.WriteOnApp.getDoc().meta.images).length === n; }, 1 + pictures.length);
      await settled(page);
    }
    /** A click on the middle of one of these, where the page shows it. */
    async function click(r, selector, how) {
      var all = page.locator('#editorContainer .wo-editable ' + selector);
      var n = await all.count();
      if (!n) return void await caret(r);
      await all.nth(r.int(n)).click(Object.assign({ force: true }, how));
      await settled(page);
    }
    var PICTURES = [['the_old-quay.png', 'image/png'], ['two.png', 'image/png']];

    return {
      'a prefix': async function (r) {
        await caret(r, r.chance(0.6) ? EMPTY : '.wo-block[data-type="p"] .wo-editable', 0);
        await type(r.pick(['# ', '## ', '###### ', '####### ', '> ', '- ', '* ', '1. ', '12. ', '1) ']));
        await type(r.pick(['', 'z', 'zy x']));
      },
      'a rule': async function (r) {
        await caret(r, EMPTY, 0);
        await type('---');
        await type(r.pick(['', 'z']));
      },
      'the title': async function (r) {
        await page.evaluate(function () {
          var doc = window.WriteOnApp.getDoc();
          doc.blocks[0] = { id: 'head', type: 'h1', variants: ['Harbour'], activeVariant: 0 };
          window.WriteOnApp.toggleSpineView(false);
        });
        await caret(r, '.wo-block[data-block-id="head"] .wo-editable', r.pick([0, 1]), r.pick([undefined, 1]));
        await keys(r.pick([['Backspace'], ['z', 'y'], ['z', 'Space', 'y']]));
      },
      'typography': async function (r) {
        await caret(r, '.wo-block[data-type="p"] .wo-editable');
        await type(r.pick(['a--b ', '...', '"z" ', 'it\'s ', '->', '(c)']));
      },
      'marks in a quotation': async function (r) {
        await caret(r, '.wo-block[data-type="quote"] .wo-editable', r.pick([0, 1, 1]));
        await type(r.pick(['"', '"z"', '.', '! ', ' z']));
        if (r.chance(0.4)) await insert(r.pick(['“', '”']));
        await keys(r.pick([[], ['Backspace'], ['Control+a', 'Backspace', 'z']]));
      },
      'an address': async function (r) {
        await caret(r, null, 1);
        await type(' https://a.example/z ');
        await type(r.pick(['', 'z']));
      },
      'letters composed': async function (r) {
        await caret(r, r.pick([EMPTY, '.wo-block[data-type="quote"] .wo-editable', '.wo-editable']), r.pick([0, 1]));
        var words = r.pick([['k', 'か', 'かも'], ['#', '# '], ['"', '"é'], ['-', '- ']]);
        for (var i = 0; i < words.length; i += 1) {
          await on.cdp.send('Input.imeSetComposition', { text: words[i], selectionStart: words[i].length, selectionEnd: words[i].length });
          await settled(page);
        }
        await on.cdp.send('Input.insertText', { text: words[words.length - 1] });
        await settled(page);
        await type(r.pick(['', 'z', ' ']));
      },
      'bold and italic': async function (r) {
        await caret(r, '.wo-block[data-type="p"] .wo-editable', 0.2, r.pick([undefined, 0.6]));
        await keys([r.pick(['Control+b', 'Control+i'])]);
        await type(r.pick(['z', 'z ']));
      },
      'Tab': async function (r) {
        await caret(r, r.chance(0.8) ? '.wo-block[data-type="ol"] .wo-editable' : '.wo-block[data-type="ul"] .wo-editable');
        await keys(r.pick([['Tab'], ['Tab', 'Shift+Tab'], ['Shift+Tab'], ['Tab', 'Tab']]));
        await type('z');
      },
      'the arrows': async function (r) {
        var down = r.chance(0.5);
        await caret(r, null, down ? 1 : 0);
        await keys(down ? ['ArrowDown', 'ArrowDown', 'ArrowRight'] : ['ArrowUp', 'ArrowUp', 'ArrowLeft']);
        await type('z');
      },
      'the last line': async function (r) {
        await caret(r, '.wo-block:nth-last-child(-n+2) .wo-editable', 1);
        await keys(['ArrowDown', 'ArrowDown']);
        await type('z');
      },
      'several chosen': async function (r) {
        await caret(r);
        var arrow = r.pick(['Shift+ArrowDown', 'Shift+ArrowUp']);
        await keys([arrow, arrow, arrow]);
        await keys(r.pick([['Backspace'], ['Delete'], ['Tab'], ['z'], ['ArrowDown', 'z']]));
      },
      'a paragraph left': async function (r) {
        await caret(r, '.wo-block[data-type="p"] .wo-editable', 1);
        await type(' in order to utilize');
        await page.evaluate(function () { document.activeElement.blur(); });
        await settled(page);
      },
      'a link clicked': async function (r) { await click(r, 'a.wo-link', r.pick([{}, {}, { modifiers: ['Control'] }])); },
      'a take clicked': async function (r) {
        await click(r, '.wo-alt', r.pick([{}, {}, { modifiers: ['Alt'] }]));
        if (r.chance(0.4)) {
          await caret(r, '.wo-block.is-caret .wo-editable', 1);
          await type('z');
        }
      },
      'ghosted words clicked': async function (r) { await click(r, '.wo-ghost'); },
      'a note clicked': async function (r) { await click(r, '.wo-note'); },
      'an equation or a picture clicked': async function (r) { await click(r, r.pick(['.wo-math', '.wo-inline-image'])); },
      'a take under the pointer': async function (r) {
        await caret(r, null, 1);
        await page.locator('#editorContainer .wo-alt').first().hover({ force: true });
        await keys(r.pick([['ArrowDown'], ['ArrowUp'], ['ArrowDown', 'ArrowDown']]));
        await page.mouse.move(0, 0);
        await settled(page);
        await keys(['ArrowUp']);
      },
      'words pasted': async function (r) {
        await page.evaluate(function (text) { return navigator.clipboard.writeText(text); }, r.pick(['gulls', 'two *words*', 'one\n\n- two', 'https://example.com/p']));
        await caret(r, null, 0.3, r.pick([undefined, undefined, 0.5]));
        await keys(['Control+v']);
        await type('z');
      },
      'pictures pasted': function (r) { return brings('paste', r, PICTURES.slice(0, 1 + r.int(2)), r.pick(['', 'gulls'])); },
      'pictures dropped': function (r) { return brings('drop', r, PICTURES.slice(0, 1 + r.int(2)).concat(r.chance(0.3) ? [['a.txt', 'text/plain']] : []), ''); },
      'words dropped': function (r) { return brings('drop', r, r.pick([[], [], [['a.txt', 'text/plain']]]), 'gulls'); }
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
      return page.evaluate(look);
    }

    await page.mouse.move(0, 0);
    await page.evaluate(show, { blocks: draft(r), picture: PICTURE, guides: r.chance(0.5) ? ['orwell'] : [] });
    await settled(page);
    var out = [name];
    out.push(await step(function () { return all[name](r); }));
    out.push(await step(function () { return page.keyboard.type('y'); }));
    for (var u = 0; u < 2; u += 1) out.push(await step(function () { return page.evaluate(function () { window.WriteOnApp.performUndo(); }); }));
    reached[name] = true;
    return out;
  }

  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    var kind = seed % 2 ? 'desktop' : 'phone';
    pages[kind] = pages[kind] || await open(kind);
    var r = pin.madeUp.random(seed + 43000000);
    got[seed] = [];
    for (var i = 0; i < ACTS; i += 1) got[seed].push(JSON.parse(pin.scrub(await act(pages[kind], r, seed, i))));
  }
  if (pages.desktop) await pages.desktop.context.close();
  if (pages.phone) await pages.phone.context.close();
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');
  EVERY.forEach(function (what) { assert.ok(reached[what], what + ' never came up'); });
  var hashes = {};
  Object.keys(got).forEach(function (s) { hashes[s] = got[s].map(pin.hash); });
  if (process.env.PIN_EDITING) fs.writeFileSync(KEPT, JSON.stringify(hashes, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) { assert.equal(hashes[s][i], want, 'seed ' + s + ', act ' + i + ' now gives ' + JSON.stringify(got[s][i], null, 1)); });
  });
});
