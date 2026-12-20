'use strict';

// Clear writing and marketing, slice CM4 (issue #42): the jargon translator. Technical terms are
// flagged for the brief's audience, from a starter list of building physics and Passivhaus terms
// plus the author's own glossary, each with a plain-English gloss the author can edit. A term is
// asked about once a draft, at its first use, and not at all where the draft explains it there.
var test = require('node:test');
var assert = require('node:assert/strict');
var Jargon = require('../src/jargon.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function words(texts, options) {
  return Jargon.find(paras([].concat(texts)), options).map(function (f) { return f.words; });
}

test('the starter list: each term has a gloss in plain words, and who knows it is a known audience', function () {
  var audiences = ['architect', 'developer', 'housing-association', 'council'];
  assert.ok(Jargon.STARTER.length >= 25);
  var seen = {};
  Jargon.STARTER.forEach(function (e) {
    assert.ok(e.term && e.term.length <= Jargon.MAX_TERM, e.term);
    assert.ok(e.gloss.length > 30 && e.gloss.length <= Jargon.MAX_GLOSS, e.term + ' has a gloss');
    assert.match(e.gloss, /\.$/, e.term + '’s gloss ends with a full stop');
    assert.ok(Array.isArray(e.also));
    e.knownBy.forEach(function (a) { assert.ok(audiences.indexOf(a) !== -1, e.term + ': ' + a); });
    [e.term].concat(e.also).forEach(function (t) {
      var key = t.toLowerCase();
      assert.ok(!seen[key], 'listed once: ' + t);
      seen[key] = true;
    });
  });
  ['U-value', 'ψ-value', 'n50', 'ACH', 'MVHR', 'kWh/m²a', 'PHPP', 'thermal bridge', 'airtightness'].forEach(function (t) {
    assert.ok(seen[t.toLowerCase()], 'the starter list has ' + t);
  });
});

test('a homeowner is asked about building physics and Passivhaus terms, each with its gloss', function () {
  var found = Jargon.find(paras(['The walls reach a U-value of 0.1 and the house has MVHR.']), { audience: 'homeowner' });
  assert.deepEqual(found.map(function (f) { return f.words; }), ['U-value', 'MVHR']);
  var u = found[0];
  assert.equal(u.kind, 'jargon');
  assert.equal(u.blockId, 'p1');
  assert.equal(u.index, 18);
  assert.equal(u.term, 'U-value');
  assert.equal(u.gloss, Jargon.STARTER.filter(function (e) { return e.term === 'U-value'; })[0].gloss);
  assert.equal(u.question, '“U-value”: will a homeowner know it? In plain English: ' + u.gloss);
});

test('an architect is asked only about what an architect may not know', function () {
  var text = 'The U-value is 0.1, the thermal bridges are modelled in PHPP and the ψ-value is 0.01.';
  assert.deepEqual(words(text, { audience: 'homeowner' }), ['U-value', 'thermal bridges', 'PHPP', 'ψ-value']);
  assert.deepEqual(words(text, { audience: 'architect' }), ['PHPP']);
  assert.deepEqual(words(text, { audience: 'developer' }), ['PHPP', 'ψ-value']);
});

test('with no audience, or the author’s own words, the reader is taken to be new to the subject', function () {
  var text = 'Fitted with MVHR.';
  assert.deepEqual(words(text), ['MVHR']);
  assert.deepEqual(words(text, { audience: 'own' }), ['MVHR']);
  assert.deepEqual(words(text, { audience: 'nobody-we-know' }), ['MVHR']);
  assert.match(Jargon.find(paras([text]))[0].question, /^“MVHR”: will your reader know it\?/);
  assert.deepEqual(words(text, { audience: 'housing-association' }), [], 'a housing association knows MVHR');
  assert.match(Jargon.find(paras(['The PHPP model.']), { audience: 'housing-association' })[0].question, /^“PHPP”: will a housing association know it\?/);
  assert.match(Jargon.find(paras(['PHPP']), { audience: 'architect' })[0].question, /^“PHPP”: will an architect know it\?/);
});

test('each term is asked about once, at its first use in the draft, whichever spelling', function () {
  var found = Jargon.find(paras(['The psi-value matters.', 'Every ψ-value and U-value, and each U value.']));
  assert.deepEqual(found.map(function (f) { return f.blockId + ' ' + f.words; }), ['p1 psi-value', 'p2 U-value']);
  assert.deepEqual(words('U-values and u-value'), ['U-values']);
});

