/*
 * Write_On shelves: the proof shelf, customer words and the swipe file
 * Clear writing and marketing (issue #42, slice CM10). Three small stores the author keeps on the
 * device, as settings (writeon_settings_v1), sent nowhere but the author's own account when signed
 * in on the hosted app (CM12, src/shelf-sync.js; the owner's "Storage" decision):
 *   proofShelf:    [{ kind: 'result' | 'certification' | 'testimonial', text, source }]
 *   customerWords: ['the reader's own phrase', ...]
 *   swipeFile:     [{ text, note }]
 * The proof is offered on a claim's card (CM2), the reader's words on a feature's card (CM3), and
 * pasted notes give the phrases that recur in them, counted here, offline. Pure: src/app.js draws
 * the shelves and stores what the author keeps.
 */
(function (root) {
  'use strict';

  var MAX_ENTRIES = 100;
  var MAX_TEXT = 400;
  var MAX_SOURCE = 120;
  var MAX_OFFERED = 3;
  var MAX_PHRASES = 12;
  var MAX_PHRASE_WORDS = 5;

  var PROOF_KINDS = [
    { id: 'result', label: 'Measured result' },
    { id: 'certification', label: 'Certification' },
    { id: 'testimonial', label: 'Testimonial' }
  ];

  /** Small words: a phrase neither starts nor ends with one, and none is made of them alone. */
  var SMALL = {};
  ('a an and are as at be but by do for from had has have he her his i if in is it its me my no ' +
    'not of on or our she so than that the their them then there they this to too us was we were ' +
    'what when which who will with you your').split(' ').forEach(function (w) { SMALL[w] = true; });

  function clip(value, max) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
  }

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /** An entry's identity, for the shelves and the problem log: its text, whatever its case (a word is its own text). */
  function keyOf(entry) {
    return String(typeof entry === 'string' ? entry : (entry && entry.text) || '').toLowerCase();
  }

  /** The list's entries made by `make` (null drops one), once each by `key`, `max` at most. */
  function keptList(value, make, key, max) {
    var seen = {};
    var out = [];
    (Array.isArray(value) ? value : []).forEach(function (item) {
      var entry = make(item);
      if (!entry || out.length >= max) return;
      var k = key(entry);
      if (seen[k]) return;
      seen[k] = true;
      out.push(entry);
    });
    return out;
  }

  function kept(value, make) {
    return keptList(value, make, keyOf, MAX_ENTRIES);
  }

  function kindOf(id) {
    return PROOF_KINDS.some(function (k) { return k.id === id; }) ? id : 'testimonial';
  }

  function kindLabel(id) {
    var kind = kindOf(id);
    return PROOF_KINDS.filter(function (k) { return k.id === kind; })[0].label;
  }

  function proofEntry(item) {
    if (!isRecord(item)) return null;
    var text = clip(item.text, MAX_TEXT);
    return text ? { kind: kindOf(item.kind), text: text, source: clip(item.source, MAX_SOURCE) } : null;
  }

  function swipeEntry(item) {
    var record = isRecord(item) ? item : { text: item };
    var text = clip(record.text, MAX_TEXT);
    return text ? { text: text, note: clip(record.note, MAX_SOURCE) } : null;
  }

  function phraseEntry(item) {
    return clip(item, MAX_TEXT) || null;
  }

  function proofShelf(value) { return kept(value, proofEntry); }
  function customerWords(value) { return kept(value, phraseEntry); }
  function swipeFile(value) { return kept(value, swipeEntry); }

  /** A copy of the list with `entry` in place of the one at `index`, or at the top for a new one. */
  function withEntry(list, index, entry) {
    var out = Array.isArray(list) ? list.slice() : [];
    if (index >= 0 && index < out.length) out[index] = entry;
    else out.unshift(entry);
    return out;
  }

  function withoutEntry(list, index) {
    return (Array.isArray(list) ? list : []).filter(function (_, i) { return i !== index; });
  }

  /** The words of a text, lower case, in order. */
  function words(text) {
    return String(text || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
  }

  function contentWords(text) {
    var set = {};
    words(text).forEach(function (w) { if (!SMALL[w]) set[w] = true; });
    return set;
  }

  /** Each item's index and how many of `wanted`'s words its text shares, best first, else in order. */
  function ranked(texts, wanted) {
    var want = contentWords(wanted);
    return texts.map(function (text, index) {
      var score = Object.keys(contentWords(text)).filter(function (w) { return want[w]; }).length;
      return { index: index, score: score };
    }).sort(function (a, b) { return b.score - a.score || a.index - b.index; });
  }

  /** The proof to offer for a claim: three entries at most, those sharing its words first, with their index. */
  function proofFor(shelf, claim) {
    var list = proofShelf(shelf);
    return ranked(list.map(function (e) { return e.text; }), claim).slice(0, MAX_OFFERED).map(function (r) {
      var e = list[r.index];
      return { index: r.index, kind: e.kind, text: e.text, source: e.source };
    });
  }

  /** The reader's words to offer beside a feature: the brief's problem first, then those sharing its words. */
  function wordsFor(kept, feature, problem) {
    var first = clip(problem, MAX_TEXT);
    var list = customerWords(kept).filter(function (w) { return w.toLowerCase() !== first.toLowerCase(); });
    var offered = ranked(list, feature).map(function (r) { return list[r.index]; });
    return (first ? [first] : []).concat(offered).slice(0, MAX_OFFERED);
  }

  function isPhrase(gram) {
    return !SMALL[gram[0]] && !SMALL[gram[gram.length - 1]];
  }

  /** Every phrase of two to five words within one sentence of the notes, counted, with where first seen. */
  function countPhrases(notes) {
    var counts = {};
    var order = 0;
    notes.split(/[.!?;:,\n]+/).forEach(function (sentence) {
      var ws = words(sentence);
      for (var i = 0; i < ws.length; i += 1) {
        for (var n = 2; n <= MAX_PHRASE_WORDS && i + n <= ws.length; n += 1) {
          var gram = ws.slice(i, i + n);
          if (!isPhrase(gram)) continue;
          var key = gram.join(' ');
          if (!counts[key]) counts[key] = { phrase: key, count: 0, size: n, at: order += 1 };
          counts[key].count += 1;
        }
      }
    });
    return Object.keys(counts).map(function (k) { return counts[k]; });
  }

  /** Whether a longer phrase found as often holds this one. */
  function heldByLonger(item, all) {
    return all.some(function (other) {
      return other.size > item.size && other.count === item.count && (' ' + other.phrase + ' ').indexOf(' ' + item.phrase + ' ') !== -1;
    });
  }

  /** The phrases that recur in pasted notes, the most often first, then the longest: twelve at most. */
  function recurring(notes) {
    if (typeof notes !== 'string') return [];
    var all = countPhrases(notes).filter(function (p) { return p.count > 1; });
    return all.filter(function (p) { return !heldByLonger(p, all); })
      .sort(function (a, b) { return b.count - a.count || b.size - a.size || a.at - b.at; })
      .slice(0, MAX_PHRASES)
      .map(function (p) { return { phrase: p.phrase, count: p.count }; });
  }

  var api = {
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_TEXT: MAX_TEXT,
    MAX_SOURCE: MAX_SOURCE,
    PROOF_KINDS: PROOF_KINDS,
    kindLabel: kindLabel,
    keyOf: keyOf,
    keptList: keptList,
    proofShelf: proofShelf,
    customerWords: customerWords,
    swipeFile: swipeFile,
    withEntry: withEntry,
    withoutEntry: withoutEntry,
    proofFor: proofFor,
    wordsFor: wordsFor,
    recurring: recurring
  };

  root.WriteOnShelves = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
