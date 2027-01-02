/*
 * Write_On's ghosted words as Markdown (ADR 0098): {~~words~~} written from words typed or pasted inside it. The
 * mark has no escape of its own, and ends at the first ~~} whatever stands before it; but the words in it are
 * Markdown, where a backslash before a sign gives the sign. So where letters typed would end the mark, make it a
 * substitution (~>) or begin a take or a note in it, a backslash goes between them, and they read back as typed.
 * Nothing here is asked of a ghost that hasn't been edited: it is written as it was (src/inline-read-ui.js). Pure.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var FormatMarks = root.WriteOnFormatMarks || require('./format-marks.js');

  /** What would be read as more than letters: ~~} and ~>, ||, ^[, and the ]{. that ends a note. */
  var HAZARD = /~~\}|~>|\|\||\^\[|\]\{\./;
  /** The signs these are made of, with the ~ and ^ round them, which would pair up once those are parted. Group 1: the backslashes before. */
  var SIGNS = /(\\*)(\^\[|~>|[~^]|\|(?=\|)|(?<=\|)\||\](?=\{\.))/g;
  /** What a backslash in it would show: code, an equation, a picture, a link, a note to develop. */
  var SHOWS_ALL = /^(?:`+|\$\$?|!?\[)/;
  var ATOMS = new RegExp(Core.INLINE_ATOMS.source, 'g');
  var BLANK = /^(?:\s|\\\n|[\u200B\u2060])*$/;
  /** What begins a block of another kind, an item, a heading, code, at the start of a line: after a line break in the words it would end the paragraph, and cut the mark. Group 1: a number's digits. */
  var BEGINS_BLOCK = /(?<=\\\n[ \t]*)(\d*)([-+*](?=[ \t])|[-=]{2,}|#|>|`{3}|~{3}|~+$|:{3}|\||<|[.)](?<=\d.)(?=[ \t]))/g;
  var OPENS = '{~~';
  var CLOSES = '~~}';

  function escaped(signs) { return signs.replace(/./g, '\\$&'); }

  /** The signs each with a backslash, but a first that has one already. */
  function apart(_, before, signs) { return before + (before.length % 2 ? signs[0] : escaped(signs[0])) + escaped(signs.slice(1)); }

  /** Letters typed in ghosted words, as Markdown that reads back as them and leaves the mark whole. Bold and the like typed as marks are marks, as in any paragraph. */
  function typed(text) {
    if (!HAZARD.test(text)) return text;
    return text.replace(ATOMS, function (atom) { return HAZARD.test(atom) ? atom.replace(SHOWS_ALL, escaped) : atom; }).replace(SIGNS, apart);
  }

  /** Letters typed in ghosted words with every sign that could mark them escaped. */
  function bare(text) { return typed(text).replace(/\\[\s\S]|[*_`~^[]/g, function (sign) { return sign.length > 1 ? sign : escaped(sign); }); }

  /** Words with an equation straight after them: a sign they end in that the equation holds too would pair with that, and is written as a letter. */
  function beforeMath(md, tex) {
    return md.replace(/(?<!\\)([~^*])\1*$/, function (signs, sign) { return tex.indexOf(sign) === -1 ? signs : escaped(signs); });
  }

  function backslashes(text) { return text.split('\\').length; }

  /** Whether the Markdown shows a backslash that `letters`, what it was written for, hasn't: a stray * before an escaped sign and one after it are read the app's old way, as italic that knows no escapes, and a note to develop shows all that is typed in it. */
  function leaks(md, letters) { return md.indexOf('\\') !== -1 && backslashes(shownBy(md)) > backslashes(letters); }

  /** The letters some Markdown shows, but those of its takes and notes. */
  function shownBy(md) {
    return Core.parseInlineTokens(md).map(function (tok) {
      return tok.kind === 'text' ? Core.parseInlineRuns(tok.value).map(function (r) { return r.text + (r.develop || ''); }).join('') : '';
    }).join('');
  }

  /** Letters typed beside ghosted words, with no { or [ left to open what would close inside them. */
  function unopened(text) {
    return text.replace(/\\[\s\S]|[{}[\]^|]/g, function (sign) { return sign.length > 1 ? sign : escaped(sign); });
  }

  function isBlank(md) { return BLANK.test(md); }

  /** Words, already Markdown, as ghosted words; '' when there are none. Marks the words end in (struck words before a }) can still meet a letter. */
  function write(md) {
    if (isBlank(md)) return '';
    return OPENS + md.replace(/~~\}/g, '~~\\}').replace(/~>/g, '~\\>').replace(BEGINS_BLOCK, function (_, digits, mark) { return digits + escaped(mark); }) + CLOSES;
  }

  /** The ghosted words a paragraph's Markdown holds, in order, as they are in their marks. */
  function within(md) {
    return Core.parseInlineTokens(md).filter(function (tok) { return tok.kind === 'ghost'; }).map(function (tok) { return tok.text; });
  }

  /** Whether the Markdown reads back with all these ghosts, `marks` ({~~…~~}), in order, whatever else it holds. */
  function hasAll(md, marks) {
    var left = marks.slice();
    within(md).forEach(function (text) { if (left.length && left[0] === OPENS + text + CLOSES) left.shift(); });
    return !left.length;
  }

  /** The words of the ghost `md` ends with (`last`), or begins with; null when it does neither. */
  function ghostAt(md, last) {
    var tokens = Core.parseInlineTokens(md);
    var tok = tokens[last ? tokens.length - 1 : 0];
    return tok && tok.kind === 'ghost' ? tok.text : null;
  }

  /** Two pieces of a paragraph side by side; ghosted words that touch there are one ghost, unless as one they would show a backslash they don't show apart. */
  function joined(before, after) {
    var a = ghostAt(before, true);
    var b = a === null ? null : ghostAt(after, false);
    var words = b === null ? null : Core.joinMarkdownSegments(a, b);
    if (words === null || leaks(words, shownBy(a) + shownBy(b))) return before + after;
    var marks = OPENS.length + CLOSES.length;
    return before.slice(0, -(a.length + marks)) + write(words) + after.slice(b.length + marks);
  }

  /** What is in the ghosted words some Markdown is, without their marks. */
  function wordsOf(md) { return within(md).join(''); }

  /** The page's own words, as Markdown, ready to go in ghosted words: no ghost in them, for there is none in a ghost. Null when they can't be held so. */
  function ofWritten(md) {
    var words = within(md).length ? FormatMarks.unghosted(md) : md;
    return words !== null && Core.newGhostHolds('', words, '') ? words : null;
  }

  /** Paragraphs pasted in ghosted words, all ghosted: the first and the last join the words either side, so their own are; one between is ghosted whole. */
  function pastedBlocks(blocks) {
    blocks.forEach(function (block, i) {
      if (i > 0 && i < blocks.length - 1) block.ghosted = true;
      else if (!/^(?:code|table|hr)$/.test(block.type)) block.variants = block.variants.map(function (md) { return write(typed(md)); });
      else block.ghosted = true;
    });
    return blocks;
  }

  var api = { bare: bare, beforeMath: beforeMath, hasAll: hasAll, isBlank: isBlank, joined: joined, leaks: leaks, ofWritten: ofWritten, pastedBlocks: pastedBlocks, typed: typed, unopened: unopened, wordsOf: wordsOf, write: write };
  root.WriteOnGhosts = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
