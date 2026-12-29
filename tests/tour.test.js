'use strict';

// The tour of the controls (slice T1 of issue #21's tutorial): which steps show, with what words,
// pointed at which control; the tour's state; where its card goes.
var test = require('node:test');
var assert = require('node:assert/strict');
var Tour = require('../src/tour.js');

var DESKTOP_IDS = ['docTitleInput', 'saveNib', 'viewModeSwitch', 'draftsMenuBtn', 'labToggleBtn', 'overflowToggleBtn', 'sourcesToggleBtn', 'toolsMenuBtn', 'fileMenuBtn', 'publishModalBtn', 'settingsBtn'];
var PHONE_IDS = ['docTitleInput', 'saveNib', 'draftsMenuBtn', 'mobileBarLabBtn', 'mobileBarOverflowBtn', 'mobileFormatBtn', 'mobileMoreBtn'];

function visibleOf(ids) {
  return function (id) { return ids.indexOf(id) !== -1; };
}

function ctx(extra) {
  return Object.assign({ touch: false, hosted: false, desktop: false, file: true, mac: false, canShare: false, pdf: false }, extra || {});
}

function allText(steps) {
  return steps.map(function (s) { return s.title + ' ' + s.text; }).join(' ');
}

test('with a fine pointer on a wide screen every step shows, each at its first control', function () {
  var steps = Tour.steps(ctx(), visibleOf(DESKTOP_IDS));
  assert.deepEqual(steps.map(function (s) { return s.id; }), ['page', 'views', 'drafts', 'lab', 'overflow', 'tools', 'publish', 'commands']);
  assert.deepEqual(steps.map(function (s) { return s.control; }), ['docTitleInput', 'viewModeSwitch', 'draftsMenuBtn', 'labToggleBtn', 'overflowToggleBtn', 'toolsMenuBtn', 'publishModalBtn', null]);
  assert.deepEqual(steps[0].also, ['saveNib'], 'the save status nib is in the first step (U12)');
  assert.deepEqual(steps[4].also, ['sourcesToggleBtn'], 'Sources is ringed with Overflow: they open the same panel');
  assert.deepEqual(steps[5].also, [], 'Tools alone: Focus mode and Settings sit between it and File');
  assert.deepEqual(steps[6].also, ['fileMenuBtn', 'settingsBtn'], 'Settings, File and Publish… sit together at the end of the bar');
  assert.ok(steps.length <= 8, 'eight steps or fewer');
  assert.equal(steps[7].last, true);
  assert.equal(steps[0].last, false);
});

test('a step whose controls are all hidden is left out; a later control stands in for a hidden one', function () {
  var steps = Tour.steps(ctx({ touch: true }), visibleOf(PHONE_IDS));
  var byId = {};
  steps.forEach(function (s) { byId[s.id] = s; });
  assert.equal(byId.lab.control, 'mobileBarLabBtn', 'the phone bar\'s Lab');
  assert.equal(byId.overflow.control, 'mobileBarOverflowBtn');
  assert.equal(byId.views.control, 'mobileMoreBtn', 'the views are under More');
  assert.match(byId.views.text, /More/);
  assert.equal(byId.tools.control, 'mobileMoreBtn');
  assert.deepEqual(byId.tools.also, [], 'File is not ringed when More stands in');
  assert.equal(byId.publish.control, 'mobileMoreBtn');
  assert.equal(byId.commands.control, 'mobileFormatBtn', 'by touch on a phone, the Format button');

  var none = Tour.steps(ctx(), visibleOf(['docTitleInput']));
  assert.deepEqual(none.map(function (s) { return s.id; }), ['page', 'commands'], 'nothing else to point at');
  assert.deepEqual(none[0].also, [], 'the nib only when it shows');
});

test('the steps say what the bar holds today: the Board, Sources, Insert, and Publish that also copies and saves', function () {
  var steps = Tour.steps(ctx(), visibleOf(DESKTOP_IDS));
  var titles = steps.map(function (s) { return s.title; });
  assert.deepEqual(titles, ['Your draft', 'Three views', 'Library', 'The Lab', 'Overflow and Sources', 'Tools', 'File, Publish and Settings', 'Any command']);
  var by = {};
  steps.forEach(function (s) { by[s.id] = s.text; });
  assert.match(by.views, /Board/);
  assert.match(by.overflow, /Sources/);
  assert.match(by.tools, /Insert/);
  assert.doesNotMatch(by.tools, /File/, 'File is the next step\'s');
  assert.match(by.publish, /^File opens, saves and exports/);
  assert.match(by.publish, /Publish… copies the finished text or sends it to your blog or LinkedIn/);
  assert.match(by.publish, /Settings holds themes and shortcuts\.$/, 'a list of two is joined by "and"');
  assert.match(Tour.steps(ctx({ hosted: true }), visibleOf(DESKTOP_IDS))[6].text, /themes, shortcuts and your account\.$/);
  assert.doesNotMatch(by.publish, /Write_On page/);
  assert.match(Tour.steps(ctx({ hosted: true, pages: true }), visibleOf(DESKTOP_IDS))[6].text, /your blog, LinkedIn or a Write_On page/, 'signed in on the hosted app');
});

