/*
 * The desktop window's own controls in the page (stream #259, slice K2). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once. Without the window's frame,
 * minimise, maximise and close are the page's (EL-17; src/look-ui.js places them), named for a
 * screen reader, maximise as what a press would do now. And the File menu's Open Recent (fq-43),
 * whose list the desktop app draws and answers itself: the page never has it (ADR 0057).
 */
(function (root) {
  'use strict';

  function install(app) {
    var el = app.el;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;

    function act(action, payload) {
      return window.electronAPI.windowAction(action, payload);
    }

    /** "Maximise", or "Restore" while the window is maximised. */
    function nameMaximise(maximised) {
      var btn = el('minWinMaxBtn');
      var name = maximised ? 'Restore' : 'Maximise';
      btn.classList.toggle('is-maximised', maximised);
      if (btn.title === name) return;
      btn.title = name;
      btn.setAttribute('aria-label', name);
    }

    function readState() {
      if (el('minWinControls').classList.contains('wo-hidden')) return;
      Promise.resolve(act('getWindowState')).then(function (ws) { nameMaximise(Boolean(ws && ws.isMaximized)); });
    }

    function wireButtons() {
      el('minWinMinBtn').addEventListener('click', function () { act('minimize'); });
      el('minWinMaxBtn').addEventListener('click', function () { act('maximize'); });
      el('minWinCloseBtn').addEventListener('click', function () { act('close'); });
      // Whoever maximises it (this button, a double-click on the bar, the system's keys), its size changes.
      window.addEventListener('resize', readState);
      // The controls are shown once the page knows it has no frame.
      new MutationObserver(readState).observe(el('minWinControls'), { attributes: true, attributeFilter: ['class'] });
    }

    /** The list opens where the row was; the File menu closes, and its button has the focus when the list goes. */
    function openRecent() {
      var row = el('menuOpenRecent').getBoundingClientRect();
      closeAllPopoversExcept(null);
      el(el('fileMenuBtn').getClientRects().length ? 'fileMenuBtn' : 'mobileMoreBtn').focus();
      act('openRecent', { x: row.left, y: row.top });
    }

    function wireRecent() {
      el('menuOpenRecent').classList.remove('wo-hidden');
      el('menuOpenRecent').addEventListener('click', openRecent);
    }

    if (!window.electronAPI || typeof window.electronAPI.windowAction !== 'function') return;
    wireButtons();
    wireRecent();
  }

  root.WriteOnWindowControlsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
