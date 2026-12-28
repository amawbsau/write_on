/*
 * Write_On's help in focus mode (ADR 0037; stream #188, app-split step 6 part 32; EN-06, ADR 0049): the line being
 * written held two-fifths down the page, the rest dimmed to the paragraph or the sentence, and their two settings.
 * The rules are src/typewriter.js's. It asks the app context for what it uses when it runs.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Typewriter = root.WriteOnTypewriter;

  function install(app) {
    var state = app.state;
    var el = app.el;

    /** Focus mode's typewriter scrolling and dimming as they are now (EN-06, src/typewriter.js): both only in focus mode. */
    function focusHelp() {
      return Typewriter.active(state.settings, state.settings.chrome === 'minimal');
    }

    function canPaintSentence() {
      return Boolean(window.CSS && window.CSS.highlights) && typeof window.Highlight === 'function';
    }

    /** The page's root says what focus mode does, for the stylesheet; without the highlight a sentence needs, the paragraph is kept lit. */
    function applyFocusHelp() {
      var help = focusHelp();
      var html = document.documentElement;
      var dim = help.dim === 'sentence' && !canPaintSentence() ? 'paragraph' : help.dim;
      if (help.typewriter) html.setAttribute('data-typewriter', 'on');
      else html.removeAttribute('data-typewriter');
      if (dim === 'off') html.removeAttribute('data-focus-dim');
      else html.setAttribute('data-focus-dim', dim);
      paintCurrentSentence();
    }

    function prefersReducedMotion() {
      return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    /** Typewriter scrolling (EN-06): the line being written is held two-fifths down the writing area, smoothly unless the system asks for less motion. */
    function holdWritingLine() {
      var sel = focusHelp().typewriter ? app.pageSelection() : null;
      if (!sel) return;
      var rect = app.caretRect(sel);
      var area = app.visibleWritingArea();
      var scroller = el('pageContainer');
      var top = Typewriter.scrollTo({
        caretTop: rect.top,
        caretBottom: rect.bottom,
        areaTop: area.top,
        areaBottom: area.bottom,
        scrollTop: scroller.scrollTop,
        maxScroll: scroller.scrollHeight - scroller.clientHeight
      });
      if (top !== null) scrollPageTo(top);
    }

    /**
     * The page scrolled to `top`, smoothly unless the system asks for less motion; at once (`atOnce`)
     * where the keyboard's own scroll (keepCaretInView) would cut a smooth one short.
     */
    function scrollPageTo(top, atOnce) {
      var scroller = el('pageContainer');
      if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: top, behavior: Typewriter.behavior(atOnce || prefersReducedMotion()) });
      else scroller.scrollTop = top;
    }

    /** The range of `editable`'s text from `start` to `end`, counted in characters. */
    function textRange(editable, start, end) {
      var walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      var range = document.createRange();
      var seen = 0;
      var begun = false;
      for (var node = walker.nextNode(); node; node = walker.nextNode()) {
        var next = seen + node.nodeValue.length;
        if (!begun && start <= next) {
          range.setStart(node, start - seen);
          begun = true;
        }
        if (begun && end <= next) {
          range.setEnd(node, end - seen);
          return range;
        }
        seen = next;
      }
      return null;
    }

    /** Dimming to the sentence (EN-06): mark the sentence that holds the caret, so the stylesheet can leave it lit. */
    function paintCurrentSentence() {
      if (!canPaintSentence()) return;
      window.CSS.highlights.delete('wo-current-sentence');
      var sel = focusHelp().dim === 'sentence' ? app.pageSelection() : null;
      var node = sel && (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentNode);
      var editable = node && node.closest('.wo-editable');
      if (!editable) return;
      var span = Typewriter.sentenceAt(editable.textContent, app.caretOffsetIn(editable));
      var range = span && textRange(editable, span.start, span.end);
      if (range) window.CSS.highlights.set('wo-current-sentence', new window.Highlight(range));
    }

    function bindFocusHelp() {
      el('editorContainer').addEventListener('input', holdWritingLine);
      el('editorContainer').addEventListener('keyup', holdWritingLine);
      el('editorContainer').addEventListener('input', paintCurrentSentence); // the sentence grows as it is typed
      document.addEventListener('selectionchange', paintCurrentSentence);
      el('settingTypewriter').addEventListener('change', function (e) {
        state.settings.typewriter = Boolean(e.target.checked);
        app.saveSettings();
      });
      el('settingFocusDim').addEventListener('change', function (e) {
        Object.assign(state.settings, Typewriter.chooseDim(e.target.value)); // a choice from now on (ADR 0068)
        app.saveSettings();
      });
    }

    return {
      applyFocusHelp: applyFocusHelp,
      bindFocusHelp: bindFocusHelp,
      focusHelp: focusHelp,
      holdWritingLine: holdWritingLine,
      scrollPageTo: scrollPageTo
    };
  }

  root.WriteOnFocusHelpUi = { install: install };
})(globalThis);
