'use strict';

// Keeping the keyboard inside a place that covers the page (G4's handover, #273; stream #259, P5):
// Tab from the last control goes to the first, Shift+Tab from the first, or from a title before
// it, goes to the last. In jsdom, which has the document's order; the places are in Chromium
// (tests/december-p5.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var JSDOM = require('jsdom').JSDOM;
var FocusLoop = require('../src/focus-loop.js');

function place() {
  var dom = new JSDOM('<button id="behind">Behind</button>' +
    '<section id="place"><h2 id="title" tabindex="-1">Board</h2><button id="a">A</button><input id="b"><button id="gone" disabled>x</button>' +
    '<input id="secret" type="hidden"><div id="c" tabindex="0"><span id="inner">in</span></div><p id="after" tabindex="-1">after</p></section>' +
    '<button id="beyond">Beyond</button>');
  var doc = dom.window.document;
  function byId(id) { return doc.getElementById(id); }
  return { doc: doc, win: dom.window, byId: byId, place: byId('place'), items: [byId('a'), byId('b'), byId('c')] };
}

function tab(p, shift) {
  return { key: 'Tab', shiftKey: Boolean(shift), prevented: false, preventDefault: function () { this.prevented = true; } };
}

test('Tab from the last control is the first; Shift+Tab from the first is the last; in between the browser moves', function () {
  var p = place();
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('c'), false), p.byId('a'));
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('a'), true), p.byId('c'));
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('b'), false), null);
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('b'), true), null);
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('a'), false), null, 'Tab from the first goes on by itself');
});

test('Shift+Tab from a title before the first control is the last, and Tab from it goes on by itself', function () {
  var p = place();
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('title'), true), p.byId('c'));
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('title'), false), null);
});

test('Tab from something after the last control is the first; from inside the last control it is too', function () {
  var p = place();
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('after'), false), p.byId('a'));
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('after'), true), null);
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('inner'), false), null, 'the browser moves within the last control first');
});

test('with the focus outside the place, either Tab comes in', function () {
  var p = place();
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('behind'), false), p.byId('a'));
  assert.equal(FocusLoop.wrap(p.place, p.items, p.byId('beyond'), true), p.byId('c'));
});

test('nothing to stop on, or nothing focused: nothing is done', function () {
  var p = place();
  assert.equal(FocusLoop.wrap(p.place, [], p.byId('a'), false), null);
  assert.equal(FocusLoop.wrap(p.place, p.items, null, false), null);
});

test('turn answers a Tab at an end by moving the focus and stopping the browser, and leaves every other key', function () {
  var p = place();
  p.byId('c').focus();
  var ev = tab(p);
  assert.equal(FocusLoop.turn(ev, p.place, p.items, p.doc.activeElement), true);
  assert.equal(ev.prevented, true);
  assert.equal(p.doc.activeElement.id, 'a');
  var mid = tab(p);
  p.byId('b').focus();
  assert.equal(FocusLoop.turn(mid, p.place, p.items, p.doc.activeElement), false);
  assert.equal(mid.prevented, false);
  assert.equal(FocusLoop.turn({ key: 'Enter' }, p.place, p.items, p.byId('c')), false);
});

test('a place\'s stops are its enabled controls on screen, in order; keep turns a Tab among them', function () {
  var p = place();
  assert.deepEqual(FocusLoop.stops(p.place), [], 'jsdom lays nothing out, so nothing is on screen');
  // Give everything but #b a box, as a browser with #b hidden would.
  p.win.Element.prototype.getClientRects = function () { return this.id === 'b' ? [] : [{}]; };
  assert.deepEqual(FocusLoop.stops(p.place).map(function (n) { return n.id; }), ['a', 'c']);
  p.byId('title').focus();
  var back = tab(p, true);
  assert.equal(FocusLoop.keep(back, p.place), true);
  assert.equal(p.doc.activeElement.id, 'c');
  assert.equal(FocusLoop.keep({ key: 'a' }, p.place), false);
});

test('a control hidden with its box kept is no stop; of a group of radios only the chosen one is; a summary is', function () {
  var dom = new JSDOM('<section id="place"><details open><summary id="sum">Cards</summary></details>' +
    '<input type="radio" name="tool" id="r1"><input type="radio" name="tool" id="r2" checked><input type="radio" name="tool" id="r3">' +
    '<input type="radio" name="other" id="o1"><input type="radio" name="other" id="o2">' +
    '<button id="ghost" style="visibility: hidden">x</button><button id="last">Last</button></section>');
  dom.window.Element.prototype.getClientRects = function () { return [{}]; };
  var stops = FocusLoop.stops(dom.window.document.getElementById('place')).map(function (n) { return n.id; });
  assert.deepEqual(stops, ['sum', 'r2', 'o1', 'o2', 'last']);
});
