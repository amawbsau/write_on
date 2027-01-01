'use strict';

// Show me's hand-drawn paths (slices CM7b and U18): the loop round each occurrence of the words and
// the wavy rule down their lines, as SVG path data.
var test = require('node:test');
var assert = require('node:assert/strict');
var Paths = require('../src/show-paths.js');

function numbers(d) {
  return (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
}

// Slice CM7b (the owner's fixes of 15 December 2026). The path's points: [command, x, y, ...].
function commands(d) {
  return (d.match(/[A-Z]/g) || []).join('');
}

function onCurve(d) {
  return d.split(/(?=[MCLQ])/).map(function (seg) {
    var v = numbers(seg);
    return { x: v[v.length - 2], y: v[v.length - 1] };
  });
}

/** Points along a path of M and C, sampled down each curve. */
function sampled(d) {
  var out = [];
  var at = null;
  d.split(/(?=[MC])/).forEach(function (seg) {
    var v = numbers(seg);
    if (seg[0] === 'M') { at = { x: v[0], y: v[1] }; out.push(at); return; }
    for (var t = 0.1; t <= 1.001; t += 0.1) {
      var u = 1 - t;
      out.push({
        x: u * u * u * at.x + 3 * u * u * t * v[0] + 3 * u * t * t * v[2] + t * t * t * v[4],
        y: u * u * u * at.y + 3 * u * u * t * v[1] + 3 * u * t * t * v[3] + t * t * t * v[5]
      });
    }
    at = { x: v[4], y: v[5] };
  });
  return out;
}

// 6C: as wide as now, but one smooth stroke, with a small overlap where the pen meets its start.
test('a circle is one smooth stroke round the words, as wide as before, its end running a little past its start', function () {
  var r = { left: 100, top: 50, right: 160, bottom: 70 };
  [1, 2, 7].forEach(function (seed) {
    var d = Paths.circle(r, seed);
    assert.ok(/^MC+$/.test(commands(d)), 'curves only, no corners: ' + commands(d));
    var pts = sampled(d);
    var xs = pts.map(function (p) { return p.x; });
    var ys = pts.map(function (p) { return p.y; });
    assert.ok(Math.min.apply(null, xs) <= 93.5 && Math.max.apply(null, xs) >= 166.5, 'as wide as before: 7 px past each end');
    assert.ok(Math.min.apply(null, xs) >= 88 && Math.max.apply(null, xs) <= 172, 'and no wider than the wobble was');
    assert.ok(Math.min.apply(null, ys) <= 47 && Math.max.apply(null, ys) >= 73, 'round the line');
    var a = pts[0];
    var b = pts[pts.length - 1];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 2 && Math.hypot(a.x - b.x, a.y - b.y) < 30, 'the end overlaps the start, not on it: ' + JSON.stringify([a, b]));
  });
  assert.notEqual(Paths.circle(r, 2), Paths.circle(r, 1), 'each a little different');
});

// 3C and 4A: a paragraph's bracket is a gently wavy rule, leaning a touch, with no hooks, never right of x.
test('a paragraph’s bracket is a wavy vertical rule down its height, with no hooks, never right of the x it is given', function () {
  var r = { left: 100, top: 40, right: 600, bottom: 140 };
  var d = Paths.rule(r, 60, 3);
  assert.ok(/^MQ+$/.test(commands(d)), 'one wavy stroke: ' + commands(d));
  var v = numbers(d);
  var xs = v.filter(function (_, i) { return i % 2 === 0; });
  var ys = v.filter(function (_, i) { return i % 2 === 1; });
  assert.ok(Math.max.apply(null, xs) <= 60, 'never right of x: ' + d);
  assert.ok(Math.min.apply(null, xs) >= 52, 'a gentle wobble, not a hook: ' + d);
  assert.equal(ys[0], 40);
  assert.equal(ys[ys.length - 1], 140);
  var ends = onCurve(d);
  assert.ok(ends.every(function (p, i) { return i === 0 || p.y > ends[i - 1].y; }), 'straight down');
  assert.notEqual(ends[0].x, ends[ends.length - 1].x, 'a touch of lean');
  assert.ok(new Set(ends.map(function (p) { return p.x; })).size > 1);
  assert.notEqual(Paths.rule(r, 60, 4), d, 'each a little different');
  var short = Paths.rule({ top: 10, bottom: 20 }, 5, 1);
  assert.ok(/^MQQ+$/.test(commands(short)), 'a short paragraph still gets a wave');
});
