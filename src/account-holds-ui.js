/*
 * "What your account holds" in Settings' Account tab, and Sync now (stream #259, slice K3; HE-06). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It asks the server for
 * nothing of its own: the drafts are the sync book's, the pages, keys and Readwise what their own parts last
 * read, and Sync now is the pass that runs by itself every minute, run at once. The words are
 * src/account-holds.js. Signed out, opened as a file, or as the desktop app or the iPad's build, it doesn't show.
 */
(function (root) {
  'use strict';

  var Holds = root.WriteOnAccountHolds;
  var Sync = root.WriteOnSync;

  function install(app) {
    var el = app.el;
    var accountUi = app.accountUi;
    var account = accountUi.account;

    function draftsHeld() {
      return Holds.drafts(app.state.docs, Sync.book(accountUi.syncBooks(), account.user.id).map, accountUi.syncItems(), account.draftsRead);
    }

    function rowOf(row) {
      var term = document.createElement('dt');
      var text = document.createElement('dd');
      term.textContent = row.label;
      text.textContent = row.text;
      return [term, text];
    }

    /** Drawn as the Account tab shows, and as any of it changes while it does; never behind a closed Settings. */
    function render() {
      if (!account.user || account.view !== 'signedIn' || el('settingsModal').classList.contains('wo-hidden')) return;
      var rows = Holds.rows({ drafts: draftsHeld(), pages: app.pagesHeld(), keys: app.hostedUi.keysHeld(), readwise: app.readwise.connection() });
      el('accountHolds').replaceChildren.apply(el('accountHolds'), [].concat.apply([], rows.map(rowOf)));
    }

    /** What the pass left to say, on the sync's own line; signed out by it, the tab has said so. */
    function saySynced(run) {
      if (!account.user) return;
      var line = Holds.syncedLine(run, draftsHeld().waiting, app.state.sourceMode);
      if (line) accountUi.showSyncStatus(line);
      render();
    }

    /** What is typed settled and dated first, as before signing out; one press at a time, the button keeping the focus. */
    function syncNow() {
      var btn = el('accountSyncBtn');
      var held = document.activeElement === btn;
      btn.disabled = true;
      accountUi.showSyncStatus('Syncing…');
      app.settleTyping();
      app.windowsUi.noteEdits();
      app.state.syncAsked = accountUi.syncNow().then(saySynced).finally(function () {
        btn.disabled = false;
        if (held && document.activeElement === document.body) btn.focus();
      });
    }

    return {
      bind: function () { el('accountSyncBtn').addEventListener('click', syncNow); },
      render: render
    };
  }

  root.WriteOnAccountHoldsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
