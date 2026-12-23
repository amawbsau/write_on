'use strict';

// Whole-draft work waits for a pause in typing (review of 23 December 2026, ED-03 A): each
// keystroke puts it off again, and anything that needs it now can have it now.
var test = require('node:test');
var assert = require('node:assert/strict');
var TypingPause = require('../src/typing-pause.js');

/** A clock the test moves by hand: `set` and `clear` as setTimeout and clearTimeout. */
function clock() {
  var timers = {};
  var next = 1;
  return {
    set: function (fn, ms) { timers[next] = { fn: fn, ms: ms }; next += 1; return next - 1; },
    clear: function (id) { delete timers[id]; },
    waits: function () { return Object.keys(timers).map(function (id) { return timers[id].ms; }); },
    fire: function () {
      Object.keys(timers).forEach(function (id) {
        var timer = timers[id];
        delete timers[id];
        timer.fn();
      });
    }
  };
}

function pause(time, runs) {
  return TypingPause.create({ wait: 300, run: function () { runs.push('ran'); }, set: time.set, clear: time.clear });
}

test('the pause is about 300 ms', function () {
  assert.equal(TypingPause.WAIT_MS, 300);
});

test('the work runs once the wait has passed, not before', function () {
  var time = clock();
  var runs = [];
  var p = pause(time, runs);
  p.soon();
  assert.deepEqual(runs, []);
  assert.equal(p.pending(), true);
  assert.deepEqual(time.waits(), [300]);
  time.fire();
  assert.deepEqual(runs, ['ran']);
  assert.equal(p.pending(), false);
});

test('each keystroke puts the work off again: many keystrokes, one run', function () {
  var time = clock();
  var runs = [];
  var p = pause(time, runs);
  p.soon();
  p.soon();
  p.soon();
  assert.deepEqual(time.waits(), [300]);
  time.fire();
  assert.deepEqual(runs, ['ran']);
});

test('now() does waiting work at once, and only once', function () {
  var time = clock();
  var runs = [];
  var p = pause(time, runs);
  p.soon();
  assert.equal(p.now(), true);
  assert.deepEqual(runs, ['ran']);
  assert.deepEqual(time.waits(), []);
  time.fire();
  assert.deepEqual(runs, ['ran']);
});

test('now() does nothing when no work is waiting', function () {
  var time = clock();
  var runs = [];
  var p = pause(time, runs);
  assert.equal(p.now(), false);
  assert.deepEqual(runs, []);
});

test('cancel() drops waiting work: someone has just done it', function () {
  var time = clock();
  var runs = [];
  var p = pause(time, runs);
  p.soon();
  p.cancel();
  assert.equal(p.pending(), false);
  assert.equal(p.now(), false);
  time.fire();
  assert.deepEqual(runs, []);
});

test('work may ask for itself again while it runs', function () {
  var time = clock();
  var count = 0;
  var p = TypingPause.create({ wait: 300, run: function () { count += 1; if (count === 1) p.soon(); }, set: time.set, clear: time.clear });
  p.soon();
  time.fire();
  assert.equal(p.pending(), true);
  time.fire();
  assert.equal(count, 2);
});