test('ψ, Ψ and λ are matched though they are not word characters to a regular expression', function () {
  assert.deepEqual(words('Each Ψ-value was checked.'), ['Ψ-value']);
  assert.deepEqual(words('The λ-value of the wood fibre.'), ['λ-value']);
  assert.deepEqual(words('(ψ-value)'), [], 'in brackets after nothing it still counts as explained');
});

test('a term is matched whole: not inside a longer word, and a short one only as written', function () {
  assert.deepEqual(words('The coach had no PERks.'), []);
  assert.deepEqual(words('Our heat pump has a high COP and the PER figure is low.'), ['COP', 'PER']);
  assert.deepEqual(words('We cop out; per year; mvhr in lower case.'), [], 'four letters or fewer: as written');
  assert.deepEqual(words('n50 of 0.4 and an N50 of 0.6'), ['n50']);
  assert.deepEqual(words('Airtightness matters.'), ['Airtightness'], 'longer terms ignore case');
});

test('a term the draft explains at its first use is not asked about, nor later', function () {
  assert.deepEqual(words('MVHR (mechanical ventilation with heat recovery) keeps air fresh. MVHR again.'), []);
  assert.deepEqual(words('Mechanical ventilation with heat recovery (MVHR) keeps air fresh.'), []);
  assert.deepEqual(words('The U-value, which measures heat loss, is low.'), []);
  assert.deepEqual(words('The U-value – how fast heat leaks out – is low.'), []);
  assert.deepEqual(words('PHPP stands for the Passive House Planning Package.'), []);
  assert.deepEqual(words('The U-value means how fast heat leaks out.'), []);
  assert.deepEqual(words('The U-value is 0.1.'), ['U-value'], 'a figure is not an explanation');
});

test('quotations are blanked out when an unquote is given', function () {
  var unquote = function (t) { return t.replace(/“[^”]*”/g, function (q) { return ' '.repeat(q.length); }); };
  assert.deepEqual(words('They said “MVHR is noisy” but it isn’t.', { unquote: unquote }), []);
});

test('the author’s glossary adds terms and replaces a starter gloss', function () {
  var glossary = [
    { term: 'EnerPHit', gloss: 'The Passivhaus standard for refurbishment.' },
    { term: 'cavity closer', gloss: '' },
    { term: 'U-value', gloss: 'How quickly heat escapes through a part of the house.' },
    { term: 'MVHR', gloss: '' }
  ];
  var found = Jargon.find(paras(['A U-value, MVHR and a cavity closer.']), { glossary: glossary, audience: 'homeowner' });
  assert.deepEqual(found.map(function (f) { return f.words; }), ['U-value', 'MVHR', 'cavity closer']);
  assert.equal(found[0].gloss, 'How quickly heat escapes through a part of the house.');
  assert.ok(found[1].gloss.length > 30, 'an empty gloss of their own keeps the starter one');
  assert.equal(found[2].question, '“cavity closer”: will a homeowner know it? Explain it, or say it another way.');
  var own = Jargon.find(paras(['A cavity closer.']), { glossary: [{ term: 'cavity closer', gloss: 'A strip that seals the gap.' }] });
  assert.deepEqual(own.map(function (f) { return f.term; }), ['cavity closer']);
  var arch = Jargon.find(paras(['A cavity closer and a U-value.']), {
    glossary: [{ term: 'cavity closer', gloss: 'x' }, { term: 'u-value', gloss: 'y' }], audience: 'architect'
  });
  assert.deepEqual(arch.map(function (f) { return f.words; }), ['cavity closer'], 'an own term is asked of every audience; a starter term keeps who knows it');
});

// phrase-pattern-2 (stream #187): terms match by the one phrase rule.
test('an own term matches whichever apostrophe the draft uses', function () {
  var glossary = [{ term: 'builder\'s work', gloss: 'Work the main builder does for the trades.' }];
  assert.deepEqual(words('Some builder’s work remains.', { glossary: glossary }), ['builder’s work']);
});

test('a term run on from a number is not a whole word', function () {
  assert.deepEqual(words('Each 2MVHR unit; the 5PHPP file.'), []);
  assert.deepEqual(words('Two MVHR units.'), ['MVHR']);
});

