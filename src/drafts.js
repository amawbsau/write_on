/*
 * Write_On Drafts
 * Pure decisions behind the drafts sidebar (docs/reviews/2026-12-11-ui-slices.md, slice 4): what
 * each draft's row says, which drafts a search keeps, and the files in "Back up all drafts"; and
 * which of a draft's meta survives a trip through Source (stream #188, slice 4).
 */
(function (root) {
  'use strict';

  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

  /** A line of Markdown as plain words: no heading, quote or list marks, emphasis, code or link targets. */
  function plainLine(line) {
    return line
      .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]/g, '')
      .trim();
  }

  /** The first line of the draft's text that says something, not counting a line that repeats its title. */
  function firstLine(text, title) {
    var lines = String(text || '').split('\n');
    var skip = String(title || '').trim();
    for (var i = 0; i < lines.length; i += 1) {
      var line = plainLine(lines[i]);
      if (line && line !== skip) return line;
    }
    return '';
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function isoDay(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /** When a draft was last edited, as a person would say it; a week or more back, its date. */
  function editedAgo(time, now) {
    var at = Number(time);
    if (!(at > 0)) return '';
    var gap = now - at;
    if (gap < MINUTE) return 'just now';
    if (gap < HOUR) return Math.floor(gap / MINUTE) + ' min ago';
    if (gap < DAY) return Math.floor(gap / HOUR) + ' h ago';
    if (gap < 2 * DAY) return 'yesterday';
    if (gap < 7 * DAY) return Math.floor(gap / DAY) + ' days ago';
    return isoDay(at);
  }

  /**
   * When the draft's text was last edited: its editedAt, or for a draft stored before there was one,
   * its updatedAt (which every save of the open draft moves, so it stays the boot rule's, ADR 0002).
   */
  function editedTime(doc) {
    var d = doc || {};
    var edited = Number(d.editedAt);
    if (edited > 0) return edited;
    var saved = Number(d.updatedAt);
    return saved > 0 ? saved : 0;
  }

  /**
   * The draft's editedAt after a save: kept while its text is the text last seen ({ text, at }),
   * moved to now once it differs. A draft not seen before keeps its own time.
   */
  function editedAfterSave(doc, text, seen, now) {
    if (!seen) return editedTime(doc) || now;
    return seen.text === text ? seen.at : now;
  }

  /** One row of the sidebar, from a draft, its stats (Core.computeDocumentStats) and its settled text. */
  function summarize(doc, stats, text, now) {
    var s = stats || {};
    var words = Number(s.activeWords) || 0;
    var title = doc.title || 'Untitled';
    return {
      id: doc.id,
      title: title,
      firstLine: firstLine(text, title),
      words: words + (words === 1 ? ' word' : ' words'),
      edited: editedAgo(editedTime(doc), now),
      alternatives: Number(s.alternativeCount) || 0,
      ghosts: Number(s.ghostedWords) > 0,
      text: String(text || '')
    };
  }

  /** The rows whose title or text holds every word of the search, ignoring case. */
  function filter(rows, query) {
    var terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(function (row) {
      var hay = ((row.title || '') + '\n' + (row.text || '')).toLowerCase();
      return terms.every(function (term) { return hay.indexOf(term) !== -1; });
    });
  }

  function slug(title) {
    return String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
  }

  /**
   * One .md file per draft, named after its title, in its folder's directory when it has one (WH18:
   * `item.folder`, already safe as a directory name), numbered where two would share a name.
   */
  function backupFiles(items) {
    var taken = {};
    return items.map(function (item) {
      var base = (item.folder ? item.folder + '/' : '') + slug(item.title);
      var name = base + '.md';
      for (var n = 2; taken[name]; n += 1) name = base + '-' + n + '.md';
      taken[name] = true;
      return { name: name, data: item.content };
    });
  }

  /** The backup's file name, for the day it was made. */
  function backupName(now) {
    return 'write-on-drafts-' + isoDay(now) + '.zip';
  }

  /** The paragraph notes, which no module owns: kept whole while the draft has some. */
  var PARAGRAPH_NOTES = {
    metaFields: function (meta) {
      return meta.paragraphNotes ? { paragraphNotes: meta.paragraphNotes } : {};
    }
  };

  /**
   * What owns each field a draft keeps in its meta (ADRs 0012, 0013, 0015, 0019, 0020, 0022), in the
   * order a round trip has always written them. Each exports metaFields(meta): what of it the draft
   * keeps. The modules load after this one in the page, so each is found when first needed.
   */
  var META_FIELDS = [
    ['WriteOnBrief', './brief.js'],
    ['WriteOnPieceKinds', './piece-kinds.js'],
    PARAGRAPH_NOTES,
    ['WriteOnDraftShelf', './draft-shelf.js'],
    ['WriteOnFolders', './folders.js'],
    ['WriteOnTags', './tags.js'],
    ['WriteOnExperiments', './experiments.js'],
    ['WriteOnReaders', './readers.js'],
    ['WriteOnChannels', './channels.js']
  ];

  /** What a linked version for a channel copies from its draft (ADR 0022): brief, kind, folder, tags. */
  var SIBLING_FIELDS = [META_FIELDS[0], META_FIELDS[1], META_FIELDS[4], META_FIELDS[5]];

  function owner(entry) {
    return Array.isArray(entry) ? root[entry[0]] || require(entry[1]) : entry;
  }

  /** Every listed owner's metaFields of `meta`, merged in list order. */
  function fieldsOf(entries, meta) {
    var m = meta || {};
    return entries.reduce(function (out, entry) {
      return Object.assign(out, owner(entry).metaFields(m));
    }, {});
  }

  /** `key` from the old meta when the Source text gave none: what Markdown can't say. */
  function keepUnsaid(out, old, key, said) {
    if (said(old[key]) && !said(out[key])) out[key] = old[key];
  }

  function truthy(value) {
    return Boolean(value);
  }

  function given(value) {
    return value != null;
  }

  /**
   * The meta of a draft rebuilt from its Source text (`fresh`) with what the old meta keeps through
   * the trip: its images under the text's own; the Ghost post, feature image and word budget when the
   * text has none; and every owner's metaFields. Adding a field to a draft's meta means adding its
   * owner to META_FIELDS, nothing in app.js. Neither meta given is changed.
   */
  function keptThroughSource(old, fresh) {
    var o = old || {};
    var out = Object.assign({}, fresh);
    out.images = Object.assign({}, o.images || {}, out.images || {});
    keepUnsaid(out, o, 'ghostPost', truthy);
    keepUnsaid(out, o, 'featureImageRef', truthy);
    keepUnsaid(out, o, 'wordBudget', given);
    return Object.assign(out, fieldsOf(META_FIELDS, o));
  }

  /** The meta a linked version for a channel copies from its draft (ADR 0022). */
  function copiedToSibling(meta) {
    return fieldsOf(SIBLING_FIELDS, meta);
  }

  var WriteOnDrafts = {
    firstLine: firstLine,
    editedAgo: editedAgo,
    editedTime: editedTime,
    editedAfterSave: editedAfterSave,
    summarize: summarize,
    filter: filter,
    backupFiles: backupFiles,
    backupName: backupName,
    keptThroughSource: keptThroughSource,
    copiedToSibling: copiedToSibling
  };

  root.WriteOnDrafts = WriteOnDrafts;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDrafts;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
