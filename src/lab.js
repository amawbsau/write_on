/*
 * Write_On Lab: the offline prose checks (stream #187, core-split). One engine (ADR 0038):
 * analyzeLab runs every check the Lab makes, each finding of one kind with one name; a Lab guide
 * lens (LAB_LENSES) marks the page with the kinds it names. Pure: it reads a draft through
 * core.js's document model and returns findings.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var Words = sibling('WriteOnWords', './words.js');
  var Quotes = sibling('WriteOnQuotes', './quotes.js');
  var Phrase = sibling('WriteOnPhrasePattern', './phrase-pattern.js');
  var Articles = sibling('WriteOnArticles', './articles.js');
  var PhraseLists = sibling('WriteOnPhraseLists', './phrase-lists.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  /*
   * One Lab engine (stream #187, lab-engine; the owner's Q1): every check the Lab makes, each
   * finding of one kind with one name. The Lab shows them all; a Lab guide lens marks the page with
   * the kinds it names (LAB_LENSES), so analyzeLab with every lens on is the Lab.
   */

  /** A sentence worth a second look, and one to split. */
  var LONG_SENTENCE_WORDS = 25;
  var VERY_LONG_SENTENCE_WORDS = 35;

  var LAB_LENSES = [
    { id: 'grammar', label: 'Check grammar and typos', kinds: ['repeatedWord', 'article', 'spaceBeforePunctuation'] },
    { id: 'weak', label: 'Mark the weakest sentences', kinds: ['passive', 'expletive', 'adverb'] },
    { id: 'long', label: 'Mark sentences that run long', kinds: ['longSentence', 'veryLongSentence'] },
    { id: 'convoluted', label: 'Mark convoluted sentences', kinds: ['convoluted'] },
    { id: 'tone', label: "Mark words that don't fit the tone", kinds: ['overFormal'] },
    { id: 'filler', label: 'Mark hedges and filler', kinds: ['filler'] }
  ];

  /** What each kind is counted as in a report's counts. */
  var LAB_COUNTS = {
    repeatedWord: 'repeatedWords', article: 'articles', spaceBeforePunctuation: 'spacesBeforePunctuation',
    passive: 'passive', expletive: 'expletives', adverb: 'adverbs', longSentence: 'longSentences',
    veryLongSentence: 'veryLongSentences', convoluted: 'convoluted', overFormal: 'overFormal', filler: 'filler'
  };

  /** The one filler list (src/phrase-lists.js), longest phrases first. */
  var FILLER_PHRASES = PhraseLists.entries(PhraseLists.FILLER).map(function (e) { return e.phrase; });
  var FILLER_RE = Phrase.wordPattern(FILLER_PHRASES.slice().sort(function (a, b) { return b.length - a.length; }), { flags: 'giu' });

  /** The over-formal words, each with its plainer word (src/phrase-lists.js). */
  var PLAINER = {};
  PhraseLists.entries(PhraseLists.OVER_FORMAL).forEach(function (e) { PLAINER[e.phrase] = e.plainer[0]; });
  var OVER_FORMAL_RE = Phrase.wordPattern(Object.keys(PLAINER), { flags: 'giu' });

  /** A draft is plain-voiced, so an over-formal word stands out, while its words average under this many letters. */
  var PLAIN_VOICE_WORD_LENGTH = 6;
  /** A convoluted sentence: this many words or more, with many pauses, or many subordinate clauses in a draft of long words. */
  var CONVOLUTED_WORDS = 18;

  var NON_ADVERB_LY = {
    only: true,
    early: true,
    family: true,
    likely: true,
    friendly: true,
    daily: true,
    weekly: true,
    monthly: true,
    yearly: true,
    lively: true,
    lovely: true,
    lonely: true,
    reply: true,
    supply: true,
    apply: true,
    rely: true,
    fly: true,
    july: true,
    ally: true,
    rally: true,
    belly: true,
    jelly: true,
    fully: true,
    holy: true,
    ugly: true,
    silly: true,
    costly: true,
    timely: true,
    elderly: true,
    orderly: true,
    scholarly: true,
    manly: true,
    womanly: true,
    assembly: true,
    monopoly: true
  };

  /**
   * Adverbs a stronger verb can't replace (DR7, issue #21): the frequency adverbs. Only the -ly
   * ones can reach the check; the rest are listed so the rule reads as decided.
   */
  var FREQUENCY_ADVERBS = {
    usually: true, often: true, rarely: true, sometimes: true, always: true, never: true,
    frequently: true, occasionally: true
  };

  /** Whether text[index] starts a sentence: the block's start, or after . ! or ?, past any opening quote or bracket. */
  function opensSentence(text, index) {
    return /(^|[.!?]["'\u201d\u2019)\]]*\s)[\s"'\u201c\u2018([]*$/.test(text.slice(0, index));
  }

  /** Whether an -ly word is an adverb a stronger verb could do the work of. */
  function adverbToFlag(word, text, index) {
    var lower = word.toLowerCase();
    if (NON_ADVERB_LY[lower] || FILLER_PHRASES.indexOf(lower) !== -1) return false;
    return !FREQUENCY_ADVERBS[lower] && !opensSentence(text, index);
  }

  var PASSIVE_RE = /\b(am|is|are|was|were|be|been|being)\s+([a-z]+ed|written|made|built|done|seen|known|given|taken|shown|found|held|kept|left|meant|put|read|run|said|sent|set|spoken|spent|thought|told|understood|won|chosen|driven|eaten|fallen|forgotten|forgiven|frozen|gotten|hidden|ridden|risen|shaken|stolen|sworn|thrown|woken|worn)\b/gi;

  /** A finding of one kind: what it found (match) and what it says. */
  function labFinding(kind, severity, match, message, extra) {
    return Object.assign({ kind: kind, severity: severity, match: match, message: message }, extra);
  }

  /** The finds of re in a block, never inside a quotation, each made a finding by make(hit). */
  function unquotedFindings(re, block, make) {
    return Quotes.unquotedMatches(re, block.plain).map(make).filter(Boolean);
  }

  function repeatedWords(block) {
    return unquotedFindings(/\b([A-Za-z']+)\s+\1\b/gi, block, function (hit) {
      return labFinding('repeatedWord', 'warn', hit.text, 'Repeated word "' + hit.text + '".', { replacement: hit.groups[1] });
    });
  }

  /** "a" or "an" where the next word's sound wants the other (src/articles.js); a lone capital A is left alone. */
  function articleSlips(block) {
    var out = [];
    var re = /\b(a|an|A|An)\s+([A-Za-z0-9][A-Za-z0-9'-]*)/g;
    var m;
    while ((m = re.exec(block.plain)) !== null) {
      var want = Articles.articleFor(m[2]);
      if (m[1].charAt(0) === 'A') want = want.charAt(0).toUpperCase() + want.slice(1);
      if (want !== m[1] && !(m[1] === 'A' && m[2].length === 1)) {
        out.push(labFinding('article', 'warn', m[0], 'Article check: prefer "' + want + ' ' + m[2] + '".', { replacement: want + ' ' + m[2] }));
      }
    }
    return out;
  }

  function spacesBeforePunctuation(block) {
    var out = [];
    var re = /[A-Za-z0-9]\s+([,.;!?])(?=\s|$)/g;
    var m;
    while ((m = re.exec(block.plain)) !== null) {
      out.push(labFinding('spaceBeforePunctuation', 'info', m[0], 'Stray space before "' + m[1] + '".', { replacement: m[0].charAt(0) + m[1] }));
    }
    return out;
  }

  function passives(block) {
    return unquotedFindings(PASSIVE_RE, block, function (hit) {
      return labFinding('passive', 'info', hit.text, 'Passive construction "' + hit.text + '" — try an active verb.');
    });
  }

  var EXPLETIVE_RE = /^(?:There\s+(?:is|are|was|were)|It\s+(?:is|was)\s+(?:important|clear|obvious|worth|true))\b/i;

  function expletives(block) {
    return block.sentences.filter(function (sent) { return EXPLETIVE_RE.test(sent); }).map(function (sent) {
      return labFinding('expletive', 'info', sent, 'Weak expletive opener ("There is / It is") — lead with the real actor.');
    });
  }

  /** Heavy -ly adverbs: not filler (counted already), frequency or sentence-opening ones. */
  function adverbs(block) {
    return unquotedFindings(/\b([A-Za-z]{4,}ly)\b/gi, block, function (hit) {
      if (!adverbToFlag(hit.groups[1], block.plain, hit.index)) return null;
      return labFinding('adverb', 'info', hit.text, 'Adverb "' + hit.text + '" — check if a stronger verb works.');
    });
  }

  function longSentences(block) {
    return block.sentences.map(function (sent) {
      var wc = Core.countWords(sent);
      if (wc < LONG_SENTENCE_WORDS) return null;
      var very = wc >= VERY_LONG_SENTENCE_WORDS;
      return labFinding(very ? 'veryLongSentence' : 'longSentence', very ? 'high' : 'warn', sent,
        (very ? 'Very long' : 'Long') + ' sentence (' + wc + ' words) — test splitting into two breaths.', { wordCount: wc });
    }).filter(Boolean);
  }

  function convolutedSentences(block, page) {
    return block.sentences.map(function (sent) {
      var breaks = (sent.match(/[,;:]|\([^)]+\)|--|\u2014/g) || []).length;
      var subord = (sent.match(/\b(?:which|although|whereas|because|however|nevertheless|furthermore|moreover)\b/gi) || []).length;
      var tangled = breaks >= 3 || (subord >= 2 && page.averageWordLength >= 4.4);
      if (Core.countWords(sent) < CONVOLUTED_WORDS || !tangled) return null;
      return labFinding('convoluted', 'warn', sent, 'Convoluted clause chain (' + breaks + ' pauses / nested clauses) — untangle the core claim.');
    }).filter(Boolean);
  }

  function overFormalWords(block, page) {
    if (page.averageWordLength >= PLAIN_VOICE_WORD_LENGTH) return [];
    return unquotedFindings(OVER_FORMAL_RE, block, function (hit) {
      var plainer = PLAINER[hit.text.toLowerCase()];
      return labFinding('overFormal', 'info', hit.text, 'Over-formal word "' + hit.text + '" breaks plain voice — try "' + plainer + '".', { replacement: plainer });
    });
  }

  /*
   * "kind of" and "sort of" hedge ("it was kind of cold") or are a noun and its "of" ("every kind
   * of weather"): the focused-writing review's FW-12. They are the noun after a determiner (the
   * review's eight, and these, those, some, no, another, an, each, one, either, neither, such,
   * whatever, whichever), after a possessive (my, the writer's) and after the few adjectives that
   * come between ("the same kind of", "a different sort of"). After a, an, another, some, any, no,
   * every, what or which, one word more may come between ("a strange kind of quiet"): a noun there
   * is rare. After the, this or that it is not ("the plan kind of worked"), so there only the
   * listed adjectives count. "kind of you" is kindness. "all kinds of" was never on the list.
   */
  var KIND_OF_RE = /^(?:kind|sort) of$/i;
  var BEFORE_A_KIND = {};
  ('every what that this the a which any these those some no another an each one either neither such whatever whichever ' +
    'my your his her its our their ' +
    'same different other right wrong new special particular certain similar best worst only first last').split(' ')
    .forEach(function (w) { BEFORE_A_KIND[w] = true; });

  var A_WORD_THEN_A_KIND = /(?:^|[^\p{L}\p{N}])(?:a|an|another|some|any|no|every|what|which)\s+[\p{L}\p{N}'\u2019-]+\s+$/iu;

  /** The word that ends text, lower case, with a possessive read as one ("writer's" is "'s"). */
  function lastWord(text) {
    var m = /([\p{L}\p{N}]+)(['\u2019]s)?\s+$/u.exec(text);
    if (!m) return '';
    return m[2] ? '\'s' : m[1].toLowerCase();
  }

  /** Whether phrase at text[index] is filler there: all but "kind of" and "sort of" always are. */
  function fillerUse(text, index, phrase) {
    if (!KIND_OF_RE.test(phrase)) return true;
    var lead = text.slice(0, index).replace(/[*_~`]+/g, '');
    var before = lastWord(lead);
    if (before === '\'s' || BEFORE_A_KIND[before] || A_WORD_THEN_A_KIND.test(lead)) return false;
    return !(/^kind/i.test(phrase) && /^\s+(?:you|him|her|them|us|me)\b/i.test(text.slice(index + phrase.length)));
  }

  function fillers(block) {
    return unquotedFindings(FILLER_RE, block, function (hit) {
      if (!fillerUse(block.plain, hit.index, hit.text)) return null;
      return labFinding('filler', 'info', hit.text, 'Filler / hedge "' + hit.text + '" — test if cutting sharpens it.');
    });
  }

  /** Each check, in the lenses' order, with the kinds it finds. */
  var LAB_CHECKS = [
    { kinds: ['repeatedWord'], find: repeatedWords },
    { kinds: ['article'], find: articleSlips },
    { kinds: ['spaceBeforePunctuation'], find: spacesBeforePunctuation },
    { kinds: ['passive'], find: passives },
    { kinds: ['expletive'], find: expletives },
    { kinds: ['adverb'], find: adverbs },
    { kinds: ['longSentence', 'veryLongSentence'], find: longSentences },
    { kinds: ['convoluted'], find: convolutedSentences },
    { kinds: ['overFormal'], find: overFormalWords },
    { kinds: ['filler'], find: fillers }
  ];

  /** The kinds the lenses named find (every kind when none are named). */
  function kindsOn(lensIds) {
    var on = {};
    LAB_LENSES.forEach(function (lens) {
      if (!lensIds || lensIds.indexOf(lens.id) !== -1) lens.kinds.forEach(function (k) { on[k] = true; });
    });
    return on;
  }

  /** The draft's live blocks as the Lab reads them: plain text and sentences. */
  function labBlocks(doc) {
    return Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr' && b.type !== 'table'; }).map(function (b) {
      var plain = Core.stripMarkdownFormatting(b.text);
      return { id: b.id, plain: plain, sentences: Words.splitSentences(plain) };
    });
  }

  /** The average length of the draft's words of two letters or more (5 for a draft with none). */
  function averageWordLength(blocks) {
    var words = [];
    blocks.forEach(function (b) { words = words.concat(b.plain.match(/[A-Za-z]{2,}/g) || []); });
    return words.length ? words.join('').length / words.length : 5;
  }

  /**
   * The Lab's findings in a draft, with the lenses named on (LAB_LENSES' ids; every lens when none
   * are given): each { id, blockId, kind, severity, match, message } with wordCount for a sentence's
   * length and replacement where there is a better text, in the page's order, each block's by
   * check. counts has a count for every kind (LAB_COUNTS), summary the total.
   */
  function analyzeLab(doc, lensIds) {
    var on = kindsOn(lensIds);
    var blocks = labBlocks(doc);
    var page = { averageWordLength: averageWordLength(blocks) };
    var counts = {};
    Object.keys(LAB_COUNTS).forEach(function (k) { counts[LAB_COUNTS[k]] = 0; });
    var findings = [];
    blocks.forEach(function (block) {
      LAB_CHECKS.filter(function (check) { return on[check.kinds[0]]; }).forEach(function (check) {
        check.find(block, page).forEach(function (f) {
          counts[LAB_COUNTS[f.kind]] += 1;
          findings.push(Object.assign({ id: Core.nextId('lab'), blockId: block.id }, f));
        });
      });
    });
    return { findings: findings, counts: counts, summary: { totalFindings: findings.length } };
  }

  var WriteOnLab = {
    analyzeLab: analyzeLab,
    fillerUse: fillerUse,
    LAB_LENSES: LAB_LENSES,
    LONG_SENTENCE_WORDS: LONG_SENTENCE_WORDS,
    VERY_LONG_SENTENCE_WORDS: VERY_LONG_SENTENCE_WORDS,
    PASSIVE_RE: PASSIVE_RE
  };

  root.WriteOnLab = WriteOnLab;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLab;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
