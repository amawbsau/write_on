/*
 * Write_On Skim (clear writing and marketing, slice CM5, issue #42)
 * Point first, one sentence, Skim view. What a reader who skims takes from a draft: its title,
 * its headings, each paragraph's first sentence, the bold text and the last line. And the brief's
 * one thing, asked of the opening paragraph (does its first sentence say it?) and of each section's
 * heading and first sentence (does it touch it?), with a slow start ("In today's world", "We are
 * delighted to") asked for the point instead. And a strong end (CM6): the last paragraph asked for
 * the next step when it ends weakly ("don't hesitate", "any questions", "learn more"), after the
 * peak-end rule, and for the brief's call to action when it doesn't ask for it.
 *
 * "Touches the one thing" is a shared word that carries meaning, whatever its ending (warm, warmer,
 * warmth): a loose measure on purpose, so a section that says the point in other words is asked,
 * and one that shares even a word is left alone. Pure: src/app.js reads the draft and draws.
 */
(function (root) {
  'use strict';

  var Marketing = root.WriteOnMarketingChecks || (typeof require === 'function' ? require('./marketing-checks.js') : null);

  var HEADINGS = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };
  var LISTS = { ul: true, ol: true };

  /** Words that carry no point of their own. */
  var LITTLE = new Set(('a an and are as at be been being but by can could did do does doing done for from get gets ' +
    'got had has have having he her here hers him his how i if in into is it its it’s it\'s just let lets like make ' +
    'makes made me more most much must my no not now of on one only or our ours out over own same she should so some ' +
    'such than that the their theirs them then there these they thing things this those through to too two under up ' +
    'us very was we were what when where which while who whom why will with would yet you your yours all any also ' +
    'about after again against before both down each few further off once other very really every way ways new ' +
    'use used using well even still ever many much keep keeps kept').split(' '));

  var SUFFIXES = ['ings', 'ing', 'ers', 'er', 'est', 'ed', 'ly', 's'];

  /** Headings of end matter, not asked to serve the point. */
  var END_MATTER = /^(?:references|sources|notes|footnotes|appendix|appendices|acknowledg|about (?:us|me|the author)|contact|further reading|glossary|bibliography)/i;

  /** Openings that clear the throat before the point. */
  var SLOW_START = new RegExp('^(?:so,?\\s+|well,?\\s+)?(' + [
    'in today[\'’]s [a-z-]+', 'in this day and age', 'in the modern world', 'in an (?:ever|increasingly)[a-z-]*',
    'as we all know', 'as you (?:may |might )?know', 'it is (?:widely|generally|commonly)', 'it[\'’]s no secret',
    'it is no secret', 'we are (?:delighted|pleased|excited|proud|thrilled)', 'we[\'’]re (?:delighted|pleased|excited|proud|thrilled)',
    'i am writing', 'i[\'’]m writing', 'i (?:just )?wanted to', 'welcome to', 'in this (?:article|post|blog|piece)',
    '(?:have you )?ever wondered', 'since the dawn of', 'throughout history', 'first of all', 'before we begin',
    'let me start', 'i[\'’]d like to (?:start|begin)'
  ].join('|') + ')\\b', 'i');

  var CUT = 80;

  /** Endings that leave the reader with no next step. */
  var WEAK_END = /\b(?:don['’]t hesitate|do not hesitate|any questions|learn more|find out more|feel free|get in touch|thanks for reading|thank you for reading|in conclusion|to sum up|to conclude|watch this space|stay tuned|more to come|click here)\b/gi;

  /** A word without its common endings: warmer, warmth and warm meet at "warm". */
  function stem(word) {
    var w = word.replace(/[’']s$/, '');
    for (var i = 0; i < SUFFIXES.length; i += 1) {
      var s = SUFFIXES[i];
      if (w.length - s.length >= 3 && w.slice(-s.length) === s && w.slice(-2) !== 'ss') return w.slice(0, -s.length);
    }
    return w;
  }

  function sameWord(a, b) {
    if (a === b) return true;
    var short = a.length < b.length ? a : b;
    var long = short === a ? b : a;
    return short.length >= 4 && long.indexOf(short) === 0;
  }

  /** The words of text that carry meaning, each { word, stem }, in order. */
  function meaningful(text) {
    return (String(text || '').toLowerCase().match(/[a-z][a-z'’-]*[a-z]/g) || [])
      .filter(function (w) { return w.length >= 3 && !LITTLE.has(w); })
      .map(function (w) { return { word: w, stem: stem(w) }; });
  }

  /** The words of a that b shares, whatever their endings, once each, in a's order. */
  function overlap(a, b) {
    var theirs = meaningful(b);
    var out = [];
    meaningful(a).forEach(function (m) {
      if (out.indexOf(m.word) !== -1) return;
      if (theirs.some(function (t) { return sameWord(m.stem, t.stem); })) out.push(m.word);
    });
    return out;
  }

  function sentencesOf(text) {
    return Marketing.sentences(text).map(function (s) { return { start: s.start, end: s.end, text: s.text.trim() }; })
      .filter(function (s) { return s.text; });
  }

  function defaultPlain(md) {
    return String(md).replace(/\*\*|__/g, '').replace(/[*_`]/g, '');
  }

  function cut(text) {
    return text.length > CUT ? text.slice(0, CUT - 1).replace(/\s+\S*$/, '') + '…' : text;
  }

  /** The bold spans of a paragraph's markdown from a position on, each { index, text }. */
  function boldFrom(md, from, plain) {
    var out = [];
    var re = /\*\*([^*]+)\*\*|__([^_]+)__/g;
    var m;
    while ((m = re.exec(md)) !== null) {
      if (m.index >= from) out.push(plain(m[1] || m[2]).trim());
    }
    return out.filter(Boolean);
  }

  function isBody(b) {
    return !HEADINGS[b.type] && b.type !== 'hr' && Boolean(String(b.text || '').trim());
  }

  function lastBodyId(list) {
    var body = list.filter(isBody);
    return body.length ? body[body.length - 1].id : null;
  }

  /** A paragraph's part of the skim: its first sentence (unless it carries on a list), its bold, maybe the last line. */
  function paragraphItems(b, opts) {
    var said = sentencesOf(b.text);
    var items = [];
    var from = 0;
    if (!opts.continuesList) {
      from = said[0].end;
      items.push({ kind: 'first', blockId: b.id, text: opts.plain(said[0].text).trim() });
    }
    boldFrom(b.text, from, opts.plain).forEach(function (t) { items.push({ kind: 'bold', blockId: b.id, text: t }); });
    if (opts.isLast) {
      if (said.length > 1) items.push({ kind: 'last', blockId: b.id, text: opts.plain(said[said.length - 1].text).trim() });
      else if (!opts.continuesList) items[0].last = true;
    }
    return items;
  }

  /**
   * What a skimmer sees: { title, items }, each item { kind, blockId, text } in the draft's order, a
   * kind one of heading (with its level), first (a paragraph's first sentence; last: true when it is
   * also the draft's last line), bold or last. blocks are [{ id, type, text }], the text markdown;
   * opts { title, plain } (plain takes the markdown off a piece of text).
   */
  function view(blocks, opts) {
    var o = opts || {};
    var plain = o.plain || defaultPlain;
    var lastId = lastBodyId(blocks);
    var items = [];
    var prev = null;
    blocks.forEach(function (b) {
      if (HEADINGS[b.type]) items.push({ kind: 'heading', blockId: b.id, level: HEADINGS[b.type], text: plain(b.text).trim() });
      if (isBody(b)) {
        var continuesList = Boolean(prev && LISTS[b.type] && prev.type === b.type);
        items = items.concat(paragraphItems(b, { plain: plain, continuesList: continuesList, isLast: b.id === lastId }));
      }
      if (b.type !== 'hr') prev = b;
    });
    return { title: o.title || '', items: items };
  }

  /** The point's questions of the opening paragraph: a slow start, and the one thing late or missing. */
  function openingQuestions(text, oneThing, hasPoint) {
    var said = sentencesOf(text);
    var first = said[0].text;
    var questions = [];
    var slow = SLOW_START.exec(first);
    if (slow) questions.push('“' + slow[1] + '”: a slow start. Could you open with the point instead?');
    if (hasPoint && !overlap(oneThing, first).length) {
      var rest = said.slice(1).map(function (s) { return s.text; }).join(' ');
      questions.push(overlap(oneThing, rest).length
        ? 'Your point comes after the first sentence: could the first sentence say it?'
        : 'The opening doesn’t say your one thing yet: “' + cut(oneThing) + '”. Could the first sentence say it?');
    }
    return { words: first, questions: questions };
  }

  /** Each section's heading with its first paragraph, less end matter, headings with no paragraph and the opening. */
  function sections(blocks, openingId) {
    var out = [];
    var heading = null;
    blocks.forEach(function (b) {
      if (HEADINGS[b.type]) heading = b;
      else if (heading && isBody(b)) {
        if (b.id !== openingId && !END_MATTER.test(String(heading.text).trim())) out.push({ heading: heading, body: b });
        heading = null;
      }
    });
    return out;
  }

  /**
   * The point's findings, each { kind, blockId, words, questions }: kind "opening" for the first
   * paragraph (a slow start; the one thing late or missing), "section" for a section whose heading
   * and first sentence share no word with the one thing. blocks are [{ id, type, text }], plain.
   */
  function check(blocks, oneThing) {
    var body = blocks.filter(isBody);
    if (!body.length) return [];
    var hasPoint = meaningful(oneThing).length > 0;
    var found = [];
    var opening = openingQuestions(body[0].text, oneThing, hasPoint);
    if (opening.questions.length) {
      found.push({ kind: 'opening', blockId: body[0].id, words: opening.words, questions: opening.questions });
    }
    if (!hasPoint) return found;
    sections(blocks, body[0].id).forEach(function (s) {
      var first = sentencesOf(s.body.text)[0].text;
      if (overlap(oneThing, s.heading.text + ' ' + first).length) return;
      found.push({
        kind: 'section', blockId: s.body.id, words: first,
        questions: ['This section’s first sentence doesn’t touch your one thing: “' + cut(oneThing) + '”. How does it serve that point?']
      });
    });
    return found;
  }

  function quotedAsk(text) {
    var c = cut(text);
    return '“' + c + '”' + (/[.!?…]$/.test(c) ? ' ' : '. ');
  }

  /**
   * A strong end (CM6): the last paragraph's findings, { kind: 'ending', blockId, words, questions },
   * one card: its weak phrases asked for the next step, and the brief's call to action asked for
   * when the paragraph shares no word with it. blocks are [{ id, type, text }], plain.
   */
  function ending(blocks, callToAction) {
    var body = blocks.filter(isBody);
    if (!body.length) return [];
    var last = body[body.length - 1];
    var questions = [];
    var weak = String(last.text).match(WEAK_END) || [];
    if (weak.length) {
      questions.push(weak.map(function (w) { return '“' + w + '”'; }).join(', ') +
        ': a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.');
    }
    if (meaningful(callToAction).length && !overlap(callToAction, last.text).length) {
      questions.push('Your call to action isn’t in the last paragraph: ' + quotedAsk(callToAction) + 'Does the ending ask for it?');
    }
    return questions.length ? [{ kind: 'ending', blockId: last.id, words: last.text.trim(), questions: questions }] : [];
  }

  /** The brief's one thing in one sentence: a note when it runs to more. */
  function oneSentence(oneThing) {
    var n = sentencesOf(String(oneThing || '')).length;
    return n > 1 ? 'Your one thing runs to ' + n + ' sentences. Can you say it in one?' : '';
  }

  function sameWords(a, b) {
    var norm = function (t) { return String(t || '').trim().replace(/\s+/g, ' ').toLowerCase(); };
    return norm(a) !== '' && norm(a) === norm(b);
  }

  /**
   * Whether a skim already shows its title: a heading says it (the page's title, usually its H1).
   * Skim view then leaves out its own title line, so the title shows once (U15).
   */
  function titleInItems(skim) {
    return skim.items.some(function (item) { return item.kind === 'heading' && sameWords(skim.title, item.text); });
  }

  var WriteOnSkim = {
    view: view,
    titleInItems: titleInItems,
    check: check,
    ending: ending,
    overlap: overlap,
    oneSentence: oneSentence
  };

  root.WriteOnSkim = WriteOnSkim;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSkim;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
