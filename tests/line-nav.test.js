'use strict';

// Up and Down keep their column across paragraphs (slice 12). The decisions are pure; the
// measuring runs here on jsdom with a fake monospace layout: each editable is a column of lines
// ten characters wide, 10 px a character and 20 px a line, starting at its data-top. As in
// Chromium, a collapsed range at the start of a wrapped line reports the end of the line before.
var test = require('node:test');
var assert = require('node:assert/strict');
var JSDOM = require('jsdom').JSDOM;
var LineNav = require('../src/line-nav.js');

var COLS = 10;
var CHAR = 10;
var LINE = 20;

function key(k, mods) {
  return Object.assign({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, mods || {});
}

/** A page of editables, one per text (HTML allowed), laid out as described above. */
function page(texts, tops) {
  var dom = new JSDOM('<div id="c"></div>');
  var win = dom.window;
  var doc = win.document;
  texts.forEach(function (html, i) {
    var ed = doc.createElement('div');
    ed.className = 'ed';
    ed.setAttribute('data-top', String(tops ? tops[i] : i * 200));
    ed.innerHTML = html;
    doc.getElementById('c').appendChild(ed);
  });
  var top = function (ed) { return Number(ed.getAttribute('data-top')); };
  var rootOf = function (node) {
    return (node.nodeType === 3 ? node.parentNode : node).closest('.ed');
  };
  var offsetIn = function (ed, node, offset) {
    var r = doc.createRange();
    r.selectNodeContents(ed);
    r.setEnd(node, offset);
    return r.toString().length;
  };
  var box = function (ed, line, from, to) {
    var t = top(ed) + line * LINE;
    return { left: from * CHAR, right: to * CHAR, top: t, bottom: t + LINE };
  };
  win.Range.prototype.getClientRects = function () {
    var ed = rootOf(this.startContainer);
    var s = offsetIn(ed, this.startContainer, this.startOffset);
    var e = offsetIn(ed, this.endContainer, this.endOffset);
    if (s === e) {
      if (!ed.textContent) return [];
      var line = Math.floor(Math.max(0, s - 1) / COLS);
      var col = s === 0 ? 0 : s - line * COLS;
      return [box(ed, line, col, col)];
    }
    var rects = [];
    for (var l = Math.floor(s / COLS); l * COLS < e; l++) {
      rects.push(box(ed, l, Math.max(s, l * COLS) - l * COLS, Math.min(e, (l + 1) * COLS) - l * COLS));
    }
    return rects;
  };
  win.HTMLElement.prototype.getBoundingClientRect = function () {
    return box(this, 0, 0, COLS);
  };
  win.HTMLElement.prototype.scrollIntoView = function () {
    this.setAttribute('data-top', '100');
  };
  win.innerHeight = 1000;
  doc.caretRangeFromPoint = function (x, y) {
    var eds = Array.prototype.slice.call(doc.querySelectorAll('.ed'));
    var ed = eds.filter(function (e) { return y >= top(e) && y < top(e) + 200; })[0];
    if (!ed) return null;
    var len = ed.textContent.length;
    var want = Math.min(len, Math.floor((y - top(ed)) / LINE) * COLS + Math.round(x / CHAR));
    return locate(ed, want);
  };
  return { doc: doc, eds: doc.querySelectorAll('.ed'), at: function (i, n) { return locate(doc.querySelectorAll('.ed')[i], n); } };
}

/** A collapsed range at character n of an editable. */
function locate(ed, n) {
  var doc = ed.ownerDocument;
  var walker = doc.createTreeWalker(ed, 4);
  var r = doc.createRange();
  for (var t = walker.nextNode(); t; t = walker.nextNode()) {
    if (n <= t.length) {
      r.setStart(t, n);
      return r;
    }
    n -= t.length;
  }
  r.setStart(ed, ed.childNodes.length);
  return r;
}

var THIRTY = 'abcdefghijklmnopqrstuvwxyz0123'; // three lines of ten

test('Up and Down give a direction, with Shift to extend; chords and other keys give none', function () {
  assert.equal(LineNav.direction(key('ArrowDown')), 1);
  assert.equal(LineNav.direction(key('ArrowUp', { shiftKey: true })), -1);
  assert.equal(LineNav.direction(key('ArrowDown', { ctrlKey: true })), 0);
  assert.equal(LineNav.direction(key('ArrowUp', { metaKey: true })), 0);
  assert.equal(LineNav.direction(key('ArrowUp', { altKey: true })), 0);
  assert.equal(LineNav.direction(key('ArrowLeft')), 0);
});

test('the goal column survives Up, Down and a lone modifier, and nothing else', function () {
  assert.equal(LineNav.keepsGoal(key('ArrowDown')), true);
  assert.equal(LineNav.keepsGoal(key('Shift', { shiftKey: true })), true);
  assert.equal(LineNav.keepsGoal(key('Alt', { altKey: true })), true);
  assert.equal(LineNav.keepsGoal(key('ArrowLeft')), false);
  assert.equal(LineNav.keepsGoal(key('a')), false);
  assert.equal(LineNav.keepsGoal(key('ArrowDown', { ctrlKey: true })), false);
});

test('the next text block steps over rules, and there is none past either end', function () {
  var types = ['p', 'hr', 'hr', 'quote', 'hr'];
  assert.equal(LineNav.nextTextBlock(types, 0, 1), 3);
  assert.equal(LineNav.nextTextBlock(types, 3, -1), 0);
  assert.equal(LineNav.nextTextBlock(types, 3, 1), -1);
  assert.equal(LineNav.nextTextBlock(types, 0, -1), -1);
});

test('rects group into lines, top first, and empty rects are left out', function () {
  var lines = LineNav.groupLines([
    { left: 0, right: 50, top: 20, bottom: 40 },
    { left: 50, right: 90, top: 22, bottom: 42 },
    { left: 0, right: 80, top: 0, bottom: 20 },
    { left: 5, right: 5, top: 30, bottom: 30 }
  ]);
  assert.deepEqual(lines, [
    { left: 0, right: 80, top: 0, bottom: 20 },
    { left: 0, right: 90, top: 20, bottom: 42 }
  ]);
});

test('a height finds its line, or the nearest one', function () {
  var lines = [{ top: 0, bottom: 20 }, { top: 30, bottom: 50 }];
  assert.equal(LineNav.lineIndex(lines, 10), 0);
  assert.equal(LineNav.lineIndex(lines, 40), 1);
  assert.equal(LineNav.lineIndex(lines, 24), 0);
  assert.equal(LineNav.lineIndex(lines, 27), 1);
  assert.equal(LineNav.lineIndex(lines, -5), 0);
  assert.equal(LineNav.lineIndex(lines, 90), 1);
});

test('the landing point is the goal column kept within the line, at its middle', function () {
  var line = { left: 10, right: 60, top: 0, bottom: 20 };
  assert.deepEqual(LineNav.landing(line, 30), { x: 30, y: 10 });
  assert.deepEqual(LineNav.landing(line, 0), { x: 10, y: 10 });
  assert.deepEqual(LineNav.landing(line, 99), { x: 59, y: 10 });
});

test('the caret is measured by the character after it, so a wrapped line start is on its own line', function () {
  var p = page([THIRTY]);
  var text = p.eds[0].firstChild;
  assert.deepEqual(LineNav.caretBox(p.eds[0], text, 10), { x: 0, y: 30 });
  assert.deepEqual(LineNav.caretBox(p.eds[0], text, 13), { x: 30, y: 30 });
  assert.deepEqual(LineNav.caretBox(p.eds[0], text, 30), { x: 100, y: 50 }, 'at the end: the character before');
});

test('a caret between elements is measured by the text beside it, or the editable when empty', function () {
  var p = page(['ab<b>cd</b>', '<b>ab</b><br>', '<br>']);
  assert.deepEqual(LineNav.caretBox(p.eds[0], p.eds[0], 1), { x: 20, y: 10 }, 'before an element: the text before');
  assert.deepEqual(LineNav.caretBox(p.eds[0], p.eds[0], 0), { x: 0, y: 10 }, 'the text after');
  assert.deepEqual(LineNav.caretBox(p.eds[1], p.eds[1], 1), { x: 0, y: 210 }, 'no text beside: the editable');
  assert.deepEqual(LineNav.caretBox(p.eds[2], p.eds[2], 0), { x: 0, y: 410 });
});

test('an empty editable is one line, its own box', function () {
  var p = page(['']);
  assert.deepEqual(LineNav.linesOf(p.eds[0]), [{ left: 0, right: 100, top: 0, bottom: 20 }]);
});

test('Down goes to the goal column on the next line, in the same editable', function () {
  var p = page([THIRTY, THIRTY]);
  var r = p.at(0, 13);
  var move = LineNav.target(p.eds[0], r.startContainer, r.startOffset, 1, null, p.eds[1]);
  assert.equal(move.editable, p.eds[0]);
  assert.deepEqual([move.point, move.goal, move.crossed], [{ x: 30, y: 50 }, 30, false]);
  var kept = LineNav.target(p.eds[0], r.startContainer, r.startOffset, -1, 70, p.eds[1]);
  assert.deepEqual([kept.point, kept.goal], [{ x: 70, y: 10 }, 70], 'a goal from earlier presses is kept');
});

test('from an edge line, Up and Down cross to the neighbour\'s nearest line, and stop with none', function () {
  var p = page([THIRTY, THIRTY]);
  var last = p.at(0, 20);
  var down = LineNav.target(p.eds[0], last.startContainer, last.startOffset, 1, null, p.eds[1]);
  assert.deepEqual([down.editable === p.eds[1], down.point, down.crossed], [true, { x: 0, y: 210 }, true]);
  var first = p.at(1, 5);
  var up = LineNav.target(p.eds[1], first.startContainer, first.startOffset, -1, null, p.eds[0]);
  assert.deepEqual([up.editable === p.eds[0], up.point], [true, { x: 50, y: 50 }]);
  assert.equal(LineNav.target(p.eds[0], last.startContainer, last.startOffset, 1, null, null), null);
});

test('a neighbour off screen is scrolled into view before its line is measured', function () {
  var p = page([THIRTY, THIRTY], [0, 5000]);
  var last = p.at(0, 22);
  var down = LineNav.target(p.eds[0], last.startContainer, last.startOffset, 1, null, p.eds[1]);
  assert.deepEqual(down.point, { x: 20, y: 110 });
  assert.equal(p.eds[1].getAttribute('data-top'), '100');
});

test('without caretRangeFromPoint (no layout), the browser\'s own move stands', function () {
  var p = page([THIRTY]);
  delete p.doc.caretRangeFromPoint;
  var r = p.at(0, 13);
  assert.equal(LineNav.target(p.eds[0], r.startContainer, r.startOffset, 1, null, null), null);
  assert.equal(LineNav.onEdgeLine(p.eds[0], r.startContainer, r.startOffset, 1), false);
});

test('a landing point becomes a caret position inside the editable', function () {
  var p = page([THIRTY, 'xy']);
  var pos = LineNav.positionAt(p.eds[0], { x: 30, y: 30 });
  assert.deepEqual([pos.node === p.eds[0].firstChild, pos.offset], [true, 13]);
  var start = LineNav.positionAt(p.eds[0], { x: 0, y: 10 });
  assert.equal(start.offset, 0);
  assert.equal(LineNav.positionAt(p.eds[0], { x: 0, y: 210 }), null, 'a point in another editable');
  assert.equal(LineNav.positionAt(p.eds[0], { x: 0, y: -50 }), null, 'a point on nothing');
});

test('a point past a wrapped line\'s end steps back onto the line it was aimed at', function () {
  var p = page([THIRTY]);
  var pos = LineNav.positionAt(p.eds[0], { x: 100, y: 10 });
  assert.equal(pos.offset, 9);
  var element = page(['<b>ab</b>']);
  element.doc.caretRangeFromPoint = function () {
    var r = element.doc.createRange();
    r.setStart(element.eds[0], 1);
    return r;
  };
  assert.equal(LineNav.positionAt(element.eds[0], { x: 30, y: 10 }).offset, 1, 'an element position is kept');
});

test('the caret is on the first or last line, or neither', function () {
  var p = page([THIRTY]);
  var text = p.eds[0].firstChild;
  assert.equal(LineNav.onEdgeLine(p.eds[0], text, 20, 1), true);
  assert.equal(LineNav.onEdgeLine(p.eds[0], text, 13, 1), false);
  assert.equal(LineNav.onEdgeLine(p.eds[0], text, 9, -1), true);
  assert.equal(LineNav.onEdgeLine(p.eds[0], text, 10, -1), false);
});

// Left and Right cross paragraphs (slice U11a, owner decision of 13 December 2026).
test('sideways: Left and Right, plain or by word, are -1 and 1; Shift, Meta and other keys are 0', function () {
  assert.equal(LineNav.sideways(key('ArrowLeft')), -1);
  assert.equal(LineNav.sideways(key('ArrowRight')), 1);
  assert.equal(LineNav.sideways(key('ArrowLeft', { altKey: true })), -1);
  assert.equal(LineNav.sideways(key('ArrowRight', { ctrlKey: true })), 1);
  assert.equal(LineNav.sideways(key('ArrowLeft', { shiftKey: true })), 0);
  assert.equal(LineNav.sideways(key('ArrowRight', { metaKey: true })), 0);
  assert.equal(LineNav.sideways(key('ArrowUp')), 0);
  assert.equal(LineNav.sideways(key('a')), 0);
});

test('crosses: only a collapsed caret at the edge it points past crosses', function () {
  var start = { collapsed: true, atStart: true, atEnd: false };
  var end = { collapsed: true, atStart: false, atEnd: true };
  var middle = { collapsed: true, atStart: false, atEnd: false };
  var selection = { collapsed: false, atStart: true, atEnd: true };
  assert.equal(LineNav.crosses(-1, start), true);
  assert.equal(LineNav.crosses(1, start), false);
  assert.equal(LineNav.crosses(1, end), true);
  assert.equal(LineNav.crosses(-1, end), false);
  assert.equal(LineNav.crosses(-1, middle), false);
  assert.equal(LineNav.crosses(1, middle), false);
  assert.equal(LineNav.crosses(-1, selection), false);
  assert.equal(LineNav.crosses(0, start), false);
});

// Parts that can't be edited (stream #420): ghosted words, takes, notes, maths, pictures.

/** The fake layout, with a box for an element's own words on each line they reach. */
function locked(texts, tops) {
  var p = page(texts, tops);
  var win = p.doc.defaultView;
  win.Element.prototype.getClientRects = function () {
    if (!this.textContent) return [];
    var range = p.doc.createRange();
    range.selectNodeContents(this);
    return range.getClientRects();
  };
  return p;
}

function ghost(words) { return '<span contenteditable="false">' + words + '</span>'; }

/** Where a place is: the characters before it, and whether it is inside a part. */
function spot(ed, place) {
  var range = ed.ownerDocument.createRange();
  range.selectNodeContents(ed);
  range.setEnd(place.node, place.offset);
  var element = place.node.nodeType === 1 ? place.node : place.node.parentNode;
  return [range.toString().length, Boolean(element.closest('[contenteditable="false"]'))];
}

var MIDDLE = 'abcdefghijkl' + ghost('GHOSTED') + 'tuvwxyz0123'; // characters 12 to 19, all on the second line

test('a point on a part goes to its nearer edge on that line, in the words beside it', function () {
  var p = locked([MIDDLE]);
  var ed = p.eds[0];
  assert.deepEqual(spot(ed, LineNav.positionAt(ed, { x: 30, y: 30 }, 1)), [12, false]);
  assert.deepEqual(spot(ed, LineNav.positionAt(ed, { x: 80, y: 30 }, 1)), [19, false]);
});

test('a line the part fills goes to its far edge in the way the caret is going', function () {
  var p = locked(['abcde' + ghost('FGHIJKLMNOPQRSTUVWXYZ') + 'z123']);
  var ed = p.eds[0];
  assert.deepEqual(spot(ed, LineNav.positionAt(ed, { x: 30, y: 30 }, 1)), [26, false]);
  assert.deepEqual(spot(ed, LineNav.positionAt(ed, { x: 30, y: 30 }, -1)), [5, false]);
  assert.deepEqual(spot(ed, LineNav.positionAt(ed, { x: 30, y: 30 })), [26, false], 'Down when not said');
});

test('a browser that stops short of a part, or refuses to go in, gets the same place', function () {
  var p = locked(['abcde' + ghost('FGHIJKLMNOPQRSTUVWXYZ') + 'z123']);
  var ed = p.eds[0];
  p.doc.caretRangeFromPoint = function () {
    var r = p.doc.createRange();
    r.setStart(ed.firstChild, 5);
    return r;
  };
  var move = LineNav.move(ed, ed.firstChild, 5, 1, null, null);
  assert.deepEqual(spot(ed, move), [26, false], 'on, never the same place again');
});

test('a hit inside a part no box was found for still comes out of it', function () {
  var p = page([MIDDLE]); // jsdom gives an element no boxes of its own
  var ed = p.eds[0];
  assert.equal(spot(ed, LineNav.positionAt(ed, { x: 40, y: 30 }, 1))[1], false);
});

test('beside a part with no words next to it, the place is between the parts', function () {
  var p = locked([ghost('abcdefghij') + ghost('klmnopqrst') + ghost('uvwxyz0123')]);
  var ed = p.eds[0];
  var down = LineNav.positionAt(ed, { x: 30, y: 30 }, 1);
  assert.equal(down.node, ed);
  assert.equal(spot(ed, down)[1], false);
});

test('the words in the gap beside a ghost count as the words beside it', function () {
  var p = locked(['abcdefghijk<span> </span>' + ghost('GHOSTED') + '<span> </span>uvwxyz012']);
  var ed = p.eds[0];
  var before = LineNav.positionAt(ed, { x: 30, y: 30 }, 1);
  assert.equal(before.node, ed.childNodes[1].firstChild);
  var after = LineNav.positionAt(ed, { x: 80, y: 30 }, 1);
  assert.equal(after.node, ed.childNodes[3].firstChild);
});

test('a move stays in the editable while there is a place beyond, then crosses, or leaves it to the browser', function () {
  var p = locked([MIDDLE, THIRTY]);
  var first = p.eds[0];
  var within = LineNav.move(first, first.firstChild, 3, 1, null, p.eds[1]);
  assert.deepEqual([within.editable === first, spot(first, within), within.goal, within.crossed], [true, [12, false], 30, false]);
  var over = LineNav.move(first, first.lastChild, 8, 1, 30, p.eds[1]);
  assert.deepEqual([over.editable === p.eds[1], over.offset, over.crossed], [true, 3, true]);
  assert.equal(LineNav.move(first, first.lastChild, 8, 1, 30, null), null);
});

test('lines that hold no place of their own are passed over to the neighbour', function () {
  var p = page([ghost('ab') + THIRTY, THIRTY]);
  var ed = p.eds[0];
  var hits = p.doc.caretRangeFromPoint;
  // Lines below the first answer with a place in a part back on it, as a margin note's words below its paragraph do.
  p.doc.caretRangeFromPoint = function (x, y) {
    return y < 200 ? locate(ed, 1) : hits(x, y);
  };
  var move = LineNav.move(ed, ed.lastChild, 1, 1, null, p.eds[1]);
  assert.equal(move.editable, p.eds[1]);
});

test('a line the browser can say nothing of is left to its own move, not passed over', function () {
  var p = page([THIRTY, THIRTY]);
  var ed = p.eds[0];
  p.doc.caretRangeFromPoint = function () { return null; };
  assert.equal(LineNav.move(ed, ed.firstChild, 3, 1, null, p.eds[1]), null);
});

test('beside bold or the like, the place is at the edge of its words nearest the part, however deep', function () {
  var p = locked(['<b>abcdefgh<i>ijkl</i></b>' + ghost('GHOSTED') + '<b><i>tuv</i>wxyz0123</b>']);
  var ed = p.eds[0];
  var before = LineNav.positionAt(ed, { x: 30, y: 30 }, 1);
  assert.deepEqual([spot(ed, before)[0], before.node.textContent, before.offset], [12, 'ijkl', 4]);
  var after = LineNav.positionAt(ed, { x: 80, y: 30 }, 1);
  assert.deepEqual([spot(ed, after)[0], after.node.textContent, after.offset], [19, 'tuv', 0]);
});
