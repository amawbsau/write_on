'use strict';

// The toolbar's pure decisions (slice 3 of docs/reviews/2026-12-11-ui-slices.md): what the word
// pill says and how full its meter is, and whether the system share sheet is offered.
var test = require('node:test');
var assert = require('node:assert/strict');
var Toolbar = require('../src/toolbar.js');

test('with no target, the word pill shows the count alone and no meter', function () {
  assert.deepEqual(Toolbar.wordPill(160, 0), { label: '160 words', target: '', fraction: 0, over: false });
  assert.equal(Toolbar.wordPill(1, null).label, '1 word');
  assert.equal(Toolbar.wordPill(0).label, '0 words');
});

test('towards a target, the meter fills with the share of it reached', function () {
  assert.deepEqual(Toolbar.wordPill(160, 450), { label: '160 words', target: 'of 450', fraction: 160 / 450, over: false });
  assert.deepEqual(Toolbar.wordPill(450, 450), { label: '450 words', target: 'of 450', fraction: 1, over: false });
});

test('past the target, the meter stays full and says it is over', function () {
  assert.deepEqual(Toolbar.wordPill(500, 450), { label: '500 words', target: 'of 450', fraction: 1, over: true });
});

test('counts and targets that are not whole positive numbers are read as none', function () {
  assert.equal(Toolbar.wordPill(-3, 450).label, '0 words');
  assert.equal(Toolbar.wordPill('abc', -10).target, '');
  assert.equal(Toolbar.wordPill(12.7, '40').label, '12 words');
  assert.equal(Toolbar.wordPill(12, '40').target, 'of 40');
});

test('the share items are offered only where the system share sheet exists', function () {
  assert.equal(Toolbar.canShare({ share: function () {} }), true);
  assert.equal(Toolbar.canShare({}), false);
  assert.equal(Toolbar.canShare(null), false);
  assert.equal(Toolbar.canShare(undefined), false);
});

// Slice T2 (issue #63): where a floating toolbar or popover goes, kept inside the viewport.
test('a floating toolbar sits at the selection\'s left edge, above it with a pointer and below it by touch', function () {
  var rect = { left: 100, top: 300, bottom: 320 };
  assert.deepEqual(Toolbar.floatingPosition(rect, { width: 300, height: 34 }, { width: 1024, height: 768 }, true), { left: 100, top: 258 });
  assert.deepEqual(Toolbar.floatingPosition(rect, { width: 300, height: 34 }, { width: 1024, height: 768 }, false), { left: 100, top: 328 });
});

test('a wrapped toolbar is lifted by its own height, so it never covers the selection', function () {
  var rect = { left: 40, top: 300, bottom: 320 };
  assert.equal(Toolbar.floatingPosition(rect, { width: 296, height: 76 }, { width: 320, height: 1024 }, true).top, 216);
});

test('near the right edge it moves left, and wider than the viewport it starts at the left gutter', function () {
  var rect = { left: 300, top: 300, bottom: 320 };
  assert.equal(Toolbar.floatingPosition(rect, { width: 200, height: 34 }, { width: 390, height: 844 }, false).left, 178);
  assert.equal(Toolbar.floatingPosition(rect, { width: 460, height: 34 }, { width: 320, height: 1024 }, false).left, 12);
});

test('with no room above it goes below, and below near the foot it rises to stay on screen', function () {
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 70, bottom: 90 }, { width: 300, height: 34 }, { width: 1024, height: 768 }, true).top, 98);
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 700, bottom: 720 }, { width: 300, height: 34 }, { width: 1024, height: 768 }, false).top, 508);
  assert.equal(Toolbar.floatingPosition({ left: 0, top: 100, bottom: 120 }, { width: 300, height: 34 }, { width: 1024, height: 200 }, false).top, 60);
});

test('a node not yet measured is placed as a 320 by 34 px one', function () {
  assert.deepEqual(Toolbar.floatingPosition({ left: 900, top: 300, bottom: 320 }, {}, { width: 1024, height: 768 }, true), { left: 692, top: 258 });
  assert.deepEqual(Toolbar.floatingPosition({ left: 0, top: 300, bottom: 320 }, null, {}, true), { left: 12, top: 258 });
});

// Slice T2 (issue #63): how far the on-screen keyboard lifts the phone's bottom bar.
test('with no visual viewport, or the keyboard closed, nothing is lifted', function () {
  assert.equal(Toolbar.keyboardOffset(844, null), 0);
  assert.equal(Toolbar.keyboardOffset(844, { height: 844, offsetTop: 0 }), 0);
});

test('on an iPad the keyboard covers the visual viewport\'s foot, and the bar rises by that much', function () {
  assert.equal(Toolbar.keyboardOffset(1024, { height: 700, offsetTop: 0 }), 324);
  assert.equal(Toolbar.keyboardOffset(1024, { height: 700.4, offsetTop: 20 }), 304);
});

test('where the keyboard resizes the page (Chromium on Android), the bar is not lifted again', function () {
  assert.equal(Toolbar.keyboardOffset(500, { height: 500, offsetTop: 0 }), 0);
  assert.equal(Toolbar.keyboardOffset(500, { height: 520, offsetTop: 10 }), 0);
  assert.equal(Toolbar.keyboardOffset(undefined, { height: 500 }), 0);
});
