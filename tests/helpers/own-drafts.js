'use strict';

// Made-up drafts with the writer's own takes, ghosted words and notes in them (stream #259, slice K8;
// ADR 0092), and the same drafts exported and marked up by a reviewer. The file a reviewer sends back is
// made twice: as it is sent, and as it would be had the draft itself been marked up, each tagged piece
// put in its place from the draft and never from the reader it tests. The same seed makes the same drafts.
var Core = require('../../src/core.js');
var Critic = require('../../src/critic-markup.js');
var CriticMarks = require('../../src/critic-marks.js');
var Marks = require('../../src/review-marks.js');

/** Picks made from `seed`, and new words. */
function picker(seed, letter) {
  var words = 0;
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    var t = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    return ((t ^ (t >>> 12)) >>> 0) % n;
  }
  function pick(list) { return list[next(list.length)]; }
  function word() { return (letter || 'w') + (words += 1); }
  return { next: next, pick: pick, word: word };
}

/**
 * Drafts made from `seed`, one at each call: { blocks, notes }, `notes` the outline's. Words that look like
 * marks, tags, fences and the like are in all of a draft; `tame`, in the writer's pieces alone; 'all', in none.
 */
function maker(seed, tame) {
  var r = picker(seed);
  var pick = r.pick;

  function some(patterns) { return pick(patterns).replace(/W/g, r.word); }

  function words(plain) {
    return some(plain || tame === 'all' ? ['W', 'W W', 'W, W', 'W **W** W', 'W | W', 'é W ü'] : [
      'W', 'W', 'W W', 'W, W', 'W **W** W', '_W_', 'W  W', 'W | W', 'W ~> W', 'W --} W', 'W ++}', 'W <<} W', '{W} W', 'W `W', 'W $5', '```W', '~~~ W', 'W; W: 3-4:W', '%41 W', 'W\\', '\\W',
      '\u{1F600} W é', 'wo:take 1/2 abcdef', '{ W', '#W', '> W', '- W', '1. W', '==W==', 'W {++W++} W', 'W {--W', '{>>W<<}', 'W ^[W W] W', 'W [W]{.marginnote}', 'Another take: W', '[W](http://x.y)', '~W~', 'W - W', '= W', '+W', 'W /', 'W\u00a0?', '\u00ab\u202fW\u202f\u00bb', 'W\u3000W', 'W\u2009', '\u00a0W', 'W\u2028W', '~~W~~', 'W ~~W W~~', '~~W~~ W', 'W ~~', 'W {', '{~~W', 'W\\{', 'W\\\\', 'W {++} W', 'W{--}W', '<W>', 'W;', '%', '#W: W'
    ]);
  }

  function wording() { return r.next(6) ? words() : ''; }

  function take() {
    var options = [wording(), wording()];
    while (r.next(3) === 0) options.push(wording());
    if (!r.next(8)) options[1] = options[0];
    var at = r.next(options.length);
    var text = options.map(function (o, i) { return i && i === at ? '>' + o : o; }).join(pick([' || ', ' || ', ' || ', '||', ' ||  ']));
    return '{' + pick(['', '', '', '#g:', '#pair_2:']) + text + '}';
  }

  function piece() {
    var kind = r.next(12);
    if (kind < 5) return take();
    if (kind < 8) return '{~~' + pick(['', '', '', ' ']) + words() + pick(['', '', '', ' ']) + '~~}';
    if (kind === 8) return '^[' + words() + ']';
    if (kind === 9) return '[' + words() + ']{.marginnote}';
    if (kind === 10) return '[' + words() + ']{.newthought}';
    return pick(['{~~ ~~}', '^[]', '{ || }', '{||}', '{a {b || c} || d}', '{~~a\\\nb~~}', '{a\\\nb || >c}', '{x || >}']);
  }

  function line() {
    var text = '';
    for (var n = 1 + r.next(5); n > 0; n -= 1) text += r.next(2) ? piece() : words(tame).replace(/^(?:[#>~`+-]|\d\.)+ ?/, '') + pick(['', '.', '']);
    return pick(['', some(['W ', 'W']), some(['W '])]) + text.replace(/(\}|w\d+)(?=[\w{[^])/g, function (m) { return m + pick(['', ' ', ' ', ' ']); }) + pick(['', '.', some([' W.'])]);
  }

  function inOne() { return line().replace(/\\\n/g, ' '); }
  function cell() { return pick([some(['W']), some(['W']), take().replace(/\n/g, ' '), some(['{~~W~~}']), some(['W^[W]'])]); }
  function table() { return pick(['| ' + cell() + ' | ' + cell() + ' |\n|---|---|\n| ' + cell() + ' | ' + cell() + ' |', '|' + cell() + '|' + cell() + '|\n|:--|--:|', '| ' + cell() + ' |\n|---|']); }
  function code() { return pick(['```js\n', '```\n']) + some(tame ? ['W', 'W\n\nW'] : ['W', 'W\n\nW', '# W\n:::\nW', '{++W++}', '{++ W', 'W\u00a0W--}', '{>>W', 'W {>>wo:ghost abcdef<<}', '---\nW', '~~~\nW', '{W || W}', '']) + '\n```'; }

  function block(mark, text) {
    var made = [mark + text()];
    var kind = r.next(8);
    if (kind === 0 || kind === 1) {
      while (r.next(3)) made.push(mark + text());
      if (made.length === 1) made.push(mark + (r.next(4) ? text() : ''));
      made = [':::alt' + pick(['', ' [2]']) + '\n' + made.join('\n---\n') + '\n:::'];
    }
    return kind === 1 || kind === 2 ? ':::ghost\n' + made[0] + '\n:::' : made[0];
  }

  function any() {
    var kind = r.next(16);
    if (kind < 6) return block('', line);
    if (kind === 6) return block(pick(['# ', '## ', '###### ']), inOne);
    if (kind < 10) return block(pick(['- ', '- ', '1. ', '4. ', '    - ', '    1. ', '        - ']), inOne);
    if (kind === 10) return '> ' + line().replace(/\n/g, '\n> ');
    if (kind === 11) return block('', table);
    if (kind === 12) return block('', code);
    if (kind === 13) return block('', function () { return '---'; });
    if (kind === 14) return '::: {.fullwidth}\n' + block('', line) + '\n:::';
    return some(['#', '- ', '## ', 'W W W.', 'W\\\nW', ':::ghost\n\n:::', '\\#', 'W W']);
  }

  return function () {
    var all = [any()];
    for (var n = r.next(6); n > 0; n -= 1) all.push(any());
    var blocks = steady(Core.parseWorkingMarkdown(all.join('\n\n')).blocks);
    var notes = blocks.filter(function (b) { return b.type === 'p' && b.variants.join('') && !r.next(5); })
      .map(function (b) { return { blockId: b.id, note: words() }; });
    return { blocks: blocks, notes: notes };
  };
}

/** Blocks as they are once saved, saved again and still the same; what no .md can hold isn't asked of one. */
function steady(blocks) {
  for (var i = 0; i < 4; i += 1) blocks = Core.parseWorkingMarkdown(Core.writeBlocks(blocks)).blocks;
  return blocks;
}

function stored(blocks) {
  return blocks.map(function (b) { return JSON.stringify(Object.assign({}, b, { id: '' })); }).join('\n');
}

/** Whether there is a take, a ghost, a note or a new thought of the writer's in a draft. */
function hasOwn(draft) {
  return draft.notes.length > 0 || draft.blocks.some(function (b) {
    return b.ghosted || b.variants.length > 1 || (b.type !== 'code' && Core.parseInlineTokens(b.variants[0]).some(function (tok) { return tok.kind !== 'text'; }));
  });
}

function exported(draft) {
  return Critic.markdown({ blocks: draft.blocks }, Core, { paragraphNotes: draft.notes });
}

/* A reviewer's marks ------------------------------------------------------------------------- */

var LAST = /\n\{>>wo:all[^<]*<<\}\n$/; // the file's last tag
var PIECE = /(?:(?:\{--(?:(?!--\})[^])*--\}|\{\+\+(?:(?!\+\+\})[^])*\+\+\}|\{~~(?:(?!~~\})[^])*~~\})(?:\{>>(?:Another take|Other takes): (?:(?!<<\})[^])*<<\})?|\{>>(?:(?!<<\})[^])*<<\}|\{==(?:(?!==\})[^])*==\})?\{>>wo:(\w+)[^<]*<<\}/g;
var LINE_KINDS = { takes: true, ghosted: true, hidden: true, block: true };

