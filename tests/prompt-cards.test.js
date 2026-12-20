'use strict';

// Clear writing and marketing, slice CM9 (issue #42): prompt cards and idea tools. A deck of
// prompt cards in three groups (Clarity, Marketing, Stuck), with cards after Ogilvy, Sutherland,
// Bernbach, Hopkins, Sharp and Kahneman; frameworks as scaffolds (PAS, AIDA, BAB); a headline
// workshop that rates the heading's takes; and a shrink ladder (the piece in 100, 50, 25 and 10
// words). Pure: the app shows them and does what the author asks.
var test = require('node:test');
var assert = require('node:assert/strict');
var Ideas = require('../src/prompt-cards.js');

test('the deck has five groups, Clarity, Marketing, Stuck, Plans (issue #147, TS1) and Laws (issue #166, ML1), each with cards', function () {
  assert.deepEqual(Ideas.DECKS.map(function (d) { return d.label; }), ['Clarity', 'Marketing', 'Stuck', 'Plans', 'Laws']);
  Ideas.DECKS.forEach(function (d) {
    assert.ok(d.cards.length >= 6, d.label + ' has cards');
    d.cards.forEach(function (c) { assert.ok(c.text.length > 10 && c.text.length < 200, c.text); });
  });
});

test('the Marketing cards name Ogilvy, Sutherland, Bernbach, Hopkins, Sharp and Kahneman', function () {
  var sources = Ideas.deck('marketing').cards.map(function (c) { return c.source; });
  ['Ogilvy', 'Sutherland', 'Bernbach', 'Hopkins', 'Sharp', 'Kahneman, peak-end'].forEach(function (name) {
    assert.ok(sources.indexOf(name) !== -1, name);
  });
  var texts = Ideas.deck('marketing').cards.map(function (c) { return c.text.toLowerCase(); }).join(' | ');
  ['fact list', 'headline', 'caption', 'comfort', 'afraid', 'costly signal', 'downside', 'nobody', 'moment', 'end']
    .forEach(function (idea) { assert.ok(texts.indexOf(idea) !== -1, idea); });
});

test('the tags match the margin notes\' names for the same ideas', function () {
  var Notes = require('../src/margin-notes.js');
  var all = [];
  Ideas.DECKS.forEach(function (d) { all = all.concat(d.cards); });
  var tags = all.map(function (c) { return c.source; }).filter(Boolean);
  assert.ok(tags.indexOf(Notes.source({ kind: 'point' })) !== -1, 'Minto, point first');
  assert.ok(tags.indexOf(Notes.source({ kind: 'ending' })) !== -1, 'Kahneman, peak-end');
  assert.ok(tags.indexOf(Notes.source({ kind: 'jargon' })) !== -1, 'Orwell');
});

test('the Plans cards: a pre-mortem after Klein, a red team, and Rumelt’s questions', function () {
  var plans = Ideas.deck('plans').cards;
  assert.match(plans[0].text, /^It’s a year from now and this plan has failed\. Write three reasons why\./);
  var sources = plans.map(function (c) { return c.source; });
  ['Klein, pre-mortem', 'Red team', 'Rumelt'].forEach(function (name) { assert.ok(sources.indexOf(name) !== -1, name); });
  var Notes = require('../src/margin-notes.js');
  assert.ok(sources.indexOf(Notes.source({ kind: 'badStrategy' })) !== -1, 'the margin notes credit Rumelt too');
});

test('an unknown group reads as Clarity', function () {
  assert.equal(Ideas.deck('nope').id, 'clarity');
  assert.equal(Ideas.deck().id, 'clarity');
});

test('a card says where it sits in its group, and the index wraps both ways', function () {
  var n = Ideas.deck('stuck').cards.length;
  var first = Ideas.card('stuck', 0);
  assert.equal(first.position, 1);
  assert.equal(first.total, n);
  assert.equal(first.line, 'Stuck · 1 of ' + n);
  assert.equal(Ideas.card('stuck', n).text, first.text);
  assert.equal(Ideas.card('stuck', -1).position, n);
  assert.equal(Ideas.card('stuck', 'x').position, 1);
});

test('a card with a source carries it on its line', function () {
  var deck = Ideas.deck('marketing');
  var i = deck.cards.findIndex(function (c) { return c.source === 'Bernbach'; });
  var c = Ideas.card('marketing', i);
  assert.equal(c.source, 'Bernbach');
  assert.equal(c.line, 'Marketing · ' + (i + 1) + ' of ' + deck.cards.length + ' · after Bernbach');
});

