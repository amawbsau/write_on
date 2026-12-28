'use strict';

// Made-up drafts as a reviewer sends them back (stream #259, slice K7; ADR 0079): every kind of block,
// with CriticMarkup marks put anywhere in them, most of all where a block's own mark stands. What each
// side of a draft is comes from how it was made, never from the reader it tests. The same seed makes
// the same drafts.
var Core = require('../../src/core.js');
var Marks = require('../../src/review-marks.js');
var Tables = require('../../src/tables.js');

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
      ':::alt [2]\nW\n---\nW W\n:::', '::: {.fullwidth}\nW W\n:::', 'W\n===', '#', '- ', 'It is $5 W $6.',
      '## ', ':::alt\n## W\n---\n## \n:::', ':::alt [2]\n- \n---\n- W\n:::'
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

/** Blocks as they are once saved and read again, whole: kind, words, level, number. An empty paragraph is none. */
function kept(md) {
  return Core.parseWorkingMarkdown(md).blocks.filter(function (b) { return b.type !== 'p' || b.ghosted || b.fullwidth || b.variants.join(''); })
    .map(function (b) { return JSON.stringify(Object.assign({}, b, { id: '' }, b.type === 'table' ? { variants: [b.variants[0].replace(/^[ \t]+|[ \t]+$/gm, '')] } : {})); }).join('\n');
}

/** Where a mark is in a saved text, each place: [from, to]. A paragraph's line ends are spaces there. */
function placesOf(part, saved) {
  var words = typed(part).split(/\s+/).map(function (w) { return w.replace(/[^\w]/g, '\\$&'); });
  return Array.from(saved.matchAll(new RegExp(words.join('\\s+'), 'g')), function (m) { return [m.index, m.index + m[0].length]; });
}

/** The writer's words of a mark, `there` its text as saved: broken where the saved text breaks them. */
function oldIn(part, there) {
  var words = there.slice(3, -3);
  if (!part.inside) return !part.old ? '' : /^\{~~/.test(part.lit) ? words.slice(0, words.indexOf('~>')) : words;
  var at = 0;
  return part.inside.filter(function (p) { return typeof p !== 'string'; }).map(function (p) {
    var place = placesOf(p, words).filter(function (there) { return there[0] >= at; })[0] || [at, at];
    var before = words.slice(at, place[0]);
    at = place[1];
    return before + oldIn(p, words.slice(place[0], place[1]));
  }).join('') + words.slice(at);
}

/**
 * The ways the marks left could stand in the saved text, `test` asked of each: a list of [from, to, the
 * writer's words there]. One of those moved has its words back where they were, and leaves none.
 */
var GONE = '\uE002';
function someWay(left, saved, moved, test) {
  var most = 4000; // ways tried
  function next(k, done, n) {
    if (k === left.length) return n === moved && test(done);
    return placesOf(left[k], saved).some(function (place) {
      if ((most -= 1) < 0 || done.some(function (d) { return d[0] < place[1] && place[0] < d[1]; })) return false;
      var more = n + countOf([left[k]]);
      return next(k + 1, done.concat([[place[0], place[1], oldIn(left[k], saved.slice(place[0], place[1]))]]), n) || (more <= moved && next(k + 1, done.concat([[place[0], place[1], GONE]]), more));
    });
  }
  return next(0, [], 0);
}

/** Whether the draft saved, with the marks left in it taken out, is the writer's own blocks, every one: '' or what it is. */
function lostIn(parts, left, review, side, real) {
  var want = kept(Core.writeBlocks(Core.parseWorkingMarkdown(sideOf(parts, side, [], left)).blocks));
  // The notes made are out, with the space before one at a line's end, but for the space of a bare item's mark.
  var saved = Core.writeBlocks(real).replace(NOTE, '\uE003').replace(/^(.*?)[ \t]*\uE003[\uE003 \t]*$/gm, function (line, words) {
    return (/^[ \t]*(?:[-+*#>]+|\d+\.)$/.test(words) || / {2,}$/.test(line) ? line : words).replace(/\uE003/g, ''); // two spaces are a hard break
  }).replace(/\uE003/g, '');
  var got = '';
  var good = someWay(left, saved, review.moved, function (way) {
    var at = 0;
    var text = way.slice().sort(function (a, b) { return a[0] - b[0]; }).map(function (d) {
      var before = saved.slice(at, d[0]);
      at = d[1];
      return before + d[2];
    }).join('') + saved.slice(at);
    // The code block one was moved in goes with it, and the ::: fence round that.
    text = text.replace(/^(`{3,})\n\uE002+\n\1$/gm, GONE)
      .replace(/^(`{3,})\n\{~~(?:(?!~~\})[^])*\uE002(?:(?!~~\})[^])*~~\}\n\1$/gm, GONE) // a ghost of the writer's a mark is in, whole
      .replace(/(^|\n\n)\{~~(?:(?!~~\})[^])*\uE002(?:(?!~~\})[^])*~~\}(?=\n\n|$)/g, '$1' + GONE)
      .replace(/\n\n\uE002+(?=\n\n|$)/g, '').replace(/^(?::::ghost|::: \{\.fullwidth\})\n[\uE002\s]*\uE002[\uE002\s]*\n:::$/gm, '');
    got = kept(text.split(GONE).join(''));
    return got === want;
  });
  return good ? '' : 'saved: ' + JSON.stringify(saved) + '\n the marks left taken out, one way: ' + got + '\n not ' + want;
}