/** An export cut at its tagged pieces: strings, and { file, draft, kind } for a piece as the file has it and as the draft does. null for a draft whose pieces are too odd to be cut so. */
function cut(draft, text) {
  var inWords = [];
  var ofLines = [];
  draft.blocks.forEach(function (b) {
    if (b.ghosted || b.variants.length > 1) ofLines.push(Core.writeBlocks([Object.assign({}, b, { fullwidth: false })]));
    else if (b.type !== 'code') {
      Marks.tokensOf(b.variants[0], Core).forEach(function (tok) {
        if (tok.kind !== 'text') inWords.push(b.type === 'quote' ? tok.raw.replace(/\n/g, '\n> ') : tok.raw);
      });
    }
  });
  var parts = [];
  var at = 0;
  var good = Array.from(text.matchAll(PIECE)).every(function (m) {
    var kind = m[1];
    if (kind === 'block' || kind === 'outline' || kind === 'text') return false;
    var start = m.index;
    if (LINE_KINDS[kind]) start = text.lastIndexOf('\n', start) + 1;
    if (start < at) return false;
    parts.push(text.slice(at, start));
    at = m.index + m[0].length;
    var own = (LINE_KINDS[kind] ? ofLines : inWords).shift();
    if (own === undefined) return false;
    var number = /^ *(\d+)\. /.exec(text.slice(start)); // an item's, as the file counts them
    if (LINE_KINDS[kind] && number) own = own.replace(/^( *)\d+\. /gm, '$1' + number[1] + '. ');
    if (LINE_KINDS[kind]) own = (start ? '\n' : '') + own + '\n';
    parts.push({ file: text.slice(start, at), draft: own, kind: kind });
    return true;
  });
  parts.push(text.slice(at));
  return good && !inWords.length && !ofLines.length ? parts : null;
}

