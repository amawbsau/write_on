'use strict';

// Things to verify (writing help item 11, issue #22, WH11), and whether a line makes a claim, which
// marks a take in the headline workshop (issue #42, CM9). The claim cards these lists were first
// written for (CM2) are cut (docs/CUT.md); the ticks they shared, meta.backedClaims, stay.
var test = require('node:test');
var assert = require('node:assert/strict');
var Claims = require('../src/claims.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

test('a superlative or an absolute is a claim', function () {
  ['We are the best Passivhaus designers in Wales.', 'the only ones with a result', 'A guaranteed result', 'world-class', 'market-leading',
    'unbeatable', 'Our homes are the most comfortable you will find.', 'Best wishes, and the best-in-class team.'].forEach(function (text) {
    assert.equal(Claims.boasts(text), true, text);
  });
});

test('an environmental or a certification claim is one too', function () {
  ['A zero carbon home', 'net-zero', 'carbon neutral', 'eco-friendly', 'sustainable', 'no heating bills', 'energy-free comfort', 'Eco homes', 'green homes',
    'net zero carbon', 'Powered by 100% renewable energy.', 'A Passivhaus-certified school', 'built to Passivhaus standard',
    'a certified Passivhaus home'].forEach(function (text) {
    assert.equal(Claims.boasts(text), true, text);
  });
});

test('everyday words that only look like claims, a figure and nothing at all are not claims', function () {
  ['The leading edge of the slab, leading to the wall. Do your best work.', 'Our sustainability consultant reviewed the green roof and green wall drawings in 2024.',
    'Bills cut by 90%', ''].forEach(function (text) {
    assert.equal(Claims.boasts(text), false, text);
  });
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

// Writing help item 11 (issue #22, WH11): things to verify. Numbers, dates, names, quotations and
// absolutes, each listed once with the paragraphs it is in, ticked as checked in the draft's
// backed claims.
var Quotes = require('../src/quotes.js');
var Spell = require('../src/spellcheck.js');

function verify(texts) {
  return Claims.toVerify(paras(texts), { unquote: Quotes.withoutQuotes, quotedRanges: Quotes.quotedRanges, isWord: Spell.isKnownWord });
}

function listed(texts) {
  return verify(texts).map(function (i) { return i.kind + ': ' + i.words; });
}

test('things to verify: numbers, dates, names, quotations and absolutes, in the order they come', function () {
  assert.deepEqual(listed([
    'On 12 December 2026 Jane Smith told the Bank of England that “rates will fall”, the best news in 30 years.',
    'It cost £1,200 and cut bills by 90%.'
  ]), [
    'date: 12 December 2026',
    'name: Jane Smith',
    'name: Bank of England',
    'quotation: “rates will fall”',
    'absolute: the best',
    'number: 30',
    'number: £1,200',
    'number: 90%'
  ]);
});

test('dates: day month year, month day year, month and year, numeric dates and years after a preposition', function () {
  assert.deepEqual(listed(['They met on 3rd May, wed on June 4, 2019, moved in March 2020 and left on 2021-06-30.']),
    ['date: 3rd May', 'date: June 4, 2019', 'date: March 2020', 'date: 2021-06-30']);
  assert.deepEqual(listed(['Built in 1984, rebuilt since 2010, a house of the 1990s, signed 14/02/2023.']),
    ['date: 1984', 'date: 2010', 'date: 1990s', 'date: 14/02/2023']);
  assert.deepEqual(listed(['You may go in May.']), [], 'a month alone is no date, and "may" no name');
});

test('numbers: figures with units, money, plain numbers of two figures or more; a single figure alone is not asked', function () {
  assert.deepEqual(listed(['We saw 2 cats, 14 dogs, 3.5 million people, $40 and 0.3 ACH.']),
    ['number: 14', 'number: 3.5 million', 'number: $40', 'number: 0.3 ACH']);
  assert.deepEqual(listed(['It cost £1,200, then 1,500, then 20,000 kWh, then 1,23.']),
    ['number: £1,200', 'number: 1,500', 'number: 20,000 kWh', 'number: 23'], 'a comma after a number is no part of it');
  assert.deepEqual(listed(['Airtightness of 0.3 ACH, a demand of 12 kWh/m²a, walls of 0.10 W/m²K, 2.5 tCO2e saved and 40 per cent less.']),
    ['name: Airtightness', 'number: 0.3 ACH', 'number: 12 kWh/m²a', 'number: 0.10 W/m²K', 'number: 2.5 tCO2e', 'number: 40 per cent']);
  assert.deepEqual(listed(['The park cost £4.2 million, the pond £30k and the path £2m.']),
    ['number: £4.2 million', 'number: £30k', 'number: £2m']);
});

test('names: runs of capitals; a sentence’s first word only when it is no everyday word', function () {
  assert.deepEqual(listed(['The report was late. Then Wales voted. Mary Jones wrote to NASA and Ellen’s editor.']),
    ['name: Wales', 'name: Mary Jones', 'name: NASA', 'name: Ellen']);
  assert.deepEqual(listed(['In London I’m sure I said so in December. Note: Ask Tom.']), ['name: London', 'name: Tom']);
  assert.deepEqual(listed(['Paris is lovely.']), ['name: Paris']);
  assert.deepEqual(listed(['Later I met Dr Rhys ap Gwyn.']), ['name: Dr Rhys ap Gwyn']);
  assert.deepEqual(listed(['- Also the Windows’ menus, then press Ctrl and G.']), ['name: Windows', 'name: Ctrl'],
    'after a bullet, a sentence starts; a single capital is no name, nor a closing apostrophe part of one');
  assert.deepEqual(Claims.toVerify(paras(['Paris is lovely, said Anna.'])).map(function (i) { return i.words; }), ['Anna'],
    'without a word list, a sentence’s first word is taken as an everyday one');
});

test('quotations are listed whole; the words inside them are not asked again', function () {
  assert.deepEqual(listed(['She said “the only way is 100% up, Tom” and left.']), ['quotation: “the only way is 100% up, Tom”']);
});

test('each thing once, with every paragraph it is in, and its key', function () {
  var items = verify(['Ask Jane Smith.', 'No, ask Jane Smith again.', 'Not Ann.']);
  var jane = items.filter(function (i) { return i.words === 'Jane Smith'; })[0];
  assert.deepEqual(jane.blockIds, ['p1', 'p2']);
  assert.equal(jane.blockId, 'p1');
  assert.equal(jane.count, 2);
  assert.equal(jane.key, 'name:jane smith');
  assert.deepEqual(verify([]), []);
  assert.deepEqual(Claims.toVerify(paras(['Ask “Jane Smith”.'])).map(function (i) { return i.words; }), ['Jane Smith'],
    'without options, nothing is quoted');
});

test('the list ticked from the draft’s backed claims, with how many are checked', function () {
  var items = verify(['On 12 December 2026 Jane Smith said it was the best.']);
  var list = Claims.verifyList(items, ['jane smith', 'THE BEST', 'something else']);
  assert.deepEqual(list.items.map(function (i) { return i.checked; }), [false, true, true]);
  assert.equal(list.checked, 2);
  assert.equal(list.total, 3);
  assert.equal(Claims.verifyList(items, undefined).checked, 0);
  assert.equal(Claims.verifySummary(list), '2 of 3 checked');
  assert.equal(Claims.verifySummary(Claims.verifyList([], [])), 'Nothing to verify in this draft: no numbers, dates, names, quotations or absolutes.');
});

test('a long quotation is ticked by its first words, as the backed claims keep them', function () {
  var quote = '“' + new Array(30).join('word ') + 'end”';
  var items = verify(['He wrote ' + quote + ' then.']);
  var stored = Claims.withBacked([], items[0].words);
  assert.equal(Claims.verifyList(items, stored).items[0].checked, true);
  assert.equal(Claims.verifyList(items, Claims.withoutBacked(stored, items[0].words)).checked, 0);
});

test('each kind has a label for the list', function () {
  assert.deepEqual(Object.keys(Claims.VERIFY_KINDS), ['number', 'date', 'name', 'quotation', 'absolute']);
  assert.equal(Claims.VERIFY_KINDS.date, 'Date');
});