/**
 * What is wrong with a reading (`review`) of the draft `parts`: '' when Refuse all leaves the writer's
 * text and Take all the reviewer's, in the blocks as they are stored and in the .md they are saved as;
 * each mark left as typed counted, one in code never read, and the draft saved, the marks left in it
 * taken out, the writer's own blocks. null when there is no telling.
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
  return ['old', 'now'].map(function (side) {
    var real = Marks.settle(blocks, held, side === 'now', Core).blocks;
    var fault = review.moved ? movedFault(parts, side, left, review, real) : sideFault(sideOf(parts, side, left), real);
    fault = fault || (left.length ? lostIn(parts, left, review, side, real) : '');
    return fault && side + ': ' + fault;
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

/** Whether blocks, notes and all, are read again as they are from the .md they are saved as: every field but the id, and the spaces at a block's edges and a line's start, which are never saved. */
function lasts(blocks) {
  function edged(b) { return b.type === 'code' || b.type === 'table' ? b.variants : b.variants.map(function (v) { return v.trim().replace(/\n[ \t]+/g, '\n'); }); }
  function plain(list) {
    return list.filter(function (b) { return b.type !== 'p' || b.ghosted || b.fullwidth || b.variants.join(''); })
      .map(function (b) { return JSON.stringify(Object.assign({ indent: 0, start: 1 }, b, { id: '', variants: edged(b) }), Object.keys(b).concat('indent', 'start').sort()); }).join('\n');
  }
  return plain(Core.parseWorkingMarkdown(Core.writeBlocks(blocks)).blocks) === plain(blocks);
}

/**
 * Whether what was read, and what Refuse all and Take all then make of it, is read again as it is once
 * saved, its notes in it: { fault, steady, byHand }. Not asked where the draft itself isn't (`steady`):
 * its writer's text, its reviewer's or either with the marks left.
 */
function lasting(parts, review) {
  var left = leftIn(parts, textOf(parts), review.text) || [];
  var steady = ['old', 'now'].every(function (side) {
    return [[], left].every(function (l) { return lasts(Core.parseWorkingMarkdown(sideOf(parts, side, l)).blocks); });
  });
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  var was = lasts(blocks);
  var settled = [false, true].map(function (taken) { return Marks.settleSafely(blocks, held, taken, Core); });
  var fault = steady && !was ? 'what was read is another thing once saved' : '';
  var loose = blocks.some(function (b) {
    return b.type === 'table' && Tables.parse(b.variants[0]).rows.some(function (row) { return /\|(?: *\[[^\]]*\]\{\.marginnote\})+ *$/.test(row[row.length - 1]); });
  });
  if (loose) fault = 'a note after a row\'s last pipe';
  settled.forEach(function (out, i) {
    if (was && !lasts(out.blocks)) fault = fault || (i ? 'taken' : 'refused') + ', another thing once saved: ' + Core.writeBlocks(out.blocks);
    if (out.count + out.byHand !== review.changes) fault = fault || 'settled ' + out.count + ' and left ' + out.byHand + ' of ' + review.changes;
  });
  return { fault: fault, steady: steady, byHand: settled[0].byHand + settled[1].byHand };
}

/** Every single choice in a reading: each piece of the reviewer's, each wording it can be left as. { at, md, text }: the block, its text and what it becomes. */
function singles(blocks, held) {
  var out = [];
  blocks.forEach(function (b, at) {
    if (!Marks.count([held[at]])) return;
    var tokens = Core.parseInlineTokens(b.variants[b.activeVariant || 0]);
    tokens.forEach(function (tok, i) {
      var left = tok.kind === 'alt' ? tok.options : tok.kind === 'ghost' ? [tok.text, ''] : [];
      left.forEach(function (words) {
        out.push({ at: at, md: b.variants[b.activeVariant || 0], text: Core.serializeInlineTokens(tokens.map(function (t, k) { return k === i ? { kind: 'text', value: words } : t; })) });
      });
    });
  });
  return out;
}

