/*
 * Write_On on a browser two people use (docs/adr/0086; the rules are src/whose.js): whose turn it is,
 * and the drafts shown for it. The other account's drafts stay in what is stored, and in `state.apart`,
 * out of every list; a line in the Library says they are here. The sync books are read and kept here,
 * and no call goes to the server for an account whose turn it isn't, in whichever window.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount;
  var Settings = root.WriteOnSettings;
  var Starter = root.WriteOnStarter;
  var Sync = root.WriteOnSync;
  var Whose = root.WriteOnWhose;
  var WritingLog = root.WriteOnWritingLog;

  var KEY = Sync.STORAGE_KEY;
  // The calls that are about the account itself, whoever's; every other is made only in that account's turn.
  var ANYONES = /^\/api\/(health|session|auth|invitations|account)\b/;
  var NO_ROOM = 'This device’s storage for drafti.ng is full, so another account’s work can’t be kept apart from yours. Nothing syncs here until there is room.';

  function install(app) {
    var state = app.state;
    var el = app.el;
    var mem = {}; // the books as last read, or, while they can't be stored or a pass runs, as they are
    var kept = true; // whether they are stored
    var busy = false; // a pass has `mem` in hand
    var held = null; // the books as they would be, when there is no room to store another account's turn
    var shown = null; // whose turn this window shows
    var launched = null; // and showed as it opened
    state.apart = [];

    /* The books ------------------------------------------------------------------------------------ */

    function stored() {
      try {
        return Sync.readBooks(localStorage.getItem(KEY));
      } catch (_) {
        return mem;
      }
    }

    function put(books) {
      try {
        localStorage.setItem(KEY, JSON.stringify(books));
        return true;
      } catch (_) {
        return false;
      }
    }

    /** The books as stored, since another window syncs too (ADR 0081); the ones here while a pass runs, or if they couldn't be stored. */
    function books() {
      if (!busy && kept) mem = stored();
      return mem;
    }

    /** What a pass of `userId` did, kept: only its own book's drafts and shelves are the pass's to say. */
    function keep(userId) {
      if (kept) {
        var there = stored();
        var own = Sync.book(mem, userId);
        Sync.takeForgotten(mem, there);
        if (there[userId]) own.here = there[userId].here;
        there[userId] = own;
        mem = there;
      }
      kept = put(mem); // else these stay in use, so nothing is sent twice
    }

    /** `change` made to the books as stored, and to those a pass has in hand. Gives what it gives. */
    function change(make) {
      if (!kept) {
        var out = make(mem);
        kept = put(mem);
        return out;
      }
      if (busy) make(mem);
      var there = stored();
      var made = make(there);
      if (!put(there) && !busy) {
        mem = there;
        kept = false;
      }
      return made;
    }

    function begun() { busy = true; }

    /** The pass of `userId` is over. Where its turn passed meanwhile, what it sent is known all the same. */
    function ended(userId) {
      if (!shown || !shown.signedIn || shown.id !== userId) keep(userId);
      busy = false;
    }

    /* What is shown --------------------------------------------------------------------------------- */

    function all() {
      return state.docs.concat(state.apart);
    }

    /** The drafts here parted into those shown and the other account's, which leave the Undo steps too. */
    function part() {
      var now = held || books();
      var here = all();
      state.docs = here.filter(function (doc) { return Whose.shows(now, doc.id); });
      state.apart = here.filter(function (doc) { return !Whose.shows(now, doc.id); });
      if (state.apart.length) ['undoStack', 'redoStack'].forEach(function (name) { state[name] = state[name].filter(isShown); });
      var note = Whose.note(state.apart.length);
      el('draftsApart').textContent = note;
      el('draftsApart').classList.toggle('wo-hidden', !note);
    }

    function isShown(step) {
      return !state.apart.some(function (doc) { return doc.id === step.docId; });
    }

    /** The page put down before it changes hands: what was typed is in its draft, and dated. */
    function settle() {
      app.settleTyping();
      app.closeTimelapse();
      if (state.sourceMode) app.toggleSourceMode();
      app.windowsUi.noteEdits();
    }

    function redraw() {
      app.keepADraftShown();
      app.modal.closePopovers();
      app.renderPageBlocks();
      app.refreshStatsAndLabIndicators();
      app.syncSettingsModalFields();
      app.fields.listsCame();
      app.keepWriting.renderGoalBar();
    }

    /** The ids of the drafts shown that have something in them. */
    function ids() {
      return app.accountUi.syncItems().filter(function (item) { return !item.skip; }).map(function (item) { return item.id; });
    }

    /* The lists that go with an account ------------------------------------------------------------- */

    function things() {
      return Whose.thingsOf(state.settings, WritingLog.parse(app.damagedUi.read(app.logKey)), Starter.parse(app.damagedUi.read(app.startersKey)));
    }

    function differs(a, b) {
      return JSON.stringify(a) !== JSON.stringify(b);
    }

    function take(next, was) {
      Object.keys(next.settings).forEach(function (name) {
        if (differs(next.settings[name], was.settings[name])) state.settings[name] = next.settings[name];
      });
      if (differs(next.log, was.log)) app.damagedUi.write(app.logKey, WritingLog.serialize(next.log));
      if (differs(next.starters, was.starters)) app.damagedUi.write(app.startersKey, Starter.serialize(next.starters));
      app.log.load();
      app.saveSettings();
    }

    /** What only the last person's session held: their keys, what they copied and asked for, and the words of theirs a message or a note still says. */
    function forgetSession() {
      Object.assign(state.settings, Settings.withoutCredentials(state.settings));
      Object.assign(state, { internalClipboard: '', sprintResult: '', draftTagFilter: [], trimProposals: [], keptStumbles: {}, readerReport: null, aiReaders: null, lastExport: null });
      app.clipUi.forget();
      app.keepWriting.hideLeftOffNote();
      app.starterUi.putAway();
      app.fields.drop();
      if (app.openModalId() && app.openModalId() !== 'settingsModal') app.modal.close(app.openModalId()); // a form of the last draft's
      el('recapCard').classList.add('wo-hidden');
      el('leftOffBtn').removeAttribute('aria-label');
      ['leftOffLine', 'toastContainer'].forEach(function (id) { el(id).textContent = ''; });
      ['draftsSearchInput', 'findInput'].forEach(function (id) { el(id).value = ''; });
    }

    /* Turns ----------------------------------------------------------------------------------------- */

    function copyId(docId, userId) {
      return 'doc_' + Sync.sum([docId, userId]).replace(/\./g, '_');
    }

    /** `user` is signed in: their turn, and their drafts and lists are what is here. */
    function arrive(user) {
      var was = Whose.turn(books());
      if (was && was.signedIn && was.id === user.id) {
        shown = was;
        return;
      }
      settle();
      var before = things();
      var now = kept ? stored() : JSON.parse(JSON.stringify(mem));
      var next = Whose.arrive(now, user.id, before, ids());
      var copies = Whose.unshare(now, all(), user.id, { sumOf: app.accountUi.syncSum, copyId: copyId });
      var room = put(now);
      held = !room && Object.keys(now).length > 1 ? now : null; // the other account's things are nowhere but here: nothing of them is replaced
      if (!held) {
        if (!busy) mem = now;
        kept = room;
        state.docs = state.docs.concat(copies);
        if (was) endOf(was, user);
        take(next, before);
      }
      shown = Whose.turn(now);
      part();
      redraw();
      app.saveToStorage();
    }

    /** Whether `user`'s work may be synced: not while there is no room to keep another account's apart. Tried again each time, and said. */
    function ready(user) {
      if (held) arrive(user);
      if (held) app.accountUi.showSyncStatus(NO_ROOM);
      return !held;
    }

    function endOf(was, user) {
      if (was.id !== user.id) forgetSession();
    }

    /** The person whose turn this window shows is signed out: all stays, and is theirs. */
    function leave() {
      held = null;
      if (!shown || !shown.signedIn) return;
      app.windowsUi.noteEdits();
      var id = shown.id;
      var now = things();
      var own = ids();
      change(function (b) { return Whose.leave(b, id, now, own); });
      shown = Whose.turn(books());
    }

    /** Signed out, their drafts, all in the account, go from this device with their snapshots and places. */
    function takeAway(userId) {
      var own = Sync.book(books(), userId).map;
      var gone = state.docs.filter(function (doc) { return own[doc.id]; }).map(function (doc) { return doc.id; });
      var before = things();
      var next = change(function (b) { return Whose.takeAway(b, userId, gone, before); });
      state.docs = state.docs.filter(function (doc) { return gone.indexOf(doc.id) === -1; });
      ['undoStack', 'redoStack'].forEach(function (name) { state[name] = state[name].filter(function (step) { return gone.indexOf(step.docId) === -1; }); });
      gone.forEach(app.forgetPlace);
      gone.forEach(app.forgetSnapshotArchive);
      forgetSession();
      take(next, before);
      shown = null;
      part();
      redraw();
      return app.saveToStorage();
    }

    /** The account is deleted: its drafts here are nobody's. */
    function forgetAccount(userId) {
      change(function (b) { delete b[userId]; });
      shown = Whose.turn(books());
    }

    /** Deleted for good here: true when it is to go, false when it waits for its account. */
    function letGo(docId) {
      var goes = change(function (b) { return Whose.letGo(b, docId); });
      if (!goes) state.apart = state.apart.concat(state.docs.filter(function (doc) { return doc.id === docId; }));
      return goes;
    }

    /** A version of `from` kept apart as the draft `to`. */
    function copied(from, to) {
      if (Whose.owners(books(), from).length && !Whose.owners(books(), to).length) change(function (b) { return Whose.copied(b, from, to); });
    }

    /** The recovery copy was read after the turn had passed: a draft only it had is the one's who was signed in as the page opened. */
    function brought(docIds) {
      if (!launched || !launched.signedIn || (shown && shown.signedIn && shown.id === launched.id)) return;
      change(function (b) { return Whose.claim(b, launched.id, docIds); });
    }

    /* Several windows (ADR 0081) --------------------------------------------------------------------- */

    /** Another window has signed someone in or out: this one follows at once, before it stores or shows anything more. */
    function follow() {
      var now = Whose.turn(stored());
      if (held || !kept || JSON.stringify(now) === JSON.stringify(shown)) return;
      var was = shown;
      app.windowsUi.noteEdits();
      if (was && was.signedIn) {
        var own = ids(); // drafts made here that the other window hasn't seen
        change(function (b) { return Whose.claim(b, was.id, own); });
      }
      shown = now;
      if (!was || !now || was.id !== now.id) forgetSession();
      app.windowsUi.takeSettings(Whose.LISTS.concat(Whose.CHOICES));
      app.log.load();
      part();
      redraw();
      app.scheduleSave();
      app.accountUi.followSession();
    }

    window.addEventListener('storage', function (ev) { if (ev.key === KEY) follow(); });

    /* The server --------------------------------------------------------------------------------------- */

    /** Whether it is `user`'s turn on this device, by what is stored now. */
    function isTurnOf(user) {
      var now = kept ? stored() : mem;
      var whose = Whose.turn(now);
      return whose ? whose.signedIn && whose.id === user.id : !Whose.noted(now);
    }

    /** The server's API for `userNow()`: a call in another's turn isn't made, as if the server couldn't be reached. */
    function apiFor(userNow) {
      return Account.client(function (route, init) {
        var user = userNow();
        if (user && !ANYONES.test(route) && !isTurnOf(user)) return Promise.reject(new Error('another account’s turn'));
        return fetch(route, init);
      });
    }

    /** At launch, the drafts as stored: those of the account this browser last had, until the server says who is signed in. */
    function begin() {
      launched = shown = Whose.turn(books());
      part();
    }

    return {
      all: all,
      apiFor: apiFor,
      arrive: arrive,
      begin: begin,
      begun: begun,
      books: books,
      brought: brought,
      copied: copied,
      ended: ended,
      follow: follow,
      forgetAccount: forgetAccount,
      isTurnOf: isTurnOf,
      keep: keep,
      leave: leave,
      letGo: letGo,
      ready: ready,
      part: part,
      readable: function (copy) { return Whose.readable(held || books(), copy); },
      takeAway: takeAway,
      userId: function () { return shown ? shown.id : ''; }
    };
  }

  root.WriteOnWhoseUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
