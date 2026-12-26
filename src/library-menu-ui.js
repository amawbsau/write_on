/*
 * Write_On: a phone's "•••" in the Library's head (stream #259, slice L1; the owner's request of
 * 26 December 2026, "more drafts on a phone's Library"). On a phone the Library's foot ("Back up
 * all drafts", "Restore from a backup…" and when the drafts were last backed up) is not drawn under
 * the list: the same block, with the same buttons, opens as a small menu from "•••", so the list
 * runs to the phone's bar (src/styles/library-phone.css draws it; wider than a phone the block is
 * the foot it was and "•••" is not shown). Two things the menu adds: "•••" carries a dot and says
 * "backup due" when one is, and the week's law (a law a week, src/law-week.js) is opened from here,
 * because the Library's weekly line is not shown on a phone. A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once.
 */
(function (root) {
  'use strict';

  var LawWeek = root.WriteOnLawWeek;

  function install(app) {
    var state = app.state;
    var el = app.el;
    var more = el('libraryMoreBtn');
    var box = el('draftsBackup');

    function isOpen() {
      return box.classList.contains('is-open');
    }

    /** The menu's entry for the week's law: "This week: Category…", or the course's last line once it is done. */
    function renderWeek() {
      var now = LawWeek.current(state.settings.lawWeek, new Date());
      var words = '';
      if (now) words = now.finished ? now.line : 'This week: ' + now.law.title + '…';
      el('lawWeekMenuBtn').classList.toggle('wo-hidden', !now);
      el('lawWeekMenuBtn').textContent = words;
    }

    function show(open) {
      box.classList.toggle('is-open', open);
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
      document[open ? 'addEventListener' : 'removeEventListener']('pointerdown', pressedOutside, true);
    }

    function open() {
      renderWeek();
      show(true);
      el('backupDraftsBtn').focus();
    }

    /** Closed; with `refocus`, the focus back on "•••" (Esc, and an entry chosen: its button is no longer shown). */
    function close(refocus) {
      if (!isOpen()) return;
      show(false);
      if (refocus) more.focus();
    }

    function pressedOutside(ev) {
      if (!box.contains(ev.target) && !more.contains(ev.target)) close(false);
    }

    /** Esc closes the menu and not the Library with it. */
    function escape(ev) {
      if (ev.key !== 'Escape' || !isOpen()) return;
      ev.preventDefault();
      ev.stopPropagation();
      close(true);
    }

    /** An entry pressed: the menu closes, and the week's law opens with "•••" to go back to. */
    function chosen(ev) {
      var entry = ev.target.closest('button');
      if (!entry || !isOpen()) return;
      close(true);
      if (entry.id === 'lawWeekMenuBtn') app.openLawWeek(more);
    }

    /** A backup is due, or no longer: the dot on "•••", and its name for a screen reader. */
    function setDue(due) {
      more.classList.toggle('is-due', due);
      more.setAttribute('aria-label', due ? 'Library options, backup due' : 'Library options');
    }

    /** The Library opened or closed, or the window resized: the menu shut, the search's hint the width's. */
    function refresh() {
      close(false);
      el('draftsSearchInput').placeholder = app.phoneWidth() ? 'Search…' : 'Search drafts…';
    }

    more.addEventListener('click', function () {
      if (isOpen()) close(true);
      else open();
    });
    more.addEventListener('keydown', escape);
    box.addEventListener('keydown', escape);
    box.addEventListener('click', chosen);
    root.addEventListener('resize', refresh);

    return { setDue: setDue, refresh: refresh };
  }

  root.WriteOnLibraryMenuUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
