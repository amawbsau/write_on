/*
 * Write_On's open notes (ADR 0097, stream #420): the draft's notes to develop, [? find a reference], and its
 * terms, [= thermal bridge], as the Lab lists them and the check before an export counts them. Every note is
 * found, wherever it is; one the page doesn't show as text says where it is ('take', 'ghost' or 'side').
 * Nothing is stored: the lists are read from the draft each time. Pure.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var FlowMarks = sibling('WriteOnFlowMarks', './flow-marks.js');
  var InlineRuns = sibling('WriteOnInlineRuns', './inline-runs.js');
  var OverflowCards = sibling('WriteOnOverflowCards', './overflow-cards.js');
  var Tables = sibling('WriteOnTables', './tables.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  var WHERE = { take: 'in a take that isn’t showing', ghost: 'in ghosted text', side: 'in a side or margin note' };

  function whereLabel(where) { return WHERE[where] || ''; }

  /** The marks `find` gives in a text, as typed. */
  function marksOf(text, find) {
    return find(text).map(function (at) { return text.slice(at.start, at.end); });
  }

  /* What a token holds that is read in its turn: [{ md, where }]. A place out of sight counts before one that shows. */
  var INSIDE = {
    alt: function (tok, where) {
      return tok.options.map(function (md, i) { return { md: md, where: i === tok.active ? where : where || 'take' }; });
    },
    ghost: function (tok, where) { return [{ md: tok.text, where: where || 'ghost' }]; },
    note: function (tok, where) { return [{ md: tok.text, where: where || 'side' }]; },
    newthought: function (tok, where) { return [{ md: tok.text, where: where }]; }
  };

  /** Every mark in a paragraph's Markdown, in order: { mark, where }. `find` gives those in plain text, `across` those that hold more than text. */
  function marksIn(md, where, find, across) {
    var out = across(md).map(function (mark) { return { mark: mark, where: where }; });
    return Core.parseInlineTokens(md).reduce(function (all, tok) {
      if (tok.kind === 'text') return all.concat(marksOf(tok.value, find).map(function (mark) { return { mark: mark, where: where }; }));
      return INSIDE[tok.kind](tok, where).reduce(function (some, part) { return some.concat(marksIn(part.md, part.where, find, across)); }, all);
    }, out);
  }

  /** The Markdown a take of a block is read in: a table's a cell at a time. */
  function linesOf(block, take) {
    if (block.type !== 'table') return [take];
    var cells = [];
    Tables.map(take, function (cell) {
      cells.push(cell);
      return cell;
    });
    return cells;
  }

  /** Every mark in a block, its other takes' included: { blockId, mark, where }. */
  function marksOfBlock(block, find, across) {
    if (block.type === 'code' || !block.variants.some(FlowMarks.mayHold)) return [];
    return block.variants.reduce(function (out, take, i) {
      var where = block.ghosted ? 'ghost' : i === block.activeVariant ? '' : 'take';
      return linesOf(block, take).reduce(function (some, md) { return some.concat(marksIn(md, where, find, across)); }, out);
    }, []).map(function (found) { return { blockId: block.id, mark: found.mark, where: found.where }; });
  }

  function onOneLine(words) { return words.replace(/\s+/g, ' ').trim(); }

  function isIn(list, mark) { return list.some(function (n) { return n.mark === mark; }); }

  /** A block's notes less those of a take that isn't showing which the block has elsewhere: a take begins as a copy, its notes with it. */
  function onceEach(found) {
    var elsewhere = found.filter(function (n) { return n.where !== 'take'; });
    return found.filter(function (n, i) { return n.where !== 'take' || !(isIn(elsewhere, n.mark) || isIn(found.slice(0, i), n.mark)); });
  }

  /** Every note to develop in the draft, down the page: { blockId, mark, words, where }, `mark` the note as typed. */
  function notes(doc) {
    return doc.blocks.reduce(function (out, block) {
      return out.concat(onceEach(marksOfBlock(block, InlineRuns.notesIn, function () { return []; })));
    }, []).map(function (n) {
      return { blockId: n.blockId, mark: n.mark, words: onOneLine(FlowMarks.partsOf(n.mark).words), where: n.where };
    });
  }

  /** The marks `goes(i)` names taken out of a block's takes, i the note's place among all the block's; a take with none of them is as it was. */
  function takesWithout(block, goes) {
    var before = 0;
    function line(md) {
      var first = before;
      before += InlineRuns.notesIn(md).length;
      return Core.withoutNotesAt(md, function (i) { return goes(first + i); });
    }
    return block.variants.map(function (take) {
      var from = before;
      var left = block.type === 'table' ? Tables.map(take, line) : line(take);
      for (var i = from; i < before; i += 1) if (goes(i)) return left;
      return take;
    });
  }

  /**
   * A block once a note in it is done and out of the text: { variants, isGone, copies }, or null when the note is not
   * there. `mark` is the note as typed and `nth` its place among those typed the same that `notes` lists for the block.
   * The list gives a note that a copied take holds too as one, so the last of it on show takes its copies with it
   * (`copies`, how many). `isGone` when the note was all the block had.
   */
  function done(block, mark, nth) {
    var all = marksOfBlock(block, InlineRuns.notesIn, function () { return []; });
    function placesOf(hidden) {
      return all.map(function (_, i) { return i; }).filter(function (i) { return all[i].mark === mark && (all[i].where === 'take') === hidden; });
    }
    var shown = placesOf(false);
    var copies = shown.length > 1 ? [] : placesOf(true);
    var goes = shown.slice(nth, nth + 1).concat(copies);
    if (!goes.length || (shown.length && nth >= shown.length)) return null;
    var variants = takesWithout(block, function (i) { return goes.indexOf(i) !== -1; });
    return { variants: variants, isGone: !variants.some(Boolean), copies: shown.length ? copies.length : 0 };
  }

  /** The terms in a text that aren't a note's own letters. */
  function termsIn(text) {
    var held = InlineRuns.notesIn(text);
    return InlineRuns.termsIn(text).filter(function (at) {
      return !held.some(function (note) { return note.start < at.start && at.end <= note.end; });
    });
  }

  /** A term's Markdown with its takes settled. */
  function mdOfTerm(mark) { return onOneLine(Core.resolveInlineClean(FlowMarks.partsOf(mark).words)); }

  function capitalsIn(words) { return (words.match(/\p{Lu}/gu) || []).length; }

  /** A term met again: its paragraph, that it shows if it does here (in a side note, if nowhere else), and the way of writing it with fewest capitals, as one mid-sentence is. */
  function metAgain(term, met, found) {
    if (term.blockIds.indexOf(found.blockId) === -1) term.blockIds.push(found.blockId);
    if (!found.where || (term.where && found.where === 'side')) term.where = found.where;
    if (capitalsIn(met.words) < capitalsIn(term.words)) Object.assign(term, met);
  }

  /** Each term once, in the order of a glossary: { key, words, md (its words' Markdown), blockIds, where }, `where` only when it shows nowhere as text. */
  function terms(doc) {
    var byKey = new Map();
    doc.blocks.forEach(function (block) {
      marksOfBlock(block, termsIn, Core.termsAcross).forEach(function (found) {
        var md = mdOfTerm(found.mark);
        var words = onOneLine(Core.stripMarkdownFormatting(md));
        var key = words.toLowerCase();
        if (byKey.has(key)) metAgain(byKey.get(key), { words: words, md: md }, found);
        else if (words) byKey.set(key, { key: key, words: words, md: md, blockIds: [found.blockId], where: found.where });
      });
    });
    return Array.from(byKey.values()).sort(function (a, b) { return a.key.localeCompare(b.key); });
  }

  /** How many notes to develop the draft's Overflow cards hold. */
  function inOverflow(doc) {
    return (doc.overflow || []).reduce(function (n, card) { return n + notes({ blocks: OverflowCards.read(card.text) }).length; }, 0);
  }

  var WriteOnOpenNotes = { notes: notes, done: done, terms: terms, inOverflow: inOverflow, whereLabel: whereLabel };

  root.WriteOnOpenNotes = WriteOnOpenNotes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOpenNotes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
