/*
 * The tags the CriticMarkup export puts after the writer's own takes, ghosted words and notes (stream
 * #259, slice K8; docs/adr/0092), so that a file read back can tell them from a reviewer's marks:
 * {~~quick~>fast~~}{>>wo:take 2/2 k3f9x2<<}. A tag says what the piece is, which wording shows of how
 * many, a linked take's group, and a check of the piece as it was written out and as the draft has it.
 * Where the marks don't say the piece to the letter, the tag also holds the edits that make them:
 * "12:text" put in at the 12th letter, "3-5:text" in place of the 3rd to the 5th. This writes a tag,
 * and gives a piece back from its words and its tag, or nothing where the two don't agree.
 * src/critic-own.js finds them in a file. Pure: text in, text out.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var Notes = root.WriteOnNotes || require('./notes.js');

  // Of words: a take, ghosted words, a side or margin note, a new thought, text that only looks like a mark, and one
  // that shows nothing. Of a whole line: a paragraph's takes, one ghosted. On a line of its own, the whole block in it: one that is shown above it, or
  // one the reviewer isn't shown. And a paragraph's note from the outline.
  var KINDS = ['takes', 'take', 'ghosted', 'ghost', 'side', 'margin', 'thought', 'text', 'bare', 'block', 'hidden', 'outline'];
  var OF_LINES = { takes: true, ghosted: true, block: true, hidden: true };
  // Between its parts a space, or the end of a line a tool wrapped there: no other space, since the writer's may be in the edits.
  var TAG = new RegExp('\\{>>wo:(' + KINDS.join('|') + ')(?:[ \\n](\\d{1,4})/(\\d{1,4}))?(?:[ \\n]#([A-Za-z0-9_-]+))?[ \\n]([0-9a-z]{6})(?:[ \\n]([^<>{}]*))?<<\\}', 'g');
  var ALL = /\{>>wo:all((?:,?[ \n][a-z]+[ \n]\d{1,6})*)[ \n]([0-9a-z]{6})[ \n]([0-9a-z]{6})<<\}/g; // the last tag of a file: how many of each kind it was written with
  var LOOKS = new RegExp('^\\{>>\\s*wo:(?:all|' + KINDS.join('|') + ')\\b');
  var BETWEEN = '\n---\n'; // between a paragraph's takes, as the working .md has them
  var AWKWARD = /[%;{}<>|~`$\\\n\t]|^ | $| (?= )/g;
  var MARKUP = {
    ghost: function (words) { return '{~~' + words + '~~}'; },
    side: function (words) { return Notes.markup('side', words); },
    margin: function (words) { return Notes.markup('margin', words); },
    thought: function (words) { return '[' + words + ']{.newthought}'; }
  };

  /* A tag's own text --------------------------------------------------------------------------- */

  function escaped(text) {
    return text.replace(AWKWARD, function (c) { return '%' + (c.charCodeAt(0) + 256).toString(16).slice(1); });
  }

  function unescaped(text) {
    return text.replace(/%([0-9a-f]{2})/g, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); });
  }

  /** Six letters that say whether these texts are still what they were. */
  function check(texts) {
    var all = texts.join('\u0000');
    var sum = 0x811c9dc5;
    for (var i = 0; i < all.length; i += 1) sum = Math.imul(sum ^ all.charCodeAt(i), 0x01000193);
    return ('00000' + (sum >>> 2).toString(36)).slice(-6);
  }

  function checkOf(tag, words, made) {
    return check([tag.kind, tag.at, tag.of, tag.group].concat(words, made));
  }

  /** The one edit that makes `now` of `was`, all that is the same before and after it left out: none when they are the same. */
  function edited(was, now, from) {
    if (was === now) return [];
    var most = Math.min(was.length, now.length);
    var head = 0;
    while (head < most && was[head] === now[head]) head += 1;
    var tail = 0;
    while (tail < most - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
    return [{ from: from + head, to: from + was.length - tail, text: now.slice(head, now.length - tail) }];
  }

  /** The edits that make `now` of `was`: what stands round it where it is whole in that, else those of each of its takes. */
  function editsOf(was, now) {
    var at = was ? now.indexOf(was) : -1;
    if (at !== -1) return edited('', now.slice(0, at), 0).concat(edited('', now.slice(at + was.length), was.length));
    var a = was.split(BETWEEN);
    var b = now.split(BETWEEN);
    if (a.length !== b.length) return edited(was, now, 0);
    var from = 0;
    return a.reduce(function (all, text, i) {
      var edits = edited(text, b[i], from);
      from += text.length + BETWEEN.length;
      return all.concat(edits);
    }, []);
  }

  function editText(e) {
    return e.from + (e.to > e.from ? '-' + e.to : '') + ':' + escaped(e.text);
  }

  /** A tag's edits read: null when they aren't edits. */
  function readEdits(text) {
    if (!text) return [];
    var edits = text.replace(/[ \t]*\n[ \t]*/g, ' ').split(';').map(function (one) {
      var m = /^(\d{1,9})(?:-(\d{1,9}))?:([^]*)$/.exec(one);
      return m && { from: Number(m[1]), to: Number(m[2] || m[1]), text: unescaped(m[3]) };
    });
    return edits.every(Boolean) ? edits : null;
  }

  /** Every tag in a text, in order: { kind, at, of, group, sum, edits, start, end }. */
  function find(text) {
    return Array.from(text.matchAll(TAG), function (m) {
      return {
        kind: m[1], at: Number(m[2] || 1), of: Number(m[3] || 1), group: m[4] || '', sum: m[5], edits: readEdits(m[6]),
        start: m.index, end: m.index + m[0].length
      };
    });
  }

  /** How many tags of each kind there are, in words: 'ghost 2, take 1'. */
  function tally(tags, untagged) {
    var n = {};
    tags.forEach(function (tag) { n[tag.kind] = (n[tag.kind] || 0) + 1; });
    if (untagged) n.untagged = untagged;
    return Object.keys(n).sort().map(function (kind) { return kind + ' ' + n[kind]; }).join(', ');
  }

  /** What says these are the same tags, in whatever order: a paragraph may have been put elsewhere. */
  function checkAll(counts, tags) {
    return check([counts].concat(tags.map(function (tag) { return tag.kind + tag.sum; }).sort()));
  }

  /** The last tag of a file that was written with these, and with `untagged` blocks that have none: a check of them, and one of itself, so that one typed by hand is told from it. */
  function writeAll(tags, untagged) {
    var counts = tally(tags, untagged);
    var sum = checkAll(counts, tags);
    return '{>>wo:all' + (counts ? ' ' + counts : '') + ' ' + sum + ' ' + check([counts, sum]) + '<<}';
  }

  /** The last such tag in a text: { counts: { kind: n }, sum, start, end }, or null. */
  function findAll(text) {
    var m = Array.from(text.matchAll(ALL)).filter(function (m) { return check([m[1].replace(/\n/g, ' ').trim(), m[2]]) === m[3]; }).pop();
    if (!m) return null;
    var counts = {};
    m[1].replace(/([a-z]+)[ \n](\d+)/g, function (_, kind, n) { counts[kind] = Number(n); });
    return { counts: counts, sum: m[2], start: m.index, end: m.index + m[0].length };
  }

  /** What doesn't add up between the tags a file has and those `all` says it was written with: { wrote, has, missing: { kind: n } }; null when they are the same ones. */
  function amiss(all, tags) {
    var untagged = all.counts.untagged || 0;
    if (checkAll(tally(tags, untagged), tags) === all.sum) return null;
    var missing = {};
    var wrote = 0;
    Object.keys(all.counts).forEach(function (kind) {
      if (kind === 'untagged') return;
      var has = tags.filter(function (tag) { return tag.kind === kind; }).length;
      wrote += all.counts[kind];
      if (has < all.counts[kind]) missing[kind] = all.counts[kind] - has;
    });
    return { wrote: wrote, has: tags.length, missing: missing };
  }

  /** Whether a comment is a tag, or was one before it was changed or marked. */
  function isTag(comment) {
    return LOOKS.test(comment) || LOOKS.test('{>>' + CriticMarks.refusedPlaces(comment.slice(3, -3)).text);
  }

  /* A piece from its words --------------------------------------------------------------------- */

  /** The wordings in the draft's order: `words` has the first of the others, the one that shows, then the rest. */
  function inOrder(tag, words) {
    var options = words.slice(0, 1).concat(words.slice(2));
    options.splice(tag.at - 1, 0, words[1]);
    return options;
  }

  /** What the words of the marks say the piece is, in the working .md's notation: of a line's, its text alone, one take after another. */
  function said(tag, words) {
    if (Object.prototype.hasOwnProperty.call(MARKUP, tag.kind)) return MARKUP[tag.kind](words[0]);
    if (tag.kind === 'takes') return inOrder(tag, words).join(BETWEEN);
    if (tag.kind !== 'take') return words.join('');
    return '{' + (tag.group ? '#' + tag.group + ':' : '') + inOrder(tag, words).map(function (words, i) {
      return i && i === tag.at - 1 ? '>' + words : words;
    }).join(' || ') + '}';
  }

  /**
   * Where the `at`th letter of a text is in the same text with a reviewer's marks in it, `seen`; before
   * any that stand at that place. -1 when it is in one.
   */
  function placeIn(seen, at) {
    var last = null;
    var inside = seen.marks.some(function (m) {
      if (m.old.end < at || (m.old.end === at && m.old.start < at)) last = m;
      return m.old.start < at && at < m.old.end;
    });
    return inside ? -1 : last ? last.end + at - last.old.end : at;
  }

  /** The edits made in a text with a reviewer's marks in it: null where one of those is in the way. */
  function editedRound(seen, given, edits) {
    var out = '';
    var lo = 0;
    var clear = edits.every(function (e) {
      var from = placeIn(seen, e.from);
      var to = e.to > e.from ? placeIn(seen, e.to) : from;
      if (from < lo || to < from || to - from !== e.to - e.from) return false;
      out += given.slice(lo, from) + e.text;
      lo = to;
      return true;
    });
    return clear ? out + given.slice(lo) : null;
  }

  /** The edits made in a text: null where they don't fit it. */
  function made(text, edits) {
    return edits && edits.every(function (e) { return e.to <= text.length; }) ? editedRound({ marks: [] }, text, edits) : null;
  }

  function withoutMarks(words) {
    return CriticMarks.refusedPlaces(words).text;
  }

  /**
   * The piece a tag and the `words` of the marks beside it say, a reviewer's marks in them maybe: { text,
   * marked }, `text` as the draft has it, `marked` with those marks where they were typed; the same when there are none, null where
   * they are in the way. null when the tag isn't this piece's.
   */
  function piece(tag, words) {
    var whole = agreed(tag, words);
    if (whole !== null) return { text: whole, marked: whole };
    var plain = words.map(withoutMarks);
    var text = plain.join('\u0000') === words.join('\u0000') ? null : agreed(tag, plain);
    if (text === null) return null;
    var given = said(tag, words);
    var seen = CriticMarks.refusedPlaces(given);
    return { text: text, marked: seen.text === said(tag, plain) ? editedRound(seen, given, tag.edits) : null };
  }

  /** The piece these words and the tag make, where the tag's check says it is the one that was written; else null. */
  function agreed(tag, words) {
    var text = made(said(tag, words), tag.edits);
    return text !== null && checkOf(tag, words, text) === tag.sum ? text : null;
  }

  /** What makes `now` of `was` made of `given`, which is `was` with a reviewer's marks in it: null when it isn't, or where those are in the way. */
  function round(given, was, now) {
    var seen = CriticMarks.refusedPlaces(given);
    return seen.text === was ? editedRound(seen, given, editsOf(was, now)) : null;
  }

  /** The tag of a piece, `is` { kind, at, of, group }, that the marks beside it show as `words` and the draft has as `text`. */
  function write(is, words, text) {
    var tag = { kind: is.kind, at: is.at || 1, of: is.of || 1, group: is.group || '' };
    var edits = editsOf(said(tag, words), text).map(editText).join(';');
    return '{>>wo:' + tag.kind + (tag.of > 1 ? ' ' + tag.at + '/' + tag.of : '') + (tag.group ? ' #' + tag.group : '') + ' ' +
      checkOf(tag, words, text) + (edits ? ' ' + edits : '') + '<<}';
  }

  var WriteOnCriticTags = { BETWEEN: BETWEEN, OF_LINES: OF_LINES, amiss: amiss, find: find, findAll: findAll, isTag: isTag, piece: piece, round: round, write: write, writeAll: writeAll };

  root.WriteOnCriticTags = WriteOnCriticTags;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticTags;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
