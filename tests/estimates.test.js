'use strict';

// The estimate pad (issue #147, slice TS2, option N6; after Fermi and Hubbard): a fenced
// ```estimate block in the draft, one part per line with a low and a high figure and where it
// came from. The app multiplies through, shows the range and names the part the answer is most
// sensitive to. Nothing new is stored: the lines are the draft's own text.
var test = require('node:test');
var assert = require('node:assert/strict');
var Estimates = require('../src/estimates.js');

var PAD = [
  'Housing associations in Wales: 30 to 40 · NHF list',
  '× stock surveys a year: 1 to 3 (their annual reports)',
  '× share we could win: 5% to 15%',
  '× fee: £8k to £20k · our last ten fees',
  '= £12k to £360k a year'
].join('\n');

test('a part is read: its label, low and high figures, the operator and its source', function () {
  var r = Estimates.read(PAD);
  assert.deepEqual(r.parts.map(function (p) { return p.label; }),
    ['Housing associations in Wales', 'stock surveys a year', 'share we could win', 'fee']);
  assert.deepEqual(r.parts[2], { label: 'share we could win', op: '×', low: 0.05, high: 0.15, unit: '%', source: '' });
  assert.deepEqual(r.parts[3], { label: 'fee', op: '×', low: 8000, high: 20000, unit: '£', source: 'our last ten fees' });
  assert.equal(r.parts[1].source, 'their annual reports');
  assert.deepEqual(r.errors, [], 'the author’s own "=" line is skipped');
});

test('the pad multiplies through and shows the range', function () {
  var r = Estimates.read(PAD);
  assert.equal(r.low, 12000);
  assert.equal(r.high, 360000);
  assert.equal(r.unit, '£');
  assert.equal(Estimates.rangeText(r), '£12k to £360k');
});

test('the part the answer is most sensitive to: the widest high over low', function () {
  var r = Estimates.read(PAD);
  assert.equal(r.widest, 'share we could win');
  assert.deepEqual(r.unsourced, ['share we could win']);
  assert.deepEqual(Estimates.questions(r), [
    'Widest part: share we could win. What would narrow it?',
    'Where did this come from: share we could win?'
  ]);
});

test('divides, single figures, other separators, words and numbers with commas and decimals', function () {
  var r = Estimates.read('Annual heat loss: 12,000 – 18,000 kWh\n÷ floor area: 100-150\nx price per kWh: 0.25 to 0.3');
  assert.deepEqual(r.parts.map(function (p) { return p.op; }), ['×', '÷', '×']);
  assert.equal(r.parts[0].source, 'kWh', 'words after the range are its note');
  assert.equal(r.low, 12000 / 150 * 0.25);
  assert.equal(r.high, 18000 / 100 * 0.3);
  assert.equal(Estimates.rangeText(r), '20 to 54');
  var one = Estimates.read('Cost: $2.5m\n* years: 3 to 2');
  assert.deepEqual([one.parts[0].low, one.parts[0].high], [2500000, 2500000]);
  assert.deepEqual([one.parts[1].low, one.parts[1].high], [2, 3], 'a range written backwards is turned round');
  assert.equal(Estimates.rangeText(one), '$5m to $7.5m');
  assert.equal(Estimates.rangeText(Estimates.read('A: 1bn to 2bn\n× B: 0.001 to 0.002')), '1m to 4m');
  assert.equal(Estimates.rangeText(Estimates.read('A: 2bn to 3bn')), '2bn to 3bn');
  assert.equal(Estimates.rangeText(Estimates.read('A: 0.02 to 0.5')), '0.02 to 0.5');
  assert.equal(Estimates.read('Floor area: 50 to 80 m2').parts[0].high, 80, 'm2 is a unit, not millions');
});

test('a zero low figure is the widest part; one part alone names none', function () {
  assert.equal(Estimates.read('A: 0 to 4\n× B: 1 to 3').widest, 'A');
  var lone = Estimates.read('Only: 5 to 5 · known');
  assert.equal(lone.widest, '');
  assert.deepEqual(Estimates.questions(lone), []);
});

test('a line it can’t read is reported by number, and an empty pad has no range', function () {
  var r = Estimates.read('Visitors: lots\n\n× rate: 2 to 3\nno colon here');
  assert.deepEqual(r.errors, [{ line: 1, text: 'Visitors: lots' }, { line: 4, text: 'no colon here' }]);
  assert.equal(r.parts.length, 1);
  assert.equal(Estimates.rangeText(Estimates.read('')), '');
  assert.equal(Estimates.read(null).parts.length, 0);
  assert.deepEqual(Estimates.questions(r), ['Line 1 isn’t a part yet: write it as “label: low to high · source”.',
    'Line 4 isn’t a part yet: write it as “label: low to high · source”.', 'Where did this come from: rate?']);
});

test('the pads in a draft: its ```estimate blocks, each read', function () {
  var blocks = [
    { id: 'b1', type: 'p', text: 'Intro' },
    { id: 'b2', type: 'code', lang: 'estimate', text: 'A: 1 to 2' },
    { id: 'b3', type: 'code', lang: 'js', text: 'var a = 1;' }
  ];
  var pads = Estimates.pads(blocks);
  assert.equal(pads.length, 1);
  assert.equal(pads[0].blockId, 'b2');
  assert.equal(Estimates.rangeText(pads[0].estimate), '1 to 2');
  assert.deepEqual(Estimates.pads(null), []);
});

test('the pad offered to insert reads cleanly', function () {
  assert.equal(Estimates.LANG, 'estimate');
  var r = Estimates.read(Estimates.TEMPLATE);
  assert.deepEqual(r.errors, []);
  assert.ok(r.parts.length >= 3);
});