/** The single choices of a reading that are held back (src/review-marks.js), out of how many: { held, of }. */
function heldBack(review) {
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  var all = singles(blocks, held);
  return { of: all.length, held: all.filter(function (one) { return !Marks.chosen(blocks, held, one.at, one.text, Core); }) };
}

/** What is wrong with the changes of a reading chosen one by one, all refused or all `taken`, against the two buttons: '' when the blocks are the same, but for a gap closed. */
function byHandFault(review, taken) {
  function shape(blocks) {
    return blocks.filter(function (b) { return b.type !== 'p' || b.variants.join('').trim(); })
      .map(function (b) { return JSON.stringify([b.type, b.indent || 0, b.start, b.variants.join('').replace(/\s+/g, ' ').trim()]); }).join('\n');
  }
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  var want = shape(Marks.settle(blocks, held, taken, Core).blocks);
  for (var left = Marks.count(held); left > 0; left -= 1) {
    var at = held.findIndex(function (e) { return Marks.count([e]); });
    if (at === -1) return null;
    if (blocks[at].variants.length > 1) return null;
    var tokens = Core.parseInlineTokens(blocks[at].variants[0]);
    var piece = held[at].symbols.filter(function (x) { return typeof x !== 'string'; }).findIndex(function (x) { return x.role; });
    var i = tokens.map(function (t, k) { return t.kind === 'alt' || t.kind === 'ghost' ? k : -1; }).filter(function (k) { return k !== -1; })[piece];
    var ghost = tokens[i].kind === 'ghost';
    var words = ghost ? (taken ? '' : tokens[i].text) : tokens[i].options[taken ? 1 : 0];
    tokens[i] = { kind: 'text', value: words };
    var after = Marks.chosen(blocks, held, at, Core.serializeInlineTokens(tokens), Core);
    if (!after) return 'held back: ' + blocks[at].variants[0];
    held = Marks.follow(held, after, Core);
    blocks = after;
  }
  return shape(blocks) === want ? '' : shape(blocks) + '\n not ' + want;
}

/** Drafts as a reviewer leaves them: sentences in every kind of paragraph, words struck, added, replaced and remarked on at their edges and between, whole sentences and paragraphs too. */
function ordinary(seed) {
  var words = 'It is a plain day and the ropes were wet so we went home early to eat bread by the fire'.split(' ');
  var state = seed;
  function next(n) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % n;
  }
  function pick(list) { return list[next(list.length)]; }
  function some(n) { return Array.from({ length: n }, function () { return pick(words); }).join(' '); }
  function mark() {
    var a = some(1 + next(3));
    return pick(['{++' + a + '++}', '{--' + a + '--}', '{~~' + a + '~>' + some(1 + next(3)) + '~~}', '{>>' + a + '?<<}', '{==' + a + '==}{>>Why?<<}', '{++' + a + '.++}', '{--' + a + '.--}']);
  }
  function sentence() {
    var parts = [];
    for (var n = 1 + next(4); n > 0; n -= 1) parts.push(next(2) ? mark() : some(1 + next(4)));
    return parts.join(' ') + pick(['', '', '.', ' ' + mark()]);
  }
  function block() {
    var s = sentence;
    return pick([s, s, s, function () { return '# Day ' + s(); }, function () { return '- One ' + s() + '\n- ' + s() + '\n- Three'; }, function () { return '1. One ' + s() + '\n2. Two ' + s(); },
      function () { return '- a\n    - b ' + s() + '\n- c'; }, function () { return '> It said ' + s(); }, function () { return '| a | b |\n|---|---|\n| c ' + s() + ' | d ' + s() + ' |'; },
      function () { return '{++' + some(4) + '.++}'; }, function () { return '{--' + some(4) + '.--}'; }, function () { return '{++' + pick(['# ', '## ', '> ', '- ']) + some(2) + '++}'; }, function () { return '{--' + pick(['## ', '> ']) + some(2) + '--}'; },
      function () { return '- a\n{++- ' + some(2) + '\n++}- b'; }, function () { return 'One \\\n' + s(); }])();
  }
  return function () {
    var out = 'Start.';
    for (var n = 1 + next(4); n > 0; n -= 1) out += '\n\n' + block();
    return out + '\n';
  };
}

module.exports = { singles: singles, byHandFault: byHandFault, ordinary: ordinary, heldBack: heldBack, maker: maker, textOf: textOf, faultIn: faultIn, lasting: lasting };