test('under More the words name what More holds: no Find, File by its name there, and the phone\'s Sources tab', function () {
  var steps = Tour.steps(ctx({ touch: true }), visibleOf(PHONE_IDS));
  var by = {};
  steps.forEach(function (s) { by[s.id] = s; });
  assert.equal(by.tools.title, 'More');
  assert.doesNotMatch(by.tools.text, /Find/, 'Find is not in More');
  assert.match(by.tools.text, /Time-Lapse, read aloud and Focus mode/);
  assert.match(by.publish.text, /^Under More: Open, save & export, for Markdown, Word, LaTeX, HTML\./);
  assert.match(by.publish.text, /Publish copies/, 'More\'s Publish has no ellipsis');
  assert.match(by.views.text, /Board/);
  assert.equal(by.overflow.title, 'Overflow and Sources');
  assert.match(by.overflow.text, /Sources, in the same panel/);
});

test('by touch no step names a key; with a fine pointer no step says tap', function () {
  var touch = allText(Tour.steps(ctx({ touch: true }), visibleOf(DESKTOP_IDS)));
  assert.doesNotMatch(touch, /Ctrl|⌘|Alt\+|Shift\+/);
  assert.match(touch, /Select words/);
  var fine = allText(Tour.steps(ctx(), visibleOf(DESKTOP_IDS)));
  assert.doesNotMatch(fine, /\btap\b/i);
  assert.match(fine, /Ctrl\+K/);
  assert.match(allText(Tour.steps(ctx({ mac: true }), visibleOf(DESKTOP_IDS))), /⌘K/);
  var touchIpad = Tour.steps(ctx({ touch: true }), visibleOf(DESKTOP_IDS));
  assert.equal(touchIpad[touchIpad.length - 1].control, null, 'by touch without the Format button, the page');
});

test('the words follow the build: Account only hosted, PDF only offered, Share and Match the system where they are', function () {
  var plain = allText(Tour.steps(ctx(), visibleOf(DESKTOP_IDS)));
  assert.doesNotMatch(plain, /account|PDF|Share|Match the system/i);
  var hosted = allText(Tour.steps(ctx({ hosted: true, pdf: true, file: false }), visibleOf(DESKTOP_IDS)));
  assert.match(hosted, /account/);
  assert.match(hosted, /PDF/);
  assert.match(allText(Tour.steps(ctx({ canShare: true }), visibleOf(DESKTOP_IDS))), /Share/);
  assert.match(allText(Tour.steps(ctx({ desktop: true }), visibleOf(DESKTOP_IDS))), /Match the system/);
  var phone = allText(Tour.steps(ctx({ touch: true, hosted: true, pdf: true, canShare: true }), visibleOf(PHONE_IDS)));
  assert.match(phone, /PDF/);
  assert.match(phone, /account/);
});

test('every sentence is short and no step says "alternative"', function () {
  [ctx(), ctx({ touch: true }), ctx({ hosted: true, pdf: true, canShare: true, desktop: true })].forEach(function (c) {
    [DESKTOP_IDS, PHONE_IDS].forEach(function (ids) {
      Tour.steps(c, visibleOf(ids)).forEach(function (s) {
        assert.doesNotMatch(s.title + s.text, /alternative/i);
        s.text.split(/(?<=[.!?])\s+/).forEach(function (sentence) {
          assert.ok(sentence.split(/\s+/).length <= 22, s.id + ': ' + sentence);
        });
      });
    });
  });
});

test('next, back and skip walk the steps and stop at the ends', function () {
  var s = Tour.start(Tour.steps(ctx(), visibleOf(DESKTOP_IDS)));
  assert.equal(s.index, 0);
  assert.equal(s.done, false);
  assert.equal(Tour.current(s).id, 'page');
  assert.equal(Tour.count(s), '1 of 8');
  assert.equal(Tour.back(s).index, 0, 'Back at the first step stays');
  var two = Tour.next(s);
  assert.equal(two.index, 1);
  assert.equal(Tour.back(two).index, 0);
  var last = s;
  for (var i = 0; i < 7; i += 1) last = Tour.next(last);
  assert.equal(Tour.current(last).id, 'commands');
  assert.equal(Tour.count(last), '8 of 8');
  var finished = Tour.next(last);
  assert.equal(finished.done, true, 'Next on the last step ends it');
  assert.equal(Tour.current(finished), null);
  assert.equal(Tour.skip(two).done, true);
  assert.equal(Tour.start([]).done, true, 'nothing to show, nothing to start');
});

