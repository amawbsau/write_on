'use strict';

// Margin notes, by hand (issue #42, slice CM7): the Lab's findings drawn as handwritten questions
// in the margin. This module decides, without the page: whether the ink shows, which mark each
// finding gets (a circle, a wavy underline, a crossing-out or a bracket for a whole paragraph), its
// question and the tag naming its idea's source, the tally line, where a phrase is among a
// paragraph's text nodes, how the notes stack in the margin, and the hand-drawn paths.
var test = require('node:test');
var assert = require('node:assert/strict');
var Notes = require('../src/margin-notes.js');

function finding(kind, extra) {
  return Object.assign({ lens: 'lab', kind: kind, blockId: 'b1', key: kind + '-b1', matches: ['best'], description: 'A description.' }, extra || {});
}

test('Tidy is the default; By hand only when chosen, and a known pen, else the red pen', function () {
  assert.equal(Notes.style(undefined), 'tidy');
  assert.equal(Notes.style('scribble'), 'tidy');
  assert.equal(Notes.style('hand'), 'hand');
  assert.deepEqual(Notes.PENS.map(function (p) { return p.id; }), ['red', 'blue', 'pencil']);
  assert.equal(Notes.pen('blue'), 'blue');
  assert.equal(Notes.pen('green'), 'red');
  assert.equal(Notes.pen(undefined), 'red');
});

test('the ink shows only in Review, set to By hand, with the draft’s checks on and not hidden with Esc', function () {
  var on = { review: true, style: 'hand', checksOn: true, hidden: false };
  assert.equal(Notes.shows(on), true);
  assert.equal(Notes.shows(Object.assign({}, on, { review: false })), false, 'not in Write, Edits or Skim');
  assert.equal(Notes.shows(Object.assign({}, on, { style: 'tidy' })), false, 'Tidy stays the default');
  assert.equal(Notes.shows(Object.assign({}, on, { checksOn: false })), false, 'nothing for a draft with the checks off');
  assert.equal(Notes.shows(Object.assign({}, on, { hidden: true })), false, 'Esc hides the ink');
});

test('each kind gets its mark: claims and vague words circled, cuts crossed out, paragraph findings bracketed, the rest underlined', function () {
  assert.equal(Notes.mark(finding('claim')), 'circle');
  assert.equal(Notes.mark(finding('greenClaim')), 'circle');
  assert.equal(Notes.mark(finding('vague')), 'circle');
  assert.equal(Notes.mark(finding('filler')), 'cross');
  assert.equal(Notes.mark(finding('swap')), 'cross');
  assert.equal(Notes.mark(finding('point')), 'bracket');
  assert.equal(Notes.mark(finding('ending')), 'bracket');
  assert.equal(Notes.mark(finding('longSentence')), 'bracket');
  assert.equal(Notes.mark(finding('abstract')), 'bracket');
  assert.equal(Notes.mark(finding('concrete')), 'bracket');
  assert.equal(Notes.mark(finding('firstSentence')), 'bracket');
  assert.equal(Notes.mark(finding('buzzword')), 'wavy');
  assert.equal(Notes.mark(finding('jargon')), 'wavy');
  assert.equal(Notes.mark(finding('benefit')), 'wavy');
  assert.equal(Notes.mark(finding('somethingNew')), 'wavy');
});

