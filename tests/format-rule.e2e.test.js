'use strict';

// The rule for bold, italic and strikethrough (stream #188, format-words), held on made-up drafts from a seed:
// given on any choice, the format shows on the words chosen and nowhere else, the same command again takes it
// off, and every letter, figure, star, address, equation, piece of code, table and take stays what it was. What
// can't take the format stays as it is, and where nothing can, no undo step is left. What each letter should
// look like is worked out from the page alone (tests/helpers/shown-letters.js), not by the code under test.
//
//   RULE_SEEDS=2000  runs that many seeds, from RULE_FROM (1)
//   RULE_SAY=1       says each act where some of the words chosen stayed as they were
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var changes = require('./helpers/browser-changes.js');
var madeUp = require('./helpers/made-up-paragraphs.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var model = require('./helpers/shown-letters.js');

var FROM = Number(process.env.RULE_FROM) || 1;
var SEEDS = Number(process.env.RULE_SEEDS) || 24;
var ACTS = 12;

async function open() {
  var kept = {};
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'first', type: 'p', variants: ['The boats.'], activeVariant: 0 }] }],
    width: 1400,
    beforeParse: function (win) {
      var part;
      Object.defineProperty(win, 'WriteOnLinksUi', { // the app context app.js hands its parts
        configurable: true,
        get: function () { return part; },
        set: function (own) { part = { install: function (app) { kept.app = app; return own.install(app); } }; }
      });
      win.getComputedStyle = function () { return { lineHeight: '28px', getPropertyValue: function () { return ''; } }; };
      memoryIdb().install(win);
    }
  });
  ctx.app = kept.app;
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

async function close(ctx) {
  await appDom.settle(ctx);
  await ctx.app.saveToStorage();
  await appDom.closeApp(ctx.dom);
}

