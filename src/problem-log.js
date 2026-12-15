/*
 * Write_On problem log
 * Thinking and strategy (issue #147, slice TS3, option P1; docs/adr/0021): one list, across every
 * draft, of the problems people tell the author about: each in the client's own words, who has it,
 * how often the author hears it, how painful it is, what they do about it now and how well it fits
 * the author's work. Ranked by how often × how painful × fit, so the problem worth writing about
 * comes first. Fed from customer words (src/shelves.js) and phrases recurring in pasted notes, by
 * the author's choice (the notes themselves are never kept). Kept on the device as the setting
 * `problemLog`, and synced with a signed-in author's account with the shelves (src/shelf-sync.js).
 * Pure: src/app.js draws the log and stores what the author keeps.
 */
(function (root) {
  'use strict';

  var MAX_ENTRIES = 100;
  var MAX_TEXT = 400;
  var MAX_LINE = 120;
  var MAX_HEARD = 999;

  var PAINS = [
    { id: 'nuisance', label: 'A nuisance', weight: 1 },
    { id: 'costly', label: 'Costly', weight: 2 },
    { id: 'severe', label: 'Severe', weight: 3 }
  ];

  var FITS = [
    { id: 'fits', label: 'Fits your work', weight: 2 },
    { id: 'partly', label: 'Partly fits', weight: 1 },
    { id: 'no', label: 'Doesn’t fit your work', weight: 0 }
  ];

  var DEFAULT_PAIN = 'costly';
  var DEFAULT_FIT = 'fits';

  function clip(value, max) {
    return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
  }

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function find(choices, id) {
    return choices.filter(function (c) { return c.id === id; })[0];
  }

  function choiceOf(choices, id, fallback) {
    return find(choices, id) ? id : fallback;
  }

  function heardOf(value) {
    var n = Math.floor(Number(value));
    if (!isFinite(n) || n < 1) return 1;
    return Math.min(n, MAX_HEARD);
  }

  /** A problem as the log keeps it, or null when it has no words. */
  function entry(item) {
    if (!isRecord(item)) return null;
    var text = clip(item.text, MAX_TEXT);
    if (!text) return null;
    return {
      text: text,
      who: clip(item.who, MAX_LINE),
      heard: heardOf(item.heard),
      pain: choiceOf(PAINS, item.pain, DEFAULT_PAIN),
      now: clip(item.now, MAX_LINE),
      fit: choiceOf(FITS, item.fit, DEFAULT_FIT)
    };
  }

  function keyOf(text) {
    return String(text).toLowerCase();
  }

  /** The log, tidied: each problem once by its words, whatever their case, a hundred at most. */
  function list(value) {
    var seen = {};
    var out = [];
    (Array.isArray(value) ? value : []).forEach(function (item) {
      var e = entry(item);
      if (!e || out.length >= MAX_ENTRIES || seen[keyOf(e.text)]) return;
      seen[keyOf(e.text)] = true;
      out.push(e);
    });
    return out;
  }

  /** How often × how painful × how well it fits. */
  function score(e) {
    return e.heard * find(PAINS, e.pain).weight * find(FITS, e.fit).weight;
  }

  /** The log ranked, highest score first, ties in the log's order: [{ entry, index, score }]. */
  function ranked(value) {
    return list(value).map(function (e, index) { return { entry: e, index: index, score: score(e) }; })
      .sort(function (a, b) { return b.score - a.score || a.index - b.index; });
  }

  function heardLine(n) {
    return n === 1 ? 'heard once' : 'heard ' + n + '×';
  }

  /** One line under the problem's words: how often, how painful, the fit, who, and what they do now. */
  function line(e) {
    var pain = find(PAINS, e.pain).label;
    return [
      heardLine(e.heard),
      pain.charAt(0).toLowerCase() + pain.slice(1),
      find(FITS, e.fit).label.toLowerCase(),
      e.who,
      e.now ? 'now: ' + e.now : ''
    ].filter(Boolean).join(' · ');
  }

  /** The log with the problem at `index` heard once more (a copy). */
  function heardAgain(value, index) {
    return (Array.isArray(value) ? value : []).map(function (e, i) {
      return i === index ? Object.assign({}, e, { heard: Math.min(e.heard + 1, MAX_HEARD) }) : e;
    });
  }

  /** The phrases (customer words, or recurring in pasted notes) not yet in the log, each once. */
  function notLogged(value, phrases) {
    var seen = {};
    (Array.isArray(value) ? value : []).forEach(function (e) { seen[keyOf(e.text)] = true; });
    return (phrases || []).filter(function (p) {
      var key = keyOf(p);
      if (!p || seen[key]) return false;
      seen[key] = true;
      return true;
    });
  }

  var WriteOnProblemLog = {
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_TEXT: MAX_TEXT,
    MAX_LINE: MAX_LINE,
    PAINS: PAINS.map(function (p) { return { id: p.id, label: p.label }; }),
    FITS: FITS.map(function (f) { return { id: f.id, label: f.label }; }),
    entry: entry,
    list: list,
    score: score,
    ranked: ranked,
    line: line,
    heardAgain: heardAgain,
    notLogged: notLogged
  };

  root.WriteOnProblemLog = WriteOnProblemLog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnProblemLog;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