test('the glossary is read from lines of “term = gloss”, and back', function () {
  var list = Jargon.glossary('U-value = How fast heat leaks.\n\n  EnerPHit=The retrofit standard. \nblower door\nu-value = again\n= nothing\nψ-value = a = b');
  assert.deepEqual(list, [
    { term: 'U-value', gloss: 'How fast heat leaks.' },
    { term: 'EnerPHit', gloss: 'The retrofit standard.' },
    { term: 'blower door', gloss: '' },
    { term: 'ψ-value', gloss: 'a = b' }
  ]);
  assert.equal(Jargon.text(list), 'U-value = How fast heat leaks.\nEnerPHit = The retrofit standard.\nblower door\nψ-value = a = b');
  assert.equal(Jargon.text(), '');
  var long = Jargon.glossary('x'.repeat(200) + ' = ' + 'y'.repeat(900))[0];
  assert.equal(long.term.length, Jargon.MAX_TERM);
  assert.equal(long.gloss.length, Jargon.MAX_GLOSS);
  var many = [];
  for (var i = 0; i < Jargon.MAX_ENTRIES + 5; i += 1) many.push('term ' + i + ' = g');
  assert.equal(Jargon.glossary(many.join('\n')).length, Jargon.MAX_ENTRIES);
});

test('a stored glossary is read back safely: anything but a list of terms reads as none', function () {
  assert.deepEqual(Jargon.stored('U-value = x'), []);
  assert.deepEqual(Jargon.stored(null), []);
  assert.deepEqual(Jargon.stored([{ term: 'U-value', gloss: 'x' }, { term: 3 }, 'MVHR', null, { gloss: 'no term' }, { term: 'u-value', gloss: 'again' }]), [
    { term: 'U-value', gloss: 'x' },
    { term: '3', gloss: '' }
  ]);
});

test('an entry for a card’s words: the glossary’s own first, then the starter list, by any spelling', function () {
  var own = [{ term: 'U-value', gloss: 'Mine.' }];
  assert.deepEqual(Jargon.entryFor('U-values', own), { term: 'U-value', gloss: 'Mine.' });
  var psi = Jargon.entryFor('Psi-value', []);
  assert.equal(psi.term, 'ψ-value');
  assert.ok(psi.gloss.length > 30);
  assert.equal(Jargon.entryFor('nothing like it', []), null);
});

test('withTerm adds a term and its gloss once; a term already there is kept as it is', function () {
  var list = Jargon.withTerm([], 'MVHR', 'Fresh air, warmth kept.');
  assert.deepEqual(list, [{ term: 'MVHR', gloss: 'Fresh air, warmth kept.' }]);
  assert.deepEqual(Jargon.withTerm(list, 'mvhr', 'Other.'), list);
});

test('the glossary key changes when the glossary does', function () {
  assert.equal(Jargon.glossaryKey([{ term: 'a', gloss: 'b' }]), Jargon.glossaryKey([{ term: 'a', gloss: 'b' }]));
  assert.notEqual(Jargon.glossaryKey([{ term: 'a', gloss: 'b' }]), Jargon.glossaryKey([{ term: 'a', gloss: 'c' }]));
  assert.equal(Jargon.glossaryKey(undefined), Jargon.glossaryKey([]));
});

test('find copes with no paragraphs and no options', function () {
  assert.deepEqual(Jargon.find(), []);
  assert.deepEqual(Jargon.find([{ id: 'p', text: 42 }]), []);
});

// The false-alarm pass (CM3's lesson): realistic Passivhaus and fee-bid sentences, as a homeowner
// would read them. Each term is asked once; plain words that happen to look like terms are not.
test('false alarms: realistic sentences ask only about real terms', function () {
  var cases = [
    ['Our fee for the feasibility study is £4,500.', []],
    ['We will visit the site, measure up and talk through what you want from the house.', []],
    ['Your new home will be warm in winter and cool in summer.', []],
    ['The air in the house is changed every two hours.', []],
    ['We per your request attached the drawings.', []],
    ['The house was tested to 0.6 ACH, a third of the old limit.', ['ACH']],
    ['A heat pump and solar panels supply the energy.', []],
    ['The PHPP model shows 14 kWh/m²a.', ['PHPP', 'kWh/m²a']],
    ['We sealed every service penetration through the airtight layer.', ['airtight layer']],
    ['The cold bridge at the balcony was designed out.', ['cold bridge']]
  ];
  cases.forEach(function (c) {
    assert.deepEqual(words(c[0], { audience: 'homeowner' }), c[1], c[0]);
  });
});
