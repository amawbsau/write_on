/*
 * Write_On a law a week
 * Marketing laws (issue #166, slice ML1, option L5): an opt-in 22-week course in Ries & Trout's
 * laws (src/marketing-laws.js). Each week the Library shows one law in a quiet line, a draft with
 * the checks on is asked its one question, its ten-minute exercise opens as an ordinary draft, and
 * the author keeps a one-line note on it. After 22 weeks the notes come out as a draft and the
 * course can start again. Kept as one list in the settings (lawWeek), synced with an account in
 * the shelves' record (docs/adr/0026): the start date { kind: 'start', text: 'YYYY-MM-DD' } and a
 * note per law { kind: 'note', law, text }. Off until turned on: an empty list is no course.
 * Pure: today's date is passed in.
 */
(function (root) {
  'use strict';

  var Laws = root.WriteOnMarketingLaws || (typeof require === 'function' ? require('./marketing-laws.js') : null);

  var Days = root.WriteOnDays || (typeof require === 'function' ? require('./days.js') : null);

  var WEEKS = Laws.LAWS.length;
  var NOTE_MAX = 280;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var NOTES_TITLE = 'My notes on the ' + WEEKS + ' laws';

  var dateKey = Days.dayKey;

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function oneLine(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
  }

  function isStart(e) {
    return e.kind === 'start' && DATE.test(String(e.text));
  }

  function isNote(e) {
    return e.kind === 'note' && Boolean(Laws.law(e.law)) && Boolean(oneLine(e.text));
  }

  /** An entry is known by its kind and law: one start, one note a law. */
  function keyOf(e) {
    return String((e && e.kind) || '') + '\n' + String((e && e.law) || '');
  }

  /** The list as stored: the first start that is a date, the first note on each known law; nothing else. */
  function list(value) {
    var seen = {};
    var out = [];
    (Array.isArray(value) ? value : []).filter(isRecord).forEach(function (e) {
      var key = e.kind === 'note' ? keyOf(e) : 'start';
      if (seen[key] || !(isStart(e) || isNote(e))) return;
      seen[key] = true;
      out.push(e.kind === 'start' ? { kind: 'start', text: e.text } : { kind: 'note', law: e.law, text: oneLine(e.text) });
    });
    return out;
  }

  function startOf(entries) {
    var s = list(entries).filter(function (e) { return e.kind === 'start'; })[0];
    return s ? s.text : '';
  }

  function isOn(entries) {
    return Boolean(startOf(entries));
  }

  function notesOf(entries) {
    return list(entries).filter(function (e) { return e.kind === 'note'; });
  }

  /** Turned on (or started again) today: the start date first, the notes kept. */
  function begin(entries, today) {
    return [{ kind: 'start', text: dateKey(today) }].concat(notesOf(entries));
  }

  /** Turned off: the start goes, the notes stay. */
  function stop(entries) {
    return notesOf(entries);
  }

  function dayNumber(key) {
    var m = DATE.exec(key);
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
  }

  /**
   * Where the course is today: { week (1 to 22, 23 once done), of, law (null once done), finished,
   * line (the Library's quiet line), note (the author's note on the law) }; null while it is off.
   */
  function current(entries, today) {
    var start = startOf(entries);
    if (!start) return null;
    var days = Math.max(0, dayNumber(dateKey(today)) - dayNumber(start));
    var week = Math.min(Math.floor(days / 7) + 1, WEEKS + 1);
    var finished = week > WEEKS;
    var l = finished ? null : Laws.at(week - 1);
    return {
      week: week, of: WEEKS, law: l, finished: finished,
      line: finished ? WEEKS + ' weeks done · your notes on the laws' : 'Week ' + week + ' of ' + WEEKS + ' · ' + l.title + ' · after ' + Laws.CREDIT,
      note: l ? note(entries, l.id) : ''
    };
  }

  /** The week's one question for a draft with the checks on, credited; null while off or once done. */
  function question(entries, today) {
    var now = current(entries, today);
    if (!now || now.finished) return null;
    return { week: now.week, law: now.law.id, text: now.law.title + ': ' + now.law.questions[0], source: Laws.source(now.law) };
  }

  function note(entries, lawId) {
    var n = notesOf(entries).filter(function (e) { return e.law === lawId; })[0];
    return n ? n.text : '';
  }

  /** The list with the note on a law set to one line of `text`; an empty one removes it. */
  function withNote(entries, lawId, text) {
    var kept = list(entries).filter(function (e) { return !(e.kind === 'note' && e.law === lawId); });
    var line = oneLine(text);
    if (!line || !Laws.law(lawId)) return kept;
    return kept.concat([{ kind: 'note', law: lawId, text: line }]);
  }

  function block(type, text) {
    return { type: type, text: text };
  }

  /** The week's exercise as an ordinary draft: the law credited, ten minutes' work, its questions, room to write. */
  function exercise(now) {
    var l = now.law;
    var title = 'Week ' + now.week + ' of ' + now.of + ': ' + l.title;
    var blocks = [
      block('h1', title),
      block('p', l.title + ', after ' + Laws.CREDIT + ': ' + l.line),
      block('h2', 'Ten minutes'),
      block('p', l.exercise),
      block('p', ''),
      block('h2', 'Questions to answer')
    ].concat(l.questions.map(function (q) { return block('p', q); }), [block('p', '')]);
    return { title: title, blocks: blocks };
  }

  /** The notes as a draft, a section a law in the book's order, crediting the book. */
  function notesDraft(entries) {
    var blocks = [
      block('h1', NOTES_TITLE),
      block('p', 'One line a week on each of the laws in ' + Laws.BOOK + '.')
    ];
    Laws.LAWS.forEach(function (l) {
      var text = note(entries, l.id);
      if (text) blocks.push(block('h2', l.title), block('p', text));
    });
    return { title: NOTES_TITLE, blocks: blocks };
  }

  var WriteOnLawWeek = {
    WEEKS: WEEKS,
    NOTE_MAX: NOTE_MAX,
    keyOf: keyOf,
    list: list,
    isOn: isOn,
    begin: begin,
    stop: stop,
    current: current,
    question: question,
    note: note,
    withNote: withNote,
    exercise: exercise,
    notesDraft: notesDraft
  };

  root.WriteOnLawWeek = WriteOnLawWeek;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLawWeek;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
