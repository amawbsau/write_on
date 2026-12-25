'use strict';

// A section marker of the working .md typed in code, or in the middle of a paragraph, is the
// writer's words and not the start of a section (stream #188, code-markers); and a code fence left
// open by hand never takes in the real markers below it.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var Sections = require('../src/md-sections.js');

var MARKERS = ['<!-- overflow -->', '<!-- overflow-notes -->', '<!-- references -->', '<!-- writeon-images -->', '<!-- card -->', '<!-- title: X -->'];
var IMAGES = { pic: { id: 'pic', filename: 'a.png', mimeType: 'image/png', cardWidth: 'regular', dataUri: 'data:image/png;base64,AAAA' } };
var BIB = '@book{a, title = {<!-- overflow -->}}\n\n<!-- writeon-images -->\n\n@book{b, title = {B}}';

/** What a draft holds, less ids and dates: what a round trip must keep. */
function shape(doc) {
  return {
    title: doc.title,
    blocks: doc.blocks.map(function (b) { return [b.type, Boolean(b.ghosted), Boolean(b.fullwidth), b.activeVariant, b.variants]; }),
    cards: doc.overflow.map(function (c) { return c.text; }),
    notes: doc.meta.overflowNotes,
    references: doc.meta.references || '',
    images: Object.keys(doc.meta.images)
  };
}

function block(type, takes, how) {
  return Object.assign(Core.createBlock(type, takes, 0, how && how.ghosted), how && how.wide ? { fullwidth: true } : {});
}

/** A draft with something in every section, so a marker read wrongly shows somewhere. */
function draft(blocks, more) {
  var o = more || {};
  return Core.createDocument({
    title: 'Named',
    blocks: blocks.concat([block('p', ['![a](wo-img://pic)'])]),
    overflow: (o.cards || ['One.', 'Two.']).map(function (text) { return { id: text, text: text }; }),
    meta: { overflowNotes: o.notes === undefined ? 'Notes.' : o.notes, references: BIB, images: IMAGES }
  });
}

function keeps(doc) {
  var md = Core.serializeWorkingMarkdown(doc);
  assert.deepEqual(shape(Core.parseWorkingMarkdown(md)), shape(doc), md);
}

function brief(md) {
  var s = shape(Core.parseWorkingMarkdown(md));
  return { blocks: s.blocks.map(function (b) { return b[0] + ': ' + b[4].join(' || '); }), cards: s.cards, notes: s.notes, images: s.images };
}

var WRAPS = [{}, { wide: true }, { ghosted: true }, { wide: true, ghosted: true }];

test('a marker in a code block is code, however the block is wrapped', function () {
  MARKERS.forEach(function (m) {
    [m, 'a\n' + m + '\nb', 'a\n\n' + m + '\n\nb', m + '\n\nb', '  ' + m, MARKERS.join('\n\n')].forEach(function (code) {
      WRAPS.forEach(function (wrap) {
        keeps(draft([block('p', ['Before.']), block('code', [code], wrap), block('p', ['After.'])]));
        keeps(draft([block('code', ['x', code, 'y'], wrap), block('p', ['After.'])]));
      });
    });
  });
});

test('a marker in the middle of a line is words: in a paragraph, inline code, a heading, a list, a quote, a table', function () {
  MARKERS.forEach(function (m) {
    keeps(draft([
      block('p', ['The line ' + m + ' starts it.']), block('p', ['`' + m + '`']), block('p', [m + ' opens this.']), block('h2', [m]),
      block('ul', [m]), block('quote', [m]), block('table', ['| a | b |\n|---|---|\n| ' + m + ' | c |']),
      block('p', ['A break\\\n' + m]), block('p', ['Ends in ' + m, 'plain'])
    ]));
  });
});

test('a paragraph that is only a marker is kept where it is ghosted, full width or a take', function () {
  MARKERS.forEach(function (m) {
    keeps(draft([block('p', [m], { ghosted: true }), block('p', [m], { wide: true }), block('p', ['a', m, 'b']), block('p', ['a', m]), block('p', [m, 'a'])]));
  });
});

test('a marker in code in an Overflow card or the overflow notes stays there, between lines of code', function () {
  MARKERS.forEach(function (m) {
    ['```\n' + m + '\n```', '```js\na\n' + m + '\n\nb\n```', 'See ' + m + ' and `' + m + '`.'].forEach(function (text) {
      keeps(draft([block('p', ['Words.'])], { cards: [text, 'Two.', text] }));
      keeps(draft([block('p', ['Words.'])], { notes: 'Above.\n\n' + text + '\n\nBelow.' }));
    });
  });
});

