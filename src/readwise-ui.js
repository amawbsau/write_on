/*
 * Write_On's Readwise place (docs/adr/0070; stream #293, slice C3): Settings' Connections section,
 * where a signed-in writer on the hosted app gives their Readwise access token, sees that the
 * account is connected and how much is there, and disconnects. A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app context and calls install(app)
 * once; the rules and every word are src/readwise.js. Opened as a file, as the desktop app or the
 * iPad's build, or signed out, the section is not there and nothing is fetched. The token goes to
 * Write_On's own server and nowhere else: this page never talks to Readwise.
 */
(function (root) {
  'use strict';

  var Readwise = root.WriteOnReadwise;

  /** The part, wired to the app context. Returns what app.js still calls (see the end of install). */
  function install(app) {
    var state = app.state;
    var el = app.el;
    var accountUi = app.accountUi;
    var account = accountUi.account;
    // Whose connection is shown (null signed out), and what the server last said of it (null until it has).
    var shown = { userId: null, readwise: null };

    /** Each call to the server leaves its promise here, for the journeys to wait on. */
    function work(promise) {
      state.readwiseReady = promise;
      return promise;
    }

    function say(message) {
      el('readwiseStatus').textContent = message || '';
    }

    function draw() {
      var view = Readwise.view(shown.readwise);
      el('readwiseConnect').classList.toggle('wo-hidden', view.connected);
      el('readwiseConnected').classList.toggle('wo-hidden', !view.connected);
      el('readwiseLine').textContent = view.line;
      el('readwiseKept').textContent = view.kept;
    }

    /** The server's answer to a call: the connection it describes is drawn, or its failure said under the row. */
    function settled(result) {
      if (!result.ok) return accountUi.serverFailed(result, function (r) { say(r.message); });
      shown.readwise = result.readwise;
      draw();
      app.hosted.renderHolds();
      return true;
    }

    function busy(on) {
      el('readwiseConnectBtn').disabled = on;
      el('readwiseDisconnectBtn').disabled = on;
    }

    function connect() {
      say('Checking with Readwise…');
      busy(true);
      return work(Readwise.connect(account.api, el('readwiseToken').value).then(function (result) {
        busy(false);
        if (!settled(result)) return el('readwiseToken').focus();
        el('readwiseToken').value = ''; // the token is the server's now: nothing of it stays on the page
        say('');
        app.showToast('Readwise connected');
        el('readwiseDisconnectBtn').focus();
      }));
    }

    function disconnect() {
      busy(true);
      return work(Readwise.disconnect(account.api).then(function (result) {
        busy(false);
        if (!settled(result)) return;
        say('Disconnected. The token is no longer on the server.');
        el('readwiseToken').focus();
      }));
    }

    /** Leaves Connections for Account when the section goes while it is the one showing. */
    function leaveSection(tab) {
      if (tab.getAttribute('aria-selected') === 'true') app.showSettingsSection(el('settingsTab-account'));
    }

    /** Follows sign-in and sign-out (from the account's own render): the section is there only for a signed-in writer on the hosted app. */
    function render() {
      var userId = account.hosted && account.user ? account.user.id : null;
      var tab = el('settingsTab-connections');
      tab.classList.toggle('wo-hidden', !userId);
      el('fromReadwiseBtn').classList.toggle('wo-hidden', !userId); // the Sources tab's way in (src/readwise-picker-ui.js)
      if (!userId) leaveSection(tab);
      if (userId === shown.userId) return;
      shown.userId = userId;
      shown.readwise = null;
      el('readwiseToken').value = '';
      say('');
      draw();
      if (userId) work(Readwise.status(account.api).then(settled));
    }

    function bind() {
      el('readwiseTokenLink').href = Readwise.TOKEN_PAGE;
      el('readwiseConnectBtn').addEventListener('click', connect);
      el('readwiseDisconnectBtn').addEventListener('click', disconnect);
      el('readwiseToken').addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        connect();
      });
    }

    bind();
    return {
      // What account-ui.js calls as the account changes (app.js adds it to the context's `hosted`).
      forAccount: { renderReadwise: render },
      /** The connection as the server last described it, or null before it has. */
      connection: function () { return shown.readwise; },
      /** Has the server said it is not? ("From Readwise…" then leads to Connections; until it has said, the picker asks.) */
      disconnected: function () { return Boolean(shown.readwise) && !shown.readwise.connected; }
    };
  }

  root.WriteOnReadwiseUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