function draft(seed, r) {
  var made = madeUp.made(seed);
  var from = r.int(made.blocks.length);
  var blocks = made.blocks.slice(from, from + 2).filter(function (b) { return b.variants[b.activeVariant].length < 400; });
  for (var i = 0; i < 4; i += 1) {
    blocks.splice(r.int(blocks.length + 1), 0, { id: 'plain' + i, type: r.pick(['p', 'p', 'p', 'quote', 'h2', 'ul', 'code']), variants: [r.pick(model.LINES)], activeVariant: 0 });
  }
  blocks.splice(r.int(blocks.length + 1), 0, { id: 'table', type: 'table', variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'], activeVariant: 0 });
  return { blocks: blocks, meta: made.meta };
}

function show(ctx, blocks) {
  var state = ctx.state;
  ctx.win.getSelection().removeAllRanges();
  state.selectionState = null;
  state.multiBlockSelection = null;
  state.liveFormatEntered = null;
  if (blocks) ctx.App.getDoc().blocks = ctx.win.JSON.parse(JSON.stringify(blocks));
  ctx.app.renderPageBlocks();
  state.undoStack.length = 0;
}

function heard(ctx) { ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange')); }
function stored(ctx) { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[b.activeVariant]; }); }

/** What each paragraph shows, by its block's id; code and tables as they are stored. */
function look(ctx, rangeIn) {
  var out = {};
  ctx.App.getDoc().blocks.forEach(function (b) {
    var editable = ctx.app.blockEditable(b.id);
    var words = editable && !/^(?:code|table|hr)$/.test(b.type);
    out[b.id] = words ? model.shownLetters(editable, rangeIn(editable)) : b.variants[b.activeVariant];
  });
  return out;
}

/** Chooses something, and gives what is chosen in a paragraph: a range, or null. */
var CHOICES = {
  'part of a paragraph': function (ctx, r) {
    var on = r.pick(Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable')));
    var range = r.chance(0.2) ? null : changes.range(r, on);
    if (!range) {
      range = ctx.doc.createRange();
      range.selectNodeContents(on);
    }
    on.focus();
    var sel = ctx.win.getSelection();
    sel.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
    heard(ctx);
    if (range.collapsed || !range.toString().trim()) {
      var word = ctx.app.expandCaretToWordIfCollapsed();
      if (!word) return null;
      range = word.range;
    }
    return function (editable) { return editable === on ? range : null; };
  },
  'several paragraphs': function (ctx, r) {
    var ids = Array.from(ctx.App.getDoc().blocks, function (b) { return b.id; });
    var from = r.int(ids.length - 1);
    var to = Math.min(ids.length - 1, from + 1 + r.int(4));
    ctx.app.setMultiBlockSelection(ids[from], ids[to]);
    return function (editable) {
      var at = ids.indexOf(editable.getAttribute('data-block-id'));
      if (at < from || at > to) return null;
      var range = ctx.doc.createRange();
      range.selectNodeContents(editable);
      return range;
    };
  }
};

var GIVE = {
  bold: function (ctx) { ctx.App.runCommand({ id: 'format.bold', run: 'bold' }); },
  italic: function (ctx) { ctx.App.runCommand({ id: 'format.italic', run: 'italic' }); },
  struck: function (ctx) { ctx.doc.getElementById('selStrikeBtn').click(); }
};

function lettersIn(shown) { return Object.keys(shown).filter(function (id) { return typeof shown[id] !== 'string'; }); }

/** What is wrong with the page, in any paragraph. */
function wrongIn(before, after, format, on) {
  return Object.keys(before).map(function (id) {
    if (typeof before[id] === 'string') return before[id] === after[id] ? '' : id + ' was changed';
    var said = model.wrong(before[id], after[id], format, on);
    return said && id + ': ' + said;
  }).filter(Boolean).join('; ');
}

function none() { return null; }

/** How many chosen letters, in all the paragraphs, aren't in the format (or out of it) as they were to be. */
function keptIn(before, after, format, on) {
  return lettersIn(before).reduce(function (n, id) { return n + model.kept(before[id], after[id], format, on); }, 0);
}

/** What the page shows now, with what was chosen before the format. */
function chosenAs(after, before) {
  lettersIn(after).forEach(function (id) { after[id].forEach(function (l, i) { l.chosen = before[id][i].chosen; }); });
  return after;
}

/** One format given twice. What it did: 'put on', 'taken off', or 'nothing to do'; with 'some stayed' where chosen words couldn't have it. */
function act(ctx, r, seed, say) {
  var made = draft(seed, r);
  var where = r.chance(0.35) ? 'several paragraphs' : 'part of a paragraph';
  var format = where === 'several paragraphs' ? r.pick(['bold', 'italic']) : r.pick(['bold', 'italic', 'struck']);
  ctx.App.getDoc().meta = Object.assign(ctx.App.getDoc().meta, ctx.win.JSON.parse(JSON.stringify(made.meta)));
  show(ctx, made.blocks);
  var rangeIn = CHOICES[where](ctx, r);
  if (!rangeIn) return 'nothing to do';
  var before = look(ctx, rangeIn);
  var was = stored(ctx);
  var all = lettersIn(before).reduce(function (list, id) { return list.concat(before[id]); }, []);
  var on = model.goesOn(all, format);
  function given() { return JSON.stringify([seed, where, format, was, stored(ctx), all.filter(function (l) { return l.chosen; }).map(function (l) { return l.at; }).join('')]); }

  GIVE[format](ctx);
  var changed = JSON.stringify(stored(ctx)) !== JSON.stringify(was);
  assert.equal(ctx.state.undoStack.length, changed ? 1 : 0, 'one undo step for a change, none for nothing: ' + given());
  var after = look(ctx, none);
  if (!changed) {
    if (!all.some(function (l) { return l.word && l.chosen; })) return 'nothing to do';
    say(given());
    return 'some stayed';
  }
  if (on && wrongIn(before, after, format, true) && !wrongIn(before, after, format, false)) on = false; // no more could have it, so those that had it haven't
  assert.equal(wrongIn(before, after, format, on), '', given());
  var stayed = keptIn(before, after, format, on);

  if (!all.some(function (l) { return l.chosen; })) return on ? 'put on' : 'taken off'; // only a picture or an equation struck: the selection is put back by the letters that show
  GIVE[format](ctx);
  var again = stored(ctx);
  var second = look(ctx, none);
  var chosen = chosenAs(after, before);
  assert.equal(wrongIn(chosen, second, format, stayed ? null : !on), '', 'given again: ' + given());
  stayed += keptIn(chosen, second, format, !on);
  show(ctx, null);
  assert.deepEqual(look(ctx, none), second, 'drawn afresh: ' + given());
  assert.deepEqual(stored(ctx), again);
  if (stayed) say(given());
  return stayed ? 'some stayed' : on ? 'put on' : 'taken off';
}

test('a format changes the look of the words chosen, and nothing else; again, and it is off', { timeout: 30 * 60 * 1000 }, async function () {
  var ctx = await open();
  var did = {};
  var failed = [];
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 20 === 19) {
      await close(ctx); // jsdom keeps every range made until then
      ctx = await open();
    }
    var r = madeUp.random(seed + 17000000);
    for (var i = 0; i < ACTS; i += 1) {
      try {
        var what = act(ctx, r, seed, function (said) { if (process.env.RULE_SAY) console.log('stayed ' + said); });
        did[what] = (did[what] || 0) + 1;
      } catch (err) {
        failed.push(err.message.slice(0, 1500));
      }
    }
  }
  await close(ctx);
  if (process.env.RULE_SAY) console.log(JSON.stringify(did), failed.length);
  assert.equal(failed.length, 0, failed.length + ' acts broke the rule:\n' + failed.slice(0, 12).join('\n\n'));
  if (!process.env.RULE_SEEDS) assert.ok(did['put on'] > did['some stayed'] * 10 && did['taken off'] > 0, JSON.stringify(did));
});

