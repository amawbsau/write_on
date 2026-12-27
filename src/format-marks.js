/*
 * Write_On's bold and italic marks (stream #188, app-split step 6 part 29): what a piece of Markdown becomes
 * when one of them is put on it or taken off, and the same in Source, where the marks beside the selection
 * count too. A `marker` is '**' (bold) or '*' (italic). Part of a link, struck words or a new thought is
 * src/part-format.js's; the page is src/format-ui.js's. Pure.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  var LOOKS = { '**': 'bold', '*': 'italic' };
  /** The marks a format is taken off with, before it goes round the whole. */
  var OWN_MARKS = { '**': /\*\*/g, '*': /(?<!\*)\*(?!\*)/g };

  /** Whether every word of the Markdown has the format. */
  function holds(md, marker) {
    var runs = InlineRuns.parseInlineRuns(md);
    return runs.length > 0 && runs.every(function (run) {
      return !String(run.text || '').trim() || Boolean(run[LOOKS[marker]]);
    });
  }

  /** The Markdown with the format on, or off when all of it is one run that has it; the other format stays. */
  function toggled(md, marker) {
    var runs = InlineRuns.parseInlineRuns(md);
    var only = runs.length === 1 ? runs[0] : {};
    if (only.bold || only.italic) {
      var bold = Boolean(only.bold) !== (marker === '**');
      var italic = Boolean(only.italic) !== (marker === '*');
      var marks = (bold ? '**' : '') + (italic ? '*' : '');
      return marks + only.text + marks;
    }
    // A take, a ghost or code keeps what is in it as it is.
    return marker + (/[{`]/.test(md) ? md : md.replace(OWN_MARKS[marker], '')) + marker;
  }

  /** How many stars stand side by side from `at`, going by `step`. */
  function starsFrom(text, at, step) {
    var n = 0;
    while (text[at + n * step] === '*') n += 1;
    return n;
  }

  /** Whether `stars` on both sides of the selection hold the marker: three are bold and italic at once. */
  function standRound(stars, marker) {
    return marker === '**' ? stars >= 2 : stars === 1 || stars >= 3;
  }

  /** Whether the selected text has the marker at both its ends, inside it. */
  function standInside(selected, marker) {
    if (selected.length >= 6 && /^\*{3}[\s\S]*\*{3}$/.test(selected)) return true;
    return selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker) &&
      (marker === '*' || !selected.startsWith('***'));
  }

  /** Source with the marker put round the selection, or taken off from round it or inside it: { text, start, end }, the selection on the same words. */
  function inSource(text, start, end, marker) {
    var size = marker.length;
    var before = text.slice(0, start);
    var selected = text.slice(start, end);
    var after = text.slice(end);
    var stars = Math.min(starsFrom(text, start - 1, -1), starsFrom(text, end, 1));
    if (standRound(stars, marker)) {
      return { text: before.slice(0, -size) + selected + after.slice(size), start: start - size, end: end - size };
    }
    if (stars === 0 && standInside(selected, marker)) {
      return { text: before + selected.slice(size, -size) + after, start: start, end: end - size * 2 };
    }
    return { text: before + marker + selected + marker + after, start: start + size, end: end + size };
  }

  var api = { holds: holds, toggled: toggled, inSource: inSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WriteOnFormatMarks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