test('each note asks a short question in the margin’s voice, about the words it marks', function () {
  assert.equal(Notes.question(finding('claim')), '“best”? Says who? Prove it, or cut it.');
  assert.equal(Notes.question(finding('greenClaim', { matches: ['zero carbon'] })), '“zero carbon”: measured, modelled or hoped for?');
  assert.equal(Notes.question(finding('benefit')), 'So what? What does that let them do?');
  assert.equal(Notes.question(finding('jargon', { matches: ['MVHR'] })), '“MVHR”: will they know this word?');
  assert.equal(Notes.question(finding('compare', { matches: ['15 kWh/m²a'] })), '“15 kWh/m²a”: compared with what?');
  assert.equal(Notes.question(finding('vague', { matches: ['many'] })), '“many”? How many, exactly?');
  assert.equal(Notes.question(finding('point')), 'Where’s your point? Lead with it.');
  assert.equal(Notes.question(finding('ending')), 'How does it end? Give them the next step.');
  assert.equal(Notes.question(finding('longSentence', { wordCount: 41 })), '41 words. Two sentences?');
  assert.equal(Notes.question(finding('veryLongSentence', { wordCount: 60 })), '60 words. Two sentences?');
  assert.equal(Notes.question(finding('passive', { matches: ['was built'] })), '“was built”: who did it?');
  assert.equal(Notes.question(finding('filler', { matches: ['very', 'really'] })), 'Cut “very”, “really”?');
  assert.equal(Notes.question(finding('adverb', { matches: ['quickly'] })), '“quickly”: a stronger verb?');
  assert.equal(Notes.question(finding('buzzword', { matches: ['deliver'] })), '“deliver”: what do you mean, exactly?');
  assert.equal(Notes.question(finding('concrete')), 'An example, a number or a story?');
  assert.equal(Notes.question(finding('firstSentence', { wordCount: 22 })), '22 words to start. Shorter, to get the second read?');
  assert.equal(Notes.question(finding('rivalWord', { matches: ['certified'] })), '“certified”: a rival’s word. Which word is yours?');
  assert.equal(Notes.question(finding('slip', { questions: ['Its or it’s?'] })), 'Its or it’s?', 'else the finding’s own question');
  assert.equal(Notes.question(finding('consistency')), 'A description.', 'else its description');
  var long = finding('consistency', { description: 'word '.repeat(40).trim() });
  assert.ok(Notes.question(long).length <= 90, 'never more than a margin can hold');
  assert.ok(/…$/.test(Notes.question(long)));
});

test('each note has a tag naming the idea’s source', function () {
  assert.equal(Notes.source(finding('claim')), 'Hopkins');
  assert.equal(Notes.source(finding('greenClaim')), 'CMA Green Claims Code');
  assert.equal(Notes.source(finding('benefit')), 'Ogilvy');
  assert.equal(Notes.source(finding('vague')), 'Ogilvy');
  assert.equal(Notes.source(finding('ending')), 'Kahneman, peak-end');
  assert.equal(Notes.source(finding('compare')), 'Kahneman, anchoring');
  assert.equal(Notes.source(finding('point')), 'Minto, point first');
  assert.equal(Notes.source(finding('jargon')), 'Orwell');
  assert.equal(Notes.source(finding('passive')), 'Orwell');
  assert.equal(Notes.source(finding('longSentence')), 'Gowers, Plain Words', 'CM13: long sentences to Gowers');
  assert.equal(Notes.source(finding('veryLongSentence')), 'Gowers, Plain Words');
  assert.equal(Notes.source(finding('filler')), 'Strunk & White', 'filler: omit needless words');
  assert.equal(Notes.source(finding('buzzword', { lens: 'buzzwords' })), 'GOV.UK style guide');
  assert.equal(Notes.source(finding('concrete', { lens: 'stick' })), 'Heath, Made to Stick');
  assert.equal(Notes.source(finding('firstSentence', { lens: 'opening' })), 'Sugarman, the first sentence');
  assert.equal(Notes.source(finding('rivalWord', { lens: 'positioning' })), 'Ries & Trout, Exclusivity', 'issue #166, ML2');
  assert.equal(Notes.source(finding('swap', { lens: 'style', guideName: 'GOV.UK' })), 'GOV.UK', 'a style guide names itself');
  assert.equal(Notes.source(finding('slip', { lens: 'slips' })), 'Likely slips');
  assert.equal(Notes.source(finding('mystery', { lens: 'mystery' })), 'The Lab');
});

test('the notes are the findings in order, numbered, with mark, question and tag', function () {
  var list = Notes.notes([finding('claim'), finding('point', { blockId: 'b2', key: 'p' })]);
  assert.deepEqual(list.map(function (n) { return [n.n, n.key, n.blockId, n.mark, n.source]; }), [
    [1, 'claim-b1', 'b1', 'circle', 'Hopkins'],
    [2, 'p', 'b2', 'bracket', 'Minto, point first']
  ]);
  assert.equal(list[0].question, '“best”? Says who? Prove it, or cut it.');
  assert.deepEqual(list[0].phrases, ['best']);
  assert.ok(list[0].finding, 'the finding, for its tidy card');
  assert.deepEqual(Notes.notes(null), []);
  var ranked = [finding('vague', { paragraph: 3, key: 'v' }), finding('claim', { paragraph: 1, key: 'c' }), finding('point', { paragraph: 3, key: 'p' })];
  assert.deepEqual(Notes.notes(ranked).map(function (x) { return x.n + x.key; }), ['1c', '2v', '3p'], 'in the page’s order, as ranked within a paragraph');
});

