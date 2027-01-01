/*
 * Write_On's notes to develop and terms on the page (ADR 0097, ADR 0037): [? find it] and [= sill] drawn once the
 * caret leaves the paragraph they were typed or changed in, never while it is there; and kept off paper, with the
 * space that would be left where a note was (src/note-gaps.js). How they read is src/flow-marks.js's and
 * src/inline-runs.js's; what they are drawn as, src/inline-render-ui.js's; out of sight in Write, src/tucked-notes-ui.js's.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var FlowMarks = root.WriteOnFlowMarks;
  var Gaps = root.WriteOnNoteGaps;
  var InlineRuns = root.WriteOnInlineRuns;
  var Places = root.WriteOnWordPlaces;

  var DRAWN = '.wo-develop, .wo-term';
  /** What a mark may be in that is written from what it keeps, not from what it shows. */
  var KEEPERS = '.wo-alt, .wo-ghost, .wo-note, .wo-term, .wo-develop';

  /** Each note and term the Markdown holds in its own words, as it is written, in no order that means anything. */
  function written(md) {
    return Core.parseInlineTokens(md).reduce(function (out, tok) {
      var words = { text: tok.value, newthought: tok.text }[tok.kind] || '';
      return out.concat(InlineRuns.whole(InlineRuns.parseInlineRuns(words)).map(function (r) {
        return r.develop || (r.term ? r.term.open + r.term.text + ']' : '');
      }));
    }, Core.termsAcross(md)).filter(Boolean).sort();
  }

  function install(app) {
    /** Whether the notes and terms drawn in a paragraph are no longer those its words hold. */
    function isBehind(box) {
      var drawn = Array.from(box.querySelectorAll(DRAWN)).filter(function (mark) { return !mark.parentElement.closest(KEEPERS); });
      if (box.classList.contains('wo-code') || (!drawn.length && !FlowMarks.mayHold(box.textContent))) return false;
      var was = drawn.map(function (mark) { return app.serializeDomNodes(mark); }).sort();
      return JSON.stringify(was) !== JSON.stringify(written(app.serializeDomNodes(box, true)));
    }

    function onLeave(ev) {
      var box = ev.target;
      if (box === document.activeElement) return; // the window was left, not the paragraph
      if (box.classList.contains('wo-editable') && isBehind(box)) app.renderSingleBlock(box.getAttribute('data-block-id'));
    }

    /* ---- Paper ---- */

    /** A cell shows its words once the caret leaves it, and a paragraph being typed in is drawn, its caret kept. */
    function drawWhereCaretIs() {
      var box = Places.placeOf(document.activeElement);
      if (!box) return;
      if (Places.isCell(box)) return void box.blur();
      if (!isBehind(box)) return;
      var id = box.getAttribute('data-block-id');
      var caret = app.caretOffsetIn(box);
      app.renderSingleBlock(id);
      if (caret >= 0) app.placeCaretAt(app.blockEditable(id), caret);
    }

    /** Whether a block has words but none that leave the app: a note is all it is. */
    function isOnlyNotes(block) {
      return Boolean(block) && !Core.resolveCleanBlocks({ blocks: [block] }).length;
    }

    function toPaper() {
      Gaps.open(app.el('editorContainer'));
      drawWhereCaretIs();
      var page = app.el('editorContainer');
      var boxes = new Set(Array.from(page.querySelectorAll('.wo-develop')).map(function (note) { return Places.placeOf(note); }));
      boxes.forEach(function (box) {
        Gaps.close(box);
        var node = box.closest('.wo-block');
        node.classList.toggle('is-only-notes', isOnlyNotes(app.findBlock(app.activeDoc(), node.getAttribute('data-block-id'))));
      });
    }

    function fromPaper() {
      Gaps.open(app.el('editorContainer'));
      app.tuckedNotesUi.follow(); // in Write the notes are out of sight on the screen too
    }

    function bind() { app.el('editorContainer').addEventListener('focusout', onLeave); }

    /** toPaper as the page turns to paper and fromPaper as it turns back: src/citation-ui.js hears the browser say so. */
    return { bind: bind, toPaper: toPaper, fromPaper: fromPaper };
  }

  root.WriteOnFlowMarksUi = { install: install };
})(globalThis);
