/*
 * Write_On's shorter take (ADR 0037; the focused-writing review's FW-11, stream #259, F2). The Lab's
 * "Try a shorter take" makes a copy of a long sentence for the writer to shorten. This part dresses
 * the takes list for that: a line saying what to do, the sentence as written above its copy, each
 * with its word count, the caret in the copy, "Keep the shorter take" and Cancel, which takes the
 * copy away. A UI part: app.js builds the app context and calls install(app) once; the takes list
 * itself is app.js's, which marks its target `shorter` here and calls dress() when it has drawn or
 * changed the list. The words are src/alternatives.js's (SHORTER_NOTE, KEEP_SHORTER, shorterLabel).
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;

  /** The part, wired to the app context. Returns open (the Lab's remedy) and dress (after each drawing). */
  function install(app) {
    var el = app.el;
    var state = app.state;

    function rows() {
      return Array.prototype.slice.call(el('altOptionsList').querySelectorAll('.wo-alt-option-row'));
    }

    function inputOf(row) {
      return row.querySelector('.wo-alt-option-input');
    }

    /** A copy's box as tall as its words (a sentence of 27 words runs to several lines). */
    function fit(input) {
      input.style.height = 'auto';
      input.style.height = input.scrollHeight + 'px';
    }

    /** Each row says which it is and how long: "as written · 27 words", "yours · 16 words · showing". */
    function labelRows() {
      rows().forEach(function (row, i) {
        var showing = row.classList.contains('is-active');
        row.classList.add('is-multiline');
        row.querySelector('.wo-alt-prov').textContent = Alternatives.shorterLabel(i, inputOf(row).value, showing);
        if (i === 1 && showing) el('altSettleBtn').textContent = Alternatives.KEEP_SHORTER;
      });
    }

    /**
     * Dress the takes list when it is a shorter take's, and undress it when it is not: the line that
     * says what to do, Cancel, the rows' labels and the main button's name.
     */
    function dress() {
      var on = Boolean(state.altTarget && state.altTarget.shorter);
      el('altShorterNote').classList.toggle('wo-hidden', !on);
      el('altCancelBtn').classList.toggle('wo-hidden', !on);
      el('altPopover').classList.toggle('is-shorter', on);
      el('altShorterNote').textContent = on ? Alternatives.SHORTER_NOTE : '';
      if (on) labelRows();
    }

    /**
     * The Lab's remedy, once the take is made and its list is open: mark the list a shorter take's,
     * draw it so, and put the caret at the end of the copy.
     */
    function open() {
      state.altTarget.shorter = true;
      app.renderAltPopoverContent();
      var copy = inputOf(rows()[1]);
      copy.classList.remove('wo-hidden');
      copy.focus();
      copy.setSelectionRange(copy.value.length, copy.value.length);
      // A paragraph's takes are sized by the list itself (they lie over the text as it will print).
      if (state.altTarget.mode === 'inline') rows().forEach(function (row) { fit(inputOf(row)); });
      app.positionAltPopover();
    }

    /** Cancel: the sentence (or paragraph) is as written again, with no take; Undo brings the copy back. */
    function cancel() {
      var target = state.altTarget;
      app.pushUndoSnapshot();
      if (target.mode === 'inline') {
        var ctx = app.getAltTokenContext(target.blockId, target.altId);
        ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: ctx.token.options[0] };
        app.commitInlineTokens(target.blockId, ctx.tokens);
      } else {
        var blk = app.findBlock(app.activeDoc(), target.blockId);
        blk.variants = [blk.variants[0]];
        blk.activeVariant = 0;
        app.renderSingleBlock(blk.id);
        app.scheduleSave();
      }
      state.altTarget = null;
      el('altPopover').classList.add('wo-hidden');
      app.refreshStatsAndLabIndicators();
    }

    el('altCancelBtn').addEventListener('click', cancel);
    el('altOptionsList').addEventListener('input', function (ev) {
      if (!state.altTarget || !state.altTarget.shorter) return;
      if (state.altTarget.mode === 'inline') fit(ev.target);
      labelRows();
    });

    return { open: open, dress: dress };
  }

  root.WriteOnShorterTakeUi = { install: install };
})(globalThis);
