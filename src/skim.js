/*
 * Write_On Skim (clear writing, slice CM5, issue #42)
 * Point first, Skim view. What a reader who skims takes from a draft: its title, its headings, each
 * paragraph's first sentence, the bold text and the last line. And two questions the draft's checks ask:
 * a slow start ("In today's world", "We are delighted to") is asked for the point instead, and a last
 * paragraph that ends weakly ("don't hesitate", "any questions", "learn more") for the next step, after
 * the peak-end rule (CM6). Pure: src/lab-findings-ui.js and src/lab-places-ui.js read the draft and draw.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');
  var Marketing = root.WriteOnMarketingChecks || (typeof require === 'function' ? require('./marketing-checks.js') : null);

  var HEADINGS = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };
  var LISTS = { ul: true, ol: true };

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

  function defaultPlain(md) {
    return InlineRuns.withoutScripts(md).replace(/\*\*|__/g, '').replace(/[*_`]/g, '');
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
    ending: ending
  };

  root.WriteOnSkim = WriteOnSkim;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSkim;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
