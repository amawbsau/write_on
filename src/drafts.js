/*
 * Write_On Drafts
 * Pure decisions behind the drafts sidebar (docs/reviews/2026-12-11-ui-slices.md, slice 4): what
 * each draft's row says, which drafts a search keeps, and the files in "Back up all drafts"; and
 * how a draft's meta is brought up to date from its text (stream #188, slice 4 and source-keeps).
 */
(function (root) {
  'use strict';

  var Days = root.WriteOnDays || (typeof require === 'function' ? require('./days.js') : null);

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

  /** When a draft was last edited, the app's one way of saying when (ADR 0042): "5 minutes ago", "yesterday at 21:20". */
  function editedAgo(time, now) {
    var at = Number(time);
    return at > 0 ? Days.when(at, now) : '';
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
   * `item.folder`, already safe as a directory name), numbered where two would share a name. A draft
   * with source cards (`item.sources`, their JSON) has them beside it as <name>.sources.json (ADR 0069).
   */
  function backupFiles(items) {
    var taken = {};
    var files = [];
    items.forEach(function (item) {
      var base = (item.folder ? item.folder + '/' : '') + slug(item.title);
      var name = base;
      for (var n = 2; taken[name]; n += 1) name = base + '-' + n;
      taken[name] = true;
      files.push({ name: name + '.md', data: item.content });
      if (item.sources) files.push({ name: name + '.sources.json', data: item.sources });
    });
    return files;
  }

  /** The backup's file name, for the day it was made. */
  function backupName(now) {
    return 'write-on-drafts-' + Days.dayKey(new Date(now)) + '.zip';
  }

  /**
   * What a channel copy copies from its draft (ADR 0022): brief, kind, folder, tags. Each owner's
   * metaFields(meta) says what of its field a draft holds (ADR 0035). The modules load after this
   * one in the page, so each is found when first needed.
   */
  var SIBLING_FIELDS = [
    ['WriteOnBrief', './brief.js'],
    ['WriteOnPieceKinds', './piece-kinds.js'],
    ['WriteOnFolders', './folders.js'],
    ['WriteOnTags', './tags.js']
  ];

  function owner(entry) {
    return root[entry[0]] || require(entry[1]);
  }

  /** The meta fields the working .md says in words of its own; its pictures are added to the draft's. */
  var SAID_META = ['overflowNotes', 'references'];

  /** The draft's pictures with the text's: one it has too keeps what the text doesn't say of it (its alt text). */
  function withPictures(old, fresh) {
    var out = Object.assign({}, old);
    Object.keys(fresh || {}).forEach(function (id) { out[id] = Object.assign({}, out[id], fresh[id]); });
    return out;
  }

  /**
   * The meta of a draft brought up to date from its text (Source view, or its file changed outside):
   * all of `old`, but for what the text says and now says otherwise. `was` is the meta read from the
   * text as it last stood, `fresh` from the text now. A field nobody lists is kept (ADR 0035's
   * amendment). None of the three is changed.
   */
  function keptThroughSource(old, fresh, was) {
    var before = was || {};
    var out = Object.assign({}, old);
    out.images = withPictures(out.images, fresh.images);
    SAID_META.forEach(function (key) {
      if (fresh[key] === before[key]) return;
      if (fresh[key] === undefined) delete out[key];
      else out[key] = fresh[key];
    });
    return out;
  }

  /**
   * The meta an Undo or Redo brings back with the words: what the .md says, who wrote a take, the paragraphs' notes,
   * the cards deleted from the Overflow that comes back, and whether the draft is deleted (it is shown).
   */
  var UNDONE_META = SAID_META.concat('images', 'botOptions', 'paragraphNotes', 'deletedCards', 'deletedAt');

  /**
   * An older draft put back (`restored`, by Undo or Redo) over the draft as it is now: its words, and
   * all else as it is now: the file it is kept in and what that holds, what was sent, Time-Lapse,
   * the Board, source cards. A field nobody lists is kept (ADR 0035's amendments). With no draft
   * now, nobody knows what the file holds. Neither is changed.
   */
  function keptThroughUndo(restored, current) {
    var then = restored.meta || {};
    var now = current || restored;
    var meta = Object.assign({}, now.meta);
    if (!current) delete meta.fileMark;
    UNDONE_META.forEach(function (key) {
      if (key in then) meta[key] = then[key];
      else delete meta[key];
    });
    return Object.assign({}, restored, { filePath: now.filePath, meta: meta });
  }

  /** The meta a channel copy copies from its draft (ADR 0022). */
  function copiedToSibling(meta) {
    var m = meta || {};
    return SIBLING_FIELDS.reduce(function (out, entry) {
      return Object.assign(out, owner(entry).metaFields(m));
    }, {});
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
    keptThroughUndo: keptThroughUndo,
    copiedToSibling: copiedToSibling
  };

  root.WriteOnDrafts = WriteOnDrafts;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDrafts;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
