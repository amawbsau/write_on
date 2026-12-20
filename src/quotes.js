/*
 * Write_On quoted words
 * A quotation is the point, not the writer's own wording, so no check flags words inside one
 * (writing help, item 1). Curly and straight double quotes, and curly single quotes whose closing
 * mark isn't an apostrophe. The Lab (src/core.js), the style guides and the app's checks share
 * these. Pure.
 */
(function (root) {
  'use strict';

  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

  var QUOTE_RES = [
    /\u201C[^\u201C\u201D]*\u201D/g,
    /"[^"]*"/g,
    /(^|[^A-Za-z])(\u2018(?:[^\u2018\u2019]|\u2019(?=[A-Za-z]))*\u2019)(?![A-Za-z])/g
  ];

  function text(value) {
    return String(value == null ? '' : value);
  }

  /** The [start, end) of every quotation in text, in order. */
  function quotedRanges(value) {
    var str = text(value);
    var ranges = [];
    QUOTE_RES.forEach(function (re) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(str)) !== null) {
        var quote = m[2] || m[0];
        var start = m.index + m[0].length - quote.length;
        ranges.push([start, start + quote.length]);
      }
    });
    return ranges.sort(function (a, b) { return a[0] - b[0]; });
  }

  /** Whether [start, end) lies wholly inside one of the quotations. */
  function isInside(ranges, start, end) {
    return ranges.some(function (r) { return start >= r[0] && end <= r[1]; });
  }

  /** Each match of a global re in text that isn't inside a quotation: { text, index, groups }. */
  function unquotedMatches(re, str) {
    var ranges = quotedRanges(str);
    var out = [];
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(str)) !== null) {
      if (!isInside(ranges, m.index, m.index + m[0].length)) out.push({ text: m[0], index: m.index, groups: m });
    }
    return out;
  }

  /** Where phrase first appears in text, whatever its case, outside a quotation; -1 if nowhere. */
  function unquotedIndexOf(str, phrase) {
    var re = new RegExp(Phrase.escapeRegExp(phrase), 'gi');
    var hits = unquotedMatches(re, String(str));
    return hits.length ? hits[0].index : -1;
  }

  /** The text with every quotation blanked to spaces, so it keeps its length. */
  function withoutQuotes(value) {
    var str = text(value);
    quotedRanges(str).forEach(function (r) {
      str = str.slice(0, r[0]) + new Array(r[1] - r[0] + 1).join(' ') + str.slice(r[1]);
    });
    return str;
  }

  var WriteOnQuotes = {
    quotedRanges: quotedRanges,
    unquotedMatches: unquotedMatches,
    unquotedIndexOf: unquotedIndexOf,
    withoutQuotes: withoutQuotes
  };

  root.WriteOnQuotes = WriteOnQuotes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnQuotes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
