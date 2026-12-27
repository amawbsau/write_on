'use strict';

// Made-up drafts from a seed (tests/inline-render-stored.e2e.test.js): every kind of thing a
// paragraph holds, nested and side by side, and the marks the page can lay over it. The same seed
// makes the same draft and the same marks.

var Core = require('../../src/core.js');

function random(seed) {
  var a = seed >>> 0;
  function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    int: function (n) { return Math.floor(next() * n); },
    chance: function (p) { return next() < p; },
    pick: function (list) { return list[Math.floor(next() * list.length)]; }
  };
}

var WORDS = ['the', 'boat', 'came', 'late', 'Harbour', 'and', 'gulls', 'waited', 'very', 'quietly', 'it\u2019s', 'don\'t', 'was',
  'seen', 'really', 'o', 'a', 'I', 'naïve', 'café', '🌊', '👩‍🚒', '🇮🇪', 'שלום', 'עולם', 'مرحبا', 'بالعالم', '漢字', 'x<y', 'a&b', '1,000', 'e.g.'];
var PUNCT = ['.', '.', '.', '!', '?', ',', ';', ':', ' —', '…', ''];
var PICTURE = 'data:image/png;base64,iVBORw0KGgo=';
var LENSES = ['lab', 'style', 'echo', 'abstract', 'consistency', 'slips', 'phrases', 'claims', 'not-a-lens'];
var BLOCK_TYPES = ['p', 'p', 'p', 'p', 'p', 'p', 'quote', 'quote', 'h1', 'h2', 'h3', 'ul', 'ol', 'code', 'hr'];

function words(r, most) {
  var out = [];
  var n = 1 + r.int(most || 4);
  for (var i = 0; i < n; i += 1) out.push(r.pick(WORDS));
  return out.join(' ');
}

function sentence(r) {
  var s = words(r, 7);
  return s.charAt(0).toUpperCase() + s.slice(1) + r.pick(PUNCT);
}

/** A take's options, one of them marked as showing: a || >b. */
function take(r, depth) {
  var n = 2 + r.int(3);
  var at = r.int(n);
  var options = [];
  for (var i = 0; i < n; i += 1) {
    var one = r.chance(0.1) ? '' : piece(r, depth + 1);
    options.push((i === at && i > 0 ? '>' : '') + one.replace(/\|\|/g, '|'));
  }
  var group = r.chance(0.2) ? '#g' + r.int(3) + ':' : '';
  return '{' + group + options.join(' || ') + '}';
}

var SIMPLE = [
  function (r) { return words(r); },
  function (r) { return words(r); },
  function (r) { return sentence(r); },
  function (r) { return '“' + sentence(r) + '”'; },
  function (r) { return '"' + words(r) + '"'; },
  function (r) { return '‘' + words(r) + '’'; },
  function (r) { return '`' + words(r, 2) + ' *x* **y**`'; },
  function (r) { return '`` a ` ' + words(r, 2) + ' ``'; },
  function (r) { return r.pick(['$x^2$', '$\\alpha + \\beta$', '$\\frac{1}{2}$', '$\\notacommand{$', '$5 and $6', '$$\\sum_{i=0}^{n} i$$', '$$ E = mc^2 $$']); },
  function (r) { return '![' + (r.chance(0.5) ? words(r, 2) : '') + '](' + r.pick([PICTURE, 'wo-img://here', 'wo-img://wide', 'wo-img://gone', 'https://example.com/a.png', 'pictures/a.png']) + ')'; },
  function (r) { return '[' + words(r, 2) + '](' + r.pick(['https://example.com/x', 'http://example.com/?q=1&r=2', 'mailto:a@example.com', 'javascript:alert(1)', '#here']) + ')'; },
  function (r) { return r.pick(['<https://example.com/y>', 'https://example.com/bare', '<mailto:b@example.com>']); },
  function (r) { return r.pick(['\\*', '\\_', '\\[', '\\$', '\\\\', '\\#']); },
  function () { return '\\\n'; },
  function (r) { return r.pick(['[@smith2000]', '@smith2000', '[see @jones1999, p. 4; @smith2000]', '[@nobody]', '-@jones1999', 'a@example.com']); },
  function (r) { return r.pick(['*', '**', '_', '~~', '{', '}', '||', '[', ']', '^', '$', '`', '  ', '\n', '\u00A0', '<b>x</b>']); }
];

