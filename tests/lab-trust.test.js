'use strict';

// Writing help, item 1 (issue #22): the Lab's findings made trustworthy. A draft full of typical
// weaknesses, as the owner's writing review of 12 December 2026 tested: quoted words aren't
// flagged, sentence-start capitals aren't concrete, the invented percentages give way to plain
// counts, and every style-guide finding says what kind it is so the Lab can choose its remedy.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Lab = require('../src/lab.js');
var Guides = require('../src/style-guides.js');
var Quotes = require('../src/quotes.js');

function draft(paragraphs) {
  return Core.createDocument({
    title: 'Test draft',
    blocks: paragraphs.map(function (p) { return Core.createBlock('p', [p]); })
  });
}

function kinds(findings, field) {
  return findings.map(function (f) { return f[field || 'kind'] + ':' + (f.match || f.phrase); });
}

test('quoted spans are found: curly and straight double quotes, and curly single quotes, never apostrophes', function () {
  var text = 'He said “clearly not” and "really so", then ‘just this’ — it’s Sam’s.';
  var spans = Quotes.quotedRanges(text).map(function (r) { return text.slice(r[0], r[1]); });
  assert.deepEqual(spans, ['“clearly not”', '"really so"', '‘just this’']);
  assert.deepEqual(Quotes.quotedRanges('It’s the writers’ room.'), [], 'apostrophes are not quotes');
  assert.deepEqual(Quotes.quotedRanges('An open “quote that never closes'), [], 'an unclosed quote marks nothing');
});

test('matches outside quotes keep their place; those inside are left out', function () {
  var text = 'Clearly, she said “clearly” and clearly meant it.';
  var found = Quotes.unquotedMatches(/\bclearly\b/gi, text);
  assert.deepEqual(found.map(function (m) { return [m.text, m.index]; }), [['Clearly', 0], ['clearly', 32]]);
});

test('the Lab does not flag words inside a quotation', function () {
  var doc = draft(['The memo said “we really just clearly must be seen to act” and we really did.']);
  var report = Lab.analyzeLab(doc);
  assert.deepEqual(kinds(report.findings), ['filler:really']);
  assert.equal(report.counts.filler, 1);
  assert.equal(report.counts.adverbs, 0);
  assert.equal(report.counts.passive, 0);
});

test('style guides and the Lab guide lenses do not flag words inside a quotation', function () {
  var doc = draft(['Orwell wrote “utilize” and “very tired” as examples; we utilize it anyway, honestly.']);
  var style = Guides.analyzeStyleGuides(doc, ['orwell', 'hemingway']);
  assert.deepEqual(style.findings.map(function (f) { return f.phrase; }), ['utilize']);
  var lenses = Guides.analyzeLabGuideLenses(draft(['She wrote “basically” twice, and basically meant it.']), ['filler']);
  assert.deepEqual(lenses.findings.map(function (f) { return f.phrase; }), ['basically']);
});

test('every style-guide finding says its kind, so the Lab chooses one remedy for it', function () {
  var long = 'The committee, which met on Tuesday, decided, after a long and winding debate that ran well past ' +
    'midnight and into the small hours, that the plan, as drafted, would go ahead.';
  var doc = draft([
    'We leverage the synergy. At the end of the day, studies show it works. The report was written by staff.',
    long,
    'The API, SDK and KPI audit ran.'
  ]);
  var report = Guides.analyzeStyleGuides(doc, ['orwell', 'economist', 'tufte', 'plain', 'hemingway']);
  var byPhrase = {};
  report.findings.forEach(function (f) { byPhrase[f.guideId + ':' + f.phrase] = f.kind; });
  assert.equal(byPhrase['economist:leverage'], 'swap', 'a rule with a better word offers it');
  assert.equal(byPhrase['orwell:At the end of the day'], 'cut', 'a dying metaphor can be cut');
  assert.equal(byPhrase['tufte:studies show'], 'question', 'a weasel claim is a question, not a cut');
  assert.equal(byPhrase['orwell:was written'], 'passive', 'a passive gets an active alternative, never Ghost');
  assert.equal(byPhrase['plain:' + long], 'longSentence', 'a long sentence gets a shorter take, never Ghost');
  assert.equal(byPhrase['hemingway:' + long], 'sentence');
  assert.equal(byPhrase['tufte:API / SDK / KPI'], 'question');
  assert.ok(report.findings.every(function (f) { return f.kind; }), 'every finding has a kind');
});

