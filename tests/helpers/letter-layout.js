'use strict';

// A page laid out in jsdom, which lays nothing out (tests/caret-stored.e2e.test.js): every letter 10 wide
// and 20 high, 40 to a line, a paragraph every 240 down, in a window 800 high that scrolls. It answers what
// the caret's code asks of a browser: where an element, a range and its lines are, and what is at a point.

var LETTER = 10;
var PER_LINE = 40;
var LINE = 20;
var PITCH = 240;
var LEFT = 100;
var TOP = 80;
var HEIGHT = 800;

function rect(left, top, width, height) {
  return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height, x: left, y: top };
}

function textsIn(root) {
  var walker = root.ownerDocument.createTreeWalker(root, 4);
  var out = [];
  while (walker.nextNode()) out.push(walker.currentNode);
  return out;
}

/** Where each letter of the text is, { line, col }, and after them where the next would be. */
function places(text) {
  var line = 0;
  var col = 0;
  var out = [];
  for (var i = 0; i < text.length; i += 1) {
    if (col === PER_LINE) {
      line += 1;
      col = 0;
    }
    out.push({ line: line, col: col });
    col += 1;
    if (text[i] === '\n') {
      line += 1;
      col = 0;
    }
  }
  out.push({ line: line, col: col });
  return out;
}

/** The letters of `root` before a place in it, counted by hand: jsdom reads a range's text slowly. */
function lettersBefore(root, node, offset) {
  var count = 0;
  (function walk(at) {
    if (at === node && at.nodeType === 3) {
      count += offset;
      return true;
    }
    if (at.nodeType === 3) count += at.nodeValue.length;
    var children = at.childNodes;
    for (var i = 0; i < children.length; i += 1) {
      if (at === node && i === offset) return true;
      if (walk(children[i])) return true;
    }
    return at === node;
  })(root);
  return count;
}

/** Lays out the window. Returns { scrolls, phone, scroller }: what it was asked to scroll, and whether the phone's bar shows. */
function layOut(win) {
  var doc = win.document;
  var scroller = doc.getElementById('pageContainer');
  var page = doc.getElementById('editorContainer');
  var own = { scrolls: [], phone: false, scroller: scroller };

  function blockOf(node) {
    var on = node.nodeType === 1 ? node : node.parentElement;
    return on && on.closest('.wo-block');
  }
  function rootOf(node) {
    var on = node.nodeType === 1 ? node : node.parentElement;
    return on && (on.closest('.wo-editable, .wo-cell') || on.closest('.wo-block'));
  }
  function topOf(block) { return TOP + Array.prototype.indexOf.call(page.children, block) * PITCH - scroller.scrollTop; }

  win.Element.prototype.getBoundingClientRect = function () {
    var block = blockOf(this);
    if (block && page.contains(block)) {
      var lines = places(this.textContent);
      return rect(LEFT, topOf(block), PER_LINE * LETTER, (lines[lines.length - 1].line + 1) * LINE);
    }
    if (this === scroller) return rect(0, 0, 1400, HEIGHT);
    if (this.classList.contains('wo-topbar')) return rect(0, 0, 1400, 50);
    if (this.id === 'mobileBar') return rect(0, HEIGHT - 40, 1400, 40);
    return rect(20, 10, 200, 30);
  };
  win.Element.prototype.scrollIntoView = function () {
    var box = this.getBoundingClientRect();
    if (box.top < 50) scroller.scrollTop += box.top - 50;
    else if (box.bottom > HEIGHT) scroller.scrollTop += box.bottom - HEIGHT;
    own.scrolls.push(['into view', scroller.scrollTop]);
  };
  doc.getElementById('mobileBar').getClientRects = function () { return own.phone ? [this.getBoundingClientRect()] : []; };
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: function () { return TOP + page.children.length * PITCH + 400; } });
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: HEIGHT });
  Object.defineProperty(win, 'innerHeight', { configurable: true, value: HEIGHT });

  win.Range.prototype.getClientRects = function () {
    var root = rootOf(this.startContainer);
    var block = root && blockOf(root);
    if (!block || !page.contains(block)) return [];
    if (this.collapsed && this.startContainer.nodeType === 1) return []; // as browsers give none there
    var at = places(root.textContent);
    var from = lettersBefore(root, this.startContainer, this.startOffset);
    var to = root.contains(this.endContainer) ? lettersBefore(root, this.endContainer, this.endOffset) : at.length - 1;
    var top = topOf(block);
    if (from === to) return this.collapsed ? [rect(LEFT + at[from].col * LETTER, top + at[from].line * LINE, 0, LINE)] : [];
    var lines = [];
    for (var i = from; i < to && at[i]; i += 1) {
      var last = lines[lines.length - 1];
      if (last && last.line === at[i].line) last.to = at[i].col + 1;
      else lines.push({ line: at[i].line, from: at[i].col, to: at[i].col + 1 });
    }
    return lines.map(function (l) { return rect(LEFT + l.from * LETTER, top + l.line * LINE, (l.to - l.from) * LETTER, LINE); });
  };
  win.Range.prototype.getBoundingClientRect = function () { return this.getClientRects()[0] || rect(0, 0, 0, 0); };

  own.caretRangeFromPoint = function (x, y) {
    var row = Math.floor((y + scroller.scrollTop - TOP) / PITCH);
    var block = page.children[row];
    var root = block && block.querySelector('.wo-editable, .wo-cell');
    if (!root) return null;
    var at = places(root.textContent);
    var line = Math.floor((y - topOf(block)) / LINE);
    var col = Math.round((x - LEFT) / LETTER);
    var letter = 0;
    at.forEach(function (place, i) {
      if (place.line < line || (place.line === line && place.col <= col)) letter = i;
    });
    var range = doc.createRange();
    range.setStart(root, 0);
    textsIn(root).some(function (text) {
      if (letter <= text.nodeValue.length) {
        range.setStart(text, letter);
        return true;
      }
      letter -= text.nodeValue.length;
      return false;
    });
    range.collapse(true);
    return range;
  };
  doc.caretRangeFromPoint = own.caretRangeFromPoint;
  return own;
}

module.exports = { layOut: layOut, PER_LINE: PER_LINE };
