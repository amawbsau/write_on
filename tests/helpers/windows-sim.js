'use strict';

// Several windows of drafti.ng on one set of stored drafts, without a page: the real src/windows-ui.js and
// src/windows.js, each window in its own globals, on a clock that jumps from one event to the next. So a
// thousand mixed-up minutes take seconds and a seed always gives the same run. As in Chromium, what a
// window stores in localStorage reaches the others a moment late (`lag`), and the database runs one
// change at a time. The page itself is tested in two-windows.e2e and .journey.
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
var Core = require('../../src/core.js');
var Drafts = require('../../src/drafts.js');
var DraftLists = require('../../src/draft-lists.js');

var DOCS = 'writeon_docs_v1';
var MODULES = ['DraftLists:draft-lists', 'StoragePolicy:storage-policy', 'Settings:settings', 'Sync:sync', 'Windows:windows', 'Damaged:damaged',
  'ShelfSync:shelf-sync', 'Positioning:positioning', 'WatchList:watch-list', 'Jargon:jargon'];
var SOURCE = new vm.Script(fs.readFileSync(path.resolve(__dirname, '../../src/windows-ui.js'), 'utf8'), { filename: 'windows-ui.js' });

/** Numbers from a seed. */
function random(seed) {
  var s = seed;
  return function (n) {
    s = (s + 0x6D2B79F5) | 0;
    var t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n);
  };
}

