/*
 * Write_On marketing checks (clear writing and marketing, slice CM3, issue #42)
 * Feature or benefit: a sentence that states a spec or a feature (a figure with a unit, "it has",
 * "it offers", "features", a building-performance term such as MVHR or triple glazing) and says
 * nothing of what it means for the reader is asked "so what does that let them do or feel?". A
 * benefit in the sentence itself, or in the sentence before or after it in the same paragraph,
 * answers it ("0.3 ACH, so there are no draughts"), which keeps false alarms low.
 *
 * Compared with what? (CM4): a figure with a unit and nothing nearby to measure it against.
 *
 * You vs we: how often the draft says "you/your" against "we/our/us", for the Lab's meter.
 *
 * Specific (CM6): a vague word ("significantly", "excellent", "many", "highly experienced", "a
 * number of") is asked for the number or the telling detail, after Ogilvy; a figure in the same
 * sentence answers it.
 *
 * Balance the sources (CM13): GOV.UK's buzzwords (its words to avoid, the phrase lists' govuk list
 * and its BUZZWORDS); a piece with no example, no number and no story, asked for one so it sticks
 * (Chip and Dan Heath, Made to Stick); and a long first sentence, whose one job is to get the
 * second read (Joseph Sugarman).
 *
 * The figures are CM2's (WriteOnClaims.figures) and the phrases are matched by the phrase lists'
 * matcher (WriteOnPhraseLists.find), with this module's lists in its shape. Pure: src/app.js reads
 * the draft and draws the cards and the meter.
 */
