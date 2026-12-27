/*
 * Write_On's files in a browser (stream #259, slice K5: EN-02; docs/adr/0078). Where the browser has
 * the File System Access API, a draft opened with its picker, or saved with Save as…, keeps the
 * file's handle while the page is open, and Save writes the draft back to it. This module holds the
 * handles, in memory only, and the rules: a file is read before it is written, and one that isn't
 * as Write_On last read or wrote it is never written over, but reported as changed, once. Each answer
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
    var held = {}; // draft id: { handle, print, at, size, mark } as the file last was, and the draft's words then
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
      held[id] = Object.assign({ handle: res.handle, mark: mark(id) }, res.seen);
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

    /** Whether the file `was` is no longer as it was; it is then known as it is now, so that a change is said once. */
    async function moved(was) {
      var now = await look(was.handle);
      var changed = now.print !== was.print;
      Object.assign(was, { print: now.print, at: now.at, size: now.size });
      return changed;
    }

    /** Whether draft `id`'s file changed outside Write_On: its words are read only when its time or size moved. */
    function changed(id) {
      return inTurn(async function () {
        if (!holds(id)) return false;
        var was = held[id];
        try {
          var file = await was.handle.getFile();
          return (file.lastModified !== was.at || file.size !== was.size) && await moved(was);
        } catch (_) {
          return false; // it can't be looked at: Save will say why
        }
      });
    }

    async function put(handle, content) {
      await write(handle, content);
      return look(handle);
    }

    /**
     * Save draft `id` to its file. { changed: true } when the file isn't as it was left, and then
     * nothing is written.
     */
    function save(id, content) {
      return inTurn(async function () {
        var was = held[id];
        try {
          await mayWrite(was.handle);
          if (await moved(was)) return { ok: true, changed: true, filePath: was.handle.name };
          var now = await put(was.handle, content);
          Object.assign(was, { print: now.print, at: now.at, size: now.size });
          return { ok: true, canceled: false, filePath: was.handle.name };
        } catch (err) {
          return failure(err, was.handle.name);
        }
      });
    }

    /** Save as…: a file chosen in the browser's own dialog, which asks before one is replaced; the draft is then kept in it. */
    function saveAs(id, name, content) {
      return pick(function () { return pickers.save({ suggestedName: name, types: SAVED_AS }); }, function (handle) {
        return inTurn(async function () {
          try {
            var now = await put(handle, content);
            keep(id, { handle: handle, seen: { print: now.print, at: now.at, size: now.size } });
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
