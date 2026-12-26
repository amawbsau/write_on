'use strict';

// Windows writing, saving, following and closing in any order (ADR 0081): no written word is ever lost,
// and once they are left alone every window and both stored copies hold the same drafts, and nothing
// more is written. A failure names its seed: WRITE_ON_SEED=<seed> WRITE_ON_SEEDS=1 runs it alone.
var test = require('node:test');
var assert = require('node:assert/strict');
var core = require('../src/core.js');
var sim = require('./helpers/windows-sim.js');

var FROM = Number(process.env.WRITE_ON_SEED) || 1;
var SEEDS = Number(process.env.WRITE_ON_SEEDS) || 150;

function draft(id) {
  return core.createDocument({ id: id, title: id, updatedAt: 5, blocks: [{ id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: ['Start.'], activeVariant: 0 }] });
}

function text(doc) { return doc.blocks.map(function (b) { return b.variants[0]; }).join(' | '); }
function texts(docs) { return Array.from(docs, text).sort(); }
function textsIn(raw) { return texts(JSON.parse(raw).docs); }

async function anyOrder(seed, options) {
  try {
    return await run(seed, options);
  } catch (err) {
    if (err.message.indexOf('seed ') !== 0) err.message = 'seed ' + seed + ': ' + err.message;
    throw err;
  }
}

async function run(seed, options) {
  var opts = options || {};
  var pick = sim.random(seed);
  var world = sim.simulate([draft('Harbour'), draft('Quay')], {
    lag: function () { return opts.lag ? pick(opts.lag) : 0; },
    limit: opts.full ? function () { return opts.full === 'always' || pick(2) ? 1100 : Infinity; } : null
  });
  var words = [];
  function open() { return world.windows.filter(function (w) { return !w.closed; }); }
  function type(win) {
    var word = 'w' + words.length + 'x';
    var block = win.app.activeDoc().blocks[1];
    var at = pick(3) ? block.variants[0].length : 0; // mostly at the end, now and then at the start
    block.variants[0] = block.variants[0].slice(0, at) + ' ' + word + ' ' + block.variants[0].slice(at);
    words.push(word);
  }
  var moves = {
    type: type,
    typeAndSave: function (win) { type(win); win.app.saveToStorage(); },
    save: function (win) { win.app.saveToStorage(); },
    come: function (win) { win.hear('focus'); },
    go: function (win) { win.state.activeDocId = win.state.docs[pick(win.state.docs.length)].id; win.app.saveToStorage(); },
    busy: function (win) { win.busy = !win.busy; },
    open: function () { if (open().length < 3) world.open(); },
    close: function (win) { if (opts.closes && open().length > 1) world.close(win); },
    wait: function () {},
    rest: function () { return world.run(1500); }
  };
  var bag = ['type', 'type', 'typeAndSave', 'typeAndSave', 'save', 'come', 'go', 'busy', 'open', 'close', 'wait', 'rest'];
  world.open();
  world.open();
  for (var i = 0; i < 60; i += 1) {
    await moves[bag[pick(bag.length)]](open()[pick(open().length)]);
    await world.run(pick(opts.pause || 60));
  }
  open().forEach(function (win) { win.busy = false; win.app.saveToStorage(); });
  await world.run(5000);
  open().forEach(function (win) { win.hear('focus'); });
  await world.run(5000);
  var writes = world.writes;
  await world.run(60000);
  var name = 'seed ' + seed + ': ';
  assert.equal(world.writes, writes, name + 'the windows go on writing');
  var end = opts.full ? textsIn(world.db) : textsIn(world.local);
  assert.deepEqual(words.filter(function (w) { return !end.some(function (t) { return t.split(' ').indexOf(w) !== -1; }); }), [], name + 'words lost');
  assert.deepEqual(textsIn(world.db), end, name + 'the recovery copy holds others');
  open().forEach(function (win) { assert.deepEqual(texts(win.state.docs), end, name + 'a window holds others'); });
  return { drafts: end.length, told: world.windows.reduce(function (n, win) { return n + win.told.length; }, 0) };
}

/**
 * One writer who goes from window to window in the same paragraph, adding words and taking them out,
 * each window saving 180 ms after the last key, as the page does. Nothing is ever kept twice.
 */
async function oneWriter(seed) {
  var pick = sim.random(seed);
  var world = sim.simulate([draft('Harbour'), draft('Quay')], { lag: function () { return pick(12); } });
  world.open();
  world.open();
  var at = 0;
  var words = ['Start.'];
  for (var i = 0; i < 40; i += 1) {
    if (!pick(3)) {
      at = 1 - at;
      world.windows[at].hear('focus');
      await world.run(100);
    }
    var win = world.windows[at];
    if (words.length > 1 && !pick(3)) words.splice(pick(words.length - 1) + 1, 1);
    else words.splice(pick(words.length) + 1, 0, 'w' + i);
    win.app.activeDoc().blocks[1].variants[0] = words.join(' ');
    await world.run(180);
    win.app.saveToStorage();
    await world.run(100 + pick(900));
  }
  await world.run(3000);
  var name = 'seed ' + seed + ': ';
  assert.deepEqual(textsIn(world.local), ['Harbour | ' + words.join(' '), 'Quay | Start.'], name + 'a draft was kept twice, or older words came back');
  world.windows.forEach(function (w) { assert.deepEqual([w.told, texts(w.state.docs)], [[], textsIn(world.local)], name); });
}

async function all(options) {
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) await anyOrder(seed, options);
}

test('windows that see each other’s writes at once', function () { return all({ closes: true }); });
test('windows whose writes reach each other a moment late', function () { return all({ lag: 12 }); });
test('localStorage full now and then', function () { return all({ full: true }); });
test('localStorage full throughout', function () { return all({ full: 'always' }); });
test('late, and closed in the middle of it', function () { return all({ lag: 12, closes: true }); });
test('one writer going from window to window never finds a draft kept twice', async function () {
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) await oneWriter(seed);
});

// Found in review of #350: the windows undid each other's settling of one draft for ever, and a third
// window took the later of two versions written five milliseconds apart by windows that then closed.
test('seed 20013, late: three windows that never settled', function () { return anyOrder(20013, { lag: 12 }); });
test('seed 20290, late and closed: two windows closed at once, a third left', function () { return anyOrder(20290, { lag: 12, closes: true }); });
test('seed 500421, late and closed: a version kept apart by one window while its own window wrote on', function () { return anyOrder(500421, { lag: 12, closes: true }); });
test('seed 700895, late: words in the first draft shown, left before any save', function () { return anyOrder(700895, { lag: 12 }); });
test('seeds 2004269 and 2004712, late and closed: an older version after a newer one, while the draft shown waits', async function () {
  await anyOrder(2004269, { lag: 12, closes: true });
  await anyOrder(2004712, { lag: 12, closes: true });
});
test('seed 7000008, late and closed: a copy made here, not stored by the other, is not taken for a deleted one', function () { return anyOrder(7000008, { lag: 12, closes: true }); });
test('seed 8002298, late and closed: a window closed before its recovery copy was written', function () { return anyOrder(8002298, { lag: 12, closes: true }); });
