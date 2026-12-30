/*
 * The truth about a draft's file (stream #259, slice D2; ADR 0043's amendment of 23 December 2026).
 * A draft opened from or saved to a file is kept in two places: the app's own storage, on every
 * save, and the file, only when the writer saves it. This module says which the words are in:
 * a fingerprint of the draft as its file last had it (meta.fileMark), what the save status says
 * for it (EL-02), the window title's mark, a failed open or save in plain words (EL-03), a file
 * that changed outside Write_On (EE-03), and a file opened again when a draft already has it
 * (EL-05, ADR 0058). Pure: src/file-ui.js does the page's side.
 */
(function (root) {
  'use strict';

  var MARK = '● '; // before the window's title while the file is behind, as editors mark unsaved changes
  var SAFE = ' Your draft is still safe in drafti.ng.';

  // What a browser's reason codes (src/browser-files.js) mean to a writer.
  var READING = {
    EBUSY: 'another program is using it',
    EISDIR: 'it is a folder, not a file',
    REFUSED: 'the browser wasn\'t given leave to read it',
    GONE: 'it is no longer there'
  };
  var WRITING = {
    ENOSPC: 'the disk is full',
    EBUSY: 'another program is using it',
    EISDIR: 'a folder has that name',
    REFUSED: 'the browser wasn\'t given leave to write to it',
    GONE: 'it is no longer there'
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

  /** True while the draft's file holds `text`, the draft's words: it has no changes of its own. Never guessed without a mark. */
  function holds(doc, text) {
    return Boolean(doc && doc.meta) && doc.meta.fileMark === fingerprint(text);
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
    return { file: baseName(doc.filePath), fileBehind: holds(doc, text) ? '' : 'not updated' };
  }

  /** The window's title, with the mark for unsaved changes before it while the file is behind. */
  function windowTitle(title, behind) {
    var plain = String(title || '');
    if (plain.indexOf(MARK) === 0) plain = plain.slice(MARK.length);
    return behind ? MARK + plain : plain;
  }

  function why(words, reason) {
    return Object.prototype.hasOwnProperty.call(words, reason) ? words[reason] : 'the system refused';
  }

  /**
   * A failed open or save in plain words (EL-03). `action` is 'open' or 'save'; `failure` is the
   * browser's reply, { ok: false, reason, filePath }.
   */
  function failureWords(action, failure) {
    var f = failure || {};
    var reading = action === 'open';
    var name = baseName(f.filePath) || 'the file';
    return 'Couldn\'t ' + action + ' ' + name + ': ' + why(reading ? READING : WRITING, f.reason) + '.' + (reading ? '' : SAFE);
  }

  var IN_PLACE = 'Load brings this draft up to date with it; Keep mine leaves the draft as it is.';
  var BESIDE = '; this draft stays in your library.';

  /**
   * A file that changed outside Write_On, in plain words (EE-03, ADR 0057). `own` says the draft
   * had moved on from its file before the change, so neither holds the other's words: Load then
   * opens a new draft. Without changes of its own, Load brings the draft up to date (ADR 0058).
   */
  function changedWords(filePath, own) {
    var name = baseName(filePath) || 'The file';
    if (!own) return name + ' changed outside drafti.ng. ' + IN_PLACE;
    return name + ' changed outside drafti.ng, and this draft has changes it doesn\'t hold. Load opens what it holds now as a new draft' + BESIDE;
  }

  /** A file opened again whose words are not its draft's (EL-05, ADR 0058); `own` as for changedWords. */
  function openedWords(filePath, own) {
    var name = baseName(filePath) || 'The file';
    if (!own) return name + ' is already this draft, and it has changed on disk since. ' + IN_PLACE;
    return name + ' is already this draft, and the draft has changes the file doesn\'t hold. Load opens the file as a new draft' + BESIDE;
  }

  var WriteOnFileStatus = {
    fingerprint: fingerprint,
    baseName: baseName,
    status: status,
    windowTitle: windowTitle,
    holds: holds,
    changedWords: changedWords,
    openedWords: openedWords,
    failureWords: failureWords
  };

  root.WriteOnFileStatus = WriteOnFileStatus;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFileStatus;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
