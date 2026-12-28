'use strict';

// The rule for a take, a ghost and a sweep (stream #188, selection-fixes), held on made-up drafts from a seed:
// each acts on the words chosen now and on no others, every letter, mark, address, equation, piece of code and
// take is still there afterwards (in the take, the ghosted words or the card), what can't be written so that it
// reads back the same is refused, in Source nothing on the page is touched, and Undo puts everything back. What
// was chosen, and what each paragraph shows, are read from the page (tests/helpers/shown-letters.js), not by
// the code under test. tests/selection-rule.journey.test.js holds what needs a real browser's selection.
//
//   RULE_SEEDS=2000  runs that many seeds, from RULE_FROM (1); RULE_SAY=1 says how often each thing was done
var test = require('node:test');
var assert = require('node:assert/strict');
var pin = require('./helpers/editing-pin.js');
var model = require('./helpers/shown-letters.js');
var madeUp = pin.madeUp;
var byId = pin.byId;
var editables = pin.editables;

var FROM = Number(process.env.RULE_FROM) || 1;
var SEEDS = Number(process.env.RULE_SEEDS) || 24;
var ACTS = 14;

var MARKED = ['See `a ~~} b` there.', 'A {~~ never closed, and more.', '`{~~ open` and `shut ~~}` words.', 'Café naïve мир, שלום 漢字.', 'Cafe\u0301 au lait, हिन्दी 42.', 'x ~~} y {a || b', '{~~One~~} two `~~}`.',
  '**bold `~~}` words** here', 'let {go} of it'];

