/*
 * Write_On positioning card
 * Thinking and strategy (issue #147, slice TS3, option M1; docs/adr/0021): one card for the
 * business, not the draft: who you serve, the problem you solve, what you do differently, three
 * proof points, and the words you use and avoid. Kept on the device as the setting `positioning`,
 * a list of { kind, text } (so it syncs with a signed-in author's account as the shelves do,
 * src/shelf-sync.js, an entry known by its kind and text). A new brief can start from it (only its
 * blank fields are filled); a draft with the checks on that uses a word the card avoids, or drifts
 * from it (uses none of its words and doesn't name who it serves), gets a quiet question. Nothing
 * is rewritten. Pure: src/app.js draws the card and stores what the author keeps.
 *
 * Read through the laws (issue #166, ML2, options L4 and L7; docs/adr/0027): the same list also
 * holds the word you want to own, the field you could be first in, the rung you're on now, what
 * you've given up, the words rivals hold, and the reader's ladders, each a { kind: 'ladder', text:
 * the field, rungs: the rivals' names top first, one a line, you: your rung, 0 the top }.
 */
(function (root) {
  'use strict';

  var Words = root.WriteOnWords || (typeof require === 'function' ? require('./words.js') : null);
  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

  var MAX_TEXT = 400;
  var MAX_WORD = 60;
  var MAX_WORDS = 20;
  var MAX_PROOFS = 3;
  var MAX_LADDERS = 5;
  var MAX_RIVALS = 7;

  /** The kinds of entry, and how many of each a card keeps. */
  var KINDS = {
    who: 1, problem: 1, different: 1, proof: MAX_PROOFS, use: MAX_WORDS, avoid: MAX_WORDS,
    word: 1, firstIn: 1, rung: 1, givenUp: 1, rivalWord: MAX_WORDS, ladder: MAX_LADDERS
  };
  var ORDER = ['who', 'problem', 'different', 'proof', 'use', 'avoid', 'word', 'firstIn', 'rung', 'givenUp', 'rivalWord', 'ladder'];
  /** The kinds that hold a word or short phrase, not a sentence. */
  var SHORT = { use: true, avoid: true, word: true, rivalWord: true, ladder: true };

  /** The fewest words a piece needs before it is asked whether it has drifted from the card. */
  var DRIFT_WORDS = 40;

  function clip(value, max) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
  }

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /** A ladder's rivals' names, top first: each once whatever its case, seven at most. */
  function rivalsOf(value) {
    var seen = {};
    return (Array.isArray(value) ? value : []).map(function (n) { return clip(n, MAX_WORD); }).filter(function (n) {
      var key = n.toLowerCase();
      if (!n || seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, MAX_RIVALS);
  }

  /** Your rung on a ladder of `rivals` names: a whole number from 0 (the top) to below them all. */
  function rungOf(value, rivals) {
    return Number.isInteger(value) ? Math.min(Math.max(value, 0), rivals.length) : 0;
  }

  function ladderEntry(text, item) {
    var rivals = rivalsOf(typeof item.rungs === 'string' ? item.rungs.split('\n') : []);
    return { kind: 'ladder', text: text, rungs: rivals.join('\n'), you: rungOf(item.you, rivals) };
  }

  function entryOf(item) {
    if (!isRecord(item) || !has(KINDS, item.kind)) return null;
    var text = clip(item.text, SHORT[item.kind] ? MAX_WORD : MAX_TEXT);
    if (!text) return null;
    return item.kind === 'ladder' ? ladderEntry(text, item) : { kind: item.kind, text: text };
  }

  /** An entry is known by its kind and text: a word may be both used and avoided. */
  function keyOf(entry) {
    return String((entry && entry.kind) || '') + '\n' + String((entry && entry.text) || '').toLowerCase();
  }

  /** The place an entry takes on the card: its own, or for the kinds that hold one answer that kind's. */
  function placeOf(entry) {
    return KINDS[entry.kind] === 1 ? entry.kind : keyOf(entry);
  }

  /** The card as stored, tidied: known kinds, each entry once by its kind and text, each kind to its most. */
  function list(value) {
    var seen = {};
    var counts = {};
    var out = [];
    (Array.isArray(value) ? value : []).forEach(function (item) {
      var e = entryOf(item);
      if (!e) return;
      var key = keyOf(e);
      var n = counts[e.kind] || 0;
      if (seen[key] || n >= KINDS[e.kind]) return;
      seen[key] = true;
      counts[e.kind] = n + 1;
      out.push(e);
    });
    return out;
  }

  function texts(stored, kind) {
    return stored.filter(function (e) { return e.kind === kind; }).map(function (e) { return e.text; });
  }

  /** A stored ladder as the card shows it: { field, rivals (top first), you }. */
  function ladderOf(e) {
    return { field: e.text, rivals: e.rungs ? e.rungs.split('\n') : [], you: e.you };
  }

  var SINGLE = ['who', 'problem', 'different', 'word', 'firstIn', 'rung', 'givenUp'];

  /**
   * The card for the form: { who, problem, different, proofs, use, avoid, word, firstIn, rung,
   * givenUp, rivalWords, ladders }, each ladder { field, rivals, you }.
   */
  function card(value) {
    var stored = list(value);
    var out = {};
    SINGLE.forEach(function (kind) { out[kind] = texts(stored, kind)[0] || ''; });
    out.proofs = texts(stored, 'proof');
    out.use = texts(stored, 'use');
    out.avoid = texts(stored, 'avoid');
    out.rivalWords = texts(stored, 'rivalWord');
    out.ladders = stored.filter(function (e) { return e.kind === 'ladder'; }).map(ladderOf);
    return out;
  }

  function many(value) {
    return Array.isArray(value) ? value : [];
  }

  /** A card's ladder ({ field, rivals, you }) as its stored entry. */
  function toEntry(l) {
    var ladder = isRecord(l) ? l : {};
    return { kind: 'ladder', text: ladder.field, rungs: many(ladder.rivals).join('\n'), you: ladder.you };
  }

  function textEntries(kind, values) {
    return values.map(function (text) { return { kind: kind, text: text }; });
  }

  /** The form's card as the stored list, blanks left out. */
  function fromCard(value) {
    var c = isRecord(value) ? value : {};
    var plural = { proof: c.proofs, use: c.use, avoid: c.avoid, rivalWord: c.rivalWords };
    var out = [];
    ORDER.forEach(function (kind) {
      if (kind === 'ladder') out = out.concat(many(c.ladders).map(toEntry));
      else out = out.concat(textEntries(kind, SINGLE.indexOf(kind) !== -1 ? [c[kind]] : many(plural[kind])));
    });
    return list(out);
  }

  /** The stored list with its ladders replaced by `ladders` (the card's { field, rivals, you }). */
  function withLadders(value, ladders) {
    var kept = list(value).filter(function (e) { return e.kind !== 'ladder'; });
    return list(kept.concat(many(ladders).map(toEntry)));
  }

  /** Words typed with commas or semicolons between them, one each. */
  function words(value) {
    return String(value || '').split(/[,;]/).map(function (w) { return clip(w, MAX_WORD); }).filter(Boolean);
  }

  function isEmpty(value) {
    return list(value).length === 0;
  }

  /** The brief's blank fields filled from the card: who (as the reader in your words), the problem, the difference, the proof. */
  function briefFrom(value, brief) {
    var c = card(value);
    var out = Object.assign({}, brief || {});
    function fill(field, text) {
      if (text && !out[field]) out[field] = text;
    }
    if (c.who && !out.audience && !out.audienceOwn) {
      out.audience = 'own';
      out.audienceOwn = c.who;
    }
    fill('problem', c.problem);
    fill('oneThing', c.different);
    fill('proof', c.proofs.join('; '));
    return out;
  }

  function avoidFound(paragraphs, avoid) {
    var out = [];
    paragraphs.forEach(function (p) {
      avoid.forEach(function (word) {
        var m = Phrase.wordPattern(word, { flags: 'iu' }).exec(p.text);
        if (!m) return;
        out.push({
          kind: 'positioning', blockId: p.id, index: m.index, words: m[0],
          question: 'Your positioning card says to avoid “' + word.toLowerCase() + '”. What would you say instead, in words you do use?'
        });
      });
    });
    return out;
  }

  function wordCount(text) {
    return Words.countWords(Words.plainText(text));
  }

  function drift(paragraphs, c) {
    if (!c.use.length) return [];
    var all = paragraphs.map(function (p) { return p.text; }).join('\n');
    if (wordCount(all) < DRIFT_WORDS) return [];
    var said = c.use.concat(c.who ? [c.who] : []).some(function (w) { return Phrase.wordPattern(w, { flags: 'iu' }).test(all); });
    if (said) return [];
    return [{
      kind: 'positioning', blockId: paragraphs[0].id, index: 0, words: '',
      question: 'Nothing here uses your positioning card’s words (' + c.use.join(', ') + ') or says who you serve. ' +
        'Has it drifted from what you do differently, or is it for someone else?'
    }];
  }

  /**
   * The questions for paragraphs ({ id, text }, headings left out) against the card: each word it
   * avoids, once a paragraph, at its place; and, for a piece of 40 words or more that uses none of
   * its words and doesn't name who it serves, one at the first paragraph. Each { kind:
   * 'positioning', blockId, index, words, question }.
   */
  function check(paragraphs, value) {
    var c = card(value);
    var list = (paragraphs || []).filter(function (p) { return p && /\S/.test(p.text); });
    if (!list.length) return [];
    return avoidFound(list, c.avoid).concat(drift(list, c));
  }

  var WriteOnPositioning = {
    KINDS: ORDER,
    MAX_PROOFS: MAX_PROOFS,
    MAX_LADDERS: MAX_LADDERS,
    MAX_RIVALS: MAX_RIVALS,
    keyOf: keyOf,
    placeOf: placeOf,
    list: list,
    withLadders: withLadders,
    card: card,
    fromCard: fromCard,
    words: words,
    isEmpty: isEmpty,
    briefFrom: briefFrom,
    check: check
  };

  root.WriteOnPositioning = WriteOnPositioning;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPositioning;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