/** A reviewer's marks put in an export, round and between the writer's pieces: { file, draft, marks }, the same marks in both. null when it can't be cut. */
function reviewed(draft, r) {
  var whole = exported(draft);
  var last = LAST.exec(whole);
  var parts = last && cut(draft, whole.replace(LAST, ''));
  if (!parts) return null;
  var spots = [];
  /** Whether the part is a piece with a line of its own: a mark on that line goes elsewhere, a test of its own. */
  function hasLine(part) { return Boolean(part) && Boolean(LINE_KINDS[part.kind]); }
  parts.forEach(function (part, i) {
    if (typeof part !== 'string') return;
    for (var at = 0; at <= part.length; at += 1) {
      if (hasLine(parts[i - 1]) && part.slice(0, at).indexOf('\n') === -1) continue;
      if (hasLine(parts[i + 1]) && part.slice(at).indexOf('\n') === -1) continue;
      if (/\\$|\{[^{}]*$/.test(part.slice(0, at)) || /^\}/.test(part.slice(at))) continue; // the mark would be text
      spots.push([i, at]);
    }
  });
  if (!spots.length) return null;
  var ends = [];
  for (var n = 2 + 2 * r.next(4); n > 0; n -= 1) ends.push(r.next(spots.length));
  ends.sort(function (a, b) { return a - b; });
  function text(from, to, side) {
    var a = spots[from];
    var b = spots[to];
    if (a[0] === b[0]) return parts[a[0]].slice(a[1], b[1]);
    return parts[a[0]].slice(a[1]) + parts.slice(a[0] + 1, b[0]).map(function (p) { return typeof p === 'string' ? p : p[side]; }).join('') + parts[b[0]].slice(0, b[1]);
  }
  /** The writer's pieces from one spot to another, as the draft has them. */
  function piecesIn(from, to) {
    return parts.slice(spots[from][0] + 1, spots[to][0]).filter(function (p) { return typeof p !== 'string'; }).map(function (p) { return p.draft.trim(); });
  }
  var out = { file: '', draft: '', marks: 0, struck: [], typed: [] };
  function add(from, to, open, close) {
    ['file', 'draft'].forEach(function (side) { out[side] += open + text(from, to, side) + close; });
  }
  var lo = 0;
  for (var k = 0; k < ends.length; k += 2) {
    add(lo, ends[k], '', '');
    var isRound = r.next(3) && (!r.next(4) || !/\n/.test(text(ends[k], ends[k + 1], 'file')));
    var to = isRound ? ends[k + 1] : ends[k];
    var mark = r.pick(isRound && to > ends[k] ? [['{--', '--}'], ['{~~', '~>W~~}'], ['{==', '==}'], ['{==', '==}{>>W<<}']] : [['{++W', '++}'], ['{++ W', '++}'], ['{>>W', '<<}'], ['{>>W', '<<}']]);
    mark = mark.map(function (edge) { return edge.replace('W', r.word); });
    var old = text(ends[k], to, 'draft');
    out.typed.push({ text: mark[0] + old + mark[1], old: old });
    add(ends[k], to, mark[0], mark[1]);
    if (to > ends[k] && mark[0] !== '{==') out.struck = out.struck.concat(piecesIn(ends[k], to));
    out.marks += 1;
    lo = to;
  }
  add(lo, spots.length - 1, '', '');
  // what is before the first spot and after the last
  ['file', 'draft'].forEach(function (side) {
    function whole(list) { return list.map(function (p) { return typeof p === 'string' ? p : p[side]; }).join(''); }
    var first = spots[0];
    var last = spots[spots.length - 1];
    out[side] = whole(parts.slice(0, first[0])) + (parts[first[0]] || '').slice(0, first[1]) + out[side] + parts[last[0]].slice(last[1]) + whole(parts.slice(last[0] + 1));
  });
  out.draft = out.draft.replace(/\n*$/, '\n');
  out.file = out.file.replace(/\n*$/, '\n') + last[0];
  out.pieces = parts.filter(function (p) { return typeof p !== 'string'; }).map(function (p) { return p.draft.trim(); });
  return out;
}

