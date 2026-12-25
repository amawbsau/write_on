'use strict';

// The quiet page (src/quiet-page.js, ADR 0068; focused writing review FW-06, FW-07, FW-08, FW-09,
// FW-16): when the bar rests and comes back, the line lengths, the room kept under the line being
// written, and what the foot of a draft says.
var test = require('node:test');
var assert = require('node:assert/strict');
var Quiet = require('../src/quiet-page.js');

/** A clock the test moves by hand: `set` and `clear` as setTimeout and clearTimeout. */
function clock() {
  var timers = {};
  var next = 1;
  var time = {
    at: 0,
    now: function () { return time.at; },
    set: function (fn, ms) { timers[next] = { fn: fn, due: time.at + ms }; next += 1; return next - 1; },
    clear: function (id) { delete timers[id]; },
    /** Move on by `ms`, firing whatever falls due. */
    pass: function (ms) {
      time.at += ms;
      Object.keys(timers).forEach(function (id) {
        var timer = timers[id];
        if (timer.due > time.at) return;
        delete timers[id];
        timer.fn();
      });
    }
  };
  return time;
}

function resting(time, said) {
  return Quiet.rest({ wakeAfter: Quiet.WAKE_AFTER_MS, now: time.now, set: time.set, clear: time.clear, change: function (r) { said.push(r); } });
}

/** A key every `gap` ms for `ms`. */
function type(time, bar, ms, after, gap) {
  for (var t = 0; t <= ms; t += gap || 200) {
    bar.typed(after);
    time.pass(gap || 200);
  }
}

test('the bar rests after about two seconds of typing and is back after a pause of three', function () {
  assert.equal(Quiet.REST_AFTER_MS, 2000);
  assert.equal(Quiet.WAKE_AFTER_MS, 3000);
});

test('one key, or a second of typing, rests nothing', function () {
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  bar.typed(2000);
  time.pass(10000);
  type(time, bar, 1000, 2000);
  assert.deepEqual(said, []);
  assert.equal(bar.resting(), false);
});

test('two seconds of typing rest the bar, once, and it stays rested while the typing goes on', function () {
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  type(time, bar, 1800, 2000);
  assert.equal(bar.resting(), false);
  type(time, bar, 6000, 2000);
  assert.deepEqual(said, [true]);
  assert.equal(bar.resting(), true);
});

test('a pause of three seconds brings it back, and the next run of typing starts again from nothing', function () {
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  type(time, bar, 2400, 2000);
  time.pass(2700);
  assert.equal(bar.resting(), true, 'not yet: 2.9 s since the last key');
  time.pass(200);
  assert.deepEqual(said, [true, false]);
  type(time, bar, 1000, 2000);
  assert.equal(bar.resting(), false, 'a new run has to last its two seconds');
  type(time, bar, 1400, 2000);
  assert.equal(bar.resting(), true);
});

test('wake brings it back at once, and ends the run of typing', function () {
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  type(time, bar, 2400, 2000);
  bar.wake();
  assert.deepEqual(said, [true, false]);
  bar.typed(2000);
  assert.equal(bar.resting(), false);
  bar.wake();
  bar.wake();
  time.pass(10000);
  assert.deepEqual(said, [true, false], 'told only when it changes');
});

test('in focus mode the first key rests the corners, whatever the switch says', function () {
  assert.equal(Quiet.restAfter({ restBar: false }, true), 0);
  assert.equal(Quiet.restAfter({}, true), 0);
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  bar.typed(Quiet.restAfter({}, true));
  assert.deepEqual(said, [true]);
});

test('outside focus mode the bar rests unless Settings turned it off', function () {
  assert.equal(Quiet.restAfter({}, false), 2000);
  assert.equal(Quiet.restAfter(null, false), 2000);
  assert.equal(Quiet.restAfter({ restBar: true }, false), 2000);
  assert.equal(Quiet.restAfter({ restBar: false }, false), null);
});

test('the settings, put right: the bar rests and a line is medium until chosen otherwise', function () {
  assert.deepEqual(Quiet.options(undefined), { restBar: true, lineLength: 'medium' });
  assert.deepEqual(Quiet.options({ restBar: 'no', lineLength: 'vast' }), { restBar: true, lineLength: 'medium' });
  assert.deepEqual(Quiet.options({ restBar: false, lineLength: 'narrow' }), { restBar: false, lineLength: 'narrow' });
  assert.deepEqual(Quiet.options({ lineLength: 'wide' }), { restBar: true, lineLength: 'wide' });
  assert.deepEqual(Quiet.LENGTHS, ['narrow', 'medium', 'wide']);
  Quiet.LENGTHS.forEach(function (id) { assert.ok(Quiet.LENGTH_LABELS[id]); });
});

function measure(over) {
  return Object.assign({ caretBottom: 760, areaTop: 0, areaBottom: 800, scrollTop: 1000, maxScroll: 5000 }, over);
}

