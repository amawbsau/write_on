'use strict';

// Stream #259 slice K4, fq-40: bold and italic in Source over several paragraphs, and over half a
// pair of marks (src/format-marks.js, inSource). The marks go on each line's own words, never
// across a line's end or round its heading or list mark, so none is left showing; given again they
// come off. No letter but a star is ever added or taken.
var test = require('node:test');
var assert = require('node:assert/strict');
var FormatMarks = require('../src/format-marks.js');

/** Source with [ and ] round the selection, for reading a case at a glance. */
function run(marked, marker) {
  var start = marked.indexOf('[');
  var end = marked.indexOf(']') - 1;
  var text = marked.replace(/[[\]]/g, '');
  var next = FormatMarks.inSource(text, start, end, marker);
  assert.equal(next.text.replace(/\*/g, ''), text.replace(/\*/g, ''), 'only stars are added or taken');
  return next.text.slice(0, next.start) + '[' + next.text.slice(next.start, next.end) + ']' + next.text.slice(next.end);
}

test('bold across two paragraphs goes on each paragraph\'s words; again, it comes off both', function () {
  var on = run('[One here.\n\nTwo there.]', '**');
  assert.equal(on, '[**One here.**\n\n**Two there.**]');
  assert.equal(run(on, '**'), '[One here.\n\nTwo there.]');
  assert.equal(run('Lead [one.\n\nTwo] tail.', '*'), 'Lead [*one.*\n\n*Two*] tail.', 'part of the first and of the last');
  assert.equal(run('Lead [*one.*\n\n*Two*] tail.', '*'), 'Lead [one.\n\nTwo] tail.');
});

test('a paragraph that has the format already is left, and the others get it; all having it, it comes off all', function () {
  assert.equal(run('[**One.**\n\nTwo.\n\nThree.]', '**'), '[**One.**\n\n**Two.**\n\n**Three.**]');
  assert.equal(run('[**One.**\n\n**Two.**]', '**'), '[One.\n\nTwo.]');
  assert.equal(run('[*One.*\n\nTwo.]', '**'), '[***One.***\n\n**Two.**]', 'italic is not bold: both get bold');
});

test('the marks go inside a heading\'s, a quote\'s and a list item\'s own mark, and on each line of a list', function () {
  assert.equal(run('[# Title\n\nWords.]', '**'), '[# **Title**\n\n**Words.**]');
  assert.equal(run('[- one\n- two\n1. three\n> four]', '*'), '[- *one*\n- *two*\n1. *three*\n> *four*]');
  assert.equal(run('[- *one*\n- *two*\n1. *three*\n> *four*]', '*'), '[- one\n- two\n1. three\n> four]');
  assert.equal(run('[## Two\n\n* star item]', '**'), '[## **Two**\n\n* **star item**]');
});

test('lines that are not words are left: an empty line, a rule, a table\'s row, a fence, a take\'s frame', function () {
  var text = '[One.\n\n---\n\n| a | b |\n|---|---|\n\n```\ncode\n```\n\n:::alt [2]\nTwo.\n:::]';
  var start = 0;
  var bare = text.replace(/^\[|\]$/g, '');
  var next = FormatMarks.inSource(bare, start, bare.length, '**');
  assert.equal(next.text, '**One.**\n\n---\n\n| a | b |\n|---|---|\n\n```\ncode\n```\n\n:::alt [2]\n**Two.**\n:::');
  assert.equal(FormatMarks.inSource(next.text, next.start, next.end, '**').text, bare);
  assert.deepEqual(FormatMarks.inSource('\n\n', 0, 2, '**'), { text: '\n\n', start: 0, end: 2 }, 'no words at all: nothing changes');
  // What the working text says in comments, and a picture's data, are not words either.
  var kept = '<!-- title: Pioneers -->\n\nOne.\n\n<!-- img:p1 {"alt":""} -->\ndata:image/png;base64,iVBORw0KGgo=\n\n<!-- card -->';
  assert.equal(FormatMarks.inSource(kept, 0, kept.length, '*').text, kept.replace('One.', '*One.*'));
});

