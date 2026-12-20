'use strict';

// Quoted words (src/quotes.js): a quotation is the point, not the writer's own wording, so no
// check flags words inside one. Moved out of style-guides.js (stream #187, core-facade).
var test = require('node:test');
var assert = require('node:assert/strict');
var Quotes = require('../src/quotes.js');

test('quotedRanges finds curly, straight and single-curly quotations in order', function () {
  var text = 'He said “go” and ‘stay’ and "wait".';
  var spans = Quotes.quotedRanges(text).map(function (r) { return text.slice(r[0], r[1]); });
  assert.deepEqual(spans, ['“go”', '‘stay’', '"wait"']);
});

test('quotedRanges treats apostrophes and an unclosed quote as no quotation', function () {
  assert.deepEqual(Quotes.quotedRanges('It’s the writers’ room.'), []);
  assert.deepEqual(Quotes.quotedRanges('An open “quote that never closes'), []);
  assert.deepEqual(Quotes.quotedRanges(null), []);
  assert.deepEqual(Quotes.quotedRanges('‘a’'), [[0, 3]], 'a single-curly quotation at the very start');
});

test('withoutQuotes blanks each quotation to spaces, keeping the length', function () {
  assert.equal(Quotes.withoutQuotes('a “b c” d'), 'a       d');
  assert.equal(Quotes.withoutQuotes(undefined), '');
});

test('unquotedMatches keeps only the matches outside a quotation', function () {
  var text = 'Clearly, “clearly” is clearly said.';
  var found = Quotes.unquotedMatches(/\bclearly\b/gi, text);
  assert.deepEqual(found.map(function (h) { return h.index; }), [0, 22]);
  assert.equal(found[0].text, 'Clearly');
  assert.equal(found[1].groups[0], 'clearly');
});

test('unquotedIndexOf finds a phrase as written, whatever its case, outside quotations', function () {
  var text = '“Basically,” she said, basically.';
  assert.equal(Quotes.unquotedIndexOf(text, 'BASICALLY'), text.lastIndexOf('basically'));
  assert.equal(Quotes.unquotedIndexOf('Only “quoted” here.', 'quoted'), -1);
  assert.equal(Quotes.unquotedIndexOf('A (b) c.', '(b)'), 2);
});
