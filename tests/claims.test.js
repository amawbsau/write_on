'use strict';

// Clear writing and marketing, slice CM2 (issue #42): claims that need proof. Superlatives and
// absolutes, figures with no source beside them, and green claims (environmental and
// certification claims, tested with a Passivhaus consultant's kind of copy), each asked as a
// question at the words. A claim the author ticks as backed is asked no more in that draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var Claims = require('../src/claims.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function found(text, options) {
  return Claims.find(paras([text]), options);
}

function words(text, options) {
  return found(text, options).map(function (f) { return f.words; });
}

test('the lists have stable ids, labels and plain entries, matched by the phrase lists’ matcher', function () {
  assert.deepEqual(Claims.LISTS.map(function (l) { return l.id; }), ['absolute', 'green', 'certified']);
  Claims.LISTS.forEach(function (list) {
    assert.ok(list.label, list.id + ' has a label');
    assert.equal(typeof list.ask, 'function');
    assert.ok(list.entries[0].phrases.split('|').length >= 8, list.id + ' has entries');
  });
});

test('superlatives and absolutes are asked for their measure', function () {
  assert.deepEqual(words('We are the best Passivhaus designers in Wales, and the only ones with a guaranteed result.'),
    ['the best', 'the only', 'guaranteed']);
  assert.deepEqual(words('A world-class, market-leading, unbeatable team.'), ['world-class', 'market-leading', 'unbeatable']);
  var f = found('Our homes are the most comfortable you will find.')[0];
  assert.equal(f.kind, 'absolute');
  assert.equal(f.green, false);
  assert.equal(f.words, 'most comfortable');
  assert.equal(f.question, '“most comfortable”: by what measure, against whom, and can you show it?');
  assert.equal(f.note, undefined, 'only green claims carry the note');
});

test('everyday words that only look like claims are left alone', function () {
  assert.deepEqual(words('The leading edge of the slab, leading to the wall. Do your best work.'), []);
  assert.deepEqual(words('Our sustainability consultant reviewed the green roof and green wall drawings in 2024.'), []);
  assert.deepEqual(words('Best wishes, and the best-in-class team.'), ['best-in-class']);
});

test('environmental claims ask measured, modelled or hoped for, and whether the whole life counts', function () {
  assert.deepEqual(words('A zero carbon home that is net-zero, carbon neutral, eco-friendly and sustainable, with no heating bills and energy-free comfort.'),
    ['zero carbon', 'net-zero', 'carbon neutral', 'eco-friendly', 'sustainable', 'no heating bills', 'energy-free']);
  assert.deepEqual(words('Eco homes, green homes, net zero carbon.'), ['Eco', 'green', 'net zero carbon']);
  var f = found('A zero carbon home.')[0];
  assert.equal(f.kind, 'green');
  assert.equal(f.green, true);
  assert.equal(f.question, '“zero carbon”: measured, modelled (in PHPP, say) or hoped for? Does it count the whole life: materials and building as well as running?');
  assert.equal(f.note, Claims.GREEN_NOTE);
});

test('the green note names the Green Claims Code and the ASA in one line, with no link', function () {
  assert.match(Claims.GREEN_NOTE, /CMA’s Green Claims Code/);
  assert.match(Claims.GREEN_NOTE, /ASA/);
  assert.doesNotMatch(Claims.GREEN_NOTE, /https?:|www\.|\.gov|\.org/);
  assert.doesNotMatch(Claims.GREEN_NOTE, /\n/);
});

test('certification claims ask who certified which building', function () {
  assert.deepEqual(words('A Passivhaus-certified school, built to Passivhaus standard, and a certified Passivhaus home.'),
    ['Passivhaus-certified', 'built to Passivhaus', 'certified Passivhaus']);
  var f = found('It is Passivhaus certified.')[0];
  assert.equal(f.kind, 'certified');
  assert.equal(f.green, true);
  assert.equal(f.question, '“Passivhaus certified”: certified, by whom and for which building? Or designed to the standard but not certified?');
  assert.equal(f.note, Claims.GREEN_NOTE);
});