test('refresh keeps the step it was on when the controls move, or the nearest one', function () {
  var wide = Tour.start(Tour.steps(ctx(), visibleOf(DESKTOP_IDS)));
  var atLab = Tour.next(Tour.next(Tour.next(wide)));
  assert.equal(Tour.current(atLab).control, 'labToggleBtn');
  var phone = Tour.refresh(atLab, Tour.steps(ctx({ touch: true }), visibleOf(PHONE_IDS)));
  assert.equal(Tour.current(phone).id, 'lab');
  assert.equal(Tour.current(phone).control, 'mobileBarLabBtn');
  var gone = Tour.refresh(atLab, Tour.steps(ctx(), visibleOf(['docTitleInput'])));
  assert.equal(gone.index, 1, 'the step left out: the nearest that remains');
  assert.equal(Tour.refresh(Tour.skip(atLab), []).done, true);
  assert.equal(Tour.refresh(atLab, []).done, true);
});

function inside(pos, card, b) {
  return pos.left >= b.left && pos.top >= b.top && pos.left + card.width <= b.left + b.width && pos.top + card.height <= b.top + b.height;
}

function overlaps(pos, card, r) {
  return pos.left < r.right && pos.left + card.width > r.left && pos.top < r.bottom && pos.top + card.height > r.top;
}

function rect(left, top, width, height) {
  return { left: left, top: top, right: left + width, bottom: top + height };
}

test('place keeps the card inside a phone\'s viewport and off its control, at every edge', function () {
  var b = { left: 0, top: 0, width: 390, height: 844 };
  var card = { width: 320, height: 200 };
  var controls = {
    topLeft: rect(4, 4, 60, 40), topRight: rect(326, 4, 60, 40),
    bottomLeft: rect(4, 800, 60, 40), bottomRight: rect(326, 800, 60, 40),
    middle: rect(150, 400, 90, 44), leftEdge: rect(0, 300, 40, 40), rightEdge: rect(350, 300, 40, 40)
  };
  Object.keys(controls).forEach(function (name) {
    var pos = Tour.place(card, controls[name], b);
    assert.ok(inside(pos, card, b), name + ' inside');
    assert.ok(!overlaps(pos, card, controls[name]), name + ' off the control');
  });
  assert.equal(Tour.place(card, controls.topLeft, b).side, 'below', 'below the top bar');
  assert.equal(Tour.place(card, controls.bottomLeft, b).side, 'above', 'above the phone\'s bar');
});

test('place goes beside a tall control, picks the roomiest side when none fits, and centres at the foot for the page', function () {
  var b = { left: 0, top: 0, width: 1366, height: 768 };
  var card = { width: 320, height: 200 };
  var tall = rect(20, 0, 100, 768);
  assert.equal(Tour.place(card, tall, b).side, 'right');
  var tallRight = rect(1246, 0, 100, 768);
  assert.equal(Tour.place(card, tallRight, b).side, 'left');
  var huge = rect(0, 0, 1366, 768);
  var pos = Tour.place(card, huge, b);
  assert.ok(inside(pos, card, b), 'still inside');
  var foot = Tour.place(card, null, b);
  assert.equal(foot.side, 'foot');
  assert.equal(foot.left, 523);
  assert.equal(foot.top, 768 - 200 - 8);
  var shifted = Tour.place(card, null, { left: 0, top: 300, width: 390, height: 400 });
  assert.ok(shifted.top >= 300 && shifted.top + 200 <= 700, 'inside what the keyboard leaves');
});

test('place keeps the card clear of a keep-out area, such as Windows\' caption buttons over the title bar (slice T3)', function () {
  var b = { left: 0, top: 0, width: 1280, height: 860 };
  var card = { width: 340, height: 152 };
  var caption = rect(1167, 0, 113, 52);
  var tools = rect(900, 10, 160, 28); // Tools and File, in the title-bar toolbar, left of the buttons
  var pos = Tour.place(card, tools, b, caption);
  assert.ok(!overlaps(pos, card, caption), 'under the caption buttons, not over them ' + JSON.stringify(pos));
  assert.ok(!overlaps(pos, card, tools), 'off its control');
  assert.ok(inside(pos, card, b), 'inside the window');
  assert.equal(pos.side, 'below');
  assert.equal(pos.top, 52 + 8, 'just below the caption buttons');
  var title = rect(100, 10, 300, 28); // far from the buttons: placed as without one
  assert.deepEqual(Tour.place(card, title, b, caption), Tour.place(card, title, b));
  assert.deepEqual(Tour.place(card, null, b, caption), Tour.place(card, null, b), 'the page: at the foot, nowhere near');
});
