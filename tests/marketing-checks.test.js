'use strict';

// The clear writing checks on words (issue #42): vague words (CM6), GOV.UK's buzzwords, a piece with
// nothing concrete and a long first sentence (CM13). The file keeps its name; the marketing checks
// it began with are cut (docs/CUT.md).
var test = require('node:test');
var assert = require('node:assert/strict');
var Marketing = require('../src/marketing-checks.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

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
  assert.deepEqual(Marketing.vague(), []);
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
