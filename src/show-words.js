/*
 * Write_On "Show me" marks the words (slice U8, issue #21)
 * For a Lab finding about repeated words (repeated sentence openers, words used often, words
 * echoed nearby), "Show me" marks each occurrence instead of pulsing the whole paragraph. The
 * owner's decision of 13 December: B where there is width (a soft fill, a hand-drawn circle round
 * each occurrence, a bracket in the left margin joining their lines and a short note in Caveat),
 * A where there is not (the soft fill alone). Pure: which findings name words, which paragraphs
 * hold them, where the words are in a paragraph's text, B or A from the room, the note and the
 * bracket's extent. src/app.js measures the page and draws, with src/review-ink.js's paths.
 */
(function (root) {
  'use strict';

  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

  /** The room left of the text column, in px, that B needs for its bracket and note. */
  var ROOM = 120;

  /** How long the marks stay, in ms, unless typing, a click or the next Show me clears them first. */
  var LASTS = 6000;

  var KINDS = { opener: true, usedOften: true, nearEcho: true, repeatedWord: true };

  /** Before a sentence's first word: the text's start, or a sentence's end and space, then any opening quote. */
  var SENTENCE_START = /(?:^|[.!?…]["'”’)\]]*\s+)["'“‘([]*$/;

  /**
   * The words a finding asks to mark, once each, whether they open sentences, and whether they are
   * one word doubled ("the the", the Lab's repeated word); null for findings about anything else.
   */
  function wordsFor(f) {
    var words = (f.matches || [f.match]).map(function (m) { return String(m || '').trim(); });
    words = words.filter(function (w, i) { return w && words.indexOf(w) === i; });
    if (!KINDS[f.kind] || !words.length) return null;
    return { words: words, opener: f.kind === 'opener', doubled: f.kind === 'repeatedWord' };
  }

  var SENTENCES = { longSentence: true, veryLongSentence: true };

  /**
   * The sentence a finding about a long sentence asks to light (the focused-writing review's FW-10):
   * marked whole with the fill alone; null for findings about anything else.
   */
  function sentenceFor(f) {
    var sentence = String((f.matches || [f.match])[0] || '').trim();
    if (!SENTENCES[f.kind] || !sentence) return null;
    return { words: [sentence], opener: false, doubled: false, sentence: true };
  }

  /** The paragraphs to mark: an echo's first and second, a used-often finding's every one; each once. */
  function places(f) {
    var ids = (f.alsoIn || []).concat(f.blockIds || [f.blockId]);
    return ids.filter(function (id, i) { return id && ids.indexOf(id) === i; });
  }

  /**
   * Each whole occurrence of words in text (an apostrophe is part of a word), ignoring case, the
   * space between words and which apostrophe; an opener's only where it opens a sentence.
   */
  function occurrences(text, words, opener) {
    var phrase = String(words).trim();
    if (!phrase) return [];
    var re = Phrase.wordPattern(phrase, { flags: 'giu', joiners: '\'’' });
    var out = [];
    var m;
    while ((m = re.exec(text))) {
      if (!opener || SENTENCE_START.test(text.slice(0, m.index))) out.push({ start: m.index, end: m.index + m[0].length });
    }
    return out;
  }

  /** Where offset at falls among text nodes: a start (forward) moves past a node's end to the next. */
  function point(texts, at, forward) {
    var i = 0;
    while (i < texts.length - 1 && (at > texts[i].length || (forward && at === texts[i].length))) {
      at -= texts[i].length;
      i += 1;
    }
    return { node: i, offset: at };
  }

  /** B where the margin has room, A (the fill alone) where it has not or when only the fill is asked for. */
  function layout(room, fillOnly) {
    return !fillOnly && room >= ROOM ? 'B' : 'A';
  }

  function times(n) {
    if (n === 1) return 'once';
    return n === 2 ? 'twice' : n + ' times';
  }

  function quoted(words) {
    return words.map(function (w) { return '“' + w + '”'; }).join(', ');
  }

  /** The margin note: "“You…” twice", "“in fact” 5 times", "“tide”, “boats” again", "“the” twice in a row". */
  function note(w, n) {
    if (w.doubled) return quoted([w.words[0].split(/\s+/)[0]]) + ' twice in a row';
    if (w.words.length > 1) return quoted(w.words) + ' again';
    return '“' + w.words[0] + (w.opener ? '…' : '') + '” ' + times(n);
  }

  /** A bracket at the text's left from the first marked line's top to the last's bottom; null with none. */
  function span(rects, left) {
    if (!rects.length) return null;
    return {
      left: left,
      top: Math.min.apply(null, rects.map(function (r) { return r.top; })),
      bottom: Math.max.apply(null, rects.map(function (r) { return r.bottom; }))
    };
  }

  /** The gap, in px, between the marks and a margin mark already beside the text. */
  var CLEAR = 6;

  /** Where the marks in the margin start: the text's left, or clear of the margin marks left of it. */
  function edge(textLeft, marks) {
    return marks.reduce(function (at, left) { return left < textLeft ? Math.min(at, left - CLEAR) : at; }, textLeft);
  }

  var WriteOnShowWords = {
    ROOM: ROOM,
    LASTS: LASTS,
    wordsFor: wordsFor,
    sentenceFor: sentenceFor,
    places: places,
    occurrences: occurrences,
    point: point,
    layout: layout,
    note: note,
    span: span,
    edge: edge
  };

  root.WriteOnShowWords = WriteOnShowWords;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnShowWords;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
