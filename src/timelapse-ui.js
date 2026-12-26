/*
 * Write_On's Time-Lapse, Compare and snapshot history (ADR 0037; stream #188, app-split step 6 part
 * 19): the snapshots a draft keeps, the older ones' archive on this device and its time limit (ADR
 * 0009), each day's and session's first snapshot, the Time-Lapse bar, Compare and revision passes.
 * The history is only on the writer's device: what is stored here is pinned by
 * tests/timelapse-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before any part that is
 * handed its functions.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Lab = root.WriteOnLab;
  var Readability = root.WriteOnReadability;
  var Snapshots = root.WriteOnSnapshots;
  var TodaysInk = root.WriteOnTodaysInk;

  function install(app) {
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;
    var scheduleSave = app.scheduleSave;
    var activeDoc = app.activeDoc;
    var saveToStorage = app.saveToStorage;
    var renderPageBlocks = app.renderPageBlocks;
    var idbGet = app.idbGet;
    var idbPut = app.idbPut;
    var idbDelete = app.idbDelete;

    /**
     * A Time-Lapse snapshot of the draft as it is; one that
     * matches the last is skipped unless `keepSame`. Every snapshot is kept (writing help item 8,
     * ADR 0009): past the recent ones, the oldest move to this device's archive.
     */
    function recordHistorySnapshot(label, keepSame) {
      var doc = activeDoc();
      if (!doc) return;
      var meta = doc.meta;
      var live = doc.blocks;
      var blocksJson = JSON.stringify(live);
      var last = meta.historySnapshots.length ? meta.historySnapshots[meta.historySnapshots.length - 1] : null;
      if (!keepSame && last && last.blocksJson === blocksJson) return;
      meta.historySnapshots.push({
        id: Core.nextId('hist'),
        label: label || 'Edit milestone',
        timestamp: Date.now(),
        words: Core.computeDocumentStats({ blocks: live, meta: meta }).activeWords,
        blocksJson: blocksJson
      });
      archiveOldSnapshots(doc);
    }

    /* Each draft's archive of older snapshots, in IndexedDB beside the recovery copy (ADR 0009). */

    function snapshotArchiveRead(docId) {
      return idbGet(Snapshots.archiveKey(docId)).then(Snapshots.parse);
    }

    /** The draft's archived snapshots, read once and then kept in memory. */
    function loadSnapshotArchive(docId) {
      if (!state.snapshotArchives[docId]) {
        state.snapshotArchives[docId] = snapshotArchiveRead(docId);
      }
      return state.snapshotArchives[docId];
    }

    /** One archive write at a time, so two never read the same old list. */
    function queueSnapshotWork(work) {
      state.snapshotQueue = state.snapshotQueue.then(work, work);
      return state.snapshotQueue;
    }

    function writeSnapshotArchive(docId, list) {
      return idbPut(Snapshots.archiveKey(docId), Snapshots.serialize(list)).then(function () {
        state.snapshotArchives[docId] = Promise.resolve(list);
        return list;
      });
    }

    /**
     * Snapshots past the recent ones go to the archive, and leave the draft only once written there.
     * Where the archive can't be written they stay with the draft: none is dropped, and the writer is told once.
     */
    function archiveOldSnapshots(doc) {
      if (!Snapshots.overflow(doc.meta.historySnapshots).archive.length) return state.snapshotQueue;
      return queueSnapshotWork(function () {
        var moving = Snapshots.overflow(doc.meta.historySnapshots).archive;
        if (!moving.length) return null;
        return loadSnapshotArchive(doc.id).then(function (archived) {
          return writeSnapshotArchive(doc.id, Snapshots.merge(archived, moving));
        }).then(function () {
          doc.meta.historySnapshots = Snapshots.without(doc.meta.historySnapshots, moving);
          scheduleSave();
          checkStorageSpace();
        }, function () {
          state.snapshotArchives[doc.id] = null;
          warnOnce('archive', 'Older snapshots can’t be moved to this device’s database, so they stay with the draft. Nothing is dropped, but storage may fill: you can set a time limit for snapshots in Settings.');
        });
      });
    }

    /** Every snapshot of the draft, archived and recent, oldest first. */
    function allSnapshotsOf(doc, archived) {
      return Snapshots.merge(archived, doc.meta.historySnapshots);
    }

    function warnOnce(kind, message) {
      if (!message || state.storageWarned[kind]) return;
      state.storageWarned[kind] = true;
      showToast(message);
    }

    /** A warning before the browser's storage for the page is full, where the browser can say how full it is. */
    function checkStorageSpace() {
      var storage = typeof navigator !== 'undefined' ? navigator.storage : null;
      if (!storage || typeof storage.estimate !== 'function') return Promise.resolve(0);
      return storage.estimate().then(function (est) {
        var percent = Snapshots.fullness(est.usage, est.quota);
        warnOnce('device', Snapshots.fullWarning(percent, 'device'));
        return percent;
      }, function () { return 0; });
    }

    /** The optional time limit (Settings): older snapshots go, from the draft and its archive; the newest stays. */
    function applySnapshotLimit() {
      var days = state.settings.snapshotKeepDays;
      if (!days) return Promise.resolve(false);
      var now = Date.now();
      return Promise.all(state.docs.map(function (doc) {
        return queueSnapshotWork(function () {
          return loadSnapshotArchive(doc.id).then(function (archived) {
            var kept = Snapshots.prune(allSnapshotsOf(doc, archived), days, now);
            var gone = Snapshots.without(allSnapshotsOf(doc, archived), kept);
            if (!gone.length) return false;
            doc.meta.historySnapshots = Snapshots.without(doc.meta.historySnapshots, gone);
            var left = Snapshots.without(archived, gone);
            return (left.length === archived.length ? Promise.resolve() : writeSnapshotArchive(doc.id, left)).then(function () { return true; });
          });
        });
      })).then(function (changed) {
        if (changed.indexOf(true) !== -1) saveToStorage();
        return changed.indexOf(true) !== -1;
      });
    }

    function forgetSnapshotArchive(docId) {
      delete state.snapshotArchives[docId];
      return queueSnapshotWork(function () {
        return idbDelete(Snapshots.archiveKey(docId)).catch(function () {});
      });
    }

    /**
     * Before the first change of a new day, a "Start of day" snapshot of the draft as it stands, so
     * Today's Ink can tell what changed today (slice U3). Kept even when it matches the last snapshot,
     * since typing between snapshots leaves the last one behind. Checked once per draft per day.
     */
    function ensureStartOfDay() {
      var doc = activeDoc();
      if (!doc || state.timelapse) return;
      var day = TodaysInk.dayStart(Date.now());
      if (state.startOfDayChecked[doc.id] === day) return;
      state.startOfDayChecked[doc.id] = day;
      if (TodaysInk.needsStartOfDay(doc.meta.historySnapshots, day)) {
        recordHistorySnapshot(TodaysInk.START_LABEL, true);
        state.sessionStarted[doc.id] = true;
      }
      ensureStartOfSession(doc);
    }

    /**
     * Before the first change in each writing session (this page's life), a "Start of session"
     * snapshot, so the session's work can be compared (writing help item 8). A Start of day taken
     * at the same change stands for it.
     */
    function ensureStartOfSession(doc) {
      if (state.sessionStarted[doc.id]) return;
      state.sessionStarted[doc.id] = true;
      recordHistorySnapshot(Snapshots.SESSION_LABEL, true);
    }

    /** Today's Ink: { [blockId]: true } for each paragraph of the open draft changed today. */
    function todaysInkBlocks() {
      var doc = activeDoc();
      if (!doc) return {};
      return TodaysInk.todaysInk({
        blocks: doc.blocks,
        createdAt: doc.createdAt,
        snapshots: doc.meta.historySnapshots,
        sessionTouched: state.sessionTouchedBlocks,
        now: Date.now()
      });
    }

    function markSessionActivity(blockId, kind) {
      var doc = activeDoc();
      if (!doc) return;
      var meta = doc.meta;
      if (kind && typeof meta.sessionStats[kind] === 'number') {
        meta.sessionStats[kind] += 1;
      } else if (kind) {
        meta.sessionStats[kind] = 1;
      }
      if (blockId) state.sessionTouchedBlocks[blockId] = true;
    }

    function openTimelapse() {
      var doc = activeDoc();
      if (!doc) return false;
      recordHistorySnapshot('Current milestone');
      state.timelapse = { docId: doc.id, shown: null, index: -1 };
      state.timelapseSnapshots = allSnapshotsOf(doc, []);
      el('timelapseBar').classList.remove('wo-hidden');
      showTimelapseSnapshots(null);
      state.timelapseReady = loadSnapshotArchive(doc.id).then(function (archived) {
        if (!timelapseOn(doc)) return false;
        var shown = state.timelapseSnapshots[Number(el('timelapseRange').value)];
        state.timelapseSnapshots = allSnapshotsOf(doc, archived);
        showTimelapseSnapshots(shown);
        return true;
      }, function () { return false; });
      return true;
    }

    /** The scrubber over every snapshot, on `shown` (or the newest). */
    function showTimelapseSnapshots(shown) {
      var snaps = state.timelapseSnapshots;
      var at = shown ? snaps.indexOf(shown) : -1;
      var index = at === -1 ? snaps.length - 1 : at;
      var range = el('timelapseRange');
      range.min = '0';
      range.max = String(Math.max(0, snaps.length - 1));
      range.value = String(Math.max(0, index));
      previewTimelapseAt(index);
    }

    /** Whether the Time-Lapse bar is open on `doc`, the draft on the page. */
    function timelapseOn(doc) {
      return Boolean(doc && state.timelapse && state.timelapse.docId === doc.id && activeDoc() === doc);
    }

    function previewTimelapseAt(index) {
      var doc = activeDoc();
      if (!timelapseOn(doc)) return false;
      var snaps = state.timelapseSnapshots;
      if (!snaps.length) return false;
      var idx = Math.max(0, Math.min(Number(index) || 0, snaps.length - 1));
      var snap = snaps[idx];
      var shown = Snapshots.blocksOf(snap);
      if (!shown) return false;
      state.timelapse = { docId: doc.id, shown: shown, index: idx };
      el('timelapseRange').value = String(idx);
      el('timelapseLabel').textContent = Snapshots.caption(snap, idx, snaps.length, Date.now());
      renderPageBlocks();
      if (state.timelapseCompare) renderTimelapseCompare();
      return true;
    }

    /** The measures the then-and-now table shows, of the draft with `blocks`. */
    function draftMeasures(doc, blocks) {
      var draft = { id: doc.id, blocks: blocks, meta: doc.meta, overflow: [] };
      var stats = Core.computeDocumentStats(draft);
      var reading = Readability.measure(app.bodyParagraphs(draft));
      return {
        words: stats.activeWords,
        sentences: reading.sentences,
        average: reading.average,
        ease: reading.sentences ? reading.ease : null,
        findings: Lab.analyzeLab(draft).findings.length
      };
    }

    /** A paragraph's text as it reads: its shown take, alternatives settled, ghosts and notes left out. */
    function compareText(block) {
      return Core.stripMarkdownFormatting(Core.resolveInlineClean(Snapshots.shownText(block)));
    }

    /**
     * Compare (writing help item 8): the snapshot shown against the draft now, a then-and-now table
     * and each paragraph word by word, words taken out struck through and words put in marked.
     */
    function renderTimelapseCompare() {
      var doc = activeDoc();
      var then = state.timelapse.shown;
      var now = doc.blocks;
      var rows = Snapshots.compareBlocks(then, now, compareText);
      el('timelapseCompareSummary').textContent = Snapshots.summary(rows);
      var body = el('timelapseCompareTable');
      body.innerHTML = '';
      Snapshots.thenAndNow(draftMeasures(doc, then), draftMeasures(doc, now)).forEach(function (r) {
        var tr = document.createElement('tr');
        var th = document.createElement('th');
        th.scope = 'row';
        th.textContent = r.label;
        tr.appendChild(th);
        [r.then, r.now, r.change].forEach(function (text) {
          var td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
      var list = el('timelapseCompareText');
      list.innerHTML = '';
      var tags = { same: 'span', del: 'del', add: 'ins' };
      rows.filter(function (r) { return r.status !== 'same'; }).forEach(function (r) {
        var p = document.createElement('p');
        p.className = 'wo-compare-' + r.status;
        r.parts.forEach(function (part, i) {
          if (i) p.appendChild(document.createTextNode(' '));
          var node = document.createElement(tags[part.type]);
          node.textContent = part.text;
          p.appendChild(node);
        });
        list.appendChild(p);
      });
    }

    function setTimelapseCompare(on) {
      state.timelapseCompare = Boolean(on);
      el('timelapseCompareBtn').setAttribute('aria-pressed', String(state.timelapseCompare));
      el('timelapseCompare').classList.toggle('wo-hidden', !state.timelapseCompare);
      if (state.timelapseCompare && state.timelapse && state.timelapse.shown) renderTimelapseCompare();
    }

    /** A revision pass starts with a named snapshot of the draft as it is now (writing help item 8). */
    function openRevisionPass() {
      if (!state.timelapse && !openTimelapse()) return false;
      el('timelapseNameForm').classList.remove('wo-hidden');
      el('timelapseNameInput').value = '';
      el('timelapseNameInput').focus();
      return true;
    }

    function startRevisionPass(name) {
      var doc = activeDoc();
      if (!doc) return false;
      recordHistorySnapshot(Snapshots.revisionLabel(name), true);
      el('timelapseNameForm').classList.add('wo-hidden');
      saveToStorage();
      if (state.timelapse) {
        var shown = state.timelapseSnapshots[Number(el('timelapseRange').value)];
        state.timelapseSnapshots = allSnapshotsOf(doc, state.timelapseSnapshots);
        showTimelapseSnapshots(shown);
      }
      showToast('Snapshot kept: ' + Snapshots.revisionLabel(name));
      return true;
    }

    /** The snapshot on show becomes the draft (a fresh copy of it); with none on show, nothing changes. */
    function restoreTimelapseState() {
      var doc = activeDoc();
      if (!doc || app.finishUi.refuses()) return false;
      if (timelapseOn(doc) && state.timelapse.shown) doc.blocks = Snapshots.blocksOf(state.timelapseSnapshots[state.timelapse.index]);
      state.timelapse = null;
      hideTimelapseBar();
      recordHistorySnapshot('Restored snapshot');
      renderPageBlocks();
      saveToStorage();
      showToast('Restored draft snapshot');
      return true;
    }

    function hideTimelapseBar() {
      el('timelapseBar').classList.add('wo-hidden');
      el('timelapseNameForm').classList.add('wo-hidden');
    }

    /** Closing just stops showing the snapshot: the draft was never touched. */
    function closeTimelapse() {
      state.timelapse = null;
      hideTimelapseBar();
      renderPageBlocks();
    }

    /** The Time-Lapse bar's controls. */
    function bind() {
      el('timelapseRange').addEventListener('input', function (e) {
        previewTimelapseAt(Number(e.target.value));
      });
      el('timelapseRestoreBtn').addEventListener('click', restoreTimelapseState);
      el('timelapseCloseBtn').addEventListener('click', closeTimelapse);
      el('timelapseCompareBtn').addEventListener('click', function () { setTimelapseCompare(!state.timelapseCompare); });
      el('timelapseNameBtn').addEventListener('click', openRevisionPass);
      el('timelapseNameForm').addEventListener('submit', function (e) {
        e.preventDefault();
        startRevisionPass(el('timelapseNameInput').value);
      });
      el('timelapseNameCancel').addEventListener('click', function () { el('timelapseNameForm').classList.add('wo-hidden'); });
    }

    return {
      recordHistorySnapshot: recordHistorySnapshot,
      markSessionActivity: markSessionActivity,
      ensureStartOfDay: ensureStartOfDay,
      todaysInkBlocks: todaysInkBlocks,
      warnOnce: warnOnce,
      checkStorageSpace: checkStorageSpace,
      applySnapshotLimit: applySnapshotLimit,
      forgetSnapshotArchive: forgetSnapshotArchive,
      openTimelapse: openTimelapse,
      openRevisionPass: openRevisionPass,
      previewTimelapseAt: previewTimelapseAt,
      startRevisionPass: startRevisionPass,
      restoreTimelapseState: restoreTimelapseState,
      closeTimelapse: closeTimelapse,
      setTimelapseCompare: setTimelapseCompare,
      bind: bind
    };
  }

  root.WriteOnTimelapseUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