var NOTES = /\[(?:(?:r\d+)+(?:\s*\{(?:\+\+|>>)[^\]]*\})?|The words before this were highlighted)\]\{\.marginnote\}/g;

/** A saved text with these marks, those left as they were typed, refused: { text, old } each. The code block one was moved to goes with it. */
function withoutLeft(text, typed) {
  typed.forEach(function (mark) {
    var at = text.indexOf(mark.text);
    if (at === -1) return;
    var from = text.lastIndexOf('\n\n```\n', at);
    var to = text.indexOf('\n```', at);
    var isMoved = from !== -1 && to !== -1 && !/\n(?:```|\n)/.test(text.slice(from + 6, to));
    text = isMoved ? text.slice(0, from) + text.slice(to + 4) : text.slice(0, at) + mark.old + text.slice(at + mark.text.length);
  });
  return text;
}

/**
 * An export with a reviewer's marks in the writer's pieces, or on either side of one, or between one and its tag:
 * { file, marks, typed, pieces, struck }. null when no piece has room for one.
 */
function markedInside(draft, r) {
  var text = exported(draft);
  var out = { file: '', marks: 0, typed: [], pieces: [], struck: [] };
  var lo = 0;
  Array.from(text.matchAll(PIECE)).forEach(function (m) {
    if (m[1] === 'outline' || m[1] === 'all' || r.next(3) === 0) return;
    var shown = /^(\{(?:--|\+\+|==))([^]*?)(--\}|\+\+\}|==\})|^(\{~~)([^]*?)~>([^]*?)(~~\})/.exec(m[0]);
    var sides = shown ? (shown[4] ? [[3, shown[5]], [5 + shown[5].length, shown[6]]] : [[3, shown[2]]]) : [];
    sides = sides.filter(function (side) { return /\w{2}/.test(side[1]); });
    var end = shown ? shown[0].length : 0;
    var words = m[0].slice(0, m[0].indexOf('{>>wo:')); // where the tag starts, a note of the writer's before it
    var kind = r.next(sides.length ? 6 : 3);
    var at = kind === 0 ? 0 : kind === 1 ? m[0].length : words.length;
    var to = at;
    if (kind > 2) {
      var side = r.pick(sides);
      var places = Array.from(side[1].matchAll(/\w+/g)).filter(function (w) { return !/^\d/.test(w[0]); });
      if (!places.length) return;
      var w = r.pick(places);
      at = side[0] + w.index + r.next(w[0].length + 1);
      to = r.next(2) ? at : side[0] + w.index + w[0].length;
      if (to < at || at > end) to = at;
      if (m[0][at - 1] === '\\') return; // a mark there is text
    }
    var old = m[0].slice(at, to);
    var mark = r.pick(old ? [['{--', '--}'], ['{~~', '~>R~~}'], ['{==', '==}']] : [['{++R', '++}'], ['{>>R', '<<}'], ['{>>R', '<<}']]).map(function (edge) { return edge.replace('R', r.word); });
    if (kind === 2 && m[1] === 'outline') return;
    var typed = mark[0] + old + mark[1];
    out.file += text.slice(lo, m.index + at) + typed;
    lo = m.index + to;
    out.marks += 1;
    out.typed.push({ text: typed, old: old });
  });
  out.file += text.slice(lo);
  return out.marks ? out : null;
}

/**
 * What is wrong with a reading (`review`) of the draft marked up in `sent`, with every mark read: '' when
 * Refuse all leaves the writer's blocks, to the letter, the notes of the reviewer's words (r1, r2 …) and
 * of a highlight taken out, and Take all every piece of the writer's no mark was round.
 */
function faultIn(draft, sent, review) {
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  if (Marks.count(held) !== review.changes) return 'knows ' + Marks.count(held) + ' of ' + review.changes;
  function without(taken) {
    return withoutLeft(Core.writeBlocks(Marks.settle(blocks, held, taken, Core).blocks).replace(NOTES, ''), sent.typed || []);
  }
  function plain(list) { return stored(steady(list).filter(function (b) { return b.type !== 'p' || b.ghosted || b.fullwidth || b.variants.join('').trim(); })); }
  var refused = plain(Core.parseWorkingMarkdown(without(false)).blocks);
  if (refused !== plain(draft.blocks)) return 'refused: ' + refused + '\nnot ' + plain(draft.blocks);
  var taken = without(true);
  var gone = sent.pieces.filter(function (p) { return taken.replace(/^( *)\d+\. /gm, '$1').indexOf(p.replace(/^( *)\d+\. /gm, '$1')) === -1 && sent.struck.indexOf(p) === -1; });
  return gone.length ? 'taken, without ' + gone.join(' and ') + ': ' + taken : '';
}

/** An export with a reviewer's marks, or words typed or taken out, anywhere at all in it: in notes, tags, tables and code too. */
function scribbled(draft, r) {
  var file = exported(draft);
  var typed = [];
  for (var n = 1 + r.next(3); n > 0; n -= 1) {
    var at = r.next(file.length + 1);
    var to = Math.min(file.length, r.next(3) ? at : at + r.next(r.next(4) ? 25 : 200));
    var old = file.slice(at, to);
    var put = r.pick(old ? ['{--O--}', '{~~O~>R~~}', '{==O==}', '{==O==}{>>R<<}', '', 'R'] : ['{++R++}', '{>>R<<}', '{++R ++}', '{++\n\nR++}', 'R', '\n', '|', '{>>R<<}\n', '\n{++| R | R |++}'])
      .replace(/[OR]/g, function (c) { return c === 'O' ? old : r.word(); });
    file = file.slice(0, at) + put + file.slice(to);
    if (/^\{/.test(put)) typed.unshift({ text: put, old: old });
  }
  return { file: file, typed: typed };
}

/** What Refuse all leaves of a reading of the draft by its tags, the reviewer's notes out of it and the marks left as typed refused: '' when it is the draft. */
function refusedFault(draft, review, typed) {
  var blocks = Core.parseWorkingMarkdown(review.text).blocks;
  var held = Marks.claim(blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core);
  if (Marks.count(held) !== review.changes) return 'knows ' + Marks.count(held) + ' of ' + review.changes;
  var settled = Marks.settleSafely(blocks, held, false, Core);
  if (settled.count !== review.changes) return 'leaves ' + (review.changes - settled.count) + ' by hand';
  var text = Core.writeBlocks(settled.blocks).replace(NOTES, '');
  if (!review.plain) return same(shapeOf(Core.parseWorkingMarkdown(text).blocks), shapeOf(draft.blocks));
  if (typed && !same(shapeOf(Core.parseWorkingMarkdown(withoutLeft(text, typed)).blocks), shapeOf(draft.blocks))) return '';
  // with marks left as they were typed and half a mark in the writer's own words, which goes with which can't be told here: the words are asked of
  var before = Core.writeBlocks(draft.blocks);
  var now = CriticMarks.refusedIn(text);
  if (/\{(?:--|\+\+|~~|>>|==)|(?:--|\+\+|~~|<<|==)\}/.test(before.replace(/\{~~[^{}~]*~~\}/g, ''))) return same(wordsOf(now), wordsOf(CriticMarks.refusedIn(before)));
  return same(shapeOf(Core.parseWorkingMarkdown(now).blocks), shapeOf(draft.blocks));
}

/** A text with no letter in it that a mark is made of, and no space. */
function wordsOf(text) {
  return text.replace(/[-{}+~<>=\s]/g, '');
}

function same(got, wanted) { return got === wanted ? '' : got + '\nnot ' + wanted; }

/** Blocks as they are stored, but for a paragraph with nothing in it. */
function shapeOf(blocks) {
  return stored(steady(blocks).filter(function (b) { return b.type !== 'p' || b.ghosted || b.fullwidth || b.variants.join('').trim(); }));
}

module.exports = { scribbled: scribbled, refusedFault: refusedFault, cut: cut, faultIn: faultIn, exported: exported, hasOwn: hasOwn, markedInside: markedInside, maker: maker, picker: picker, reviewed: reviewed, steady: steady, stored: stored };
