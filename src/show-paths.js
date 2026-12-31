/*
 * Write_On Show me's hand-drawn paths
 * The loop Show me draws round each occurrence of the words and the wavy rule down their lines
 * (slices CM7b and U18), as SVG path data. Pure: rects in, a path out. src/lab-findings-ui.js draws.
 */
(function (root) {
  'use strict';

  function n(v) {
    return String(Math.round(v * 10) / 10);
  }

  function pt(x, y) {
    return n(x) + ' ' + n(y);
  }

  /** One quarter-turn or less of a loop, as a cubic curve: from angle a0 at radius f0 to a1 at f1. */
  function arc(o, a0, a1, f0, f1) {
    var k = (4 / 3) * Math.tan((a1 - a0) / 4);
    var at = function (a, f) { return { x: o.cx + Math.cos(a) * o.rx * f, y: o.cy + Math.sin(a) * o.ry * f }; };
    var p0 = at(a0, f0);
    var p1 = at(a1, f1);
    return ' C' + pt(p0.x - k * f0 * o.rx * Math.sin(a0), p0.y + k * f0 * o.ry * Math.cos(a0)) + ' ' +
      pt(p1.x + k * f1 * o.rx * Math.sin(a1), p1.y - k * f1 * o.ry * Math.cos(a1)) + ' ' + pt(p1.x, p1.y);
  }

  /** The pen's loop (CM7b, 6C): one smooth stroke a little more than once round, opening out so its end overlaps its start. */
  function loop(o, start) {
    var sweep = Math.PI * 2 + OVERLAP;
    var parts = Math.ceil(sweep / (Math.PI / 2));
    var f = function (i) { return 1 + GROW * i / parts; };
    var d = 'M' + pt(o.cx + Math.cos(start) * o.rx, o.cy + Math.sin(start) * o.ry);
    for (var i = 0; i < parts; i += 1) {
      d += arc(o, start + sweep * i / parts, start + sweep * (i + 1) / parts, f(i), f(i + 1));
    }
    return d;
  }

  /** How far past its start the pen runs, in radians, and how far the loop opens out by its end. */
  var OVERLAP = 0.5;
  var GROW = 0.06;

  /** A loop round the words, as wide as their line and a little more, each a little different by its seed. */
  function circle(r, seed) {
    return loop({
      cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2,
      rx: (r.right - r.left) / 2 + 7, ry: (r.bottom - r.top) / 2 + 4
    }, 2.6 + (seed % 5) * 0.35);
  }

  /** How far a paragraph's rule wobbles either side of its line, in px. */
  var WOBBLE = 1.2;

  /**
   * A paragraph's bracket in the review ink (CM7b, 3C and 4A), and Show me's (U18): a gently
   * wavy rule down its height, leaning a touch, with no hooks, never right of x (8 px left of the
   * gutter's contents).
   */
  function rule(r, x, seed) {
    var lean = 2 + (seed % 2);
    var parts = Math.max(2, Math.round((r.bottom - r.top) / 16));
    var side = seed % 2 ? 1 : -1;
    var line = function (t) { return x - 2 * WOBBLE - lean * (1 - t); };
    var d = 'M' + pt(line(0), r.top);
    for (var i = 0; i < parts; i += 1, side = -side) {
      var mid = (i + 0.5) / parts;
      d += ' Q' + pt(line(mid) + side * 2 * WOBBLE, r.top + (r.bottom - r.top) * mid) + ' ' +
        pt(line((i + 1) / parts), r.top + (r.bottom - r.top) * (i + 1) / parts);
    }
    return d;
  }

  var WriteOnShowPaths = {
    GROW: GROW,
    pt: pt,
    loop: loop,
    circle: circle,
    rule: rule
  };

  root.WriteOnShowPaths = WriteOnShowPaths;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnShowPaths;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
