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

  /** Whether this draft may have a loose fence or backtick added, which would leave it open what is code. */
  var ticks = true;
  function added() {
    return some(!ticks ? ['W', ' W', 'W W ', '\n\nW', '# W', '- W\n', 'W || W', 'W } W', '---', ' '] : [
      'W', 'W W', ' W', 'W ', '\n\nW', 'W\n\n', '# W', '- W\n', '\n- W', 'W || W', 'W } W', '```\nW\n```', '\n```\nW\n```\n', '> W',
      '| W | W |\n|---|---|\n', '---', ' ', '1. W\n2. W\n', 'W`', '$W'
    ]);
  }

  function comment() {
    return { lit: '{>>' + some(['W', 'W W?', 'W | W', 'W\nW', '[W] W', 'W ] W', ticks ? '`W W' : 'W', '# W']) + '<<}', old: '', now: '' };
  }

  function inside(text, pattern) {
    var places = Array.from(text.matchAll(pattern));
    return function (i) { return places.some(function (m) { return i > m.index && i < m.index + m[0].length; }); };
  }
  /** Whether a place is in what no reviewer's mark starts or ends in: a hard break, half of a ghost's own marks. */
  function closedTo(text) { return inside(text, /\\\n|\{~~|~~\}/g); }
  /** Whether a place is in code. */
  function codeOf(text) { return inside(text, /^(```|~~~)[^]*?^\1$|`[^`\n]+`/gm); }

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
    var inCode = codeOf(text);
    for (var k = 0; k < ends.length; k += 2) {
      var end = next(3) && holds(text.slice(ends[k], ends[k + 1])) ? ends[k + 1] : ends[k];
      if (text[ends[k]] === '}') end = ends[k];
      var mark = markRound(text.slice(ends[k], end), deeper);
      mark.code = !ticks && (inCode(ends[k]) || inCode(end));
      parts.push(text.slice(at, ends[k]), mark);
      if (next(5) === 0) parts.push(comment());
      at = end;
    }
    return parts.concat(text.slice(at));
  }

  return function () {
    words = 0;
    ticks = next(3) > 0;
    return marked(draft() + '\n\nThe end.', true);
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

/** The marks of the draft left as typed, outermost only; null when there is no telling. */
function leftIn(parts, given, out) {
  var left = [];
  var told = parts.every(function (part) {
    var is = typeof part === 'string' ? false : isLeft(part, given, out);
    if (is) left.push(part);
    var within = !is && part.inside ? leftIn(part.inside, given, out) : [];
    if (within) left = left.concat(within);
    return is !== undefined && Boolean(within);
  });
  return told ? left : null;
}

function countOf(parts) {
  return parts.reduce(function (n, p) { return n + (typeof p === 'string' ? 0 : 1 + countOf(p.inside || [])); }, 0);
}

/** One side of the draft, 'old' or 'now', the marks in `left` as typed, those in `moved` the writer's words. */
function sideOf(parts, side, left, moved) {
  return parts.map(function (part) {
    if (typeof part === 'string' || left.indexOf(part) !== -1) return typed(part);
    var as = moved && moved.indexOf(part) !== -1 ? 'old' : side;
    return part.inside ? sideOf(part.inside, as, left, moved) : part[as];
  }).join('');
}

/** The marks that could be the ones moved, `n` marks in all: each choice as [those that stay, those that moved]. */
function choices(left, n) {
  var out = [];
  for (var bits = 0; bits < 1 << left.length; bits += 1) {
    var moved = left.filter(function (_, i) { return bits & (1 << i); });
    if (countOf(moved) === n) out.push([left.filter(function (_, i) { return !(bits & (1 << i)); }), moved]);
  }
  return out;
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

function bare(b) { return JSON.stringify([b.type, b.ghosted, Boolean(b.fullwidth), b.variants]); }

/** Whether the blocks `meant` are all in `real`, in order. `real` has more: the marks on lines of their own. */
function allIn(real, meant) {
  var at = 0;
  real.forEach(function (b) { if (at < meant.length && b === meant[at]) at += 1; });
  return at === meant.length;
}

/** The real blocks with the notes made for the reviewer taken out, as bare() has them. */
function bareOf(blocks) {
  var plain = stored(blocks, true);
  return plain === '[nothing]' ? [] : plain.split('\n').map(function (line) { return bare(JSON.parse(line)); });
}

/** A block of the writer's no mark touches that isn't there any more as the block it was: its lines are in the draft whole, and `meant` has it so. */
function lostKind(parts, meant, real) {
  var given = parts.map(function (p) { return typeof p === 'string' ? p : '\uE000'; }).join('');
  var has = real.map(bare);
  return meant.filter(function (b) {
    if (b.type === 'ul' || b.type === 'ol' || (b.type === 'p' && !b.ghosted && !b.fullwidth && b.variants.length === 1) || b.type === 'quote' || b.type === 'hr') return false;
    var lines = Core.writeBlocks([b]).trim();
    return ('\n' + given + '\n').replace(/\n\uE000/g, '\uE000').indexOf('\n' + lines + '\n') !== -1 && has.indexOf(bare(b)) === -1;
  }).map(bare)[0];
}

/**
 * What is wrong with a reading (`review`) of the draft `parts`: '' when Refuse all leaves the writer's
 * text and Take all the reviewer's, in the blocks as they are stored and in the .md they are saved as;
 * each mark left as typed counted, one in code never read, and every block no mark is in the kind it
 * was. null when there is no telling.
 */
function faultIn(parts, review) {
  var given = textOf(parts);
  var left = leftIn(parts, given, review.text);
  if (!left || left.length > 8) return null;
  if (countOf(left) !== review.plain) return 'counts ' + review.plain + ' left, not ' + countOf(left);
  var alone = countOf(parts) === 1; // another mark could change what is code
  var read = parts.filter(function (p) { return alone && p.code && left.indexOf(p) === -1; })[0];
  if (read) return 'read in code: ' + typed(read);
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  if (Marks.count(held) !== review.changes) return 'knows ' + Marks.count(held) + ' of ' + review.changes + ' changes';
  var text = Core.writeBlocks(blocks).replace(/\s+/g, '');
  var lost = left.filter(function (p) { return text.indexOf(typed(p).replace(/\s+/g, '')) === -1; })[0];
  if (lost) return 'not there once saved: ' + typed(lost);
  return ['old', 'now'].map(function (side) {
    var real = Marks.settle(blocks, held, side === 'now', Core).blocks;
    var fault = review.moved ? movedFault(parts, side, left, review, real) : sideFault(sideOf(parts, side, left), real);
    var kind = side === 'old' && lostKind(parts, Core.parseWorkingMarkdown(sideOf(parts, side, [])).blocks, real);
    return (fault || kind) && side + ': ' + (fault || 'the writer\'s block is another kind: ' + kind);
  }).filter(Boolean).join('\n');
}

function movedFault(parts, side, left, review, real) {
  var has = bareOf(real);
  var good = choices(left, review.moved).some(function (c) {
    return allIn(has, Core.parseWorkingMarkdown(sideOf(parts, side, c[0], c[1])).blocks.filter(function (b) { return b.type !== 'p' || b.variants.join(''); }).map(bare));
  });
  return good ? '' : 'moved, not all there: ' + has.join('\n');
}

function sideFault(want, real) {
  var meant = Core.parseWorkingMarkdown(want).blocks;
  var nothing = meant.length === 1 && meant[0].type === 'p' && !meant[0].variants.join('');
  if (nothing && /^\[nothing\]$|"variants":\[""\]/.test(stored(real, true))) return '';
  if (stored(real, true) !== stored(meant, false)) return stored(real, true) + '\n not ' + stored(meant, false);
  return saved(real, true) === saved(meant, false) ? '' : 'saved ' + JSON.stringify(saved(real, true)) + '\n not ' + JSON.stringify(saved(meant, false));
}

module.exports = { maker: maker, textOf: textOf, faultIn: faultIn };
