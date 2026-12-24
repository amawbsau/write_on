'use strict';

// The Lab as three things worth a look (slice 9 of docs/reviews/2026-12-11-ui-slices.md, mockup 6):
// three plain scores, then the findings most important first, each with its paragraph, a plain
// description and the right remedy; every finding can be ignored.
var test = require('node:test');
var assert = require('node:assert/strict');
var Lab = require('../src/lab-view.js');

function finding(kind, blockId, match, extra) {
  var f = { id: kind + blockId + match, kind: kind, blockId: blockId, match: match, severity: 'info' };
  Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
  return f;
}

var BLOCKS = ['h', 'p1', 'p2', 'p3'];

var REPORT = {
  counts: { longSentences: 1, veryLongSentences: 1, filler: 3, passive: 1, repeatedWords: 1, adverbs: 1 },
  findings: [
    finding('filler', 'p1', 'just'),
    finding('passive', 'p2', 'was written'),
    finding('filler', 'p1', 'really'),
    finding('adverb', 'p3', 'quickly'),
    finding('longSentence', 'p3', 'A winding one.', { wordCount: 27, severity: 'warn' }),
    finding('repeatedWord', 'p2', 'the the', { severity: 'warn' }),
    finding('filler', 'p3', 'very'),
    finding('veryLongSentence', 'p2', 'A very long one.', { wordCount: 38, severity: 'high' })
  ]
};

test('three plain counts: long sentences of all, passive verbs, filler words', function () {
  assert.deepEqual(Lab.scores(REPORT.counts, 10), [
    { id: 'long', label: 'Long sentences', value: '2 of 10' },
    { id: 'passive', label: 'Passive verbs', value: '1' },
    { id: 'filler', label: 'Filler words', value: '3' }
  ]);
  assert.deepEqual(Lab.scores({}, 0).map(function (s) { return s.value; }), ['0 of 0', '0', '0'], 'an empty page');
});

test('the findings come most important first, each with its paragraph', function () {
  var list = Lab.worthALook(REPORT.findings, BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.kind + ' ¶' + f.paragraph; }), [
    'veryLongSentence ¶3', 'longSentence ¶4', 'passive ¶3', 'filler ¶2', 'filler ¶4', 'repeatedWord ¶3', 'adverb ¶4'
  ]);
});

test('filler in one paragraph is one finding, with every word to ghost', function () {
  var filler = Lab.worthALook(REPORT.findings, BLOCKS, {})[3];
  assert.deepEqual(filler.matches, ['just', 'really']);
  assert.equal(filler.description, 'Filler: “just”, “really”. Cut them and see if it reads better.');
});

test('each finding has the right remedy: passive voice gets an active alternative, never Ghost', function () {
  var byKind = {};
  Lab.worthALook(REPORT.findings, BLOCKS, {}).forEach(function (f) { byKind[f.kind] = f.remedy; });
  assert.deepEqual(byKind.veryLongSentence, { id: 'alternative', label: 'Try a shorter take', copy: true });
  assert.deepEqual(byKind.longSentence, { id: 'alternative', label: 'Try a shorter take', copy: true });
  assert.deepEqual(byKind.passive, { id: 'alternative', label: 'Add an active take' });
  assert.deepEqual(byKind.filler, { id: 'ghost', label: 'Ghost these' });
  assert.deepEqual(byKind.adverb, { id: 'alternative', label: 'Try a stronger verb' });
  assert.deepEqual(byKind.repeatedWord, { id: 'show', label: 'Show me' });
});

test('the descriptions are plain', function () {
  var text = Lab.worthALook(REPORT.findings, BLOCKS, {}).map(function (f) { return f.description; });
  assert.deepEqual(text, [
    'A very long sentence: 38 words. Readers may lose the thread.',
    'A long sentence: 27 words.',
    'Passive voice: “was written”. Say who does it.',
    'Filler: “just”, “really”. Cut them and see if it reads better.',
    'Filler: “very”. Cut it and see if it reads better.',
    'A repeated word: “the the”.',
    'An adverb: “quickly”. A stronger verb may do its work.'
  ]);
});

test('an ignored finding is left out, by a key that names it', function () {
  var all = Lab.worthALook(REPORT.findings, BLOCKS, {});
  var ignored = {};
  ignored[all[0].key] = true;
  ignored[all[3].key] = true;
  var left = Lab.worthALook(REPORT.findings, BLOCKS, ignored);
  assert.equal(left.length, all.length - 2);
  assert.ok(left.every(function (f) { return f.key !== all[0].key && f.key !== all[3].key; }));
  assert.equal(all[2].key, 'passive|p2|was written');
});

test('a finding in a paragraph the page no longer has still counts, at the end', function () {
  var list = Lab.worthALook([finding('passive', 'gone', 'was seen'), finding('passive', 'p1', 'is done')], BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.paragraph; }), [2, 0]);
});

test('the Lab button says how many findings it counts', function () {
  assert.equal(Lab.buttonTitle(0), 'Lab: no findings worth a look');
  assert.equal(Lab.buttonTitle(1), 'Lab: 1 finding worth a look');
  assert.equal(Lab.buttonTitle(4), 'Lab: 4 findings worth a look');
});

test('a phrase becomes an alternative of itself, in the first plain text that holds it', function () {
  var tokens = [
    { kind: 'ghost', text: 'was written' },
    { kind: 'text', value: 'It was written by us.' }
  ];
  assert.deepEqual(Lab.withAlternative(tokens, 'was written'), [
    { kind: 'ghost', text: 'was written' },
    { kind: 'text', value: 'It ' },
    { kind: 'alt', options: ['was written', 'was written'], active: 0 },
    { kind: 'text', value: ' by us.' }
  ]);
  assert.equal(Lab.withAlternative(tokens, 'not there'), null);
  assert.equal(Lab.withAlternative(tokens, ''), null);
});

