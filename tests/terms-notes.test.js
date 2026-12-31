'use strict';

// A note to develop, [? find a reference], and a term, [= thermal bridge], typed in the flow (stream #420, brief
// T1; ADR 0097): how they are read, what the counts and every way out make of them, and Find. The page is in
// tests/terms-notes.e2e.test.js, and real keys, copies and paper in tests/terms-notes.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-plain.js');
var Docx = require('../src/docx.js');
var Find = require('../src/find.js');
var FlowMarks = require('../src/flow-marks.js');
var FormatMarks = require('../src/format-marks.js');
var Guides = require('../src/style-guides.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var OfflineTakes = require('../src/offline-takes.js');
var OverflowCards = require('../src/overflow-cards.js');
var AiProviders = require('../src/ai-providers.js');
var Alternatives = require('../src/alternatives.js');
var Clips = require('../src/clips.js');
var Publish = require('../src/publishing.js');
var Runs = require('../src/inline-runs.js');
var draft = require('./helpers/noted-draft.js');

function doc(md) { return Core.parseWorkingMarkdown(md, { title: 'Report', meta: { references: draft.REFERENCES } }); }
function clean(md) { return Core.resolveInlineClean(md); }

/** What the reader makes of a line: each note as { note }, each term as { term }, and the words between. */
function read(md) {
  return Runs.whole(Runs.parseInlineRuns(md)).map(function (r) {
    return r.develop ? { note: r.develop } : r.term ? { term: r.text } : r.text;
  });
}

/* How they are read --------------------------------------------------------------------------- */

test('a note and a term are read, whatever spaces they are typed with', function () {
  assert.deepEqual(read('a [? find it] b [= thermal bridge].'), ['a ', { note: '[? find it]' }, ' b ', { term: 'thermal bridge' }, '.']);
  assert.deepEqual(read('[?  two  spaces ][=\u00a0x]'), [{ note: '[?  two  spaces ]' }, { term: 'x' }]);
});

test('what is no mark is typed text, as before', function () {
  ['[?]', '[=]', '[? ]', '[=  ]', '[ ]', '[x]', '- [ ] a task', '[?!]', '[?1820]', '[=x]', '[? never closes', 'a [= never', '[? see [1 for it]', '\\[? typed\\]', '\\[= typed\\]'].forEach(function (md) {
    assert.ok(Runs.whole(Runs.parseInlineRuns(md)).every(function (r) { return !r.develop && !r.term; }), md);
    assert.equal(clean('a ' + md + ' b'), 'a ' + md + ' b', md);
  });
  assert.deepEqual(read('\\\\[? a note after a typed backslash]').pop(), { note: '[? a note after a typed backslash]' });
});

test('a mark followed by an address in brackets is a link, and by other brackets is not', function () {
  ['[= x](https://e.org/)', '[? x](https://e.org/)'].forEach(function (md) {
    var runs = Runs.parseInlineRuns(md);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].href, 'https://e.org/', md);
    assert.equal(clean(md), md);
  });
  assert.equal(clean('a [= wall](thick, cold)'), 'a wall(thick, cold)');
  assert.equal(clean('a [? who](Smith 2019)'), 'a (Smith 2019)');
});

test('a note ends at its matching bracket, and can hold brackets, a citation or a link', function () {
  assert.equal(clean('Cold [? see [@smith2019, p. 4] and [this](https://e.org/) and a[0]] corner'), 'Cold corner');
  assert.equal(clean('Cold [? an odd \\] one] corner'), 'Cold corner');
});

test('a note holds no take, ghost, side note or other note: what is in it is its own words', function () {
  var md = 'a [? {x || y} {~~z~~} ^[n] [? m] [= t]] b';
  assert.deepEqual(Core.parseInlineTokens(md), [{ kind: 'text', value: md }]);
  assert.deepEqual(read(md), ['a ', { note: '[? {x || y} {~~z~~} ^[n] [? m] [= t]]' }, ' b']);
  assert.equal(clean(md), 'a b');
  assert.equal(Core.newGhostHolds('a [? find ', 'this', ' out] b'), false, 'so its words can\'t be ghosted');
  assert.equal(Core.newTakesHold([{ kind: 'text', value: 'a [? find ' }, { kind: 'alt', options: ['this', 'that'], active: 0 }, { kind: 'text', value: ' out]' }]), false);
});

test('code, equations and pictures hold no marks', function () {
  ['`[? x]` and ``[= `y`]``', '$a[= b]$ and $$c [? d]$$', '![a [? b](p.png)'].forEach(function (md) { assert.equal(clean(md), md); });
  assert.equal(clean('[? is it `a]b`, or [c]?] so'), clean('[? is it `a]b`, or [c]?] so'));
});

