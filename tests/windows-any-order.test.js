'use strict';

// Windows writing, saving, following and closing in any order (ADR 0081): no written word is ever lost,
// and once they are left alone every window and both stored copies hold the same drafts, and nothing
// more is written. A failure names its seed: WRITE_ON_SEED=<seed> WRITE_ON_SEEDS=1 runs it alone, and
// `node tests/helpers/windows-shrink.js` finds the shortest order of events that still fails.
var test = require('node:test');
var assert = require('node:assert/strict');
var sim = require('./helpers/windows-sim.js');
var runs = require('./helpers/windows-runs.js');

var FROM = Number(process.env.WRITE_ON_SEED) || 1;
var SEEDS = Number(process.env.WRITE_ON_SEEDS) || 150;

/** Every draft is asserted on after the windows are left alone, and the seed named. */
async function anyOrder(seed, options) {
  var name = 'seed ' + seed + ': ';
  var out;
  try {
    out = await runs.run(seed, options);
  } catch (err) {
    err.message = name + err.message;
    throw err;
  }
  assert.equal(out.writesAfter, 0, name + 'the windows go on writing');
  assert.deepEqual(out.lost, [], name + 'words lost');
  assert.deepEqual(out.recovery, out.end, name + 'the recovery copy holds others');
  out.windows.forEach(function (held) { assert.deepEqual(held, out.end, name + 'a window holds others'); });
}

/**
 * One writer who goes from window to window in the same paragraph, adding words and taking them out,
 * each window saving 180 ms after the last key, as the page does. Nothing is ever kept twice.
 */
async function oneWriter(seed) {
  var pick = sim.random(seed);
  var world = sim.simulate([runs.draft('Harbour'), runs.draft('Quay')], { lag: function () { return pick(12); } });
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
  assert.deepEqual(runs.textsIn(world.local), ['Harbour | ' + words.join(' '), 'Quay | Start.'], name + 'a draft was kept twice, or older words came back');
  world.windows.forEach(function (w) { assert.deepEqual([w.told, runs.texts(w.state.docs)], [[], runs.textsIn(world.local)], name); });
}

async function all(options) {
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) await anyOrder(seed, options);
}

test('windows that see each other’s writes at once', function () { return all({ closes: true }); });
test('windows whose writes reach each other a moment late', function () { return all({ lag: 12 }); });
test('localStorage full now and then', function () { return all({ full: true }); });
test('localStorage full throughout', function () { return all({ full: 'always' }); });
test('late, and closed in the middle of it', function () { return all({ lag: 12, closes: true }); });
test('any number of windows, pauses and lateness, with drafts filed, finished, deleted and renamed beside the words', async function () {
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) await anyOrder(seed, runs.varied(seed));
});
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

// Found by `windows-seeds`: a word lost about once in 12,000 runs, and more often with marks beside the words.
test('seed 8850609, closed: a draft held while another window’s words were kept apart', function () { return anyOrder(8850609, { closes: true }); });
test('seed 8830957, full now and then: a launch between two copies as new, one without a draft', function () { return anyOrder(8830957, { full: true }); });
test('seed 70109464, late and closed: words from the recovery copy stored over another window’s, not looked at', function () { return anyOrder(70109464, { lag: 12, closes: true }); });

test('three saves that reach an idle window together, the last by a window that saw neither other: all their words are kept', async function () {
  var world = sim.simulate([runs.draft('Harbour'), runs.draft('Quay')], { lag: function () { return 5; } });
  var idle = world.open();
  var first = world.open();
  var second = world.open();
  function type(win, draft, word) {
    win.state.activeDocId = draft;
    win.app.activeDoc().blocks[1].variants[0] += ' ' + word;
    win.app.saveToStorage();
  }
  type(first, 'Quay', 'one');
  type(first, 'Harbour', 'two');
  type(second, 'Harbour', 'three');
  first.gone = second.gone = true; // closed with nothing more to save
  await world.run(5000);
  var kept = runs.textsIn(world.local).join(' ').split(' ');
  assert.deepEqual(['one', 'two', 'three'].filter(function (w) { return kept.indexOf(w) === -1; }), []);
  assert.deepEqual(runs.texts(idle.state.docs), runs.textsIn(world.local));
});

// Found by `windows-marks`: marks and titles made beside words within milliseconds.
var CLOSE = { pause: 5, closes: true, marks: true };
[
  [70105746, { lag: 12, closes: true }, 'the recovery copy left behind by a write that landed late'],
  [90001034, Object.assign({ windows: 4, lag: 12, full: 'always' }, CLOSE), 'two windows’ words on one new title, which showed neither had seen the other'],
  [90001224, Object.assign({ windows: 4, lag: 12, full: false }, CLOSE), 'words typed in a held draft, stored with the date from before them'],
  [90001556, Object.assign({ windows: 3, lag: 40, full: 'always' }, CLOSE), 'a title put back, which showed neither had seen the other'],
  [92002183, Object.assign({ windows: 2, lag: 40, full: true }, CLOSE), 'words that reached the others 51 ms after another’s'],
  [94008745, Object.assign({ windows: 4, lag: 12, full: true }, CLOSE), 'words from the recovery copy, not stored in localStorage by the window that took them']
].forEach(function (found) {
  test('seed ' + found[0] + ': ' + found[2], function () { return anyOrder(found[0], found[1]); });
});
[
  [1066, 'a window that closed as another marked and renamed its draft'],
  [1169, 'one draft filed in two windows at once, and filed again for ever'],
  [9500608, 'two windows’ words, taken for seen by a folder that neither had'],
  [9520394, 'a write overtaken while the draft shown was held'],
  [9520768, 'localStorage full: words that only the recovery copy had, written over by a window that followed'],
  [60009400, 'localStorage full: joined words in the recovery copy, stored in the millisecond of the other copy'],
  [20002868, 'two writes heard at once, the first kept in one window and stored by none'],
  [20003899, 'a held draft given an earlier version, dated as the later one'],
  [20002734, 'words taken for seen by a title that both windows had before'],
  [70040084, 'words closed over by a window that finished and deleted beside them'],
  [80023951, 'four windows that ended with different marks']
].forEach(function (found) {
  test('seed ' + found[0] + ', as its seed has it: ' + found[1], function () { return anyOrder(found[0], runs.varied(found[0])); });
});