// Writing help, item 1 (issue #22): several passives in a paragraph are one card; the style
// guides' and craft lenses' findings rank into the same list, each lens with its colour and a
// legend line; the remedy for every kind of finding is chosen in one table.

test('several passives in one paragraph are one card, with an active alternative for the first', function () {
  var list = Lab.worthALook([
    finding('passive', 'p1', 'was written'),
    finding('passive', 'p1', 'were seen'),
    finding('passive', 'p2', 'is done')
  ], BLOCKS, {});
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].matches, ['was written', 'were seen']);
  assert.equal(list[0].description, 'Passive voice: “was written”, “were seen”. Say who does each.');
  assert.deepEqual(list[0].remedy, { id: 'alternative', label: 'Add an active take' });
  assert.equal(list[1].description, 'Passive voice: “is done”. Say who does it.');
});

function styleFinding(kind, blockId, phrase, extra) {
  var f = { guideId: 'economist', guideName: 'The Economist', ruleLabel: 'Rule', blockId: blockId, phrase: phrase, suggestion: '', message: 'Why.', kind: kind };
  Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
  return f;
}

var LENS_INPUT = {
  lab: REPORT.findings,
  style: [
    styleFinding('swap', 'p1', 'leverage', { suggestion: 'use', message: 'Say "use".' }),
    styleFinding('passive', 'p2', 'was written', { guideId: 'orwell', guideName: 'George Orwell' }),
    styleFinding('longSentence', 'p3', 'A winding one.', { guideId: 'plain', guideName: 'Plain English' }),
    styleFinding('cut', 'p1', 'at the end of the day', { guideId: 'orwell', guideName: 'George Orwell', message: 'Tired metaphor.' }),
    styleFinding('question', 'p3', 'studies show', { guideId: 'tufte', guideName: 'Edward Tufte', message: 'Cite who.' }),
    styleFinding('sentence', 'p2', 'A chain, of clauses, and more, and more.', { guideId: 'hemingway', guideName: 'Ernest Hemingway', message: 'Split it.' })
  ],
  echo: [
    { word: 'harbour', firstBlockId: 'p1', secondBlockId: 'p3', distanceWords: 12 },
    { word: 'boats', firstBlockId: 'p3', secondBlockId: 'p3', distanceWords: 9 }
  ],
  abstract: [
    { blockId: 'p1', isAbstractHeavy: true, concreteWords: 0, abstractWords: 7 },
    { blockId: 'p2', isAbstractHeavy: false, concreteWords: 4, abstractWords: 1 }
  ],
  consistency: [
    { id: 'ise-ize', blockId: 'p3', sides: [{ name: '-ise', count: 4 }, { name: '-ize', count: 2 }], question: '-ise 4 times, -ize twice: which?' }
  ],
  slips: [
    { id: 'could-of', blockId: 'p2', index: 3, words: 'could of', question: '“could of”: did you mean “could have”?' },
    { id: 'its', blockId: 'p2', index: 14, words: 'its a', question: '“its a”: did you mean “it’s a”?' },
    { id: 'a-an', blockId: 'p3', index: 0, words: 'A apple', question: '“A apple”: did you mean “An apple”?' }
  ]
};

test('each lens’s findings join the list in one shape, and the style guides repeat nothing the Lab says', function () {
  var all = Lab.collect(LENS_INPUT);
  var lenses = {};
  all.forEach(function (f) { lenses[f.lens] = (lenses[f.lens] || 0) + 1; });
  assert.deepEqual(lenses, { lab: 8, style: 4, echo: 2, abstract: 1, consistency: 1, slips: 3 });
  assert.ok(!all.some(function (f) { return f.lens === 'style' && f.kind === 'passive'; }), 'the Lab already has that passive');
  assert.ok(!all.some(function (f) { return f.lens === 'style' && f.kind === 'longSentence'; }), 'and that long sentence');
  assert.deepEqual(Lab.collect({}), [], 'no lens on, nothing to collect');
});

test('the ranked list mixes the lenses by importance, the Lab first among equals', function () {
  var list = Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ' ¶' + f.paragraph; }), [
    'lab:veryLongSentence ¶3',
    'lab:longSentence ¶4',
    'style:sentence ¶3',
    'slips:slip ¶3',
    'slips:slip ¶4',
    'lab:passive ¶3',
    'lab:filler ¶2',
    'lab:filler ¶4',
    'style:swap ¶2',
    'style:cut ¶2',
    'lab:repeatedWord ¶3',
    'style:question ¶4',
    'consistency:consistency ¶4',
    'echo:nearEcho ¶4',
    'lab:adverb ¶4',
    'abstract:abstract ¶2'
  ]);
});

test('each kind has one remedy: a passive or a long sentence is never ghosted, wherever it comes from', function () {
  var byKind = {};
  Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {}).forEach(function (f) { byKind[f.lens + ':' + f.kind] = f.remedy; });
  assert.deepEqual(byKind['style:swap'], { id: 'suggestion', label: 'Stack as a take' });
  assert.deepEqual(byKind['style:cut'], { id: 'ghost', label: 'Ghost it' });
  assert.deepEqual(byKind['style:question'], { id: 'show', label: 'Show me' });
  assert.deepEqual(byKind['style:sentence'], { id: 'alternative', label: 'Try another take' });
  assert.deepEqual(byKind['echo:nearEcho'], { id: 'show', label: 'Show me' });
  assert.deepEqual(byKind['abstract:abstract'], { id: 'show', label: 'Show me' });
  assert.deepEqual(byKind['consistency:consistency'], { id: 'show', label: 'Show me' }, 'a clash is a question: never a fix');
  assert.deepEqual(byKind['slips:slip'], { id: 'show', label: 'Show me' }, 'a slip is a question: never a fix');
  assert.equal(Lab.remedyFor('passive').label, 'Add an active take');
  assert.equal(Lab.remedyFor('longSentence').label, 'Try a shorter take');
  assert.equal(Lab.remedyFor('veryLongSentence').label, 'Try a shorter take');
  assert.equal(Lab.remedyFor('no such kind'), null);
});

