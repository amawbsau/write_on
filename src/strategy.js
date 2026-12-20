/*
 * Write_On's bad-strategy lens
 * Thinking and strategy (issue #147, slice TS1, option S1), after Richard Rumelt, *Good Strategy
 * Bad Strategy* (2011): a good strategy has a kernel, a diagnosis of the challenge, a guiding
 * policy for dealing with it and coherent actions that carry the policy out. Bad strategy shows
 * as a goal written as a strategy ("be the leading…"), fluff, no diagnosis, a list of aims with
 * no choice between them, and actions that don't follow from the policy. Each is asked as a
 * question; nothing is rewritten. The lens runs only on a draft whose kind is a strategy
 * (src/piece-kinds.js) with its checks on. The scaffold is src/prompt-cards.js's "kernel".
 * Pure: blocks in ({ id, type, text }, plain, headings kept), findings out.
 */
(function (root) {
  'use strict';

  var Words = root.WriteOnWords || (typeof require === 'function' ? require('./words.js') : null);

  var HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
  var LISTS = ['ul', 'ol'];

  /** A goal dressed as a strategy: to be, become or remain the leading, the best, number one… */
  var GOAL = /\b(?:be|become|remain|stay)\s+(?:the|a|an)?\s*(?:leading|best|number one|no\.?\s?1|first choice|go-to|premier|preferred|foremost|top|world[- ]class|market[- ]leading|leader)\b[^.!?;:]*/i;

  /** Fluff: words that sound like strategy and say nothing (the GOV.UK buzzwords are their own lens). */
  var FLUFF = new RegExp('\\b(?:world[- ]class|best[- ]in[- ]class|synerg(?:y|ies|istic)|customer[- ]centric|holistic|' +
    'paradigm(?: shift)?|transformational|transformative|excellence|cutting[- ]edge|next[- ]generation|' +
    'unlock(?:ing)? value|value[- ]added|win[- ]win|thought leader(?:ship)?|empower(?:s|ing|ment)?|' +
    'game[- ]chang(?:er|ing)|seamless(?:ly)?|best of breed|future[- ]proof(?:ed)?)\\b', 'gi');

  /** Words that say what's wrong: the diagnosis a strategy starts from. */
  var DIAGNOSIS = /\b(?:because|problems?|challenges?|obstacles?|diagnos\w*|barriers?|bottlenecks?|constraints?|the (?:issue|trouble|difficulty)|holding (?:us|them|it) back|what(?:'|’)s wrong|threats?|gaps?|why)\b/i;

  /** An aim: a line that starts with a verb of wanting more. */
  var AIM = /^(?:to\s+|we\s+will\s+|we(?:'|’)ll\s+)?(?:increase|grow|improve|expand|become|deliver|achieve|reduce|raise|boost|enhance|maximi[sz]e|strengthen|develop|build|double|win|lead|be)\b/i;

  /** Words that say a choice was made: what comes first, what is given up. */
  var CHOICE = /\b(?:instead of|rather than|we (?:won(?:'|’)t|will not|shall not)|no longer|stop (?:doing|offering|bidding|chasing|selling)|say no|turn down|at the expense of|focus(?:es|ing)? (?:on|only)|prioriti[sz]e|trade-?offs?|above all|only)\b/i;

  var POLICY = /polic/i;
  var ACTIONS = /action/i;

  /** The fewest words a piece needs before it is asked for a diagnosis. */
  var DIAGNOSIS_WORDS = 40;

  /** The fewest aims in a row that make a list of aims. */
  var AIMS_IN_A_ROW = 3;

  var STOP = ('this that with from they them their there these those will would could should have been ' +
    'which what when where while your ours into over more most than then also only each other such very ' +
    'make made does done every some just about across after before being both like same well').split(' ');

  var ASK = {
    goal: 'That’s a goal, not a strategy. What’s the obstacle in the way, and what will you do about it?',
    fluff: ': fluff. What does it mean you’ll actually do?',
    diagnosis: 'No diagnosis: what’s the challenge, the obstacle in the way? A strategy starts by saying what’s wrong.',
    aims: 'A list of aims with no choice between them. Which comes first, and what will you stop or say no to?',
    action: 'How does this action follow from your guiding policy? It shares no word with it.'
  };

  function isHeading(b) {
    return HEADINGS.indexOf(b.type) !== -1;
  }

  function hasText(b) {
    return /\S/.test(b.text);
  }

  function body(blocks) {
    return blocks.filter(function (b) { return !isHeading(b) && hasText(b); });
  }

  function finding(blockId, words, question) {
    return { kind: 'badStrategy', blockId: blockId, words: words, question: question };
  }

  function wordCount(list) {
    return list.reduce(function (n, b) { return n + Words.countWords(Words.plainText(b.text)); }, 0);
  }

  /** "Our strategy is to be the leading…": the goal's words, one finding a paragraph. */
  function goals(list) {
    return list.map(function (b) {
      var m = String(b.text).match(GOAL);
      return m ? finding(b.id, m[0].trim(), ASK.goal) : null;
    }).filter(Boolean);
  }

  /** Each fluff word, once a paragraph. */
  function fluff(list) {
    var out = [];
    list.forEach(function (b) {
      var seen = {};
      (String(b.text).match(FLUFF) || []).forEach(function (w) {
        if (seen[w.toLowerCase()]) return;
        seen[w.toLowerCase()] = true;
        out.push(finding(b.id, w, '“' + w + '”' + ASK.fluff));
      });
    });
    return out;
  }

  /** One finding, at the first paragraph, for a piece of 40 words or more that never says what's wrong. */
  function diagnosis(blocks, list) {
    if (wordCount(list) < DIAGNOSIS_WORDS) return [];
    if (blocks.some(function (b) { return DIAGNOSIS.test(b.text); })) return [];
    return [finding(list[0].id, '', ASK.diagnosis)];
  }

  /** Runs of three or more list items in a row, each an aim, while the piece chooses nowhere. */
  function aims(blocks) {
    if (blocks.some(function (b) { return CHOICE.test(b.text); })) return [];
    var out = [];
    var run = [];
    blocks.concat([{ type: 'end', text: '' }]).forEach(function (b) {
      if (LISTS.indexOf(b.type) !== -1 && AIM.test(String(b.text).trim())) {
        run.push(b);
        return;
      }
      if (run.length >= AIMS_IN_A_ROW) out.push(finding(run[0].id, run[0].text.trim(), ASK.aims));
      run = [];
    });
    return out;
  }

  /** A word's stem for matching: its first five letters, lower case; '' for a short or common word. */
  function stem(word) {
    var w = word.toLowerCase();
    if (w.length < 4 || STOP.indexOf(w) !== -1) return '';
    return w.slice(0, 5);
  }

  function stems(text) {
    return (String(text).match(/[A-Za-z]+/g) || []).map(stem).filter(Boolean);
  }

  /** The body blocks under the first heading that matches, up to the next heading. */
  function section(blocks, pattern) {
    var out = [];
    var inside = false;
    blocks.forEach(function (b) {
      if (isHeading(b)) {
        inside = out.length === 0 && !inside && pattern.test(b.text);
        return;
      }
      if (inside && hasText(b)) out.push(b);
    });
    return out;
  }

  /**
   * Under a heading of actions, each action that shares no word with the guiding policy's section
   * (or the diagnosis's): checked only when the draft has both sections, as the kernel scaffold
   * makes them.
   */
  function unfollowed(blocks) {
    var policy = section(blocks, POLICY);
    var actions = section(blocks, ACTIONS);
    var known = {};
    policy.concat(section(blocks, /diagnos/i)).forEach(function (b) {
      stems(b.text).forEach(function (s) { known[s] = true; });
    });
    if (!Object.keys(known).length) return [];
    return actions.filter(function (b) {
      return !stems(b.text).some(function (s) { return known[s]; });
    }).map(function (b) { return finding(b.id, b.text.trim(), ASK.action); });
  }

  /**
   * The lens's findings, { kind: 'badStrategy', blockId, words, question }, in the page's order of
   * check: goals as strategy, fluff, no diagnosis, aims with no choice, actions that don't follow.
   */
  function check(blocks) {
    var all = (blocks || []).map(function (b) { return { id: b.id, type: b.type, text: String(b.text || '') }; });
    var list = body(all);
    if (!list.length) return [];
    return goals(list).concat(fluff(list), diagnosis(all, list), aims(all), unfollowed(all));
  }

  var WriteOnStrategy = {
    check: check,
    stem: stem
  };

  root.WriteOnStrategy = WriteOnStrategy;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStrategy;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
