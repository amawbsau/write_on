/*
 * Write_On writing checks (clear writing, issue #42). Their file and global keep the name they had when
 * the marketing checks were among them (feature or benefit, compared with what, you vs we; docs/CUT.md).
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
 * The phrases are matched by the phrase lists' matcher (WriteOnPhraseLists.find), with this module's
 * lists in its shape. Pure: src/lab-findings-ui.js reads the draft and draws the cards.
 */
(function (root) {
  'use strict';

  var PhraseLists = root.WriteOnPhraseLists || (typeof require === 'function' ? require('./phrase-lists.js') : null);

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
    sentences: sentences,
    VAGUE: VAGUE,
    vague: vague,
    vagueQuestion: vagueQuestion
  };

  root.WriteOnMarketingChecks = WriteOnMarketingChecks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMarketingChecks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
