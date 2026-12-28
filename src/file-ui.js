/*
 * Write_On's side of a draft's file in the desktop app (stream #259, slice D2: EL-02, EL-03; ADR
 * 0043's amendment). A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app)
 * once. It asks the bridge to open, save and export, shows a refusal in #fileAlert (role=alert,
 * until dismissed), tells the save status whether the file holds the draft's words, and keeps the
 * mark for unsaved changes on the window's title. Slice D4 (ADR 0057) adds where the file is, with
 * Show in folder, in the save status's popout (EE-02), and a file that changed outside Write_On,
 * with Load and Keep mine (EE-03). Slice D5 (ADR 0058): a file opened again goes to the draft that
 * has it (EL-05), and Load brings a draft with no changes of its own up to date in place. Slice K5
 * (ADR 0078): the same in a browser that can write a file, for a draft opened with its picker or saved
 * with Save as…, while the page is open. The rules are src/file-status.js and src/browser-files.js.
 */
(function (root) {
  'use strict';

  var BrowserFiles = root.WriteOnBrowserFiles;
  var FileStatus = root.WriteOnFileStatus;
  var Core = root.WriteOnCore;

  function install(app) {
    var el = app.el;
    var failed = {}; // draft id: the name its last write failed for, until a write works (this session)
    var behind = {}; // draft id: whether its file is behind, as last worked out
    var told = { path: null, known: false }; // the file main was last told is shown, and whether main knows it
    var tipFocused = false; // Show in folder held the focus when the popout was last drawn

    /** The files of a browser that can write them, held while the page is open; none in the desktop app. */
    var files = BrowserFiles.create(window.electronAPI ? {} : {
      open: window.showOpenFilePicker && function (options) { return window.showOpenFilePicker(options); },
      save: window.showSaveFilePicker && function (options) { return window.showSaveFilePicker(options); }
    });

    function bridge() {
      return window.electronAPI || {};
    }

    /** The desktop app writes every draft's file itself. */
    function keepsFiles() {
      return typeof bridge().saveFile === 'function';
    }

    /** Only where the app writes a draft's file itself is there a file to be behind. */
    function keepsFileOf(doc) {
      return keepsFiles() || files.holds(doc.id);
    }

    /** The draft as src/file-status.js reads it: in a browser the file's name and its mark are held here, not stored. */
    function filed(doc) {
      return files.holds(doc.id) ? { filePath: files.nameOf(doc.id), meta: { fileMark: files.unanswered(doc.id) ? null : files.mark(doc.id) } } : doc;
    }

    /** Whether the draft has changes its file never had: words typed since it was last read or written. */
    function hasOwn(doc) {
      if (files.holds(doc.id)) return files.mark(doc.id) !== FileStatus.fingerprint(textOf(doc));
      return Boolean(statusOf(doc).fileBehind);
    }

    /** The draft's working Markdown, as its fingerprint is taken: without image payloads, for comparing only (ADR 0074). */
    function wordsOf(doc) {
      return Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true, forComparing: true });
    }

    function textOf(doc) {
      return filed(doc).filePath ? wordsOf(doc) : '';
    }

    function statusOf(doc) {
      if (!doc) return { file: '', fileBehind: '' };
      if (!keepsFileOf(doc)) return { file: '', fileBehind: '', fileElsewhere: Boolean(doc.filePath) };
      return FileStatus.status(filed(doc), textOf(doc), failed[doc.id] || '');
    }

    function isBehind(doc) {
      if (!doc || !keepsFileOf(doc)) return false;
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
      if (!keepsFileOf(doc) || !filed(doc).filePath) return;
      delete failed[doc.id];
      var words = text === undefined ? textOf(doc) : text;
      if (files.holds(doc.id)) files.mark(doc.id, FileStatus.fingerprint(words));
      else FileStatus.written(doc, words);
    }

    /** The draft's file no longer holds its words. In a browser src/browser-files.js knows. */
    function stale(doc) {
      if (!files.holds(doc.id)) FileStatus.stale(doc);
    }

    var notices = []; // other parts' news, { text, actions }, the last in front; behind a word about a file
    var aboutFile = false; // the alert is about a file now

    /** The word about a file goes, and the news behind it shows again. News stays until it is closed. */
    function dismiss() {
      if (aboutFile) clear();
    }

    function clear() {
      var box = el('fileAlert');
      var held = box.contains(document.activeElement);
      aboutFile = false;
      box.classList.add('wo-hidden');
      box.classList.remove('is-notice');
      box.textContent = '';
      showNews();
      if (held) backToThePage();
    }

    function showNews() {
      var news = notices[notices.length - 1];
      if (news) draw(news.text, news.actions.map(function (a) { return alertButton(a.label, a.run); }), true);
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

    /** A word about a file, in front of any news. */
    function say(text, buttons, notice) {
      aboutFile = true;
      draw(text, buttons, notice);
    }

    /** The alert with `text` and `buttons`; `notice` when it is news, not a failure. */
    function draw(text, buttons, notice) {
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

    /** Whether File › Open is the app's own: the desktop's dialog, or the picker of a browser that can write files. */
    function opens() {
      return typeof bridge().openFile === 'function' || files.offered();
    }

    /**
     * File › Open: the file and its words, or null when it could not be read (and that has been said).
     * Where the browser won't show its picker (a page framed in another), `otherwise` opens one its own way.
     */
    function open(otherwise) {
      return attempt(function () { return files.offered() ? files.open() : bridge().openFile(); }).then(function (res) {
        if (res === null) otherwise();
        return refused('open', res, '') ? null : res;
      });
    }

    /** Whether Save writes the draft to a file here, and doesn't download it. */
    function writes(doc, saveAs) {
      return keepsFiles() || files.holds(doc.id) || (saveAs && files.offered());
    }

    /** The draft put in its file: main's reply, or the browser's in the same shape. */
    function putInFile(doc, payload, saveAs) {
      if (keepsFiles()) return bridge().saveFile(payload);
      return !saveAs && files.holds(doc.id) ? files.save(doc.id, payload.content) : files.saveAs(doc.id, payload.defaultName, payload.content);
    }

    /**
     * Save the draft to its file: main's reply, with the draft marked as in its file; or null when
     * the file could not be written, which is said, and the save status says it was not written; or
     * null when a browser's file had changed, so nothing was written and the writer is asked. Where the
     * browser won't show where to save, `otherwise` saves its own way.
     */
    function save(doc, payload, saveAs, otherwise) {
      var text = wordsOf(doc); // what is written; the draft may move on, or an Undo replace it, before the answer
      return attempt(function () { return putInFile(doc, payload, saveAs); }).then(function (res) {
        if (keptBack(doc, res, otherwise)) return null;
        if (refused('save', res, payload.filePath)) {
          failed[doc.id] = FileStatus.baseName(res.filePath || payload.filePath) || 'the file';
          app.saveToStorage();
          return null;
        }
        if (res && !res.canceled) putInPlace(app.draftById(doc.id) || doc, res.filePath, text);
        return res;
      });
    }

    /** True when a browser wrote nothing yet: its file had changed, and the writer is asked, or it won't show where to save. */
    function keptBack(doc, res, otherwise) {
      if (res && res.changed) browserFileChanged(app.draftById(doc.id) || doc);
      else if (res === null) otherwise();
      else return false;
      return true;
    }

    /** The draft is in the file at `filePath`, which holds `text`. */
    function putInPlace(doc, filePath, text) {
      if (!filePath) return;
      doc.filePath = filePath;
      written(doc, text);
      dismiss();
      told.path = null; // main knows the file now, whatever it said before: ask again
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
     * The file's words shown as a draft, new or `into`: in a browser it is then kept in that file. A
     * reviewer's marked copy is a draft of its own, kept in no file (ADR 0079).
     */
    function show(res, into) {
      var doc = app.loadOpenedMarkdown(res.content, res.filePath, into);
      if (!res.handle || !doc.filePath) return;
      files.keep(doc.id, res);
      written(doc);
      app.saveToStorage();
    }

    /**
     * The file and its draft differ, and the writer chooses (EE-03, EL-05). The draft's mark goes:
     * the file doesn't hold its words. Load takes the file's words from `fetch`: into this draft
     * when it had no changes of its own, and has none since; otherwise as a new draft beside it, and
     * in a browser this draft's Save still asks before it writes over them. Keep mine settles that.
     */
    function ask(doc, filePath, words, fetch) {
      var own = hasOwn(doc);
      var asked = FileStatus.fingerprint(textOf(doc));
      stale(doc);
      function load() {
        dismiss();
        fetch().then(function (res) {
          if (refused('open', res, '') || !res || res.canceled) return;
          if (app.state.sourceMode) app.toggleSourceMode(); // what was typed there is a change of the draft's own
          var now = app.draftById(doc.id); // an Undo since replaces it
          var untouched = !own && now && FileStatus.fingerprint(textOf(now)) === asked;
          show(res, untouched ? now : null);
        });
      }
      function keepMine() {
        files.keepMine(doc.id);
        dismiss();
        app.saveToStorage();
      }
      say(words(filePath, own), [alertButton('Load', load), alertButton('Keep mine', keepMine)], true);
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
      kept.forEach(function (doc) { if (doc !== shown) stale(doc); });
      ask(shown, filePath, FileStatus.changedWords, function () {
        return attempt(function () { return bridge().loadChangedFile(); });
      });
    }

    /** A browser's draft whose file changed outside Write_On, noticed as it was about to be written or on coming back (ADR 0078). */
    function browserFileChanged(doc) {
      ask(doc, files.nameOf(doc.id), FileStatus.changedWords, function () { return files.read(doc.id); });
    }

    function lookAgain() {
      var doc = app.activeDoc();
      if (!doc || !files.holds(doc.id)) return;
      files.changed(doc.id).then(function (moved) {
        if (moved && app.draftById(doc.id)) browserFileChanged(app.draftById(doc.id));
      });
    }

    /** The draft kept in the file `res` was read from, not deleted; null when none is. A browser's file is known by its handle: two can share a name. */
    async function draftIn(res) {
      if (!res.handle) return FileStatus.draftOf(app.state.docs, res.filePath);
      var ids = await files.draftsIn(res.handle);
      return app.state.docs.filter(function (doc) { return ids.indexOf(doc.id) !== -1 && !(doc.meta && doc.meta.deletedAt); })[0] || null;
    }

    /** Whether the file's words are the draft's, read as now or as 1.0.0 did, which may have opened it last (ADR 0074). */
    function sameWords(res, doc) {
      return [false, true].some(function (asBefore) {
        return textOf(app.parseOpenedMarkdown(res.content, res.filePath, asBefore)) === textOf(doc);
      });
    }

    /**
     * A file main read for File › Open, a launch or Open Recent, or a browser's picker
     * gave. A file no draft is kept in opens as a new draft. One a draft already has shows that draft,
     * with no second draft of it (EL-05):
     * when its words are the file's that is all; when they differ, the writer chooses.
     */
    async function opened(res) {
      var doc = await draftIn(res);
      if (!doc) return show(res, null);
      told.path = null; // main read the file, so it knows it now, whatever it said before: ask again
      if (res.handle) files.found(doc.id, res);
      if (app.activeDoc() !== doc) app.switchDraft(doc.id);
      if (!sameWords(res, doc)) {
        return ask(doc, res.filePath, FileStatus.openedWords, function () { return Promise.resolve(res); });
      }
      if (res.handle) files.keep(doc.id, res); // the file's words and the draft's are the same
      written(doc);
      dismiss();
      app.saveToStorage();
      app.showToast(FileStatus.baseName(res.filePath) + ' is already open');
    }

    // Whoever sets the title (a draft shown, its title typed), the mark is put back before it is drawn.
    if (keepsFiles() || files.offered()) {
      new MutationObserver(syncTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
    }
    if (files.offered()) window.addEventListener('focus', lookAgain);
    if (showsFiles()) {
      bridge().onFileChanged(fileChanged);
      // Tab from the nib reaches Show in folder: the popout is held open as the focus crosses.
      el('saveNib').addEventListener('keydown', function (ev) {
        var wrap = el('saveNib').parentNode;
        if (ev.key === 'Tab' && !ev.shiftKey && el('saveStatusTip').classList.contains('has-action') && !wrap.classList.contains('is-shut')) wrap.classList.add('is-open');
      });
    }

    /** News in the alert's place, until closed, whatever is said of a file meanwhile: `actions` are its buttons, { label, run }. Gives { say(text), close }: other words for it, and its end. */
    function notice(text, actions) {
      var news = { text: text, actions: actions };
      notices.push(news);
      if (!aboutFile) showNews();
      return {
        say: function (words) {
          news.text = words;
          var shown = el('fileAlert').querySelector('.wo-file-alert-words');
          if (!aboutFile && shown && notices[notices.length - 1] === news) shown.textContent = words;
        },
        close: function () {
          notices.splice(notices.indexOf(news), 1);
          if (!aboutFile) clear();
        }
      };
    }

    return {
      opens: opens, open: open, opened: opened, writes: writes, save: save, exportFile: exportFile,
      saved: saved, written: written, renderSaveTip: renderSaveTip, notice: notice
    };
  }

  root.WriteOnFileUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
