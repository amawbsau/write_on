/*
 * Write_On Folders
 * Where a draft lives (writing help WH18, #91 item 1 "Tags and folders", ADR 0013). A draft is in
 * one folder or none: `doc.meta.folder`, a path such as "Clients" (one level to start, so a name
 * holds no "/"; nesting can come later without changing what is stored). It travels with the
 * draft: stored with it, synced as meta, kept through a Source round trip. The list of folders and
 * their order, so a folder can be empty, is a setting (`draftFolders`), with the ones closed in the
 * Drafts list (`draftFoldersClosed`). Folders are separate from Finished and Recently deleted
 * (src/draft-lists.js): a finished or deleted draft keeps its folder.
 * Pure: src/app.js draws the groups and does the storing.
 */
(function (root) {
  'use strict';

  var MAX_NAME = 60;

  /** A folder name as typed, made one trimmed line of one level, at most 60 characters; '' if nothing is left. */
  function cleanName(name) {
    var text = String(name == null ? '' : name).replace(/[/\\]+/g, '-').replace(/\s+/g, ' ').trim();
    return text.slice(0, MAX_NAME).trim();
  }

  /** The draft's folder, or '' when it has none. */
  function folderOf(doc) {
    var folder = doc && doc.meta && doc.meta.folder;
    return typeof folder === 'string' ? folder.trim() : '';
  }

  /** Puts the draft in a folder; an empty name takes it out of any. */
  function moveTo(doc, folder) {
    if (!doc.meta) doc.meta = {};
    var name = cleanName(folder);
    if (name) doc.meta.folder = name;
    else delete doc.meta.folder;
  }

  /** The stored list: clean names, each once, in the author's order. */
  function stored(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (n) {
      var name = cleanName(n);
      if (name && out.indexOf(name) === -1) out.push(name);
    });
    return out;
  }

  function byName(a, b) {
    return a.toLowerCase() < b.toLowerCase() ? -1 : 1;
  }

  /** The folders to show: the stored ones in order, then any a draft is in (from another device, say), sorted. */
  function list(saved, docs) {
    var out = stored(saved);
    var extra = [];
    docs.forEach(function (d) {
      var f = folderOf(d);
      if (f && out.indexOf(f) === -1 && extra.indexOf(f) === -1) extra.push(f);
    });
    return out.concat(extra.sort(byName));
  }

  /** { folders, name }: the list with a new folder at its end (once); name is '' when nothing was given. */
  function add(saved, typed) {
    var folders = stored(saved);
    var name = cleanName(typed);
    if (name && folders.indexOf(name) === -1) folders.push(name);
    return { folders: folders, name: name };
  }

  /** Deletes a folder: its drafts move to the top level (none is deleted). { folders, moved: their ids }. */
  function remove(saved, docs, name) {
    var moved = [];
    docs.forEach(function (d) {
      if (folderOf(d) !== name) return;
      delete d.meta.folder;
      moved.push(d.id);
    });
    return { folders: stored(saved).filter(function (f) { return f !== name; }), moved: moved };
  }

  /** The closed folders, with this one opened if it was closed, closed if it was open. */
  function toggleClosed(closed, name) {
    var list = stored(closed);
    var at = list.indexOf(name);
    if (at === -1) list.push(name);
    else list.splice(at, 1);
    return list;
  }

  /**
   * The Drafts list's layout: { loose: rows in no shown folder (at the top), groups: [{ name, rows, open }] }.
   * Each row carries its draft as `doc`. Options: closed (names), showEmpty (keep folders with no rows),
   * searching (only folders with a match, all open).
   */
  function group(rows, folders, options) {
    var opts = options || {};
    var closed = stored(opts.closed);
    var groups = folders.map(function (name) {
      return { name: name, rows: [], open: Boolean(opts.searching) || closed.indexOf(name) === -1 };
    });
    var loose = [];
    rows.forEach(function (r) {
      var at = folders.indexOf(folderOf(r.doc));
      if (at === -1) loose.push(r);
      else groups[at].rows.push(r);
    });
    var keepEmpty = opts.showEmpty && !opts.searching;
    return { loose: loose, groups: groups.filter(function (g) { return g.rows.length || keepEmpty; }) };
  }

  /** The folder field, for a Source round trip that rebuilds meta. */
  function metaFields(meta) {
    var folder = folderOf({ meta: meta });
    return folder ? { folder: folder } : {};
  }

  /** A folder's name as a directory in the backup zip: no characters a file system refuses, no leading dots. */
  function zipDir(name) {
    var clean = cleanName(name);
    if (!clean) return '';
    return clean.replace(/[:*?"<>|]/g, '-').replace(/^\.+/, '') || 'folder';
  }

  var WriteOnFolders = {
    MAX_NAME: MAX_NAME,
    cleanName: cleanName,
    folderOf: folderOf,
    moveTo: moveTo,
    stored: stored,
    list: list,
    add: add,
    remove: remove,
    toggleClosed: toggleClosed,
    group: group,
    metaFields: metaFields,
    zipDir: zipDir
  };

  root.WriteOnFolders = WriteOnFolders;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFolders;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
