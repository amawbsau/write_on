'use strict';

// Point first, one sentence, Skim view (issue #42, slice CM5): what a skimmer sees of a draft
// (the title, the headings, each paragraph's first sentence, the bold text and the last line), and
// the brief's one thing asked of the opening paragraph and of each section's first sentence.
var test = require('node:test');
var assert = require('node:assert/strict');
var Skim = require('../src/skim.js');

function blocks(list) {
  return list.map(function (b, i) {
    return typeof b === 'string' ? { id: 'b' + i, type: 'p', text: b } : Object.assign({ id: 'b' + i }, b);
  });
}

var ONE_THING = 'A Passivhaus retrofit keeps the house warm for a fraction of the heating bills.';

test('Skim view shows the title, the headings and each paragraph\'s first sentence, in order', function () {
  var v = Skim.view(blocks([
    { type: 'h1', text: 'Warm all winter' },
    'Our retrofit keeps the house warm. It took six months. The family stayed in.',
    { type: 'h2', text: 'The fabric' },
    'We wrapped the walls in wood fibre! Then we fitted new windows.'
  ]), { title: 'Case study' });
  assert.equal(v.title, 'Case study');
  assert.deepEqual(v.items.map(function (i) { return [i.kind, i.blockId, i.text]; }), [
    ['heading', 'b0', 'Warm all winter'],
    ['first', 'b1', 'Our retrofit keeps the house warm.'],
    ['heading', 'b2', 'The fabric'],
    ['first', 'b3', 'We wrapped the walls in wood fibre!'],
    ['last', 'b3', 'Then we fitted new windows.']
  ]);
  assert.equal(v.items[0].level, 1);
  assert.equal(v.items[2].level, 2);
});

test('the bold text outside a first sentence is shown, and the markdown is taken off what is shown', function () {
  var v = Skim.view(blocks([
    'The **house** is warm. It uses **90% less** heat than before, and __no gas__ at all. That is all.'
  ]), {});
  assert.deepEqual(v.items.map(function (i) { return [i.kind, i.text]; }), [
    ['first', 'The house is warm.'],
    ['bold', '90% less'],
    ['bold', 'no gas'],
    ['last', 'That is all.']
  ]);
});

test('a last paragraph of one sentence is marked as the last line, not shown twice', function () {
  var v = Skim.view(blocks(['First paragraph here. More.', 'Call us today.']), {});
  assert.deepEqual(v.items.map(function (i) { return [i.kind, i.text, Boolean(i.last)]; }), [
    ['first', 'First paragraph here.', false],
    ['first', 'Call us today.', true]
  ]);
});

test('a list shows its first item only; quotes count as paragraphs; rules and empty text are skipped', function () {
  var v = Skim.view(blocks([
    { type: 'ul', text: 'Warm rooms.' },
    { type: 'ul', text: 'Fresh air, and **quiet**.' },
    { type: 'hr', text: '---' },
    { type: 'quote', text: '“It is the warmest house we have lived in.” Said the owner.' },
    { type: 'p', text: '   ' }
  ]), { plain: function (t) { return t.replace(/\*\*/g, ''); } });
  assert.deepEqual(v.items.map(function (i) { return [i.kind, i.blockId, i.text]; }), [
    ['first', 'b0', 'Warm rooms.'],
    ['bold', 'b1', 'quiet'],
    ['first', 'b3', '“It is the warmest house we have lived in.”'],
    ['last', 'b3', 'Said the owner.']
  ]);
});

test('a draft with nothing in it shows nothing but its title', function () {
  assert.deepEqual(Skim.view([], { title: 'Untitled' }), { title: 'Untitled', items: [] });
  assert.deepEqual(Skim.view(blocks([{ type: 'h2', text: 'Only a heading' }]), {}).items.map(function (i) { return i.kind; }), ['heading']);
});

test('two texts share the words that carry meaning, whatever their endings', function () {
  assert.deepEqual(Skim.overlap(ONE_THING, 'Our homes stay warmer and the bills fall.'), ['warm', 'bills']);
  assert.deepEqual(Skim.overlap('Retrofitting homes', 'We retrofit a home.'), ['retrofitting', 'homes']);
  assert.deepEqual(Skim.overlap('It is the one thing we will do for you', 'It is what we do for them'), [], 'little words don’t count');
  assert.deepEqual(Skim.overlap('', 'anything'), []);
  assert.deepEqual(Skim.overlap('bat', 'battery'), [], 'short words match only whole');
});

