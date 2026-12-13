/*
 * Write_On claims (clear writing and marketing, slice CM2, issue #42)
 * Claims that need proof: superlatives and absolutes ("the best", "the only", "guaranteed"),
 * figures with no source in their sentence ("0.3 ACH", "90%", "£1,200") and green claims
 * (environmental ones such as "zero carbon" or "no heating bills", and certification ones such
 * as "Passivhaus certified"). Each is asked as a question at the words; a green claim's card also
 * carries one line naming the CMA's Green Claims Code and ASA practice. The phrase lists' matcher
 * (WriteOnPhraseLists.find) does the matching, with this module's lists in its shape.
 *
 * A claim the author ticks as backed is asked no more in that draft: the draft keeps the ticked
 * claims' words in its own record (doc.meta.backedClaims), only those ticked, absent when none.
 * Pure: src/app.js reads the draft and draws the cards.
 */
(function (root) {
  'use strict';

  var PhraseLists = root.WriteOnPhraseLists || (typeof require === 'function' ? require('./phrase-lists.js') : null);

  var MAX_LENGTH = 80;
  var MAX_BACKED = 200;

  /** One line on the cards of green claims: our own words, with no link out of the page. */
  var GREEN_NOTE = 'The CMA’s Green Claims Code and ASA practice expect a green claim to be specific, ' +
    'true over the whole life where that matters, and backed by evidence you could show.';

  function quote(words) {
    return '“' + words + '”';
  }

  var LISTS = [
    {
      id: 'absolute', label: 'Superlatives and absolutes', green: false,
      ask: function (w) { return quote(w) + ': by what measure, against whom, and can you show it?'; },
      entries: [{
        source: 'write-on',
        phrases: 'the best|the very best|best-in-class|best in class|the finest|the only|the only one|first ever|' +
          'unique|unbeatable|unrivalled|unrivaled|unmatched|unbeaten|unparalleled|world-class|world class|' +
          'world-leading|world leading|market-leading|market leading|industry-leading|industry leading|' +
          'number one|guaranteed|guarantee|guarantees|always|never fails|perfect|perfectly|flawless|' +
          'risk-free|risk free|no risk|zero risk|maintenance-free|maintenance free|future-proof|future proof|' +
          'the lowest|the cheapest|the highest|most efficient|most comfortable|most sustainable|ultimate|proven'
      }]
    },
    {
      id: 'green', label: 'Environmental claims', green: true,
      ask: function (w) {
        return quote(w) + ': measured, modelled (in PHPP, say) or hoped for? ' +
          'Does it count the whole life: materials and building as well as running?';
      },
      entries: [{
        source: 'write-on',
        phrases: 'zero carbon|zero-carbon|net zero|net-zero|net zero carbon|net-zero carbon|carbon neutral|' +
          'carbon-neutral|carbon negative|carbon-negative|carbon positive|climate positive|climate neutral|' +
          'climate-neutral|carbon free|carbon-free|zero emissions|zero-emissions|zero emission|zero-emission|' +
          'low carbon|low-carbon|eco|eco-friendly|eco friendly|environmentally friendly|planet-friendly|' +
          'kind to the planet|green|greener|greenest|sustainable|sustainably|no heating bills|no energy bills|' +
          'zero bills|zero energy bills|energy-free|energy free|zero energy|zero-energy|fossil-free|fossil free|' +
          '100% renewable|carbon offset|offsetting|non-toxic'
      }]
    },
    {
      id: 'certified', label: 'Certification claims', green: true,
      ask: function (w) {
        return quote(w) + ': certified, by whom and for which building? Or designed to the standard but not certified?';
      },
      entries: [{
        source: 'write-on',
        phrases: 'passivhaus certified|passivhaus-certified|certified passivhaus|passive house certified|' +
          'passive house-certified|certified passive house|passivhaus standard|passivhaus quality|' +
          'passivhaus principles|built to passivhaus|designed to passivhaus|enerphit certified|' +
          'certified enerphit|enerphit standard|aecb standard'
      }]
    }
  ];

  /** "green" the colour or the thing: a green roof, wall or space is not a claim. */
  var LITERAL_GREEN = /^green\s+(?:roofs?|walls?|spaces?|belt|field|lane|light|oak|paint)\b/i;

  /** A figure: a sum of money, or a number with a unit (a share, energy, heat loss, air, carbon, heat). */
  var FIGURE = new RegExp(
    '£\\s?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:k|m|bn|million|billion))?' +
    '|\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:%|per\\s?cent\\b|percent\\b' +
    '|kWh\\/m[²2]\\.?a\\b|kWh\\/m[²2]\\/y(?:ea)?r\\b|kWh\\b|MWh\\b|W\\/m[²2]K\\b|W\\/mK\\b' +
    '|ACH\\b|ach\\b|air changes\\b|m[³3]\\/h\\b|t\\s?CO2e?\\b|kg\\s?CO2e?(?:\\/m[²2])?|tonnes?\\b|°C|times\\b)', 'g');

  /** Words that say where a figure in the same sentence comes from. */
  var SOURCED = /\b(?:measured|tested|tests?|testing|monitored|monitoring|metered|modelled|modeled|PHPP|SAP|according to|sources?|survey|study|studies|report|data|certificate|verified|audited|EPC|calculated|predicted)\b|\[\d+\]|\(\d{4}\)/i;

  function folded(words) {
    return String(words).toLowerCase().replace(/’/g, '\'').replace(/\s+/g, ' ').trim();
  }

  /** The backed claims as stored: folded, unique, each cut to length, at most MAX_BACKED of them. */
  function backed(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (item) {
      if (typeof item !== 'string' && typeof item !== 'number') return;
      var w = folded(item).slice(0, MAX_LENGTH);
      if (w && out.indexOf(w) === -1 && out.length < MAX_BACKED) out.push(w);
    });
    return out;
  }

  function withBacked(list, words) {
    return backed(backed(list).concat([words]));
  }

  function withoutBacked(list, words) {
    var w = folded(words);
    return backed(list).filter(function (b) { return b !== w; });
  }

  /** The sentence of text around index: from after the last stop before it to the next stop. */
  function sentenceAt(text, index) {
    var start = 0;
    var re = /[.!?]+(?:\s+|$)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var end = m.index + m[0].length;
      if (end > index) return text.slice(start, end);
      start = end;
    }
    return text.slice(start);
  }

  function figuresIn(para, text) {
    var out = [];
    var m;
    FIGURE.lastIndex = 0;
    while ((m = FIGURE.exec(text)) !== null) {
      if (SOURCED.test(sentenceAt(text, m.index))) continue;
      out.push({
        kind: 'figure', green: false, blockId: para.id, index: m.index, words: m[0],
        question: quote(m[0]) + ': where is it from: measured, modelled (in PHPP, say) or hoped for? Say so beside it.'
      });
    }
    return out;
  }

  /** Every figure in text, sourced or not: { index, words }. Also read by src/marketing-checks.js (CM3). */
  function figures(text) {
    var out = [];
    var m;
    FIGURE.lastIndex = 0;
    while ((m = FIGURE.exec(String(text))) !== null) out.push({ index: m.index, words: m[0] });
    return out;
  }

  var BY_ID = {};
  LISTS.forEach(function (l) { BY_ID[l.id] = l; });

  function fromPhrase(p) {
    var list = BY_ID[p.list];
    var f = { kind: list.id, green: list.green, blockId: p.blockId, index: p.index, words: p.words, question: p.question };
    if (list.green) f.note = GREEN_NOTE;
    return f;
  }

  function isLiteral(p, text) {
    return p.list === 'green' && LITERAL_GREEN.test(text.slice(p.index));
  }

  function overlapsAny(f, others) {
    return others.some(function (o) { return f.index < o.index + o.words.length && o.index < f.index + f.words.length; });
  }

  function claimsIn(para, blank, done) {
    var text = blank(String(para.text));
    var phrases = PhraseLists.find([{ id: para.id, text: text }], { lists: LISTS })
      .filter(function (p) { return !isLiteral(p, text); })
      .map(fromPhrase);
    var figures = figuresIn(para, text).filter(function (f) { return !overlapsAny(f, phrases); });
    return phrases.concat(figures)
      .filter(function (f) { return !done[folded(f.words)]; })
      .sort(function (a, b) { return a.index - b.index; });
  }

  /**
   * The claims in paragraphs ({ id, text }, plain text, in the page's order). options: unquote, a
   * function that blanks quotations out of a paragraph's text; backed, the claims ticked as backed
   * in this draft, not asked again. Each claim: { kind ('absolute', 'green', 'certified' or
   * 'figure'), green, blockId, index, words (as written), question, and note on a green one }.
   */
  function find(paragraphs, options) {
    var opts = options || {};
    var blank = opts.unquote || function (t) { return t; };
    var done = {};
    backed(opts.backed).forEach(function (w) { done[w] = true; });
    var out = [];
    (paragraphs || []).forEach(function (para) {
      out = out.concat(claimsIn(para, blank, done));
    });
    return out;
  }

  var WriteOnClaims = {
    LISTS: LISTS,
    GREEN_NOTE: GREEN_NOTE,
    MAX_LENGTH: MAX_LENGTH,
    MAX_BACKED: MAX_BACKED,
    find: find,
    figures: figures,
    backed: backed,
    withBacked: withBacked,
    withoutBacked: withoutBacked
  };

  root.WriteOnClaims = WriteOnClaims;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnClaims;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