test('the Laws group: the 22 laws, each card the law’s title, the app’s one line and its questions, credited Ries & Trout (issue #166, ML1)', function () {
  var laws = Ideas.deck('laws');
  assert.equal(laws.cards.length, 22);
  var c = Ideas.card('laws', 4);
  assert.equal(c.title, 'Focus');
  assert.equal(c.text, 'Aim to be the name that comes up when a buyer thinks of one word.');
  assert.equal(c.source, 'Ries & Trout, Focus');
  assert.equal(c.questions.length, 3);
  assert.equal(c.line, 'Laws · 5 of 22 · after Ries & Trout, Focus');
  assert.equal(Ideas.answerText(c), 'Focus (after Ries & Trout): ' + c.questions.join(' '));
  var plain = Ideas.card('stuck', 0);
  assert.equal(plain.title, '');
  assert.deepEqual(plain.questions, []);
  assert.equal(Ideas.answerText(plain), plain.text);
});

test('a card drawn at random from a group, when stuck', function () {
  assert.equal(Ideas.randomIndex('laws', function () { return 0; }), 0);
  assert.equal(Ideas.randomIndex('laws', function () { return 0.999; }), 21);
  assert.equal(Ideas.randomIndex('stuck', function () { return 0.5; }), 4);
});

test('four frameworks: Problem, Agitate, Solve; AIDA; Before, After, Bridge; the strategy kernel', function () {
  assert.deepEqual(Ideas.FRAMEWORKS.map(function (f) { return f.id; }), ['pas', 'aida', 'bab', 'kernel']);
  assert.deepEqual(Ideas.framework('kernel').parts.map(function (p) { return p.heading; }), ['Diagnosis', 'Guiding policy', 'Coherent actions']);
  assert.deepEqual(Ideas.framework('pas').parts.map(function (p) { return p.heading; }), ['Problem', 'Agitate', 'Solve']);
  assert.deepEqual(Ideas.framework('aida').parts.map(function (p) { return p.heading; }), ['Attention', 'Interest', 'Desire', 'Action']);
  assert.deepEqual(Ideas.framework('bab').parts.map(function (p) { return p.heading; }), ['Before', 'After', 'Bridge']);
  assert.equal(Ideas.framework('zzz').id, 'pas');
});

test('a scaffold is headed blocks, each heading with its prompt and an empty paragraph to write in', function () {
  var blocks = Ideas.scaffold('bab', 'h1');
  assert.equal(blocks.length, 6);
  assert.deepEqual(blocks[0], { type: 'h2', text: 'Before: ' + Ideas.framework('bab').parts[0].prompt });
  assert.deepEqual(blocks[1], { type: 'p', text: '' });
  assert.equal(blocks[4].text.indexOf('Bridge: '), 0);
});

test('a scaffold goes one level below the heading above it, h2 with none and no deeper than h3', function () {
  assert.equal(Ideas.scaffoldLevel(''), 'h2');
  assert.equal(Ideas.scaffoldLevel('h1'), 'h2');
  assert.equal(Ideas.scaffoldLevel('h2'), 'h3');
  assert.equal(Ideas.scaffoldLevel('h3'), 'h3');
  assert.equal(Ideas.scaffold('pas')[0].type, 'h2');
  assert.equal(Ideas.scaffold('pas', 'h2')[0].type, 'h3');
});

test('the workshop works on the heading at the caret, else the draft\'s first heading', function () {
  var blocks = [{ id: 'a', type: 'p' }, { id: 'b', type: 'h1' }, { id: 'c', type: 'p' }, { id: 'd', type: 'h2' }];
  assert.equal(Ideas.workshopTarget(blocks, 'd'), 'd');
  assert.equal(Ideas.workshopTarget(blocks, 'c'), 'b');
  assert.equal(Ideas.workshopTarget(blocks, null), 'b');
  assert.equal(Ideas.workshopTarget([{ id: 'a', type: 'p' }], 'a'), null);
  assert.equal(Ideas.workshopTarget(null), null);
});