test('half a pair of marks at the selection\'s edge is not taken for words', function () {
  assert.equal(run('[**bold]** text', '**'), '[bold] text', 'the opening marks chosen with the words: bold comes off');
  assert.equal(run('**[bold**] text', '**'), '[bold] text');
  assert.equal(run('a [*b] c* d', '**'), 'a ***[b]** c* d', 'bold goes on the word, inside the italic it is in');
  assert.equal(run('[*a* b]', '**'), '**[*a* b]**', 'a whole pair inside is not a half');
  assert.equal(run('2 [* 3] * 4', '**'), '2 **[* 3]** * 4', 'a star that is the writer\'s own is words');
});

test('one line is as it was: the cases format-words pinned', function () {
  assert.equal(run('a [b] c', '**'), 'a **[b]** c');
  assert.equal(run('a **[b]** c', '**'), 'a [b] c');
  assert.equal(run('[**x**]', '*'), '*[**x**]*');
  assert.equal(run('a [b\nc] d', '**'), 'a [**b**\n**c**] d', 'two lines of one paragraph: each its own, which reads the same');
});

// The review of #400: on, then off, gives back the exact text for every kind of line, and no stars pile up.
function thrice(text, marker) {
  var seen = [text];
  var at = { text: text, start: 0, end: text.length };
  for (var i = 0; i < 3; i += 1) {
    at = FormatMarks.inSource(at.text, at.start, at.end, marker);
    seen.push(at.text);
  }
  return seen;
}

test('over several lines, on then off gives back the exact text: a take, a ghost, a picture, the writer\'s own stars', function () {
  var cases = [
    'The {quay || >pier} was wet.\n\nGulls waited.',
    'A {~~very~~} long day.\n\nGulls waited.',
    'See ![a boat](wo-img://boat) here.\n\nGulls waited.',
    '2 * 3 * 4 is twelve.\n\nGulls waited.',
    'The {*quay* || >**pier**} was wet.\n\n- one\n- two',
    '# Title\n\n> quoted {a || >b} words\n\n1. first'
  ];
  cases.forEach(function (text) {
    ['**', '*'].forEach(function (marker) {
      var seen = thrice(text, marker);
      assert.notEqual(seen[1], text, 'on: ' + JSON.stringify(text));
      assert.equal(seen[2], text, 'off again, exactly: ' + JSON.stringify(seen[1]));
      assert.equal(seen[3], seen[1], 'and on again as the first time');
      assert.doesNotMatch(seen[1], /\*{4}/, 'no stars pile up');
    });
  });
  assert.equal(thrice('The {quay || >pier} was wet.\n\nGulls waited.', '**')[1], '**The {quay || >pier} was wet.**\n\n**Gulls waited.**');
});

test('a line the marks would not read right on is left as it is, and the rest take them and give them back', function () {
  var text = '**Bold** then plain.\n\nGulls waited.';
  var seen = thrice(text, '**');
  assert.equal(seen[1], '**Bold** then plain.\n\n**Gulls waited.**', 'bold round a line that has bold in it would pile up: left');
  assert.equal(seen[2], text);
  var both = thrice('*One.*\n\nTwo.', '**');
  assert.deepEqual(both.slice(1, 3), ['***One.***\n\n**Two.**', '*One.*\n\nTwo.']);
  var mixed = thrice('**One.**\n\nTwo.', '**');
  assert.deepEqual(mixed.slice(1, 3), ['**One.**\n\n**Two.**', 'One.\n\nTwo.'], 'one had it: the other gets it; then off both');
});

test('a line with the same format on some of its words is left alone; the other format goes round it (second review of #400)', function () {
  var text = 'One **very** long day.\n\nGulls waited.';
  var bold = thrice(text, '**');
  assert.deepEqual(bold.slice(1, 3), ['One **very** long day.\n\n**Gulls waited.**', text], '"very" keeps its bold');
  var italic = thrice(text, '*');
  assert.deepEqual(italic.slice(1, 3), ['*One **very** long day.*\n\n*Gulls waited.*', text]);
  var slanted = thrice('One *very* long day.\n\nGulls waited.', '*');
  assert.deepEqual(slanted.slice(1, 3), ['One *very* long day.\n\n*Gulls waited.*', 'One *very* long day.\n\nGulls waited.']);
});
