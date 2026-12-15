/*
 * Write_On positioning, read through the laws
 * Marketing laws (issue #166, slice ML2, options L4 and L7): the positioning card and the reader's
 * ladder ask the questions of Al Ries and Jack Trout's laws of positioning, named by title and
 * credited, in the app's own words (the owner's decision of 15 December 2026: nothing quotes or
 * closely paraphrases the book). The card's four fields (the word to own, the field you could be
 * first in, the rung you're on, what you've given up) each carry a law's question, and the card
 * asks its own (Focus, Exclusivity, Category, Ladder, Sacrifice); a draft with the checks on that
 * claims a word the card lists as a rival's gets a quiet question; the problem log suggests the
 * word from what clients say most; each ladder asks by Ladder, Duality, Opposite, Category and
 * Division, and offers an empty ladder for a narrower field. Questions only; nothing is rewritten.
 * Pure: src/app.js draws them. The card itself is src/positioning.js's.
 */
(function (root) {
  'use strict';

  var CREDIT = 'Ries & Trout';
  var FULL_CREDIT = 'Al Ries and Jack Trout, The 22 Immutable Laws of Marketing (1993)';

  /** The laws ML2 uses: each one's title and the app's own one-line paraphrase (issue #166's draft wording). */
  var LAWS = {
    focus: { title: 'Focus', line: 'Aim to be the name that comes up when a buyer thinks of one word.' },
    exclusivity: { title: 'Exclusivity', line: 'A word a rival already holds in buyers’ minds can’t be taken by saying it louder.' },
    category: { title: 'Category', line: 'If someone else opened the field, define a new one that you can open yourself.' },
    ladder: { title: 'Ladder', line: 'Buyers rank the names in a field. Plan from the rung you are really on.' },
    sacrifice: { title: 'Sacrifice', line: 'Standing for something means giving up some services, some clients or the urge to change the message.' },
    duality: { title: 'Duality', line: 'Over the years most fields settle into a contest between two main names.' },
    opposite: { title: 'Opposite', line: 'If you are second, define yourself against the leader instead of copying them.' },
    division: { title: 'Division', line: 'A field splits into smaller fields as it matures, and each split is an opening.' }
  };

  /** The card's new fields: the law each answers and the question beside it. */
  var FIELDS = {
    word: { law: 'focus', question: 'Which one word should bring your name to a buyer’s mind?' },
    firstIn: { law: 'category', question: 'If someone else opened your field, which narrower one could you be first in?' },
    rung: { law: 'ladder', question: 'Where do buyers really put you in that field, counting from the top?' },
    givenUp: { law: 'sacrifice', question: 'What work, clients or messages have you given up to stand for your word?' },
    rivalWords: { law: 'exclusivity', question: 'Which words do your rivals already hold in buyers’ minds?' }
  };

  /** "Ries & Trout, Ladder": the tag a question carries. */
  function credit(law) {
    return CREDIT + ', ' + LAWS[law].title;
  }

  function ask(law, question, more) {
    return Object.assign({ law: law, question: question, credit: credit(law) }, more || {});
  }

  function lower(text) {
    return String(text || '').toLowerCase();
  }

  function cardOf(value) {
    var c = value && typeof value === 'object' ? value : {};
    return { word: c.word || '', firstIn: c.firstIn || '', rung: c.rung || '', givenUp: c.givenUp || '', rivalWords: c.rivalWords || [] };
  }

  var SEVERAL = /,|;|\/|&|\band\b/i;
  var TOP = /^\s*(first|top|1st|number one|no\.? ?1)\b/i;

  function focusAsks(c) {
    if (!c.word) return [ask('focus', 'No word yet. Which one word should bring your name to mind?')];
    if (SEVERAL.test(c.word)) return [ask('focus', '“' + c.word + '” holds more than one idea. Which one would you keep?')];
    return [];
  }

  function exclusivityAsks(c) {
    var held = c.rivalWords.some(function (w) { return lower(w) === lower(c.word); });
    if (!c.word || !held) return [];
    return [ask('exclusivity', 'Your card lists “' + c.word + '” as a rival’s word too. Can you take it by saying it louder, or is there a word nobody holds yet?')];
  }

  /**
   * The card's own questions ({ law, question, credit }), in the laws' order: Focus (no word, or a
   * word that is several ideas), Exclusivity (your word is a rival's), Category (no field to be
   * first in), Ladder (a rung below the top) and Sacrifice (nothing given up).
   */
  function asks(value) {
    var c = cardOf(value);
    var out = focusAsks(c).concat(exclusivityAsks(c));
    if (!c.firstIn) out.push(ask('category', 'Which field, however narrow, could you be first in?'));
    if (c.rung && !TOP.test(c.rung)) out.push(ask('ladder', 'You’re “' + c.rung + '”. What can that rung say that the top one can’t?'));
    if (!c.givenUp) out.push(ask('sacrifice', 'Nothing given up yet. What will you turn away to stand for your word?'));
    return out;
  }

  function escape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** A word or phrase as a whole-word pattern, whatever its case. */
  function pattern(word) {
    return new RegExp('(?:^|[^\\p{L}\\p{N}])(' + escape(word) + ')(?![\\p{L}\\p{N}])', 'iu');
  }

  function rivalQuestion(word) {
    return 'Your positioning card lists “' + lower(word) + '” as a rival’s word. Saying it louder won’t take it from them ' +
      '(Exclusivity, after Ries & Trout). Which word is yours?';
  }

  /**
   * A draft's paragraphs ({ id, text }) against the card's rivals' words: each one claimed, once a
   * paragraph, at its place, as { kind: 'rivalWord', blockId, index, words, question }; the Lab shows
   * them with the positioning lens, and the margin notes credit Ries & Trout, Exclusivity.
   */
  function check(paragraphs, value) {
    var rivals = cardOf(value).rivalWords;
    var out = [];
    (paragraphs || []).forEach(function (p) {
      rivals.forEach(function (word) {
        var m = pattern(word).exec(p.text);
        if (!m) return;
        out.push({
          kind: 'rivalWord', blockId: p.id, index: m.index + m[0].length - m[1].length, words: m[1],
          question: rivalQuestion(word)
        });
      });
    });
    return out;
  }

  var COMMON = ('the and for with from that this they them their there have has had was were are not but can cannot ' +
    'into onto over under behind about after before when what which who how why our your you its it\'s than then ' +
    'just very more most much many some any all every each one two get got too also only even still such').split(' ');

  function wordsOf(text) {
    return lower(text).match(/[\p{L}\p{N}'’-]+/gu) || [];
  }

  function tally(log) {
    var counts = {};
    var order = [];
    (Array.isArray(log) ? log : []).forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      var weight = Math.max(1, Number(p.heard) || 0);
      wordsOf(p.text).forEach(function (w) {
        if (w.length < 3 || COMMON.indexOf(w) !== -1) return;
        if (!counts[w]) order.push(w);
        counts[w] = (counts[w] || 0) + weight;
      });
    });
    return { counts: counts, order: order };
  }

  /** Up to three words for the card, from the problem log: the words clients use most, each weighted by how often its problem is heard. */
  function suggest(log, value) {
    var t = tally(log);
    var kept = lower(cardOf(value).word);
    return t.order.filter(function (w) { return w !== kept; }).sort(function (a, b) {
      return t.counts[b] - t.counts[a] || t.order.indexOf(a) - t.order.indexOf(b);
    }).slice(0, 3);
  }

  var NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  var ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];

  function number(n) {
    return NUMBERS[n - 1] || String(n);
  }

  function ordinal(n) {
    return ORDINALS[n - 1] || n + 'th';
  }

  function capital(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function dualityAsk(at) {
    return at === 0 ?
      ask('duality', 'Who’s second here? Most fields come down to two names: make it you and them, not you and many.') :
      ask('duality', 'Most fields come down to two names. Can you be one of the two here, or is this the wrong ladder?');
  }

  function belowTop(l, at) {
    var n = at + 1;
    var out = [ask('ladder', 'Rung ' + number(n) + '. What can a ' + ordinal(n) + ' rung say that the top one can’t?')];
    if (at === 1) out.push(ask('opposite', 'Second to ' + l.rivals[0] + '. What do they stand for that you could be the opposite of?'));
    else out.push(dualityAsk(at));
    out.push(ask('category', 'Is there a narrower ladder where you’d be first?', { narrower: true }));
    return out;
  }

  /**
   * A ladder's questions ({ law, question, credit }; Category's with `narrower`, the offer of an
   * empty ladder for a narrower field): alone on it, Ladder asks who a buyer would name first;
   * below the top, Ladder, then Opposite (second) or Duality, then Category; on top, Duality; six
   * names or more, Division.
   */
  function ladderAsks(ladder) {
    var l = { rivals: (ladder && ladder.rivals) || [], you: (ladder && ladder.you) || 0 };
    if (!l.rivals.length) return [ask('ladder', 'Nobody else on this ladder yet. Whose name would a buyer give before yours?')];
    var out = l.you > 0 ? belowTop(l, l.you) : [dualityAsk(0)];
    var names = l.rivals.length + 1;
    if (names >= 6) out.push(ask('division', capital(number(names)) + ' names on one ladder. Has the field split into smaller ones, each an opening?'));
    return out;
  }

  var WriteOnPositioningLaws = {
    CREDIT: CREDIT,
    FULL_CREDIT: FULL_CREDIT,
    LAWS: LAWS,
    FIELDS: FIELDS,
    credit: credit,
    asks: asks,
    check: check,
    suggest: suggest,
    ladderAsks: ladderAsks
  };

  root.WriteOnPositioningLaws = WriteOnPositioningLaws;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPositioningLaws;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
