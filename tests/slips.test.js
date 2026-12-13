'use strict';

// Writing help, item 2b (issue #22): likely slips, each asked as a question at the words, never
// fixed for the author: its/it's, their/there/they're, then/than, less/fewer, "could of", a/an.
var test = require('node:test');
var assert = require('node:assert/strict');
var Slips = require('../src/slips.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

function asked(text) {
  return Slips.slips(paras([text])).map(function (s) { return s.question; });
}

function words(text) {
  return Slips.slips(paras([text])).map(function (s) { return s.words; });
}

test('"could of" and its kin ask whether "have" was meant', function () {
  assert.deepEqual(asked('We could of gone. They should of known, and she must of seen it.'), [
    '“could of”: did you mean “could have”?',
    '“should of”: did you mean “should have”?',
    '“must of”: did you mean “must have”?'
  ]);
  assert.deepEqual(asked('Would of been fine.'), ['“Would of”: did you mean “Would have”?'], 'the words as written');
  assert.deepEqual(asked('We might of course go.'), [], '“of course” is not a slip');
  assert.deepEqual(asked('She could have gone; we could’ve.'), []);
});

test('its and it’s: "its a" asks for it’s, "it’s own" for its, either apostrophe', function () {
  assert.deepEqual(asked('Its a fine day and its not over.'), [
    '“Its a”: did you mean “It’s a”?',
    '“its not”: did you mean “it’s not”?'
  ]);
  assert.deepEqual(asked('The dog wagged it\'s tail on it’s own.'), ['“it’s own”: did you mean “its own”?']);
  assert.deepEqual(asked('The firm and its staff; its own plan; it’s a start; its very nature; its only child.'), []);
});

test('their, there and they’re where the next word gives it away', function () {
  assert.deepEqual(asked('Their is a way. Their going to win. There own plan.'), [
    '“Their is”: did you mean “There is”?',
    '“Their going to”: did you mean “They’re going to”?',
    '“There own”: did you mean “Their own”?'
  ]);
  assert.deepEqual(asked('They\'re own house.'), ['“They\'re own”: did you mean “Their own”?']);
  assert.deepEqual(asked('There is their own plan, and they’re going; their not knowing.'), []);
});

test('then after a comparison asks for than; than after back or since asks for then', function () {
  assert.deepEqual(asked('It is better then before and rather then wait we went back than.'), [
    '“better then”: did you mean “better than”?',
    '“rather then”: did you mean “rather than”?',
    '“back than”: did you mean “back then”?'
  ]);
  assert.deepEqual(asked('More than ever; since then, and then we left. Once more then. The other then ran.'), []);
});

test('less before a plural that is counted asks whether fewer was meant', function () {
  assert.deepEqual(asked('Less people came and we made less mistakes.'), [
    '“Less people”: did you mean “Fewer people”?',
    '“less mistakes”: did you mean “fewer mistakes”?'
  ]);
  assert.deepEqual(asked('Less time, less than ten people, fewer words.'), []);
});

test('a and an go by the sound of the next word, not its letter', function () {
  assert.deepEqual(asked('A apple, a hour and an book.'), [
    '“A apple”: did you mean “An apple”?',
    '“a hour”: did you mean “an hour”?',
    '“an book”: did you mean “a book”?'
  ]);
  assert.deepEqual(asked('An unit, an European and an one-off.'), [
    '“An unit”: did you mean “A unit”?',
    '“an European”: did you mean “a European”?',
    '“an one-off”: did you mean “a one-off”?'
  ]);
  assert.deepEqual(asked('A unit, a European trip, an honest man, an umbrella, a house, an unusual one.'), []);
  assert.deepEqual(asked('An FBI agent, an MP, an X-ray, a UFO and an 8-hour day.'), [], 'initials and figures are left alone');
  assert.deepEqual(asked('Plan A is ready; vitamin A and point A.'), [], 'a capital A inside a sentence is a name, not an article');
});

test('each slip carries its paragraph and where its words start, in the page’s order', function () {
  var list = Slips.slips(paras(['All fine here.', 'We could of. Its a pity.']));
  assert.deepEqual(list.map(function (s) { return [s.blockId, s.index, s.words]; }), [
    ['p2', 3, 'could of'],
    ['p2', 13, 'Its a']
  ]);
  assert.equal(list[0].id, 'could-of');
  assert.equal(list[1].id, 'its');
});

test('quoted words are left alone when a function to blank quotations is given', function () {
  var blank = function (t) { return t.replace(/“[^”]*”/g, function (q) { return new Array(q.length + 1).join(' '); }); };
  var list = Slips.slips(paras(['He wrote “we could of won”, but we could of.']), blank);
  assert.deepEqual(list.map(function (s) { return s.index; }), [35]);
  assert.deepEqual(words('He wrote “we could of won”.').length, 1, 'without it, quotations count');
});

test('no paragraphs, no slips', function () {
  assert.deepEqual(Slips.slips(), []);
  assert.deepEqual(Slips.slips([]), []);
});