function simulate(drafts, options) {
  var opts = options || {};
  var now = 1000000;
  var events = [];
  var order = 0;
  var first = JSON.stringify({ activeDocId: drafts[0].id, docs: drafts });
  var sim = { local: first, db: first, windows: [], writes: 0, blanks: 0 };
  var dbFree = 0;
  var channels = [];

  // Far more than any run that settles makes (some 400): one that doesn't ends here, not never.
  var MOST_WRITES = 3000;

  function at(ms, fn) {
    var ev = { at: now + Math.max(ms, 0), order: order += 1, fn: fn };
    events.push(ev);
    return ev;
  }
  /** Run every event of the next `ms`, in order. Promises settle between them. */
  sim.run = async function (ms) {
    var end = now + ms;
    for (;;) {
      await new Promise(setImmediate);
      var next = events.filter(function (e) { return e.at <= end; }).sort(function (a, b) { return a.at - b.at || a.order - b.order; })[0];
      if (!next) break;
      events.splice(events.indexOf(next), 1);
      now = next.at;
      next.fn();
    }
    now = end;
  };

  /** The database: a change is made when its turn comes, wholly. */
  function inTurn(ms, fn) {
    dbFree = Math.max(dbFree, now) + ms;
    return new Promise(function (resolve) { at(dbFree - now, function () { resolve(fn()); }); });
  }

  sim.open = function () {
    var win = { view: sim.local, pending: 0, landsAt: 0, gone: false, listeners: {}, told: [], copies: 0 };
    var state = { docs: [], activeDocId: '', undoStack: [], redoStack: [], seenDrafts: {}, earState: {}, settings: {}, sourceMode: false };
    var lag = opts.lag || function () { return 0; };

    function write(value) {
      if (win.gone) return;
      win.full = value.length > (opts.limit ? opts.limit(win) : Infinity);
      if (win.full) throw new Error('full');
      win.view = value;
      win.pending += 1;
      win.landsAt = Math.max(win.landsAt, now + lag());
      at(win.landsAt - now, function () {
        win.pending -= 1;
        sim.writes += 1;
        if (sim.writes > MOST_WRITES) throw new Error('the windows go on writing: ' + MOST_WRITES + ' writes');
        sim.local = value;
        sim.windows.forEach(function (other) {
          if (other === win || other.gone) return;
          if (!other.pending) other.view = value;
          at(0, function () { other.hear('storage', { key: DOCS, newValue: value }); });
        });
      });
    }
    win.hear = function (name, ev) {
      if (!win.gone) (win.listeners[name] || []).forEach(function (fn) { fn(ev); });
    };
    function listen(name, fn) { (win.listeners[name] = win.listeners[name] || []).push(fn); }

    /** The draft made when every other is deleted, dated and named by this clock. */
    function blank() {
      var id = 'blank-' + (sim.blanks += 1);
      return Core.createDocument({ id: id, title: '', updatedAt: now, blocks: [{ id: id + '-0', type: 'h1', variants: [''], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [''], activeVariant: 0 }] });
    }

    function byId(id) { return state.docs.filter(function (d) { return d.id === id; })[0] || null; }
    var app = {
      state: state, docsKey: DOCS, settingsKey: 'settings',
      el: function () { return { scrollTop: 0, contains: function () { return false; }, querySelector: function () { return null; } }; },
      activeDoc: function () { return byId(state.activeDocId) || state.docs[0]; },
      draftById: byId,
      noteDraftEdit: function (doc) {
        var text = Core.serializeWorkingMarkdown(doc, { forComparing: true });
        doc.editedAt = Drafts.editedAfterSave(doc, text, state.seenDrafts[doc.id], now);
        state.seenDrafts[doc.id] = { text: text, at: doc.editedAt };
      },
      draftMoved: function (from, to) {
        if (state.activeDocId === from) state.activeDocId = to;
        state.seenDrafts[to] = state.seenDrafts[from];
      },
      keepADraftShown: function () {
        if (!DraftLists.live(state.docs).length) state.docs.unshift(blank());
        state.activeDocId = DraftLists.fallback(state.docs, state.activeDocId);
      },
      anyPopoverOpen: function () { return Boolean(win.busy); }, refreshBrief: function () {},
      fields: { inUse: function () { return false; }, keeping: function (id, draw) { draw(); }, listsCame: function () {} },
      showToast: function (text) { win.told.push(text); },
      stepsAfterSync: function () {}, renderPageBlocks: function () {}, renderDraftsList: function () {},
      // Everything here is one person's: two people taking turns are in whose-drafts.e2e.
      whoseUi: { all: function () { return state.docs; }, copied: function () {}, follow: function () {}, part: function () {} },
      finishUi: { arrived: function () {} }, recoveryUi: { isUnread: function () { return false; } },
      // Nothing here is ever damaged: that is in damaged.e2e.
      damagedUi: {
        clear: function () { return true; }, draftsFoundSince: function () { return false; },
        write: function (key, value) {
          try {
            write(value);
            return true;
          } catch (_) {
            return false;
          }
        }
      },
      device: {
        get: function () { return inTurn(1, function () { return sim.db; }); },
        update: function (key, change) { return inTurn(1 + lag(), function () { 
          var next = win.gone ? null : change(sim.db);
          if (next !== null) sim.db = next;
          return next !== null;
         }); }
      },
      scheduleSave: function () {
        if (state.dirtySaveTimer) events.splice(events.indexOf(state.dirtySaveTimer), 1);
        state.dirtySaveTimer = at(180, function () {
          state.dirtySaveTimer = null;
          if (!win.gone) app.saveToStorage();
        });
      },
      // As app.js saves.
      saveToStorage: function () {
        ui.noteEdits();
        ui.meetStored();
        app.activeDoc().updatedAt = now;
        var raw = ui.payload();
        ui.storeLocal(raw);
        return ui.storeRecovery(raw);
      }
    };
    var context = vm.createContext({
      WriteOnCore: Core, JSON: JSON, console: console,
      Date: { now: function () { return now; } },
      setTimeout: function (fn, ms) { return at(ms, function () { if (!win.gone) fn(); }); },
      clearTimeout: function (ev) { if (ev && events.indexOf(ev) !== -1) events.splice(events.indexOf(ev), 1); },
      localStorage: { getItem: function (key) { return key === DOCS ? win.view : null; }, setItem: function (key, value) { write(value); } },
      document: { activeElement: null, visibilityState: 'visible', addEventListener: listen },
      window: { addEventListener: listen }, navigator: {},
      BroadcastChannel: function () {
        var me = this;
        channels.push({ win: win, channel: me });
        me.postMessage = function () {
          channels.forEach(function (c) { if (c.channel !== me && !c.win.gone) at(1, function () { if (!c.win.gone) c.channel.onmessage(); }); });
        };
      }
    });
    MODULES.forEach(function (name) {
      var parts = name.split(':');
      context['WriteOn' + parts[0]] = require('../../src/' + parts[1] + '.js');
    });
    SOURCE.runInContext(context);
    var ui = context.WriteOnWindowsUi.install(app);
    // From the copy with the newer edits, as the page opens (ADR 0002).
    var choice = context.WriteOnStoragePolicy.chooseDocsPayload(win.view, sim.db);
    state.docs = choice.payload.docs;
    state.activeDocId = choice.payload.activeDocId;
    state.docs.forEach(app.noteDraftEdit);
    ui.begin(win.view, false);
    ui.recoveryRead(sim.db, choice.source === 'recovery');
    Object.assign(win, { app: app, state: state, ui: ui });
    sim.windows.push(win);
    return win;
  };

  /**
   * The page is left: what waits is stored in localStorage, and nothing after it happens. Where that is
   * full, it is left once the recovery copy has it: before, no copy has the words, however many windows.
   */
  sim.close = function (win) {
    var stored = win.app.saveToStorage();
    function leave() { win.gone = true; }
    if (win.full) stored.then(leave);
    else at(win.landsAt - now, leave);
    win.closed = true;
  };
  sim.now = function () { return now; };
  return sim;
}

module.exports = { simulate: simulate, random: random };