test('a title comment names the draft only at its top', function () {
  assert.equal(Core.parseWorkingMarkdown('\n<!-- title: Named -->\n\nWords.').title, 'Named');
  keeps(draft([block('p', ['Words.']), block('p', ['<!-- title: Not this -->'])]));
  ['::: {.fullwidth}', ':::ghost'].forEach(function (open) {
    assert.deepEqual(brief(open + '\n<!-- title: Not this -->\n:::').blocks, ['p: <!-- title: Not this -->']);
  });
});

test('a code fence left open by hand ends at the real marker below it', function () {
  var rest = { cards: ['One.', 'Two.'], notes: 'Notes.', images: ['pic'] };
  var tail = '\n\n<!-- overflow -->\n\nOne.\n\n<!-- card -->\n\nTwo.\n\n<!-- overflow-notes -->\n\nNotes.\n\n<!-- writeon-images -->\n\n<!-- img:pic {} -->\ndata:image/png;base64,AAAA\n';
  ['```\na', '```js\na', '~~~\na', '```'].forEach(function (open) {
    var got = brief(open + tail);
    assert.deepEqual({ cards: got.cards, notes: got.notes, images: got.images }, rest, open);
    assert.equal(got.blocks.length, 1);
  });
});

test('a fence left open above and code in a card below: the marker between them is real', function () {
  ['```\nb\n```', '```js\nb\n```', '```\n\nb\n```', '~~~\nb\n~~~', '```', '```\n\nb', '````\nb\n````', 'words\n```\n\nb\n```', 'words\n```\nb\n```', 'words\n````'].forEach(function (card) {
    ['```\na', '```js\na', '```', '```\n\na'].forEach(function (open) {
      var md = open + '\n\n<!-- overflow -->\n\n' + card + '\n\n<!-- overflow-notes -->\n\nNotes.\n';
      var got = brief(md);
      assert.equal(got.notes, 'Notes.', md);
      assert.ok(got.cards.length > 0, md);
      assert.equal(got.blocks.length, 1, md);
    });
  });
});

test('a fence that never closes further down leaves the markers above it real', function () {
  var md = '```\na\n\n<!-- overflow -->\n\nwords\n```\n\n<!-- overflow-notes -->\n\nmore\n```\n';
  assert.deepEqual(brief(md), { blocks: ['code: a\n\n'], cards: ['words\n```'], notes: 'more\n```', images: [] });
});

test('cards that hold the two halves of a cut code block stay two cards', function () {
  assert.deepEqual(brief('A.\n\n<!-- overflow -->\n\n```\na\n\n<!-- card -->\n\nb\n```').cards, ['```\na', 'b\n```']);
});

test('markers by hand still count without blank lines round them, spaced as they like', function () {
  assert.deepEqual(brief('A.\n<!--overflow-->\nOne.\n<!--  card  -->\nTwo.\n  <!--\noverflow-notes\n-->\nNotes.'), { blocks: ['p: A.'], cards: ['One.', 'Two.'], notes: 'Notes.', images: [] });
  assert.deepEqual(brief('```\na\n```\n<!-- overflow -->\nOne.').cards, ['One.']);
});

test('sections: the parts of a file, null references when it has no such section', function () {
  assert.deepEqual(Sections.sections('A.'), { body: 'A.', overflow: '', overflowNotes: '', references: null, images: '' });
  assert.deepEqual(Sections.sections('A.\n<!-- references -->\nB.\n<!-- writeon-images -->\nC.'),
    { body: 'A.\n', overflow: '', overflowNotes: '', references: '\nB.\n', images: '\nC.' });
});

/* Made-up drafts, the same ones every run ------------------------------------------------- */

function random(seed) {
  var s = seed;
  return function (list) {
    s = (s * 1103515245 + 12345) % 2147483648;
    return list[Math.floor((s / 2147483648) * list.length)];
  };
}

