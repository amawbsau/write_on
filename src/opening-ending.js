/*
 * Write_On: how a draft opens and ends (clear writing, slices CM5 and CM6, issue #42)
 * Two questions the draft's checks ask: a slow start ("In today's world", "We are delighted to") is
 * asked for the point instead, and a last paragraph that ends weakly ("don't hesitate", "any
 * questions", "learn more") for the next step, after the peak-end rule. Pure:
 * src/lab-findings-ui.js reads the draft and src/lab-view.js words the findings.
 */
(function (root) {
  'use strict';

  var Marketing = root.WriteOnMarketingChecks || (typeof require === 'function' ? require('./marketing-checks.js') : null);

  var HEADINGS = { h1: true, h2: true, h3: true, h4: true, h5: true, h6: true };

  /** Openings that clear the throat before the point. */
  var SLOW_START = new RegExp('^(?:so,?\\s+|well,?\\s+)?(' + [
    'in today[\'’]s [a-z-]+', 'in this day and age', 'in the modern world', 'in an (?:ever|increasingly)[a-z-]*',
    'as we all know', 'as you (?:may |might )?know', 'it is (?:widely|generally|commonly)', 'it[\'’]s no secret',
    'it is no secret', 'we are (?:delighted|pleased|excited|proud|thrilled)', 'we[\'’]re (?:delighted|pleased|excited|proud|thrilled)',
    'i am writing', 'i[\'’]m writing', 'i (?:just )?wanted to', 'welcome to', 'in this (?:article|post|blog|piece)',
    '(?:have you )?ever wondered', 'since the dawn of', 'throughout history', 'first of all', 'before we begin',
    'let me start', 'i[\'’]d like to (?:start|begin)'
  ].join('|') + ')\\b', 'i');

  /** Endings that leave the reader with no next step. */
  var WEAK_END = /\b(?:don['’]t hesitate|do not hesitate|any questions|learn more|find out more|feel free|get in touch|thanks for reading|thank you for reading|in conclusion|to sum up|to conclude|watch this space|stay tuned|more to come|click here)\b/gi;

  function sentencesOf(text) {
    return Marketing.sentences(text).map(function (s) { return { start: s.start, end: s.end, text: s.text.trim() }; })
      .filter(function (s) { return s.text; });
  }

  function isBody(b) {
    return !HEADINGS[b.type] && b.type !== 'hr' && Boolean(String(b.text || '').trim());
  }

  /**
   * Point first (CM5): the opening paragraph's finding, { kind: 'opening', blockId, words, questions },
   * when its first sentence starts slowly; else none. blocks are [{ id, type, text }], plain.
   */
  function check(blocks) {
    var opening = blocks.filter(isBody)[0];
    if (!opening) return [];
    var first = sentencesOf(opening.text)[0].text;
    var slow = SLOW_START.exec(first);
    if (!slow) return [];
    return [{
      kind: 'opening', blockId: opening.id, words: first,
      questions: ['“' + slow[1] + '”: a slow start. Could you open with the point instead?']
    }];
  }

  /**
   * A strong end (CM6): the last paragraph's finding, { kind: 'ending', blockId, words, questions },
   * its weak phrases asked for the next step; else none. blocks are [{ id, type, text }], plain.
   */
  function ending(blocks) {
    var last = blocks.filter(isBody).pop();
    var weak = last ? String(last.text).match(WEAK_END) || [] : [];
    if (!weak.length) return [];
    return [{
      kind: 'ending', blockId: last.id, words: last.text.trim(),
      questions: [weak.map(function (w) { return '“' + w + '”'; }).join(', ') +
        ': a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.']
    }];
  }

  var WriteOnOpeningEnding = {
    check: check,
    ending: ending
  };

  root.WriteOnOpeningEnding = WriteOnOpeningEnding;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOpeningEnding;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
