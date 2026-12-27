/*
 * Write_On's side and margin notes (ADR 0037; stream #188, app-split step 6 part 24): a note's piece
 * on the page, its editor, and adding one. A note's rules (how it is read and written) are
 * src/notes.js. What these store is pinned by tests/notes-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before init.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Notes = root.WriteOnNotes;

  function install(app) {
    var state = app.state;
    var el = app.el;
    var activeDoc = app.activeDoc;
    var findBlock = app.findBlock;
    var isWholeBlock = app.isWholeBlock;
    var appendFormattedRuns = app.appendFormattedRuns;
    var splitEditableSelectionMarkdown = app.splitEditable;
    var positionFloatingElement = app.positionFloatingElement;
    var clearBrowserSelection = app.clearBrowserSelection;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;

    /**
     * A side note (numbered) or margin note on the page (writing help 14): one piece the caret steps
     * over, its words shown in the right margin, or inline under the line on a narrow screen. The
     * numbers are CSS counters, so they follow the page's order. Clicking it opens the note's editor.
     */
    function noteSpan(tok) {
      var span = document.createElement('span');
      span.className = 'wo-note wo-note-' + tok.style;
      span.setAttribute('contenteditable', 'false');
      span.setAttribute('data-note-style', tok.style);
      span.setAttribute('data-note-text', encodeURIComponent(tok.text));
      span.title = (tok.style === 'side' ? 'Side note' : 'Margin note') + ': click to edit';
      var ref = document.createElement('sup');
      ref.className = 'wo-note-ref';
      var body = document.createElement('span');
      body.className = 'wo-note-body';
      appendFormattedRuns(body, tok.text);
      span.appendChild(ref);
      span.appendChild(body);
      return span;
    }

    function isNoteToken(t) {
      return t.kind === 'note';
    }

    /** The notes in a block's showing take, in order, each with where it sits in the raw text. */
    function noteTokensOf(blk) {
      return Core.parseInlineTokens(blk.variants[blk.activeVariant] || '').filter(isNoteToken);
    }

    function noteSpansOf(blockId) {
      return el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blockId + '"] .wo-editable .wo-note');
    }

    function openNotePopover(blockId, index) {
      var blk = findBlock(activeDoc(), blockId);
      var tok = blk ? noteTokensOf(blk)[index] : null;
      if (!tok) return;
      closeAllPopoversExcept('notePopover');
      state.noteTarget = { blockId: blockId, index: index };
      el('noteInput').value = tok.text;
      el('noteMarginCheck').checked = tok.style === 'margin';
      el('notePopover').classList.remove('wo-hidden');
      var span = noteSpansOf(blockId)[index];
      if (span) positionFloatingElement(el('notePopover'), span.getBoundingClientRect(), false);
      el('noteInput').focus();
    }

    /** The note editor's words and kind written back into the draft, or the note taken out (remove). */
    function applyNotePopover(remove) {
      var target = state.noteTarget;
      var blk = target ? findBlock(activeDoc(), target.blockId) : null;
      var tok = blk ? noteTokensOf(blk)[target.index] : null;
      if (!tok) return false;
      var raw = blk.variants[blk.activeVariant] || '';
      var note = remove ? '' : Notes.markup(el('noteMarginCheck').checked ? 'margin' : 'side', Notes.clean(el('noteInput').value));
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = raw.slice(0, tok.start) + note + raw.slice(tok.end);
      closeAllPopoversExcept(null);
      renderSingleBlock(blk.id);
      saveToStorage();
      return true;
    }

    /** The block, the words before and after, and the words selected, where a note goes. */
    function notePlace(blk, range) {
      var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + blk.id + '"] .wo-editable');
      if (editable && range && editable.contains(range.startContainer)) return splitEditableSelectionMarkdown(editable, range);
      return { beforeMd: blk.variants[blk.activeVariant] || '', selectedMd: '', afterMd: '' };
    }

    /**
     * A side or margin note around the selected words, or an empty one at the caret (else at the
     * paragraph's end), straight after the word before it; its editor opens.
     */
    function addNote(style, blockId, range) {
      var blk = findBlock(activeDoc(), blockId || state.activeBlockId);
      if (!blk || isWholeBlock(blk)) return null;
      var parts = notePlace(blk, range);
      var lead = parts.beforeMd.replace(/[ \t]+$/, ''); // a line break before the note stays
      var gap = lead !== parts.beforeMd && /^[\p{L}\p{N}]/u.test(parts.afterMd) ? ' ' : '';
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = lead + Notes.markup(style, Notes.clean(Notes.withoutThoughts(parts.selectedMd))) + gap + parts.afterMd;
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      clearBrowserSelection();
      renderSingleBlock(blk.id);
      saveToStorage();
      openNotePopover(blk.id, Core.parseInlineTokens(lead).filter(isNoteToken).length);
      return blk.id;
    }

    function addNoteFromContext(style) {
      var t = state.contextTarget || {};
      var range = t.selectionInfo && !t.selectionInfo.multiBlock ? t.selectionInfo.range : t.caretRange;
      closeAllPopoversExcept(null);
      addNote(style, t.blockId, range);
    }

    function bind() {
      el('noteApplyBtn').addEventListener('click', function () { applyNotePopover(false); });
      el('noteDeleteBtn').addEventListener('click', function () { applyNotePopover(true); });
      el('noteCloseBtn').addEventListener('click', function () { closeAllPopoversExcept(null); });
      el('ctxSideNoteBtn').addEventListener('click', function () { addNoteFromContext('side'); });
      el('ctxMarginNoteBtn').addEventListener('click', function () { addNoteFromContext('margin'); });
    }

    return {
      noteSpan: noteSpan,
      openNotePopover: openNotePopover,
      addNote: addNote,
      bind: bind
    };
  }

  root.WriteOnNotesUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