function draft(seed, r) {
  var made = madeUp.made(seed);
  var from = r.int(made.blocks.length);
  var blocks = made.blocks.slice(from, from + 2).filter(function (b) { return b.variants[b.activeVariant].length < 400; });
  for (var i = 0; i < 4; i += 1) {
    blocks.splice(r.int(blocks.length + 1), 0, { id: 'plain' + i, type: r.pick(['p', 'p', 'p', 'quote', 'h2', 'ul']), variants: [r.pick(r.chance(0.4) ? MARKED : model.LINES)], activeVariant: 0 });
  }
  blocks.splice(r.int(blocks.length + 1), 0, { id: 'code', type: 'code', variants: ['let boat = {a || b};\nreturn boat;'], activeVariant: 0 });
  blocks.splice(r.int(blocks.length + 1), 0, { id: 'table', type: 'table', variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'], activeVariant: 0 });
  return { blocks: blocks, meta: made.meta };
}

/* ---- What is on the page ---- */

function blocksNow(ctx) { return JSON.parse(JSON.stringify(ctx.App.getDoc().blocks)); }
function cards(ctx) { return Array.from(ctx.App.getDoc().overflow, function (c) { return c.text; }); }
function whole(ctx) { return JSON.stringify([ctx.App.getDoc().blocks, ctx.App.getDoc().overflow, ctx.App.getDoc().title]); }

/** What a piece of Markdown shows, letter by letter, drawn as a paragraph of its own. */
function lettersOf(ctx, md, type) {
  var on = ctx.doc.createElement('div');
  ctx.app.renderRawVariantIntoElement(on, md, ctx.win.WriteOnCore.createBlock(type || 'p', [md]));
  return letters(on);
}

/** A paragraph's letters, their looks in one string each; code cut in two is the same code. */
function letters(on, range) {
  return model.shownLetters(on, range).map(function (l) {
    var looks = [l.bold && l.word, l.italic && l.word, l.struck].map(Number).join('');
    return { is: l.at + '/' + looks + '/' + l.rest.replace('code begins', 'code'), at: l.at, chosen: l.chosen, piece: l.at.indexOf('wo-') === 0 || l.at === 'break' };
  });
}

function ghostedIn(letter) { return decodeURIComponent(letter.at.split('|')[3]); }

/** The letters, those in ghosted words shown as the words they are, in a take or a note too: a ghost holds no other. Line breaks at its end aren't drawn. */
function unghosted(ctx, list) {
  return list.reduce(function (out, l) {
    if (l.at.indexOf('wo-ghost') === 0) return out.concat(unghosted(ctx, lettersOf(ctx, ghostedIn(l))));
    if (!/^wo-(?:alt|note)/.test(l.at)) return out.concat(l.at === 'break' ? [] : l);
    return out.concat(Object.assign({}, l, { is: decodeURIComponent(l.is).replace(/\{~~|~~\}/g, '') }));
  }, []);
}

function same(a, b) { return JSON.stringify(a.map(function (l) { return l.is; })) === JSON.stringify(b.map(function (l) { return l.is; })); }
function said(list) { return list.map(function (l) { return l.at; }).join(' '); }

/** How many letters the two lists share at their start, or at their end. */
function shared(a, b, fromEnd) {
  var n = 0;
  while (n < Math.min(a.length, b.length) && a[fromEnd ? a.length - 1 - n : n].is === b[fromEnd ? b.length - 1 - n : n].is) n += 1;
  return n;
}

/** What went from `before`, whose place in `after` is `left` letters long: every way the rest can stand round it. */
function gone(before, after, left) {
  var start = shared(before, after, false);
  var end = shared(before, after, true);
  var out = [];
  for (var a = 0; a <= start; a += 1) {
    var b = after.length - left - a;
    if (b >= 0 && b <= end) out.push({ from: a, letters: before.slice(a, before.length - b), put: after.slice(a, a + left) });
  }
  return out;
}

/** Whether these are the letters chosen, all of them and none besides; a piece whose part was chosen is chosen whole. */
function areChosen(before, cut) {
  return before.every(function (l, i) {
    var within = i >= cut.from && i < cut.from + cut.letters.length;
    return l.piece || l.chosen === within;
  });
}

/* ---- Choosing, and what is done ---- */

/** No browser chooses half of a character. */
function wholeLetter(end) {
  var half = end.node.nodeType === 3 && /^[\uDC00-\uDFFF]/.test(end.node.nodeValue.slice(end.offset));
  return half ? { node: end.node, offset: end.offset - 1 } : end;
}

/** The words chosen in one paragraph, told to the app or not yet. The paragraph and the range. */
function choose(ctx, r, on, late) {
  var spot = pin.SPOTS[r.pick(['part of a word', 'a word', 'a word and its spaces', 'across pieces', 'across pieces', 'a whole paragraph'])];
  var ends = spot(r, on).map(wholeLetter);
  if (!late) {
    on.focus();
    pin.select(ctx, ends[0], ends[1]);
  } else {
    var other = r.pick(editables(ctx).filter(function (n) { return n !== on && n.textContent.trim(); }));
    other.focus();
    pin.select(ctx, { node: other, offset: 0 }, { node: other, offset: other.childNodes.length });
    on.focus();
    ctx.win.getSelection().setBaseAndExtent(ends[0].node, ends[0].offset, ends[1].node, ends[1].offset);
  }
  return ctx.win.getSelection().getRangeAt(0).cloneRange();
}

var KEYS = { take: ['/', { ctrlKey: true }], ghost: ['G', { ctrlKey: true, shiftKey: true }], sweep: ['O', { ctrlKey: true, shiftKey: true }] };
var BUTTONS = { take: 'selAltBtn', ghost: 'selGhostBtn', sweep: 'selOverflowBtn' };
var MENU = { take: 'ctxAddAltBtn', ghost: 'ctxGhostBtn', sweep: 'ctxOverflowBtn' };
var RUNS = { take: 'alt.inline', ghost: 'edit.ghost', sweep: 'edit.sweep' };

var ROADS = {
  key: function (ctx, what) { pin.press(ctx, KEYS[what][0], KEYS[what][1]); },
  toolbar: function (ctx, what) { byId(ctx, BUTTONS[what]).click(); },
  command: function (ctx, what) { ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.find(function (c) { return c.id === RUNS[what]; })); },
  'right-click': function (ctx, what) {
    var at = ctx.win.getSelection().getRangeAt(0).startContainer;
    (at.nodeType === 1 ? at : at.parentElement).dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    byId(ctx, MENU[what]).click();
  },
  more: function (ctx, what) {
    byId(ctx, 'selMoreBtn').click();
    byId(ctx, MENU[what]).click();
  }
};

/* ---- The rule for each ---- */

/** The paragraph after the act: its block, or undefined when it has gone. */
function blockOf(ctx, id) { return blocksNow(ctx).find(function (b) { return b.id === id; }); }

var RIGHT = {
  take: function (ctx, before, after) {
    return gone(before, after, 1).some(function (cut) {
      if (cut.put[0].at.indexOf('wo-alt') !== 0 || !areChosen(before, cut)) return false;
      var options = JSON.parse(decodeURIComponent(cut.put[0].at.split('|')[0].slice(6)));
      var words = lettersOf(ctx, options[0]);
      // Struck words alone are taken unstruck.
      var unstruck = cut.letters.map(function (l) { return { is: l.is.replace(/(\/..)1\//, '$10/') }; });
      return options.length === 2 && options[0] === options[1] && (same(words, cut.letters) || same(words, unstruck));
    });
  },
  ghost: function (ctx, before, after) {
    if (same(before, after)) return before.every(function (l) { return !l.chosen; }); // ghosted words ghosted
    return gone(before, after, 1).some(function (cut) {
      return cut.put[0].at.indexOf('wo-ghost') === 0 && areChosen(before, cut) && same(unghosted(ctx, cut.put), unghosted(ctx, cut.letters));
    });
  }
};

/** Whether the nth letter shown is one of a quote's own typed marks, which no one can choose. */
function isMark(on, count, n) {
  function many(name) { return (on.getAttribute(name) || '').replace(/\s/g, '').length; }
  var end = count - many('data-quote-tail');
  return n < many('data-quote-open') || (n < end && n >= end - many('data-quote-close'));
}

/** What is wrong with a sweep of the words of one paragraph; '' when they are in the card and the rest on the page. */
function sweptWrong(ctx, before, was, on) {
  // A line break left with nothing before it, or after it, goes, in a take too.
  function lines(list) {
    return list.filter(function (l) { return l.at !== 'break'; }).map(function (l) { return l.at.indexOf('wo-alt') === 0 ? Object.assign({}, l, { is: l.is.replace(/%5C%5C(?:%5Cn)?/g, '') }) : l; });
  }
  var card = cards(ctx)[0];
  if (card === undefined) return before.every(function (l) { return /^wo-alt%5B(?:%22|%2C)*%5D/.test(l.at); }) ? '' : 'no card was made'; // takes with no words in any
  var held = ctx.win.WriteOnOverflowCards.read(card);
  if (was.type === 'quote') before = before.map(function (l, i) { return isMark(on, before.length, i) ? Object.assign({}, l, { piece: true }) : l; });
  var now = blockOf(ctx, was.id);
  if (!now) {
    if (before.some(function (l) { return !l.piece && !l.chosen; })) return 'words not chosen went with them';
    return same(lines(lettersOf(ctx, held[0].variants[held[0].activeVariant], held[0].type)), lines(before)) ? '' : said(before) + ' went, and the card holds ' + card;
  }
  var after = letters(ctx.app.blockEditable(was.id));
  var inCard = lettersOf(ctx, held[0].variants[held[0].activeVariant], held[0].type);
  return gone(lines(before), lines(after), 0).some(function (cut) { return areChosen(lines(before), cut) && same(lines(inCard), cut.letters); }) ? '' : 'the page keeps ' + said(after) + ' and the card ' + card;
}

function undoes(ctx, was, given) {
  if (ctx.state.undoStack.length === 0) return void assert.equal(whole(ctx), was, 'a change with no undo step: ' + given());
  ctx.App.runCommand({ id: 'edit.undo', run: 'undo' });
  assert.equal(whole(ctx), was, 'Undo: ' + given());
}

/** Whether the paragraph shows a mark that Markdown might read, had it its pair: the reading of the rest can turn on it. */
function hasStray(list) { return list.some(function (l) { return !l.piece && /[*_~`\\[\]{}<>]/.test(l.at); }); }

/** The words alone, wherever they now are: the page's and the card's, no marks and no looks. */
function wordsIn(ctx, id) {
  var on = ctx.app.blockEditable(id);
  var held = cards(ctx).map(function (card) { return ctx.win.WriteOnOverflowCards.read(card)[0]; });
  var all = (on ? letters(on) : []).concat.apply(on ? letters(on) : [], held.map(function (b) { return lettersOf(ctx, b.variants[b.activeVariant], b.type); }));
  var list = all.reduce(function (out, l) {
    if (l.at.indexOf('wo-ghost') === 0) return out.concat(lettersOf(ctx, ghostedIn(l)));
    if (l.at.indexOf('wo-alt') !== 0) return out.concat(l);
    var options = JSON.parse(decodeURIComponent(l.at.split('|')[0].slice(6)));
    return out.concat(options.length === 2 && options[0] === options[1] ? lettersOf(ctx, options[0]) : l);
  }, []);
  return list.map(function (l) { return l.at; }).filter(function (at) { return /[\p{L}\p{N}]/u.test(at) && at.indexOf('wo-alt') !== 0; }).sort().join('');
}

/** The rule held; or, in a paragraph with a mark that has no pair, whose cut can read otherwise, at least no letter lost. */
function held(ctx, before, id, words, isRight, why) {
  if (isRight) return false;
  assert.ok(hasStray(before) && wordsIn(ctx, id) === words, why);
  return true;
}

/** The words of one paragraph, and one thing done with them. What it did. */
function inWords(ctx, r, given) {
  var on = r.pick(editables(ctx).filter(function (n) { return !n.classList.contains('wo-code') && n.textContent.replace(/[\s\u200b]/g, ''); }));
  var what = r.pick(['take', 'ghost', 'sweep']);
  var road = r.pick(Object.keys(ROADS));
  var late = road !== 'more' && r.chance(0.3);
  var range = choose(ctx, r, on, late);
  var id = on.getAttribute('data-block-id');
  given.act = [what, road, late, range.toString(), blockOf(ctx, id).variants];
  if (!range.toString().replace(/\u200b/g, '').trim()) return 'nothing chosen';
  var before = letters(on, range);
  var was = blockOf(ctx, id);
  // Not held: a quote's closing mark isn't drawn from its text, so the full stop after it, chosen, goes the other side of it.
  if (before.slice(before.length - (on.getAttribute('data-quote-tail') || '').trim().length).some(function (l) { return l.chosen; })) return 'past a quote\'s mark';
  var stored = whole(ctx);
  var words = wordsIn(ctx, id);
  var loose = false;
  var others = blocksNow(ctx).filter(function (b) { return b.id !== id; });
  ROADS[road](ctx, what);
  assert.deepEqual(blocksNow(ctx).filter(function (b) { return b.id !== id && others.some(function (o) { return o.id === b.id; }); }), others, 'another paragraph was changed: ' + given());
  var now = blockOf(ctx, id);
  if (whole(ctx) === stored || (ctx.state.altTarget && ctx.state.altTarget.mode === 'block')) {
    assert.ok(same(letters(ctx.app.blockEditable(id)), before), given()); // opening a paragraph's takes may set them out as takes of the whole
    var kept = what === 'take' ? 'opened a list, or refused' : 'refused';
    if (what !== 'take') assert.ok(ctx.doc.querySelector('.wo-toast'), 'refused without a word: ' + given());
    if (what === 'ghost') assert.match(was.variants[was.activeVariant], /\{|~~\}/, 'nothing there would end the ghost: ' + given());
    return what + ' ' + kept;
  }
  if (what === 'sweep') {
    var wrong = sweptWrong(ctx, before, was, on);
    loose = held(ctx, before, id, words, !wrong, wrong + '\n' + given());
  } else {
    assert.equal(now.ghosted, was.ghosted, given());
    var after = letters(ctx.app.blockEditable(id));
    loose = held(ctx, before, id, words, RIGHT[what](ctx, before, after), said(before) + '\nbecame ' + said(after) + '\n' + given());
    var shown = after.map(function (l) { return l.is; });
    ctx.app.renderPageBlocks();
    assert.deepEqual(letters(ctx.app.blockEditable(id)).map(function (l) { return l.is; }), shown, 'drawn afresh: ' + given());
  }
  undoes(ctx, stored, given);
  if (loose && process.env.RULE_SAY) console.log('marks read otherwise: ' + given());
  return loose ? 'marks read otherwise' : what;
}

/** A choice that isn't words of one paragraph: over two, past them, in code, in a cell, in Source. */
var ELSEWHERE = {
  'over paragraphs': function (ctx, r, what, given) {
    var on = editables(ctx).filter(function (n) { return n.textContent.trim(); });
    var a = r.int(on.length - 1);
    var from = pin.SPOTS['part of a word'](r, on[a])[0];
    var to = pin.SPOTS['part of a word'](r, on[a + 1])[1];
    on[a].focus();
    pin.select(ctx, from, to);
    var letter = /[\p{L}\p{N}]/u;
    if (!letter.test(on[a + 1].textContent)) return;
    var was = blocksNow(ctx);
    ROADS[r.pick(['key', 'command', 'toolbar'])](ctx, what);
    if (what === 'take') assert.deepEqual(blocksNow(ctx), was, given());
    if (what === 'ghost') assert.deepEqual(blocksNow(ctx).map(function (b) { return b.variants; }), was.map(function (b) { return b.variants; }), given());
    if (what === 'sweep') assert.ok(!/[⋮↑↓]/.test(whole(ctx)), given());
  },
  'past a paragraph': function (ctx, r, what, given) {
    var on = r.pick(editables(ctx).filter(function (n) { return !n.classList.contains('wo-code') && /[\p{L}\p{N}]/u.test(n.textContent); }));
    var id = on.getAttribute('data-block-id');
    var from = pin.SPOTS['a word'](r, on)[0];
    on.focus();
    var row = pin.blocksOn(ctx).indexOf(on.closest('.wo-block'));
    pin.select(ctx, from, { node: pin.page(ctx), offset: Math.min(pin.page(ctx).childNodes.length, row + 1 + r.int(2)) });
    var was = blocksNow(ctx);
    ROADS[r.pick(['key', 'command', 'toolbar'])](ctx, what);
    var left = blocksNow(ctx);
    assert.deepEqual(left.filter(function (b) { return b.id !== id; }), was.filter(function (b) { return b.id !== id; }), given());
    assert.ok(!/[⋮↑↓]/.test(whole(ctx)), given());
  },
  'in code': function (ctx, r, what, given) {
    var on = ctx.app.blockEditable('code');
    on.focus();
    pin.select(ctx, { node: on.firstChild, offset: 4 }, { node: on.firstChild, offset: r.pick([4, 8]) });
    var was = blockOf(ctx, 'code').variants;
    ROADS[r.pick(['key', 'command', 'right-click'])](ctx, what);
    if (what === 'take') assert.equal(ctx.state.altTarget.mode, 'block', given());
    if (what !== 'sweep') assert.deepEqual(blockOf(ctx, 'code').variants, was, given());
  },
  'in a cell': function (ctx, r, what, given) {
    var on = pin.page(ctx).querySelector('.wo-cell');
    on.focus();
    pin.select(ctx, { node: on.firstChild, offset: 0 }, { node: on.firstChild, offset: 4 });
    ROADS[r.pick(['key', 'command'])](ctx, what);
    if (what !== 'sweep') assert.ok(blockOf(ctx, 'table').variants[0].indexOf('| Boat | Tide |') === 0, given());
  }
};

/** Words chosen in one paragraph, then a choice somewhere else at once, with no caret between: the first words stay as they are. */
function chosenElsewhere(ctx, r, given) {
  var how = r.pick(Object.keys(ELSEWHERE));
  var what = r.pick(['take', 'ghost', 'sweep']);
  var first = r.pick(editables(ctx).filter(function (n) { return !n.classList.contains('wo-code') && n.textContent.trim(); }));
  var id = first.getAttribute('data-block-id');
  choose(ctx, r, first, false);
  given.act = [how, what, ctx.win.getSelection().toString()];
  var stored = whole(ctx);
  var was = blockOf(ctx, id);
  ELSEWHERE[how](ctx, r, what, given);
  if (how === 'in code' || how === 'in a cell') assert.deepEqual(blockOf(ctx, id), was, 'the words chosen before were changed: ' + given());
  undoes(ctx, stored, given);
  return how;
}

/** In Source: nothing on the page is touched, and it says why. */
function inSource(ctx, r, given) {
  var what = r.pick(['take', 'ghost', 'sweep']);
  choose(ctx, r, r.pick(editables(ctx)), false);
  if (r.chance(0.3)) ctx.App.setMultiBlockSelection(blocksNow(ctx)[0].id, blocksNow(ctx)[1].id);
  ctx.App.toggleSourceMode();
  byId(ctx, 'sourceTextarea').focus();
  if (r.chance(0.5)) pin.heard(ctx);
  given.act = ['in Source', what];
  var stored = whole(ctx);
  ROADS[r.pick(['key', 'command'])](ctx, what);
  assert.equal(whole(ctx), stored, given());
  assert.equal(ctx.state.undoStack.length, 0, given());
  assert.ok(byId(ctx, 'altPopover').classList.contains('wo-hidden'), given());
  assert.ok(ctx.doc.querySelector('.wo-toast'), 'said nothing: ' + given());
  return 'in Source';
}

async function each(ctx, r, seed) {
  pin.show(ctx, draft(seed, r), seed, false);
  pin.layOutRanges(ctx.win, true);
  function given() { return JSON.stringify([seed].concat(given.act)); }
  var run = r.chance(0.7) ? inWords : r.chance(0.7) ? chosenElsewhere : inSource;
  var did = run(ctx, r, given);
  await pin.settled();
  return did;
}

test('a take, a ghost and a sweep act on the words chosen, on no others, and lose none; Undo puts everything back', { timeout: 60 * 60 * 1000 }, async function () {
  var ctx = await pin.open();
  var did = {};
  var failed = [];
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 10 === 9) {
      await pin.close(ctx); // jsdom keeps every range made until then
      ctx = await pin.open();
    }
    var r = madeUp.random(seed + 23000000);
    for (var i = 0; i < ACTS; i += 1) {
      try {
        var what = await each(ctx, r, seed);
        did[what] = (did[what] || 0) + 1;
      } catch (err) {
        failed.push((err.code === 'ERR_ASSERTION' ? err.message : err.stack).slice(0, 1500));
      }
    }
  }
  await pin.close(ctx);
  if (process.env.RULE_SAY) console.log(JSON.stringify(did), failed.length);
  assert.equal(failed.length, 0, failed.length + ' acts broke the rule:\n' + failed.slice(0, 12).join('\n\n'));
  assert.ok((did['marks read otherwise'] || 0) <= SEEDS * ACTS / 50, JSON.stringify(did));
  ['take', 'ghost', 'sweep', 'ghost refused', 'in Source'].concat(Object.keys(ELSEWHERE)).forEach(function (name) {
    if (!process.env.RULE_SEEDS) assert.ok(did[name] > 0, name + ' never came up: ' + JSON.stringify(did));
  });
});
