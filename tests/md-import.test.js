'use strict';

// Slice M3 (issue #21): Markdown from elsewhere that the working .md writes its own way. Footnotes
// ([^1] with [^1]: text) become the app's notes (^[text], ADR 0008); reference links ([words][ref]
// with [ref]: address) become ordinary links. Read when a .md is opened or pasted (src/md-import.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var Import = require('../src/md-import.js');
var Core = require('../src/core.js');

test('a footnote becomes a side note where it is referred to, and its definition goes', function () {
  assert.equal(
    Import.resolveReferences('The tide turned.[^1] Then it rained.[^rain]\n\n[^1]: At six.\n[^rain]: Hard, from the west.'),
    'The tide turned.^[At six.] Then it rained.^[Hard, from the west.]\n'
  );
});

test('a footnote may run on over indented lines and hold a link', function () {
  assert.equal(
    Import.resolveReferences('Nets.[^n]\n\n[^n]: Mended by hand,\n    see [the guide](https://e.com).\n\nAfter.'),
    'Nets.^[Mended by hand, see [the guide](https://e.com).]\n\n\nAfter.'
  );
});

test('a reference link, full, collapsed or shortcut, becomes an ordinary link; labels ignore case', function () {
  var md = 'See [the harbour][h], [Tides][] and [moon].\n\n[h]: https://e.com/h\n[tides]: <https://e.com/t>\n[Moon]: https://e.com/m "The moon"';
  assert.equal(Import.resolveReferences(md), 'See [the harbour](https://e.com/h), [Tides](https://e.com/t) and [moon](https://e.com/m).\n');
  assert.equal(Import.resolveReferences('![a gull][g]\n\n[g]: https://e.com/g.png'), '![a gull](https://e.com/g.png)\n');
});

test('an address with spaces or brackets is escaped so it stays one link', function () {
  assert.equal(Import.resolveReferences('[x][a]\n\n[a]: <https://e.com/a b(c)>'), '[x](https://e.com/a%20b%28c%29)\n');
});

test('what is not a reference is left alone', function () {
  var md = [
    'A [margin]{.marginnote} note, a [link](https://e.com), a side note^[kept] and [unknown] words.',
    '',
    'Code `[a][b]` and `[^1]` stay.',
    '',
    '```',
    '[^1]: not a definition inside code',
    '[a]: https://e.com',
    '```',
    '',
    '[a]: https://e.com/a'
  ].join('\n');
  var out = Import.resolveReferences(md);
  assert.match(out, /A \[margin\]\{\.marginnote\} note, a \[link\]\(https:\/\/e\.com\), a side note\^\[kept\] and \[unknown\] words\./);
  assert.match(out, /Code `\[a\]\[b\]` and `\[\^1\]` stay\./);
  assert.match(out, /```\n\[\^1\]: not a definition inside code\n\[a\]: https:\/\/e\.com\n```/);
  assert.doesNotMatch(out, /e\.com\/a/, 'an unused definition shows nothing, as in CommonMark');
  assert.equal(Import.resolveReferences('No references here.'), 'No references here.');
  assert.equal(Import.resolveReferences('A [^9] with no note.'), 'A [^9] with no note.');
});

test('opening a .md: footnotes and reference links arrive as notes and links', function () {
  var doc = Core.parseWorkingMarkdown('# Harbour\n\nRead [the guide][g].[^1]\n\n[g]: https://e.com/g\n[^1]: Twice.');
  assert.equal(doc.blocks.length, 2);
  assert.equal(doc.blocks[1].variants[0], 'Read [the guide](https://e.com/g).^[Twice.]');
});

// Blocks written other ways: underlined headings, "1)" numbers, quotes of several paragraphs

function shapes(md) {
  return Core.parseWorkingMarkdown(md).blocks.map(function (b) {
    return [b.type, b.variants[0]].concat(b.start ? [b.start] : []);
  });
}

test('an underlined heading reads as heading 1 (===) or 2 (---), and is written with #', function () {
  var md = 'The Harbour\n===========\n\nMorning\n-------\n\nTwo lines\nof heading\n===\n\nText.';
  assert.deepEqual(shapes(md), [['h1', 'The Harbour'], ['h2', 'Morning'], ['h1', 'Two lines of heading'], ['p', 'Text.']]);
  assert.match(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(md)), /# The Harbour\n\n## Morning\n/);
  assert.deepEqual(shapes('Text.\n\n---\n\nMore.'), [['p', 'Text.'], ['hr', '---'], ['p', 'More.']], 'a rule after a blank line stays a rule');
});

test('"1)" numbers a list as "1." does, keeping its start, and is written with "."', function () {
  assert.deepEqual(shapes('3) cast off\n4) haul in'), [['ol', 'cast off', 3], ['ol', 'haul in']]);
  assert.deepEqual(shapes('Steps:\n1) cast off'), [['p', 'Steps:'], ['ol', 'cast off']]);
  assert.match(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown('1) cast off')), /(^|\n)1\. cast off\n/);
});

test('a quote of several paragraphs keeps them, one quote block each', function () {
  assert.deepEqual(shapes('> The sea\n> keeps no diary.\n>\n> Nor do I.\n\nAfter.'), [
    ['quote', 'The sea keeps no diary.'],
    ['quote', 'Nor do I.'],
    ['p', 'After.']
  ]);
  assert.deepEqual(shapes('>\n> Only.\n>'), [['quote', 'Only.']], 'empty quote lines at the ends add nothing');
});