test('two-fifths of the writing area is kept clear under the line being written', function () {
  assert.equal(Quiet.ROOM, 0.4);
  // The band starts at 480 of 800: a line ending at 760 is lifted by 280.
  assert.equal(Quiet.roomScroll(measure()), 1280);
  // An area from 52 (under the bar) to 852: the band starts at 532.
  assert.equal(Quiet.roomScroll(measure({ areaTop: 52, areaBottom: 852, caretBottom: 600 })), 1068);
});

test('a line above the band is left where it is: the page is not held, only kept off the bottom', function () {
  assert.equal(Quiet.roomScroll(measure({ caretBottom: 480 })), null);
  assert.equal(Quiet.roomScroll(measure({ caretBottom: 480.4 })), null);
  assert.equal(Quiet.roomScroll(measure({ caretBottom: 120 })), null);
});

test('the page never scrolls past its end', function () {
  assert.equal(Quiet.roomScroll(measure({ scrollTop: 4900 })), 5000);
  assert.equal(Quiet.roomScroll(measure({ scrollTop: 5000 })), null);
  assert.equal(Quiet.roomScroll(measure({ scrollTop: 0, maxScroll: -40 })), null);
});

test('the foot of a draft says its length and how long it takes to read', function () {
  assert.deepEqual(Quiet.footLine({ words: 342, minutes: 2, findings: 7 }), {
    shown: true,
    count: '342 words · 2 minutes to read',
    findings: '7 things worth a look'
  });
  assert.equal(Quiet.footLine({ words: 120, minutes: 1, findings: 1 }).count, '120 words · 1 minute to read');
  assert.equal(Quiet.footLine({ words: 120, minutes: 1, findings: 1 }).findings, '1 thing worth a look');
});

test('with nothing found Review stands alone', function () {
  assert.equal(Quiet.footLine({ words: 90, minutes: 1, findings: 0 }).findings, '');
  assert.equal(Quiet.footLine({ words: 90, minutes: 1 }).findings, '');
});

test('the foot says nothing until there is something to read back', function () {
  assert.equal(Quiet.FOOT_FROM_WORDS, 40);
  assert.equal(Quiet.footLine({ words: 0, minutes: 0, findings: 0 }).shown, false);
  assert.equal(Quiet.footLine({ words: 39, minutes: 1, findings: 2 }).shown, false);
  assert.equal(Quiet.footLine({ words: 40, minutes: 1, findings: 0 }).shown, true);
  assert.equal(Quiet.footLine(null).shown, false);
  assert.equal(Quiet.footLine({ words: 1, minutes: 0 }).count, '1 word · 1 minute to read');
});

test('the foot\'s words', function () {
  assert.equal(Quiet.FOOT.lead, 'Read it back:');
  assert.equal(Quiet.FOOT.review, 'Review');
  assert.equal(Quiet.FOOT.aloud, 'Read aloud');
  assert.equal(Quiet.FOOT.outline, 'Outline');
  assert.equal(Quiet.FOOT.back, 'Back to writing');
});

test('typing after a draft carries on from its last line of text', function () {
  assert.equal(Quiet.needsParagraphAfter({ type: 'p', text: 'The boats came in late.' }), false);
  assert.equal(Quiet.needsParagraphAfter({ type: 'p', text: '' }), false);
  assert.equal(Quiet.needsParagraphAfter({ type: 'h2', text: 'Harbour' }), false);
  assert.equal(Quiet.needsParagraphAfter({ type: 'p', text: 'A figure ![The quay](wo-img://img_1) and words after' }), false);
  assert.equal(Quiet.needsParagraphAfter({ type: 'quote' }), false);
});

test('after a rule, a table, a code block, a figure or nothing at all, it needs a new paragraph', function () {
  ['hr', 'table', 'code'].forEach(function (type) {
    assert.equal(Quiet.needsParagraphAfter({ type: type, text: 'x' }), true, type);
  });
  assert.equal(Quiet.needsParagraphAfter({ type: 'p', text: '![The quay](wo-img://img_1)' }), true);
  assert.equal(Quiet.needsParagraphAfter({ type: 'p', text: 'Seen from the hill ![](wo-img://img_2)  ' }), true);
  assert.equal(Quiet.needsParagraphAfter(null), true);
});

test('the two-second rest can be read again by the page (a journey sets it low)', function () {
  var was = Quiet.REST_AFTER_MS;
  Quiet.REST_AFTER_MS = 50;
  assert.equal(Quiet.restAfter({}, false), 50);
  Quiet.REST_AFTER_MS = was;
});

test('down() rests the bar at once, with nothing typed; it stays until woken, and typing then keeps the usual pause (ADR 0072)', function () {
  var time = clock();
  var said = [];
  var bar = resting(time, said);
  bar.down();
  bar.down();
  assert.deepEqual(said, [true], 'told once');
  time.pass(60000);
  assert.equal(bar.resting(), true, 'no pause brings it back: nothing was typed');
  bar.typed(2000);
  assert.equal(bar.resting(), true, 'the first key leaves it resting');
  time.pass(Quiet.WAKE_AFTER_MS);
  assert.deepEqual(said, [true, false], 'a pause after typing brings it back, as ever');
  bar.down();
  bar.wake();
  assert.deepEqual(said, [true, false, true, false]);
});
