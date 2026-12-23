/*
 * Write_On Backups
 * When the drafts were last backed up, and when to say so (review of 23 December 2026, EN-01 A;
 * ADR 0049). The record is kept with the settings, on this device only: the moment of the last
 * "Back up all drafts", the days since on which drafts changed, the day the nudge was last shown
 * and whether the browser has been asked to keep this page's storage. The Library says "Last
 * backed up 12 days ago" beside the button; once drafts have changed on seven days without a
 * backup it says that too, and the page nudges once a day. Pure: days and moments are arguments.
 */
(function (root) {
  'use strict';

  var Days = root.WriteOnDays || require('./days.js');

  /** Days on which drafts changed without a backup before the nudge. */
  var NUDGE_DAYS = 7;
  var DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
  var DAY_MS = 24 * 60 * 60 * 1000;

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function dayKeys(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (key, i) {
      return typeof key === 'string' && DAY_KEY.test(key) && list.indexOf(key) === i;
    }).slice(-NUDGE_DAYS);
  }

  /** The record as stored, put right: anything else reads as never backed up, nothing changed. */
  function stored(raw) {
    var r = isObject(raw) ? raw : {};
    var at = Number(r.at);
    return {
      at: Number.isFinite(at) && at > 0 ? at : 0,
      changedDays: dayKeys(r.changedDays),
      nudgedOn: typeof r.nudgedOn === 'string' && DAY_KEY.test(r.nudgedOn) ? r.nudgedOn : '',
      persistAsked: r.persistAsked === true
    };
  }

  /** The record once drafts have changed on this day: the day is counted once, and only seven are kept. */
  function changed(record, day) {
    var r = stored(record);
    if (r.changedDays.indexOf(day) !== -1) return r;
    r.changedDays = dayKeys(r.changedDays.concat(day));
    return r;
  }

  /** The record after a backup at `now`: no changed days, no nudge owed. */
  function backedUp(record, now) {
    var r = stored(record);
    return { at: now, changedDays: [], nudgedOn: '', persistAsked: r.persistAsked };
  }

  /** Whole calendar days from one moment to a later one. */
  function daysBetween(at, now) {
    var from = Days.dateOf(Days.dayKey(new Date(at)));
    var to = Days.dateOf(Days.dayKey(new Date(now)));
    return Math.max(0, Math.round((to - from) / DAY_MS));
  }

  function ago(days) {
    if (days === 0) return 'today';
    return days === 1 ? 'yesterday' : days + ' days ago';
  }

  /** Whether drafts have changed on enough days since the last backup to say so. */
  function due(record) {
    return stored(record).changedDays.length >= NUDGE_DAYS;
  }

  /** The line beside the button: "Never backed up", "Last backed up today", "… 12 days ago". */
  function line(record, now) {
    var r = stored(record);
    return r.at ? 'Last backed up ' + ago(daysBetween(r.at, now)) : 'Never backed up';
  }

  /** The line's title: the moment of the backup, and what a backup is for. */
  function title(record, now) {
    var r = stored(record);
    var when = r.at ? 'Backed up ' + Days.when(r.at, now, 'moment') + '. ' : '';
    return when + 'A backup is a copy outside this app: keep one in case this device or its browser storage is lost.';
  }

  /** What the nudge says, or null while none is owed: once a day, once drafts have changed on seven days. */
  function nudge(record, today) {
    var r = stored(record);
    if (!due(r) || r.nudgedOn === today) return null;
    return r.at
      ? 'Your drafts have changed on ' + NUDGE_DAYS + ' days since the last backup'
      : 'Your drafts have changed on ' + NUDGE_DAYS + ' days and have never been backed up';
  }

  /** The record once the nudge has been shown on this day. */
  function nudged(record, today) {
    var r = stored(record);
    r.nudgedOn = today;
    return r;
  }

  /** The record once the browser has been asked to keep this page's storage. */
  function asked(record) {
    var r = stored(record);
    r.persistAsked = true;
    return r;
  }

  var WriteOnBackups = {
    NUDGE_DAYS: NUDGE_DAYS,
    stored: stored,
    changed: changed,
    backedUp: backedUp,
    due: due,
    line: line,
    title: title,
    nudge: nudge,
    nudged: nudged,
    asked: asked
  };

  root.WriteOnBackups = WriteOnBackups;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBackups;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
