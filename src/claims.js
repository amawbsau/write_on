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
 * Things to verify (writing help item 11, issue #22, WH11): every number, date, name, quotation
 * and absolute in the draft, each listed once with the paragraphs it is in and a tick for
 * "checked", kept in the same record as the claims ticked as backed. Rules only, offline.
 *
 * Pure: src/app.js reads the draft and draws the cards and the list.
 */
(function (root) {
  'use strict';

  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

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
    '£\\s?\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\s?(?:million|billion|bn|k|m)\\b)?' +
    '|\\b\\d+(?:,\\d{3})*(?:\\.\\d+)?\\s?(?:%|per\\s?cent\\b|percent\\b' +
    '|kWh\\/m[²2]\\.?a\\b|kWh\\/m[²2]\\/y(?:ea)?r\\b|kWh\\b|MWh\\b|W\\/m[²2]K\\b|W\\/mK\\b' +
    '|ACH\\b|ach\\b|air changes\\b|m[³3]\\/h\\b|t\\s?CO2e?\\b|kg\\s?CO2e?(?:\\/m[²2])?|tonnes?\\b|°C|times\\b)', 'g');

  /** Words that say where a figure in the same sentence comes from. */
  var SOURCED = /\b(?:measured|tested|tests?|testing|monitored|monitoring|metered|modelled|modeled|PHPP|SAP|according to|sources?|survey|study|studies|report|data|certificate|verified|audited|EPC|calculated|predicted)\b|\[\d+\]|\(\d{4}\)/i;

  var folded = Phrase.fold;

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
    var w = folded(words).slice(0, MAX_LENGTH);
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


  /* --------------------------------------------------------------------------
   * Things to verify (writing help item 11)
   * ------------------------------------------------------------------------*/

  /** The kinds of thing to verify, in the order the list explains them, with their labels. */
  var VERIFY_KINDS = { number: 'Number', date: 'Date', name: 'Name', quotation: 'Quotation', absolute: 'Absolute' };

  var MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December|' +
    'Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?';
  var DAY = '\\d{1,2}(?:st|nd|rd|th)?';
  var YEAR = '(?:1\\d{3}|20\\d{2})';

  /** A date: day month (year), month day (year), month year, or written in figures. */
  var DATE = new RegExp('\\b(?:' + DAY + '\\s+' + MONTH + '(?:,?\\s+' + YEAR + ')?(?![\\w])' +
    '|' + MONTH + '\\s+' + DAY + '(?:,?\\s+' + YEAR + ')?\\b' +
    '|' + MONTH + '\\s+' + YEAR + '\\b' +
    '|\\d{4}-\\d{2}-\\d{2}\\b|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}\\b)', 'g');

  /** A year or a decade after a word that says it is one: the year is group 1. */
  var YEAR_AFTER = new RegExp('\\b(?:in|since|by|from|until|till|before|after|during|the)\\s+(' + YEAR + 's?)\\b', 'gi');

  /** A number: money, or a figure with a scale ("3.5 million"). A single figure alone is not asked. */
  var NUMBER = /[£$€]\s?\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:k|m|bn|million|billion|thousand)\b)?|\b\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:million|billion|thousand)\b)?/g;

  /** A run of capitalised words, with "of", "the" and the like between them; "I" is no name. */
  var NAME_WORD = '(?!I(?:[’\'](?:m|ll|d|ve|re))?\\b)[A-Z][A-Za-z’\'-]*';
  var NAME = new RegExp(NAME_WORD + '(?:\\s+(?:(?:of|the|de|van|von|da|du|del|der|den|la|le|ap|ab|al|di)\\s+)?' + NAME_WORD + ')*', 'g');

  var MONTH_ALONE = new RegExp('^' + MONTH + '$|^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$');

  function item(kind, para, index, words) {
    return { kind: kind, blockId: para.id, index: index, words: words };
  }

  function matchesOf(re, text, kind, para) {
    var out = [];
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) out.push(item(kind, para, m.index, m[0]));
    return out;
  }

  function datesIn(para, text) {
    var out = matchesOf(DATE, text, 'date', para);
    var m;
    YEAR_AFTER.lastIndex = 0;
    while ((m = YEAR_AFTER.exec(text)) !== null) out.push(item('date', para, m.index + m[0].length - m[1].length, m[1]));
    return out;
  }

  function numbersIn(para, text) {
    var units = figures(text).map(function (f) { return item('number', para, f.index, f.words); });
    var plain = matchesOf(NUMBER, text, 'number', para).filter(function (n) { return /\d\D*\d|[£$€]|\D$/.test(n.words); });
    return units.concat(plain);
  }

  /** Whether index starts a sentence: nothing before it but opening marks, or a stop or a colon. */
  function startsSentence(text, index) {
    var before = text.slice(0, index).replace(/[\s“‘"'([*_|•–—-]+$/, '');
    return before === '' || /[.!?:]$/.test(before);
  }

  /** A run of capitals as a name: its first word dropped when it starts a sentence as an everyday word. */
  function nameFrom(para, text, m, isWord) {
    var words = m[0].replace(/[’'](?:s)?$/, '');
    var first = words.split(/\s+/)[0];
    var index = m.index;
    if (startsSentence(text, index) && isWord(first.toLowerCase())) {
      var rest = words.slice(first.length).replace(/^\s+(?:(?:of|the|de|van|von|da|du|del|der|den|la|le|ap|ab|al|di)\s+)?/, '');
      index += words.length - rest.length;
      words = rest;
    }
    if (words.length < 2 || MONTH_ALONE.test(words)) return null;
    return item('name', para, index, words);
  }

  function namesIn(para, text, isWord) {
    var out = [];
    var m;
    NAME.lastIndex = 0;
    while ((m = NAME.exec(text)) !== null) {
      var name = nameFrom(para, text, m, isWord);
      if (name) out.push(name);
    }
    return out;
  }

  function absolutesIn(para, text) {
    return PhraseLists.find([{ id: para.id, text: text }], { lists: [BY_ID.absolute] }).map(function (p) {
      return item('absolute', para, p.index, p.words);
    });
  }

  function quotationsIn(para, ranges) {
    return ranges.map(function (r) { return item('quotation', para, r[0], para.text.slice(r[0], r[1])); });
  }

  /** Earlier kinds win where two overlap: a date's figures are no number, a date's month no name. */
  function withoutOverlaps(found) {
    var kept = [];
    found.forEach(function (f) {
      if (!overlapsAny(f, kept)) kept.push(f);
    });
    return kept;
  }

  function verifyIn(para, opts) {
    var raw = String(para.text);
    var text = opts.unquote(raw);
    var p = { id: para.id, text: raw };
    var found = withoutOverlaps(quotationsIn(p, opts.quotedRanges(raw)).concat(datesIn(p, text),
      numbersIn(p, text), absolutesIn(p, text), namesIn(p, text, opts.isWord)));
    return found.sort(function (a, b) { return a.index - b.index; });
  }

  function addPlace(byKey, out, f) {
    var key = f.kind + ':' + folded(f.words);
    var known = byKey[key];
    if (!known) {
      known = byKey[key] = { key: key, kind: f.kind, words: f.words, blockId: f.blockId, blockIds: [], count: 0 };
      out.push(known);
    }
    known.count += 1;
    if (known.blockIds.indexOf(f.blockId) === -1) known.blockIds.push(f.blockId);
  }

  /**
   * The things to verify in paragraphs ({ id, text }, plain text, in the page's order), each once:
   * { key, kind (a VERIFY_KINDS key), words (as first written), blockId (the first paragraph),
   * blockIds, count }. options: unquote, quotedRanges (style guides' functions; without them
   * nothing is quoted) and isWord (whether a lower-case word is an everyday one; without it, any).
   */
  function toVerify(paragraphs, options) {
    var o = options || {};
    var opts = {
      unquote: o.unquote || function (t) { return t; },
      quotedRanges: o.quotedRanges || function () { return []; },
      isWord: o.isWord || function () { return true; }
    };
    var byKey = {};
    var out = [];
    (paragraphs || []).forEach(function (para) {
      verifyIn(para, opts).forEach(function (f) { addPlace(byKey, out, f); });
    });
    return out;
  }

  /** The things to verify, each ticked when the draft keeps its words as backed, with the count ticked. */
  function verifyList(items, backedList) {
    var done = {};
    backed(backedList).forEach(function (w) { done[w] = true; });
    var list = items.map(function (i) {
      return Object.assign({}, i, { checked: Boolean(done[folded(i.words).slice(0, MAX_LENGTH)]) });
    });
    var checked = list.filter(function (i) { return i.checked; }).length;
    return { items: list, checked: checked, total: list.length };
  }

  function verifySummary(list) {
    if (!list.total) return 'Nothing to verify in this draft: no numbers, dates, names, quotations or absolutes.';
    return list.checked + ' of ' + list.total + ' checked';
  }

  /** Who or what vouches for a claim: a customer named or quoted, a measured result, a certificate or an award. */
  var PROOF = [
    /\b(?:clients?|customers?|testimonials?|reviews?|Mr|Mrs|Ms|Miss|Dr)\b/i,
    /\b(?:measured|tested|air test|blower[- ]door|monitored|metered|recorded|results?)\b/i,
    /\b(?:certified|certification|certificate|accredited|accreditation|awards?|awarded|Passivhaus Institute?|PHI|BREEAM|EnerPHit|RIBA|AECB|CEPH|TrustMark|MCS)\b/i,
    /[“"][^”"]{12,}[”"]/
  ];

  /**
   * Whether a paragraph names a customer, a measured result or a certification (issue #42, CM13,
   * after Cialdini's social proof): a claim without one has its card ask who else says so.
   */
  function namesProof(text) {
    return PROOF.some(function (re) { return re.test(String(text)); });
  }

  var SOCIAL_PROOF = 'Who else says so? Name a client, a measured result or a certificate: readers believe ' +
    'people like them more than they believe you (Cialdini, social proof).';

  /** What a claim's card asks of its paragraph (CM13): '' for one that names who vouches for it. */
  function socialProofNote(text) {
    return namesProof(text) ? '' : SOCIAL_PROOF;
  }

  var WriteOnClaims = {
    namesProof: namesProof,
    socialProofNote: socialProofNote,
    LISTS: LISTS,
    GREEN_NOTE: GREEN_NOTE,
    MAX_LENGTH: MAX_LENGTH,
    MAX_BACKED: MAX_BACKED,
    find: find,
    figures: figures,
    backed: backed,
    withBacked: withBacked,
    withoutBacked: withoutBacked,
    VERIFY_KINDS: VERIFY_KINDS,
    toVerify: toVerify,
    verifyList: verifyList,
    verifySummary: verifySummary
  };

  root.WriteOnClaims = WriteOnClaims;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnClaims;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
