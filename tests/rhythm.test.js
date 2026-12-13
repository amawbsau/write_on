'use strict';

// Writing help, item 3 (issue #22): the rhythm view. Each sentence's length, runs of short
// sentences, runs of sentences much the same length, repeated openers (the same first word or two
// in consecutive sentences, asked as a question), and the draft's longest and average sentence.
// It measures and asks; it never rewrites.
var test = require('node:test');
var assert = require('node:assert/strict');
var Rhythm = require('../src/rhythm.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function blankQuotes(text) {
  return text.replace(/“[^”]*”/g, function (q) { return new Array(q.length + 1).join(' '); });
}

function lengths(report) {
  return report.paragraphs.map(function (p) { return p.sentences.map(function (s) { return s.words; }); });
}

test('a bar per sentence: each paragraph’s sentences with their word counts', function () {
  var r = Rhythm.measure(paras(['The cat sat on the mat. It purred! Did it sleep? Yes, soon.', 'One more line']));
  assert.deepEqual(lengths(r), [[6, 2, 3, 2], [3]]);
  assert.equal(r.paragraphs[0].id, 'p1');
  assert.equal(r.sentences, 5);
});

test('sentences split after . ! ? before a capital, a figure, a quote or a bracket, not inside "e.g. this"', function () {
  var r = Rhythm.measure(paras(['It rose 3.5 per cent, e.g. in May. “Good,” she said. (It was.) 2027 is next.']));
  assert.deepEqual(lengths(r), [[8, 3, 2, 3]]);
});

test('empty paragraphs and words-free text add no sentence', function () {
  var r = Rhythm.measure(paras(['', '   ', '— …']));
  assert.deepEqual(lengths(r), [[], [], []]);
  assert.equal(r.sentences, 0);
  assert.equal(r.average, 0);
  assert.equal(r.longest, null);
});

test('words count hyphens, apostrophes and figures as one word each', function () {
  var r = Rhythm.measure(paras(['It’s a well-known rule, isn\'t it, from 1999?']));
  assert.deepEqual(lengths(r), [[8]]);
});

test('the longest sentence and the average, to one decimal place', function () {
  var r = Rhythm.measure(paras(['Short one here. A somewhat longer sentence follows it now.', 'Tiny.']));
  assert.deepEqual(r.longest, { blockId: 'p1', index: 1, words: 7 });
  assert.equal(r.average, 3.7);
  assert.equal(r.paragraphs[0].sentences[1].longest, true);
  assert.equal(r.paragraphs[0].sentences[0].longest, false);
});

test('the first of equally long sentences is the longest', function () {
  var r = Rhythm.measure(paras(['Two words.', 'Two more.']));
  assert.deepEqual(r.longest, { blockId: 'p1', index: 0, words: 2 });
});

test('three or more short sentences in a row are a run; two are not', function () {
  var r = Rhythm.measure(paras(['He ran. She ran. They all ran fast. Then a much longer sentence arrived to end the paragraph.', 'Go. Stop.']));
  assert.deepEqual(r.paragraphs[0].sentences.map(function (s) { return s.shortRun; }), [true, true, true, false]);
  assert.deepEqual(r.paragraphs[1].sentences.map(function (s) { return s.shortRun; }), [false, false]);
  assert.deepEqual(r.shortRuns, [{ blockId: 'p1', from: 0, to: 2 }]);
});

test('a run of short sentences may run on past three', function () {
  var r = Rhythm.measure(paras(['A. B. C. D. E.']));
  assert.deepEqual(r.shortRuns, [{ blockId: 'p1', from: 0, to: 4 }]);
});

test('three sentences of seven words or more, within three words of each other, are an even run', function () {
  var even = 'The first long sentence has nine words in it. The second long sentence has ten words in it too. The third long sentence has eight words here.';
  var r = Rhythm.measure(paras([even, 'One two three four five six seven. Eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen. Ok then.']));
  assert.deepEqual(r.paragraphs[0].sentences.map(function (s) { return s.evenRun; }), [true, true, true]);
  assert.deepEqual(r.paragraphs[1].sentences.map(function (s) { return s.evenRun; }), [false, false, false]);
  assert.deepEqual(r.evenRuns, [{ blockId: 'p1', from: 0, to: 2 }]);
});

test('short sentences of much the same length are a short run, not an even run', function () {
  var r = Rhythm.measure(paras(['We go now. We stop now. We sit now.']));
  assert.deepEqual(r.evenRuns, []);
  assert.equal(r.shortRuns.length, 1);
});

test('the same first word in consecutive sentences is a repeated opener, asked as a question', function () {
  var r = Rhythm.measure(paras(['I woke early. I made tea. I read the paper. Then the post came.']));
  assert.deepEqual(r.openers, [{
    blockId: 'p1', words: 'I', from: 0, to: 2,
    question: '“I” opens 3 sentences in a row: is the repeat meant?'
  }]);
  assert.deepEqual(r.paragraphs[0].sentences.map(function (s) { return s.opener; }), [true, true, true, false]);
});