test('the other lenses’ descriptions are plain and say where they come from', function () {
  var text = {};
  Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {}).forEach(function (f) { text[f.lens + ':' + f.kind] = f.description; });
  assert.equal(text['style:swap'], 'The Economist: “leverage” → “use”. Say "use".');
  assert.equal(text['style:cut'], 'George Orwell: “at the end of the day”. Tired metaphor.');
  assert.equal(text['echo:nearEcho'], 'Used again nearby: “harbour”, “boats”.');
  assert.equal(text['abstract:abstract'], 'Few concrete words: 0 concrete, 7 abstract. An example may help.');
  assert.equal(text['consistency:consistency'], '-ise 4 times, -ize twice: which?');
});

test('a paragraph’s likely slips are one card that asks each question, and one ignore sets it aside', function () {
  var list = Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {}).filter(function (f) { return f.lens === 'slips'; });
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].matches, ['could of', 'its a']);
  assert.equal(list[0].description, '“could of”: did you mean “could have”? “its a”: did you mean “it’s a”?');
  assert.equal(list[1].description, '“A apple”: did you mean “An apple”?');
  assert.equal(list[0].key, 'slips:slip|p2|could of,its a');
  var ignored = {};
  ignored[list[0].key] = true;
  assert.equal(Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, ignored).filter(function (f) { return f.lens === 'slips'; }).length, 1);
});

test('a consistency clash is one card, keyed by the clash, and one ignore sets it aside', function () {
  var list = Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {});
  var clash = list.filter(function (f) { return f.lens === 'consistency'; })[0];
  assert.equal(clash.key, 'consistency:consistency|p3|ise-ize');
  assert.deepEqual(clash.sides, [{ name: '-ise', count: 4 }, { name: '-ize', count: 2 }]);
  var ignored = {};
  ignored[clash.key] = true;
  assert.equal(Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, ignored).filter(function (f) { return f.lens === 'consistency'; }).length, 0);
});

test('echoes in one paragraph are one card; a style finding keeps what its remedy needs', function () {
  var list = Lab.worthALook(Lab.collect(LENS_INPUT), BLOCKS, {});
  var swap = list.filter(function (f) { return f.kind === 'swap'; })[0];
  assert.equal(swap.suggestion, 'use');
  assert.deepEqual(swap.matches, ['leverage']);
  assert.equal(swap.key, 'style:swap|p1|leverage');
  var echo = list.filter(function (f) { return f.kind === 'nearEcho'; });
  assert.equal(echo.length, 1);
  assert.deepEqual(echo[0].alsoIn, ['p1', 'p3'], 'where each word was first used, for Show me to mark it there too (U8)');
  assert.equal(list.filter(function (f) { return f.kind === 'passive'; })[0].key, 'passive|p2|was written', 'the Lab’s own keys are unchanged');
});

test('every lens has its colour class and a legend line, in the lenses’ order', function () {
  assert.equal(Lab.lensClass('style'), 'wo-lens-style');
  assert.equal(Lab.lensClass('grammar'), 'wo-lens-grammar');
  var lines = Lab.legend(['abstract', 'lab', 'style', 'lab', 'nonsense']);
  assert.deepEqual(lines.map(function (l) { return l.id; }), ['lab', 'style', 'abstract']);
  lines.forEach(function (l) {
    assert.equal(l.className, 'wo-lens-' + l.id);
    assert.ok(l.text.length > 10, l.id + ' has a legend line');
  });
  Lab.LENS_IDS.forEach(function (id) {
    assert.equal(Lab.legend([id]).length, 1, id + ' is a lens with a legend line');
  });
  assert.deepEqual(Lab.LENS_IDS.slice(0, 4), ['lab', 'style', 'echo', 'abstract']);
});

test('the phrase lens’s legend line names the author’s watch list too (writing help 4b)', function () {
  assert.match(Lab.legend(['phrases'])[0].text, /and your watch list$/);
});

test('a finding of a kind the Lab does not know is left out', function () {
  assert.deepEqual(Lab.worthALook([finding('mystery', 'p1', 'x')], BLOCKS, {}), []);
});

test('the draft key changes with the text, the ghosting, the take shown and the guides, and only then', function () {
  var doc = { id: 'd1', blocks: [{ id: 'a', variants: ['One.', 'Two.'], activeVariant: 0, ghosted: false }] };
  var key = Lab.draftKey(doc, ['orwell']);
  assert.equal(Lab.draftKey(doc, ['orwell']), key);
  assert.notEqual(Lab.draftKey(doc, ['orwell', 'strunk']), key);
  doc.blocks[0].activeVariant = 1;
  assert.notEqual(Lab.draftKey(doc, ['orwell']), key);
  doc.blocks[0].activeVariant = 0;
  doc.blocks[0].ghosted = true;
  assert.notEqual(Lab.draftKey(doc, ['orwell']), key);
  doc.blocks[0].ghosted = false;
  doc.blocks[0].variants[0] = 'One more.';
  assert.notEqual(Lab.draftKey(doc, ['orwell']), key);
  assert.notEqual(Lab.draftKey({ id: 'd2', blocks: [] }, []), Lab.draftKey({ id: 'd3', blocks: [] }, []));
  assert.equal(Lab.draftKey(null, []), '');
});

