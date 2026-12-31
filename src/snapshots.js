/*
 * Write_On Snapshots
 * Compare with an earlier snapshot (writing help item 8, issue #22): Time-Lapse's word-level
 * comparison of a snapshot with the draft now, the then-and-now table, the names of a session's
 * and a revision pass's snapshots, and the rules for keeping every snapshot (ADR 0009): the
 * recent ones stay with the draft (doc.meta.historySnapshots), older ones move to an archive in
 * IndexedDB, an optional time limit drops old ones, and storage nearly full is warned about.
 * Pure: the page passes in the blocks, the measures and the time, and does the storing.
 */
(function (root) {
  'use strict';

  var History = root.WriteOnHistory || (typeof require === 'function' ? require('./history.js') : null);
  var Days = root.WriteOnDays || require('./days.js');
  var Core = root.WriteOnCore || require('./core.js');

  var RECENT = 30;
  var SESSION_LABEL = 'Start of session';
  var START_LABEL = 'Start of day';
  var REVISION_LABEL = 'Revision pass';
  var NAME_MAX = 80;
  var DAMAGED = 'damaged';
  var ARCHIVE_PREFIX = 'writeon_snapshots_v1:';
  var DAY = 24 * 60 * 60 * 1000;
  var FULL_AT = 80;
  // localStorage holds about five million characters per origin in the browsers Write_On runs in.
  var LOCAL_LIMIT = 5000000;

  var KEEP_CHOICES = [
    { days: 0, label: 'Keep every snapshot' },
    { days: 7, label: 'For a week' },
    { days: 30, label: 'For a month' },
    { days: 90, label: 'For three months' },
    { days: 365, label: 'For a year' }
  ];

  /** Local midnight at the start of the day `now` falls in. */
  function dayStart(now) {
    var d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /** A "Start of day" snapshot taken since `start`. */
  function isTodaysStart(s, start) {
    return s.label === START_LABEL && s.timestamp >= start;
  }

  /** True until today has a Start of day snapshot. */
  function needsStartOfDay(snapshots, start) {
    return !(snapshots || []).some(function (s) {
      return isTodaysStart(s, start);
    });
  }

  function words(text) {
    return String(text == null ? '' : text).split(/\s+/).filter(Boolean);
  }

  /** Runs of one kind joined into one part. */
  function joinRuns(list) {
    var out = [];
    list.forEach(function (w) {
      var last = out[out.length - 1];
      if (last && last.type === w.type) last.text += ' ' + w.text;
      else out.push({ type: w.type, text: w.text });
    });
    return out;
  }

  /** Word by word, `before` against `after`: [{ type: same|del|add, text }], a kind's run as one part. */
  function wordDiff(before, after) {
    var a = words(before);
    var b = words(after);
    if (!a.length || !b.length) {
      return joinRuns(a.map(function (w) { return { type: 'del', text: w }; })
        .concat(b.map(function (w) { return { type: 'add', text: w }; })));
    }
    return joinRuns(History.diff(a.join('\n'), b.join('\n')));
  }

  /**
   * A snapshot's blocks, read afresh from its blocksJson, or null when they can't be read (not JSON,
   * or not a list). The one reader of a stored snapshot: Time-Lapse shows these, Today's Ink compares.
   */
  function blocksOf(snapshot) {
    var blocks = null;
    try {
      blocks = JSON.parse(snapshot.blocksJson);
    } catch (_) {
      return null;
    }
    return Array.isArray(blocks) ? blocks : null;
  }

  /** The text a block shows: its active take, as the page shows it (Core.shownVariant). */
  function shownText(block) {
    return String(Core.shownVariant(block));
  }

  function row(id, status, parts) {
    return { id: id, status: status, parts: parts };
  }

  /** Where each paragraph taken out stood: after the last kept paragraph before it, or first (''). */
  function removedByAnchor(then, nowIds) {
    var anchors = {};
    var anchor = '';
    then.forEach(function (b) {
      if (nowIds[b.id]) {
        anchor = b.id;
        return;
      }
      (anchors[anchor] = anchors[anchor] || []).push(b);
    });
    return anchors;
  }

  /**
   * The snapshot's paragraphs (`then`) against the draft's now, lined up by id, in the draft's
   * order with those taken out where they stood: [{ id, status: same|changed|added|removed, parts }].
   * `textOf` reads a block's text (its shown take by default).
   */
  function compareBlocks(then, now, textOf) {
    var read = textOf || shownText;
    var was = {};
    then.forEach(function (b) { was[b.id] = b; });
    var nowIds = {};
    now.forEach(function (b) { nowIds[b.id] = true; });
    var anchors = removedByAnchor(then, nowIds);
    var removed = function (b) { return row(b.id, 'removed', wordDiff(read(b), '')); };
    var out = (anchors[''] || []).map(removed);
    now.forEach(function (b) {
      var before = was[b.id];
      var parts = wordDiff(before ? read(before) : '', read(b));
      var status = !before ? 'added' : (parts.length === 1 && parts[0].type === 'same' ? 'same' : 'changed');
      out.push(row(b.id, status, parts));
      out = out.concat((anchors[b.id] || []).map(removed));
    });
    return out;
  }

  function counted(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /** The comparison in a line: how many paragraphs changed, were added and were taken out. */
  function summary(rows) {
    var n = { changed: 0, added: 0, removed: 0 };
    rows.forEach(function (r) {
      if (r.status in n) n[r.status] += 1;
    });
    var parts = [];
    if (n.changed) parts.push(counted(n.changed, 'paragraph changed', 'paragraphs changed'));
    if (n.added) parts.push(parts.length ? n.added + ' added' : counted(n.added, 'paragraph added', 'paragraphs added'));
    if (n.removed) parts.push(parts.length ? n.removed + ' taken out' : counted(n.removed, 'paragraph taken out', 'paragraphs taken out'));
    return parts.length ? parts.join(', ') : 'No change since this snapshot';
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function shown(n) {
    if (n === null || n === undefined) return '–';
    return round1(n).toLocaleString('en-GB');
  }

  function change(then, now) {
    if (then === null || then === undefined || now === null || now === undefined) return '';
    var d = round1(now - then);
    if (d === 0) return 'same';
    return (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString('en-GB');
  }

  var MEASURES = [
    ['words', 'Words'],
    ['sentences', 'Sentences'],
    ['average', 'Average sentence (words)'],
    ['ease', 'Reading ease'],
    ['findings', 'Lab findings']
  ];

  /** The then-and-now table: [{ label, then, now, change }], one row per measure. */
  function thenAndNow(then, now) {
    return MEASURES.map(function (m) {
      var a = then[m[0]];
      var b = now[m[0]];
      return { label: m[1], then: shown(a), now: shown(b), change: change(a, b) };
    });
  }

  /** A revision pass's snapshot label, with the author's name for it (trimmed, at most 80 characters). */
  function revisionLabel(name) {
    var text = String(name == null ? '' : name).trim().slice(0, NAME_MAX);
    return text ? REVISION_LABEL + ': ' + text : REVISION_LABEL;
  }

  /** A snapshot is an entry in a series, so it says its moment (ADR 0042): "today at 09:05". */
  function when(timestamp, now) {
    return Days.when(timestamp, now, 'moment');
  }

  /** The scrubber's caption for the snapshot at `index` of `count`. */
  function caption(snapshot, index, count, now) {
    var text = 'Snapshot ' + (index + 1) + '/' + count + ': ' + snapshot.label + ' (' + snapshot.words + 'w)';
    return typeof snapshot.timestamp === 'number' ? text + ', ' + when(snapshot.timestamp, now) : text;
  }

  /** The draft's snapshots split into those kept with it (the last `keep`) and the older, to archive. */
  function overflow(list, keep) {
    var all = list || [];
    var n = Math.max(0, all.length - (keep === undefined ? RECENT : keep));
    return { archive: all.slice(0, n), recent: all.slice(n) };
  }

  function ids(list) {
    var seen = {};
    list.forEach(function (s) { seen[s.id] = true; });
    return seen;
  }

  /** `list` less the snapshots also in `gone`. */
  function without(list, gone) {
    var drop = ids(gone);
    return list.filter(function (s) { return !drop[s.id]; });
  }

  /** The archived and recent snapshots together, in time order, each once. */
  function merge(archived, recent) {
    var a = archived || [];
    return a.concat(without(recent || [], a)).sort(function (x, y) { return x.timestamp - y.timestamp; });
  }

  function archiveKey(docId) {
    return ARCHIVE_PREFIX + docId;
  }

  function serialize(list) {
    return JSON.stringify(list);
  }

  function isSnapshot(s) {
    return Boolean(s) && typeof s.id === 'string' && typeof s.timestamp === 'number' && typeof s.blocksJson === 'string';
  }

  /*
   * What is stored in an archive but can't be read is kept in it, never written over (ADR 0080): as
   * an entry of the same shape, first in the list, its blocksJson the text as it was found. It is no
   * snapshot to show, and a time limit leaves it.
   */
  function damaged(text) {
    return { id: Core.nextId(DAMAGED), label: 'Couldn’t be read', timestamp: 0, words: 0, blocksJson: text };
  }

  function isDamaged(s) {
    return s.id.indexOf(DAMAGED + '_') === 0;
  }

  function textOf(value) {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  /** An archive read back, whole: its snapshots, and an entry for anything in it that can't be read. */
  function parse(raw) {
    if (raw === null || raw === undefined || raw === '') return [];
    var list;
    try {
      list = JSON.parse(raw);
    } catch (_) {
      list = null;
    }
    if (!Array.isArray(list)) return [damaged(textOf(raw))];
    return list.map(function (s) { return isSnapshot(s) ? s : damaged(textOf(s)); });
  }

  /** The snapshots Time-Lapse can show. */
  function readable(list) {
    return list.filter(function (s) { return !isDamaged(s); });
  }

  /** The snapshots within the last `days` (0 keeps every one); the newest is always kept, and what couldn't be read. */
  function prune(list, days, now) {
    if (!days || !list.length) return list;
    var since = now - days * DAY;
    var newest = list[list.length - 1];
    return list.filter(function (s) { return s.timestamp >= since || s === newest || isDamaged(s); });
  }

  /** A stored time limit: one of the choices' days, else 0 (keep every snapshot). */
  function storedKeepDays(value) {
    var days = Number(value);
    return KEEP_CHOICES.some(function (c) { return c.days === days; }) ? days : 0;
  }

  /** How full storage is, in whole percent, when it is at least 80 %; else 0. */
  function fullness(used, quota) {
    if (!(quota > 0) || !(used >= 0)) return 0;
    var percent = Math.floor((used / quota) * 100);
    return percent >= FULL_AT ? percent : 0;
  }

  /** The warning for storage `percent` full: 'device' for the browser's storage, 'drafts' for the drafts' own. */
  function fullWarning(percent, where) {
    if (!percent) return '';
    var what = where === 'drafts' ? 'The drafts’ storage is ' : 'This device’s storage for drafti.ng is ';
    return what + percent + ' % full. Nothing has been dropped: export a backup, delete drafts you no longer need, or set a time limit for snapshots in Settings.';
  }

  var WriteOnSnapshots = {
    RECENT: RECENT,
    SESSION_LABEL: SESSION_LABEL,
    START_LABEL: START_LABEL,
    dayStart: dayStart,
    isTodaysStart: isTodaysStart,
    needsStartOfDay: needsStartOfDay,
    KEEP_CHOICES: KEEP_CHOICES,
    LOCAL_LIMIT: LOCAL_LIMIT,
    wordDiff: wordDiff,
    blocksOf: blocksOf,
    shownText: shownText,
    compareBlocks: compareBlocks,
    summary: summary,
    thenAndNow: thenAndNow,
    revisionLabel: revisionLabel,
    caption: caption,
    overflow: overflow,
    without: without,
    merge: merge,
    archiveKey: archiveKey,
    serialize: serialize,
    parse: parse,
    readable: readable,
    prune: prune,
    storedKeepDays: storedKeepDays,
    fullness: fullness,
    fullWarning: fullWarning
  };

  root.WriteOnSnapshots = WriteOnSnapshots;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSnapshots;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