test('openers compare without case or a trailing comma, and are named as first written', function () {
  var r = Rhythm.measure(paras(['However, we left. HOWEVER we stayed.']));
  assert.deepEqual(r.openers.map(function (o) { return o.words; }), ['However']);
  assert.equal(r.openers[0].question, '“However” opens 2 sentences in a row: is the repeat meant?');
});

test('a/an/the alone is no repeated opener; the same first two words are', function () {
  assert.deepEqual(Rhythm.measure(paras(['The cat sat. The dog ran.'])).openers, []);
  assert.deepEqual(Rhythm.measure(paras(['A cat sat. A dog ran.'])).openers, []);
  var r = Rhythm.measure(paras(['The council met. The council voted. The mayor spoke.']));
  assert.deepEqual(r.openers.map(function (o) { return [o.words, o.from, o.to]; }), [['The council', 0, 1]]);
});

test('the first word wins when it runs longer than the first two; the two name a run as long', function () {
  var r = Rhythm.measure(paras(['We will win. We will fight. We shall see.']));
  assert.deepEqual(r.openers.map(function (o) { return [o.words, o.from, o.to]; }), [['We', 0, 2]]);
  var two = Rhythm.measure(paras(['We will win. We will fight. They shall see.']));
  assert.deepEqual(two.openers.map(function (o) { return [o.words, o.from, o.to]; }), [['We will', 0, 1]]);
});

test('different openers in turn make no run, and a paragraph break ends one', function () {
  assert.deepEqual(Rhythm.measure(paras(['I went. You came. I stayed.'])).openers, []);
  assert.deepEqual(Rhythm.measure(paras(['I went.', 'I came.'])).openers, []);
});

test('two runs in one paragraph are two openers', function () {
  var r = Rhythm.measure(paras(['I went. I came. So it goes. So we left.']));
  assert.deepEqual(r.openers.map(function (o) { return [o.words, o.from, o.to]; }), [['I', 0, 1], ['So', 2, 3]]);
});

test('a sentence that opens inside a quotation has no opener of its own', function () {
  var opts = { unquote: blankQuotes };
  var r = Rhythm.measure(paras(['“Stop it now.” She said that. “Stop it now.” She meant it.']), opts);
  assert.deepEqual(r.openers.map(function (o) { return o.words; }), []);
  assert.deepEqual(Rhythm.measure(paras(['“Stop,” she said. “Go,” she said.']), opts).openers, []);
  assert.equal(Rhythm.measure(paras(['“Stop,” she said. “Stop,” he said.'])).openers.length, 1, 'without unquote, the quoted words open');
  var q = Rhythm.measure(paras(['“Stop,” she said. “Stop,” he said.']), opts);
  assert.deepEqual(q.openers, []);
  assert.deepEqual(lengths(q), [[3, 3]], 'quoted words still count towards a sentence’s length');
});

test('summary: the sentences, their average and the longest, with its paragraph', function () {
  var r = Rhythm.measure(paras(['Short one here. A somewhat longer sentence follows it now.', 'Tiny.']));
  assert.equal(Rhythm.summary(r, ['h', 'p1', 'p2']), '3 sentences, 3.7 words on average; the longest is 7 words, in ¶ 2.');
  var one = Rhythm.measure(paras(['Just the one.']));
  assert.equal(Rhythm.summary(one, ['p1']), '1 sentence, 3 words on average; the longest is 3 words, in ¶ 1.');
  assert.equal(Rhythm.summary(Rhythm.measure(paras(['Hi.'])), ['p1']), '1 sentence, 1 word on average; the longest is 1 word, in ¶ 1.');
  assert.equal(Rhythm.summary(Rhythm.measure([]), []), 'No sentences yet.');
});

test('a bar’s width grows with the sentence and is capped', function () {
  assert.equal(Rhythm.barWidth(0), 3);
  assert.equal(Rhythm.barWidth(1), 3);
  assert.equal(Rhythm.barWidth(12), 12);
  assert.equal(Rhythm.barWidth(80), 36);
});

test('the report is keyed by paragraph for the page’s rails', function () {
  var r = Rhythm.measure(paras(['One. Two.', 'Three.']));
  assert.equal(Rhythm.forBlock(r, 'p2').sentences.length, 1);
  assert.equal(Rhythm.forBlock(r, 'nope'), null);
  assert.equal(Rhythm.forBlock(null, 'p1'), null);
});

test('a paragraph’s sentences as their words, split as the rhythm view splits them, for the readability gauge', function () {
  assert.deepEqual(Rhythm.sentenceWords('It rose 3.5 per cent. “Good,” she said. — …'), [
    ['It', 'rose', '3.5', 'per', 'cent'], ['Good', 'she', 'said']
  ]);
  assert.deepEqual(Rhythm.sentenceWords(''), []);
});