test('with no one thing and a plain opening, nothing is asked', function () {
  assert.deepEqual(Skim.check(blocks(['Our homes stay warm all winter.']), ''), []);
  assert.deepEqual(Skim.check([], ONE_THING), []);
});

test('an opening that says the one thing in its first sentence is left alone', function () {
  var openers = [
    'This Passivhaus retrofit keeps the Joneses warm on a fraction of their old heating bills.',
    'Imagine a house that stays warm without a heating bill worth the name.',
    'Your bills could fall by 90%. Here is how.',
    'The house is warm now. It costs £200 a year to heat.',
    '**Warm**, quiet and cheap to run: that is what the Passivhaus retrofit gave them.'
  ];
  openers.forEach(function (text) {
    assert.deepEqual(Skim.check(blocks([text]), ONE_THING), [], text);
  });
});

test('an opening that says the one thing late is asked to lead with it', function () {
  var found = Skim.check(blocks([
    'The Joneses bought their 1930s semi in 2015. Ten years on, it is warm for a fraction of the bills.'
  ]), ONE_THING);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'opening');
  assert.equal(found[0].blockId, 'b0');
  assert.equal(found[0].words, 'The Joneses bought their 1930s semi in 2015.');
  assert.match(found[0].questions[0], /comes after the first sentence/);
});

test('an opening that never says the one thing is asked to', function () {
  var found = Skim.check(blocks([
    { type: 'h1', text: 'Case study' },
    'The Joneses bought their 1930s semi in 2015. They have two children.'
  ]), ONE_THING);
  assert.equal(found.length, 1);
  assert.equal(found[0].blockId, 'b1');
  assert.match(found[0].questions[0], /doesn’t say your one thing yet/);
  assert.match(found[0].questions[0], /A Passivhaus retrofit keeps the house warm/);
});

test('a slow start is asked to open with the point, one thing or not', function () {
  var found = Skim.check(blocks(['In today\'s world, energy matters more than ever. Our retrofit keeps the house warm.']), '');
  assert.equal(found.length, 1);
  assert.match(found[0].questions[0], /^“In today's world”: a slow start/);
  ['We are delighted to share our latest project.', 'As you may know, prices have risen.',
    'Have you ever wondered why old houses are cold?', 'In this post, I look at heat pumps.',
    'So, I wanted to tell you about our new homes.'].forEach(function (text) {
    assert.equal(Skim.check(blocks([text]), '').length, 1, text);
  });
  ['This report recommends a fabric-first retrofit.', 'Welcome warmth is what they wanted.'].forEach(function (text) {
    assert.equal(Skim.check(blocks([text]), '').length, 0, text);
  });
});

test('a slow start that also misses the one thing is one card with both questions', function () {
  var found = Skim.check(blocks(['We are delighted to share our latest project, in Leeds.']), ONE_THING);
  assert.equal(found.length, 1);
  assert.equal(found[0].questions.length, 2);
});

test('a section whose heading and first sentence touch the one thing is left alone', function () {
  var found = Skim.check(blocks([
    'Our retrofit keeps the house warm.',
    { type: 'h2', text: 'Heating' },
    'The heat pump runs for an hour a day.',
    { type: 'h2', text: 'What it cost' },
    'The bills fell from £2,400 to £300 a year.'
  ]), ONE_THING);
  assert.deepEqual(found, []);
});

test('a section off the point is asked how it serves the one thing', function () {
  var found = Skim.check(blocks([
    'Our retrofit keeps the house warm.',
    { type: 'h2', text: 'The team' },
    'Our directors met at university in 1998. They like cycling.'
  ]), ONE_THING);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'section');
  assert.equal(found[0].blockId, 'b2');
  assert.equal(found[0].words, 'Our directors met at university in 1998.');
  assert.match(found[0].questions[0], /^This section’s first sentence doesn’t touch your one thing/);
});