/** The draft's paragraphs once `format` is given on them all, or on the words chosen in the first. */
function given(ctx, blocks, format, words) {
  show(ctx, blocks.map(function (b, i) { return Object.assign({ id: 'b' + i, type: 'p', activeVariant: 0 }, typeof b === 'string' ? { variants: [b] } : b); }));
  if (words) {
    var text = ctx.doc.createTreeWalker(ctx.app.blockEditable('b0'), 4);
    while (text.nextNode() && text.currentNode.nodeValue.indexOf(words) === -1);
    var at = text.currentNode.nodeValue.indexOf(words);
    ctx.app.blockEditable('b0').focus();
    ctx.win.getSelection().setBaseAndExtent(text.currentNode, at, text.currentNode, at + words.length);
    heard(ctx);
  } else ctx.app.setMultiBlockSelection('b0', 'b' + (blocks.length - 1));
  GIVE[format](ctx);
  return stored(ctx);
}

var TABLE = '| A | B |\n|---|---|\n| *c* | **d** |';

test('several paragraphs: a link, struck words, a quote, a table and code among them', async function () {
  var ctx = await open();
  assert.deepEqual(given(ctx, ['*[The harbour](https://e.com/h)*', '**~~struck~~**', '**x**'], 'bold'), ['***[The harbour](https://e.com/h)***', '**~~struck~~**', '**x**']);
  GIVE.bold(ctx);
  assert.deepEqual(stored(ctx), ['*[The harbour](https://e.com/h)*', '~~struck~~', 'x']);

  var others = ['See https://e.com/x**y', { type: 'table', variants: [TABLE] }, { type: 'code', lang: 'js', variants: ['a = *b*;'] }, { type: 'quote', variants: ['\u201cThe tide\u201d.'] }];
  assert.deepEqual(given(ctx, others, 'bold'), ['**See https://e.com/x\\*\\*y**', TABLE, 'a = *b*;', '\u201c**The tide**\u201d.']);
  GIVE.bold(ctx);
  assert.deepEqual(stored(ctx), ['See https://e.com/x\\*\\*y', TABLE, 'a = *b*;', '\u201cThe tide\u201d.']);

  // Read with the full stop after its closing mark, as the page shows it, this quote has a _ of the writer's.
  given(ctx, [{ type: 'quote', variants: ['\u00abThe __"tide" **and**_ ***very* late**_\u00bb.'] }, 'x'], 'bold');
  assert.equal(ctx.app.blockEditable('b0').textContent.replace(/\u200b/g, ''), 'The _"tide" and very late_.');

  assert.deepEqual(given(ctx, others.slice(1, 3), 'italic'), [TABLE, 'a = *b*;']);
  assert.equal(ctx.state.undoStack.length, 0);
  await close(ctx);
});

test('one paragraph: typed stars stay, and code takes no format from a key, a menu or the browser', async function () {
  var ctx = await open();
  assert.deepEqual(given(ctx, ['2 \\* 3 \\* 4'], 'italic', '2 '), ['*2* \\* 3 \\* 4']);
  assert.deepEqual(given(ctx, ['The `code` word'], 'bold', 'ode'), ['The `code` word']);
  assert.equal(ctx.state.undoStack.length, 0);
  ['bold', 'italic', 'struck'].forEach(function (format) {
    assert.deepEqual(given(ctx, [{ type: 'code', variants: ['let boat = 1;'] }], format, 'boat'), ['let boat = 1;']);
  });
  ctx.app.blockEditable('b0').dispatchEvent(new ctx.win.InputEvent('beforeinput', { inputType: 'formatBold', bubbles: true, cancelable: true }));
  ctx.win.getSelection().collapseToEnd(); // nor is one opened for what is typed next
  GIVE.bold(ctx);
  assert.equal(ctx.app.blockEditable('b0').innerHTML, 'let boat = 1;\n');
  assert.equal(ctx.state.undoStack.length, 0);
  await close(ctx);
});

