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
 */
(function (root) {
  'use strict';

  var MAX_TEXT = 400;
  var MAX_WORD = 60;
  var MAX_WORDS = 20;
  var MAX_PROOFS = 3;

  /** The kinds of entry, and how many of each a card keeps. */
  var KINDS = { who: 1, problem: 1, different: 1, proof: MAX_PROOFS, use: MAX_WORDS, avoid: MAX_WORDS };
  var ORDER = ['who', 'problem', 'different', 'proof', 'use', 'avoid'];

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

  function entryOf(item) {
    if (!isRecord(item) || !has(KINDS, item.kind)) return null;
    var text = clip(item.text, KINDS[item.kind] === MAX_WORDS ? MAX_WORD : MAX_TEXT);
    return text ? { kind: item.kind, text: text } : null;
  }

  /** The card as stored, tidied: known kinds, each entry once by its kind and text, each kind to its most. */
  function list(value) {
    var seen = {};
    var counts = {};
    var out = [];
    (Array.isArray(value) ? value : []).forEach(function (item) {
      var e = entryOf(item);
      if (!e) return;
      var key = e.kind + '\n' + e.text.toLowerCase();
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

  /** The card for the form: { who, problem, different, proofs, use, avoid }. */
  function card(value) {
    var stored = list(value);
    return {
      who: texts(stored, 'who')[0] || '',
      problem: texts(stored, 'problem')[0] || '',
      different: texts(stored, 'different')[0] || '',
      proofs: texts(stored, 'proof'),
      use: texts(stored, 'use'),
      avoid: texts(stored, 'avoid')
    };
  }

  function many(value) {
    return Array.isArray(value) ? value : [];
  }

  /** The form's card as the stored list, blanks left out. */
  function fromCard(value) {
    var c = isRecord(value) ? value : {};
    var parts = { who: [c.who], problem: [c.problem], different: [c.different], proof: many(c.proofs), use: many(c.use), avoid: many(c.avoid) };
    var out = [];
    ORDER.forEach(function (kind) {
      parts[kind].forEach(function (text) { out.push({ kind: kind, text: text }); });
    });
    return list(out);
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

  function escape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** A word or phrase as a whole-word pattern, whatever its case. */
  function pattern(word) {
    return new RegExp('(?:^|[^\\p{L}\\p{N}])(' + escape(word) + ')(?![\\p{L}\\p{N}])', 'iu');
  }

  function avoidFound(paragraphs, avoid) {
    var out = [];
    paragraphs.forEach(function (p) {
      avoid.forEach(function (word) {
        var m = pattern(word).exec(p.text);
        if (!m) return;
        out.push({
          kind: 'positioning', blockId: p.id, index: m.index + m[0].length - m[1].length, words: m[1],
          question: 'Your positioning card says to avoid “' + word.toLowerCase() + '”. What would you say instead, in words you do use?'
        });
      });
    });
    return out;
  }

  function wordCount(text) {
    return (text.match(/\S+/g) || []).length;
  }

  function drift(paragraphs, c) {
    if (!c.use.length) return [];
    var all = paragraphs.map(function (p) { return p.text; }).join('\n');
    if (wordCount(all) < DRIFT_WORDS) return [];
    var said = c.use.concat(c.who ? [c.who] : []).some(function (w) { return pattern(w).test(all); });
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
    list: list,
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