test('made-up drafts read back as they were written', function () {
  var pick = random(188);
  var some = function (make) { return Array.from({ length: pick([1, 1, 2, 3, 5]) }, make); };
  var lines = MARKERS.concat(['', 'a', '  b', ':::', '---', ':::ghost', '```', '~~~', '```js', '# c']);
  // Code may not start or end with a blank line, nor a card's hold a marker between two: only a new format could tell those.
  var bare = lines.filter(Boolean);
  var body = function () { return [pick(['a', 'b'])].concat(some(function () { return pick(lines); }), pick(['a', 'b'])).join('\n'); };
  var tight = function () { return '~~~~\n' + some(function () { return pick(bare); }).join('\n') + '\n~~~~'; };
  var words = function () { return pick(['Some words', 'and `<!-- card -->`', '$x^2$ here', 'on ' + pick(MARKERS) + ' goes', '{a || >b} {~~c~~}', 'one^[a note]']); };
  for (var n = 0; n < 3000; n += 1) {
    keeps(draft(some(function () {
      var kind = pick(['code', 'code', 'p', 'h2', 'quote']);
      return block(kind, some(kind === 'code' ? body : words), { ghosted: pick([0, 0, 1]), wide: pick([0, 0, 1]) });
    }), { cards: some(function () { return pick([tight, words])(); }).concat('Last.'), notes: pick(['', 'Notes.', 'A.\n\n' + tight()]) }));
  }
});

/* A single card's own marker (one-card, ADR 0074) ------------------------------------------ */

/** The Overflow reader of the app before #320, as it was: any card comment cuts, wherever it is. */
function cardsBefore320(overflow) {
  var text = overflow.trim();
  var cut = /<!--\s*card\s*-->/.test(text) ? /\n*<!--\s*card\s*-->\n*/ : /\n{2,}/;
  return text.split(cut).map(function (c) { return c.trim(); }).filter(Boolean);
}

function overflowOf(doc) {
  return Sections.sections(Core.serializeWorkingMarkdown(doc)).overflow;
}

function withCards(cards) {
  return draft([block('p', ['Words.'])], { cards: cards });
}

test('one card is written with a card marker before it, and a blank line in it keeps it one card', function () {
  assert.equal(overflowOf(withCards(['One.\n\nStill one.'])).trim(), '<!-- card -->\n\nOne.\n\nStill one.');
  ['One.', 'One.\n\nStill one.', '- a\n\n- b\n\n\n- c', '```\na\n\n\nb\n```', '```\na\n<!-- card -->\n\nb\n```', 'On <!-- card --> it\n\ngoes.', '```\n\nleft open'].forEach(function (card) {
    keeps(withCards([card]));
  });
});

test('no cards, two or more, and one beside empty ones are written as the file always had them', function () {
  assert.equal(overflowOf(withCards([])), '');
  assert.equal(overflowOf(withCards([' ', ''])), '');
  assert.equal(overflowOf(withCards(['A.\n\nB.', 'C.'])).trim(), 'A.\n\nB.\n\n<!-- card -->\n\nC.');
  assert.equal(overflowOf(withCards(['', 'A.\n\nB.', ' '])).trim(), '<!-- card -->\n\nA.\n\nB.');
});

test('a file saved before, with one unmarked card, reads as it did: a card for each paragraph', function () {
  assert.deepEqual(brief('A.\n\n<!-- overflow -->\n\nOne.\n\nTwo.\n').cards, ['One.', 'Two.']);
  assert.deepEqual(brief('A.\n\n<!-- overflow -->\n\nOne.\n').cards, ['One.']);
});

test('text for comparing leaves a single card\'s marker out, and nothing else', function () {
  var comparing = function (doc) { return Core.serializeWorkingMarkdown(doc, { forComparing: true }); };
  var one = withCards(['One.\n\nStill one.']);
  assert.equal(comparing(one), Core.serializeWorkingMarkdown(one).replace('<!-- card -->\n\n', ''));
  [[], ['One.', 'Two.']].forEach(function (cards) {
    assert.equal(comparing(withCards(cards)), Core.serializeWorkingMarkdown(withCards(cards)));
  });
});

test('made-up drafts with no card, one or several read back whole, by this reader and the one before #320', function () {
  var pick = random(321);
  var part = function () { return pick(['Some words.', '# A heading', '- a\n- b', '> said', '```\na\n\nb\n```', '~~~\n<!-- overflow-notes -->\nx\n~~~', 'one^[a note]', '---', '```\n<!-- card -->\n```']); };
  for (var n = 0; n < 3000; n += 1) {
    var cards = Array.from({ length: pick([0, 1, 1, 2, 3]) }, function () {
      return Array.from({ length: pick([1, 2, 3]) }, part).join(pick(['\n\n', '\n\n\n']));
    });
    keeps(withCards(cards));
    if (cards.join().indexOf('<!--') === -1) assert.deepEqual(cardsBefore320(overflowOf(withCards(cards))), cards);
  }
});
