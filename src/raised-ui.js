/*
 * Write_On's raised and lowered words as they are typed (ADR 0096, ADR 0037): m^2^ and H~2~O drawn once the
 * caret leaves their paragraph, as a typed citation is; and letters typed at either edge of a raised or
 * lowered word, or of a drawn note to develop or term (ADR 0097), which a browser would put in it, put beside
 * it. How they read is src/inline-runs.js's; how they are drawn and read back, src/inline-render-ui.js's and
 * src/inline-read-ui.js's.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns;
  var Places = root.WriteOnWordPlaces;

  /** What on the page is no typed text: its own pieces, code, and words already drawn raised or lowered. */
  var DRAWN = '.wo-alt, .wo-ghost, .wo-note, .wo-cite, .wo-math, .wo-inline-image, .wo-esc, code, sup, sub';

  /** Whether a paragraph holds marks typed and not yet drawn. */
  function hasTyped(box) {
    if (box.classList.contains('wo-code') || !/[~^]/.test(box.textContent)) return false;
    var copy = box.cloneNode(true);
    Array.from(copy.querySelectorAll(DRAWN)).forEach(function (node) { node.replaceWith(' '); });
    return InlineRuns.parseInlineRuns(copy.textContent).some(function (run) { return run.script; });
  }

  var EDGED = ['sup:not([class])', 'sub', '.wo-develop', '.wo-term'].map(function (mark) { return '.wo-editable ' + mark; }).join(', ');

  /** The raised or lowered words, the note or the term round the caret, and the letters before it in them and after it; null when it is in none. */
  function wordsRound(sel) {
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    var range = sel.getRangeAt(0);
    var at = range.startContainer;
    var script = (at.nodeType === 1 ? at : at.parentElement || document.body).closest(EDGED);
    return script && Object.assign({ script: script }, Places.shownBeside(script, range));
  }

  /** The caret beside the words, before them or after, in a place of no width: next to them alone it would still be in them. */
  function stepOut(sel, script, after) {
    var place = document.createTextNode('\u200B');
    script.parentNode.insertBefore(place, after ? script.nextSibling : script);
    sel.collapse(place, 1);
  }

  function install(app) {
    var owed = 0; // letters just deleted at the end of raised or lowered words: as many typed there are theirs

    function onLeave(ev) {
      var box = ev.target;
      if (box === document.activeElement) return; // the window was left, not the paragraph
      if (box.classList.contains('wo-editable') && hasTyped(box)) app.renderSingleBlock(box.getAttribute('data-block-id'));
    }

    /** Whether what is typed belongs in the words: it puts right what was just deleted there. */
    function putsRight(ev) {
      return owed > 0 && /^[\p{L}\p{N}+\u2212-]$/u.test(ev.data || '');
    }

    function onTyping(ev) {
      if (!/^insert(?:Text|CompositionText)$/.test(ev.inputType) && ev.type !== 'compositionstart') return;
      var sel = window.getSelection();
      var round = wordsRound(sel);
      if (!round || (round.before && round.after)) return;
      if (round.before && putsRight(ev)) owed -= 1;
      else if (round.before || round.after) stepOut(sel, round.script, Boolean(round.before));
    }

    function onInput(ev) {
      if (/^delete/.test(ev.inputType || '')) owed = wordsRound(window.getSelection()) ? owed + 1 : 0;
    }

    function forget() { owed = 0; }

    function bind() {
      var page = app.el('editorContainer');
      page.addEventListener('focusout', onLeave);
      page.addEventListener('beforeinput', onTyping, true);
      page.addEventListener('compositionstart', onTyping, true);
      page.addEventListener('input', onInput);
      page.addEventListener('focusin', forget);
      page.addEventListener('mousedown', forget);
    }

    return { bind: bind };
  }

  root.WriteOnRaisedUi = { install: install };
})(globalThis);