test('the heading above a block, for the scaffold\'s level', function () {
  var blocks = [{ id: 'a', type: 'h1' }, { id: 'b', type: 'p' }, { id: 'c', type: 'h2' }, { id: 'd', type: 'p' }];
  assert.equal(Ideas.headingAbove(blocks, 'b'), 'h1');
  assert.equal(Ideas.headingAbove(blocks, 'd'), 'h2');
  assert.equal(Ideas.headingAbove(blocks, 'c'), 'h2');
  assert.equal(Ideas.headingAbove(blocks, 'zz'), '');
  assert.equal(Ideas.headingAbove(null, 'a'), '');
});

test('a take is rated: characters, benefit first, specific', function () {
  var r = Ideas.rateTake('Never lose a good line again');
  assert.equal(r.chars, 28);
  assert.equal(r.benefit, 'yes');
  assert.equal(r.specific, 'no');
  assert.equal(r.long, false);

  assert.equal(Ideas.rateTake('Your heating bill, cut by 90%').specific, 'yes');
  assert.equal(Ideas.rateTake('Your heating bill, cut by 90%').benefit, 'yes');
  assert.equal(Ideas.rateTake('Meet Write_On').benefit, 'no');
  assert.equal(Ideas.rateTake('Meet Write_On').specific, 'fairly');
  assert.equal(Ideas.rateTake('A warm home that keeps you well').benefit, 'partly');
  assert.equal(Ideas.rateTake('').chars, 0);
});

test('a take over 60 characters is long (a search result cuts it), and a claim is named', function () {
  var long = Ideas.rateTake('The best writing app for people who think on the page, every single day');
  assert.equal(long.long, true);
  var claimed = Ideas.rateTake('The best writing app', { claims: function (t) { return /best/.test(t); } });
  assert.equal(claimed.specific, 'claim');
});

test('the takes of a heading, rated, the one showing marked, with words for each rating', function () {
  var rows = Ideas.takes(['Meet Write_On', 'Keep 3 versions of every line'], 1);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].showing, false);
  assert.equal(rows[1].showing, true);
  assert.equal(rows[1].specific, 'yes');
  assert.equal(Ideas.ratingLabel('partly'), 'Partly');
  assert.equal(Ideas.ratingLabel('claim'), 'Claim');
  assert.equal(Ideas.ratingLabel('odd'), '');
  assert.deepEqual(Ideas.takes(null, 0), []);
});

test('the workshop asks for 10 to 25 takes, and says how many there are', function () {
  assert.equal(Ideas.workshopNote(0), 'Write 10 to 25 takes on the heading, then compare.');
  assert.equal(Ideas.workshopNote(1), '1 take. Write 10 to 25, then compare.');
  assert.equal(Ideas.workshopNote(12), '12 takes. Pick the one that does the most for the reader.');
  assert.equal(Ideas.workshopNote(30), '30 takes. Plenty: pick one and move on.');
});

test('the shrink ladder: the piece in 100, 50, 25 and 10 words', function () {
  assert.deepEqual(Ideas.RUNGS, [100, 50, 25, 10]);
  assert.equal(Ideas.countWords('  Rewrite anything.  You never lose the line you liked. '), 9);
  assert.equal(Ideas.countWords(''), 0);
  assert.equal(Ideas.countWords(null), 0);
});

test('each rung counts its words against its limit', function () {
  var ten = Ideas.rung(10, 'Rewrite anything. You never lose the line you liked.');
  assert.deepEqual(ten, { limit: 10, words: 9, over: false, note: '9 of 10 words' });
  var over = Ideas.rung(10, 'one two three four five six seven eight nine ten eleven twelve');
  assert.equal(over.over, true);
  assert.equal(over.note, '12 words: 2 over 10');
  assert.equal(Ideas.rung(25, '').note, 'The piece in 25 words');
});

test('the ladder starts from the piece\'s own length', function () {
  assert.equal(Ideas.ladderNote(640), 'Your piece is 640 words. Say it again in 100, then 50, 25 and 10: what survives is your message.');
  assert.equal(Ideas.ladderNote(1), 'Your piece is 1 word. Say it again in 100, then 50, 25 and 10: what survives is your message.');
});

test('a rung counts words as the editor does: Markdown marks and stray dashes are not words', function () {
  assert.equal(Ideas.countWords('Don\u2019t panic \u2014 **now**'), 3);
  assert.equal(Ideas.countWords('  '), 0);
  assert.equal(Ideas.countWords(null), 0);
  assert.equal(Ideas.rung(3, 'Don\u2019t panic \u2014 **now**').over, false);
});