var WRAPS = [
  function (s) { return '*' + s + '*'; },
  function (s) { return '**' + s + '**'; },
  function (s) { return '***' + s + '***'; },
  function (s) { return '_' + s + '_'; },
  function (s) { return '__' + s + '__'; },
  function (s) { return '~~' + s + '~~'; }
];

/** One thing in a paragraph, which may hold others. */
function piece(r, depth) {
  if (depth > 2) return words(r, 3);
  var roll = r.int(20);
  if (roll < 9) return SIMPLE[r.int(SIMPLE.length)](r);
  if (roll < 13) return WRAPS[r.int(WRAPS.length)](piece(r, depth + 1) + (r.chance(0.5) ? ' ' + piece(r, depth + 1) : ''));
  if (roll < 15) return take(r, depth);
  if (roll < 16) return '{~~' + piece(r, depth + 1) + (r.chance(0.3) ? ' ' + piece(r, depth + 1) : '') + '~~}';
  if (roll < 17) return '^[' + piece(r, depth + 1) + ']';
  if (roll < 18) return '[' + piece(r, depth + 1) + ']{.marginnote}';
  if (roll < 19) return '[' + words(r, 3) + ']{.newthought}';
  return WRAPS[r.int(WRAPS.length)](words(r));
}

function paragraph(r) {
  var roll = r.int(20);
  if (roll === 0) return '';
  if (roll === 1) return r.pick([' ', '\\\n', '{~~~~}', '{ || }', '“”', '^[]', '**', '“', '"a" ', ' and ']);
  var n = roll === 2 ? 40 + r.int(60) : 1 + r.int(9);
  var out = '';
  for (var i = 0; i < n; i += 1) {
    if (i > 0) out += r.pick([' ', ' ', ' ', ' ', '', ' and ', '. ']);
    out += piece(r, 0);
  }
  // Ghosts and takes at the very start and end, where the page adds its own characters.
  if (r.chance(0.1)) out = '{~~' + words(r) + '~~} ' + out;
  if (r.chance(0.1)) out += ' {~~' + words(r) + '~~}';
  if (r.chance(0.08)) out = sentence(r) + ' ' + sentence(r) + ' ' + out;
  if (r.chance(0.04)) out = new Array(2 + r.int(6)).join(out + ' ');
  return out;
}

function quoted(r, text) {
  if (r.chance(0.2)) return text;
  var marks = r.pick([['“', '”'], ['"', '"'], ['‘', '’'], ['«', '»'], ['“', ''], ['', '”']]);
  return marks[0] + text + marks[1] + r.pick(['', '', '.', ',', ' —', '. ']);
}

function block(r, id) {
  var type = r.pick(BLOCK_TYPES);
  var variants = [];
  var n = r.chance(0.15) ? 2 + r.int(3) : 1;
  for (var i = 0; i < n; i += 1) {
    var text = type === 'hr' ? '' : paragraph(r);
    if (type === 'quote') text = quoted(r, text);
    if (type === 'code' && r.chance(0.4)) text += '\n\n  ' + words(r) + '\n';
    variants.push(text);
  }
  var out = { id: id, type: type, variants: variants, activeVariant: r.int(n) };
  if (r.chance(0.08)) out.ghosted = true;
  if (r.chance(0.04)) out.fullwidth = true;
  if (type === 'code' && r.chance(0.5)) out.lang = 'js';
  return out;
}

