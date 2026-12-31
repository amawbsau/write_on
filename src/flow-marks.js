/*
 * Write_On's two marks typed in the flow (ADR 0097): [? find a reference], a note to develop later, and
 * [= thermal bridge], a term. Here is what each looks like and its parts; where they are read in a line is
 * src/inline-runs.js's, and taking them off for the counts and every way out is src/core.js's. Pure.
 */
(function (root) {
  'use strict';

  // A backslash keeps a bracket as typed, unless it is itself typed (\\[).
  var TYPED = /(?<!(?<!\\)\\(?:\\\\)*)/.source;
  // The sign, then a space, then words: [?], [?1820] and [? ] are typed text.
  var WORDS_FOLLOW = /\s+(?=[^\s\]])/.source;
  // [? x]{.marginnote} is a margin note's own bracket, as before.
  var NO_NAME = /(?!\{\.(?:marginnote|newthought)\})/.source;
  var DEEPEST = 6;

  /** The words of a mark, as far as its own closing bracket: brackets inside pair up, `deep` of them one in another. */
  function balanced(deep) {
    return '(?:\\\\[\\s\\S]|[^[\\]\\\\]' + (deep ? '|\\[' + balanced(deep - 1) + '\\]' : '') + ')*';
  }

  function pattern(sign) { return TYPED + '\\[' + sign + WORDS_FOLLOW + balanced(DEEPEST) + '\\]' + NO_NAME; }

  var NOTE = pattern('\\?');
  var TERM = pattern('=');
  var EITHER = pattern('[?=]');

  /** 'develop' for a note, 'term' for a term, '' for any other token: [= x](address) is a link. */
  function kindOf(token) {
    var m = /^\[([?=])\s[\s\S]*\]$/.exec(token);
    return m ? (m[1] === '?' ? 'develop' : 'term') : '';
  }

  /** A mark's { open, words }: its bracket and sign with the spaces after them, and what is between that and the last bracket. */
  function partsOf(token) {
    var open = /^\[[?=]\s+/.exec(token)[0];
    return { open: open, words: token.slice(open.length, -1) };
  }

  /** Whether a text may hold a mark: asked of every line, so it is only a look. */
  function mayHold(text) { return /\[[?=]\s/.test(text); }

  /** Stands where a note to develop was, in words about to leave the page. */
  var GONE = '\uE005';
  var CLOSES = /[,.;:?!)\]\u201d\u2019\u00bb\u2026"']/;

  /** Whether a letter shows nothing: a note's place, or a place the page keeps for the caret. */
  function isNothing(ch) { return ch === GONE || ch === '\u200B' || ch === '\u2060'; }

  function isSpace(ch) { return ch === ' ' || ch === '\u00a0'; }

  /** Whether the space before a note goes with it: before another space, what closes, a new line or the end. */
  function closesUp(after) { return after === '' || after === '\n' || isSpace(after) || CLOSES.test(after); }

  /** The places of the spaces that go with the notes, in words with GONE where each note was: no double space is left, and none before a full stop. */
  function spacesWith(text) {
    var out = [];
    for (var at = text.indexOf(GONE); at !== -1; at = text.indexOf(GONE, at + 1)) {
      var before = at - 1;
      var after = at + 1;
      while (isNothing(text[before]) || out.indexOf(before) !== -1) before -= 1;
      while (isNothing(text[after])) after += 1;
      if (isSpace(text[before]) && closesUp(text.charAt(after))) out.push(before);
      else if (before < 0 && isSpace(text[after])) out.push(after);
    }
    return out;
  }

  var WriteOnFlowMarks = {
    GONE: GONE,
    spacesWith: spacesWith,
     NOTE: NOTE,
    TERM: TERM,
    EITHER: EITHER,
    kindOf: kindOf,
    partsOf: partsOf,
    mayHold: mayHold
  };

  root.WriteOnFlowMarks = WriteOnFlowMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFlowMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
