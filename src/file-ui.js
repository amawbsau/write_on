/*
 * Write_On's side of a draft's file in the desktop app (stream #259, slice D2: EL-02, EL-03; ADR
 * 0043's amendment). A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app)
 * once. It asks the bridge to open, save and export, shows a refusal in #fileAlert (role=alert,
 * until dismissed), tells the save status whether the file holds the draft's words, and keeps the
 * mark for unsaved changes on the window's title. Slice D4 (ADR 0057) adds where the file is, with
 * Show in folder, in the save status's popout (EE-02), and a file that changed outside Write_On,
 * with Load and Keep mine (EE-03). Slice D5 (ADR 0058): a file opened again goes to the draft that
 * has it (EL-05), and Load brings a draft with no changes of its own up to date in place. Every
 * rule is in src/file-status.js.
 */
(function (root) {
  'use strict';

  var FileStatus = root.WriteOnFileStatus;
  var Core = root.WriteOnCore;

  function install(app) {
    var el = app.el;
    var failed = {}; // draft id: the name its last write failed for, until a write works (this session)
    var behind = {}; // draft id: whether its file is behind, as last worked out
    var told = { path: null, known: false }; // the file main was last told is shown, and whether main knows it
    var tipFocused = false; // Show in folder held the focus when the popout was last drawn

    function bridge() {
      return window.electronAPI || {};
    }

    /** Only where the app writes a draft's file itself is there a file to be behind: the desktop app. */
    function keepsFiles() {
      return typeof bridge().saveFile === 'function';
    }

    /** The draft's working Markdown, as its fingerprint is taken: without image payloads, for comparing only (ADR 0074). */
    function wordsOf(doc) {
      return Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true, forComparing: true });
    }

    function textOf(doc) {
      return doc.filePath ? wordsOf(doc) : '';
    }

    function statusOf(doc) {
      if (!doc) return { file: '', fileBehind: '' };
      if (!keepsFiles()) return { file: '', fileBehind: '', fileElsewhere: Boolean(doc.filePath) };
      return FileStatus.status(doc, textOf(doc), failed[doc.id] || '');
    }

    function isBehind(doc) {
      if (!doc || !keepsFiles()) return false;
      if (!(doc.id in behind)) behind[doc.id] = Boolean(statusOf(doc).fileBehind);
      return behind[doc.id];
    }

    /** The window's title carries the mark while the draft shown has a file that is behind (EL-02). */
    function syncTitle() {
      var want = FileStatus.windowTitle(document.title, isBehind(app.activeDoc()));
      if (document.title !== want) document.title = want;
    }

    /** What the save status names after a save to the app's storage: { file, fileBehind }, and `fileElsewhere` where its file is never written (fq-09). */
    function saved(doc) {
      var said = statusOf(doc);
      if (doc) behind[doc.id] = Boolean(said.fileBehind);
      syncTitle();
      return said;
    }

    /** The draft's file now holds `text`, its words when not given: opened from it, or written to it. */
    function written(doc, text) {
      if (!keepsFiles() || !doc.filePath) return;
      delete failed[doc.id];
      FileStatus.written(doc, text === undefined ? textOf(doc) : text);
    }

    function dismiss() {
      var box = el('fileAlert');
      var held = box.contains(document.activeElement);
      box.classList.add('wo-hidden');
      box.classList.remove('is-notice');
      box.textContent = '';
      if (held) backToThePage();
    }

    /** Focus goes back to the paragraph it was in, or the page's first, when the alert it was in goes. */
    function backToThePage() {
      var first = document.querySelector('#pageView .wo-editable');
      // The paragraph last in use may be another draft's (a first launch's title, then a file opened): then the first here.
      var last = app.state.activeBlockId && document.querySelector('#pageView .wo-block[data-block-id="' + app.state.activeBlockId + '"]');
      if (last) app.focusBlock(app.state.activeBlockId, false);
      else if (first) first.focus();
    }

    function alertButton(label, run) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn wo-btn-plain wo-btn-xs';
      btn.textContent = label;
      btn.addEventListener('click', run);
      return btn;
    }

    /** The alert with `text` and `buttons`; `notice` when it is news, not a failure. */
    function say(text, buttons, notice) {
      var box = el('fileAlert');
      box.textContent = '';
      var words = document.createElement('p');
      words.className = 'wo-file-alert-words';
      words.textContent = text;
      box.appendChild(words);
      buttons.forEach(function (btn) { box.appendChild(btn); });
      box.classList.toggle('is-notice', notice);
      box.classList.remove('wo-hidden');
    }

    /** Say a refusal where it is announced at once and stays until dismissed (EL-03). */
    function showAlert(action, failure) {
      var saveAs = alertButton('Save as…', function () {
        dismiss();
        app.saveWorkingMarkdown(true);
      });
      say(FileStatus.failureWords(action, failure), (action === 'save' ? [saveAs] : []).concat(alertButton('Dismiss', dismiss)), false);
    }

    /** The bridge's answer; a call that throws (an older main, a fault nobody named) is a refusal too. */
    function attempt(call) {
      return Promise.resolve().then(call).catch(function () {
        return { ok: false, reason: '', filePath: '' };
      });
    }

    /** True when `res` is a refusal, which is then shown; `name` stands in when main named no file. */
    function refused(action, res, name) {
      if (!res || res.ok !== false) return false;
      showAlert(action, { reason: res.reason, filePath: res.filePath || name });
      return true;
    }

    /** File › Open: main's reply, or null when the file could not be read (and that has been said). */
    function open() {
      return attempt(function () { return bridge().openFile(); }).then(function (res) {
        return refused('open', res, '') ? null : res;
      });
    }

    /**
     * Save the draft to its file: main's reply, with the draft marked as in its file; or null when
     * the file could not be written, which is said, and the save status says it was not written.
     */
    function save(doc, payload) {
      var text = wordsOf(doc); // what is written; the draft may move on, or an Undo replace it, before the answer
      return attempt(function () { return bridge().saveFile(payload); }).then(function (res) {
        if (refused('save', res, payload.filePath)) {
          failed[doc.id] = FileStatus.baseName(res.filePath || payload.filePath) || 'the file';
          app.saveToStorage();
          return null;
        }
        if (res && !res.canceled && res.filePath) {
          var now = app.draftById(doc.id) || doc;
          now.filePath = res.filePath;
          written(now, text);
          dismiss();
          told.path = null; // main knows the file now, whatever it said before: ask again
        }
        return res;
      });
    }

    /** Export: main's reply, or null when the file could not be written (and that has been said). */
    function exportFile(payload) {
      return attempt(function () { return bridge().exportFile(payload); }).then(function (res) {
        return refused('export', res, payload.defaultName) ? null : res;
      });
    }

    /** Main can show the shown draft's file and watch it (ADR 0057); an older main can't. */
    function showsFiles() {
      return typeof bridge().activeFile === 'function';
    }

    /**
     * Tell main which file the draft shown is kept in, when that has changed. Main keeps it only
     * if it read or wrote that file this session, or the file is still in its Open Recent list (ADR
     * 0057's amendment, OQ-30 B), and its answer decides whether Show in folder is offered.
     */
    function tellMain(filePath) {
      if (!showsFiles() || told.path === filePath) return;
      told = { path: filePath, known: false };
      attempt(function () { return bridge().activeFile(filePath); }).then(function (res) {
        if (told.path !== filePath || !res || !res.known) return;
        told.known = true;
        app.renderSaveStatus();
      });
    }

    function showInFolder(ev) {
      ev.stopPropagation();
      attempt(function () { return bridge().showInFolder(); }); // no path: main shows the active file, or nothing
    }

    function folderButton(tip) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-save-tip-action';
      btn.textContent = 'Show in folder';
      btn.addEventListener('focus', function () { tipFocused = true; });
      // Leaving the button lets the popout go; being drawn again from under the focus does not.
      // Chromium blurs a button as it is taken out, while it still looks connected: so look a moment later.
      btn.addEventListener('blur', function () {
        setTimeout(function () {
          if (!btn.isConnected) return;
          tipFocused = false;
          tip.parentNode.classList.remove('is-open');
        }, 0);
      });
      btn.addEventListener('click', showInFolder);
      return btn;
    }

    /**
     * The save status's popout, as app.js draws it (EE-02): where the draft's file is, in full, and
     * Show in folder when main knows the file. Drawn again at every save: the button keeps the focus it had.
     */
    function renderSaveTip(tip) {
      var doc = app.activeDoc();
      var filePath = doc && keepsFiles() && doc.filePath ? doc.filePath : '';
      tellMain(filePath);
      if (!filePath) return;
      var row = document.createElement('div');
      row.className = 'wo-save-tip-path';
      row.textContent = filePath;
      tip.insertBefore(row, tip.querySelector('.wo-save-tip-foot'));
      if (!told.known) return;
      var btn = folderButton(tip);
      var act = document.createElement('div');
      act.appendChild(btn);
      tip.insertBefore(act, row.nextSibling);
      tip.classList.add('has-action');
      if (tipFocused && document.activeElement === document.body) {
        tip.parentNode.classList.add('is-open');
        btn.focus();
      }
    }

    /**
     * The file and its draft differ, and the writer chooses (EE-03, EL-05). The draft's mark goes:
     * the file doesn't hold its words. Load takes the file's words from `fetch`: into this draft
     * when it had no changes of its own, and has none since; otherwise as a new draft beside it.
     */
    function ask(doc, filePath, words, fetch) {
      var own = Boolean(statusOf(doc).fileBehind);
      var asked = FileStatus.fingerprint(textOf(doc));
      FileStatus.stale(doc);
      function load() {
        dismiss();
        fetch().then(function (res) {
          if (refused('open', res, '') || !res || res.canceled) return;
          if (app.state.sourceMode) app.toggleSourceMode(); // what was typed there is a change of the draft's own
          var now = app.draftById(doc.id); // an Undo since replaces it
          var untouched = !own && now && FileStatus.fingerprint(textOf(now)) === asked;
          app.loadOpenedMarkdown(res.content, res.filePath, untouched ? now : null);
        });
      }
      say(words(filePath, own), [alertButton('Load', load), alertButton('Keep mine', dismiss)], true);
      app.saveToStorage();
    }

    /**
     * Main noticed that a draft's file changed outside Write_On (EE-03). The drafts kept in it no
     * longer have their words in it, so their marks go; then the writer chooses. Main hands the
     * file's words over only at Load.
     */
    function fileChanged(data) {
      var filePath = data && data.filePath;
      var kept = app.state.docs.filter(function (doc) { return Boolean(filePath) && doc.filePath === filePath; });
      if (!kept.length) return;
      var shown = kept.indexOf(app.activeDoc()) !== -1 ? app.activeDoc() : kept[0];
      kept.forEach(function (doc) { if (doc !== shown) FileStatus.stale(doc); });
      ask(shown, filePath, FileStatus.changedWords, function () {
        return attempt(function () { return bridge().loadChangedFile(); });
      });
    }

    /**
     * A file main read for File › Open, a launch or Open Recent. A file no draft is kept in opens
     * as a new draft. One a draft already has shows that draft, with no second draft of it (EL-05):
     * when its words are the file's that is all; when they differ, the writer chooses.
     */
    function opened(res) {
      var doc = FileStatus.draftOf(app.state.docs, res.filePath);
      if (!doc) return app.loadOpenedMarkdown(res.content, res.filePath);
      told.path = null; // main read the file, so it knows it now, whatever it said before: ask again
      if (app.activeDoc() !== doc) app.switchDraft(doc.id);
      if (textOf(app.parseOpenedMarkdown(res.content, res.filePath)) !== textOf(doc)) {
        return ask(doc, res.filePath, FileStatus.openedWords, function () { return Promise.resolve(res); });
      }
      written(doc);
      dismiss();
      app.saveToStorage();
      app.showToast(FileStatus.baseName(res.filePath) + ' is already open');
    }

    // Whoever sets the title (a draft shown, its title typed), the mark is put back before it is drawn.
    if (keepsFiles()) {
      new MutationObserver(syncTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
    }
    if (showsFiles()) {
      bridge().onFileChanged(fileChanged);
      // Tab from the nib reaches Show in folder: the popout is held open as the focus crosses.
      el('saveNib').addEventListener('keydown', function (ev) {
        var wrap = el('saveNib').parentNode;
        if (ev.key === 'Tab' && !ev.shiftKey && el('saveStatusTip').classList.contains('has-action') && !wrap.classList.contains('is-shut')) wrap.classList.add('is-open');
      });
    }

    return { open: open, opened: opened, save: save, exportFile: exportFile, saved: saved, written: written, renderSaveTip: renderSaveTip };
  }

  root.WriteOnFileUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
