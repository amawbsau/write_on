/*
 * Write_On's files in a browser (stream #259, slice K5: EN-02; docs/adr/0078). Where the browser has
 * the File System Access API, a draft opened with its picker, or saved with Save as…, keeps the
 * file's handle while the page is open, and Save writes the draft back to it. This module holds the
 * handles, in memory only, and the rules: a file is read before it is written, and one that isn't
 * as Write_On last read or wrote it is not written over until the writer has answered. Each answer
 * is shaped as the desktop bridge's (electron/main.js): { ok, canceled, filePath, content } or
 * { ok: false, reason, filePath }. Pure: the two pickers are passed in; src/file-ui.js is the page's side.
 */
(function (root) {
  'use strict';

  var FileStatus = root.WriteOnFileStatus || require('./file-status.js');

  var TYPES = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt'] } }];
  var SAVED_AS = [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }];
  // What a browser calls each refusal, as the system's code src/file-status.js has the words for.
  var REASONS = {
    NotAllowedError: 'REFUSED',
    SecurityError: 'REFUSED',
    NotFoundError: 'GONE',
    QuotaExceededError: 'ENOSPC',
    NoModificationAllowedError: 'EBUSY',
    InvalidStateError: 'EBUSY',
    TypeMismatchError: 'EISDIR'
  };

  function failure(err, name) {
    var kind = err && err.name;
    return { ok: false, reason: Object.prototype.hasOwnProperty.call(REASONS, kind) ? REASONS[kind] : '', filePath: name || '' };
  }

  function refusal(name) {
    return Object.assign(new Error('refused'), { name: name });
  }

  /** The fingerprint of the words a browser reads back when `content` is written: no byte-order mark, half a character replaced. */
  function printOf(content) {
    return FileStatus.fingerprint(content.replace(/^\ufeff/, '').replace(/\p{Surrogate}/gu, '\ufffd'));
  }

  /** The file as it is on disk now: { content, print, at, size }. */
  async function look(handle) {
    var file = await handle.getFile();
    var content = await file.text();
    return { content: content, print: FileStatus.fingerprint(content), at: file.lastModified, size: file.size };
  }

  /** The writer's leave to write to the file; the browser asks for it once. */
  async function mayWrite(handle) {
    if (typeof handle.requestPermission !== 'function') return;
    if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw refusal('NotAllowedError');
  }

  /** The whole text written: the browser puts it in the file's place only when all of it is there. */
  async function write(handle, content) {
    var out = await handle.createWritable();
    try {
      await out.write(content);
      await out.close();
    } catch (err) {
      if (typeof out.abort === 'function') await out.abort().catch(function () {});
      throw err;
    }
  }

  /** pickers: { open, save }, the browser's showOpenFilePicker and showSaveFilePicker, or nothing where it has none. */
  function create(pickers) {
    // draft id: { handle, print: the words Write_On last read or wrote there, at, size: the file's when last looked at,
    // mark: the draft's words then, theirs: the print of another program's words the writer has been asked about }
    var held = {};
    var turn = Promise.resolve(); // one read or write at a time: a second Save waits for the first

    function inTurn(run) {
      var mine = turn.then(run);
      turn = mine.catch(function () {});
      return mine;
    }

    function offered() {
      return typeof pickers.open === 'function' && typeof pickers.save === 'function';
    }

    function holds(id) {
      return Object.prototype.hasOwnProperty.call(held, id);
    }

    function nameOf(id) {
      return holds(id) ? held[id].handle.name : '';
    }

    /** The draft `id` is kept in the file `res` was read from (open's or read's answer), known as it was then. */
    function keep(id, res) {
      held[id] = Object.assign({ handle: res.handle, mark: mark(id), theirs: null }, res.seen);
    }

    /** A picker's answer: `run`'s, { canceled } when it was closed, or null when the browser won't show it here. */
    async function pick(show, run) {
      var handle;
      try {
        handle = await show();
      } catch (err) {
        return err && err.name === 'AbortError' ? { ok: true, canceled: true } : null;
      }
      return run(Array.isArray(handle) ? handle[0] : handle);
    }

    async function readFrom(handle) {
      try {
        var now = await look(handle);
        return { ok: true, canceled: false, filePath: handle.name, content: now.content, handle: handle, seen: { print: now.print, at: now.at, size: now.size } };
      } catch (err) {
        return failure(err, handle.name);
      }
    }

    /** File › Open: the file chosen and its words; null when the browser won't show its picker here. */
    function open() {
      return pick(function () { return pickers.open({ types: TYPES, multiple: false }); }, readFrom);
    }

    /** The file draft `id` is kept in, as it is now. */
    function read(id) {
      return readFrom(held[id].handle);
    }

    /** The drafts kept in the same file as `handle`. */
    async function draftsIn(handle) {
      var ids = Object.keys(held);
      var same = await Promise.all(ids.map(function (id) { return handle.isSameEntry(held[id].handle); }));
      return ids.filter(function (id, i) { return same[i]; });
    }

    /** The file `was` seen as `now` is: another program's words wait for the writer's answer. Whether they are ones not seen before. */
    function seen(was, now) {
      var news = now.print !== was.print && now.print !== was.theirs;
      Object.assign(was, { at: now.at, size: now.size, theirs: now.print === was.print ? null : now.print });
      return news;
    }

    /** Whether the file of draft `id` holds another program's words, and the writer hasn't said what is to be done. */
    function unanswered(id) {
      return holds(id) && held[id].theirs !== null;
    }

    /** The file of draft `id` as `res` read it, before the writer is asked about it. */
    function found(id, res) {
      if (holds(id)) seen(held[id], res.seen);
    }

    /** The writer keeps the draft: the next Save may write over the words they were asked about, and no others. */
    function keepMine(id) {
      if (unanswered(id)) Object.assign(held[id], { print: held[id].theirs, theirs: null, mark: null });
    }

    /** Whether draft `id`'s file has changed outside Write_On since it was last looked at: its words are read only when its time or size moved. */
    function changed(id) {
      return inTurn(async function () {
        if (!holds(id)) return false;
        var was = held[id];
        try {
          var file = await was.handle.getFile();
          return (file.lastModified !== was.at || file.size !== was.size) && seen(was, await look(was.handle));
        } catch (_) {
          return false; // it can't be looked at: Save will say why
        }
      });
    }

    /** What is known of a file `content` was just written to: those words. Not read back: what is there by then may be another program's. */
    function wrote(content) {
      return { print: printOf(content), at: null, size: null };
    }

    /**
     * Save draft `id` to its file. { changed: true } while the file holds another program's words and
     * the writer hasn't answered (keepMine, or keep with the file's words); nothing is then written.
     */
    function save(id, content) {
      return inTurn(async function () {
        var was = held[id];
        try {
          await mayWrite(was.handle);
          seen(was, await look(was.handle));
          if (unanswered(id)) return { ok: true, changed: true, filePath: was.handle.name };
          await write(was.handle, content);
          Object.assign(was, wrote(content));
          return { ok: true, canceled: false, filePath: was.handle.name };
        } catch (err) {
          return failure(err, was.handle.name);
        }
      });
    }

    /** Save as…: a file chosen in the browser's own dialog, which asks before one is replaced; the draft is then kept in it. Null when the browser won't show it here. */
    function saveAs(id, name, content) {
      return pick(function () { return pickers.save({ suggestedName: name, types: SAVED_AS }); }, function (handle) {
        return inTurn(async function () {
          try {
            await write(handle, content);
            keep(id, { handle: handle, seen: wrote(content) });
            return { ok: true, canceled: false, filePath: handle.name };
          } catch (err) {
            return failure(err, handle.name);
          }
        });
      });
    }

    /** The fingerprint of the draft's words as its file last had them; null when the file doesn't hold them. */
    function mark(id, print) {
      if (print !== undefined && holds(id)) held[id].mark = print;
      return holds(id) ? held[id].mark : null;
    }

    return {
      offered: offered,
      holds: holds,
      nameOf: nameOf,
      keep: keep,
      open: open,
      read: read,
      draftsIn: draftsIn,
      changed: changed,
      found: found,
      unanswered: unanswered,
      keepMine: keepMine,
      save: save,
      saveAs: saveAs,
      mark: mark
    };
  }

  var WriteOnBrowserFiles = { create: create };

  root.WriteOnBrowserFiles = WriteOnBrowserFiles;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBrowserFiles;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