test('end matter, a heading with no paragraph and the opening itself are not asked as sections', function () {
  var found = Skim.check(blocks([
    { type: 'h1', text: 'Warm' },
    'Our retrofit keeps the house warm.',
    { type: 'h2', text: 'Empty' },
    { type: 'h2', text: 'About us' },
    'We are a small practice in York.',
    { type: 'h3', text: 'References' },
    'Smith, J. (2019). Cold homes.',
    { type: 'h2', text: 'Contact' },
    { type: 'hr', text: '---' },
    'Phone us on 01234 567890.',
    { type: 'h2', text: 'At the end' }
  ]), ONE_THING);
  assert.deepEqual(found, []);
});

test('a one thing of only little words asks nothing of the point', function () {
  assert.deepEqual(Skim.check(blocks(['The Joneses bought a semi.']), 'It is what we do.'), []);
});

test('a long one thing is cut in the question', function () {
  var long = 'A Passivhaus retrofit keeps the house warm and quiet, with fresh air in every room, for a fraction of the heating bills the family paid before.';
  var found = Skim.check(blocks(['The Joneses bought a semi.']), long);
  assert.match(found[0].questions[0], /…”/);
});

test('the one thing in one sentence: more than one is asked to be one', function () {
  assert.equal(Skim.oneSentence(ONE_THING), '');
  assert.equal(Skim.oneSentence(''), '');
  assert.equal(Skim.oneSentence('Warm homes. Low bills. Fresh air.'), 'Your one thing runs to 3 sentences. Can you say it in one?');
});

// A strong end (issue #42, slice CM6): the last paragraph is asked for the next step when it ends
// weakly ("don't hesitate", "any questions", "learn more"), after the peak-end rule, and checked
// for the brief's call to action.

var CTA = 'Book a visit to the house in Leeds.';

test('a weak ending is asked for the next step', function () {
  var found = Skim.ending(blocks(['Our homes are warm.', 'If you have any questions, don’t hesitate to contact us.']), '');
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'ending');
  assert.equal(found[0].blockId, 'b1');
  assert.equal(found[0].words, 'If you have any questions, don’t hesitate to contact us.');
  assert.deepEqual(found[0].questions, [
    '“any questions”, “don’t hesitate”: a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.'
  ]);
  ['Click here to learn more.', 'Feel free to get in touch.', 'Thanks for reading!', 'Watch this space.'].forEach(function (text) {
    assert.equal(Skim.ending(blocks([text]), '').length, 1, text);
  });
});

test('a strong ending is left alone, and only the last paragraph is read', function () {
  assert.deepEqual(Skim.ending(blocks(['Any questions, ask.', 'Book a visit before March: two places are left.']), ''), []);
  assert.deepEqual(Skim.ending(blocks(['Warm homes.', { type: 'h2', text: 'Learn more' }]), ''), [], 'a heading is not the ending');
  assert.deepEqual(Skim.ending([], CTA), []);
});

test('an ending that doesn’t ask for the brief’s call to action is asked to', function () {
  var found = Skim.ending(blocks(['Our homes are warm.', 'We hope you enjoyed the story.']), CTA);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].questions, ['Your call to action isn’t in the last paragraph: “Book a visit to the house in Leeds.” Does the ending ask for it?']);
  assert.deepEqual(Skim.ending(blocks(['Our homes are warm.', 'Come and visit it on an open day.']), CTA), [], 'the same ask in other words');
  assert.deepEqual(Skim.ending(blocks(['Warm.', 'Learn more on an open day visit.']), CTA)[0].questions.length, 1, 'a weak phrase in a paragraph that asks for it');
});

test('the title is in the skim already when a heading says it, so Skim doesn\'t repeat it (U15)', function () {
  var item = function (kind, text) { return { kind: kind, blockId: 'b', text: text }; };
  assert.equal(Skim.titleInItems({ title: 'Settling Into the Right Words', items: [item('heading', 'Settling Into the Right Words'), item('first', 'Most.')] }), true);
  assert.equal(Skim.titleInItems({ title: '  A garden   log ', items: [item('heading', 'a garden log')] }), true, 'spacing and case aside');
  assert.equal(Skim.titleInItems({ title: 'Case study', items: [item('heading', 'The team')] }), false);
  assert.equal(Skim.titleInItems({ title: 'Case study', items: [item('first', 'Case study')] }), false, 'only a heading is the page\'s title');
  assert.equal(Skim.titleInItems({ title: '', items: [item('heading', '')] }), false, 'no title, nothing to repeat');
});