// Writing help, item 4a (issue #22): the phrase lists' findings, one card a paragraph, each a
// question; nothing the Lab or a style guide already says at the same words is said again.

var PHRASES = [
  { id: 'wordy', list: 'wordy', blockId: 'p1', index: 0, words: 'In the event of', question: '“In the event of”: would “if” do?' },
  { id: 'cliches', list: 'cliches', blockId: 'p1', index: 30, words: 'blessing in disguise', question: '“blessing in disguise”: a stock phrase. Can you say it your own way?' },
  { id: 'hedges', list: 'hedges', blockId: 'p3', index: 0, words: 'I would argue that', question: '“I would argue that”: a hedge. Do you need it?' },
  { id: 'wordy', list: 'wordy', blockId: 'p1', index: 60, words: 'at the end of the day', question: '“at the end of the day”: could it go?' },
  { id: 'wordy', list: 'wordy', blockId: 'p1', index: 90, words: 'Really', question: '“Really”: could it go?' },
  { id: 'wordy', list: 'wordy', blockId: 'p3', index: 40, words: 'in order to', question: '“in order to”: would “to” do?' }
];

test('a paragraph’s phrases are one card that asks each question, with a Show me and its legend line', function () {
  var lenses = {
    lab: [finding('filler', 'p1', 'really'), finding('filler', 'p3', 'in order to be')],
    style: [styleFinding('cut', 'p1', 'At the end of the day', { guideId: 'orwell', guideName: 'George Orwell' })],
    phrases: PHRASES
  };
  var list = Lab.worthALook(Lab.collect(lenses), BLOCKS, {}).filter(function (f) { return f.lens === 'phrases'; });
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].matches, ['In the event of', 'blessing in disguise'], 'what the Lab and the style guide say is not said again');
  assert.equal(list[0].description, '“In the event of”: would “if” do? “blessing in disguise”: a stock phrase. Can you say it your own way?');
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'a question, never a fix');
  assert.equal(list[0].key, 'phrases:phrase|p1|In the event of,blessing in disguise');
  assert.deepEqual(list[1].matches, ['I would argue that'], 'a phrase inside a Lab finding is not said again');
  assert.equal(Lab.legend(['phrases'])[0].className, 'wo-lens-phrases');
  assert.match(Lab.legend(['phrases'])[0].text, /wordy phrases, clichés, hedges/);
});