test('the tally line counts what the notes ask, with you and we, and nothing when there is nothing', function () {
  var findings = [
    finding('claim', { lens: 'claims', matches: ['best', 'the only'] }),
    finding('vague', { lens: 'vague', matches: ['many'] }),
    finding('benefit', { lens: 'benefits', matches: ['it has'] }),
    finding('jargon', { lens: 'jargon', matches: ['MVHR', 'n50'] }),
    finding('compare', { lens: 'compare', matches: ['15 kWh'] }),
    finding('point', { lens: 'point' }),
    finding('ending', { lens: 'end' }),
    finding('passive', { lens: 'lab' }),
    finding('filler', { lens: 'lab' })
  ];
  assert.deepEqual(Notes.tally(findings, { you: 1, we: 3 }), [
    'you 1 · we 3. Flip it.',
    '2 claims to prove',
    '1 feature with no “so what”',
    '2 terms to explain',
    '1 figure to compare',
    '1 vague word',
    '1 point to lead with',
    '1 weak ending',
    '2 more from the Lab'
  ]);
  assert.deepEqual(Notes.tally([finding('point', { lens: 'point' })], { you: 4, we: 1 }), ['you 4 · we 1', '1 point to lead with']);
  assert.deepEqual(Notes.tally([], { you: 0, we: 0 }), []);
  assert.deepEqual(Notes.tally([finding('filler', { lens: 'lab' })]), ['1 more from the Lab']);
});

test('a phrase is found across a paragraph’s text nodes, ignoring case; a missing one is null', function () {
  assert.deepEqual(Notes.locate(['We have built the ', 'BEST', ' app.'], 'the best app'), {
    start: { node: 0, offset: 14 }, end: { node: 2, offset: 4 }
  });
  assert.deepEqual(Notes.locate(['Many writers'], 'many'), { start: { node: 0, offset: 0 }, end: { node: 0, offset: 4 } });
  assert.equal(Notes.locate(['Many writers'], 'few'), null);
  assert.equal(Notes.locate(['Many writers'], ''), null);
  assert.equal(Notes.locate([], 'many'), null);
});

test('the ink goes in the margin where there is room for it, else at the foot of the page', function () {
  assert.equal(Notes.placement(260), 'margin');
  assert.equal(Notes.placement(Notes.MARGIN_ROOM), 'margin');
  assert.equal(Notes.placement(Notes.MARGIN_ROOM - 1), 'foot');
  assert.equal(Notes.placement(-40), 'foot');
});

test('notes stack down the margin: each as near its words as it can be, none over another or the author’s own notes', function () {
  assert.deepEqual(Notes.stack([{ top: 10, height: 40 }, { top: 20, height: 30 }, { top: 200, height: 20 }], [], 8), [10, 58, 200]);
  assert.deepEqual(Notes.stack([{ top: 10, height: 40 }], [{ top: 30, bottom: 90 }], 8), [98], 'below the author’s note');
  assert.deepEqual(Notes.stack([{ top: 10, height: 10 }], [{ top: 100, bottom: 140 }, { top: 0, bottom: 5 }], 4), [10], 'clear of both');
  assert.deepEqual(Notes.stack([{ top: 0, height: 20 }], [{ top: 50, bottom: 60 }, { top: 10, bottom: 40 }], 4), [64], 'pushed past each in turn');
  assert.deepEqual(Notes.stack([], [], 8), []);
});