test('a figure with no source in its sentence is asked where it is from', function () {
  assert.deepEqual(words('Airtightness of 0.3 ACH. Heating demand of 12 kWh/m²a. Bills cut by 90%. Save £1,200 a year.'),
    ['0.3 ACH', '12 kWh/m²a', '90%', '£1,200']);
  assert.deepEqual(words('U-values of 0.10 W/m²K, 2.5 tCO2e saved, 40 per cent less.'), ['0.10 W/m²K', '2.5 tCO2e', '40 per cent']);
  var f = found('Bills cut by 90%.')[0];
  assert.equal(f.kind, 'figure');
  assert.equal(f.green, false);
  assert.equal(f.question, '“90%”: where is it from: measured, modelled (in PHPP, say) or hoped for? Say so beside it.');
});

test('a figure with its source in the same sentence, or a bare number, is not asked', function () {
  assert.deepEqual(words('The blower door test measured 0.3 ACH at 50 Pa.'), []);
  assert.deepEqual(words('PHPP gives a heating demand of 12 kWh/m²a.'), []);
  assert.deepEqual(words('Space heating was 14 kWh/m²a, according to the monitoring data.'), []);
  assert.deepEqual(words('Bills fell by 60% (2024).'), []);
  assert.deepEqual(words('Bills fell by 60% [1].'), []);
  assert.deepEqual(words('We built 12 homes in 2024 on 3 sites.'), [], 'numbers with no unit are not claims');
  assert.deepEqual(words('Modelled at 15 kWh/m²a. We expect 50% savings.'), ['50%'], 'a source covers its own sentence only');
});

test('a figure inside a claim phrase is asked once, as the claim', function () {
  assert.deepEqual(words('Powered by 100% renewable energy.'), ['100% renewable']);
});

test('findings come in the page’s order, per paragraph, and quotations can be blanked out', function () {
  var out = Claims.find(paras(['The best team.', 'A zero carbon home saving 50%.']));
  assert.deepEqual(out.map(function (f) { return [f.blockId, f.words]; }), [['p1', 'The best'], ['p2', 'zero carbon'], ['p2', '50%']]);
  var blank = function (t) { return t.replace(/“[^”]*”/g, function (q) { return new Array(q.length + 1).join(' '); }); };
  assert.deepEqual(words('Our client said “the best home we have lived in”.', { unquote: blank }), []);
  assert.deepEqual(Claims.find(), []);
});

test('a claim ticked as backed is not asked again, whatever its case or apostrophes', function () {
  var text = 'The best, zero carbon, 0.3 ACH.';
  assert.deepEqual(words(text, { backed: ['the best', 'Zero Carbon'] }), ['0.3 ACH']);
  assert.deepEqual(words(text, { backed: 'not a list' }), ['The best', 'zero carbon', '0.3 ACH']);
});

test('the backed list is kept plain: folded, trimmed, unique, cut to length and count', function () {
  assert.deepEqual(Claims.backed(['  Zero   Carbon ', 'zero carbon', 'It’s the best', 7, '', null]), ['zero carbon', 'it\'s the best', '7']);
  assert.deepEqual(Claims.backed('nope'), []);
  assert.equal(Claims.backed([new Array(200).join('a')])[0].length, Claims.MAX_LENGTH);
  var many = [];
  for (var i = 0; i < Claims.MAX_BACKED + 20; i += 1) many.push('claim ' + i);
  assert.equal(Claims.backed(many).length, Claims.MAX_BACKED);
});

test('ticking adds a claim and unticking takes it away, each giving a new list', function () {
  var list = ['the best'];
  var more = Claims.withBacked(list, 'Zero carbon');
  assert.deepEqual(more, ['the best', 'zero carbon']);
  assert.deepEqual(list, ['the best'], 'the old list is unchanged');
  assert.deepEqual(Claims.withBacked(more, 'ZERO CARBON'), more, 'once each');
  assert.deepEqual(Claims.withoutBacked(more, 'The Best'), ['zero carbon']);
  assert.deepEqual(Claims.withoutBacked(undefined, 'x'), []);
});

test('figures lists every figure in a text, sourced or not, for the feature-or-benefit check (CM3)', function () {
  assert.deepEqual(Claims.figures('Measured at 0.3 ACH, with bills cut by 90% and £1,200 saved.'),
    [{ index: 12, words: '0.3 ACH' }, { index: 39, words: '90%' }, { index: 47, words: '£1,200' }]);
  assert.deepEqual(Claims.figures(''), []);
});