test('phrase cards rank with filler, after the Lab’s own and the style guides’', function () {
  var list = Lab.worthALook(Lab.collect({ lab: [finding('filler', 'p2', 'just')], phrases: PHRASES.slice(0, 1) }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['lab:filler', 'phrases:phrase']);
});

// Clear writing and marketing, slice CM2 (issue #42): claims that need proof are a lens of their
// own, one card a paragraph and kind (the green ones with their note), asked before filler.

var CLAIMS = [
  { kind: 'absolute', green: false, blockId: 'p1', index: 0, words: 'the best', question: '“the best”: by what measure?' },
  { kind: 'figure', green: false, blockId: 'p1', index: 20, words: '0.3 ACH', question: '“0.3 ACH”: where is it from?' },
  { kind: 'green', green: true, blockId: 'p1', index: 40, words: 'zero carbon', question: '“zero carbon”: measured?', note: 'The note.' },
  { kind: 'certified', green: true, blockId: 'p1', index: 60, words: 'Passivhaus certified', question: '“Passivhaus certified”: by whom?', note: 'The note.' }
];

test('a paragraph’s claims are a card for the claims and a card for the green ones, which carries the note', function () {
  var list = Lab.worthALook(Lab.collect({ claims: CLAIMS }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['claims:claim', 'claims:greenClaim']);
  assert.deepEqual(list[0].matches, ['the best', '0.3 ACH']);
  assert.equal(list[0].description, '“the best”: by what measure? “0.3 ACH”: where is it from?');
  assert.equal(list[0].note, undefined);
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'a question, never a fix');
  assert.equal(list[0].key, 'claims:claim|p1|the best,0.3 ACH');
  assert.deepEqual(list[1].matches, ['zero carbon', 'Passivhaus certified']);
  assert.equal(list[1].description, '“zero carbon”: measured? “Passivhaus certified”: by whom?');
  assert.equal(list[1].note, 'The note.');
  assert.equal(Lab.legend(['claims'])[0].className, 'wo-lens-claims');
  assert.match(Lab.legend(['claims'])[0].text, /^Claims that need proof/);
});

test('claims rank before filler and phrases, and a phrase inside a claim is not asked twice', function () {
  var phrases = [{ id: 'wordy', list: 'wordy', blockId: 'p1', index: 0, words: 'the best', question: '“the best”: could it go?' }];
  var list = Lab.worthALook(Lab.collect({ lab: [finding('filler', 'p2', 'just')], phrases: phrases, claims: CLAIMS.slice(0, 1) }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['claims:claim', 'lab:filler']);
  var style = [styleFinding('cut', 'p1', 'The best', { guideId: 'orwell', guideName: 'George Orwell' })];
  var said = Lab.worthALook(Lab.collect({ style: style, claims: CLAIMS.slice(0, 1) }), BLOCKS, {});
  assert.deepEqual(said.map(function (f) { return f.lens; }), ['claims', 'style'], 'a claim is asked even where a guide flags the words');
});

// Clear writing and marketing, slice CM3 (issue #42): a spec or feature with no "so what" is a
// lens of its own, one card a paragraph naming its words once, asked after the claims and before
// filler. The same figure may be a claim (where is it from?) and a benefit card (so what?).

var BENEFITS = [
  { kind: 'benefit', blockId: 'p1', index: 20, words: '0.3 ACH', question: '“0.3 ACH”: so what does that let them do or feel?' },
  { kind: 'benefit', blockId: 'p1', index: 50, words: 'MVHR', question: '“MVHR”: so what does that let them do or feel?' }
];

test('a paragraph’s specs with no “so what” are one card that names each once', function () {
  var list = Lab.worthALook(Lab.collect({ benefits: BENEFITS }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['benefits:benefit']);
  assert.deepEqual(list[0].matches, ['0.3 ACH', 'MVHR']);
  assert.equal(list[0].description, '“0.3 ACH”, “MVHR”: so what does that let them do or feel?');
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'a question, never a fix');
  assert.equal(list[0].key, 'benefits:benefit|p1|0.3 ACH,MVHR');
  assert.equal(Lab.legend(['benefits'])[0].className, 'wo-lens-benefits');
  assert.match(Lab.legend(['benefits'])[0].text, /^Feature or benefit/);
});

test('a figure can be a claim and a benefit card, asked in different words; both rank before filler', function () {
  var list = Lab.worthALook(Lab.collect({ lab: [finding('filler', 'p2', 'just')], claims: CLAIMS.slice(1, 2), benefits: BENEFITS.slice(0, 1) }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['claims:claim', 'benefits:benefit', 'lab:filler']);
  assert.notEqual(list[0].description, list[1].description);
});

// Clear writing and marketing, slice CM4 (issue #42): jargon is a lens of its own, one card a
// paragraph carrying each term's gloss; "compared with what?" is another, naming its figures once.
// A figure already asked "where is it from?" on a claim card is asked "compared with what?" there
// as a second line, not on a card of its own, so a spec line isn't swamped.

var JARGON = [
  { kind: 'jargon', blockId: 'p1', index: 4, words: 'U-value', term: 'U-value', gloss: 'How fast heat leaks.', question: '“U-value”: will a homeowner know it? In plain English: How fast heat leaks.' },
  { kind: 'jargon', blockId: 'p1', index: 30, words: 'MVHR', term: 'MVHR', gloss: 'Fresh air.', question: '“MVHR”: will a homeowner know it? In plain English: Fresh air.' }
];

var COMPARES = [
  { kind: 'compare', blockId: 'p1', index: 20, words: '0.3 ACH', question: '“0.3 ACH”: compared with what?' },
  { kind: 'compare', blockId: 'p2', index: 5, words: '15 kWh/m²a', question: '“15 kWh/m²a”: compared with what?' }
];

test('a paragraph’s jargon is one card with each term’s gloss', function () {
  var list = Lab.worthALook(Lab.collect({ jargon: JARGON }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['jargon:jargon']);
  assert.deepEqual(list[0].matches, ['U-value', 'MVHR']);
  assert.equal(list[0].description, JARGON[0].question + ' ' + JARGON[1].question);
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' });
  assert.equal(Lab.legend(['jargon'])[0].className, 'wo-lens-jargon');
  assert.match(Lab.legend(['jargon'])[0].text, /^Jargon/);
});

test('a figure with nothing to compare it with is one card a paragraph naming each figure once', function () {
  var list = Lab.worthALook(Lab.collect({ compare: COMPARES }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.blockId; }), ['compare:compare:p1', 'compare:compare:p2']);
  assert.equal(list[0].description, '“0.3 ACH”: compared with what? A typical home, the regulations, the Passivhaus limit, or what they have now?');
  assert.match(Lab.legend(['compare'])[0].text, /^Compared with what\?/);
});

test('a figure on a claim card is asked “compared with what?” there, not on a card of its own', function () {
  var list = Lab.worthALook(Lab.collect({ claims: CLAIMS.slice(1, 2), compare: COMPARES }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.blockId; }), ['claims:p1', 'compare:p2']);
  assert.equal(list[0].description, '“0.3 ACH”: where is it from? And compared with what?');
  assert.deepEqual(list[0].matches, ['0.3 ACH']);
  assert.equal(CLAIMS[1].question, '“0.3 ACH”: where is it from?', 'the claim itself is left as it was');
});

// Writing help, item 3 (issue #22): the rhythm view's repeated openers are Lab questions in their
// own lens, one card a paragraph, Show me as the remedy.
test('a paragraph’s repeated openers are one rhythm card that asks each question, with Show me and a legend line', function () {
  var rhythm = [
    { blockId: 'p2', words: 'I', from: 0, to: 2, question: '“I” opens 3 sentences in a row: is the repeat meant?' },
    { blockId: 'p2', words: 'So', from: 4, to: 5, question: '“So” opens 2 sentences in a row: is the repeat meant?' },
    { blockId: 'p3', words: 'The council', from: 0, to: 1, question: '“The council” opens 2 sentences in a row: is the repeat meant?' }
  ];
  var list = Lab.worthALook(Lab.collect({ rhythm: rhythm }), BLOCKS, {});
  assert.equal(list.length, 2);
  assert.equal(list[0].lens, 'rhythm');
  assert.equal(list[0].kind, 'opener');
  assert.equal(list[0].paragraph, 3);
  assert.deepEqual(list[0].matches, ['I', 'So']);
  assert.equal(list[0].description, '“I” opens 3 sentences in a row: is the repeat meant? “So” opens 2 sentences in a row: is the repeat meant?');
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'an opener is a question: never a rewrite');
  assert.equal(list[0].key, 'rhythm:opener|p2|I,So');
  assert.match(Lab.legend(['rhythm'])[0].text, /^Rhythm: /);
  assert.equal(Lab.legend(['rhythm'])[0].className, 'wo-lens-rhythm');
  var ignored = {};
  ignored[list[0].key] = true;
  assert.equal(Lab.worthALook(Lab.collect({ rhythm: rhythm }), BLOCKS, ignored).length, 1);
});

// Writing help, item 6 (issue #22): "Used often", the words and phrases used often across the
// draft, are Lab questions in their own lens: one card each, placed at the first paragraph it is
// in, carrying every paragraph so Show me can go to each, and never offering other words.
test('each word or phrase used often is one card in its own lens, with Show me and every paragraph it is in', function () {
  var repeats = [
    { kind: 'word', words: 'garden', count: 3, blockIds: ['p2', 'p3'] },
    { kind: 'phrase', words: 'net zero', count: 3, blockIds: ['p3'] }
  ];
  var list = Lab.worthALook(Lab.collect({ repeats: repeats }), BLOCKS, {});
  assert.equal(list.length, 2);
  assert.equal(list[0].lens, 'repeats');
  assert.equal(list[0].kind, 'usedOften');
  assert.equal(list[0].paragraph, 3);
  assert.deepEqual(list[0].matches, ['garden']);
  assert.deepEqual(list[0].blockIds, ['p2', 'p3']);
  assert.equal(list[0].description, '“garden”: used 3 times, in ¶ 3 and 4. Is each one needed?');
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'used often is a question: never other words');
  assert.equal(list[0].key, 'repeats:usedOften|p2|garden');
  assert.match(Lab.legend(['repeats'])[0].text, /^Used often: /);
  assert.equal(Lab.legend(['repeats'])[0].className, 'wo-lens-repeats');
});

