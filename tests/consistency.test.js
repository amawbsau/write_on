'use strict';

// Writing help, item 2a (issue #22): the draft disagreeing with itself. One clash per style the
// draft mixes, with each side's count, so the Lab can ask "which?"; never a fix written for the
// author.
var test = require('node:test');
var assert = require('node:assert/strict');
var Consistency = require('../src/consistency.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function byId(clashes) {
  var out = {};
  clashes.forEach(function (c) { out[c.id] = c; });
  return out;
}

function counts(clash) {
  return clash.sides.map(function (s) { return s.name + ' ' + s.count; });
}

test('-ise beside -ize is one clash, the more used side first, at the first paragraph of the less used', function () {
  var list = Consistency.clashes(paras([
    'We organise the files and realised the plan. Recognising this, we prioritised.',
    'Then we organized it.'
  ]));
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'ise-ize');
  assert.deepEqual(counts(list[0]), ['-ise 4', '-ize 1']);
  assert.equal(list[0].blockId, 'p2');
  assert.equal(list[0].question, '-ise 4 times, -ize once: which?', 'each clash carries its question');
});

test('-ise words that have no -ize form are never counted', function () {
  var list = Consistency.clashes(paras(['Advise, revise, surprise and exercise; otherwise organize. Criticism, realism, emphasis.']));
  assert.deepEqual(list, []);
});

test('a draft that keeps to one style has no clashes', function () {
  assert.deepEqual(Consistency.clashes(paras(['We organise. We realise. Three “quotes” — fine — and email.'])), []);
  assert.deepEqual(Consistency.clashes([]), []);
  assert.deepEqual(Consistency.clashes(), [], 'no paragraphs at all');
});

test('figures beside words for two to nine, leaving "one", decimals, times and page numbers alone', function () {
  var list = Consistency.clashes(paras([
    'We had three cats and 4 dogs. Then 7 more came.',
    'One of them weighed 3.5 kg; we met at 5 pm on page 6 of chapter 2, at 9%.',
    'Two left.'
  ]));
  var c = byId(list).numbers;
  assert.ok(c, 'a numbers clash');
  assert.deepEqual(counts(c), ['words 2', 'figures 2']);
  assert.equal(c.topic, 'For two to nine');
  assert.equal(c.blockId, 'p1', 'a tie: the paragraph of the side seen second');
});

test('straight and curly double quotes, and straight and curly apostrophes, are separate clashes', function () {
  var list = byId(Consistency.clashes(paras([
    'She said “yes” and he said "no". It’s here and it’s there.',
    'It\'s mine.'
  ])));
  assert.deepEqual(counts(list.quotes), ['curly quotes (“ ”) 2', 'straight quotes (") 2']);
  assert.deepEqual(counts(list.apostrophes), ['curly apostrophes (’) 2', 'straight apostrophes (\') 1']);
  assert.equal(list.apostrophes.blockId, 'p2');
});

test('dash styles: spaced and closed em dashes, spaced en dashes, double and spaced hyphens; ranges are not dashes', function () {
  var list = Consistency.clashes(paras([
    'One thing — then another — and a third.',
    'Here—there. Pages 4–9. Well -- maybe. A well-known - odd - case.',
    'A pause – then more.'
  ]));
  var c = byId(list).dashes;
  assert.deepEqual(counts(c), [
    'spaced em dashes ( — ) 2', 'spaced hyphens ( - ) 2', 'closed em dashes (—) 1', 'double hyphens (--) 1', 'spaced en dashes ( – ) 1'
  ]);
  assert.equal(c.blockId, 'p2', 'the first paragraph where any but the most used side appears');
});

test('spelling pairs: each pair one clash, inflections counted with their word', function () {
  var list = byId(Consistency.clashes(paras([
    'Send an email, two emails and an e-mail. The colours and the coloured wall.',
    'The color of the web site. Our website.'
  ])));
  assert.deepEqual(counts(list['email|e-mail']), ['“email” 2', '“e-mail” 1']);
  assert.deepEqual(counts(list['colour|color']), ['“colour” 2', '“color” 1']);
  assert.deepEqual(counts(list['website|web site']), ['“web site” 1', '“website” 1']);
  assert.equal(list['colour|color'].blockId, 'p2');
});

test('words inside quotations are left out of word checks when an unquote function is given, but marks still count', function () {
  var blank = function (text) { return text.replace(/“[^”]*”/g, function (m) { return m.replace(/./g, ' '); }); };
  var input = paras(['We organise; the memo said “we organize” and “color”. Our colour.']);
  assert.deepEqual(Object.keys(byId(Consistency.clashes(input))).sort(), ['colour|color', 'ise-ize']);
  assert.deepEqual(Consistency.clashes(input, blank), []);
});

test('the order: spellings, numbers, quotes, apostrophes, dashes, then the word pairs in their list order', function () {
  var list = Consistency.clashes(paras([
    'Colour, color. Email, e-mail. Organise, organize. Three, 4. "a" “b”. It’s, it\'s. A — b, c—d.'
  ]));
  assert.deepEqual(list.map(function (c) { return c.id; }), ['ise-ize', 'numbers', 'quotes', 'apostrophes', 'dashes', 'email|e-mail', 'colour|color']);
});

test('the question: each side and its count, then "which?"', function () {
  assert.equal(Consistency.question({ sides: [{ name: '-ise', count: 4 }, { name: '-ize', count: 2 }] }), '-ise 4 times, -ize twice: which?');
  assert.equal(
    Consistency.question({ topic: 'For two to nine', sides: [{ name: 'figures', count: 1 }, { name: 'words', count: 3 }] }),
    'For two to nine, figures once, words 3 times: which?'
  );
  assert.equal(Consistency.question({ sides: [{ name: 'spaced em dashes ( — )', count: 2 }, { name: 'closed em dashes (—)', count: 1 }] }),
    'Spaced em dashes ( — ) twice, closed em dashes (—) once: which?');
});
