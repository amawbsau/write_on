/*
 * Write_On: arriving by a link, on the page (slice T1 of stream #309; docs/adr/0072). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, read() before the first
 * draw and bind() with the other parts. From `#session=90&theme=tock&back=<address>&draft=<id>`
 * it opens the draft named, shows Write with the bar resting, offers a sprint of that length in one
 * line at the foot of the window (started by its button or the first key in the page, never by the
 * page loading), shows a theme for this visit and one link back. It takes its parameters out of the
 * address once read, and leaves the rest of the fragment (an invitation's, account-ui.js) as it was. What it read is kept here for this visit only: never in the settings, never
 * stored, never sent. It also copies a draft's own link. What may be asked for, and the words, are
 * arrival.js.
 */
(function (root) {
  'use strict';

  var Arrival = root.WriteOnArrival;
  var Sync = root.WriteOnSync;
  var DraftLists = root.WriteOnDraftLists;
  var SettingsView = root.WriteOnSettingsView;

  /** What typing in counts as the first key in the page, as the first launch's line has it. */
  var TYPED_IN = '#editorContainer .wo-editable, #docTitleInput';
  /** On the page's root while the line is at the foot of the window, for whatever shares the foot. */
  var AT_FOOT = 'wo-arrival-foot';

  function install(app) {
    var el = app.el;
    var state = app.state;
    var visit = {}; // what the link asked for: { session, draft, theme, back, view }
    var line = { sprint: false, back: false }; // what the foot's line offers now

    /** Every sync book kept in this browser: a draft may be named by the id the account knows it by. */
    function books() {
      try {
        return Sync.readBooks(localStorage.getItem(Sync.STORAGE_KEY));
      } catch (_) {
        return {};
      }
    }

    /* The link, read once ------------------------------------------------------------------------ */

    /** Ours leave the address, so a reload opens Write_On as usual; the query and the rest of the fragment stay. */
    function clean() {
      var next = Arrival.address(location);
      if (next === null) return;
      try {
        history.replaceState(history.state, '', next);
      } catch (_) {
        // an address that cannot be rewritten stays as it is: nothing starts by itself anyway
      }
    }

    /** A theme the page can draw: a link's word for one may be a pair that follows the device. */
    function themeDrawn(id, dark) {
      return SettingsView.themeFor(SettingsView.resolveTheme(id, dark));
    }

    /** The draft the link named, when it is a draft here that is not deleted. */
    function draftAsked() {
      return visit.draft ? Arrival.draftIn(DraftLists.live(state.docs), visit.draft, books()) : null;
    }

    /** Before the first draw: what the link asked for, its draft made the one shown. */
    function read() {
      visit = Arrival.parse(location.hash, { origin: location.origin });
      clean();
      if (visit.theme && !themeDrawn(visit.theme, false)) delete visit.theme;
      visit.view = visit.session ? 'write' : null;
      line = { sprint: Boolean(visit.session), back: Boolean(visit.back) };
      var id = draftAsked();
      if (!id) return;
      state.activeDocId = id;
      state.draftsList = DraftLists.listOf(app.draftById(id));
    }

    /**
     * A link followed to this page while it is already open changes only the fragment, and the
     * browser loads nothing: the page is loaded again (what is unsaved is saved on the way out,
     * as at any leaving), and arrives by the link as a new tab would.
     */
    function onHashChange() {
      if (Arrival.carries(location.hash)) location.reload();
    }

    /** The recovery copy replaced the drafts after the first draw (ADR 0002): the draft named is looked for again. */
    function settled(source) {
      var id = source === 'recovery' ? draftAsked() : null;
      if (id && id !== state.activeDocId) app.chooseDraft(id);
    }

    /* The line at the foot: the sprint offered, the way back ------------------------------------- */

    function hide(id, hidden) {
      el(id).classList.toggle('wo-hidden', hidden);
    }

    function renderLine() {
      var back = line.back && Boolean(visit.back);
      var shown = line.sprint || back;
      hide('arrivalOffer', !shown);
      document.documentElement.classList.toggle(AT_FOOT, shown);
      ['arrivalLength', 'arrivalDot', 'arrivalStartBtn'].forEach(function (id) { hide(id, !line.sprint); });
      hide('arrivalBackDot', !(line.sprint && back));
      hide('arrivalBackLink', !back);
      el('arrivalOffer').setAttribute('aria-label', line.sprint ? Arrival.OFFER.name : Arrival.OFFER.back);
      if (line.sprint) el('arrivalLength').textContent = Arrival.offerLine(visit.session);
    }

    function clearLine() {
      line = { sprint: false, back: false };
      renderLine();
    }

    function backToThePage() {
      if (!app.backToCaret()) app.skipToPage();
    }

    function startSprint() {
      var minutes = visit.session;
      clearLine();
      app.startSprint(minutes);
    }

    /** The first key in the page starts the sprint offered; either way the line goes. */
    function onInput(ev) {
      if (!ev.target.closest(TYPED_IN) || el('arrivalOffer').classList.contains('wo-hidden')) return;
      if (line.sprint) startSprint();
      else clearLine();
    }

    /** A sprint has ended: its result is said as ever, and the way back is at the foot again. */
    function afterSprint() {
      line = { sprint: false, back: true };
      renderLine();
    }

    /** The two links back: the foot's and the sprint dialog's. Followed only by the writer's click, in this tab. */
    function bindBack() {
      ['arrivalBackLink', 'sprintBackLink'].forEach(function (id) {
        if (!visit.back) return;
        el(id).href = visit.back.href;
        el(id).textContent = Arrival.backLabel(visit.back);
      });
      hide('sprintBackLink', !visit.back);
    }

    /* The visit's theme and view ----------------------------------------------------------------- */

    function renderThemeNote() {
      hide('visitThemeNote', !visit.theme);
      var shown = SettingsView.themeFor(document.documentElement.getAttribute('data-theme'));
      if (visit.theme) el('visitThemeNote').textContent = Arrival.themeNote((shown || themeDrawn(visit.theme, false)).name);
    }

    /** A theme chosen in Settings, the one already chosen included, ends the visit's. */
    function onThemeClick(ev) {
      if (!visit.theme || !ev.target.closest('input')) return;
      delete visit.theme;
      renderThemeNote();
      app.applySettingsToDom();
    }

    /* A draft's own link ------------------------------------------------------------------------- */

    function linkTo(docId) {
      return Arrival.linkTo(location, { id: docId, synced: Arrival.syncedId(books(), docId), desktop: app.isDesktop() });
    }

    function copyLink(docId) {
      var link = linkTo(docId);
      if (!link) return Promise.resolve(false);
      return app.writeClipboard(link.href).then(function () {
        app.showToast(link.note);
        return true;
      });
    }

    function bind() {
      el('arrivalStartBtn').textContent = Arrival.OFFER.start;
      el('arrivalCloseBtn').setAttribute('aria-label', Arrival.OFFER.close);
      el('arrivalCloseBtn').title = Arrival.OFFER.close;
      el('arrivalStartBtn').addEventListener('click', function () {
        startSprint();
        backToThePage();
      });
      el('arrivalCloseBtn').addEventListener('click', function () {
        clearLine();
        backToThePage();
      });
      document.addEventListener('input', onInput);
      root.addEventListener('hashchange', onHashChange);
      el('settingTheme').addEventListener('click', onThemeClick);
      bindBack();
      renderLine();
      renderThemeNote();
      if (visit.session) app.restBar();
    }

    return {
      read: read,
      bind: bind,
      settled: settled,
      afterSprint: afterSprint,
      /** Write, for a visit that came to write, until the writer chooses a view: never stored. */
      view: function () { return visit.view || null; },
      viewChosen: function () { visit.view = null; },
      /** The theme this visit is shown in, or null: the settings keep the writer's own. */
      theme: function () { return visit.theme || null; },
      /**
       * The face and the marker the visit's theme brings (`shown` is the row drawn), or null: for the visit, unsaved.
       * The text's size stays the writer's own: it is what they can read.
       */
      look: function (shown) { return visit.theme ? SettingsView.pairsFor(shown) : null; },
      /** Whether the sprint's offer has the foot of the window: the first launch's line gives way to it. */
      offering: function () { return line.sprint; },
      copyLink: copyLink,
      linkOffered: function () { return Boolean(linkTo('x')); }
    };
  }

  root.WriteOnArrivalUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
