/*
 * Write_On readability gauge (writing help, item 5, issue #22)
 * Flesch reading ease and Flesch–Kincaid grade for the draft and for each paragraph, with
 * syllables counted by rule; the average sentence, split as the rhythm view splits it
 * (src/rhythm.js); and the draft's three hardest paragraphs. It measures, never rewrites. Rules
 * only. Pure: paragraphs in, a report out.
 */
(function (root) {
  'use strict';

  var Rhythm = root.WriteOnRhythm || (typeof require === 'function' ? require('./rhythm.js') : null);

  /** How many hard paragraphs the gauge names, and how many words a paragraph needs to be judged fairly. */
  var HARDEST = 3;
  var MIN_WORDS = 8;

  /** Common words the rules below miscount, with their syllables. */
  var KNOWN = {
    idea: 3, ideas: 3, area: 3, areas: 3, create: 2, created: 3, creates: 2, quiet: 2, science: 2,
    poem: 2, poet: 2, lion: 2, being: 2, every: 2, business: 2, different: 3, evening: 2, family: 3,
    interest: 3, real: 1, really: 2, people: 2, video: 3
  };

  /** Silent endings: -es after most consonants, -e (not -le after a consonant), -ed not after t or d. */
  var SILENT_END = /([^laeiouysxzhgc])es$|([^laeiouy])e$|([^tdaeiouy])ed$/;
  /** Pairs of vowels spoken as two: media, radio, giant (not special, nation); going, seeing. */
  var SPLIT_PAIRS = /[^cts]i(?:a|o(?!n))|[aeiouy]ing$/g;

  /** The syllables in a word, by rule: a figure is one, a word with no letters or figures none. */
  function syllables(word) {
    var w = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!w) return 0;
    if (!/[a-z]/.test(w)) return 1;
    if (KNOWN[w]) return KNOWN[w];
    if (w.length <= 3) return 1;
    w = w.replace(/([^aeiouy])ely$/, '$1ly').replace(SILENT_END, '$1$2$3').replace(/^y/, '');
    var count = (w.match(/[aeiouy]+/g) || []).length + (w.match(SPLIT_PAIRS) || []).length;
    return Math.max(1, count);
  }

  function round(n, places) {
    var f = Math.pow(10, places);
    return Math.round(n * f) / f;
  }

  /** Flesch's reading ease (0 to 100) and Flesch–Kincaid's grade (0 or more) from counts; none for no words. */
  function scores(c) {
    if (!c.words) return { ease: null, grade: null };
    var perSentence = c.words / c.sentences;
    var perWord = c.syllables / c.words;
    return {
      ease: Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * perSentence - 84.6 * perWord))),
      grade: Math.max(0, round(0.39 * perSentence + 11.8 * perWord - 15.59, 1))
    };
  }

  function countParagraph(p) {
    var c = { id: p.id, words: 0, sentences: 0, syllables: 0 };
    Rhythm.sentenceWords(p.text).forEach(function (words) {
      c.sentences += 1;
      c.words += words.length;
      words.forEach(function (w) { c.syllables += syllables(w); });
    });
    var s = scores(c);
    c.ease = s.ease;
    c.grade = s.grade;
    return c;
  }

  /** The paragraphs long enough to judge, hardest first: the higher grade, then the lower ease. */
  function hardestOf(paragraphs) {
    return paragraphs.filter(function (p) { return p.words >= MIN_WORDS; })
      .sort(function (a, b) { return b.grade - a.grade || a.ease - b.ease; })
      .slice(0, HARDEST)
      .map(function (p) { return { id: p.id, ease: p.ease, grade: p.grade, words: p.words }; });
  }

  /** The readability of paragraphs ({ id, text } in page order, plain text, headings left out). */
  function measure(paragraphs) {
    var rows = (paragraphs || []).map(countParagraph);
    var total = { words: 0, sentences: 0, syllables: 0 };
    rows.forEach(function (p) {
      total.words += p.words;
      total.sentences += p.sentences;
      total.syllables += p.syllables;
    });
    var s = scores(total);
    return {
      words: total.words,
      sentences: total.sentences,
      syllables: total.syllables,
      ease: s.ease,
      grade: s.grade,
      average: total.sentences ? round(total.words / total.sentences, 1) : 0,
      paragraphs: rows,
      hardest: hardestOf(rows)
    };
  }

  var BANDS = [[90, 'very easy'], [80, 'easy'], [70, 'fairly easy'], [60, 'plain English'], [50, 'fairly hard'], [30, 'hard'], [0, 'very hard']];

  /** How hard a reading-ease score reads, in Flesch's bands. */
  function band(ease) {
    if (ease === null || ease === undefined) return '';
    return BANDS.filter(function (b) { return ease >= b[0]; })[0][1];
  }

  /** The gauge's words: the scores, the average sentence, and each hard paragraph by its number among blockIds. */
  function view(report, blockIds) {
    if (!report.words) return { empty: true, ease: '–', easeBand: '', grade: '–', average: '–', hardest: [] };
    return {
      empty: false,
      ease: String(report.ease),
      easeBand: band(report.ease),
      grade: String(report.grade),
      average: String(report.average),
      hardest: report.hardest.map(function (h) {
        var number = blockIds.indexOf(h.id) + 1;
        return { id: h.id, number: number, label: '¶ ' + number + ': grade ' + h.grade + ', ' + band(h.ease) };
      })
    };
  }

  var WriteOnReadability = {
    syllables: syllables,
    measure: measure,
    band: band,
    view: view
  };

  root.WriteOnReadability = WriteOnReadability;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReadability;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
