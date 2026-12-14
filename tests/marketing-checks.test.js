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

// "Compared with what?" (issue #42, slice CM4): a bare figure with a unit and nothing nearby to
// measure it against. A comparison in the sentence, or the sentence either side in the same
// paragraph, answers it; prices and "times" (itself a comparison) are not asked.
function compared(text, options) {
  return Marketing.comparisons(paras([text]), options).map(function (f) { return f.words; });
}

test('a bare figure with a unit is asked “compared with what?”', function () {
  assert.deepEqual(compared('The house reaches 0.3 ACH.'), ['0.3 ACH']);
  assert.deepEqual(compared('Heating demand is 15 kWh/m²a and the MVHR recovers 90%.'), ['15 kWh/m²a', '90%']);
  var f = Marketing.comparisons(paras(['The house reaches 0.3 ACH.']))[0];
  assert.deepEqual(f, {
    kind: 'compare', blockId: 'p1', index: 18, words: '0.3 ACH',
    question: Marketing.compareQuestion('0.3 ACH')
  });
  assert.equal(Marketing.compareQuestion('0.3 ACH'),
    '“0.3 ACH”: compared with what? A typical home, the regulations, the Passivhaus limit, or what they have now?');
});

test('a comparison nearby answers it: than, limits, averages, from and to, a share of', function () {
  [
    'Tested to 0.6 ACH, a third of the Passivhaus limit.',
    'It uses 15 kWh/m²a, against about 140 for a typical UK home.',
    'Airtightness of 0.4 ACH is five times better than the regulations ask.',
    'Bills fell from 1,800 kWh to 600 kWh a year.',
    'The walls lose 80% less heat than before.',
    'The house reaches 0.3 ACH. That is well under the 0.6 that Passivhaus requires.',
    'Compared with the old house, it needs 15 kWh/m²a.',
    'The average home needs 140 kWh/m²a. Ours needs 15 kWh/m²a.'
  ].forEach(function (text) {
    assert.deepEqual(compared(text), [], text);
  });
});

test('prices and “times” are not asked; a figure in another paragraph doesn’t answer', function () {
  assert.deepEqual(compared('Our fee is £4,500.'), []);
  assert.deepEqual(compared('It is 3 times as warm.'), []);
  var found = Marketing.comparisons(paras(['That is less than half.', 'It reaches 0.3 ACH.']));
  assert.deepEqual(found.map(function (f) { return f.blockId + ' ' + f.words; }), ['p2 0.3 ACH']);
});

test('comparisons: quotations are blanked out, and no paragraphs means none', function () {
  var unquote = function (t) { return t.replace(/“[^”]*”/g, function (q) { return ' '.repeat(q.length); }); };
  assert.deepEqual(compared('They said “it reaches 0.3 ACH”.', { unquote: unquote }), []);
  assert.deepEqual(Marketing.comparisons(), []);
});

test('false alarms: a change by a share, a share of something, a range and a temperature are not asked', function () {
  [
    'We will reduce your heating bills by 90%.',
    'The MVHR unit recovers 92% of the heat.',
    'Room temperatures stay between 20°C and 25°C all year.',
    'The rooms stay at 21°C.',
    'It increases comfort by 40%.'
  ].forEach(function (text) {
    assert.deepEqual(compared(text), [], text);
  });
  assert.deepEqual(compared('Measured airtightness was 0.42 ACH at completion.'), ['0.42 ACH'], 'a measured figure still needs a yardstick');
});

// Specific (issue #42, slice CM6): a vague word ("significantly", "excellent", "many", "highly
// experienced", "a number of") is asked for the number or the telling detail, after Ogilvy. A
// figure in the same sentence answers it, which keeps false alarms low.

function vague(text) {
  return Marketing.vague(paras([text])).map(function (f) { return f.words; });
}

test('a vague word is asked for the number or the telling detail', function () {
  assert.deepEqual(vague('Bills fall significantly and the team is highly experienced.'), ['significantly', 'highly experienced']);
  assert.deepEqual(vague('We have built many homes for a number of clients.'), ['many', 'a number of']);
  assert.deepEqual(vague('An excellent result, with considerable savings.'), ['excellent', 'considerable']);
  var f = Marketing.vague(paras(['The house is much warmer.']))[0];
  assert.equal(f.kind, 'vague');
  assert.equal(f.blockId, 'p1');
  assert.equal(f.index, 13);
  assert.equal(f.question, '“much warmer”: how much, how many, or what exactly? Give the number or the telling detail.');
});

