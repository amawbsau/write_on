/*
 * Write_On Milestones and the weekly recap
 * Slice K4 of the Keep writing stream (issue #26), from the writing log (src/writing-log.js) and the
 * chain (src/writing-chain.js). Milestones are quiet marks in the chain calendar: the day a draft's
 * words written first reach 1,000, and the days a chain reaches 7, 30 and 100 (in its own unit, days
 * or weeks). The recap is the week before this one, Monday to Sunday: words written, days written
 * on, the longest sprint and the draft most worked on; it is due on the first open of a week. Pure:
 * dates come as arguments, and drafts' titles through a function.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DRAFT_WORDS = 1000;
  var CHAINS = [7, 30, 100];

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function keyOf(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function dateOf(key) {
    var p = key.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12);
  }

  function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
  }

  function monday(date) {
    return addDays(date, -((date.getDay() + 6) % 7));
  }

  function plural(n, unit) {
    return grouped(n) + ' ' + unit + (n === 1 ? '' : 's');
  }

  /** A whole number with its thousands grouped: 1,234. */
  function grouped(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function addMark(marks, key, mark) {
    (marks[key] = marks[key] || []).push(mark);
  }

  /** The day each draft's words written, added up from its first day, first reach 1,000. */
  function draftMarks(log, marks) {
    var totals = {};
    Object.keys(log.days).sort().forEach(function (key) {
      var drafts = log.days[key].drafts;
      Object.keys(drafts).forEach(function (id) {
        var before = totals[id] || 0;
        totals[id] = before + drafts[id];
        if (before < DRAFT_WORDS && totals[id] >= DRAFT_WORDS) addMark(marks, key, { kind: 'draft', docId: id });
      });
    });
  }

  /**
   * The milestones, by day: { 'YYYY-MM-DD': [{ kind: 'chain', length, unit } | { kind: 'draft', docId }] },
   * from the log and the chain's history (WriteOnWritingChain.history). Chains come first.
   */
  function marks(log, history) {
    var result = {};
    Object.keys(history.days).sort().forEach(function (key) {
      var length = history.days[key].chain;
      if (CHAINS.indexOf(length) !== -1) addMark(result, key, { kind: 'chain', length: length, unit: history.unit });
    });
    draftMarks(log, result);
    return result;
  }

  function describeMark(mark, titleOf) {
    if (mark.kind === 'chain') return 'Milestone: a ' + mark.length + '-' + mark.unit + ' chain.';
    var title = titleOf(mark.docId);
    return 'Milestone: the first 1,000 words in ' + (title ? '“' + title + '”' : 'a draft') + '.';
  }

  /** A day's milestones in words, for a screen reader and a tooltip; '' for none. */
  function describeMarks(list, titleOf) {
    return (list || []).map(function (mark) { return describeMark(mark, titleOf); }).join(' ');
  }

  /** The week before the week of `today`: its Monday and Sunday. */
  function lastWeek(today) {
    var start = addDays(monday(today), -7);
    return { from: keyOf(start), to: keyOf(addDays(start, 6)) };
  }

  /** Whether the recap is due: not yet shown since this week's Monday. */
  function recapDue(log, today) {
    return !log.recapShown || log.recapShown < keyOf(monday(today));
  }

  /** The longer of two sprints: more minutes, then more words; the first on a tie. */
  function longer(a, b) {
    if (!a) return b;
    if (b.minutes !== a.minutes) return b.minutes > a.minutes ? b : a;
    return b.words > a.words ? b : a;
  }

  function weekDays(log, week) {
    return Object.keys(log.days).sort().filter(function (key) {
      return key >= week.from && key <= week.to;
    }).map(function (key) { return log.days[key]; });
  }

  function mostWorked(drafts) {
    var best = null;
    Object.keys(drafts).forEach(function (id) {
      if (!best || drafts[id] > best.words) best = { docId: id, words: drafts[id] };
    });
    return best;
  }

  /**
   * The recap of last week (lastWeek): words written, days written on, the longest sprint
   * ({ minutes, words } or null) and the draft most worked on ({ docId, words } or null); null for a
   * week with no writing and no sprints.
   */
  function recap(log, today) {
    var week = lastWeek(today);
    var r = { from: week.from, to: week.to, words: 0, days: 0, sprint: null, draft: null };
    var drafts = {};
    var sprints = 0;
    weekDays(log, week).forEach(function (entry) {
      r.words += entry.words;
      if (entry.words > 0) r.days += 1;
      Object.keys(entry.drafts).forEach(function (id) { drafts[id] = (drafts[id] || 0) + entry.drafts[id]; });
      (entry.sprints || []).forEach(function (s) {
        sprints += 1;
        r.sprint = longer(r.sprint, { minutes: s.minutes, words: s.words });
      });
    });
    r.draft = mostWorked(drafts);
    return r.words > 0 || sprints > 0 ? r : null;
  }

  function dayAndMonth(key) {
    var date = dateOf(key);
    return { day: date.getDate(), month: MONTHS[date.getMonth()] };
  }

  /** The recap's week in words: "7 to 13 December", or "30 November to 6 December". */
  function weekTitle(r) {
    var from = dayAndMonth(r.from);
    var to = dayAndMonth(r.to);
    var start = from.month === to.month ? String(from.day) : from.day + ' ' + from.month;
    return start + ' to ' + to.day + ' ' + to.month;
  }

  /** The recap in lines: words, days, then the longest sprint and the most-worked draft when it has them. */
  function recapLines(r, titleOf) {
    var lines = [plural(r.words, 'word') + ' written', 'Wrote on ' + plural(r.days, 'day')];
    if (r.sprint) lines.push('Longest sprint: ' + plural(r.sprint.minutes, 'minute') + ', ' + plural(r.sprint.words, 'word'));
    if (r.draft) {
      var title = titleOf(r.draft.docId);
      lines.push('Most worked on: ' + (title ? '“' + title + '”' : 'a draft no longer here') + ', ' + plural(r.draft.words, 'word'));
    }
    return lines;
  }

  var WriteOnMilestones = {
    DRAFT_WORDS: DRAFT_WORDS,
    CHAINS: CHAINS,
    keyOf: keyOf,
    grouped: grouped,
    marks: marks,
    describeMarks: describeMarks,
    lastWeek: lastWeek,
    recapDue: recapDue,
    recap: recap,
    weekTitle: weekTitle,
    recapLines: recapLines
  };

  root.WriteOnMilestones = WriteOnMilestones;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMilestones;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