test('a side note keeps its caret, a margin note and a new thought their names', function () {
  assert.equal(Core.resolveInlineClean('a^[? really] b', { keepNotes: true }), 'a^[? really] b', 'a side note that opens with a question mark');
  assert.equal(Core.resolveInlineClean('a [= b]{.marginnote} [? c]{.newthought}', { keepNotes: true }), 'a [= b]{.marginnote} [? c]{.newthought}');
  assert.equal(clean('12 m^2^[? which?] of it'), '12 m^2^ of it', 'straight after a raised word it is a note to develop');
  assert.equal(clean('12 m^2^[= net] of it'), '12 m^2^net of it');
});

test('bold and italic go round them and through them', function () {
  assert.equal(clean('**cold [? where] corner**'), '**cold corner**');
  assert.equal(clean('*a [= **thermal** bridge]*'), '*a **thermal** bridge*');
  var runs = Runs.parseInlineRuns('**a [= b] [? c]** ~~d [= e]~~');
  assert.deepEqual(runs.filter(function (r) { return r.text === 'b'; }).map(function (r) { return [r.bold, r.term.bold]; }), [[true, true]]);
  assert.equal(runs.find(function (r) { return r.develop; }).bold, true);
  assert.equal(runs.find(function (r) { return r.text === 'e'; }).strike, true);
  assert.deepEqual(read('**very **[? a *star] and * another'), ['very ', { note: '[? a *star]' }, ' and * another'], 'the app\'s older reading finds them too');
  assert.deepEqual(read('a * b [? c * d] e'), ['a * b ', { note: '[? c * d]' }, ' e'], 'and never breaks one');
});

/* Taking them off ----------------------------------------------------------------------------- */

test('a note taken out leaves no double space, and none before what closes', function () {
  var cases = {
    'word [? n] word': 'word word',
    'word[? n] word': 'word word',
    'word [? n]word': 'word word',
    'word [? n].': 'word.',
    'word [? n], and': 'word, and',
    '(word [? n])': '(word)',
    '\u201cword [? n]\u201d': '\u201cword\u201d',
    '"word [? n]" and': '"word" and',
    'word [? n]\u2026': 'word\u2026',
    '[? n] Word': 'Word',
    'Word. [? n]': 'Word.',
    '[? n]': '',
    'a [? n] [? m] b': 'a b',
    'a [? n][? m].': 'a.',
    'a [? n] {~~g~~} b': 'a b',
    'a [? n]{b || c} d': 'a b d',
    'a [? n] [@smith2019].': 'a [@smith2019].',
    'one [? n]\\\ntwo': 'one\\\ntwo',
    'one\\\n[? n]\\\ntwo': 'one\\\ntwo'
  };
  Object.keys(cases).forEach(function (md) { assert.equal(clean(md), cases[md], md); });
});

test('notes inside other things go too, and a side note that was only one goes whole', function () {
  function kept(md) { return Core.resolveInlineClean(md, { keepNotes: true }); }
  assert.equal(kept('a^[b [? n]] c'), 'a^[b] c');
  assert.equal(kept('a^[[? n] b] c'), 'a^[b] c');
  assert.equal(kept('a^[[? n]] c'), 'a c');
  assert.equal(kept('a [? n]^[b]'), 'a^[b]', 'the number stands by its word');
  assert.equal(kept('a [[? n] b]{.marginnote} [c [= d]]{.newthought} e'), 'a [b]{.marginnote} [c d]{.newthought} e');
  assert.equal(kept('{a^[b [? n]] || c}'), 'a^[b]');
  assert.equal(kept('^[]'), '^[]', 'an empty side note of the writer\'s own stays');
});

test('a term leaves its words, whatever is in them', function () {
  assert.equal(clean('[= thermal {bridge || path}] and [= U-value [@iso]] and [= a [= b]]'), 'thermal bridge and U-value [@iso] and a b');
  assert.equal(clean('[= a [? n] b] c'), 'a b c');
  assert.equal(clean('**a**[= **b**]'), '**ab**', 'bold that touches is one run');
});

test('the marks can be asked for, for a place in the app that shows them', function () {
  assert.equal(Core.resolveInlineClean('a [? n] {[= b] || c}', { keepMarks: true }), 'a [? n] [= b]');
});

