/*
 * The truth about a draft's file (stream #259, slice D2; ADR 0043's amendment of 23 December 2026).
 * A draft opened from or saved to a file is kept in two places: the app's own storage, on every
 * save, and the file, only when the writer saves it. This module says which the words are in:
 * a fingerprint of the draft as its file last had it (meta.fileMark), what the save status says
 * for it (EL-02), the window title's mark, and a failed open, save or export in plain words
 * (EL-03). Pure: src/file-ui.js does the page's side.
 */
(function (root) {
  'use strict';

  var MARK = '● '; // before the window's title while the file is behind, as editors mark unsaved changes
  var SAFE = ' Your draft is still safe in Write_On.';

  // What main's reason codes (Node's, electron/ipc-guard.js fileFailure) mean to a writer.
  var READING = {
    ENOENT: 'it is no longer there',
    EACCES: 'Write_On isn\'t allowed to read it',
    EPERM: 'Write_On isn\'t allowed to read it',
    EBUSY: 'another program is using it',
    EISDIR: 'it is a folder, not a file'
  };
  var WRITING = {
    ENOENT: 'its folder is no longer there',
    EACCES: 'it can\'t be written to there',
    EPERM: 'it can\'t be written to there',
    EROFS: 'it can\'t be written to there',
    ENOSPC: 'the disk is full',
    EBUSY: 'another program is using it',
    EISDIR: 'a folder has that name',
    ENAMETOOLONG: 'its name is too long'
  };

  function mix(text, seed, factor) {
    var h = seed;
    for (var i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), factor);
    return h >>> 0;
  }

  /** A short mark of `text` (two 32-bit hashes, hex): equal for equal words, never the words themselves. */
  function fingerprint(text) {
    var t = String(text == null ? '' : text);
    return mix(t, 0xdeadbeef, 2654435761).toString(16) + mix(t, 0x41c6ce57, 1597334677).toString(16);
  }

  /** The last part of a path, either slash. */
  function baseName(filePath) {
    return String(filePath || '').split(/[\\/]/).pop();
  }

  /** Note that the draft's file now holds `text`: its fingerprint goes in the draft's meta. Gives the draft. */
  function written(doc, text) {
    if (!doc) return null;
    if (!doc.meta) doc.meta = {};
    doc.meta.fileMark = fingerprint(text);
    return doc;
  }

  function inStep(doc, text) {
    return Boolean(doc.meta) && doc.meta.fileMark === fingerprint(text);
  }

  /**
   * What the save status names for a draft whose working Markdown is `text`: { file, fileBehind }.
   * `file` is the file's name ('' when the draft has none); `fileBehind` is '' when the file holds
   * these words, 'not updated' when the draft has moved on, and 'not written' when the last write,
   * to `failedName`, failed.
   */
  function status(doc, text, failedName) {
    if (failedName) return { file: failedName, fileBehind: 'not written' };
    if (!doc || !doc.filePath) return { file: '', fileBehind: '' };
    return { file: baseName(doc.filePath), fileBehind: inStep(doc, text) ? '' : 'not updated' };
  }

  /** The field this module keeps in a draft's meta (kept through Source view, src/drafts.js). */
  function metaFields(meta) {
    return meta && typeof meta.fileMark === 'string' ? { fileMark: meta.fileMark } : {};
  }

  /** The window's title, with the mark for unsaved changes before it while the file is behind. */
  function windowTitle(title, behind) {
    var plain = String(title || '');
    if (plain.indexOf(MARK) === 0) plain = plain.slice(MARK.length);
    return behind ? MARK + plain : plain;
  }

  function why(words, reason) {
    var code = typeof reason === 'string' && /^[A-Z0-9_]+$/.test(reason) ? reason : '';
    if (Object.prototype.hasOwnProperty.call(words, code)) return words[code];
    return code ? 'the system refused (' + code + ')' : 'the system refused';
  }

  /**
   * A failed open, save or export in plain words (EL-03). `action` is 'open', 'save' or 'export';
   * `failure` is main's reply, { ok: false, reason, filePath }.
   */
  function failureWords(action, failure) {
    var f = failure || {};
    var reading = action === 'open';
    var name = baseName(f.filePath) || 'the file';
    return 'Couldn\'t ' + action + ' ' + name + ': ' + why(reading ? READING : WRITING, f.reason) + '.' + (reading ? '' : SAFE);
  }

  var WriteOnFileStatus = {
    fingerprint: fingerprint,
    baseName: baseName,
    written: written,
    status: status,
    metaFields: metaFields,
    windowTitle: windowTitle,
    failureWords: failureWords
  };

  root.WriteOnFileStatus = WriteOnFileStatus;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFileStatus;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
