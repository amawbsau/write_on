/*
 * Write_On: the end of a piece, on the page (focused writing review FW-15 A; docs/adr/0065). A UI
 * part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It draws
 * the finished draft's line ("✓ Finished 24 December 2026 · 342 words · saved as Word", with Copy,
 * Save a file… and Move back to Drafts), puts the class on the page's root that makes the Lab,
 * Overflow and the view switch step aside, and says the message that stays after a save, a copy or
 * a publish, with "Mark as finished" beside "Keep writing". The rules and the words are finish.js.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var DraftLists = root.WriteOnDraftLists;
  var Finish = root.WriteOnFinish;
  var Publish = root.WriteOnPublish;

  var FINISHED_PAGE = 'wo-finished-page';

  function install(app) {
    var el = app.el;
    // The message that stays, where the keyboard was when it was said, and one waiting for Publish to close.
    var message = null;
    var before = null;
    var waiting = null;

    function wordsOf(doc) {
      return Core.computeDocumentStats(doc).activeWords;
    }

    function isFinished(doc) {
      return Boolean(doc) && DraftLists.listOf(doc) === 'finished';
    }

    /** Whether the draft shown is finished: its page is for reading, so it shows as Write does. */
    function reading() {
      return isFinished(app.activeDoc());
    }

    /** The page of `doc`: its finished line, and the reviewing tools aside while it is finished. */
    function render(doc) {
      var finished = isFinished(doc);
      var html = document.documentElement;
      var was = html.classList.contains(FINISHED_PAGE);
      el('finishedNote').classList.toggle('wo-hidden', !finished);
      el('finishedLine').textContent = finished ? Finish.line(doc, wordsOf(doc)) : '';
      html.classList.toggle(FINISHED_PAGE, finished);
      if (was !== finished) app.showView();
    }

    function dismiss() {
      if (message && message.parentNode) message.parentNode.removeChild(message);
      message = null;
      waiting = null;
    }

    function publishOpen() {
      return !el('publishModal').classList.contains('wo-hidden');
    }

    /** Back to where the keyboard was, if that is still on the page. */
    function handBack() {
      if (before && document.contains(before) && typeof before.focus === 'function') before.focus();
      before = null;
    }

    function act(label, run) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-toast-act';
      btn.textContent = label;
      btn.addEventListener('click', function () {
        dismiss();
        run();
      });
      return btn;
    }

    /** Mark the draft the message was about, and read its line out where it is the one shown. */
    function finish(docId) {
      app.markDraftFinished(docId);
      if (docId === app.state.activeDocId) el('finishedNote').focus();
    }

    /**
     * The message that stays until it is answered: what went out, then the step that ends the piece.
     * A post or a publish leaves Publish open over the page, with its own line of what was sent: the
     * message waits for the dialog to close, so nothing outside a dialog asks to be answered.
     */
    function say(text, doc) {
      dismiss();
      if (publishOpen()) {
        waiting = { text: text, doc: doc };
        return;
      }
      before = document.activeElement;
      message = document.createElement('div');
      message.id = 'wayOutMessage';
      message.className = 'wo-toast wo-toast-stay';
      var words = document.createElement('span');
      words.textContent = text;
      message.appendChild(words);
      if (Finish.offered(doc)) {
        message.appendChild(act('Mark as finished', function () { finish(doc.id); }));
        message.appendChild(act('Keep writing', handBack));
      } else {
        message.appendChild(act('Close', handBack));
      }
      el('toastContainer').appendChild(message);
    }

    /** Publish has closed: say what was waiting. */
    function sayWaiting() {
      var held = waiting;
      if (held && !publishOpen()) say(held.text, held.doc);
    }

    /** The open draft went out ({ kind, name }): keep the way with it, and offer the end. */
    function wentOut(out) {
      var doc = app.activeDoc();
      var text = doc ? Finish.said(out, wordsOf(doc)) : '';
      if (!text) return;
      if (Finish.wentOut(doc, out.kind)) app.saveToStorage();
      render(doc);
      say(text, doc);
    }

    /**
     * A file went out (the desktop's save dialog says where): named in the message; a zip says what it
     * holds. `how` is 'shared' or 'downloaded' where the share sheet was in question: the way kept says which.
     */
    function saved(file, path, how) {
      var name = path ? String(path).split(/[\\/]/).pop() : file.filename;
      var kind = how ? (how === 'shared' ? 'share-' : '') + file.kind.replace(/^share-/, '') : file.kind;
      wentOut({ kind: kind, name: file.format === 'zip' ? name + ' (' + file.label + ')' : name, downloaded: how === 'downloaded' });
    }

    async function copy(kind, text) {
      await app.writeClipboard(text);
      app.state.lastExport = { kind: kind, filename: 'clipboard', data: text };
      wentOut({ kind: kind });
      return text;
    }

    /** The text as it will print, plain, each heading a line of its own. */
    function copyText() {
      app.settleTyping();
      return copy('copy-text', Publish.formatDraftForLinkedin(app.activeDoc()).text);
    }

    function copyMarkdown() {
      app.settleTyping();
      return copy('clean-md-copy', Core.serializeCleanMarkdown(app.activeDoc()));
    }

    function bind() {
      el('finishedCopyBtn').addEventListener('click', copyText);
      el('finishedSaveBtn').addEventListener('click', function () { app.openPublish('file'); });
      new MutationObserver(sayWaiting).observe(el('publishModal'), { attributes: true, attributeFilter: ['class'] });
    }

    return {
      bind: bind,
      render: render,
      reading: reading,
      wentOut: wentOut,
      saved: saved,
      copyText: copyText,
      copyMarkdown: copyMarkdown,
      dismiss: dismiss
    };
  }

  root.WriteOnFinishUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
