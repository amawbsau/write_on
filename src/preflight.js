/*
 * Write_On check before export or publish (writing help, item 9, issue #22)
 * What is still open in a draft, each with its paragraph: a paragraph with more than one take,
 * inline alternatives still open, ghosted paragraphs and passages (they will be left out), notes to develop
 * (left out too, ADR 0097), terms in the Glossary with no definition, TK, TODO and XXX markers, empty headings and likely slips. It lists and
 * asks; it never changes the draft, and the author can always go on (the owner's decision of
 * 13 December 2026: it never blocks).
 * Rules only. Pure: the draft's blocks in, with the app's own inline parser (WriteOnCore's
 * parseInlineTokens), its clean paragraphs and its likely slips (WriteOnSlips.slips); items out.
 */
(function (root) {
  'use strict';

  var OpenNotes = root.WriteOnOpenNotes || require('./open-notes.js');

  var MARKERS = /\b(TK|TODO|XXX)\b/g;
  var HEADING = /^h[1-6]$/;

  function activeText(block) {
    var variants = block.variants || [];
    var at = Math.max(0, Math.min(block.activeVariant || 0, variants.length - 1));
    return variants[at] || '';
  }

  function countTokens(tokens, test) {
    return tokens.filter(test).length;
  }

  function isOpenAlt(t) {
    return t.kind === 'alt' && t.options.length > 1;
  }

  function isGhost(t) {
    return t.kind === 'ghost';
  }

  function isEmptyNote(t) {
    return t.kind === 'note' && !t.text.trim();
  }

  /** Takes, open alternatives and ghosted passages in a shown block. */
  function editsIn(block, tokens, out) {
    var takes = (block.variants || []).length;
    if (takes > 1) out.push({ kind: 'takes', blockId: block.id, count: takes });
    var parsed = tokens(activeText(block));
    var alts = countTokens(parsed, isOpenAlt);
    if (alts) out.push({ kind: 'alts', blockId: block.id, count: alts });
    var ghosts = countTokens(parsed, isGhost);
    if (ghosts) out.push({ kind: 'ghosts', blockId: block.id, count: ghosts });
    var notes = countTokens(parsed, isEmptyNote);
    if (notes) out.push({ kind: 'notes', blockId: block.id, count: notes });
  }

  function markersIn(blockId, text, out) {
    var counts = {};
    var order = [];
    var m;
    MARKERS.lastIndex = 0;
    while ((m = MARKERS.exec(text)) !== null) {
      if (!counts[m[1]]) order.push(m[1]);
      counts[m[1]] = (counts[m[1]] || 0) + 1;
    }
    order.forEach(function (word) {
      out.push({ kind: 'marker', blockId: blockId, words: word, count: counts[word] });
    });
  }

  function byBlock(list) {
    var map = {};
    list.forEach(function (x) {
      (map[x.blockId || x.id] = map[x.blockId || x.id] || []).push(x);
    });
    return map;
  }

  /** A block's notes to develop, as one item: how many, and where they are when they are all in one place that doesn't show as text. */
  function developIn(blockId, notes, out) {
    if (!notes) return;
    var where = notes.every(function (n) { return n.where === notes[0].where; }) ? notes[0].where : '';
    out.push({ kind: 'develop', blockId: blockId, count: notes.length, where: where });
  }

  /** A shown block's items: its edits, an empty heading, its notes to develop, its markers and its slips. */
  function shownItems(block, o, out) {
    if (o.tokens) editsIn(block, o.tokens, out);
    var plain = (o.clean[block.id] || [{ text: '' }])[0].text;
    if (HEADING.test(block.type) && !plain.trim()) out.push({ kind: 'heading', blockId: block.id });
    developIn(block.id, o.develop[block.id], out);
    (o.undefinedTerms[block.id] || []).forEach(function (term) { out.push({ kind: 'undefined', blockId: block.id, words: term.words }); });
    markersIn(block.id, plain, out);
    (o.slips[block.id] || []).forEach(function (s) {
      out.push({ kind: 'slip', blockId: block.id, words: s.words, question: s.question });
    });
  }

  /**
   * The open items in a draft. opts: { blocks (the draft's blocks, in the page's order), tokens
   * (the inline parser), clean ({ id, text } of the shown paragraphs, plain text), slips (the
   * likely slips in them), develop (the notes to develop, WriteOnOpenNotes.notes: the clean text has
   * none, so they are counted apart), undefinedTerms (WriteOnGlossary.undefinedIn) }. Each item: { kind, blockId,
   * and count, words or question }, in the page's order. kind is takes, alts, ghosted, ghosts, notes (empty notes),
   * heading, develop, undefined (a term in the Glossary with no definition), marker or slip.
   */
  function find(opts) {
    var o = opts || {};
    var given = { tokens: o.tokens, clean: byBlock(o.clean || []), slips: byBlock(o.slips || []), develop: byBlock(o.develop || []), undefinedTerms: byBlock(o.undefinedTerms || []) };
    var out = [];
    (o.blocks || []).forEach(function (block) {
      if (!block.ghosted) return shownItems(block, given, out);
      out.push({ kind: 'ghosted', blockId: block.id });
      developIn(block.id, given.develop[block.id], out);
    });
    return out;
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  var DESCRIBE = {
    takes: function (i) { return i.count + ' takes still open'; },
    alts: function (i) { return plural(i.count, 'take', 'takes') + ' still open'; },
    ghosted: function () { return 'a ghosted paragraph, left out'; },
    ghosts: function (i) { return plural(i.count, 'ghosted passage', 'ghosted passages') + ', left out'; },
    heading: function () { return 'an empty heading'; },
    notes: function (i) { return i.count === 1 ? 'an empty note' : i.count + ' empty notes'; },
    develop: function (i) { return plural(i.count, 'note', 'notes') + ' to develop' + (i.where ? ', ' + OpenNotes.whereLabel(i.where) : ''); },
    undefined: function (i) { return '“' + i.words + '” has no definition yet'; },
    marker: function (i) { return '“' + i.words + '” still in the text' + (i.count > 1 ? ', ' + i.count + ' times' : ''); },
    slip: function (i) { return i.question; }
  };

  /** One line for an item: "¶ 4: 3 takes still open". blockIds, in the page's order, number the paragraph. */
  function describe(item, blockIds) {
    var text = DESCRIBE[item.kind](item);
    var at = (blockIds || []).indexOf(item.blockId);
    if (at === -1) return text.charAt(0).toUpperCase() + text.slice(1);
    return '¶ ' + (at + 1) + ': ' + text;
  }

  /** The blocks a ¶ number counts (DR4): text paragraphs and list items, not titles, headings, rules or code. */
  var NUMBERED = ['p', 'quote', 'ul', 'ol'];

  /** The ids of the blocks that get a ¶ number, in the page's order: what describe and the Lab number by. */
  function numbered(blocks) {
    return blocks.filter(function (b) { return NUMBERED.indexOf(b.type || 'p') !== -1; }).map(function (b) { return b.id; });
  }

  function summary(items) {
    var n = items.length;
    if (!n) return 'Nothing is still open in this draft.';
    var notes = items.reduce(function (sum, i) { return i.kind === 'develop' ? sum + i.count : sum; }, 0);
    return plural(n, 'thing is', 'things are') + ' still open in this draft.' + (notes ? ' Notes still to develop: ' + notes + '.' : '');
  }

  var WriteOnPreflight = {
    find: find,
    describe: describe,
    numbered: numbered,
    summary: summary
  };

  root.WriteOnPreflight = WriteOnPreflight;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPreflight;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