test('a figure in the same sentence answers a vague word', function () {
  assert.deepEqual(vague('Bills fell significantly, from £2,400 to £300 a year.'), []);
  assert.deepEqual(vague('Many of our 40 clients came back. Many others did not.'), ['Many']);
  assert.deepEqual(vague('We have built forty-two homes, many of them in Leeds.'), [], 'a number in words counts');
});

test('ordinary uses are left alone', function () {
  assert.deepEqual(vague('How many rooms does it have? Many thanks for asking.'), []);
  assert.deepEqual(vague('Great Britain has a great many cold homes.'), ['a great many']);
  assert.deepEqual(vague(''), []);
});

test('quotations are blanked out before asking', function () {
  var found = Marketing.vague(paras(['She said “it is excellent” and we agree it is excellent.']), {
    unquote: function (t) { return t.replace(/“[^”]*”/g, function (q) { return ' '.repeat(q.length); }); }
  });
  assert.equal(found.length, 1);
  assert.equal(found[0].index, 46);
});

// Balance the sources (issue #42, slice CM13): GOV.UK's buzzwords, a piece with nothing concrete
// to stick (the Heaths, Made to Stick) and a long first sentence (Sugarman).
test('GOV.UK’s buzzwords are asked, with its plainer words where it gives them', function () {
  var found = Marketing.buzzwords(paras(['We will deliver a robust plan and leverage it, going forward.']));
  assert.deepEqual(found.map(function (f) { return f.words; }), ['deliver', 'robust', 'leverage', 'going forward']);
  assert.deepEqual(found[0], {
    kind: 'buzzword', blockId: 'p1', index: 8, words: 'deliver',
    question: '“deliver”: would “make” or “create” do?'
  });
  assert.equal(found[3].question, '“going forward”: would “from now on” or “in the future” do?');
  assert.deepEqual(Marketing.buzzwords(paras(['It will drive change and tackle damp.'])).map(function (f) { return f.words; }), ['drive', 'tackle']);
});

test('buzzwords in quotations and those never to be checked are left alone', function () {
  var unquote = function (t) { return t.replace(/“[^”]*”/g, function (q) { return ' '.repeat(q.length); }); };
  assert.deepEqual(Marketing.buzzwords(paras(['They said “we deliver” and left.']), { unquote: unquote }), []);
  assert.deepEqual(Marketing.buzzwords(paras(['A robust frame.']), { skip: ['Robust'] }), []);
  assert.deepEqual(Marketing.buzzwords(null), []);
});

var PLAIN = 'Our approach to design puts comfort first and we care about the people who live in the homes we ' +
  'design, so we listen to what they want and we work with them from the start to the end of the project, ' +
  'with care and attention to the details that matter to them.';

test('a piece with no example, no number and no story gets one finding, at its first paragraph', function () {
  assert.deepEqual(Marketing.stick(paras([PLAIN, 'We would love to hear from you.'])), [{
    kind: 'concrete', blockId: 'p1', index: 0, words: '',
    question: 'No example, no number and no story anywhere in this piece. Could you add one, so it sticks?'
  }]);
});

test('an example, a number or a story answers it, and a short piece is let be', function () {
  assert.deepEqual(Marketing.stick(paras([PLAIN, 'For example, the Joneses kept warm all winter.'])), []);
  assert.deepEqual(Marketing.stick(paras([PLAIN, 'The house uses 15 kWh a year for each square metre.'])), []);
  assert.deepEqual(Marketing.stick(paras([PLAIN, 'Three families moved in.'])), []);
  assert.deepEqual(Marketing.stick(paras([PLAIN, 'Last winter, a client told us the house stayed warm.'])), []);
  assert.deepEqual(Marketing.stick(paras(['We care about comfort.'])), [], 'too short to ask');
  assert.deepEqual(Marketing.stick([]), []);
  assert.deepEqual(Marketing.stick(null), []);
});

test('a long first sentence gets a note; a short one, or none, nothing', function () {
  var long = 'When you are thinking about how to make your old house warmer and cheaper to run there are ' +
    'many things to weigh. Here they are.';
  assert.deepEqual(Marketing.opener(paras([long, 'More.'])), [{
    kind: 'firstSentence', blockId: 'p1', index: 0, words: long.slice(0, long.indexOf('.') + 1), wordCount: 22,
    question: 'The first sentence runs to 22 words. Its one job is to get the second read: could it be shorter?'
  }]);
  assert.deepEqual(Marketing.opener(paras(['Your house could be warm. Here is how.'])), []);
  assert.deepEqual(Marketing.opener(paras(['   ', 'Short and sweet.'])), [], 'the first paragraph with words in it');
  assert.deepEqual(Marketing.opener([]), []);
  assert.deepEqual(Marketing.opener(null), []);
});
