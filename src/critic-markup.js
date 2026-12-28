/*
 * Write_On's CriticMarkup export (writing help WH14c, issue #22)
 * The draft with what is still open in it, for review in a tool that reads CriticMarkup: each open
 * alternative is a substitution from the take not chosen to the take showing ({~~old~>new~~}, with
 * any further takes in a comment), ghosted words a deletion ({--words--}), and side, margin and
 * paragraph notes comments ({>>note<<}). Accepting every change gives the settled text the Markdown
 * export gives; rejecting them brings back the other takes and the ghosted words. CriticMarkup
 * can't nest, so a paragraph with other takes, or a ghosted one, goes out as its clean text inside
 * one mark. Code blocks go out as written.
 * A draft with a take, ghosted words, a note or a new thought in it goes out with a tag after each of those
 * (docs/adr/0092), so that the file read back is the draft again and a reviewer's marks are told from
 * those; one with none is written as it was before there were tags. Each piece is read back as it is
 * written, and carries itself whole where its marks don't give it back to the letter. Pure: the
 * draft, Core and the paragraph notes in, the text out; Core's clean Markdown writes the blocks around the marks.
 */
(function (root) {
  'use strict';

  var Notes = root.WriteOnNotes || require('./notes.js');
  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var Own = root.WriteOnCriticOwn || require('./critic-own.js');
  var Tables = root.WriteOnTables || require('./tables.js');
  var Tags = root.WriteOnCriticTags || require('./critic-tags.js');
  var Marks = root.WriteOnReviewMarks || require('./review-marks.js');
  var KEEP = ['fullwidth', 'indent', 'start', 'lang'];

  /** Text that can't close a mark early: a space breaks any ~> or closing mark inside it. */
  function safe(text) {
    return String(text).replace(/~>/g, '~ >').replace(/(~~|--|<<|\+\+|==)\}/g, function (m) {
      return m[0] + ' ' + m.slice(1);
    });
  }

  /** The words of a paragraph, or a cell, with no piece in them: the gap at its end closed. */
  function inline(raw, Core) {
    return Core.joinPieces([raw]).trim();
  }

  /** The blocks whose text is kept whole: (text, Core) → text. */
  var WHOLE = {
    code: String,
    table: function (raw, Core) { return Tables.map(raw, function (cell) { return inline(cell, Core); }); },
    hr: function () { return '---'; }
  };

  function notesById(list) {
    var out = {};
    (Array.isArray(list) ? list : []).forEach(function (n) {
      if (n && n.blockId && n.note) out[n.blockId] = n.note;
    });
    return out;
  }

  /** What a block is written from: its kind, level, number and language, and its text. */
  function shell(b, type, text) {
    var out = { id: b.id, type: type, text: text };
    KEEP.forEach(function (key) {
      if (b[key] || b[key] === 0) out[key] = b[key];
    });
    return out;
  }

  /** A block of a draft with none of the writer's own pieces: null when it has no words to show. */
  function plainBlock(b, Core) {
    var text = (Object.prototype.hasOwnProperty.call(WHOLE, b.type) ? WHOLE[b.type] : inline)(b.variants[0], Core);
    return text ? shell(b, b.type || 'p', text) : null;
  }

  /* A draft with pieces of the writer's own: each one tagged ------------------------------------ */

  // Where a mark could open or close; {--}, a dash in TeX, is text to every reader.
  var EDGES = /\{(?:\+\+|--|~~|>>|==)(?!\})|(?<!\{)(?:\+\+|--|~~|<<|==)\}/g;
  var KEPT_EMPTY = /^(?:h[1-6]|ul|ol)$/;

  /** Words that can't be read as a mark of any kind, as a tag, nor as a code block's fence. */
  function apart(text) {
    return safe(text).replace(/\{(?=\+\+|--|~~|>>|==)|`(?=``)|~(?=~~)|^\s*wo(?=:)/g, '$& ');
  }

  /** The same with nothing in them that any reader could take for a mark's: the tag then says how they were. */
  function plainest(text) {
    var as = { '{': '(', '}': ')', '\\': '/', '|': '/', '`': '\'' };
    return apart(text).replace(/[{}\\|`]/g, function (c) { return as[c]; });
  }

  /** A take's change, whatever its wordings: { text, words }, `words` as src/critic-tags.js has them. */
  function takeShown(options, at, way) {
    var words = [options[at]].concat(options.filter(function (o, i) { return i !== at; })).map(way);
    var now = words[0];
    var old = words[1];
    var text = old && !now ? '{--' + old + '--}' : now && !old ? '{++' + now + '++}' : '{~~' + old + '~>' + now + '~~}';
    var rest = words.slice(2);
    if (rest.length) text += '{>>' + (rest.length === 1 ? 'Another take: ' : 'Other takes: ') + rest.join(' | ') + '<<}';
    return { text: text, words: [old, now].concat(rest) };
  }

  /** Words between a mark's edges: a way to show them; null when there are none to show. */
  function between(open, words, close) {
    return !words.trim() ? null : function (way) { return { text: open + way(words) + close, words: [way(words)] }; };
  }

  /**
   * A piece as its marks show it, the plainest way that `comesBack`, with its tag: `is` says what it is
   * and `text` is it as the draft has it. null when no way does.
   */
  function shownAs(is, show, text, comesBack) {
    return (show ? [apart, plainest] : []).reduce(function (found, way) {
      if (found) return found;
      var shown = show(way);
      var out = shown.text + Tags.write(is, shown.words, text);
      return comesBack(out) ? out : null;
    }, null);
  }

  /** What each kind of token is as a piece, and how it is shown. */
  var PIECES = {
    ghost: function (tok) { return { is: { kind: 'ghost' }, show: between('{--', tok.text, '--}') }; },
    note: function (tok) { return { is: { kind: tok.style }, show: between('{>>', Notes.clean(tok.text), '<<}') }; },
    newthought: function (tok) { return { is: { kind: 'thought' }, show: between('{==', tok.text, '==}') }; },
    alt: function (tok) {
      return {
        is: { kind: 'take', at: tok.active + 1, of: tok.options.length, group: tok.chordGroup },
        show: function (way) { return takeShown(tok.options, tok.active, way); }
      };
    }
  };

  /** A piece of a paragraph with its tag; one that nothing shows, or that no mark gives back, is all in its tag. */
  function taggedPiece(piece, raw, Core) {
    return shownAs(piece.is, piece.show, raw, function (out) {
      var back = Own.restore(out, Core);
      return back.read === 1 && Own.tidy(back.text) === raw;
    }) || Tags.write({ kind: 'bare' }, [], raw);
  }

  /** The writer's words with what only looks like marks in them tagged as words, from the first such edge to the last. */
  function literal(text, Core) {
    var edges = Array.from(text.matchAll(EDGES));
    if (!edges.length) return text;
    var last = edges[edges.length - 1];
    var words = text.slice(edges[0].index, last.index + 3);
    return text.slice(0, edges[0].index) + taggedPiece({ is: { kind: 'text' }, show: between('{==', words, '==}') }, words, Core) + text.slice(last.index + 3);
  }

  /** A paragraph's text, or a table's, each piece in it tagged, and what looks like a mark. */
  function taggedText(raw, Core) {
    return Marks.tokensOf(raw, Core).map(function (tok) {
      return tok.kind === 'text' ? literal(tok.raw, Core) : taggedPiece(PIECES[tok.kind](tok), tok.raw, Core);
    }).join('');
  }

  /** Blocks as they are stored, but for their ids. */
  function stored(text, Core) {
    return JSON.stringify(Core.readBlocks(text).map(function (b) { return Object.assign({}, b, { id: '' }); }));
  }

  /** The block alone, not in a full-width fence, as the working .md has it. */
  function written(b, Core) {
    return Core.writeBlocks([Object.assign({}, b, { fullwidth: false })]);
  }

  /** A block the marks can't show: a paragraph of one tag, which has it whole. */
  function hidden(b, Core) {
    return { id: b.id, type: 'p', text: Tags.write({ kind: 'hidden' }, [], written(b, Core)), fullwidth: b.fullwidth };
  }

  /** A paragraph with takes of its own, or a ghosted one, as its clean text inside one mark. */
  function taggedLine(b, Core) {
    var at = Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1));
    var texts = b.variants.map(function (raw) { return Core.resolveInlineClean(raw || ''); });
    var show = b.ghosted ? between('{--', texts[at], '--}') : function (way) { return takeShown(texts, at, way); };
    var meant = stored(written(b, Core), Core);
    var text = shownAs({ kind: b.ghosted ? 'ghosted' : 'takes', at: at + 1, of: texts.length }, show, b.variants.join(Tags.BETWEEN), function (out) {
      var line = Core.cleanMarkdownOf([Object.assign(shell(b, b.type, out), { fullwidth: false })]);
      return stored(Own.tidy(Own.restore(line, Core).text), Core) === meant;
    });
    return [text ? shell(b, b.type, text) : hidden(b, Core)];
  }

  /** A table as its cells settle, no mark in it: its tag has the rest. */
  function settledTable(raw, Core) {
    return Tables.map(raw, function (cell) { return Core.resolveInlineClean(cell); });
  }

  /** Whether a reviewer's marks, or a tag, would be found in a code block of the writer's. */
  function looksMarked(code, Core) {
    var found = CriticMarks.find(Core.formatBlockWithPrefix('code', code));
    return CriticMarks.count(found.marks) + found.unclosed.length + Tags.find(code).length > 0;
  }

  /** A table or a code block as it shows, line for line, and, where that doesn't say all of it, a tag on a line of its own. */
  function taggedWhole(b, Core) {
    var raw = b.variants[Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1))];
    var isTable = b.type === 'table';
    var text = isTable ? taggedText(raw, Core) : raw;
    var saysAll = b.variants.length === 1 && (isTable ? Own.tidy(Own.restore(text, Core).text) === raw : b.type === 'hr' || !looksMarked(raw, Core));
    if (saysAll) return [shell(b, b.type, text)];
    var shown = shell(b, b.type, isTable ? settledTable(raw, Core) : raw);
    var tag = Tags.write({ kind: 'block' }, [Core.formatBlockWithPrefix(b.type, shown.text, null, b)], written(b, Core));
    return [shown, { id: b.id, type: 'p', text: tag, fullwidth: b.fullwidth }];
  }

  /** A paragraph's, heading's or item's words. One with none has nothing to show, but a heading or an item is still there. */
  function taggedPlain(b, Core) {
    var text = taggedText(b.variants[0], Core).trim();
    if (!text && !b.fullwidth && !KEPT_EMPTY.test(b.type)) return [];
    return [shell(b, b.type, b.type === 'p' && /^#{1,6}$/.test(text) ? '\\' + text : text)];
  }

  /** A block of the draft as those the file has for it, one or two: none for a paragraph with nothing in it, which no file has. */
  function taggedBlock(b, Core) {
    if (Object.prototype.hasOwnProperty.call(WHOLE, b.type)) return b.ghosted ? [hidden(b, Core)] : taggedWhole(b, Core);
    return b.ghosted || b.variants.length > 1 ? taggedLine(b, Core) : taggedPlain(b, Core);
  }

  /** The outline's note on a paragraph, tagged; the comment alone where even that wouldn't give it back. */
  function taggedNote(note, Core) {
    return shownAs({ kind: 'outline' }, between('{>>', note, '<<}'), note, function (out) {
      return Own.restore(out, Core).notes[0] === note;
    }) || '{>>' + safe(note) + '<<}';
  }

  function taggedMarkdown(blocks, Core, notes) {
    return Core.cleanMarkdownOf(blocks.reduce(function (all, b) {
      var out = taggedBlock(b, Core);
      if (out.length && notes[b.id]) out[0].text += ' ' + taggedNote(notes[b.id], Core);
      return all.concat(out);
    }, []));
  }

  /** Whether a draft has a piece that is the writer's own and no plain Markdown: a take, ghosted words, a note, a new thought. */
  function hasOwn(blocks, Core, notes) {
    return blocks.some(function (b) {
      return b.ghosted || b.variants.length > 1 || notes[b.id] || (b.type !== 'code' && Core.parseInlineTokens(b.variants[0]).some(function (tok) { return tok.kind !== 'text'; }));
    });
  }

  /** The draft as CriticMarkup; opts.paragraphNotes is the outline's [{ blockId, note }]. */
  function markdown(doc, Core, opts) {
    if (!doc || !Array.isArray(doc.blocks)) return '';
    var notes = notesById(opts && opts.paragraphNotes);
    if (hasOwn(doc.blocks, Core, notes)) return taggedMarkdown(doc.blocks, Core, notes);
    return Core.cleanMarkdownOf(doc.blocks.map(function (b) { return plainBlock(b, Core); }).filter(Boolean));
  }

  var WriteOnCritic = { markdown: markdown };

  root.WriteOnCritic = WriteOnCritic;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCritic;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