(function (root) {
  'use strict';

  var PhraseLists = root.WriteOnPhraseLists || (typeof require === 'function' ? require('./phrase-lists.js') : null);
  var Claims = root.WriteOnClaims || (typeof require === 'function' ? require('./claims.js') : null);

  function question(words) {
    return '“' + words + '”: so what does that let them do or feel?';
  }

  var LISTS = [
    {
      id: 'feature', label: 'Features', ask: question,
      entries: [{
        source: 'write-on',
        phrases: 'it has|it offers|it features|it boasts|it includes|it comes with|it provides|comes with|' +
          'comes complete with|boasts|is fitted with|are fitted with|is equipped with|are equipped with|' +
          'features|featuring|we offer|we provide|years of experience|years’ experience|years\' experience'
      }]
    },
    {
      id: 'spec', label: 'Building-performance specs', ask: question,
      entries: [{
        source: 'write-on',
        phrases: 'triple glazing|triple-glazing|triple glazed|triple-glazed|mvhr|heat recovery ventilation|' +
          'mechanical ventilation|airtightness|air tightness|air-tightness|air source heat pump|' +
          'ground source heat pump|heat pump|solar pv|solar panels|photovoltaic panels|underfloor heating|' +
          'u-value|u-values|thermal bridge free|thermal-bridge-free|external wall insulation|' +
          'cavity wall insulation|battery storage|smart controls'
      }]
    }
  ];

  /** "it has been", "it has to": not a feature. */
  var NOT_HAS = /^\s+(?:been|become|to|had|taken|made|got|gone|come|shown|proved|proven)\b/i;
  /** "the key features", "its features": the noun, not the verb. */
  var NOUN_FEATURES = /\b(?:the|its|their|our|your|key|main|these|those|other|special|many|some|all|of)\s+$/i;

  /** Words that say what a spec means for the reader: what they do, feel, save or are spared. */
  var BENEFIT = new RegExp('\\b(?:so|which means|that means|this means|meaning|means|lets?|letting|helps?|helping|' +
    'keeps?|keeping|saves?|saving|without|no more|never|you[\'’]ll|you can|you will|you won[\'’]t|you don[\'’]t|' +
    'warm|warmer|warmth|cool|cooler|comfort|comfortable|cosy|cozy|quiet|quieter|calm|fresh|healthy|healthier|' +
    'health|dry|drier|draughts?|draught-free|damp|mould|mold|condensation|cold spots?|sleep|breathe|bills?|' +
    'cheaper|peace|enjoy|feel|feels|safe|safer|easier|spend|pay)\\b', 'i');

  function isFalseFeature(p, text) {
    var after = text.slice(p.index + p.words.length);
    var before = text.slice(0, p.index);
    if (/has$/i.test(p.words) && NOT_HAS.test(after)) return true;
    return /^features$/i.test(p.words) && NOUN_FEATURES.test(before);
  }

  /** The paragraph's sentences, each { start, end, text }. */
  function sentences(text) {
    var out = [];
    var start = 0;
    var re = /[.!?]+[”"’')\]]*(?:\s+|$)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var end = m.index + m[0].length;
      out.push({ start: start, end: end, text: text.slice(start, end) });
      start = end;
    }
    if (start < text.length) out.push({ start: start, end: text.length, text: text.slice(start) });
    return out;
  }

  /** Each spec or feature in text, { index, words }, in order: a figure with a unit counts, a price doesn't. */
  function specsIn(text) {
    var phrases = PhraseLists.find([{ id: '', text: text }], { lists: LISTS })
      .filter(function (p) { return !isFalseFeature(p, text); })
      .map(function (p) { return { index: p.index, words: p.words }; });
    var measures = Claims.figures(text).filter(function (f) { return f.words.charAt(0) !== '£'; });
    return phrases.concat(measures).sort(function (a, b) { return a.index - b.index; });
  }

  function answered(list, i) {
    return [list[i - 1], list[i], list[i + 1]].some(function (s) { return s && BENEFIT.test(s.text); });
  }

  function benefitsIn(para, blank) {
    var text = blank(String(para.text));
    var specs = specsIn(text);
    var list = sentences(text);
    var out = [];
    list.forEach(function (s, i) {
      var first = specs.filter(function (f) { return f.index >= s.start && f.index < s.end; })[0];
      if (!first || answered(list, i)) return;
      out.push({ kind: 'benefit', blockId: para.id, index: first.index, words: first.words, question: question(first.words) });
    });
    return out;
  }

  /**
   * The sentences that state a spec or feature with no "so what", in paragraphs ({ id, text },
   * plain text, in the page's order). options: unquote, a function that blanks quotations out of
   * a paragraph's text. Each: { kind: 'benefit', blockId, index, words (the first spec or feature
   * in the sentence, as written), question }, one a sentence.
   */
  function benefits(paragraphs, options) {
    var blank = (options && options.unquote) || function (t) { return t; };
    var out = [];
    (paragraphs || []).forEach(function (para) {
      out = out.concat(benefitsIn(para, blank));
    });
    return out;
  }

  /** Words that measure a figure against something: a limit, an average, what was there before. */
  var COMPARED = new RegExp('\\b(?:than|compared|comparison|compare|against|versus|vs|average|typical|typically|' +
    'usual|usually|normal|limits?|targets?|requires?|required|requirement|regulations?|benchmark|baseline|half|' +
    'third|quarter|twice|double|times|less|more|lower|higher|fewer|better|worse|under|below|above|over|within|' +
    'at most|at least|no more than|instead of|equivalent|equal to|same as|reduced|reduction|cut|fell|falls?|' +
    'dropped|rose|from|before|previously|used to|existing|old|beats?|exceeds?|meets?|between|' +
    'reduces?|reducing|increases?|increased|increasing|improves?|improved|improving|savings?)\\b', 'i');

  /** The question for a figure with nothing to measure it against. */
  function compareQuestion(words) {
    return '“' + words + '”: compared with what? A typical home, the regulations, the Passivhaus limit, or what they have now?';
  }

  /** A figure that needs a yardstick: not a price, "3 times", a temperature, or a share of something ("92% of the heat"). */
  function needsYardstick(f, text) {
    if (f.words.charAt(0) === '£' || /(?:times|°C)$/.test(f.words)) return false;
    return !(/%$/.test(f.words) && /^\s*of\b/.test(text.slice(f.index + f.words.length)));
  }

  function comparisonsIn(para, blank) {
    var text = blank(String(para.text));
    var list = sentences(text);
    return Claims.figures(text).filter(function (f) { return needsYardstick(f, text); }).filter(function (f) {
      var i = list.findIndex(function (s) { return f.index >= s.start && f.index < s.end; });
      return ![list[i - 1], list[i], list[i + 1]].some(function (s) { return s && COMPARED.test(s.text); });
    }).map(function (f) {
      return { kind: 'compare', blockId: para.id, index: f.index, words: f.words, question: compareQuestion(f.words) };
    });
  }

  /**
   * The figures with a unit (CM2's, less prices) that nothing nearby measures against, in
   * paragraphs ({ id, text }, plain text, in the page's order), less temperatures and shares of
 * something: a comparison in the figure's
   * sentence or the sentence either side answers it (issue #42, CM4). options: unquote, a function
   * that blanks quotations out. Each: { kind: 'compare', blockId, index, words, question }.
   */
  function comparisons(paragraphs, options) {
    var blank = (options && options.unquote) || function (t) { return t; };
    var out = [];
    (paragraphs || []).forEach(function (para) {
      out = out.concat(comparisonsIn(para, blank));
    });
    return out;
  }

  /** Vague words: the list in the phrase lists' shape, matched by their matcher. */
  var VAGUE = [{
    id: 'vague', label: 'Vague words', ask: vagueQuestion,
    entries: [{
      source: 'write-on',
      phrases: 'significantly|significant|substantially|substantial|considerably|considerable|dramatically|' +
        'dramatic|greatly|hugely|massively|vastly|excellent|exceptional|outstanding|superb|fantastic|amazing|' +
        'high quality|high-quality|top quality|top-quality|first class|first-class|highly experienced|' +
        'very experienced|extensive experience|wealth of experience|highly skilled|highly qualified|many|' +
        'a great many|numerous|countless|several|various|a number of|a range of|a variety of|a lot of|lots of|' +
        'plenty of|a large number of|a great deal of|much warmer|much better|much cheaper|much lower|much higher|' +
        'much quieter|far better|far lower|far warmer|far cheaper|state of the art|state-of-the-art|' +
        'cutting edge|cutting-edge'
    }]
  }];

  /** The question for a vague word. */
  function vagueQuestion(words) {
    return '“' + words + '”: how much, how many, or what exactly? Give the number or the telling detail.';
  }

  /** A number, in figures or in words, that makes a sentence specific. */
  var NUMBER = new RegExp('\\d|\\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|' +
    'fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozen|half)\\b', 'i');

  /** "how many", "many thanks": not vague. */
  var NOT_VAGUE_BEFORE = /\b(?:how|so|too)\s+$/i;
  var NOT_VAGUE_AFTER = /^\s+thanks\b/i;

  function isOrdinary(f, text) {
    if (!/^many$/i.test(f.words)) return false;
    return NOT_VAGUE_BEFORE.test(text.slice(0, f.index)) || NOT_VAGUE_AFTER.test(text.slice(f.index + f.words.length));
  }

  function vagueIn(para, blank) {
    var text = blank(String(para.text));
    var list = sentences(text);
    return PhraseLists.find([{ id: para.id, text: text }], { lists: VAGUE }).filter(function (f) {
      var s = list.filter(function (x) { return f.index >= x.start && f.index < x.end; })[0];
      return !isOrdinary(f, text) && !NUMBER.test(s.text);
    }).map(function (f) {
      return { kind: 'vague', blockId: para.id, index: f.index, words: f.words, question: vagueQuestion(f.words) };
    });
  }

  /**
   * The vague words in paragraphs ({ id, text }, plain text, in the page's order), less those in a
   * sentence with a number (issue #42, CM6). options: unquote, a function that blanks quotations
   * out. Each: { kind: 'vague', blockId, index, words (as written), question }.
   */
  function vague(paragraphs, options) {
    var blank = (options && options.unquote) || function (t) { return t; };
    var out = [];
    (paragraphs || []).forEach(function (para) {
      out = out.concat(vagueIn(para, blank));
    });
    return out;
  }

  var YOU = /\b(?:you|your|yours|yourself|yourselves)\b/gi;
  var WE = /\b(?:we|our|ours|ourselves|us)\b/gi;

  function count(re, text) {
    return (text.match(re) || []).filter(function (w) { return w !== 'US'; }).length;
  }

  /** How often paragraphs ({ id, text }) say "you/your" and "we/our/us" ("US" the country left out). */
  function youAndWe(paragraphs, options) {
    var blank = (options && options.unquote) || function (t) { return t; };
    var counts = { you: 0, we: 0 };
    (paragraphs || []).forEach(function (para) {
      var text = blank(String(para.text));
      counts.you += count(YOU, text);
      counts.we += count(WE, text);
    });
    return counts;
  }

  function verdict(you, we) {
    if (you + we === 0) return 'No “you” or “we” yet.';
    if (you > we) return 'Reader first: more “you” than “we”.';
    if (you === we) return 'Reader first: as much “you” as “we”.';
    return 'More “we” than “you”: could a “we” sentence turn round to the reader?';
  }

  /** The meter's reading of youAndWe's counts: each count, the share that is "you" (0 to 1) and a verdict. */
  function meter(counts) {
    var you = (counts && counts.you) || 0;
    var we = (counts && counts.we) || 0;
    return { you: you, we: we, youShare: you + we ? you / (you + we) : 0, text: verdict(you, we) };
  }

  /**
   * GOV.UK's words to avoid in paragraphs ({ id, text }, plain text, in the page's order), with
   * its plainer words where it gives them (issue #42, CM13). options: unquote, a function that
   * blanks quotations out; skip, phrases never to ask about. Each: { kind: 'buzzword', blockId,
   * index, words (as written), question }.
   */
  function buzzwords(paragraphs, options) {
    var opts = options || {};
    return PhraseLists.find(paragraphs, { lists: [PhraseLists.BUZZWORDS, 'govuk'], unquote: opts.unquote, skip: opts.skip })
      .map(function (f) { return { kind: 'buzzword', blockId: f.blockId, index: f.index, words: f.words, question: f.question }; });
  }

  /** "For example", a scene, a story told: what makes an idea concrete enough to stick. */
  var EXAMPLE = /\b(?:for example|for instance|such as|e\.g\.|imagine|picture this|case study|like the time)/i;
  var STORY = new RegExp('\\b(?:last (?:year|winter|summer|spring|autumn|month|week)|one (?:day|morning|evening|night|winter)|' +
    'told (?:us|me)|said|asked|remember|moved in|visited|met|once upon)\\b', 'i');

  /** The fewest words a piece needs before it is asked for something concrete. */
  var STICK_WORDS = 40;

  function wordsIn(text) {
    return (String(text).match(/\S+/g) || []).length;
  }

  /**
   * One finding, at the first paragraph, for a piece of at least 40 words in paragraphs ({ id,
   * text }) with no example, no number and no story anywhere (issue #42, CM13, after the Heaths'
   * Made to Stick): { kind: 'concrete', blockId, index: 0, words: '', question }; else none.
   */
  function stick(paragraphs) {
    var list = (paragraphs || []).filter(function (p) { return /\S/.test(p.text); });
    var all = list.map(function (p) { return p.text; }).join('\n');
    if (wordsIn(all) < STICK_WORDS || NUMBER.test(all) || EXAMPLE.test(all) || STORY.test(all)) return [];
    return [{
      kind: 'concrete', blockId: list[0].id, index: 0, words: '',
      question: 'No example, no number and no story anywhere in this piece. Could you add one, so it sticks?'
    }];
  }

  /** The most words a first sentence has before it is asked to be shorter. */
  var OPENER_WORDS = 15;

  /**
   * A note for a long first sentence (more than 15 words) in the first paragraph with words in it
   * (issue #42, CM13, after Sugarman: the first sentence's one job is to get the second read):
   * { kind: 'firstSentence', blockId, index, words (the sentence), wordCount, question }; else none.
   */
  function opener(paragraphs) {
    var first = (paragraphs || []).filter(function (p) { return /\S/.test(p.text); })[0];
    if (!first) return [];
    var s = sentences(String(first.text))[0];
    var count = wordsIn(s.text);
    if (count <= OPENER_WORDS) return [];
    return [{
      kind: 'firstSentence', blockId: first.id, index: s.start, words: s.text.trim(), wordCount: count,
      question: 'The first sentence runs to ' + count + ' words. Its one job is to get the second read: could it be shorter?'
    }];
  }

  var WriteOnMarketingChecks = {
    buzzwords: buzzwords,
    stick: stick,
    opener: opener,
    LISTS: LISTS,
    question: question,
    sentences: sentences,
    benefits: benefits,
    comparisons: comparisons,
    compareQuestion: compareQuestion,
    VAGUE: VAGUE,
    vague: vague,
    vagueQuestion: vagueQuestion,
    youAndWe: youAndWe,
    meter: meter
  };

  root.WriteOnMarketingChecks = WriteOnMarketingChecks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMarketingChecks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
