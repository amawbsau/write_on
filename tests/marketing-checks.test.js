'use strict';

// Clear writing and marketing, slice CM3 (issue #42): feature or benefit, and you vs we. A
// sentence that states a spec or a feature (a figure with a unit, "it has", "it offers",
// "features", a building-performance term) and says nothing of what it means for the reader, in
// itself or the sentence either side, is asked "so what?". Tested with a Passivhaus consultant's
// kind of copy as well as general marketing: a spec sentence that already says what it means for
// the reader is left alone. The meter counts "you/your" against "we/our/us".
var test = require('node:test');
var assert = require('node:assert/strict');
var Marketing = require('../src/marketing-checks.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function words(text, options) {
  return Marketing.benefits(paras([text]), options).map(function (f) { return f.words; });
}

test('the lists have stable ids, labels and plain entries, in the phrase lists’ shape', function () {
  assert.deepEqual(Marketing.LISTS.map(function (l) { return l.id; }), ['feature', 'spec']);
  Marketing.LISTS.forEach(function (list) {
    assert.ok(list.label, list.id + ' has a label');
    assert.equal(typeof list.ask, 'function');
    assert.ok(list.entries[0].phrases.split('|').length >= 8, list.id + ' has entries');
  });
  assert.equal(Marketing.LISTS[0].ask('it has'), Marketing.question('it has'));
});

test('Passivhaus spec lines with no “so what” are asked what they let the reader do or feel', function () {
  assert.deepEqual(words('The house reaches 0.3 ACH airtightness.'), ['0.3 ACH']);
  assert.deepEqual(words('MVHR with 90% heat recovery.'), ['MVHR']);
  assert.deepEqual(words('Triple glazing, U-value 0.8 W/m²K, throughout.'), ['Triple glazing']);
  assert.deepEqual(words('Heating demand is 15 kWh/m²a.'), ['15 kWh/m²a']);
  var f = Marketing.benefits(paras(['The house reaches 0.3 ACH airtightness.']))[0];
  assert.deepEqual(f, {
    kind: 'benefit', blockId: 'p1', index: 18, words: '0.3 ACH',
    question: '“0.3 ACH”: so what does that let them do or feel?'
  });
});

test('one question a sentence, at its first spec or feature', function () {
  assert.deepEqual(words('MVHR with 90% heat recovery and triple glazing. Airtightness of 0.3 ACH.'), ['MVHR', 'Airtightness']);
});

test('a spec line that says what it means for the reader is left alone', function () {
  assert.deepEqual(words('The house reaches 0.3 ACH airtightness, so there are no draughts.'), []);
  assert.deepEqual(words('MVHR with 90% heat recovery brings in fresh air without opening windows.'), []);
  assert.deepEqual(words('Triple glazing, U-value 0.8 W/m²K, keeps you warm by the window.'), []);
  assert.deepEqual(words('With 15 kWh/m²a heating demand, your bills stay small.'), []);
  assert.deepEqual(words('An air source heat pump means you can heat the whole house for the cost of a kettle a day.'), []);
});

test('the benefit may be the sentence before or after, in the same paragraph', function () {
  assert.deepEqual(words('Triple glazing, U-value 0.8 W/m²K. You can sit by the window in January.'), []);
  assert.deepEqual(words('No draughts, ever. The house is tested to 0.3 ACH.'), []);
  assert.deepEqual(words('Triple glazing throughout. The walls are 300 mm thick. It is quiet inside.'), ['Triple glazing']);
  var two = Marketing.benefits(paras(['Triple glazing throughout.', 'It is quiet inside.']));
  assert.equal(two.length, 1, 'a benefit in another paragraph does not count');
});

test('general marketing features are asked too', function () {
  assert.deepEqual(words('It has a 24-hour helpline.'), ['It has']);
  assert.deepEqual(words('The package offers three site visits. Every unit comes with a remote.'), ['comes with']);
  assert.deepEqual(words('The new range features a steel frame.'), ['features']);
  assert.deepEqual(words('We bring 25 years of experience.'), ['years of experience']);
  assert.deepEqual(words('Turnover grew 20% last year.'), ['20%']);
  assert.deepEqual(words('Our design service offers you peace of mind.'), []);
  assert.deepEqual(words('Our fee for the feasibility study is £2,400 plus VAT.'), [], 'a price is not a feature (CM2 asks where a sum is from)');
});

test('everyday words that only look like features are left alone', function () {
  assert.deepEqual(words('It has been a busy year. It has to be right.'), []);
  assert.deepEqual(words('The key features are listed below. Its features vary.'), []);
  assert.deepEqual(words('Thank you for reading.'), []);
});

test('quotations are blanked out first when the app passes unquote', function () {
  var blank = function (t) { return t.replace(/“[^”]*”/g, function (q) { return q.replace(/[^\s]/g, ' '); }); };
  assert.deepEqual(words('She said “it has triple glazing” and smiled.', { unquote: blank }), []);
  assert.deepEqual(words('She said “it has triple glazing” and smiled.'), ['it has']);
});

test('nothing for nothing', function () {
  assert.deepEqual(Marketing.benefits(), []);
  assert.deepEqual(Marketing.benefits([]), []);
  assert.deepEqual(Marketing.benefits(paras([''])), []);
});

test('the meter counts you and your against we, our and us', function () {
  var counts = Marketing.youAndWe(paras([
    'We design homes. Our team listens to you, and your family.',
    'Tell us what you need. You’ll get our best. The US market is not us.'
  ]));
  assert.deepEqual(counts, { you: 4, we: 5 });
  assert.deepEqual(Marketing.youAndWe(), { you: 0, we: 0 });
  assert.deepEqual(Marketing.youAndWe(paras(['Yourself, yours and yourselves; ours, ourselves and we’re.'])), { you: 3, we: 3 });
});

test('the meter skips quotations when the app passes unquote', function () {
  var blank = function (t) { return t.replace(/“[^”]*”/g, ''); };
  assert.deepEqual(Marketing.youAndWe(paras(['She said “we love our work” to you.']), { unquote: blank }), { you: 1, we: 0 });
});

test('the meter reads its counts as a share and a plain verdict', function () {
  assert.deepEqual(Marketing.meter({ you: 0, we: 0 }), {
    you: 0, we: 0, youShare: 0, text: 'No “you” or “we” yet.'
  });
  assert.deepEqual(Marketing.meter({ you: 6, we: 2 }), {
    you: 6, we: 2, youShare: 0.75, text: 'Reader first: more “you” than “we”.'
  });
  assert.deepEqual(Marketing.meter({ you: 3, we: 3 }), {
    you: 3, we: 3, youShare: 0.5, text: 'Reader first: more “you” than “we”.'.replace('more “you” than “we”', 'as much “you” as “we”')
  });
  assert.deepEqual(Marketing.meter({ you: 1, we: 3 }), {
    you: 1, we: 3, youShare: 0.25, text: 'More “we” than “you”: could a “we” sentence turn round to the reader?'
  });
  assert.deepEqual(Marketing.meter(), { you: 0, we: 0, youShare: 0, text: 'No “you” or “we” yet.' });
});
