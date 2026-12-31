'use strict';

// Point first, Skim view (issue #42, slice CM5): what a skimmer sees of a draft (the title, the
// headings, each paragraph's first sentence, the bold text and the last line), and a slow start
// asked for the point.
var test = require('node:test');
var assert = require('node:assert/strict');
var Skim = require('../src/skim.js');

function blocks(list) {
  return list.map(function (b, i) {
    return typeof b === 'string' ? { id: 'b' + i, type: 'p', text: b } : Object.assign({ id: 'b' + i }, b);
  });
}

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

test('a plain opening asks nothing, nor does a draft with nothing in it', function () {
  assert.deepEqual(Skim.check(blocks(['Our homes stay warm all winter.'])), []);
  assert.deepEqual(Skim.check(blocks([{ type: 'h1', text: 'We are delighted' }, 'The Joneses bought their semi in 2015.'])), [], 'a heading is not the opening');
  assert.deepEqual(Skim.check([]), []);
});

test('a slow start is asked to open with the point', function () {
  var found = Skim.check(blocks(['In today\'s world, energy matters more than ever. Our retrofit keeps the house warm.']));
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'opening');
  assert.equal(found[0].blockId, 'b0');
  assert.equal(found[0].words, 'In today\'s world, energy matters more than ever.');
  assert.match(found[0].questions[0], /^“In today's world”: a slow start/);
  ['We are delighted to share our latest project.', 'As you may know, prices have risen.',
    'Have you ever wondered why old houses are cold?', 'In this post, I look at heat pumps.',
    'So, I wanted to tell you about our new homes.'].forEach(function (text) {
    assert.equal(Skim.check(blocks([text])).length, 1, text);
  });
  ['This report recommends a fabric-first retrofit.', 'Welcome warmth is what they wanted.'].forEach(function (text) {
    assert.equal(Skim.check(blocks([text])).length, 0, text);
  });
});

// A strong end (issue #42, slice CM6): the last paragraph is asked for the next step when it ends
// weakly ("don't hesitate", "any questions", "learn more"), after the peak-end rule.

test('a weak ending is asked for the next step', function () {
  var found = Skim.ending(blocks(['Our homes are warm.', 'If you have any questions, don’t hesitate to contact us.']));
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'ending');
  assert.equal(found[0].blockId, 'b1');
  assert.equal(found[0].words, 'If you have any questions, don’t hesitate to contact us.');
  assert.deepEqual(found[0].questions, [
    '“any questions”, “don’t hesitate”: a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.'
  ]);
  ['Click here to learn more.', 'Feel free to get in touch.', 'Thanks for reading!', 'Watch this space.'].forEach(function (text) {
    assert.equal(Skim.ending(blocks([text])).length, 1, text);
  });
});

test('a strong ending is left alone, and only the last paragraph is read', function () {
  assert.deepEqual(Skim.ending(blocks(['Any questions, ask.', 'Book a visit before March: two places are left.'])), []);
  assert.deepEqual(Skim.ending(blocks(['Warm homes.', { type: 'h2', text: 'Learn more' }])), [], 'a heading is not the ending');
  assert.deepEqual(Skim.ending([]), []);
});

test('the title is in the skim already when a heading says it, so Skim doesn\'t repeat it (U15)', function () {
  var item = function (kind, text) { return { kind: kind, blockId: 'b', text: text }; };
  assert.equal(Skim.titleInItems({ title: 'Settling Into the Right Words', items: [item('heading', 'Settling Into the Right Words'), item('first', 'Most.')] }), true);
  assert.equal(Skim.titleInItems({ title: '  A garden   log ', items: [item('heading', 'a garden log')] }), true, 'spacing and case aside');
  assert.equal(Skim.titleInItems({ title: 'Case study', items: [item('heading', 'The team')] }), false);
  assert.equal(Skim.titleInItems({ title: 'Case study', items: [item('first', 'Case study')] }), false, 'only a heading is the page\'s title');
  assert.equal(Skim.titleInItems({ title: '', items: [item('heading', '')] }), false, 'no title, nothing to repeat');
});
