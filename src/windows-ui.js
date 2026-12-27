/*
 * Write_On open in several windows or tabs at once (docs/adr/0081; the rules are src/windows.js).
 * Before every save what another window stored is joined with what is here, so no save writes over
 * another's words; and a window left alone follows what another stored, without moving the writer.
 * localStorage is the copy the windows meet in; where it is full, the recovery copy, changed in one
 * transaction (ADR 0080). The settings are joined in the same way, and one window at a time syncs.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Damaged = root.WriteOnDamaged;
  var DraftLists = root.WriteOnDraftLists;
  var Jargon = root.WriteOnJargon;
  var Policy = root.WriteOnStoragePolicy;
  var Positioning = root.WriteOnPositioning;
  var Settings = root.WriteOnSettings;
  var ShelfSync = root.WriteOnShelfSync;
  var Sync = root.WriteOnSync;
  var WatchList = root.WriteOnWatchList;
  var Windows = root.WriteOnWindows;

  // What makes two entries of a list one; in the other lists, those that are the same.
  var LIST_KEYS = Object.assign({}, ShelfSync.KEYS, {
    positioning: Positioning.placeOf, jargonGlossary: Jargon.keyOf, phraseWatchList: WatchList.keyOf, phraseNeverCheck: WatchList.keyOf
  });

  var MOMENT_MS = 2000; // longer than another process takes to see what this one stored
  var FOLLOW_MS = 400; // another window's saves come with its typing: followed once they pause
  var HELD_MS = 1000;
  var CLOSE_MS = 50; // one window's saves are further apart
  var TOLD_MS = 20000;
  var SYNC_LOCK = 'writeon_sync';
  var CHANNEL = 'writeon_windows'; // carries no words, only that something was stored

  function install(app) {
    var state = app.state;
    var el = app.el;
    // The stored drafts as text: as this window last knew them, and each copy as it last saw it.
    var last = null;
    var knownAt = 0; // when
    var local = null;
    var recovery = null;
    var past = []; // of the last moment, [{ raw, now, at }]: what `last` was, and what this window then wrote (null: another did)
    var before = { last: null, local: null }; // both as they were before the last write
    var waiting = {}; // what a draft that can't be changed here just now is to become (Windows.join)
    var heard = []; // [{ raw, at }]: the storage events' values of the last moment
    var made = {}; // { id: the draft kept apart here, as it was made }, until the page closes
    var told = {}; // { id: true }: the drafts kept apart that the writer has been told of
    var owed = false; // a save another window's makes necessary, put off
    var answered = 0; // when the last such save was made
    var alone = false; // Scriptable: its own store is the drafts
    var localHolds = true;
    var marks = {}; // { id: how the draft was marked when last looked at }
    var open = null; // the draft shown at the last save
    var timer = null;
    var forgetting = null;
    var settings = {}; // the settings as this window last read or stored them
    var brought = false; // lists taken from another window and not drawn yet

    function read(key) {
      try {
        return localStorage.getItem(key);
      } catch (_) {
        return null;
      }
    }

    /** Whether another window has stored something in localStorage since this one last read or wrote it. */
    function unmet() {
      var raw = read(app.docsKey);
      return Boolean(raw) && raw !== local;
    }

    /** Whether this window knew `raw` stored, now or lately. */
    function known(raw) {
      return !raw || raw === last || raw === local || past.some(function (p) { return p.raw === raw; });
    }

    /** A reader of stored drafts that parses each text once. */
    function reader() {
      var read = new Map();
      return function (raw) {
        if (!read.has(raw)) read.set(raw, (Policy.parseDocsPayload(raw) || { docs: [] }).docs);
        return read.get(raw);
      };
    }

    function dropOld() {
      var now = Date.now();
      function lately(p) { return now - p.at < MOMENT_MS; }
      past = past.filter(lately);
      heard = heard.filter(lately);
    }

    /** `raw` is what is stored now; `own` when this window wrote it. */
    function nowStored(raw, own) {
      dropOld();
      past.push({ raw: last, now: own ? raw : null, at: Date.now() });
      last = raw;
      knownAt = Date.now();
      forgetSoon();
    }

    function forgetSoon() {
      clearTimeout(forgetting);
      forgetting = setTimeout(dropOld, MOMENT_MS);
    }

    function holding() {
      return Object.keys(waiting).length > 0;
    }

    /** Whether the writer is in a field of the draft's own that goes on from what it shows: the brief's, or Overflow's note. */
    function midForm() {
      var field = document.activeElement;
      return app.fields.inUse(field) && Boolean(field.closest('#briefForm, #overflowScratchpad'));
    }

    /** Whether the page is in the middle of something a redraw would take away: Source, Time-Lapse, an open popover, a field. */
    function busy() {
      var field = document.activeElement;
      return Boolean(state.sourceMode || state.timelapse || state.earState.active || app.anyPopoverOpen() ||
        (field && /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName) && field.id !== 'docTitleInput' && !field.closest('.wo-hidden')));
    }

    /* Joining what is stored --------------------------------------------------------------------- */

    /**
     * `raw`, stored by another window, joined with the drafts here; `write` is a write of this one's
     * that was still on its way. Gives { lacks: whether `raw` lacks something of what is here, brought:
     * whether it brought anything, for a draft that can't be changed just now too }.
     */
    function meet(raw, write) {
      var stored = Policy.parseDocsPayload(raw);
      if (!stored) return { lacks: raw === local && Damaged.isDamaged('docs', raw), brought: false }; // nothing to join; what is damaged lacks all of this
      noteEdits();
      dropOld();
      var docsIn = reader();
      var lately = past.concat(write || []);
      var out = Windows.join(app.whoseUi.all(), stored.docs, {
        base: baseFor(docsIn(last), stored.docs),
        seen: lately.map(function (p) { return docsIn(p.raw); }),
        writes: lately.filter(function (p) { return p.now; }).map(function (p) { return { was: docsIn(p.raw), now: docsIn(p.now), at: p.at }; }),
        held: waiting,
        made: Object.keys(made).map(function (id) { return made[id]; })
      }, {
        copyId: function (text) { return 'doc_' + Sync.sum(text).replace(/\./g, '_'); },
        holds: function (id) { return id === state.activeDocId && busy(); }
      });
      var held = Object.keys(out.waiting).some(function (id) { return !Windows.same(out.waiting[id], waiting[id]); });
      waiting = out.waiting;
      out.made.forEach(function (doc) { made[doc.id] = JSON.parse(JSON.stringify(doc)); });
      var brought = held || out.taken.length + out.both.length + out.gone.length > 0;
      // An event that came late with nothing new is of an older value: seen, but not what is stored.
      if (raw !== last && (brought || raw === local)) nowStored(raw, false);
      else if (raw !== last) past.push({ raw: raw, now: null, at: Date.now() });
      take(out);
      return { lacks: out.lacks, brought: brought };
    }

    /**
     * The drafts last known stored, to join `stored` with. Once a damaged value has been found since then, a
     * draft missing from it wasn't deleted: a window that couldn't read it stored without it (ADR 0082).
     */
    function baseFor(known, stored) {
      if (!app.damagedUi.draftsFoundSince(knownAt)) return known;
      return known.filter(function (doc) { return stored.some(function (other) { return other.id === doc.id; }); });
    }

    /** How each draft is marked now; one marked otherwise here since is `dated`. */
    function noteMarks(dated) {
      var was = marks;
      marks = {};
      state.docs.forEach(function (doc) {
        marks[doc.id] = Windows.marksOf(doc);
        if (dated && was[doc.id] && was[doc.id] !== marks[doc.id]) doc.updatedAt = Date.now();
      });
    }

    /** The edits of the draft shown, and of the one shown before it, and every mark, dated: a version's date says which is the later. */
    function noteEdits() {
      noteMarks(true);
      [open, state.activeDocId].forEach(function (id) {
        var doc = app.draftById(id);
        if (doc) app.noteDraftEdit(doc);
      });
      open = state.activeDocId;
    }

    /** What localStorage holds now, joined if another window stored it, before every save. Whether it lacks something of what is here. */
    function meetStored() {
      app.whoseUi.follow(); // whose drafts are shown, if another window signed someone in or out (ADR 0086)
      if (!unmet()) return holding() && meet(last).lacks;
      app.damagedUi.clear(app.docsKey); // set aside if it is damaged, before this window's save replaces it
      var raw = local = read(app.docsKey);
      return meet(raw).lacks;
    }

    /** The draft `into`, the same object, with what `now` holds. */
    function bring(into, now) {
      function fill(target, source) {
        Object.keys(target).forEach(function (key) { if (!(key in source)) delete target[key]; });
        return Object.assign(target, source);
      }
      var meta = fill(into.meta || {}, now.meta);
      return fill(into, Object.assign({}, now, { meta: meta }));
    }

    /** Words another window wrote aren't words written here: neither counted nor dated now. */
    function see(doc) {
      state.seenDrafts[doc.id] = { text: Core.serializeWorkingMarkdown(doc, { forComparing: true }), at: doc.editedAt };
    }

    function take(out) {
      var live = {};
      var was = {};
      var shown = state.activeDocId;
      app.whoseUi.all().forEach(function (doc) { live[doc.id] = doc; });
      Object.keys(out.moved).forEach(function (id) {
        var copy = out.moved[id];
        live[copy] = live[copy] || live[id];
        delete live[id];
        app.draftMoved(id, copy);
      });
      out.taken.forEach(function (id) { if (live[id]) was[id] = JSON.stringify(live[id]); });
      open = state.activeDocId;
      state.docs = out.docs.map(function (doc) { return live[doc.id] ? bring(live[doc.id], doc) : doc; });
      state.apart = [];
      Object.keys(out.from).forEach(function (copy) { app.whoseUi.copied(out.from[copy], copy); });
      out.taken.forEach(function (id) {
        var doc = app.draftById(id);
        see(doc);
        if (was[id]) app.stepsAfterSync(doc, was[id]);
      });
      noteMarks(false);
      app.whoseUi.part();
      ['undoStack', 'redoStack'].forEach(function (name) {
        state[name] = state[name].filter(function (step) { return out.gone.indexOf(step.docId) === -1; });
      });
      if (out.taken.length || out.gone.length || out.both.length) show(shown, out);
    }

    /* The page ----------------------------------------------------------------------------------- */

    /** Where the caret is in the page's text, to be put back when the page is drawn again. */
    function caret() {
      var editable = document.activeElement && document.activeElement.closest('#editorContainer .wo-editable');
      return editable && { id: editable.closest('.wo-block').getAttribute('data-block-id'), offset: app.caretOffsetIn(editable) };
    }

    function redraw() {
      var place = caret();
      var scroller = el('pageContainer');
      var top = scroller.scrollTop;
      app.renderPageBlocks();
      app.refreshBrief();
      var editable = place && el('editorContainer').querySelector('.wo-block[data-block-id="' + place.id + '"] .wo-editable');
      if (editable) {
        editable.focus({ preventScroll: true });
        app.placeCaretAt(editable, Math.max(place.offset, 0));
      }
      scroller.scrollTop = top;
    }

    /** `draw`, which makes the Library's rows again, with the keyboard left on the same control of the same row. */
    function keepingRow(draw) {
      app.fields.keeping('draftsList', draw);
    }

    /** The page as the joined drafts have it: the draft shown stays, unless another window deleted it. */
    function show(shown, out) {
      app.keepADraftShown();
      var stays = state.activeDocId === (out.moved[shown] || shown);
      if (!stays || (out.taken.indexOf(shown) !== -1 && !out.moved[shown])) {
        app.finishUi.arrived(); // a finished draft is taken as it comes (ADR 0065)
        keepingRow(redraw);
      } else {
        keepingRow(app.renderDraftsList);
      }
      if (!stays) app.showToast('The draft shown here was deleted in another window.');
      var both = out.both.filter(function (title, i) { return Boolean(app.draftById(out.apart[i])); }); // another account's titles aren't said
      if (both.length && out.apart.some(function (id) { return !told[id]; })) app.showToast(keptTwice(both, out.moved[shown]), null, TOLD_MS);
      out.apart.forEach(function (id) { told[id] = true; });
    }

    function keptTwice(titles, moved) {
      return 'Changed in two windows, so both versions are in the Library: ' + titles.map(DraftLists.title).join(', ') + '.' +
        (moved ? ' You are writing in your own.' : '');
    }

    /* Following --------------------------------------------------------------------------------- */

    function followSoon(ms) {
      clearTimeout(timer);
      timer = setTimeout(follow, ms);
    }

    /** A save because another window's lacks something of what is here: never one straight after another, whatever the others do. */
    function answer() {
      owed = Date.now() - answered < FOLLOW_MS;
      if (owed) return app.scheduleSave(); // made with the next one, or as the page goes
      answered = Date.now();
      app.saveToStorage();
    }

    /**
     * The recovery copy brought up to what localStorage holds, if the window that stored it closed before it
     * could, or wrote there late. `than`: what this window knew there before.
     */
    function keepRecovery(than) {
      if (alone || app.recoveryUi.isUnread()) return;
      app.device.update(app.docsKey, function (stored) {
        var raw = read(app.docsKey);
        if (stored === raw) recovery = raw;
        if (!raw || stored === raw) return null;
        if (meetRecovery(stored, than)) return toRecover();
        if (newestIn(stored) > newestIn(raw)) return null; // joined here already, and more than there is room for in localStorage
        recovery = raw;
        return raw;
      }).then(sayStored).catch(function () { /* the next save writes it */ });
    }

    /** Take what another window stored; store again only if it lacks something of what is here. */
    function follow() {
      clearTimeout(timer);
      var than = local;
      var news = unmet() || (holding() && !busy());
      if ((news && meetStored()) || owed) answer();
      else if (news || (localHolds && recovery !== local)) keepRecovery(than);
      if (holding()) followSoon(HELD_MS);
    }

    /** The value heard just before `event`, not looked at yet: two so close are from two windows, and the later may not know the earlier. Whether it brought anything. */
    function meetPassed(event) {
      var before = heard[heard.length - 1];
      return Boolean(before) && before.raw !== event && Date.now() - before.at < CLOSE_MS && !known(before.raw) && meet(before.raw).brought;
    }

    /** Whether the value of a storage event was written over before this window looked at it. */
    function overtaken(event) {
      return !known(event) && event !== read(app.docsKey);
    }

    /** Whether what is stored now lacks something of what is here, looked at again though it was met before. */
    function storedLacks() {
      return unmet() ? meetStored() : meet(local).lacks;
    }

    /** Another window stored. A value already written over, perhaps by a window that hadn't seen it, is joined from the event itself. */
    function onStorage(ev) {
      if (ev.key === app.settingsKey) return followSettings();
      if (ev.key !== app.docsKey || !ev.newValue) return;
      var event = ev.newValue;
      var passed = meetPassed(event);
      heard.push({ raw: event, at: Date.now() });
      forgetSoon();
      var late = overtaken(event);
      if (late && meet(event).brought) answer();
      else if (passed && storedLacks()) answer();
      else followSoon(FOLLOW_MS);
    }

    /** Both copies looked at: before a sync, when the writer comes to this window, and when another says that only the recovery copy had room. */
    function look(ev) {
      if (alone) return Promise.resolve();
      follow();
      if (app.recoveryUi.isUnread()) return Promise.resolve();
      return app.device.get(app.docsKey).then(function (raw) {
        if (raw === recovery || known(raw) || !(ev || notOlder(raw, local))) return;
        recovery = raw;
        var out = meet(raw);
        if (out.lacks || (out.brought && localHolds && storedLacks())) answer(); // or this window's next write there would be without them
      }).catch(function () { /* it couldn't be read: the next save looks again */ });
    }

    function lookWhenBack() {
      if (document.visibilityState !== 'hidden') look();
    }

    /** The writer goes to another window: a save still waiting is made now, so that the other has the words before they type there. */
    function saveOnTheWay() {
      if (!state.dirtySaveTimer) return;
      clearTimeout(state.dirtySaveTimer);
      state.dirtySaveTimer = null;
      app.saveToStorage();
    }

    /* Storing ------------------------------------------------------------------------------------ */

    /** The drafts to store: a draft that can't be changed here just now as the other window left it. */
    function payload() {
      var docs = app.whoseUi.all().map(function (doc) { return waiting[doc.id] ? waiting[doc.id].draft : doc; });
      return JSON.stringify({ activeDocId: state.activeDocId, docs: docs.filter(Boolean) });
    }

    /** Write localStorage's copy. False when it is full or missing, or holds a damaged value not set aside yet. */
    function storeLocal(raw) {
      before = { last: last, local: local };
      localHolds = app.damagedUi.write(app.docsKey, raw);
      if (localHolds) local = raw;
      nowStored(raw, true);
      return localHolds;
    }

    /** Neither copy took the last write: what was known before it still is what is stored. */
    function notStored() {
      last = before.last;
      past.pop();
    }

    /** Whether `raw` was stored no earlier than `than`: it may hold words that `than` hasn't. */
    function notOlder(raw, than) {
      return newestIn(raw) >= newestIn(than);
    }

    function newestIn(raw) {
      return Policy.newestEdit(Policy.parseDocsPayload(raw));
    }

    /** The drafts joined since the save, to store: dated later than localStorage's, or a launch could take those, without them, for as new (ADR 0002). */
    function joinedNow() {
      app.activeDoc().updatedAt = Math.max(Date.now(), newestIn(read(app.docsKey)) + 1);
      return payload();
    }

    /** The drafts as they are by now: a save that waited its turn may be from before another window's words were joined. */
    function ownNow() {
      noteEdits();
      if (payload() === last && newestIn(last) > newestIn(read(app.docsKey))) return last;
      var raw = joinedNow();
      nowStored(raw, true);
      return raw;
    }

    /**
     * Write the recovery copy: what localStorage holds by then, so an older save that lands late
     * never stands. Words that only the recovery copy has (another window's localStorage was full)
     * are joined first, in the same transaction.
     */
    function storeRecovery(raw) {
      var from = { raw: before.last, now: raw, at: Date.now(), local: before.local };
      return app.device.update(app.docsKey, function (stored) {
        if (!alone) meetRecovery(stored, from.local, from);
        return toRecover();
      }).then(sayStored);
    }

    /** Join words that only the recovery copy has, unless it is from before `than`, and store them in localStorage too. Whether it had any. */
    function meetRecovery(stored, than, write) {
      if (stored === recovery || known(stored) || !notOlder(stored, than)) return false;
      meet(stored, write);
      meetStored(); // another window may have stored since the save
      storeLocal(joinedNow());
      return true;
    }

    /** What the recovery copy is to hold: what localStorage does, or the drafts here where it is full. */
    function toRecover() {
      recovery = (localHolds && read(app.docsKey)) || ownNow();
      return recovery;
    }

    function sayStored(wrote) {
      if (wrote && !localHolds && channel) channel.postMessage('stored'); // no storage event says so
      return wrote;
    }

    /** What this launch found in localStorage; with Scriptable's own store (`own`) what is there is only what the next save replaces. */
    function begin(found, own) {
      last = local = own ? read(app.docsKey) : found;
      knownAt = Date.now();
      alone = own;
      open = state.activeDocId;
    }

    /** The recovery copy has been read, and `taken` if the drafts are now its. */
    function recoveryRead(raw, taken) {
      recovery = raw;
      if (!taken) return;
      nowStored(raw, false);
    }

    /* The settings: each window stores what was changed in it, and takes the others' lists --------- */

    function storedSettings() {
      try {
        var stored = JSON.parse(read(app.settingsKey));
        return Array.isArray(stored) || typeof stored !== 'object' ? null : stored;
      } catch (_) {
        return null;
      }
    }

    /** The settings to store, `own` joined with what is stored. The lists (shelves, folders, words) are taken here too. */
    function settingsToStore(own) {
      var stored = storedSettings();
      var out = stored ? Windows.joinSettings(stored, settings, own, LIST_KEYS) : own;
      settings = own;
      Object.keys(own).forEach(function (name) {
        if (!Array.isArray(own[name]) || !Array.isArray(out[name]) || Windows.same(own[name], out[name])) return;
        brought = true;
        own[name] = out[name];
        state.settings[name] = JSON.parse(JSON.stringify(out[name]));
      });
      return JSON.stringify(Settings.forStorage(out));
    }

    function followSettings() {
      settingsToStore(Settings.forStorage(state.settings));
      if (!brought) return;
      brought = false;
      keepingRow(app.renderDraftsList);
      app.fields.listsCame();
    }

    /** The settings `names` as stored now, taken here: those of the account whose turn it has become (ADR 0086). */
    function takeSettings(names) {
      var stored = storedSettings() || {};
      var own = Settings.forStorage(state.settings);
      names.forEach(function (name) {
        if (!(name in stored) || Windows.same(own[name], stored[name])) return;
        settings[name] = stored[name];
        state.settings[name] = JSON.parse(JSON.stringify(stored[name]));
      });
    }

    function beginSettings() {
      settings = storedSettings() || {};
    }

    /** `work` while no other window does the same, where the browser has locks. */
    function oneAtATime(work) {
      var begun = false;
      function run() {
        begun = true;
        return work();
      }
      return Promise.resolve().then(function () {
        return navigator.locks.request(SYNC_LOCK, run);
      }).catch(function (err) {
        if (begun) throw err;
        return work(); // no locks, or none allowed here
      });
    }

    function openChannel() {
      try {
        return new BroadcastChannel(CHANNEL);
      } catch (_) {
        return null; // none in this browser, or none allowed here
      }
    }

    var channel = openChannel();
    if (channel) channel.onmessage = look;
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', lookWhenBack);
    window.addEventListener('blur', saveOnTheWay);
    document.addEventListener('visibilitychange', lookWhenBack);

    return {
      begin: begin,
      beginSettings: beginSettings,
      holding: holding,
      look: look,
      meetStored: meetStored,
      midForm: midForm,
      noteEdits: noteEdits,
      notStored: notStored,
      oneAtATime: oneAtATime,
      payload: payload,
      recoveryRead: recoveryRead,
      settingsToStore: settingsToStore,
      storeLocal: storeLocal,
      storeRecovery: storeRecovery,
      takeSettings: takeSettings,
      unmet: unmet
    };
  }

  root.WriteOnWindowsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
