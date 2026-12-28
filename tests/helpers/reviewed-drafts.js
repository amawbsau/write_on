'use strict';

// Made-up drafts as a reviewer sends them back (stream #259, slice K7; ADR 0079): every kind of block,
// with CriticMarkup marks put anywhere in them, most of all where a block's own mark stands. What each
// side of a draft is comes from how it was made, never from the reader it tests. The same seed makes
// the same drafts.
var Core = require('../../src/core.js');
var Marks = require('../../src/review-marks.js');

var NOTE = /\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\]\{\.marginnote\}/g;

/** Drafts made from `seed`, one at each call. A draft is a list of the writer's text and the marks in it: { lit, old, now }, or a highlight, { inside }. */
function maker(seed) {
  var words = 0;

  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    var t = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    return ((t ^ (t >>> 12)) >>> 0) % n;
  }
  function pick(list) { return list[next(list.length)]; }
  /** One of the patterns, a word of its own for each W in it. */
  function some(patterns) { return pick(patterns).replace(/W/g, function () { return 'w' + (words += 1); }); }

  function block() {
    return some([
      'W W W.', 'W W W.', 'W\nW W', 'W  \nW', 'W\\\nW', '# W W', '## W', '- W\n- W\n- W', '1. W\n2. W\n3. W', '- W\n    - W\n- W', '4. W\n5. W',
      '> W W', '> W\n> W\n>\n> W', '---', '```js\nW\n\nW\n```', '```\nW\n```\nW', '~~~\nW\n~~~', '| W | W |\n|---|---|\n| W | W |',
      'W {W || >W} W', 'W {~~W~~} W', 'W **W** _W_ `W`', 'W^[side W] W', 'W [l W](http://x.y) W', ':::ghost\nW W\n:::',
      ':::alt [2]\nW\n---\nW W\n:::', '::: {.fullwidth}\nW W\n:::', 'W\n===', '#', '- ', 'It is $5 W $6.'
    ]);
  }

  function draft() {
    var text = block();
    for (var n = next(5); n > 0; n -= 1) text += pick(['\n\n', '\n\n', '\n\n', '\n', '\n\n\n']) + block();
    return text + pick(['', '\n']);
  }

  function added() {
    return some([
      'W', 'W W', ' W', 'W ', '\n\nW', 'W\n\n', '# W', '- W\n', '\n- W', 'W || W', 'W } W', '```\nW\n```', '\n```\nW\n```\n', '> W',
      '| W | W |\n|---|---|\n', '---', ' ', '1. W\n2. W\n', 'W`', '$W'
    ]);
  }

  function comment() {
    return { lit: '{>>' + some(['W', 'W W?', 'W | W', 'W\nW', '[W] W', 'W ] W', '`W W', '# W']) + '<<}', old: '', now: '' };
  }

  /** Whether a place is in what no reviewer's mark starts or ends in: code, a hard break, half of a ghost's own marks. */
  function closedTo(text) {
    var shut = Array.from(text.matchAll(/^(```|~~~)[^]*?^\1$|`[^`\n]+`|\\\n|\{~~|~~\}/gm));
    return function (i) { return shut.some(function (m) { return i > m.index && i < m.index + m[0].length; }); };
  }

  /** Where a mark may start or end: each place, the start of a line and either side of a block's own mark four times over. */
  function placesIn(text) {
    var shut = closedTo(text);
    var places = [];
    for (var i = 0; i <= text.length; i += 1) {
      var atMark = i === 0 || /[\n#>.-]/.test(text[i - 1]) || /[#>.|-] $/.test(text.slice(i - 2, i));
      for (var n = shut(i) ? 0 : atMark ? 4 : 1; n > 0; n -= 1) places.push(i);
    }
    return places;
  }

  /** Whether a mark can stand round these words: not half a ghost, nor a brace that would make its edge text. */
  function holds(inner) {
    return inner.split('{~~').length === inner.split('~~}').length && !/^\}|\{$/.test(inner);
  }

  function markRound(inner, deeper) {
    var kind = inner ? pick(['-', '-', '~', '=', '=', '+']) : pick(['+', '+', '>', '>']);
    if (kind === '>') return comment();
    if (kind === '=') return { inside: deeper && next(3) === 0 ? marked(inner, false) : [inner] };
    if (kind === '-') return { lit: '{--' + inner + '--}', old: inner, now: '' };
    var now = kind === '+' && inner ? inner : added();
    return kind === '+' ? { lit: '{++' + now + '++}', old: '', now: now } : { lit: '{~~' + inner + '~>' + now + '~~}', old: inner, now: now };
  }

  function marked(text, deeper) {
    var places = placesIn(text);
    var ends = [];
    for (var n = 2 + 2 * next(4); n > 0; n -= 1) ends.push(pick(places));
    ends.sort(function (a, b) { return a - b; });
    var parts = [];
    var at = 0;
    for (var k = 0; k < ends.length; k += 2) {
      var end = next(3) && holds(text.slice(ends[k], ends[k + 1])) ? ends[k + 1] : ends[k];
      if (text[ends[k]] === '}') end = ends[k];
      parts.push(text.slice(at, ends[k]), markRound(text.slice(ends[k], end), deeper));
      if (next(5) === 0) parts.push(comment());
      at = end;
    }
    return parts.concat(text.slice(at));
  }

  return function () {
    words = 0;
    return marked(draft(), true);
  };
}

function typed(part) {
  if (typeof part === 'string') return part;
  return part.inside ? '{==' + textOf(part.inside) + '==}' : part.lit;
}

/** The draft as the reviewer sent it. */
function textOf(parts) {
  return parts.map(typed).join('');
}

function times(text, words) { return text.split(words).length - 1; }

/** Whether a mark is in `out` as it was typed: undefined when one like it was read and another was not, so there is no telling. */
function isLeft(part, given, out) {
  var n = times(out, typed(part));
  return n === 0 ? false : n === times(given, typed(part)) ? true : undefined;
}

/** What reading `given` as `out` left as typed: { count, old, now }, the sides with those marks in them. null when there is no telling. */
function sidesOf(parts, given, out) {
  var all = { count: 0, old: '', now: '' };
  function allIn(list) { return list.reduce(function (n, p) { return n + (typeof p === 'string' ? 0 : 1 + allIn(p.inside || [])); }, 0); }
  var told = parts.every(function (part) {
    var left = typeof part === 'string' ? false : isLeft(part, given, out);
    if (left === undefined) return false;
    var said = part.inside && !left ? sidesOf(part.inside, given, out) : { count: left ? allIn([part]) : 0, old: part.old, now: part.now };
    if (!said) return false;
    all.count += said.count;
    ['old', 'now'].forEach(function (side) { all[side] += typeof part === 'string' || left ? typed(part) : said[side]; });
    return true;
  });
  return told ? all : null;
}

/** Each block as it is stored, but for its id. `noted`: the notes made for the reviewer are taken out, and a paragraph or quote of nothing else. */
function stored(blocks, noted) {
  return blocks.map(function (b) {
    if (!noted || !b.variants.join('').match(NOTE)) return JSON.stringify(Object.assign({}, b, { id: '' }));
    var variants = b.variants.map(function (v) { return b.type === 'table' ? v.replace(NOTE, '') : v.replace(NOTE, '').trim(); });
    return variants.join('') || (b.type !== 'p' && b.type !== 'quote') ? JSON.stringify(Object.assign({}, b, { id: '', variants: variants })) : '';
  }).filter(Boolean).join('\n') || '[nothing]';
}

/**
 * The working .md these blocks are saved as, written and read once more, `noted` as above. For the
 * numbers and what stands round the blocks: a note taken out of a line leaves its spaces, so runs of
 * spaces and blank lines are one here, while stored() looks at every letter.
 */
function saved(blocks, noted) {
  function written(doc) { return Core.serializeWorkingMarkdown({ title: '', blocks: doc.blocks, meta: {} }); }
  var md = written({ blocks: blocks });
  md = written(Core.parseWorkingMarkdown(noted ? md.replace(NOTE, '') : md));
  return md.replace(/[ \t]+/g, ' ').replace(/^ | $/gm, '').replace(/\n{3,}/g, '\n\n');
}

/**
 * What is wrong with a reading (`review`) of the draft `parts`: '' when Refuse all leaves the writer's
 * text and Take all the reviewer's, in the blocks as they are stored and in the .md they are saved as,
 * with each mark left as typed counted; null when there is no telling.
 */
function faultIn(parts, review) {
  var given = textOf(parts);
  var want = sidesOf(parts, given, review.text);
  if (!want) return null;
  if (want.count !== review.plain) return 'counts ' + review.plain + ' left, not ' + want.count;
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  if (Marks.count(held) !== review.changes) return 'knows ' + Marks.count(held) + ' of ' + review.changes + ' changes';
  return ['old', 'now'].map(function (side) {
    var real = Marks.settle(blocks, held, side === 'now', Core).blocks;
    var meant = Core.parseWorkingMarkdown(want[side]).blocks;
    var nothing = meant.length === 1 && meant[0].type === 'p' && !meant[0].variants.join('');
    var same = nothing ? /^\[nothing\]$|"variants":\[""\]/.test(stored(real, true)) : stored(real, true) === stored(meant, false);
    if (!same) return side + ': ' + stored(real, true) + '\n not ' + stored(meant, false);
    return saved(real, true) === saved(meant, false) ? '' : side + ' saved: ' + JSON.stringify(saved(real, true)) + '\n not ' + JSON.stringify(saved(meant, false));
  }).filter(Boolean).join('\n');
}

module.exports = { maker: maker, textOf: textOf, faultIn: faultIn };
