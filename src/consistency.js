/*
 * Write_On consistency check (writing help, item 2a, issue #22)
 * Where the draft disagrees with itself: -ise beside -ize, figures beside words for two to nine,
 * straight beside curly quotes and apostrophes, mixed dash styles, and spelling pairs such as
 * email and e-mail. One clash per style mixed, with each side's count, so the Lab can ask
 * "which?". It reports only; it never writes a fix. Pure: paragraphs in, clashes out.
 */
(function (root) {
  'use strict';

  /** Stems that take both -ise and -ize; words such as advise or surprise have no -ize form. */
  var ISE_STEMS = [
    'agon', 'apolog', 'author', 'capital', 'categor', 'central', 'character', 'civil', 'critic', 'custom',
    'digit', 'emphas', 'energ', 'familiar', 'fantas', 'final', 'global', 'harmon', 'ideal', 'initial',
    'legal', 'local', 'maxim', 'memor', 'minim', 'mobil', 'modern', 'monet', 'natural', 'neutral',
    'normal', 'optim', 'organ', 'patron', 'personal', 'popular', 'priorit', 'rational', 'real', 'recogn',
    'scrutin', 'special', 'stabil', 'standard', 'summar', 'symbol', 'sympath', 'synchron', 'util', 'visual'
  ];
  var ISE_RE = new RegExp('\\b(?:' + ISE_STEMS.join('|') + ')i([sz])(?:e|es|ed|ing|er|ers|ation|ations)\\b', 'gi');

  var NUMBER_WORD_RE = /(^|[^\w-])(two|three|four|five|six|seven|eight|nine)(?![\w-])/gi;
  var FIGURE_RE = /(^|[^\w.,:$£€#/%-])([2-9])(?![\w%°])(?![.,:/–-]\d)(?!\s*(?:%|am|pm|a\.m\.|p\.m\.|kg|km|cm|mm|ml|lbs?|oz|ft|mph)\b)/gi;
  /** Words before a figure that make it a label, not a count: page 6, chapter 2. */
  var LABEL_BEFORE_RE = /\b(?:page|pages|p|pp|chapter|section|part|step|version|figure|fig|table|level|number|no|vol|volume|issue|item|act|scene|verse|line|grade|phase|stage|round|season|episode|room|gate|platform|route|year)\.?\s*$/i;

  var DASHES = [
    { name: 'double hyphens (--)', re: /\s--\s|\w--\w/g },
    { name: 'spaced em dashes ( — )', re: /\s—\s/g },
    { name: 'closed em dashes (—)', re: /\S—\S/g },
    { name: 'spaced en dashes ( – )', re: /\s–\s/g },
    { name: 'spaced hyphens ( - )', re: /\s-\s/g }
  ];

  /** Spelling pairs: each pair is one clash; the suffixes count a word's inflections with it. */
  var PAIRS = [
    ['email', 'e-mail', '(?:s)?'],
    ['online', 'on-line', ''],
    ['website', 'web site', '(?:s)?'],
    ['judgement', 'judgment', '(?:s)?'],
    ['acknowledgement', 'acknowledgment', '(?:s)?'],
    ['towards', 'toward', ''],
    ['afterwards', 'afterward', ''],
    ['cooperate', 'co-operate', '(?:s|d)?'],
    ['coordinate', 'co-ordinate', '(?:s|d)?'],
    ['colour', 'color', '(?:s|ed|ing|ful|less)?'],
    ['favour', 'favor', '(?:s|ed|ing|able|ite|ites)?'],
    ['behaviour', 'behavior', '(?:s|al)?'],
    ['honour', 'honor', '(?:s|ed|ing|able)?'],
    ['labour', 'labor', '(?:s|ed|ing|er|ers)?'],
    ['neighbour', 'neighbor', '(?:s|hood|hoods|ing|ly)?'],
    ['humour', 'humor', '(?:s|ed|less)?'],
    ['flavour', 'flavor', '(?:s|ed|ing)?'],
    ['centre', 'center', '(?:s|d)?'],
    ['theatre', 'theater', '(?:s)?'],
    ['catalogue', 'catalog', '(?:s)?'],
    ['travelled', 'traveled', ''],
    ['travelling', 'traveling', ''],
    ['traveller', 'traveler', '(?:s)?'],
    ['cancelled', 'canceled', ''],
    ['cancelling', 'canceling', ''],
    ['modelling', 'modeling', ''],
    ['focussed', 'focused', '']
  ];

  function wordRe(word, suffix) {
    return new RegExp('\\b' + word.replace(/[-]/g, '\\-').replace(/ /g, '\\s+') + suffix + '\\b', 'gi');
  }

  /** A count and the first paragraph seen, per side. */
  function tally(names) {
    return names.map(function (name) { return { name: name, count: 0, first: Infinity, blockId: null }; });
  }

  function add(side, at, blockId) {
    side.count += 1;
    if (at < side.first) {
      side.first = at;
      side.blockId = blockId;
    }
  }

  function each(re, text, fn) {
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) fn(m);
  }

  /** A clash when more than one side is used: the most used first, ties in the order first seen. */
  function clashOf(id, sides, topic) {
    var used = sides.filter(function (s) { return s.count > 0; });
    if (used.length < 2) return null;
    used.sort(function (a, b) { return b.count - a.count || a.first - b.first; });
    var others = used.slice(1).sort(function (a, b) { return a.first - b.first; });
    var clash = { id: id, sides: used.map(function (s) { return { name: s.name, count: s.count }; }), blockId: others[0].blockId };
    if (topic) clash.topic = topic;
    clash.question = question(clash);
    return clash;
  }

  /** Runs count(paragraph, index, sides) over every paragraph and returns the clash, if any. */
  function check(paragraphs, id, names, count, topic) {
    var sides = tally(names);
    paragraphs.forEach(function (p, i) { count(p, i * 1e6, sides); });
    return clashOf(id, sides, topic);
  }

  function countIse(p, base, sides) {
    each(ISE_RE, p.words, function (m) { add(sides[m[1].toLowerCase() === 's' ? 0 : 1], base + m.index, p.id); });
  }

  function isLabel(text, at) {
    return LABEL_BEFORE_RE.test(text.slice(Math.max(0, at - 12), at));
  }

  function countNumbers(p, base, sides) {
    each(NUMBER_WORD_RE, p.words, function (m) { add(sides[0], base + m.index, p.id); });
    each(FIGURE_RE, p.words, function (m) {
      var at = m.index + m[1].length;
      if (!isLabel(p.words, at)) add(sides[1], base + at, p.id);
    });
  }

  function countMarks(marks) {
    return function (p, base, sides) {
      for (var i = 0; i < p.text.length; i += 1) {
        var side = marks.indexOf(p.text[i]);
        if (side !== -1) add(sides[side > 0 ? 1 : 0], base + i, p.id);
      }
    };
  }

  function countDashes(p, base, sides) {
    DASHES.forEach(function (d, i) {
      each(d.re, p.text, function (m) { add(sides[i], base + m.index, p.id); });
    });
  }

  function countPair(pair) {
    var res = [wordRe(pair[0], pair[2]), wordRe(pair[1], pair[2])];
    return function (p, base, sides) {
      res.forEach(function (re, i) {
        each(re, p.words, function (m) { add(sides[i], base + m.index, p.id); });
      });
    };
  }

  function quoteName(word) {
    return '“' + word + '”';
  }

  /**
   * The clashes in paragraphs ({ id, text }, plain text, in the page's order). unquote, if given,
   * blanks quotations out of a paragraph's text, so quoted words don't count as the author's
   * spelling; quotation marks and dashes are always counted. Each clash: { id, topic?, sides
   * (name, count; most used first), blockId (the first paragraph where any but the most used
   * side appears), question }.
   */
  function clashes(paragraphs, unquote) {
    var blank = unquote || function (t) { return t; };
    var ps = (paragraphs || []).map(function (p) { return { id: p.id, text: p.text, words: blank(p.text) }; });
    var found = [
      check(ps, 'ise-ize', ['-ise', '-ize'], countIse),
      check(ps, 'numbers', ['words', 'figures'], countNumbers, 'For two to nine'),
      check(ps, 'quotes', ['straight quotes (")', 'curly quotes (“ ”)'], countMarks(['"', '“', '”'])),
      check(ps, 'apostrophes', ['straight apostrophes (\')', 'curly apostrophes (’)'], countMarks(['\'', '’', '‘'])),
      check(ps, 'dashes', DASHES.map(function (d) { return d.name; }), countDashes)
    ].concat(PAIRS.map(function (pair) {
      return check(ps, pair[0] + '|' + pair[1], [quoteName(pair[0]), quoteName(pair[1])], countPair(pair));
    }));
    return found.filter(Boolean);
  }

  function times(n) {
    if (n === 1) return 'once';
    return n === 2 ? 'twice' : n + ' times';
  }

  /** A clash as a question: "-ise 4 times, -ize twice: which?" */
  function question(clash) {
    var parts = clash.sides.map(function (s) { return s.name + ' ' + times(s.count); });
    var text = (clash.topic ? clash.topic + ', ' : '') + parts.join(', ') + ': which?';
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  var WriteOnConsistency = {
    clashes: clashes,
    question: question
  };

  root.WriteOnConsistency = WriteOnConsistency;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnConsistency;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