test('given before the browser has said the selection moved, a format goes on the words chosen now', async function () {
  var ctx = await open();
  ['bold', 'italic', 'struck'].forEach(function (format) {
    var mark = { bold: '**', italic: '*', struck: '~~' }[format];
    given(ctx, ['The late tide', 'The gulls waited'], format, 'late'); // its words are still chosen, as far as the app was told
    var text = ctx.app.blockEditable('b1').firstChild;
    ctx.app.blockEditable('b1').focus();
    ctx.win.getSelection().setBaseAndExtent(text, 4, text, 9);
    GIVE[format](ctx);
    assert.deepEqual(stored(ctx), ['The ' + mark + 'late' + mark + ' tide', 'The ' + mark + 'gulls' + mark + ' waited'], format);
  });
  await close(ctx);
});

test('a caret in a word: the command again takes the format off the word', async function () {
  var ctx = await open();
  given(ctx, ['The late tide'], 'bold', 'late');
  GIVE.bold(ctx);
  var text = ctx.app.blockEditable('b0').firstChild;
  function caret(at) {
    ctx.win.getSelection().collapse(text, at);
    heard(ctx);
  }
  caret(4);
  GIVE.bold(ctx);
  assert.deepEqual(stored(ctx), ['The **late** tide']);
  GIVE.bold(ctx);
  assert.deepEqual(stored(ctx), ['The late tide']);

  show(ctx, [{ id: 'b0', type: 'p', variants: ['5*km and* on'], activeVariant: 0 }]); // the word joins the italic beside it
  text = ctx.app.blockEditable('b0').firstChild;
  caret(1);
  GIVE.italic(ctx);
  assert.deepEqual(stored(ctx), ['*5km and* on']);
  GIVE.italic(ctx);
  assert.deepEqual(stored(ctx), ['5*km and* on']);
  await close(ctx);
});

test('what is stored exports with its formats, addresses and typed stars', async function () {
  var ctx = await open();
  given(ctx, ['*[The harbour](https://e.com/h)*', '~~struck~~', '2 \\* 3 \\* 4', '**The first** `code` word', 'go {now || >later} on', 'On $a*b$', { type: 'code', variants: ['a = *b*;'] }], 'bold');
  var doc = ctx.App.getDoc();
  var md = ctx.Core.serializeCleanMarkdown(doc);
  ['***[The harbour](https://e.com/h)***', '**~~struck~~**', '**2 \\* 3 \\* 4**', '**The first `code` word**', '**go** later **on**', '**On $a*b$**', '```\na = *b*;\n```'].forEach(function (want) {
    assert.ok(md.indexOf(want) !== -1, want + ' in ' + md);
  });

  var tex = ctx.win.WriteOnLatex.exportLatex(doc);
  ['\\href{https://e.com/h}{\\emph{\\textbf{The harbour}}}', '\\sout{\\textbf{struck}}', '\\textbf{2 }\\textbf{*}\\textbf{ 3 }\\textbf{*}\\textbf{ 4}', '\\textbf{The first }\\texttt{code}\\textbf{ word}', '\\textbf{go} later \\textbf{on}', '$a*b$', 'a = *b*;'].forEach(function (want) {
    assert.ok(tex.indexOf(want) !== -1, want + ' in ' + tex.slice(tex.indexOf('\\begin{document}')));
  });

  var page = ctx.doc.createElement('div');
  page.innerHTML = ctx.win.WriteOnNotes.html(doc, ctx.Core, ctx.win.WriteOnPublish.renderHtmlRuns);
  var link = page.querySelector('a[href="https://e.com/h"]');
  assert.ok(link.closest('strong') || link.querySelector('strong'));
  assert.ok(link.closest('em') || link.querySelector('em'));
  assert.equal(Array.from(page.querySelectorAll('p')[2].querySelectorAll('strong'), function (n) { return n.textContent; }).join(''), '2 * 3 * 4');
  assert.equal(page.querySelector('pre').textContent.trim(), 'a = *b*;');

  var word = Buffer.from(ctx.win.WriteOnDocx.exportDocxBytes(doc)).toString('latin1');
  var runs = Array.from(word.matchAll(/<w:r>(<w:rPr>.*?<\/w:rPr>)?<w:t[^>]*>([^<]*)<\/w:t>/g), function (m) { return { bold: /<w:b\/>/.test(m[1]), text: m[2] }; });
  function inWord(bold) { return runs.filter(function (run) { return run.bold === bold; }).map(function (run) { return run.text; }).join('|'); }
  assert.match(inWord(true), /The harbour\|struck\|2 \|\*\| 3 \|\*\| 4\|The first \|.* ?word\|go\|on/);
  assert.doesNotMatch(inWord(false), /\*\*/);
  assert.ok(word.indexOf('https://e.com/h') !== -1);
  await close(ctx);
});