function numbers(d) {
  return (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
}

test('the hand-drawn marks are SVG paths around, under, through or beside the words', function () {
  var r = { left: 100, top: 50, right: 160, bottom: 70 };
  var circle = Notes.circle(r, 1);
  assert.ok(/^M/.test(circle));
  var xs = numbers(circle).filter(function (_, i) { return i % 2 === 0; });
  assert.ok(Math.min.apply(null, xs) < 100 && Math.max.apply(null, xs) > 160, 'a loop round the words');
  assert.notEqual(Notes.circle(r, 2), circle, 'each circle a little different');
  var wavy = Notes.wavy(r);
  assert.ok(/^M100 7\d/.test(wavy), 'starting under the words: ' + wavy);
  assert.ok(/Q/.test(wavy));
  var cross = Notes.cross(r, 1);
  var c = numbers(cross);
  assert.ok(c[0] <= 100 && c[2] >= 160 && c[1] > 50 && c[1] < 70, 'a line through the words: ' + cross);
  var bracket = Notes.bracket(r);
  assert.ok(Math.max.apply(null, numbers(bracket).filter(function (_, i) { return i % 2 === 0; })) < 100, 'left of the paragraph: ' + bracket);
});

test('an arrow runs from the note to its words and ends in a head pointing at them', function () {
  var d = Notes.arrow({ x: 400, y: 100 }, { x: 160, y: 60 });
  assert.ok(/^M400 100 C/.test(d), d);
  assert.ok(d.indexOf('160 60') !== -1, 'it reaches the words');
  assert.equal((d.match(/M/g) || []).length, 3, 'a curve and the head’s two strokes');
  var flat = Notes.arrow({ x: 0, y: 0 }, { x: 0, y: 0 });
  assert.ok(/^M0 0/.test(flat));
});

// Slice U9 (the owner's decision, 13 December): no note under the Lab. The room beside the page
// ends at the left of an open panel along the window's right edge; a panel elsewhere (the drafts
// on the left) or a hidden one (no width) leaves it at the window's edge.
test('the room beside the page ends at an open panel on the window’s right, not under it', function () {
  assert.equal(Notes.room(790, 1180, []), 390, 'nothing open: up to the window’s edge');
  assert.equal(Notes.room(790, 1180, [{ left: 840, right: 1180, width: 340 }]), 50, 'the Lab beside the page');
  assert.equal(Notes.room(900, 1180, [{ left: 900, right: 1180, width: 280 }]), 0, 'a panel over the margin leaves none');
  assert.equal(Notes.room(853, 1366, [{ left: 1086, right: 1366, width: 280 }]), 233);
  assert.ok(Notes.room(900, 1180, [{ left: 830, right: 1180, width: 350 }]) < 0, 'a panel over the page leaves less than none');
  assert.equal(Notes.room(790, 1180, [{ left: 0, right: 300, width: 300 }]), 390, 'the drafts on the left take nothing');
  assert.equal(Notes.room(790, 1180, [{ left: 0, right: 0, width: 0 }]), 390, 'a hidden panel takes nothing');
  assert.equal(Notes.room(790, 1180, [{ left: 900, right: 1179.5, width: 279.5 }]), 110, 'a panel ending a fraction short of the edge still counts');
  assert.equal(Notes.room(790, 1180), 390, 'no panels given');
});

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
    var d = Notes.circle(r, seed);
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
  assert.notEqual(Notes.circle(r, 2), Notes.circle(r, 1), 'each a little different');
});

// 3C and 4A: a paragraph's bracket is a gently wavy rule, leaning a touch, with no hooks, never right of x.
test('a paragraph’s bracket is a wavy vertical rule down its height, with no hooks, never right of the x it is given', function () {
  var r = { left: 100, top: 40, right: 600, bottom: 140 };
  var d = Notes.rule(r, 60, 3);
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
  assert.notEqual(Notes.rule(r, 60, 4), d, 'each a little different');
  var short = Notes.rule({ top: 10, bottom: 20 }, 5, 1);
  assert.ok(/^MQQ+$/.test(commands(short)), 'a short paragraph still gets a wave');
});

// 5A: the number's oval is sized to its figures, at least 3 px clear of them all round.
test('a number’s oval is a smooth loop sized to its figures, at least 3 px clear of them, wider for two', function () {
  var one = Notes.oval({ width: 8, height: 11 }, 1);
  var two = Notes.oval({ width: 16, height: 11 }, 2);
  assert.ok(two.width > one.width, 'wider for 10 and above');
  [[one, 8], [two, 16]].forEach(function (pair) {
    var o = pair[0];
    var w = pair[1];
    assert.ok(/^MC+$/.test(commands(o.d)), 'one smooth stroke');
    var box = { left: (o.width - w) / 2, right: (o.width + w) / 2, top: (o.height - 11) / 2, bottom: (o.height + 11) / 2 };
    var pts = sampled(o.d);
    pts.forEach(function (p) {
      var dx = Math.max(box.left - p.x, 0, p.x - box.right);
      var dy = Math.max(box.top - p.y, 0, p.y - box.bottom);
      assert.ok(Math.hypot(dx, dy) >= 3, 'clear of the figures: ' + JSON.stringify(p));
    });
    pts.forEach(function (p) {
      assert.ok(p.x >= 0 && p.x <= o.width && p.y >= 0 && p.y <= o.height, 'inside its box');
    });
  });
  var none = Notes.oval({ width: 0, height: 0 }, 1);
  assert.ok(none.width > 6 && none.height > 6, 'unmeasured, still a small ring');
  assert.ok(Notes.FIGURE_HEIGHT > 0.5 && Notes.FIGURE_HEIGHT < 1, 'figures stand under an em tall');
});