test('the spaces that go with a note, in words about to leave the page', function () {
  var G = FlowMarks.GONE;
  var cases = [['a # b', [1]], ['a#b', []], ['a # # b', [1, 3]], ['a # #.', [1, 3]], ['a #.', [1]], ['a #\u200B', [1]], ['# a', [1]], ['a #b', []], ['a #\nb', [1]], ['a\u00a0#\u201d', [1]], ['a', []], ['#', []]];
  cases.forEach(function (c) { assert.deepEqual(FlowMarks.spacesWith(c[0].replace(/#/g, G)), c[1], c[0]); });
});

/* The working .md ----------------------------------------------------------------------------- */

test('both are saved exactly as typed, and opening the file gives the same draft', function () {
  var piece = doc(draft.MD);
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(draft.MD)), draft.MD);
  var again = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(piece));
  assert.deepEqual(again.blocks.map(function (b) { return [b.type, b.variants]; }), piece.blocks.map(function (b) { return [b.type, b.variants]; }));
  piece.blocks.forEach(function (b) {
    b.variants.forEach(function (v) { if (b.type !== 'code') assert.equal(Core.serializeInlineTokens(Core.parseInlineTokens(v)), v); });
  });
});

test('a note alone on its line before a colon and a word is no link definition', function () {
  var md = 'Start\n\n[? source]: tbd\n\n[= sill]: wood\n';
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(md)).trim(), md.trim());
});

test('a title taken from a heading leaves the note out and keeps the term\'s words', function () {
  assert.equal(Core.parseWorkingMarkdown('# The [= sill] [? better title]\n\nx').title, 'The sill');
  assert.equal(Core.parseWorkingMarkdown('# [? a title]\n\n# Two').title, 'Two');
  assert.match(Latex.exportLatex(Core.parseWorkingMarkdown('# The [= m^2^] [? better]\n\nx')), /\\title\{The m\\textsuperscript\{2\}\}/);
});

/* The ways out -------------------------------------------------------------------------------- */

var WAYS = {
  'clean Markdown': function (d) { return Core.serializeCleanMarkdown(d); },
  'CriticMarkup for review': function (d) { return Critic.markdown(d, Core); },
  Word: function (d) { return Buffer.from(Docx.exportDocxBytes(d)).toString('latin1'); },
  'LaTeX article (and the PDF, compiled from it)': function (d) { return Latex.exportLatex(d); },
  'LaTeX Tufte book': function (d) { return Notes.tufteLatex(d, Core, 'book'); },
  'LaTeX Tufte handout': function (d) { return Notes.tufteLatex(d, Core, 'handout'); },
  'the HTML page': function (d) { return Notes.html(d, Core, Publish.renderHtmlRuns); },
  'Copy as HTML': function (d) { return Notes.plainHtml(d, Core, Publish.renderHtmlRuns); },
  'Copy for LinkedIn': function (d) { return Publish.formatDraftForLinkedin(d).text; }
};

Object.keys(WAYS).forEach(function (name) {
  test(name + ': as if the notes had never been typed and the terms had been plain words', function () {
    var out = WAYS[name](doc(draft.MD));
    assert.equal(out, WAYS[name](doc(draft.PLAIN)));
    ['find a reference', 'only a note', 'which standard', 'whose', 'or frame', '[@jones2020', 'cite{jones2020', 'Jones (2020)', 'Jones, 2020'].forEach(function (words) { assert.equal(out.indexOf(words), -1, words); });
    assert.ok(/thermal bridge/.test(out));
  });
});

test('neither the words counted nor the paragraphs read aloud know of a note; a term\'s words are in both', function () {
  var noted = Core.computeDocumentStats(doc(draft.MD));
  var plain = Core.computeDocumentStats(doc(draft.PLAIN));
  ['activeWords', 'ghostedWords', 'readingTimeMinutes'].forEach(function (k) { assert.equal(noted[k], plain[k], k); });
  assert.equal(Core.computeDocumentStats(doc('One [? two three] [= four five]')).activeWords, 3);
  assert.equal(Core.computeDocumentStats(doc('One `[? two]` \\[? three]')).activeWords, 3, 'typed as such, they are words');
  function said(md) { return Guides.buildEarScript(doc(md)).map(function (c) { return c.text; }); }
  assert.deepEqual(said(draft.MD), said(draft.PLAIN));
});

test('a citation in a note puts nothing in the reference list; one in a term does', function () {
  assert.deepEqual(Core.citedKeys(doc('a [? see [@jones2020]] b')).found, []);
  assert.deepEqual(Core.citedKeys(doc('a [? see @jones2020] b')).found, []);
  assert.deepEqual(Core.citedKeys(doc('a [= wall [@jones2020]] b')).found, ['jones2020']);
});

