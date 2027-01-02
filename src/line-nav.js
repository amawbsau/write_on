/*
 * Write_On Line Navigation
 * Up and Down keep their column across paragraphs (docs/reviews/2026-12-11-ui-slices.md,
 * slice 12). Each block is its own editable, so the browser's own Up and Down stop at a block's
 * edge: Down from the start of a paragraph's last line goes to that line's end, and only the next
 * press reaches the next paragraph. Here every Up and Down lands at the goal column (the caret's
 * x when the run of presses began) on the line above or below, in this block or the next text
 * block. The caret, or a selection's moving end, never lands inside a part that can't be edited,
 * where none is painted: it goes beside it. The decisions are pure; the measuring reads only the
 * nodes it is given.
 */
(function (root) {
  'use strict';

  var VERTICAL = { ArrowUp: -1, ArrowDown: 1 };
  var MODIFIERS = { Shift: true, Control: true, Alt: true, Meta: true };
  var HORIZONTAL = { ArrowLeft: -1, ArrowRight: 1 };

  /** -1 for Up, 1 for Down (Shift allowed, to extend), 0 for any other key or chord. */
  function direction(ev) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return 0;
    return VERTICAL[ev.key] || 0;
  }

  /**
   * -1 for Left, 1 for Right, plain or by word (Alt or Ctrl), for crossing paragraphs (slice U11a);
   * 0 with Shift (it extends the selection within the paragraph), with Meta (the line's edge) or
   * for any other key.
   */
  function sideways(ev) {
    if (ev.shiftKey || ev.metaKey) return 0;
    return HORIZONTAL[ev.key] || 0;
  }

  /**
   * Whether Left (-1) or Right (1) crosses to the next text block: the caret is collapsed (a
   * selection collapses as usual) and at the very start (Left) or end (Right) of its paragraph.
   */
  function crosses(dir, caret) {
    if (!dir || !caret.collapsed) return false;
    return dir < 0 ? caret.atStart : caret.atEnd;
  }

  /** Whether a key keeps the goal column: Up, Down, or a modifier pressed on its own. */
  function keepsGoal(ev) {
    return Boolean(direction(ev)) || MODIFIERS[ev.key] === true;
  }

  /** The index of the next block in `dir` that holds text (rules are stepped over), or -1. */
  function nextTextBlock(types, index, dir) {
    for (var i = index + dir; i >= 0 && i < types.length; i += dir) {
      if (types[i] !== 'hr') return i;
    }
    return -1;
  }

  /** Rects (one or more per line, as getClientRects gives them) grouped into lines, top first. */
  function groupLines(rects) {
    var lines = [];
    Array.prototype.slice.call(rects)
      .filter(function (r) { return r.bottom > r.top; })
      .sort(function (a, b) { return a.top - b.top; })
      .forEach(function (r) {
        var last = lines[lines.length - 1];
        var mid = (r.top + r.bottom) / 2;
        if (last && mid < last.bottom) {
          last.left = Math.min(last.left, r.left);
          last.right = Math.max(last.right, r.right);
          last.bottom = Math.max(last.bottom, r.bottom);
        } else {
          lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
        }
      });
    return lines;
  }

  /** The index of the line holding height y, or of the nearest line. */
  function lineIndex(lines, y) {
    var best = 0;
    var bestDistance = Infinity;
    lines.forEach(function (line, i) {
      var distance = y < line.top ? line.top - y : Math.max(0, y - line.bottom);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  }

  /** Whether a press at (x, y) is past the words of these lines: beyond the last one's end, or under it. With no line, it is. */
  function pastEnd(lines, x, y) {
    var last = lines[lines.length - 1];
    if (!last || y > last.bottom) return true;
    return x > last.right && y >= last.top - (last.bottom - last.top) / 4;
  }

  /** Where to land on a line: the goal column, kept within the line's text, at its middle. */
  function landing(line, goalX) {
    return {
      x: Math.max(line.left, Math.min(goalX, line.right - 1)),
      y: (line.top + line.bottom) / 2
    };
  }

  function firstRect(range) {
    return range.getClientRects()[0] || null;
  }

  function charRect(textNode, offset) {
    var range = textNode.ownerDocument.createRange();
    range.setStart(textNode, offset);
    range.setEnd(textNode, offset + 1);
    return firstRect(range);
  }

  function isText(node) {
    return Boolean(node) && node.nodeType === 3 && node.length > 0;
  }

  /** The first (`end` 0) or last (`end` 1) box of a node that isn't text, or null. */
  function edgeRect(node, end) {
    if (!node || node.nodeType !== 1) return null;
    var rects = node.getClientRects();
    return rects[end ? rects.length - 1 : 0] || null;
  }

  /** The rect of the character or part after (node, offset), within its text node or the next child. */
  function rectAfter(node, offset) {
    if (node.nodeType === 3) return offset < node.length ? charRect(node, offset) : null;
    var next = node.childNodes[offset];
    return isText(next) ? charRect(next, 0) : edgeRect(next, 0);
  }

  /** The rect of the character or part before (node, offset), within its text node or the child before. */
  function rectBefore(node, offset) {
    if (node.nodeType === 3) return offset > 0 ? charRect(node, offset - 1) : null;
    var prev = node.childNodes[offset - 1];
    return isText(prev) ? charRect(prev, prev.length - 1) : edgeRect(prev, 1);
  }

  /**
   * The caret's x and the middle of its line. A collapsed range at the start of a wrapped line
   * reports the end of the line before, so the caret is measured by the character after it
   * (its left edge) or, at the end of a text, the character before it (its right edge).
   */
  function caretBox(editable, node, offset) {
    var after = rectAfter(node, offset);
    var before = after ? null : rectBefore(node, offset);
    var rect = after || before || editable.getBoundingClientRect();
    return { x: before ? rect.right : rect.left, y: (rect.top + rect.bottom) / 2 };
  }

  /** The editable's lines; an empty one is a single line, its own box. */
  function linesOf(editable) {
    var range = editable.ownerDocument.createRange();
    range.selectNodeContents(editable);
    var lines = groupLines(range.getClientRects());
    return lines.length ? lines : groupLines([editable.getBoundingClientRect()]);
  }

  function viewportHeight(editable) {
    return editable.ownerDocument.defaultView.innerHeight;
  }

  /** The target line's landing point, scrolling the editable into view first if it is off screen. */
  function landingIn(editable, pick, goalX) {
    var lines = linesOf(editable);
    var point = landing(lines[pick(lines)], goalX);
    if (point.y >= 0 && point.y <= viewportHeight(editable)) return point;
    editable.scrollIntoView({ block: 'nearest' });
    lines = linesOf(editable);
    return landing(lines[pick(lines)], goalX);
  }

  function supported(editable) {
    return typeof editable.ownerDocument.caretRangeFromPoint === 'function';
  }

  /**
   * Where Up or Down goes from the caret at (node, offset): `{ editable, point, goal, crossed }`,
   * or null when the browser's own move should stand (no layout, or no line or block beyond).
   * `goalX` is the column kept from earlier presses in the run (null starts a run); `neighbour`
   * is the next text block's editable in `dir`, or null.
   */
  function target(editable, node, offset, dir, goalX, neighbour) {
    if (!supported(editable)) return null;
    var lines = linesOf(editable);
    var caret = caretBox(editable, node, offset);
    var goal = goalX === null || goalX === undefined ? caret.x : goalX;
    var next = lineIndex(lines, caret.y) + dir;
    if (next >= 0 && next < lines.length) {
      return { editable: editable, point: landing(lines[next], goal), goal: goal, crossed: false };
    }
    if (!neighbour) return null;
    var point = landingIn(neighbour, function (l) { return dir > 0 ? 0 : l.length - 1; }, goal);
    return { editable: neighbour, point: point, goal: goal, crossed: true };
  }

  /* ---- Parts that can't be edited: ghosted words, takes, notes, maths, pictures, citations ---- */

  var LOCKED = '[contenteditable="false"]';

  /** The outermost part of `editable` that can't be edited and holds `node`, or null. */
  function lockedAround(editable, node) {
    var found = null;
    for (var at = node; at && at !== editable; at = at.parentNode) {
      if (at.nodeType === 1 && at.matches(LOCKED)) found = at;
    }
    return found;
  }

  /** Whether one of a node's boxes is on line `i` at `x`. */
  function covers(node, lines, i, x) {
    return Array.prototype.some.call(node.getClientRects(), function (r) {
      var mid = (r.top + r.bottom) / 2;
      return x >= r.left && x <= r.right && mid >= lines[i].top && mid <= lines[i].bottom;
    });
  }

  /** The locked part at `x` on line `i`, by its boxes, so that no browser's hit test is relied on. */
  function partAt(editable, lines, i, x) {
    var parts = Array.prototype.filter.call(editable.querySelectorAll(LOCKED), function (part) {
      return lockedAround(editable, part) === part;
    });
    return parts.filter(function (part) { return covers(part, lines, i, x); })[0] || null;
  }

  /** The words beside a part: its neighbour, or the nearest text inside one that can be edited (bold, say). */
  function wordsBeside(part, side) {
    var node = side < 0 ? part.previousSibling : part.nextSibling;
    while (node && node.nodeType === 1 && !node.matches(LOCKED)) node = side < 0 ? node.lastChild : node.firstChild;
    return isText(node) ? node : null;
  }

  /** The place just before (`side` -1) or after (1) a part: in the words there, else between the parts. */
  function edge(part, side) {
    var words = wordsBeside(part, side);
    if (words) return { node: words, offset: side < 0 ? words.length : 0 };
    var index = Array.prototype.indexOf.call(part.parentNode.childNodes, part);
    return { node: part.parentNode, offset: side < 0 ? index : index + 1 };
  }

  /**
   * Where to go instead of into `part`, aimed at `point` on line `i`: its nearer edge on that line,
   * or with neither edge on it (the part fills the line) the edge onwards in `dir`, marked `far`:
   * that may be several lines on.
   */
  function beside(editable, lines, i, part, point, dir) {
    var near = [edge(part, -1), edge(part, 1)].map(function (place) {
      var box = caretBox(editable, place.node, place.offset);
      return { place: place, line: lineIndex(lines, box.y), off: Math.abs(box.x - point.x) };
    }).filter(function (c) { return c.line === i; }).sort(function (a, b) { return a.off - b.off; })[0];
    var place = near ? near.place : Object.assign(edge(part, dir), { far: true });
    place.byPart = true;
    return place;
  }

  /**
   * The browser's place at a point inside `editable`, or null. A point past the end of a wrapped
   * line can land after the space the line wraps at, which shows at the start of the next line:
   * step back one character so the caret stays on the line it was aimed at.
   */
  function hitAt(editable, lines, aimed, point) {
    var range = editable.ownerDocument.caretRangeFromPoint(point.x, point.y);
    if (!range || !editable.contains(range.startContainer)) return null;
    var node = range.startContainer;
    var offset = range.startOffset;
    if (offset > 0 && node.nodeType === 3 && lineIndex(lines, caretBox(editable, node, offset).y) !== aimed) {
      offset -= 1;
    }
    return { node: node, offset: offset };
  }

  /**
   * The caret position for a landing point inside `editable`, or null; never inside a part that
   * can't be edited. `dir` says which way the caret is going (1, Down, when left out).
   */
  function positionAt(editable, point, dir) {
    var lines = linesOf(editable);
    var aimed = lineIndex(lines, point.y);
    var part = partAt(editable, lines, aimed, point.x);
    var hit = part ? null : hitAt(editable, lines, aimed, point);
    if (hit) part = lockedAround(editable, hit.node);
    return part ? beside(editable, lines, aimed, part, point, dir || 1) : hit;
  }

  /**
   * The first place on a line past `from` in `dir`, or null when there is none. A place beside a
   * part must be further on than `from`: a line can hold no place of its own (a margin note's words
   * below its paragraph), and the next one is tried. The browser's own place is taken as it is. False when
   * the browser can't say what is there (a line off the screen), and its own move should stand.
   */
  function onwards(editable, from, dir, goal) {
    var lines = linesOf(editable);
    for (var i = from + dir; i >= 0 && i < lines.length; i += dir) {
      var pos = positionAt(editable, landing(lines[i], goal), dir);
      if (!pos) return false;
      if (!pos.byPart || (lineIndex(lines, caretBox(editable, pos.node, pos.offset).y) - from) * dir > 0) return pos;
    }
    return null;
  }

  /** The place on the neighbour's nearest line, or null. */
  function across(neighbour, dir, goal) {
    var point = landingIn(neighbour, function (l) { return dir > 0 ? 0 : l.length - 1; }, goal);
    return positionAt(neighbour, point, dir);
  }

  /**
   * Up or Down from the caret at (node, offset): `{ editable, node, offset, goal, crossed, far }`, or
   * null when the browser's own move should stand. As `target`, and then the place to go to.
   */
  function move(editable, node, offset, dir, goalX, neighbour) {
    var aim = target(editable, node, offset, dir, goalX, neighbour);
    if (!aim) return null;
    var into = aim.editable;
    var pos = null;
    if (!aim.crossed) pos = onwards(editable, lineIndex(linesOf(editable), caretBox(editable, node, offset).y), dir, aim.goal);
    if (pos === null && neighbour) {
      into = neighbour;
      pos = across(neighbour, dir, aim.goal);
    }
    if (!pos) return null;
    return { editable: into, node: pos.node, offset: pos.offset, goal: aim.goal, crossed: into !== editable, far: Boolean(pos.far) };
  }

  /** Whether the caret at (node, offset) is on the editable's first (dir -1) or last (dir 1) line. */
  function onEdgeLine(editable, node, offset, dir) {
    if (!supported(editable)) return false;
    var lines = linesOf(editable);
    var line = lineIndex(lines, caretBox(editable, node, offset).y);
    return dir > 0 ? line === lines.length - 1 : line === 0;
  }

  var WriteOnLineNav = {
    direction: direction,
    sideways: sideways,
    crosses: crosses,
    keepsGoal: keepsGoal,
    nextTextBlock: nextTextBlock,
    groupLines: groupLines,
    lineIndex: lineIndex,
    pastEnd: pastEnd,
    landing: landing,
    caretBox: caretBox,
    linesOf: linesOf,
    target: target,
    positionAt: positionAt,
    move: move,
    onEdgeLine: onEdgeLine
  };

  root.WriteOnLineNav = WriteOnLineNav;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLineNav;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
