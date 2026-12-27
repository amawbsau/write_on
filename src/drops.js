/*
 * Write_On's drops (stream #188, drop-words): where words dragged into the draft, or from one place in it to
 * another, leave their spaces, and what is left where they were. Pure: text in, text out. The dragging is
 * src/drop-ui.js; a paste's own rules are src/links.js and src/links-ui.js.
 */
(function (root) {
  'use strict';

  var LETTER = /[\p{L}\p{M}\p{N}_]/u;
  // Written without spaces between words: none is put in.
  var UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  var OPENS = /[\s([{"'“‘«#$/\-–—`]/;
  var CLOSES = /[\s)\]}"'”’»#%*/\-–—`.,;:?!…]/;
  var HERE = '\uE005'; // stands for the words moved, while the gap they leave is closed

  function first(text) { return Array.from(text.slice(0, 2))[0] || ''; }
  function last(text) { return Array.from(text.slice(-2)).pop() || ''; }

  function inWord(before, after) { return LETTER.test(last(before)) && LETTER.test(first(after)); }

  /** Whether the words between `before` and `after` are whole ones, not letters out of the middle of one. */
  function wholeWords(before, words, after) {
    return !inWord(before, words) && !inWord(words, after);
  }

  function gap(before, after) {
    var a = last(before);
    var b = first(after);
    if (!a || !b || OPENS.test(a) || CLOSES.test(b) || UNSPACED.test(a) || UNSPACED.test(b)) return '';
    return ' ';
  }

  /** The spaces to put before and after whole words dropped between `before` and `after`, so that none run together; none inside a word. */
  function spaces(before, words, after) {
    if (inWord(before, after)) return ['', ''];
    return [gap(before, words), gap(words, after)];
  }

  /**
   * Words moved within one text, which is `before`, `between` and `after`, less the words: they went from
   * the start of `after` to before `between` (`back`), or from the end of `before` to after it. `close` joins
   * the text over the gap they leave. What is then before the words and after them.
   */
  function moved(before, between, after, back, close) {
    var text = back ? close(before + HERE + between, after) : close(before, between + HERE + after);
    var at = text.indexOf(HERE);
    return { before: text.slice(0, at), after: text.slice(at + 1) };
  }

  /** A field's text over the gap words leave in it: one space where they left two, none at its ends. */
  function closed(before, after) {
    var spaced = !before || /\s$/.test(before);
    var text = before + (spaced ? after.replace(/^ /, '') : after);
    return after ? text : text.replace(/ $/, '');
  }

  /**
   * The place in a cell's Markdown, `source`, of a place `at` letters into the words it shows, `shown`: each
   * letter is found in turn, stepping over the marks. The end, when the words aren't the Markdown's own.
   */
  function placeIn(source, shown, at) {
    var place = 0;
    for (var i = 0; i < at; i += 1) {
      var found = source.indexOf(shown[i], place);
      if (found === -1) return source.length;
      place = found + 1;
    }
    return place;
  }

  /** Dropped text without the line breaks round it, which are how its lines were picked up, not words. */
  function trimmedLines(text) {
    return String(text).replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
  }

  /** The words on one line, for a place that has only one: a cell, a heading. */
  function oneLine(md) {
    return md.replace(/\s*\\?\n\s*/g, ' ');
  }

  var WriteOnDrops = {
    closed: closed,
    moved: moved,
    oneLine: oneLine,
    placeIn: placeIn,
    spaces: spaces,
    trimmedLines: trimmedLines,
    wholeWords: wholeWords
  };

  root.WriteOnDrops = WriteOnDrops;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDrops;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