var META = {
  images: {
    here: { dataUri: PICTURE },
    wide: { dataUri: PICTURE, cardWidth: 'full' }
  },
  references: '@article{smith2000, author = {Smith, Ann}, year = {2000}, title = {Tides}, journal = {Sea}}\n' +
    '@book{jones1999, author = {Jones, Bo and Kay, Cy}, year = {1999}, title = {Gulls}, publisher = {Quay}}'
};

/** A phrase that is, or is nearly, in the paragraph's words as they read. */
function phraseFrom(r, b) {
  var raw = b.variants[b.activeVariant] || '';
  var plain = r.chance(0.8) ? Core.stripMarkdownFormatting(Core.resolveInlineClean(raw)) : raw;
  if (!plain) return r.pick(['', 'a', 'the', 'gulls']);
  var at = r.int(plain.length);
  var phrase = plain.slice(at, at + 1 + r.int(r.chance(0.7) ? 12 : 40));
  if (r.chance(0.5)) phrase = phrase.trim();
  if (r.chance(0.12)) phrase = phrase.toUpperCase();
  return r.chance(0.05) ? r.pick(['.', '(', 'the', '“', '*', '$']) : phrase;
}

/** The marks over a draft's paragraphs: the Lab's, the style guides', a trim's, the ear's cue. */
function marks(r, blocks) {
  var out = { spine: r.chance(0.3), lens: null, style: null, trim: null, walk: 0, cue: null };
  function each(most, make) {
    var list = [];
    blocks.forEach(function (b) {
      var n = r.int(most);
      for (var i = 0; i < n; i += 1) list.push(make(b));
    });
    return list;
  }
  if (r.chance(0.6)) {
    out.lens = each(5, function (b) {
      return { blockId: b.id, lensId: r.pick(LENSES), phrase: phraseFrom(r, b), message: words(r) };
    });
  }
  if (r.chance(0.5)) {
    out.style = each(4, function (b) {
      var f = { blockId: b.id, phrase: phraseFrom(r, b) };
      if (r.chance(0.7)) f.guideName = words(r, 2);
      var said = r.chance(0.5);
      if (said) f.message = words(r);
      else if (r.chance(0.5)) f.ruleLabel = words(r);
      if (r.chance(0.4)) f.suggestion = words(r);
      return f;
    });
  }
  if (r.chance(0.4)) {
    out.trim = each(4, function (b) {
      return { blockId: b.id, phrase: phraseFrom(r, b), reason: r.chance(0.7) ? words(r) : '' };
    });
    out.walk = r.int(out.trim.length + 1);
  }
  if (r.chance(0.5)) {
    var on = r.pick(blocks);
    out.cue = { blockId: on.id, text: phraseFrom(r, on) };
  }
  return out;
}

/** The draft this seed makes: its blocks, meta and the marks over them. */
function made(seed) {
  var r = random(seed);
  var blocks = [];
  var n = 4 + r.int(9);
  for (var i = 0; i < n; i += 1) blocks.push(block(r, 's' + seed + '-b' + i));
  return { blocks: blocks, meta: META, marks: marks(r, blocks), spellcheck: r.chance(0.8), finished: r.chance(0.04) };
}

/** A long draft of ordinary prose with some of everything, at least `count` words. */
function long(count) {
  var r = random(7);
  var blocks = [];
  var total = 0;
  while (total < count) {
    var parts = [];
    var n = 4 + r.int(5);
    for (var i = 0; i < n; i += 1) {
      parts.push(sentence(r));
      if (r.chance(0.25)) parts.push(piece(r, 1));
    }
    var text = parts.join(' ');
    total += text.split(/\s+/).length;
    blocks.push({ id: 'long-' + blocks.length, type: 'p', variants: [text], activeVariant: 0 });
  }
  return { blocks: blocks, meta: META };
}

module.exports = { made: made, long: long, random: random };
