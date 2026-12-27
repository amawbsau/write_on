'use strict';

// The rules for bold and italic marks (src/format-marks.js): on a piece of Markdown, and in Source.
var test = require('node:test');
var assert = require('node:assert/strict');
var Marks = require('../src/format-marks.js');

test('bold and italic go on, come off, and leave each other', function () {
  [['word', '**', '**word**'], ['**word**', '**', 'word'], ['*word*', '**', '***word***'], ['***word***', '**', '*word*'],
    ['word', '*', '*word*'], ['*word*', '*', 'word'], ['**word**', '*', '***word***'], ['***word***', '*', '**word**'],
    ['a **b** c', '**', '**a b c**'], ['a *b* **c**', '*', '*a b **c***'], ['a {b || c **d**}', '**', '**a {b || c **d**}**'],
    ['a `*b*`', '*', '*a `*b*`*']].forEach(function (one) {
    assert.equal(Marks.toggled(one[0], one[1]), one[2], one[1] + ' on ' + one[0]);
  });
});

test('words hold a format when each of them has it, spaces aside', function () {
  assert.equal(Marks.holds('**a** **b**', '**'), true);
  assert.equal(Marks.holds('**a** b', '**'), false);
  assert.equal(Marks.holds('***a***', '*'), true);
  assert.equal(Marks.holds('**a**', '*'), false);
  assert.equal(Marks.holds('', '**'), false);
});

/** Source with the selection between [ and ]. */
function source(marked, marker) {
  var start = marked.indexOf('[');
  var end = marked.indexOf(']') - 1;
  var out = Marks.inSource(marked.replace(/[[\]]/g, ''), start, end, marker);
  return out.text.slice(0, out.start) + '[' + out.text.slice(out.start, out.end) + ']' + out.text.slice(out.end);
}

test('in Source the marks go round the selection, or come off from round it or inside it', function () {
  [['a [b] c', '**', 'a **[b]** c'], ['a **[b]** c', '**', 'a [b] c'], ['a [**b**] c', '**', 'a [b] c'], ['a *[b]* c', '**', 'a ***[b]*** c'],
    ['a ***[b]*** c', '**', 'a *[b]* c'], ['a [***b***] c', '**', 'a [*b*] c'], ['a [b] c', '*', 'a *[b]* c'], ['a *[b]* c', '*', 'a [b] c'],
    ['a **[b]** c', '*', 'a ***[b]*** c'], ['a ***[b]*** c', '*', 'a **[b]** c'], ['a [*b*] c', '*', 'a [b] c'], ['a [***b***] c', '*', 'a [**b**] c'],
    ['[]', '**', '**[]**'], ['**[]**', '**', '[]'], ['**[b] c', '**', '****[b]** c'], ['[***]', '**', '**[***]**'], ['[***b**]', '**', '**[***b**]**']].forEach(function (one) {
    assert.equal(source(one[0], one[1]), one[2], one[1] + ' on ' + one[0]);
  });
});
