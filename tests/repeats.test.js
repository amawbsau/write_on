'use strict';

// Writing help, item 6 (issue #22): "Used often", the words and phrases used often across the
// whole draft, each with its count and the paragraphs it is in. Stop words, the author's "never
// check" phrases and quoted words are left out. It counts and shows; it never offers other words.
var test = require('node:test');
var assert = require('node:assert/strict');
var Repeats = require('../src/repeats.js');
var Guides = require('../src/style-guides.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function found(report) {
  return report.items.map(function (i) { return i.words + ' ×' + i.count; });
}

test('a word used three times or more across the draft is used often, with the paragraphs it is in', function () {
  var r = Repeats.find(paras([
    'The garden was quiet. Roses grew by the wall.',
    'Nobody came to the garden that summer.',
    'I sat in the garden and read.'
  ]));
  assert.deepEqual(found(r), ['garden ×3']);
  assert.equal(r.items[0].kind, 'word');
  assert.deepEqual(r.items[0].blockIds, ['p1', 'p2', 'p3']);
});

test('case and curly apostrophes are folded; the word is shown as first written', function () {
  var r = Repeats.find(paras(['Writer’s block. The writer’s desk.', 'WRITER’S tea.']));
  assert.deepEqual(found(r), ['Writer’s ×3']);
});

test('stop words, single letters and figures are never used often', function () {
  var r = Repeats.find(paras(['The cat and the dog and the bird. It was 2026, and 2026 again, and 2026 once more. I, I, I x x x.']));
  assert.deepEqual(found(r), []);
});

test('in a long draft a word must come up more than three times: once in every 200 words', function () {
  assert.equal(Repeats.threshold(0), 3);
  assert.equal(Repeats.threshold(600), 3);
  assert.equal(Repeats.threshold(601), 4);
  assert.equal(Repeats.threshold(1000), 5);
  var filler = new Array(800).join('of ');
  var r = Repeats.find(paras([filler + 'river. River. River. River.', 'Lake. Lake. Lake. Lake. Lake.']));
  assert.deepEqual(found(r), ['Lake ×5']);
});

test('a two-word phrase used three times is used often; the words inside it at the same count are not listed again', function () {
  var r = Repeats.find(paras([
    'Our net zero homes are warm.',
    'A net zero home costs less to run.',
    'We build net zero houses.'
  ]));
  assert.deepEqual(found(r), ['net zero ×3']);
  assert.equal(r.items[0].kind, 'phrase');
});

test('a word used more often than the phrase it is in is listed too, more often first', function () {
  var r = Repeats.find(paras([
    'Our net zero homes are warm. Zero bills.',
    'A net zero home costs less. Zero draughts.',
    'We build net zero houses.'
  ]));
  assert.deepEqual(found(r), ['zero ×5', 'net zero ×3']);
});

test('a phrase of three or four words used twice is used often, and may hold stop words inside it', function () {
  var r = Repeats.find(paras([
    'At the end of the day we went home.',
    'It was, at the end of the day, a good year.'
  ]));
  assert.deepEqual(found(r), ['end of the day ×2']);
});

test('a phrase never starts or ends with a stop word, nor runs across sentences', function () {
  var r = Repeats.find(paras([
    'Tea is good. Cake is good. Tea cake. Bread.',
    'Tea is good. Cake is good.'
  ]));
  var phrases = r.items.filter(function (i) { return i.kind === 'phrase'; }).map(function (i) { return i.words; });
  assert.deepEqual(phrases, ['Tea is good', 'Cake is good']);
  assert.ok(!found(r).some(function (f) { return /good cake/i.test(f); }));
});

test('quoted words are not counted', function () {
  var r = Repeats.find(paras(['“Garden, garden, garden,” she said.', 'The garden.']), { unquote: Guides.withoutQuotes });
  assert.deepEqual(found(r), []);
});

test('words either side of a quotation are not joined into a phrase', function () {
  var r = Repeats.find(paras([
    'Big “quiet” dogs. Big “calm” dogs.',
    'Big “sleepy” dogs.'
  ]), { unquote: Guides.withoutQuotes });
  assert.ok(!found(r).some(function (f) { return /big dogs/i.test(f); }), found(r).join(', '));
});

test('the author’s “never check” phrases are left out, ignoring case', function () {
  var r = Repeats.find(paras([
    'Our net zero homes are warm.',
    'A net zero home costs less to run.',
    'We build net zero houses. Garden garden garden.'
  ]), { skip: ['Net Zero', 'garden'] });
  assert.deepEqual(found(r), [], 'the words of a phrase never checked are not listed on their own either');
});

test('more often first, then longer, then earlier in the draft; at most eight', function () {
  var words = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet'];
  var text = words.map(function (w, i) {
    var sentence = w.charAt(0).toUpperCase() + w.slice(1) + '.';
    return new Array(i < 2 ? 5 : 4).join(sentence + ' ');
  }).join('');
  var r = Repeats.find(paras([text]));
  assert.equal(r.items.length, Repeats.MAX_ITEMS);
  assert.equal(Repeats.MAX_ITEMS, 8);
  assert.deepEqual(r.items.slice(0, 3).map(function (i) { return i.words; }), ['Alpha', 'Bravo', 'Charlie']);
});

test('no paragraphs, no items', function () {
  assert.deepEqual(Repeats.find([]).items, []);
  assert.deepEqual(Repeats.find(null).items, []);
  assert.deepEqual(Repeats.find([{ id: 'p1', text: '' }, { id: 'p2' }]).items, []);
});

test('an item read as a line: its count and the paragraphs it is in, by number', function () {
  var ids = ['h', 'p1', 'p2', 'p3'];
  assert.equal(Repeats.describe({ words: 'garden', count: 3, blockIds: ['p1', 'p2', 'p3'] }, ids),
    '“garden”: used 3 times, in ¶ 2, 3 and 4. Is each one needed?');
  assert.equal(Repeats.describe({ words: 'end of the day', count: 2, blockIds: ['p3'] }, ids),
    '“end of the day”: used 2 times, in ¶ 4. Is each one needed?');
  assert.equal(Repeats.describe({ words: 'net zero', count: 4, blockIds: ['p1', 'p3'] }, ids),
    '“net zero”: used 4 times, in ¶ 2 and 4. Is each one needed?');
});

test('Show me goes to each paragraph in turn, then back to the first', function () {
  var item = { blockIds: ['p1', 'p2', 'p3'] };
  assert.equal(Repeats.nextPlace(item, null), 'p1');
  assert.equal(Repeats.nextPlace(item, 'p1'), 'p2');
  assert.equal(Repeats.nextPlace(item, 'p3'), 'p1');
  assert.equal(Repeats.nextPlace(item, 'gone'), 'p1');
  assert.equal(Repeats.nextPlace({ blockIds: [] }, 'p1'), null);
});
