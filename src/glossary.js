/*
 * Write_On's Insert glossary (ADR 0097, stream #420, T3): a Glossary section at the end of the draft with a line for
 * each marked term, or the missing terms added to the one already there; and the terms there that still have no
 * definition, which the check before an export names. The section is ordinary text: nothing says it was inserted, so
 * each press reads it afresh, and a line of the writer's is never changed, moved or taken away. Pure.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var FormatMarks = sibling('WriteOnFormatMarks', './format-marks.js');
  var InlineRuns = sibling('WriteOnInlineRuns', './inline-runs.js');
  var OpenNotes = sibling('WriteOnOpenNotes', './open-notes.js');
  var Tables = sibling('WriteOnTables', './tables.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  /* ---- The section ---- */

  /** What a section's heading may have before its name: a number, a letter or "Appendix B:". */
  var NUMBERED = /^(?:appendix\b\s*)?(?:(?:\d+(?:\.\d+)*|[ivxlc]+|[a-z])\b)?[.):\s–—-]*/i;
  var NAME = /^glossary(?: of terms)?\s*:?$/i;

  /** A heading's level in the piece, 1 to 6, or 0 for any other block and one set aside. */
  function levelOf(block) {
    return block.ghosted || !/^h[1-6]$/.test(block.type) ? 0 : Number(block.type[1]);
  }

  /** A line's words as the reader meets them. */
  function wordsOf(md) { return Core.stripMarkdownFormatting(Core.resolveInlineClean(md)).trim(); }

  function isGlossary(block) {
    var words = levelOf(block) ? wordsOf(Core.shownVariant(block)) : '';
    return NAME.test(words) || NAME.test(words.replace(NUMBERED, ''));
  }

  /** The draft's Glossary section: where its heading is and the index after its last block; null when it has none. The last, if there are two. */
  function sectionOf(blocks) {
    var at = blocks.map(isGlossary).lastIndexOf(true);
    if (at === -1) return null;
    var end = blocks.findIndex(function (b, i) { return i > at && levelOf(b) && levelOf(b) <= levelOf(blocks[at]); });
    return { at: at, end: end === -1 ? blocks.length : end };
  }

  /* ---- A line, and the term it is for ---- */

  /** Words to be compared: one apostrophe, one hyphen, one kind of space, and no capitals. */
  function plainly(words) {
    return words.normalize('NFC').toLowerCase().replace(/[\u2018\u2019]/g, '\'').replace(/[\u201c\u201d]/g, '"').replace(/[\u2010\u2011]/g, '-').replace(/\s+/g, ' ').trim();
  }

  /** What parts a term from its definition. */
  var PARTS = /\s*[:=\t]|\s*[\u2013\u2014]|\s-\s/;
  /** What may follow a term at the start of its line. */
  var FOLLOWS = /^["')\]]*(?:$|\s*[:;,.=([/\u2013\u2014]|\s-\s|\s(?:is|are|was|were|means?|refers?|describes?|stands?|or)\b)/;
  /** What may come before it. */
  var BEFORE = /^["'([]*(?:(?:an?|the)\s+)?["'([]*/;
  /** Names side by side for one definition: "Cold bridge (thermal bridge)", "Sill, or ledge". */
  var BESIDE = /\s*[,/();]\s*(?:or\s+|and\s+)?|\s+(?:or|and)\s+/;
  var LONGEST = 60; // letters before a colon that can still be names, not a sentence

  function trimmed(words) { return words.replace(/[\s:=.,;\u2013\u2014-]+$/, ''); }

  /** The bold or italic words a line begins with, as they read. */
  function setOff(md) {
    var runs = Core.parseInlineRuns(md);
    var end = runs.findIndex(function (r) { return !r.bold && !r.italic; });
    return trimmed(plainly(wordsOf(runs.slice(0, end === -1 ? runs.length : end).map(function (r) { return r.text; }).join(''))));
  }

  /** The names in front of a line's definition, when something parts them from it. */
  function namesIn(line) {
    var at = line.search(PARTS);
    return at > 0 && at <= LONGEST ? line.slice(0, at).split(BESIDE) : [];
  }

  /** Whether a line, { md, words }, is the one for a term. */
  function isFor(line, key) {
    var from = line.words.replace(BEFORE, '');
    if (line.setOff === key || namesIn(line.words).indexOf(key) !== -1) return true;
    return [line.words, from].some(function (words) { return words.startsWith(key) && FOLLOWS.test(words.slice(key.length)); });
  }

  function lineOf(md, rest) {
    var clean = Core.resolveInlineClean(md);
    return { words: plainly(wordsOf(md)), typed: wordsOf(md), setOff: setOff(clean), rest: rest };
  }

  /** The lines of one take of a block: a table's are its rows, each with the words of its other cells. Code and rules have none. */
  function linesOf(block, take) {
    if (block.type === 'code' || block.type === 'hr') return [];
    if (block.type !== 'table') return Core.resolveInlineClean(take).split(/\\?\n/).map(function (md) { return lineOf(md, ''); });
    return Tables.parse(take).rows.slice(1).map(function (row) { return lineOf(row[0], wordsOf(row.slice(1).join(' '))); });
  }

  /** Every line of a block, those of the takes that aren't showing too: a term with a line there has one. */
  function allLines(block) {
    return block.variants.reduce(function (out, take) { return out.concat(linesOf(block, take)); }, []);
  }

  function hasLine(lines, key) { return lines.some(function (line) { return isFor(line, key); }); }

  /* ---- The lines added ---- */

  /** A run of a term's words with no bold or italic of its own: raised and lowered words, code and equations stay. */
  function mdOfRun(r) {
    if (r.script) return InlineRuns.writeScript(r.script, r.text);
    if (r.math) return '$' + r.text + '$';
    if (r.code) return '`' + r.text + '`';
    return FormatMarks.literal(r.link ? Core.stripMarkdownFormatting(r.text) : r.text);
  }

  /** A term as it reads, for the bold it is given. */
  function mdOf(term) {
    var kept = InlineRuns.parseInlineRuns(term.md).map(mdOfRun).join('');
    return [kept, FormatMarks.literal(term.words)].find(function (md) { return wordsOf('**' + md + '**: x') === term.words + ': x'; }) || term.words;
  }

  /** A term's line before its definition: the term in bold, a colon and a space, to be typed after. */
  function newLine(term, like) {
    var block = Core.createBlock(like ? like.type : 'p', ['**' + mdOf(term) + '**: ']);
    if (like && like.fullwidth) block.fullwidth = true;
    return block;
  }

  function isBlank(block) { return block.type === 'p' && !block.variants.some(function (take) { return take.trim(); }); }

  /** The index after the last block before `end` that has anything in it. */
  function afterWords(blocks, end) {
    while (end > 0 && isBlank(blocks[end - 1])) end -= 1;
    return end;
  }

  /** The name a line is filed under, or '' when it doesn't look like a term's. */
  function filedAs(line, keys) {
    return line.setOff || namesIn(line.words)[0] || keys.find(function (key) { return isFor(line, key); }) || '';
  }

  function isInOrder(names) {
    return names.every(function (name, i) { return !i || names[i - 1].localeCompare(name) <= 0; });
  }

  /** The section's lines for terms, { at, name, block }, as far as they can be told from what is written under them. */
  function entriesIn(blocks, section, keys) {
    return blocks.slice(section.at + 1, section.end).map(function (block, i) {
      var line = linesOf(block, Core.shownVariant(block))[0];
      return { at: section.at + 1 + i, name: line && !levelOf(block) ? filedAs(line, keys) : '', block: block };
    }).filter(function (entry) { return entry.name; });
  }

  /** Where each missing term goes: before the first line that comes after it, while the writer's lines are in order; else after them all. */
  function placesFor(blocks, section, missing, keys) {
    var entries = entriesIn(blocks, section, keys);
    var end = afterWords(blocks, section.end);
    var simple = !blocks.slice(section.at + 1, end).some(function (b) { return levelOf(b) || b.type === 'table'; });
    var ordered = simple && isInOrder(entries.map(function (entry) { return entry.name; }));
    var like = entries.length && /^(?:p|ul|ol)$/.test(entries[entries.length - 1].block.type) ? entries[entries.length - 1].block : null;
    return missing.map(function (term) {
      var next = ordered && entries.find(function (entry) { return entry.name.localeCompare(plainly(term.words)) > 0; });
      return { at: next ? next.at : end, block: newLine(term, like) };
    });
  }

  /** A new section's heading, at the level of the draft's own sections. */
  function heading(blocks) {
    var chapters = blocks.filter(function (b) { return levelOf(b) === 1; }).length;
    return Core.createBlock(chapters > 1 ? 'h1' : 'h2', ['Glossary']);
  }

  function withAdded(blocks, added) {
    return blocks.concat(null).reduce(function (out, block, i) {
      var here = added.filter(function (one) { return one.at === i; }).map(function (one) { return one.block; });
      return out.concat(here, block || []);
    }, []);
  }

  /** Whether the reader meets a term: in the text, or in a side or margin note. */
  function isMet(term) { return !term.where || term.where === 'side'; }

  /**
   * The draft's blocks with its glossary: { blocks, added, leftOut, isNew, first }. A section is made, or the one
   * there gains a line for each term it has none for; `blocks` are the draft's own with the new ones among them.
   * `leftOut`: the terms that show nowhere, and have no line. `first`: the id of the first line added.
   */
  function insert(doc) {
    var blocks = doc.blocks;
    var section = sectionOf(blocks);
    var there = section ? blocks.slice(section.at + 1, section.end).reduce(function (out, b) { return out.concat(allLines(b)); }, []) : [];
    var terms = OpenNotes.terms(doc);
    var without = terms.filter(function (term) { return !hasLine(there, plainly(term.words)); });
    var missing = without.filter(isMet);
    var report = { blocks: blocks, added: missing.length, leftOut: without.length - missing.length, isNew: !section };
    if (!missing.length) return report;
    var end = afterWords(blocks, blocks.length);
    var lines = section ? placesFor(blocks, section, missing, terms.map(function (term) { return plainly(term.words); }))
      : missing.map(function (term) { return { at: end, block: newLine(term, null) }; });
    report.first = lines[0].block.id;
    report.blocks = withAdded(blocks, section ? lines : [{ at: end, block: heading(blocks) }].concat(lines));
    return report;
  }

  function terms(n) { return n + (n === 1 ? ' term' : ' terms'); }

  /** What a press did, for its message. */
  function said(report) {
    var hidden = terms(report.leftOut) + (report.leftOut === 1 ? ' that doesn’t show in the text was left out' : ' that don’t show in the text were left out');
    if (!report.added) return 'Nothing added: ' + (report.leftOut ? hidden : 'every term is in your Glossary already');
    var did = report.isNew ? 'Glossary added at the end, with ' + terms(report.added) + ' to define' : terms(report.added) + ' added to your Glossary, to define';
    return did + (report.leftOut ? '. ' + hidden : '');
  }

  /* ---- Terms with no definition ---- */

  /** Whether a line is as Insert glossary leaves it: bold words, then a colon and nothing more. */
  function isWaiting(line) { return line.words.slice(-1) === ':' && line.setOff !== '' && trimmed(line.words) === line.setOff; }

  /** Whether a definition stands under a term that has its line to itself: words that are no other term's line. */
  function isDefinedBelow(next, keys) {
    if (!next || next.ghosted || levelOf(next)) return false;
    var lines = linesOf(next, Core.shownVariant(next)).filter(function (line) { return line.words; });
    return lines.length > 0 && !isWaiting(lines[0]) && !keys.some(function (key) { return hasLine(lines, key); });
  }

  /** The terms in the Glossary section whose line has no definition, down the page: { blockId, words }. */
  function undefinedIn(doc) {
    var section = sectionOf(doc.blocks);
    if (!section) return [];
    var keys = OpenNotes.terms(doc).map(function (term) { return plainly(term.words); });
    return doc.blocks.slice(section.at + 1, section.end).reduce(function (out, block, i, all) {
      if (block.ghosted) return out;
      var open = linesOf(block, Core.shownVariant(block)).filter(function (line) {
        if (line.rest) return false;
        return isWaiting(line) || (keys.indexOf(trimmed(line.words)) !== -1 && !isDefinedBelow(all[i + 1], keys));
      });
      return out.concat(open.map(function (line) { return { blockId: block.id, words: trimmed(line.typed) }; }));
    }, []);
  }

  var WriteOnGlossary = { insert: insert, said: said, undefinedIn: undefinedIn };

  root.WriteOnGlossary = WriteOnGlossary;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnGlossary;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
