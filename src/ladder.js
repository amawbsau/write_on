/*
 * Write_On reader's ladder
 * Marketing laws (issue #166, slice ML2, option L7): a picture of the buyer's mind, one ladder per
 * field you compete in, with your name and your rivals' on its rungs, top first, which you move up
 * and down; drawn by hand like the margin notes (src/margin-notes.js), two wobbly rails and a rung
 * between each name. A ladder is { field, rivals (top first, yours left out), you (your rung, 0 the
 * top) }, kept on the positioning card (src/positioning.js, which tidies it). Its questions are
 * src/positioning-laws.js's. Pure: src/app.js draws it and keeps what the author changes.
 */
(function (root) {
  'use strict';

  var MAX_RIVALS = 7;
  var MAX_NAME = 60;

  /** The drawing's width, each name's row and the rails' overhang, in px of its viewBox. */
  var WIDTH = 300;
  var ROW = 44;
  var PAD = 12;

  function clip(value) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) : '';
  }

  function copy(l) {
    return { field: l.field, rivals: l.rivals.slice(), you: l.you };
  }

  /** The rungs top first: the rivals' names with yours at your rung, each { name, you }. */
  function rungs(ladder) {
    var l = ladder || {};
    var out = (l.rivals || []).map(function (name) { return { name: name, you: false }; });
    out.splice(l.you || 0, 0, { name: 'You', you: true });
    return out;
  }

  function fromRungs(field, list) {
    return {
      field: field,
      rivals: list.filter(function (r) { return !r.you; }).map(function (r) { return r.name; }),
      you: list.map(function (r) { return r.you; }).indexOf(true)
    };
  }

  /** A new ladder for `field`, you alone on its top rung; null for no field. */
  function create(field) {
    var name = clip(field);
    return name ? { field: name, rivals: [], you: 0 } : null;
  }

  /** The ladder with rung `from` moved to rung `to` (kept within the ladder); unchanged for no such rung. */
  function move(ladder, from, to) {
    var list = rungs(ladder);
    if (from < 0 || from >= list.length) return copy(ladder);
    var rung = list.splice(from, 1)[0];
    list.splice(Math.min(Math.max(to, 0), list.length), 0, rung);
    return fromRungs(ladder.field, list);
  }

  function full(ladder) {
    return ladder.rivals.length >= MAX_RIVALS;
  }

  /** The ladder with a rival added on the bottom rung: once, whatever its case, and seven at most. */
  function addRival(ladder, name) {
    var n = clip(name);
    var known = ladder.rivals.some(function (r) { return r.toLowerCase() === n.toLowerCase(); });
    var out = copy(ladder);
    if (n && !known && !full(ladder)) out.rivals.push(n);
    return out;
  }

  /** The ladder with rung `index` taken off, unless it's yours. */
  function removeRung(ladder, index) {
    var list = rungs(ladder);
    if (!list[index] || list[index].you) return copy(ladder);
    list.splice(index, 1);
    return fromRungs(ladder.field, list);
  }

  function n(v) {
    return String(Math.round(v * 10) / 10);
  }

  /** A pen stroke from (x0, y0) to (x1, y1) that wobbles a little either side, differently by its seed. */
  function stroke(x0, y0, x1, y1, seed) {
    var parts = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 40));
    var nx = -(y1 - y0) / Math.hypot(x1 - x0, y1 - y0);
    var ny = (x1 - x0) / Math.hypot(x1 - x0, y1 - y0);
    var d = 'M' + n(x0) + ' ' + n(y0);
    for (var i = 0; i < parts; i += 1) {
      var wobble = (((seed + i * 7) % 5) - 2) * 0.8;
      var mid = (i + 0.5) / parts;
      var end = (i + 1) / parts;
      d += ' Q' + n(x0 + (x1 - x0) * mid + nx * wobble) + ' ' + n(y0 + (y1 - y0) * mid + ny * wobble) +
        ' ' + n(x0 + (x1 - x0) * end) + ' ' + n(y0 + (y1 - y0) * end);
    }
    return d;
  }

  /**
   * The ladder drawn for `count` names (one at least): { width, height, rails, rungs }, the paths
   * of its two rails, leaning in a touch, and of a rung above, between and below the names, each a
   * little aslant. The same seed draws the same ladder.
   */
  function drawing(count, seed) {
    var rows = Math.max(1, count);
    var height = rows * ROW + 2 * PAD;
    var s = Math.abs(seed || 0);
    var rails = [stroke(PAD + 2, 0, PAD, height, s), stroke(WIDTH - PAD - 2, 0, WIDTH - PAD, height, s + 3)];
    var steps = [];
    for (var i = 0; i <= rows; i += 1) {
      var y = PAD + i * ROW;
      var tilt = ((s + i) % 3) - 1;
      steps.push(stroke(PAD + 1, y + tilt, WIDTH - PAD - 1, y - tilt, s + i));
    }
    return { width: WIDTH, height: height, rails: rails, rungs: steps };
  }

  var WriteOnLadder = {
    MAX_RIVALS: MAX_RIVALS,
    WIDTH: WIDTH,
    ROW: ROW,
    PAD: PAD,
    rungs: rungs,
    create: create,
    move: move,
    full: full,
    addRival: addRival,
    removeRung: removeRung,
    drawing: drawing
  };

  root.WriteOnLadder = WriteOnLadder;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLadder;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