test('the style scorecard is plain counts, not percentages', function () {
  var doc = draft(['We leverage the synergy. The report was written by staff and was seen by all. Due to the fact that it rained, we left.']);
  var sc = Guides.analyzeStyleGuides(doc, ['orwell', 'economist', 'strunk']).scorecard;
  assert.equal(sc.flags, 5);
  assert.equal(sc.passive, 2);
  assert.equal(sc.wordsToCut, 4);
  ['angloSaxonPct', 'activeVoicePct', 'clarityPct'].forEach(function (k) {
    assert.equal(sc[k], undefined, k + ' is gone');
  });
});

test('the Abstraction Thermometer counts words, and a capital that starts a sentence is not concrete', function () {
  var doc = draft([
    'Strategy matters. Alignment drives value. Framework enables capability. Quality follows. Process wins out.',
    'Strategy matters to Maria in Leeds, who keeps 3 cards and a pencil on her desk.'
  ]);
  var rows = Guides.analyzeAbstraction(doc);
  assert.deepEqual(rows.map(function (r) { return [r.concreteWords, r.abstractWords]; }), [[0, 7], [6, 1]]);
  assert.equal(rows[0].isAbstractHeavy, true);
  assert.equal(rows[1].isAbstractHeavy, false);
  assert.equal(rows[0].label, '0 concrete · 7 abstract (add an example)');
  assert.equal(rows[1].label, '6 concrete · 1 abstract');
  assert.equal(rows[0].concretePct, undefined, 'no invented percentage');
});

test('a quotation counts as one concrete detail', function () {
  var rows = Guides.analyzeAbstraction(draft(['The strategy, she said, was “keep the lights on for the night shift”, and it held.']));
  assert.equal(rows[0].concreteWords, 1);
});

test('Echo Radar does not count a word inside a quotation', function () {
  var doc = draft(['She called it “basically fine”, and we basically agreed to ship the harbour plan.']);
  assert.deepEqual(Guides.analyzeEchoRadar(doc, 60).map(function (e) { return e.stem; }), []);
  assert.equal(Quotes.withoutQuotes('a “b c” d'), 'a       d', 'a quotation becomes spaces, the text keeps its length');
});

test('a mark goes on the first use outside a quotation; a sentence that opens with a quote is not quoted', function () {
  var text = 'She called it “basically fine”, and we basically agreed.';
  assert.equal(Quotes.unquotedIndexOf(text, 'basically'), text.lastIndexOf('basically'));
  assert.equal(Quotes.unquotedIndexOf(text, 'BASICALLY'), text.lastIndexOf('basically'), 'whatever the case');
  assert.equal(Quotes.unquotedIndexOf('“Hello,” she said.', '“Hello,” she said.'), 0);
  assert.equal(Quotes.unquotedIndexOf('Only “quoted” here.', 'quoted'), -1);
  assert.equal(Quotes.unquotedIndexOf('A (b) c.', '(b)'), 2, 'a phrase is matched as written, not as a pattern');
});

// DR7 (issue #21; Writing help, #22): the adverb check leaves out adverbs the writer can't act on
// with a stronger verb: one that opens a sentence, and the frequency adverbs.
test('the Lab leaves out sentence-opening adverbs and frequency adverbs', function () {
  var doc = draft([
    'Usually the plan holds, and it rarely fails. She walked slowly to the door.',
    'Why? Clearly the room was empty. Finally she sat and spoke softly.',
    '“Honestly” was all he said. (Sadly the end.) He often, always, sometimes and never wins; she frequently and occasionally does.',
    'She closed it gently. Gently she closed it.'
  ]);
  var report = Lab.analyzeLab(doc);
  var adverbs = report.findings.filter(function (f) { return f.kind === 'adverb'; }).map(function (f) { return f.match; });
  assert.deepEqual(adverbs, ['slowly', 'softly', 'gently']);
  assert.equal(report.counts.adverbs, 3);
});

test('an adverb inside a sentence is still flagged, whatever its case', function () {
  var report = Lab.analyzeLab(draft(['The team, QUICKLY tired, moved on.']));
  assert.deepEqual(report.findings.filter(function (f) { return f.kind === 'adverb'; }).map(function (f) { return f.match; }), ['QUICKLY']);
});

// Stream #187, core-facade: the offline style review resolves a block the way the page shows it,
// so a word dimmed inside an inline ghost ({~~…~~}) is not the writer's prose and isn't flagged.
test('the offline style review does not flag a word inside an inline ghost', async function () {
  var doc = draft(['We use the tools. {~~We utilize the synergy.~~}', 'They utilize the tools.']);
  var res = await Guides.requestAiStyleReview({ blocks: doc.blocks, guideIds: ['orwell'], provider: 'none' });
  assert.equal(res.source, 'offline');
  var utilize = res.findings.filter(function (f) { return /utili[sz]e/i.test(f.phrase); });
  assert.deepEqual(utilize.map(function (f) { return f.blockId; }), [doc.blocks[1].id], 'only the live sentence is flagged');
});

