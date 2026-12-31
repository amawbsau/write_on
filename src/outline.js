/*
 * Write_On Outline (writing help, item 10, issue #22)
 * The outline beside the page: each paragraph's job (its first sentence), the questions worth
 * asking of it (it leans on the paragraph before, its first sentence runs long, it is long enough
 * to do two jobs, another paragraph has the same job), and the author's one-line note. Notes live
 * in the draft's own data (doc.meta.paragraphNotes, never the .md file: the owner's decision of
 * 13 December 2026), as [{ blockId, lead, note }]: a note finds its paragraph by block id, and
 * by its opening words (lead) when the id is new, as after sync or a trip through Source. It asks,
 * never writes. Pure: paragraphs in, rows out; src/app.js draws the panel and stores the notes.
 */
(function (root) {
  'use strict';

  var NOTE_LENGTH = 140;
  var JOB_LENGTH = 160;
  var LEAD_WORDS = 8;
  var LONG_LEAD = 35;
  var MANY_WORDS = 180;
  var SAME_JOB = 0.5;
  var MIN_CONTENT = 3;
  var NOT_WRITTEN = 'Not written yet';
  var HEADINGS = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };

  /** Opening words that point back to the paragraph before. */
  var LEANS = ['this', 'that', 'these', 'those', 'it', 'they', 'such'];

  /** Words left out when two jobs are compared. */
  var STOP = (
    'a an and are as at be been but by can could do does for from had has have he her his i if in into is it its ' +
    'more most my no not of on one or our she so than that the their them then there these they this those to ' +
    'too us very was we were what when which who will with would you your'
  ).split(' ');

  function wordsOf(text) {
    return String(text || '').split(/\s+/).filter(Boolean);
  }

  function sentencesOf(text) {
    return String(text || '').trim().split(/(?<=[.!?]["'”’)]*)\s+/).filter(Boolean);
  }

  function bare(word) {
    return word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  }

  /** A paragraph's opening words, lower case and bare, to find it again when its id is new. */
  function lead(text) {
    return wordsOf(text).map(bare).filter(Boolean).slice(0, LEAD_WORDS).join(' ');
  }

  /** A note as stored: one line, trimmed, at most NOTE_LENGTH characters. */
  function cleanNote(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, NOTE_LENGTH);
  }

  function shorten(text) {
    return text.length > JOB_LENGTH ? text.slice(0, JOB_LENGTH).trim() + '…' : text;
  }

  function contentWords(text) {
    var seen = {};
    wordsOf(text).map(bare).forEach(function (w) {
      if (w && STOP.indexOf(w) === -1) seen[w] = true;
    });
    return Object.keys(seen);
  }

  function overlap(a, b) {
    var shared = a.filter(function (w) { return b.indexOf(w) !== -1; }).length;
    return shared / (a.length + b.length - shared);
  }

  function ownFlags(first, words) {
    var flags = [];
    var opener = wordsOf(first)[0] || '';
    if (LEANS.indexOf(bare(opener)) !== -1) {
      flags.push({ id: 'leans', text: 'Opens with “' + opener.replace(/[^\p{L}]/gu, '') + '”: its job leans on the paragraph before. What is its own point?' });
    }
    var leadWords = wordsOf(first).length;
    if (leadWords > LONG_LEAD) {
      flags.push({ id: 'long-lead', text: 'Its first sentence runs to ' + leadWords + ' words: what is the one thing it says?' });
    }
    if (words > MANY_WORDS) flags.push({ id: 'many-jobs', text: words + ' words: is it doing more than one job?' });
    return flags;
  }

  function paragraphRow(block, number) {
    var sentences = sentencesOf(block.text);
    var words = wordsOf(block.text).length;
    return {
      kind: 'paragraph', blockId: block.id, number: number, job: shorten(sentences[0]), lead: lead(block.text),
      words: words, sentences: sentences.length, note: '', flags: ownFlags(sentences[0], words),
      content: contentWords(sentences[0])
    };
  }

  /** An empty paragraph kept for its note: drafts have them from the Board's "not written yet" cards (ADR 0052, cut). */
  function plannedRow(id, number) {
    return {
      kind: 'paragraph', blockId: id, number: number, job: NOT_WRITTEN, lead: '', words: 0, sentences: 0,
      note: '', flags: [], content: [], planned: true
    };
  }

  /** Flag both of each pair of paragraphs whose jobs share most of their words. */
  function flagSameJobs(paras) {
    paras.forEach(function (a, i) {
      paras.slice(i + 1).forEach(function (b) {
        if (a.content.length < MIN_CONTENT || b.content.length < MIN_CONTENT) return;
        if (overlap(a.content, b.content) < SAME_JOB) return;
        a.flags.push({ id: 'same-job', text: 'The same job as paragraph ' + b.number + '?' });
        b.flags.push({ id: 'same-job', text: 'The same job as paragraph ' + a.number + '?' });
      });
    });
  }

  function isNote(n) {
    return Boolean(n) && typeof n === 'object' && typeof n.blockId === 'string' && cleanNote(n.note) !== '';
  }

  function storedNotes(raw) {
    return (Array.isArray(raw) ? raw : []).filter(isNote).map(function (n) {
      return { blockId: n.blockId, lead: typeof n.lead === 'string' ? n.lead : '', note: cleanNote(n.note) };
    });
  }

  /** Each note's paragraph: by id first, then by lead among the paragraphs still free. */
  function attach(notes, paras) {
    var byId = {};
    paras.forEach(function (row) { byId[row.blockId] = row; });
    var homes = notes.map(function (n) {
      var row = byId[n.blockId];
      if (row && !row.taken) row.taken = true;
      else row = null;
      return row;
    });
    return homes.map(function (row, i) {
      if (row) return row;
      var free = paras.filter(function (r) { return !r.taken && r.lead === notes[i].lead; })[0];
      if (free) free.taken = true;
      return free || null;
    });
  }

  function relink(raw, paras) {
    var notes = storedNotes(raw);
    var homes = attach(notes, paras);
    var out = { notes: [], orphans: [] };
    notes.forEach(function (n, i) {
      var row = homes[i];
      if (!row) {
        out.notes.push(n);
        out.orphans.push(n);
        return;
      }
      row.note = n.note;
      out.notes.push({ blockId: row.blockId, lead: row.lead, note: n.note });
    });
    out.changed = JSON.stringify(out.notes) !== JSON.stringify(raw);
    return out;
  }

  function tidy(row) {
    delete row.content;
    delete row.taken;
    return row;
  }

  /**
   * The outline of clean blocks ([{ id, type, text }], text without markup) with the stored notes:
   * { rows, notes (relinked, to store when changed), orphans (notes whose paragraph has gone),
   * changed }. A row is a heading ({ kind, blockId, level, text }) or a paragraph ({ kind,
   * blockId, number, job, lead, words, sentences, note, flags: [{ id, text }] }). An empty paragraph is
   * a row only while it has a note (`planned`: its job reads "Not written yet").
   */
  function build(blocks, rawNotes) {
    var rows = [];
    var paras = [];
    var noted = {};
    storedNotes(rawNotes).forEach(function (n) { noted[n.blockId] = true; });
    blocks.forEach(function (b) {
      var text = String(b.text || '').trim();
      if (!text && !noted[b.id]) return;
      if (text && HEADINGS[b.type]) rows.push({ kind: 'heading', blockId: b.id, level: HEADINGS[b.type], text: text });
      if (b.type !== 'p') return;
      var row = text ? paragraphRow({ id: b.id, text: text }, paras.length + 1) : plannedRow(b.id, paras.length + 1);
      paras.push(row);
      rows.push(row);
    });
    flagSameJobs(paras);
    var linked = relink(rawNotes, paras);
    rows.forEach(tidy);
    return { rows: rows, notes: linked.notes, orphans: linked.orphans, changed: linked.changed };
  }

  /** The notes with row's note set to text: added, changed, or removed when text is empty. */
  function setNote(notes, row, text) {
    var note = cleanNote(text);
    var out = storedNotes(notes).filter(function (n) { return n.blockId !== row.blockId; });
    if (!note) return out;
    var at = storedNotes(notes).map(function (n) { return n.blockId; }).indexOf(row.blockId);
    var entry = { blockId: row.blockId, lead: row.lead, note: note };
    if (at === -1) out.push(entry);
    else out.splice(at, 0, entry);
    return out;
  }

  /** The notes without one of them (an orphan the author lets go). */
  function removeNote(notes, gone) {
    var key = JSON.stringify(gone);
    var done = false;
    return storedNotes(notes).filter(function (n) {
      if (done || JSON.stringify(n) !== key) return true;
      done = true;
      return false;
    });
  }

  var WriteOnOutline = {
    NOTE_LENGTH: NOTE_LENGTH,
    JOB_LENGTH: JOB_LENGTH,
    lead: lead,
    cleanNote: cleanNote,
    build: build,
    setNote: setNote,
    removeNote: removeNote
  };

  root.WriteOnOutline = WriteOnOutline;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOutline;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