test('used often ranks below every other question in the list', function () {
  var list = Lab.worthALook(Lab.collect({
    repeats: [{ kind: 'word', words: 'garden', count: 3, blockIds: ['p1'] }],
    echo: [{ secondBlockId: 'p2', word: 'quiet' }],
    lab: [{ kind: 'adverb', blockId: 'p3', match: 'quickly', severity: 'info' }]
  }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens; }), ['echo', 'lab', 'repeats']);
});

// Writing help, item 7 (issue #22): the stumbles the author marks while the draft is read aloud
// are kept as Lab findings in their own lens: one card a paragraph, the sentences quoted, Show me
// to go there, and never other words.
test('the stumbles marked while listening are one card a paragraph in their own lens, with Show me', function () {
  var stumbles = [
    { blockId: 'p2', sentenceIndex: 0, text: 'The thing which was the thing.' },
    { blockId: 'p2', sentenceIndex: 2, text: 'Clunky, it was.' },
    { blockId: 'p3', sentenceIndex: 0, text: 'Again.' }
  ];
  var list = Lab.worthALook(Lab.collect({ stumbles: stumbles }), BLOCKS, {});
  assert.equal(list.length, 2);
  assert.equal(list[0].lens, 'stumbles');
  assert.equal(list[0].kind, 'stumble');
  assert.equal(list[0].paragraph, 3);
  assert.deepEqual(list[0].matches, ['The thing which was the thing.', 'Clunky, it was.']);
  assert.equal(list[0].description, 'You stumbled here when it was read aloud: “The thing which was the thing.”, “Clunky, it was.”. Read it again.');
  assert.deepEqual(list[0].remedy, { id: 'show', label: 'Show me' }, 'a stumble is shown: never other words');
  assert.match(Lab.legend(['stumbles'])[0].text, /^Read aloud: /);
  assert.equal(Lab.legend(['stumbles'])[0].className, 'wo-lens-stumbles');
});

test('a stumble ranks with a long sentence, above the questions the rules ask', function () {
  var list = Lab.worthALook(Lab.collect({
    stumbles: [{ blockId: 'p3', sentenceIndex: 0, text: 'Again.' }],
    echo: [{ secondBlockId: 'p1', word: 'quiet' }],
    lab: [{ kind: 'passive', blockId: 'p1', match: 'was written', severity: 'info' }]
  }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens; }), ['stumbles', 'lab', 'echo']);
});

// Clear writing and marketing, slice CM5 (issue #42): point first is a lens of its own, one card
// a paragraph (the opening, or a section's first paragraph) carrying its questions, ranked high:
// a draft that buries its point loses the skimmer before any word matters.

var POINTS = [
  { kind: 'opening', blockId: 'p1', words: 'In today’s world, homes matter.', questions: ['“In today’s world”: a slow start. Could you open with the point instead?', 'The opening doesn’t say your one thing yet: “Warm homes”. Could the first sentence say it?'] },
  { kind: 'section', blockId: 'p3', words: 'Our directors met in 1998.', questions: ['This section’s first sentence doesn’t touch your one thing: “Warm homes”. How does it serve that point?'] }
];

test('the point’s findings are one card a paragraph, with every question, before filler', function () {
  var list = Lab.worthALook(Lab.collect({ lab: [finding('filler', 'p2', 'just')], point: POINTS }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.blockId; }), ['point:point:p1', 'point:point:p3', 'lab:filler:p2']);
  assert.equal(list[0].description, POINTS[0].questions.join(' '));
  assert.deepEqual(list[0].matches, ['In today’s world, homes matter.']);
  assert.equal(list[0].key, 'point:point|p1|In today’s world, homes matter.');
  assert.equal(Lab.legend(['point'])[0].className, 'wo-lens-point');
  assert.match(Lab.legend(['point'])[0].text, /^Point first/);
});

// Specific, and a strong end (issue #42, slice CM6): vague words are one card a paragraph naming
// each word, and a phrase-list card on the same words gives way to it; the weak ending is its own
// lens, one card for the last paragraph with its questions.

