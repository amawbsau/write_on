'use strict';

// One mixed-up run of several windows (windows-sim.js): sixty moves picked by a seed, in windows picked by
// it, then everything left alone. What was picked is kept as a plan, `{ steps, lags, full }`, and a plan can
// be run instead of a seed, so a failing run can be made shorter (windows-shrink.js).
var core = require('../../src/core.js');
var DraftLists = require('../../src/draft-lists.js');
var Finish = require('../../src/finish.js');
var Windows = require('../../src/windows.js');
var sim = require('./windows-sim.js');

var MOVES = ['type', 'type', 'typeAndSave', 'typeAndSave', 'save', 'come', 'go', 'busy', 'open', 'close', 'wait', 'rest'];
var MARKS = ['file', 'finish', 'remove', 'rename'];
var FULL = 1100; // characters: two drafts and a few words

function draft(id) {
  return core.createDocument({ id: id, title: id, updatedAt: 5, blocks: [{ id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: ['Start.'], activeVariant: 0 }] });
}

function text(doc) { return doc.blocks.map(function (b) { return b.variants[0]; }).join(' | '); }
function texts(docs) { return Array.from(docs, text).sort(); }
function textsIn(raw) { return texts(JSON.parse(raw).docs); }

/** Options for a run, from its seed: how many windows, how long between moves, how late a write is seen, and the rest. */
function varied(seed) {
  var pick = sim.random(seed * 7 + 3);
  function one(of) { return of[pick(of.length)]; }
  return { windows: 2 + pick(4), pause: one([5, 60, 60, 300, 1500]), lag: one([0, 12, 12, 40]), full: one([false, false, true, 'always']), closes: Boolean(pick(2)), marks: Boolean(pick(4)) };
}

/** A source of numbers: picked and kept in `list`, or read back from it. */
function numbers(list, replay, make) {
  var i = 0;
  return function () {
    if (replay) return list[i++] || 0;
    list.push(make());
    return list[list.length - 1];
  };
}

async function run(seed, options, given, watch) {
  var opts = Object.assign({ windows: 3, pause: 60 }, options);
  var pick = sim.random(seed);
  var plan = given || { steps: [], lags: [], full: [] };
  var lag = numbers(plan.lags, given, function () { return pick(opts.lag); });
  var isFull = numbers(plan.full, given, function () { return pick(2); });
  var world = sim.simulate([draft('Harbour'), draft('Quay')], {
    lag: function () { return opts.lag ? lag() : 0; },
    limit: opts.full ? function () { return opts.full === 'always' || isFull() ? FULL : Infinity; } : null
  });
  if (watch) watch(world);
  var words = [];
  function open() { return world.windows.filter(function (w) { return !w.closed; }); }

  /** A step's own numbers are picked when it is first run, and kept in it. */
  function number(step, key, make) {
    if (step[key] === undefined) step[key] = make();
    return step[key];
  }
  function live(win) { return DraftLists.live(win.state.docs); }
  function type(win, step) {
    var doc = win.app.activeDoc();
    var word = number(step, 'word', function () { return 'w' + words.length + 'x'; });
    var atEnd = number(step, 'atEnd', function () { return pick(3) > 0; }); // mostly at the end, now and then at the start
    if (doc.meta.finished) return; // read only (ADR 0065)
    var block = doc.blocks[1];
    var at = atEnd ? block.variants[0].length : 0;
    block.variants[0] = block.variants[0].slice(0, at) + ' ' + word + ' ' + block.variants[0].slice(at);
    words.push(word);
  }
  /** A mark on any draft that isn't deleted, stored at once as the page does. */
  function mark(change) {
    return function (win, step) {
      var docs = live(win);
      if (!docs.length) return;
      change(docs[number(step, 'draft', function () { return pick(docs.length); }) % docs.length], step, win);
      win.app.keepADraftShown();
      win.app.saveToStorage();
    };
  }
  var moves = {
    type: type,
    typeAndSave: function (win, step) { type(win, step); win.app.saveToStorage(); },
    save: function (win) { win.app.saveToStorage(); },
    come: function (win) { win.hear('focus'); },
    go: function (win, step) {
      var docs = live(win);
      if (!docs.length) return;
      win.state.activeDocId = docs[number(step, 'draft', function () { return pick(docs.length); }) % docs.length].id;
      win.app.saveToStorage();
    },
    busy: function (win) { win.busy = !win.busy; },
    open: function () { if (open().length < opts.windows) world.open(); },
    close: function (win) { if (opts.closes && open().length > 1) world.close(win); },
    wait: function () {},
    rest: function () { return world.run(1500); },
    file: mark(function (doc, step) { doc.meta.folder = 'F' + number(step, 'folder', function () { return pick(3); }); }),
    finish: mark(function (doc) { if (doc.meta.finished) Finish.moveBack(doc); else Finish.mark(doc, world.now()); }),
    remove: mark(function (doc, step, win) { if (live(win).length > 1) doc.meta.deletedAt = world.now(); }),
    // Shown first: the page renames only the draft it shows.
    rename: mark(function (doc, step, win) {
      if (doc.meta.finished) return;
      win.state.activeDocId = doc.id;
      doc.title = number(step, 'title', function () { return 'T' + pick(1000); });
    })
  };
  async function make(step) {
    var win = world.windows[step.win];
    if (win && !win.closed) await moves[step.move](win, step);
    await world.run(number(step, 'pause', function () { return pick(opts.pause); }));
  }

  world.open();
  world.open();
  var bag = opts.marks ? MOVES.concat(MARKS) : MOVES;
  for (var i = 0; i < (given ? plan.steps.length : 60); i += 1) {
    if (!given) plan.steps.push({ move: bag[pick(bag.length)], win: world.windows.indexOf(open()[pick(open().length)]) });
    await make(plan.steps[i]);
  }
  open().forEach(function (win) { win.busy = false; win.app.saveToStorage(); });
  await world.run(5000);
  open().forEach(function (win) { win.hear('focus'); });
  await world.run(5000);
  var writes = world.writes;
  await world.run(60000);

  /** What a run is judged by: every draft's words, and with marks its title and how it is marked too. */
  function shown(docs) {
    if (!opts.marks) return texts(docs);
    return Array.from(docs, function (doc) { return text(doc) + ' = ' + doc.title + ' ' + Windows.marksOf(doc); }).sort();
  }
  function shownIn(raw) { return shown(JSON.parse(raw).docs); }
  var stored = opts.full ? world.db : world.local;
  return {
    plan: plan,
    writesAfter: world.writes - writes,
    lost: words.filter(function (w) { return !textsIn(stored).some(function (t) { return t.split(' ').indexOf(w) !== -1; }); }),
    end: shownIn(stored),
    recovery: shownIn(world.db),
    windows: open().map(function (win) { return shown(win.state.docs); })
  };
}

module.exports = { run: run, varied: varied, draft: draft, texts: texts, textsIn: textsIn };
