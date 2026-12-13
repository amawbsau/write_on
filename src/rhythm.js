/*
 * Write_On rhythm view (writing help, item 3, issue #22)
 * Each sentence's length in words, for a bar per sentence beside its paragraph; runs of short
 * sentences and of sentences much the same length; repeated openers (the same first word or two
 * in consecutive sentences, asked as a question); and the draft's longest and average sentence.
 * It measures and asks, never rewrites. Rules only. Pure: paragraphs in, a report out.
 */
(function (root) {
  'use strict';

  /** A sentence of this many words or fewer is short; this many short ones in a row are a run. */
  var SHORT = 8;
  var RUN = 3;
  /** Sentences of at least EVEN_MIN words, within EVEN_SPREAD of each other, RUN in a row: an even run. */
  var EVEN_MIN = 7;
  var EVEN_SPREAD = 3;
  /** Words too common alone to call an opener repeated: "The cat sat. The dog ran." is fine. */
  var ARTICLES = ['a', 'an', 'the'];
  var BAR_MIN = 3;
  var BAR_MAX = 36;

  var WORD_RE = /[A-Za-z0-9À-ɏ'’]+(?:[-_.,'’][A-Za-z0-9À-ɏ]+)*/g;
  /** The end of a sentence: . ! or ?, any closing quote or bracket, a space, then a capital, figure, quote or bracket. */
  var END_RE = /[.!?]+["”’')\]]*\s+(?=[A-Z0-9"'“‘([À-Þ])/g;

  function wordsIn(text) {
    return text.match(WORD_RE) || [];
  }

  /** The sentences of text, each with where it starts, as { start, text }. */
  function split(text) {
    var out = [];
    var from = 0;
    var m;
    END_RE.lastIndex = 0;
    while ((m = END_RE.exec(text)) !== null) {
      var end = m.index + m[0].length;
      out.push({ start: from, text: text.slice(from, end) });
      from = end;
    }
    out.push({ start: from, text: text.slice(from) });
    return out;
  }

  /**
   * The first word of a sentence, and the second when only a space parts them ("However, we" is
   * one); none for a sentence that opens inside a quotation.
   */
  function openingWords(sentence, unquoted) {
    var lead = sentence.text.search(/\S/);
    if (lead === -1 || /\s/.test(unquoted.charAt(sentence.start + lead))) return [];
    var words = wordsIn(sentence.text).slice(0, 2);
    if (words.length < 2) return words;
    var first = sentence.text.indexOf(words[0]) + words[0].length;
    var gap = sentence.text.slice(first, sentence.text.indexOf(words[1], first));
    return /^\s+$/.test(gap) ? words : words.slice(0, 1);
  }

  /** The sentences of text as their words, those with none left out (the readability gauge splits as this view does). */
  function sentenceWords(text) {
    return split(String(text || '')).map(function (s) { return wordsIn(s.text); })
      .filter(function (words) { return words.length > 0; });
  }

  function sentencesOf(text, unquote) {
    var unquoted = unquote ? unquote(text) : text;
    return split(text).map(function (s) {
      return { words: wordsIn(s.text).length, first: openingWords(s, unquoted) };
    }).filter(function (s) { return s.words > 0; });
  }

  /** The ends of each longest stretch of at least RUN sentences in a row that passes test(stretch). */
  function runs(sentences, test) {
    var out = [];
    var from = 0;
    while (from < sentences.length) {
      var to = from;
      while (to + 1 < sentences.length && test(sentences.slice(from, to + 2))) to += 1;
      if (to - from + 1 >= RUN) out.push({ from: from, to: to });
      from = to + 1;
    }
    return out;
  }

  function allShort(stretch) {
    return stretch.every(function (s) { return s.words <= SHORT; });
  }

  function evenStretch(stretch) {
    var lengths = stretch.map(function (s) { return s.words; });
    var lo = Math.min.apply(null, lengths);
    return lo >= EVEN_MIN && Math.max.apply(null, lengths) - lo <= EVEN_SPREAD;
  }

  function key(words, n) {
    return words.length >= n ? words.slice(0, n).join(' ').toLowerCase() : null;
  }

  /** How many sentences from i on share the first n words (a lone article never counts as one). */
  function sharedFor(sentences, i, n) {
    var k = key(sentences[i].first, n);
    if (!k || ARTICLES.indexOf(k) !== -1) return 1;
    var j = i + 1;
    while (j < sentences.length && key(sentences[j].first, n) === k) j += 1;
    return j - i;
  }

  /** The repeated openers of one paragraph's sentences: the first word, or the first two where they run as long. */
  function openersOf(sentences) {
    var out = [];
    var i = 0;
    while (i < sentences.length) {
      var one = sharedFor(sentences, i, 1);
      var two = sharedFor(sentences, i, 2);
      var n = two >= 2 && two >= one ? 2 : 1;
      var count = Math.max(one, n === 2 ? two : 1);
      if (count >= 2) out.push({ words: sentences[i].first.slice(0, n).join(' '), from: i, to: i + count - 1 });
      i += Math.max(count, 1);
    }
    return out;
  }

  function question(words, count) {
    return '“' + words + '” opens ' + count + ' sentences in a row: is the repeat meant?';
  }

  function mark(sentences, spans, flag) {
    sentences.forEach(function (s, i) {
      s[flag] = spans.some(function (r) { return i >= r.from && i <= r.to; });
    });
  }

  function placed(id, spans) {
    return spans.map(function (r) { return { blockId: id, from: r.from, to: r.to }; });
  }

  /** One paragraph's sentences, marked, and its runs and openers added to the report. */
  function measureParagraph(p, report, unquote) {
    var sentences = sentencesOf(String(p.text || ''), unquote);
    var shortRuns = runs(sentences, allShort);
    var evenRuns = runs(sentences, evenStretch);
    var openers = openersOf(sentences);
    mark(sentences, shortRuns, 'shortRun');
    mark(sentences, evenRuns, 'evenRun');
    mark(sentences, openers, 'opener');
    report.shortRuns = report.shortRuns.concat(placed(p.id, shortRuns));
    report.evenRuns = report.evenRuns.concat(placed(p.id, evenRuns));
    openers.forEach(function (o) {
      report.openers.push({ blockId: p.id, words: o.words, from: o.from, to: o.to, question: question(o.words, o.to - o.from + 1) });
    });
    return {
      id: p.id,
      sentences: sentences.map(function (s) {
        return { words: s.words, shortRun: s.shortRun, evenRun: s.evenRun, opener: s.opener, longest: false };
      })
    };
  }

  /** The longest sentence (the first of equals), marked, and the average length, to one decimal place. */
  function addTotals(report) {
    var total = 0;
    report.paragraphs.forEach(function (p) {
      p.sentences.forEach(function (s, i) {
        total += s.words;
        report.sentences += 1;
        if (!report.longest || s.words > report.longest.words) report.longest = { blockId: p.id, index: i, words: s.words };
      });
    });
    report.average = report.sentences ? Math.round((total / report.sentences) * 10) / 10 : 0;
    if (report.longest) forBlock(report, report.longest.blockId).sentences[report.longest.index].longest = true;
  }

  /**
   * The rhythm of paragraphs ({ id, text } in page order, plain text). opts.unquote blanks
   * quotations, keeping the text's length, so a sentence that opens inside one has no opener.
   */
  function measure(paragraphs, opts) {
    var unquote = opts && opts.unquote;
    var report = { paragraphs: [], sentences: 0, average: 0, longest: null, shortRuns: [], evenRuns: [], openers: [] };
    report.paragraphs = (paragraphs || []).map(function (p) { return measureParagraph(p, report, unquote); });
    addTotals(report);
    return report;
  }

  /** One paragraph's row of the report, or null. */
  function forBlock(report, id) {
    if (!report) return null;
    return report.paragraphs.filter(function (p) { return p.id === id; })[0] || null;
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  /** One line for the Lab: how many sentences, their average and the longest, by paragraph number in blockIds. */
  function summary(report, blockIds) {
    if (!report.longest) return 'No sentences yet.';
    return plural(report.sentences, 'sentence') + ', ' + plural(report.average, 'word') + ' on average; the longest is ' +
      plural(report.longest.words, 'word') + ', in ¶ ' + (blockIds.indexOf(report.longest.blockId) + 1) + '.';
  }

  /** A sentence's bar, in pixels: a pixel a word, at least BAR_MIN and at most BAR_MAX. */
  function barWidth(words) {
    return Math.max(BAR_MIN, Math.min(BAR_MAX, words));
  }

  var WriteOnRhythm = {
    SHORT: SHORT,
    measure: measure,
    sentenceWords: sentenceWords,
    forBlock: forBlock,
    summary: summary,
    barWidth: barWidth
  };

  root.WriteOnRhythm = WriteOnRhythm;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnRhythm;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
