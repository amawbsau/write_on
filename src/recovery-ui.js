/*
 * Write_On's recovery copy of the drafts at boot (ADR 0002, ADR 0080): read once the page is drawn,
 * and taken where it holds the newer words. Until it has been read nothing is written over it: saves
 * go to the first copy (localStorage) alone, dated so that the next launch still knows the recovery
 * copy is unread; the read is tried again, and the writer is told. Once read, what was written
 * meanwhile and what was stored are both kept. It also clears a service worker that isn't Write_On's.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Policy = root.WriteOnStoragePolicy;
  var Starting = root.WriteOnStarting;
  var Welcome = root.WriteOnWelcome;

  var FIRST_TRY_AGAIN_MS = 1000; // and twice as long each time, up to a minute
  var LAST_TRY_AGAIN_MS = 60000;
  var NO_ANSWER_MS = 10000;
  var TOLD_MS = 20000;

  var SAY = {
    only: 'The drafts stored on this device couldn’t be read just now. Nothing will be written over them. You can write: your words are kept beside them, and drafti.ng keeps trying.',
    second: 'The second copy of your drafts on this device couldn’t be read just now, and it may hold newer words than these. Nothing will be written over it. You can write: your words are kept beside it, and drafti.ng keeps trying.',
    damaged: 'The second copy of your drafts on this device is damaged and can’t be read. It is left as it is, and what you write is saved in the first copy, until you choose to use these drafts for both.'
  };

  /** Served from this computer, the page runs under no service worker but Write_On's own (transport.js). */
  function dropOtherWorkers() {
    root.WriteOnTransport.removeOtherWorkers(navigator.serviceWorker, location).then(function (loadAgain) {
      if (loadAgain) location.reload();
    }).catch(function () {}); // a browser that won't list its workers: nothing to remove
  }

  function install(app) {
    dropOtherWorkers();
    var state = app.state;
    var unread = false;
    var bootRaw = null; // localStorage's drafts as this launch found them
    var dates = {}; // and when each was saved
    var needsSave = false; // a first launch's drafts, or a save that left the recovery copy alone
    var told = '';
    var wait = FIRST_TRY_AGAIN_MS;

    /** Whether the recovery copy is still to be read: nothing may be written over it, and nothing deleted for good. */
    function isUnread() { return unread; }

    /** What a save's status adds while it is so. */
    function note() { return told; }

    /** Before a save while it is unread: every draft's edit noted, and each dated as this launch found it. */
    function hold() {
      needsSave = true;
      state.docs.forEach(app.noteDraftEdit);
      Policy.holdDates(app.whoseUi.all(), dates);
    }

    function tell(message, action) {
      if (told === message) return;
      told = message;
      state.saveShown = Object.assign({}, state.saveShown, { title: message });
      app.renderSaveStatus();
      app.showToast(message, action, TOLD_MS);
    }

    function toldNoMore() {
      told = '';
      state.saveShown = Object.assign({}, state.saveShown, { title: '' });
      app.renderSaveStatus();
    }

    /** A first launch's own drafts, not written in: not worth keeping beside the drafts that came back. */
    function untouched(doc) {
      return [Welcome.createWelcomeDocument(), Starting.blankDraft()].some(function (own) { return textOf(own) === textOf(doc); });
    }

    function textOf(doc) {
      return Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true, forComparing: true });
    }

    /** The recovery copy holds the newer drafts: they come in, beside what was written since without them. */
    function bring(choice) {
      state.docs.forEach(app.noteDraftEdit);
      var open = app.activeDoc();
      var copies = []; // the ids of the drafts kept twice, as `both` has their titles
      var joined = Policy.joinDrafts(app.whoseUi.all(), choice.payload.docs, {
        untouched: untouched,
        same: function (a, b) { return textOf(a) === textOf(b); },
        copyId: function (id) {
          var copy = Core.nextId('doc');
          app.whoseUi.copied(id, copy);
          copies.push(copy);
          return copy;
        }
      });
      app.whoseUi.brought(choice.payload.docs.map(function (doc) { return doc.id; }));
      state.docs = joined.docs;
      state.apart = [];
      app.whoseUi.part(); // each account's own (ADR 0086), and only their titles said
      joined.both = joined.both.filter(function (title, i) { return holds(copies[i]); });
      state.undoStack = state.undoStack.filter(kept);
      state.redoStack = state.redoStack.filter(kept);
      function kept(step) { return joined.kept.indexOf(step.docId) !== -1; }
      if (state.docs.indexOf(open) !== -1) {
        app.rememberDraftTexts();
        app.renderDraftsList();
      } else {
        if (!told || !holds(state.activeDocId)) state.activeDocId = choice.payload.activeDocId;
        app.keepADraftShown();
        app.rememberDraftTexts();
        app.renderPageBlocks();
        app.openWhereLeftOff();
      }
      needsSave = joined.kept.length > 0 || app.windowsUi.unmet(); // another window may have stored since
      if (!needsSave) app.windowsUi.storeLocal(choice.raw); // where it is full, the recovery copy stays the only whole one
      app.showToast(broughtBack(joined), null, joined.kept.length ? TOLD_MS : undefined);
    }

    /** Drafts that the first copy has only damaged, whole here though older: they join the others. */
    function bringBack(drafts) {
      state.docs = state.docs.concat(drafts);
      app.whoseUi.part();
      app.rememberDraftTexts();
      app.renderDraftsList();
      needsSave = true;
    }

    function holds(id) {
      return state.docs.some(function (d) { return d.id === id; });
    }

    function broughtBack(joined) {
      if (joined.both.length) return 'Your stored drafts are back. Changed in both copies, so both versions are in the Library: ' + joined.both.join(', ') + '.';
      return joined.kept.length ? 'Your stored drafts are back, beside what you wrote.' : 'Your last words are here.';
    }

    /** The recovery copy is read, or the writer chose these drafts: both copies are kept as ever again. */
    function done(source) {
      unread = false;
      if (told) toldNoMore();
      var released = Policy.releaseDates(app.whoseUi.all());
      if (app.purgeDeletedDrafts()) {
        needsSave = true;
        app.renderPageBlocks();
      }
      if (needsSave || released) app.saveToStorage();
      needsSave = false;
      return source;
    }

    async function take(raw) {
      if (Policy.unreadable(raw) || !await app.damagedUi.keepCopy(raw)) { // a copy damaged in part is set aside (ADR 0082)
        tell(SAY.damaged, { label: 'Use these drafts', run: function () { done('local'); } });
        return 'unread';
      }
      if (state.sourceMode || state.timelapse) return tryLater(); // the page shows the words from before
      var choice = Policy.chooseDocsPayload(bootRaw, raw);
      app.windowsUi.recoveryRead(raw, choice.source === 'recovery');
      if (choice.source === 'recovery') bring(choice);
      else if (choice.source === 'local' && choice.back.length) bringBack(choice.back);
      return done(choice.source);
    }

    function tryLater() {
      setTimeout(function () {
        // No drafts came back: a first launch may be offered its line after all. Else the writer stays where they are.
        read().then(function (source) { if (source === 'none' || source === 'local') app.recoveryRead(source); });
      }, wait);
      wait = Math.min(wait * 2, LAST_TRY_AGAIN_MS);
      return 'unread';
    }

    function failed() {
      tell(Policy.parseDocsPayload(bootRaw) ? SAY.second : SAY.only);
      return tryLater();
    }

    /** Read it: resolves to the copy the drafts are from ('local', 'recovery' or 'none'), or 'unread' while it can't be read. */
    function read() {
      var none = new Promise(function (resolve, reject) { setTimeout(reject, NO_ANSWER_MS); });
      return Promise.race([app.device.get(app.docsKey), none]).then(take, failed);
    }

    /**
     * From here until it is read, saves leave the recovery copy alone. `raw` is localStorage's drafts as
     * this launch found them, `firstRun` whether it made its own, to be stored once the copy is read.
     */
    function begin(raw, firstRun) {
      unread = true;
      bootRaw = raw;
      needsSave = firstRun;
      var local = Policy.parseDocsPayload(raw);
      dates = Policy.savedDates(local ? local.docs : []);
    }

    return { begin: begin, read: read, isUnread: isUnread, note: note, hold: hold };
  }

  root.WriteOnRecoveryUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