var VAGUE = [
  { kind: 'vague', blockId: 'p1', index: 0, words: 'a number of', question: '“a number of”: how much, how many, or what exactly? Give the number or the telling detail.' },
  { kind: 'vague', blockId: 'p1', index: 30, words: 'significantly', question: '“significantly”: how much, how many, or what exactly? Give the number or the telling detail.' }
];

test('a paragraph’s vague words are one card, and the phrase lists’ card on the same words gives way', function () {
  var phrase = { kind: 'phrase', list: 'wordy', blockId: 'p1', index: 0, words: 'a number of', question: '“a number of”: wordy.' };
  var list = Lab.worthALook(Lab.collect({ vague: VAGUE, phrases: [phrase] }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['vague:vague']);
  assert.equal(list[0].description, '“a number of”, “significantly”: how much, how many, or what exactly? Give the number or the telling detail.');
  assert.match(Lab.legend(['vague'])[0].text, /^Specific/);
  assert.equal(Lab.legend(['vague'])[0].className, 'wo-lens-vague');
});

test('the weak ending is one card with its questions', function () {
  var ending = [{ kind: 'ending', blockId: 'p3', words: 'Any questions?', questions: ['A weak ending.', 'Your call to action is missing.'] }];
  var list = Lab.worthALook(Lab.collect({ end: ending }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.blockId; }), ['end:ending:p3']);
  assert.equal(list[0].description, 'A weak ending. Your call to action is missing.');
  assert.match(Lab.legend(['end'])[0].text, /^A strong end/);
});

// Slice U11c (the owner, 13 December 2026: "Show me can be undone"): a lens that marks the page
// while it is ticked keeps its marks until it is unticked, and its cards say so in a line.
test('the lenses that mark the page while ticked say how to clear their marks; the others say nothing', function () {
  assert.equal(Lab.untickNote('abstract'), 'Untick the lens to clear these marks');
  assert.equal(Lab.untickNote('rhythm'), 'Untick the lens to clear these marks');
  ['lab', 'style', 'echo', 'claims', 'repeats', 'slips', undefined].forEach(function (lens) {
    assert.equal(Lab.untickNote(lens), '', String(lens));
  });
});

// Balance the sources (issue #42, slice CM13): GOV.UK's buzzwords, the piece with nothing
// concrete to stick and the long first sentence join the list like any other lens.
test('a paragraph’s buzzwords are one card, and the phrase lists’ GOV.UK card on the same words gives way', function () {
  var buzz = [
    { kind: 'buzzword', blockId: 'p1', index: 3, words: 'deliver', question: '“deliver”: would “make” or “create” do?' },
    { kind: 'buzzword', blockId: 'p1', index: 20, words: 'robust', question: '“robust”: would “well thought out” or “comprehensive” do?' }
  ];
  var phrase = { kind: 'phrase', list: 'govuk', blockId: 'p1', index: 40, words: 'going forward', question: 'GOV.UK.' };
  var again = { kind: 'phrase', list: 'govuk', blockId: 'p1', index: 3, words: 'deliver', question: 'GOV.UK.' };
  var list = Lab.worthALook(Lab.collect({ buzzwords: buzz, phrases: [phrase, again] }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['phrases:phrase', 'buzzwords:buzzword']);
  var card = list.filter(function (f) { return f.lens === 'buzzwords'; })[0];
  assert.equal(card.description, '“deliver”: would “make” or “create” do? “robust”: would “well thought out” or “comprehensive” do?');
  assert.deepEqual(card.matches, ['deliver', 'robust']);
  assert.match(Lab.legend(['buzzwords'])[0].text, /^Buzzwords: GOV\.UK’s words to avoid/);
});

test('the piece with nothing concrete and the long first sentence are one card each', function () {
  var stick = [{ kind: 'concrete', blockId: 'p1', index: 0, words: '', question: 'No example, no number and no story.' }];
  var opener = [{ kind: 'firstSentence', blockId: 'p1', index: 0, words: 'A long one.', wordCount: 22, question: 'The first sentence runs to 22 words.' }];
  var list = Lab.worthALook(Lab.collect({ stick: stick, opening: opener }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.description; }), [
    'opening:firstSentence:The first sentence runs to 22 words.',
    'stick:concrete:No example, no number and no story.'
  ]);
  assert.equal(list[0].wordCount, 22, 'the word count goes with it, for the margin note');
  assert.equal(list[0].remedy.id, 'show');
  assert.match(Lab.legend(['stick'])[0].text, /^Concrete: /);
  assert.match(Lab.legend(['opening'])[0].text, /^A short opener: /);
});

test('a paragraph’s signs of bad strategy are one card, and a phrase-list card on the same words gives way (issue #147, TS1)', function () {
  var bad = [
    { kind: 'badStrategy', blockId: 'p1', words: 'be the leading firm', question: 'That’s a goal, not a strategy.' },
    { kind: 'badStrategy', blockId: 'p1', words: 'excellence', question: '“excellence”: fluff.' }
  ];
  var phrase = { kind: 'phrase', list: 'cliches', blockId: 'p1', index: 30, words: 'excellence', question: 'A cliché.' };
  var list = Lab.worthALook(Lab.collect({ badStrategy: bad, phrases: [phrase] }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.description; }), [
    'badStrategy:badStrategy:That’s a goal, not a strategy. “excellence”: fluff.'
  ]);
  assert.deepEqual(list[0].matches, ['be the leading firm', 'excellence']);
  assert.equal(list[0].remedy.id, 'show');
  assert.match(Lab.legend(['badStrategy'])[0].text, /^Bad strategy \(after Rumelt\): /);
});