// phrase-pattern-2 (stream #187): a filler or over-formal word is whole only between non-letters
// of any script, not only of the Latin alphabet.
test('the Lab does not flag a filler word inside a longer word with a letter outside ASCII', function () {
  var report = Lab.analyzeLab(draft(['The Quiteño baker, señorquite and reallyé were quite late.']));
  assert.deepEqual(kinds(report.findings).filter(function (k) { return k.indexOf('filler:') === 0; }), ['filler:quite']);
});

test('the Lab guide lenses do not flag a filler or over-formal word inside a longer word with a letter outside ASCII', function () {
  var filler = Guides.analyzeLabGuideLenses(draft(['The Quiteño baker was quite late.']), ['filler']);
  assert.deepEqual(filler.findings.map(function (f) { return f.phrase; }), ['quite']);
  var tone = Guides.analyzeLabGuideLenses(draft(['We met: synergyé, ñsynergy and synergy.']), ['tone']);
  assert.deepEqual(tone.findings.map(function (f) { return f.phrase; }), ['synergy']);
});

// The focused-writing review's FW-12 (stream #259, F2): "kind of" and "sort of" are filler only
// where they hedge. After a determiner they are a noun and its "of": "every kind of weather".
function fillerIn(sentence) {
  return kinds(Lab.analyzeLab(draft([sentence])).findings).filter(function (k) { return k.indexOf('filler:') === 0; });
}

test('"kind of" and "sort of" after a determiner are not filler; where they hedge they are (FW-12)', function () {
  var nouns = [
    'A man paints the same bridge in every kind of weather.',
    'What kind of bird is that?',
    'It is that kind of town.',
    'This sort of thing happens.',
    'She is the kind of person who waits.',
    'It was a kind of joke.',
    'Which sort of paint lasts?',
    'He takes any kind of work.',
    'These kind of mistakes are common.',
    'Those sort of days are rare.',
    'It was some kind of mistake.',
    'There is no kind of excuse for it.',
    'Another kind of writer would stop.',
    'An odd one, an kind of typo.',
    'Each kind of boat has a name.',
    'It is my kind of town.',
    'It was the writer’s kind of joke.',
    'It is the same kind of bridge.',
    'A different sort of quiet fell.',
    'The Wrong Kind Of Snow fell.'
  ];
  nouns.forEach(function (s) { assert.deepEqual(fillerIn(s), [], s); });
  assert.deepEqual(fillerIn('It was kind of cold.'), ['filler:kind of']);
  assert.deepEqual(fillerIn('I sort of agree.'), ['filler:sort of']);
  assert.deepEqual(fillerIn('Kind of a mess, that.'), ['filler:Kind of']);
  assert.deepEqual(fillerIn('The plan kind of worked.'), ['filler:kind of'], 'a noun between the determiner and the hedge');
  assert.deepEqual(fillerIn('The boat was sort of green.'), ['filler:sort of']);
});

test('after a, an, another, some, any, no, every, what or which and one more word, it is still the noun (FW-12)', function () {
  ['A strange kind of quiet fell.', 'It was an odd sort of day.', 'What other kind of bird is there?', 'Every possible kind of weather came.',
    'No real kind of answer came.', 'Some new sort of engine, they said.'].forEach(function (s) { assert.deepEqual(fillerIn(s), [], s); });
  assert.deepEqual(fillerIn('The plan kind of worked.'), ['filler:kind of'], 'after "the" and a word it may be either: only the listed adjectives make it the noun');
  assert.deepEqual(fillerIn('This boat sort of leaks.'), ['filler:sort of']);
});

test('"kind of you" is kindness, not a hedge (FW-12)', function () {
  assert.deepEqual(fillerIn('It was kind of you to come.'), []);
  assert.deepEqual(fillerIn('How kind of them.'), []);
  assert.deepEqual(fillerIn('It was kind of them, really.'), ['filler:really']);
});

test('all kinds of, and every other filler word, are as they were (FW-12)', function () {
  assert.deepEqual(fillerIn('There were all kinds of boats.'), [], 'the plural was never on the list');
  assert.deepEqual(fillerIn('The long way is basically different in every kind of weather, really.'), ['filler:basically', 'filler:really']);
});

test('fillerUse says whether the words at a place hedge, for the remedy that ghosts them (FW-12)', function () {
  var text = 'In every kind of weather it is kind of cold.';
  assert.equal(Lab.fillerUse(text, text.indexOf('kind of'), 'kind of'), false);
  assert.equal(Lab.fillerUse(text, text.lastIndexOf('kind of'), 'kind of'), true);
  assert.equal(Lab.fillerUse('Every really good day.', 6, 'really'), true, 'only kind of and sort of are asked');
});
