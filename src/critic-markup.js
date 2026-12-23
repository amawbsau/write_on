/*
 * Write_On's CriticMarkup export (writing help WH14c, issue #22)
 * The draft with what is still open in it, for review in a tool that reads CriticMarkup: each open
 * alternative is a substitution from the take not chosen to the take showing ({~~old~>new~~}, with
 * any further takes in a comment), ghosted words a deletion ({--words--}), and side, margin and
 * paragraph notes comments ({>>note<<}). Accepting every change gives the settled text the Markdown
 * export gives; rejecting them brings back the other takes and the ghosted words. CriticMarkup
 * can't nest, so a paragraph with other takes, or a ghosted one, goes out as its clean text inside
 * one mark. Code blocks go out as written. Pure: the draft, Core and the paragraph notes in, the
 * text out; Core's clean Markdown writes the blocks around the marks.
 */
(function (root) {
  'use strict';

  var Notes = root.WriteOnNotes || require('./notes.js');
  var KEEP = ['fullwidth', 'indent', 'start', 'lang'];

  /** Text that can't close a mark early: a space breaks any ~> or closing mark inside it. */
  function safe(text) {
    return String(text).replace(/~>/g, '~ >').replace(/(~~|--|<<|\+\+)\}/g, function (m) {
      return m[0] + ' ' + m.slice(1);
    });
  }

  function comment(text) {
    return text ? '{>>' + safe(text) + '<<}' : '';
  }

  function change(old, now) {
    if (old === now) return now;
    if (!old) return '{++' + safe(now) + '++}';
    if (!now) return '{--' + safe(old) + '--}';
    return '{~~' + safe(old) + '~>' + safe(now) + '~~}';
  }

  function otherTakes(rest) {
    if (!rest.length) return '';
    return comment((rest.length === 1 ? 'Another take: ' : 'Other takes: ') + rest.join(' | '));
  }

  /** Takes ([string]) with the one showing at active: a change from the first other take, then the rest. */
  function choice(options, active) {
    var at = Math.max(0, Math.min(active || 0, options.length - 1));
    var others = options.filter(function (o, i) { return i !== at; });
    return change(others[0], options[at]) + otherTakes(others.slice(1));
  }

  function tokenText(tok) {
    if (tok.kind === 'text') return tok.value;
    if (tok.kind === 'ghost') return change(tok.text.trim() ? tok.text : '', '');
    if (tok.kind === 'alt') return choice(tok.options, tok.active);
    if (tok.kind === 'note') return comment(Notes.clean(tok.text));
    return tok.text;
  }

  function inline(raw, Core) {
    return Core.parseInlineTokens(raw).map(tokenText).join('').replace(/[ \t]{2,}/g, ' ').trim();
  }

  /** A table's shown take, each cell's own takes, ghosts and notes marked; a ghosted table is left out, as code is. */
  function tableText(raw, Core) {
    var Tables = root.WriteOnTables || require('./tables.js');
    return Tables.map(raw, function (cell) { return inline(cell, Core); });
  }

  /** The blocks whose text is kept whole, and left out when ghosted: (shown text, Core) → text. */
  var WHOLE = {
    code: function (raw) { return String(raw || ''); },
    table: tableText,
    hr: function () { return '---'; }
  };

  /** A block's text with its marks: '' when it has none to show. */
  function blockText(b, Core) {
    var clean = function (raw) { return Core.resolveInlineClean(raw || ''); };
    var idx = Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1));
    var whole = Object.prototype.hasOwnProperty.call(WHOLE, b.type) ? WHOLE[b.type] : null;
    if (whole) return b.ghosted ? '' : whole(b.variants[idx], Core);
    if (b.ghosted) return change(clean(b.variants[idx]), '');
    if (b.variants.length > 1) return choice(b.variants.map(clean), idx);
    return inline(b.variants[idx], Core);
  }

  function notesById(list) {
    var out = {};
    (Array.isArray(list) ? list : []).forEach(function (n) {
      if (n && n.blockId && n.note) out[n.blockId] = n.note;
    });
    return out;
  }

  function markedBlock(b, Core, notes) {
    var text = blockText(b, Core);
    if (!text) return null;
    if (notes[b.id]) text += ' ' + comment(notes[b.id]);
    var out = { id: b.id, type: b.type || 'p', text: text };
    KEEP.forEach(function (key) {
      if (b[key] || b[key] === 0) out[key] = b[key];
    });
    return out;
  }

  /** The draft as CriticMarkup; opts.paragraphNotes is the outline's [{ blockId, note }]. */
  function markdown(doc, Core, opts) {
    if (!doc || !Array.isArray(doc.blocks)) return '';
    var notes = notesById(opts && opts.paragraphNotes);
    var blocks = doc.blocks.map(function (b) { return markedBlock(b, Core, notes); }).filter(Boolean);
    return Core.cleanMarkdownOf(blocks);
  }

  var WriteOnCritic = { markdown: markdown };

  root.WriteOnCritic = WriteOnCritic;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCritic;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
