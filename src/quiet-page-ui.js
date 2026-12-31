/*
 * Write_On: the quiet page, on the page (focused writing review FW-05 to FW-09 and FW-16;
 * docs/adr/0068). A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app)
 * once, then bind(). It rests the bar while the text is typed in and brings it back (the mouse, a
 * pause, Esc, the palette, the focus moving into the bar, a tap outside the text); keeps room under
 * the line being written; draws the foot of a draft, with the ways to read it back, and the Lab's
 * "Back to writing"; sets the line's length; and puts the caret after a draft's last block when the
 * empty page under it is clicked. The rules and the words are quiet-page.js.
 */
(function (root) {
  'use strict';

  var Quiet = root.WriteOnQuietPage;
  var Commands = root.WriteOnCommands;

  var RESTING = 'wo-bar-resting';
  /** Where a tap or the focus brings the bar back: the bar itself and focus mode's corners and dock. */
  var CHROME = '.wo-topbar, #minimalHud';
  /** The empty page under a draft: the sheet, its foot and the scroll area themselves, never something on them. */
  /** What the resting bar still shows, so still takes a press: the dimmed title and nib, a save that needs the writer. */
  var SHOWN_AT_REST = '#docTitleInput, .wo-brand, .wo-save-wrap';
  var UNDER_THE_TEXT = ['pageContainer', 'pageView', 'pageFootArea'];

  function install(app) {
    var el = app.el;
    var state = app.state;
    var html = document.documentElement;
    var mouse = null; // where the mouse last was: a move that goes nowhere is the page shifting under it
    var keepCaret = false; // the press that brought the resting bar back: its mousedown moves no focus
    var tapped = false; // the last press was a finger's: the browser makes up one mouse move after it
    var onlyWakes = false; // that press, on a control the resting bar had faded: its click presses nothing

    /* The bar rests (FW-06, FW-07) --------------------------------------------------------------- */

    var bar = Quiet.rest({
      now: function () { return Date.now(); },
      set: function (fn) { return setTimeout(fn, Quiet.WAKE_AFTER_MS); },
      clear: function (id) { clearTimeout(id); },
      change: function (resting) { html.classList.toggle(RESTING, resting); }
    });

    function inText(node) {
      return Boolean(node && node.closest && node.closest('#editorContainer'));
    }

    function onTyped(ev) {
      if (!inText(ev.target)) return;
      var after = Quiet.restAfter(state.settings, state.settings.chrome === 'minimal');
      if (after !== null) bar.typed(after);
      keepRoom();
    }

    function onMouseMove(ev) {
      var moved = !mouse || mouse.x !== ev.screenX || mouse.y !== ev.screenY;
      mouse = { x: ev.screenX, y: ev.screenY };
      if (moved && !tapped) bar.wake();
      tapped = false;
    }

    function onKeydown(ev) {
      if (ev.key === 'Escape' || Commands.isPaletteKey(ev)) bar.wake();
    }

    /**
     * A press outside the text: by touch, the tap on the page's edge or the dimmed title. A tap on
     * the resting bar only brings it back, so it must not take the caret (and the keyboard) away.
     */
    function onPointerDown(ev) {
      tapped = ev.pointerType === 'touch';
      keepCaret = bar.resting() && Boolean(ev.target.closest(CHROME));
      onlyWakes = keepCaret && !ev.target.closest(SHOWN_AT_REST);
      if (!inText(ev.target)) bar.wake();
    }

    function onMouseDown(ev) {
      if (keepCaret) ev.preventDefault();
      keepCaret = false;
    }

    /** A mouse left over a faded control presses it with no move first: that click only brought the bar back. */
    function onClick(ev) {
      if (onlyWakes && ev.target.closest(CHROME)) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      onlyWakes = false;
    }

    function onFocusIn(ev) {
      if (ev.target.closest(CHROME)) bar.wake();
    }

    /* Room under the line being written (FW-16) -------------------------------------------------- */

    /** The caret, when it is in the draft's last block: typing at the end. */
    function caretAtTheEnd() {
      var sel = app.pageSelection();
      var node = sel && (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentNode);
      var block = node && node.closest('.wo-block');
      return block && block === el('editorContainer').lastElementChild ? sel : null;
    }

    /** Typing at the end, the caret's line is kept above the band at the foot of the window. Typewriter scrolling holds the line its own way. */
    function keepRoom() {
      var sel = app.typewriterOn() ? null : caretAtTheEnd();
      if (!sel) return;
      var area = app.visibleWritingArea();
      var scroller = el('pageContainer');
      var top = Quiet.roomScroll({
        caretBottom: app.caretRect(sel).bottom,
        areaTop: area.top,
        areaBottom: area.bottom,
        scrollTop: scroller.scrollTop,
        maxScroll: scroller.scrollHeight - scroller.clientHeight
      });
      if (top !== null) app.scrollPageTo(top, app.typingOnTouch()); // by touch at once: the keyboard's own scroll would cut a smooth one short
    }

    /* The foot of a draft, and the way back (FW-05, FW-09) --------------------------------------- */

    /** The foot line as the counts now stand: called when they are worked out, on a pause, never per key. */
    function renderFoot(stats) {
      var line = Quiet.footLine(stats);
      el('pageFoot').classList.toggle('wo-hidden', !line.shown);
      el('pageFootCount').textContent = line.count;
      el('pageFootFindings').textContent = line.findings;
    }

    function backToWriting() {
      app.chooseView('write');
      app.backToCaret();
    }

    /** A click on the empty page under the text types after it (FW-05: "+ Add paragraph" is gone). */
    function onPageClick(ev) {
      if (UNDER_THE_TEXT.indexOf(ev.target.id) === -1 || html.classList.contains('wo-mode-skim')) return;
      var last = el('editorContainer').lastElementChild;
      if (last && ev.clientY < last.getBoundingClientRect().bottom) return;
      app.typeAfterTheDraft();
    }

    /* Settings (FW-06, FW-08) -------------------------------------------------------------------- */

    /** The line's length on the page's root, for the stylesheet. */
    function apply() {
      html.setAttribute('data-measure', Quiet.options(state.settings).lineLength);
    }

    function syncSettingsFields() {
      var o = Quiet.options(state.settings);
      el('settingRestBar').checked = o.restBar;
      el('settingLineLength').value = o.lineLength;
    }

    function fillLengths() {
      Quiet.LENGTHS.forEach(function (id) {
        var option = document.createElement('option');
        option.value = id;
        option.textContent = Quiet.LENGTH_LABELS[id];
        el('settingLineLength').appendChild(option);
      });
    }

    function bindSettings() {
      fillLengths();
      el('settingRestBar').addEventListener('change', function (ev) {
        state.settings.restBar = Boolean(ev.target.checked);
        bar.wake();
        app.saveSettings();
      });
      el('settingLineLength').addEventListener('change', function (ev) {
        state.settings.lineLength = Quiet.options({ lineLength: ev.target.value }).lineLength;
        apply();
        app.saveSettings();
      });
    }

    function bindFoot() {
      el('pageFoot').setAttribute('aria-label', Quiet.FOOT.name);
      el('pageFootLead').textContent = Quiet.FOOT.lead;
      el('pageFootReviewBtn').textContent = Quiet.FOOT.review;
      el('pageFootAloudBtn').textContent = Quiet.FOOT.aloud;
      el('pageFootOutlineBtn').textContent = Quiet.FOOT.outline;
      el('labBackBtn').textContent = '← ' + Quiet.FOOT.back;
      el('labBackBtn').setAttribute('aria-label', Quiet.FOOT.back);
      el('pageFootReviewBtn').addEventListener('click', function () { app.chooseView('review'); });
      el('pageFootAloudBtn').addEventListener('click', function () { el('earPassBtn').click(); });
      el('pageFootOutlineBtn').addEventListener('click', function () { el('spineViewBtn').click(); });
      el('labBackBtn').addEventListener('click', backToWriting);
    }

    function bind() {
      bindSettings();
      bindFoot();
      el('editorContainer').addEventListener('input', onTyped);
      el('editorContainer').addEventListener('keyup', keepRoom); // Enter's new paragraph is no input
      el('pageContainer').addEventListener('click', onPageClick);
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('wheel', bar.wake, { passive: true });
      document.addEventListener('keydown', onKeydown, true);
      document.addEventListener('pointerdown', onPointerDown, true);
      document.addEventListener('mousedown', onMouseDown, true);
      document.addEventListener('click', onClick, true);
      document.addEventListener('focusin', onFocusIn);
    }

    return {
      bind: bind,
      apply: apply,
      syncSettingsFields: syncSettingsFields,
      renderFoot: renderFoot,
      wake: bar.wake,
      /** The bar stepped back before a key is typed (arriving by a link, ADR 0072), where it may rest at all. */
      rest: function () {
        if (Quiet.restAfter(state.settings, state.settings.chrome === 'minimal') !== null) bar.down();
      },
      resting: bar.resting
    };
  }

  root.WriteOnQuietPageUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
