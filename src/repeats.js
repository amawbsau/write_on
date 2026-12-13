/*
 * Write_On "Used often" (writing help, item 6, issue #22)
 * The words, and the phrases of two to four words, used often across the whole draft, each with
 * its count and the paragraphs it is in, so "Show me" can go to each. Stop words, single letters,
 * figures, quoted words and the author's "never check" phrases are left out. It counts and asks,
 * never offers other words. Rules only. Pure: paragraphs in, a report out. Sentences are split as
 * the rhythm view splits them (WriteOnRhythm.sentenceWords).
 */
(function (root) {
  'use strict';

  var Rhythm = root.WriteOnRhythm || (typeof require === 'function' ? require('./rhythm.js') : null);

  /** A word is used often at WORD_MIN uses, or once in every PER_WORDS words of a longer draft. */
  var WORD_MIN = 3;
  var PER_WORDS = 200;
  /** A phrase of two words is used often at three uses; of three or four words, at two. */
  var PAIR_MIN = 3;
  var PHRASE_MIN = 2;
  var LONGEST = 4;
  var MAX_ITEMS = 8;

  /** Words too common to count, alone or at either end of a phrase. */
  var STOP = (
    'a about above after again against all also am an and any are as at be because been before being below between both ' +
    'but by can could did do does doing don\'t down during each even ever every few for from further had has have having ' +
    'he her here hers herself him himself his how however i if in into is isn\'t it it\'s its itself just let\'s like may ' +
    'me might more most much must my myself no nor not now of off on once one only or other our ours ourselves out over ' +
    'own same shall she should so some such than that that\'s the their theirs them themselves then there there\'s these ' +
    'they this those through to too under until up upon us very was wasn\'t we were what when where which while who whom ' +
    'whose why will with would yet you your yours yourself yourselves i\'m i\'ve i\'d i\'ll we\'re we\'ve you\'re ' +
    'they\'re he\'s she\'s won\'t can\'t didn\'t doesn\'t'
  ).split(' ');

  function fold(word) {
    return word.toLowerCase().replace(/’/g, '\'');
  }

  function counted(word) {
    var w = fold(word);
    return /[a-zÀ-ɏ]/.test(w) && w.length > 1 && STOP.indexOf(w) === -1;
  }

  /** The least uses that make a word used often in a draft of total words. */
  function threshold(total) {
    return Math.max(WORD_MIN, Math.ceil(total / PER_WORDS));
  }

  /** The runs of words in text that a phrase may span: its sentences, broken again where a quotation was blanked out. */
  function runsOf(text, unquote) {
    var plain = unquote ? unquote(text) : text;
    return plain.split(/\s{2,}/).reduce(function (out, chunk) {
      return out.concat(Rhythm.sentenceWords(chunk));
    }, []);
  }

  function tally(seen, words, blockId, order) {
    var key = words.map(fold).join(' ');
    if (!seen[key]) seen[key] = { key: key, words: words.join(' '), size: words.length, count: 0, blockIds: [], order: order };
    var item = seen[key];
    item.count += 1;
    if (item.blockIds.indexOf(blockId) === -1) item.blockIds.push(blockId);
  }

  /** Each word and phrase of one run, tallied; the words in the run added to the total. */
  function tallyRun(run, blockId, report) {
    report.total += run.length;
    run.forEach(function (word, i) {
      if (!counted(word)) return;
      for (var n = 1; n <= LONGEST && i + n <= run.length; n += 1) {
        if (counted(run[i + n - 1])) tally(report.seen, run.slice(i, i + n), blockId, report.order++);
      }
    });
  }

  function often(item, wordMin) {
    if (item.size === 1) return item.count >= wordMin;
    return item.count >= (item.size === 2 ? PAIR_MIN : PHRASE_MIN);
  }

  /** Whether the words of short come, in order, inside the words of long. */
  function inside(short, long) {
    return long.size > short.size && (' ' + long.key + ' ').indexOf(' ' + short.key + ' ') !== -1;
  }

  /** The items used often, less any inside a longer one used as often, less those never checked, in order. */
  function chosen(report, skip) {
    var wordMin = threshold(report.total);
    var all = Object.keys(report.seen).map(function (k) { return report.seen[k]; })
      .filter(function (item) { return often(item, wordMin); });
    return all.filter(function (item) {
      return !all.some(function (other) { return other.count === item.count && inside(item, other); });
    }).filter(function (item) { return skip.indexOf(item.key) === -1; })
      .sort(function (a, b) { return b.count - a.count || b.size - a.size || a.order - b.order; })
      .slice(0, MAX_ITEMS)
      .map(function (item) {
        return { kind: item.size === 1 ? 'word' : 'phrase', words: item.words, count: item.count, blockIds: item.blockIds };
      });
  }

  /**
   * The words and phrases used often in paragraphs ({ id, text } in page order, plain text,
   * headings left out). opts.unquote blanks quotations, keeping the text's length; opts.skip is
   * the author's "never check" phrases. Each item: { kind: 'word' | 'phrase', words (as first
   * written), count, blockIds (in page order) }.
   */
  function find(paragraphs, opts) {
    var o = opts || {};
    var report = { total: 0, seen: {}, order: 0 };
    (paragraphs || []).forEach(function (p) {
      runsOf(String(p.text || ''), o.unquote).forEach(function (run) { tallyRun(run, p.id, report); });
    });
    var skip = (o.skip || []).map(function (s) { return fold(String(s).trim().replace(/\s+/g, ' ')); });
    return { words: report.total, items: chosen(report, skip) };
  }

  /** Paragraph numbers as a list: "2", "2 and 4", "2, 3 and 4". */
  function numbers(list) {
    if (list.length < 2) return list.join('');
    return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }

  /** An item as a question for the Lab, by paragraph number in blockIds. */
  function describe(item, blockIds) {
    var places = item.blockIds.map(function (id) { return blockIds.indexOf(id) + 1; });
    return '“' + item.words + '”: used ' + item.count + ' times, in ¶ ' + numbers(places) + '. Is each one needed?';
  }

  /** The paragraph Show me goes to after current: the next the item is in, or the first. Null for none. */
  function nextPlace(item, current) {
    var ids = item.blockIds || [];
    if (!ids.length) return null;
    return ids[(ids.indexOf(current) + 1) % ids.length];
  }

  var WriteOnRepeats = {
    MAX_ITEMS: MAX_ITEMS,
    threshold: threshold,
    find: find,
    describe: describe,
    nextPlace: nextPlace
  };

  root.WriteOnRepeats = WriteOnRepeats;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnRepeats;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