test('nothing of a note is sent to an AI provider: not for takes, nor for trims', async function () {
  var piece = doc('Before [? secret one].\n\nThe {cold [? secret two] || warm} [? secret three] corner of the [= sill].\n\nAfter.');
  var tokens = Core.parseInlineTokens(piece.blocks[1].variants[0]);
  var about = OfflineTakes.buildAlternativeContext(piece, { blockId: piece.blocks[1].id, mode: 'inline', targetText: tokens[1].options[0], tokens: tokens, tokenIndex: 1 });
  assert.equal(about, 'Title: Report\n\nBefore.\n\nThe <<cold>> corner of the sill.\n\nAfter.');
  var sent = '';
  await AiProviders.requestAiTrims({ provider: 'anthropic', apiKey: 'k', model: 'm', blocks: piece.blocks, targetPercent: 20 }, async function () {
    sent += JSON.stringify(Array.from(arguments));
    return { ok: true, status: 200, json: async function () { return { content: [{ type: 'text', text: '[]' }] }; }, text: async function () { return '{"content":[{"type":"text","text":"[]"}]}'; } };
  }).catch(function () { /* the made-up answer's shape is not what is tested */ });
  assert.ok(sent.indexOf('corner of the sill') !== -1, 'the paragraph went');
  assert.equal(sent.indexOf('secret'), -1);
});

/* In the app ---------------------------------------------------------------------------------- */

test('Find finds the words of both, with the marks counted as the page shows them, and Replace keeps the marks', function () {
  var md = 'A [? find a reference] for the [= **thermal** bridge] {x || y} bridge';
  assert.deepEqual(Find.findInText(md, 'reference').map(function (m) { return md.slice(m.start, m.end); }), ['reference']);
  assert.equal(Find.findInText(md, 'bridge').length, 2);
  assert.equal(Find.findInText(md, 'thermal').length, 1);
  var place = Find.pagePlace(md, Find.findInText(md, 'thermal')[0]);
  assert.deepEqual([place.markup, place.start, place.end], [0, 'A [? find a reference] for the [= '.length, 'A [? find a reference] for the [= thermal'.length]);
  var blocks = [{ id: 'b', type: 'p', variants: [md], activeVariant: 0 }];
  assert.equal(Find.replace(blocks, Find.find(blocks, 'reference'), 'source')[0].variants[0], md.replace('reference', 'source'));
  var braces = 'a [? {p || q}] b {c || d}';
  assert.equal(Find.findInText(braces, 'q').length, 1, 'braces in a note are its words, not a take');
  assert.equal(Find.pagePlace(braces, Find.findInText(braces, 'c')[0]).markup, 0);
});

test('bold put on words with a note and a term among them goes round both, and off again', function () {
  function toggled(md) { return FormatMarks.toggledAll([{ words: md, tail: '' }], 'bold')[0]; }
  assert.equal(toggled('a [? n] and [= t] b'), '**a [? n] and [= t] b**');
  assert.equal(toggled('**a [? n] and [= t] b**'), 'a [? n] and [= t] b');
});

test('a trim or a finding is put on the draft\'s words, never on the same words in a note', function () {
  assert.equal(OfflineTakes.applyTrimToVariant('a [? very cold] and very cold', { phrase: 'very cold', replacement: '' }).text, 'a [? very cold] and {~~very cold~~}');
  assert.equal(OfflineTakes.applyTrimToVariant('a [? very cold]', { phrase: 'very cold', replacement: '' }).applied, false);
});

test('Overflow keeps the marks and shows them; what a card gives another app has neither', function () {
  var blocks = Core.readBlocks('A cold [= sill] [? find it] here.');
  var card = OverflowCards.write(blocks);
  assert.equal(card, 'A cold [= sill] [? find it] here.');
  assert.equal(OverflowCards.read(card)[0].variants[0], blocks[0].variants[0]);
  assert.equal(OverflowCards.given(card), 'A cold sill here.');
  var whole = OverflowCards.write(Core.readBlocks('- a [? n]\n- [? only a note]\n'));
  assert.ok(OverflowCards.shown(whole).indexOf('[? only a note]') !== -1, 'nothing in it is out of sight');
  assert.equal(OverflowCards.given('[? only a note]'), '[? only a note]', 'a note taken by itself is given as it is');
});

test('a paragraph with a note holds more than its words, for a paste that takes only words', function () {
  assert.equal(Clips.blocksHoldMore(Core.readBlocks('a [? n]')), true);
  assert.equal(Clips.blocksHoldMore(Core.readBlocks('a b')), false);
});

test('a take is named by its words', function () {
  assert.equal(Alternatives.keepLabel('[= thermal bridge] [? or path?]'), 'Keep \u201cthermal bridge\u201d');
});