test('a paragraph’s positioning questions are one card, and a phrase-list card on the same words gives way (issue #147, TS3)', function () {
  var found = [
    { kind: 'positioning', blockId: 'p1', words: 'eco', question: 'Your positioning card says to avoid “eco”.' },
    { kind: 'positioning', blockId: 'p1', words: 'cutting-edge', question: 'Your positioning card says to avoid “cutting-edge”.' }
  ];
  var phrase = { kind: 'phrase', list: 'cliches', blockId: 'p1', index: 30, words: 'cutting-edge', question: 'A cliché.' };
  var list = Lab.worthALook(Lab.collect({ positioning: found, phrases: [phrase] }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.description; }), [
    'positioning:positioning:Your positioning card says to avoid “eco”. Your positioning card says to avoid “cutting-edge”.'
  ]);
  assert.match(Lab.legend(['positioning'])[0].text, /^Positioning: /);
});

test('a word the positioning card lists as a rival’s is the positioning lens’s, its own card a paragraph (issue #166, ML2)', function () {
  var found = [
    { kind: 'positioning', blockId: 'p1', words: 'eco', question: 'Avoid “eco”.' },
    { kind: 'rivalWord', blockId: 'p1', words: 'certified', question: 'A rival’s word: “certified”.' },
    { kind: 'rivalWord', blockId: 'p1', words: 'fast', question: 'A rival’s word: “fast”.' }
  ];
  var list = Lab.worthALook(Lab.collect({ positioning: found }), BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind + ':' + f.description; }), [
    'positioning:positioning:Avoid “eco”.',
    'positioning:rivalWord:A rival’s word: “certified”. A rival’s word: “fast”.'
  ]);
});

// DR4 (issue #21): a card's ¶ counts only text paragraphs and list items (Preflight.numbered),
// while the cards keep the page's order, a heading's finding among them.
test('a card\'s ¶ number skips the title and headings, and the cards keep the page\'s order', function () {
  var page = ['title', 'p1', 'h2', 'p2'];
  var numbered = ['p1', 'p2'];
  var list = Lab.worthALook([
    finding('filler', 'p2', 'very'),
    finding('filler', 'h2', 'really'),
    finding('filler', 'p1', 'just')
  ], page, {}, numbered);
  assert.deepEqual(list.map(function (f) { return [f.blockId, f.paragraph]; }), [['p1', 1], ['h2', 0], ['p2', 2]]);
  assert.deepEqual(Lab.worthALook([finding('filler', 'p2', 'very')], page, {}).map(function (f) { return f.paragraph; }), [4],
    'without a numbered list, every block is numbered as before');
});

// The focused-writing review (stream #259, F2): a long sentence's card quotes it (FW-10), the Lab
// folded to one card on a phone says where it is (FW-10), and Ghost these says what it did (FW-12).
var HERON = 'There is a heron that stands on the same lock gate nearly every day, and a man who paints the same bridge in every kind of weather.';

test('a long sentence\'s card quotes its first dozen words (FW-10)', function () {
  assert.equal(Lab.firstWords(HERON, 12), 'There is a heron that stands on the same lock gate nearly…');
  assert.equal(Lab.firstWords('Short one.', 12), 'Short one.');
  assert.equal(Lab.firstWords('  One   two  three ', 2), 'One two…');
  var shown = Lab.worthALook([
    finding('longSentence', 'p3', HERON, { wordCount: 27 }),
    finding('veryLongSentence', 'p2', HERON + ' ' + HERON, { wordCount: 54 }),
    finding('filler', 'p1', 'just')
  ], BLOCKS, {});
  assert.deepEqual(shown.map(function (f) { return f.quote; }), [
    'There is a heron that stands on the same lock gate nearly…',
    'There is a heron that stands on the same lock gate nearly…',
    undefined
  ]);
  assert.equal(shown[1].description, 'A long sentence: 27 words.', 'what the card says is as it was');
});

test('the folded Lab says which finding of how many, and what comes next (FW-10)', function () {
  var list = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
  assert.deepEqual(Lab.foldPlace(list, 'b'), { index: 1, total: 3, label: '2 of 3', all: 'All 3' });
  assert.equal(Lab.foldPlace(list, 'gone'), null);
  assert.equal(Lab.foldNext(list, 'a').key, 'b');
  assert.equal(Lab.foldNext(list, 'c').key, 'a', 'after the last, the first');
  assert.equal(Lab.foldNext(list, 'gone').key, 'a');
  assert.equal(Lab.foldNext([], 'a'), null);
});

test('when the folded finding has gone, the one now in its place is shown (FW-10)', function () {
  var list = [{ key: 'a' }, { key: 'c' }];
  assert.equal(Lab.foldKept(list, 'a', 0).key, 'a', 'still there');
  assert.equal(Lab.foldKept(list, 'b', 1).key, 'c', 'the next took its place');
  assert.equal(Lab.foldKept(list, 'z', 5).key, 'c', 'past the end: the last');
  assert.equal(Lab.foldKept([], 'a', 0), null);
});

test('Ghost these says how many words went (FW-12)', function () {
  assert.equal(Lab.ghostedNote(['basically', 'really', 'very']), '3 words ghosted');
  assert.equal(Lab.ghostedNote(['really']), '1 word ghosted');
  assert.equal(Lab.ghostedNote(['sort of', 'really']), '3 words ghosted', 'a phrase counts each of its words');
  assert.equal(Lab.ghostedNote([]), '');
});

test('the ghosts just made are those that were not there before, in the page\'s order (FW-12)', function () {
  assert.deepEqual(Lab.addedAt(['old'], ['basically', 'old', 'really']), [0, 2]);
  assert.deepEqual(Lab.addedAt([], ['really']), [0]);
  assert.deepEqual(Lab.addedAt(['really'], ['really', 'really']), [1], 'the same word twice: the later one is new');
  assert.deepEqual(Lab.addedAt(['a', 'b'], ['a', 'b']), []);
});
