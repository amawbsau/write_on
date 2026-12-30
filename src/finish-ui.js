/*
 * Write_On: the end of a piece, on the page (focused writing review FW-15 A; docs/adr/0065). A UI
 * part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It draws
 * the finished draft's line ("✓ Finished 24 December 2026 · 342 words · saved as Word", with Copy,
 * Save a file… and Move back to Drafts), puts the class on the page's root that makes the Lab,
 * Overflow and the view switch step aside, and says the message that stays after a save, a copy or
 * a publish, with "Mark as finished" beside "Keep writing". The rules and the words are finish.js.
 *
 * A finished page is read-only until it is moved back to Drafts (OQ-09 B; ADR 0065, amended
 * 25 December 2026). `locked()` is the gate: the page's text refuses keys, input, paste, cut and
 * drop here; the commands that change the text and Undo ask `refuses()`; an undo step is not taken
 * (`holds()`); and `guard()`, at every save, puts the draft back as it was kept if anything changed
 * the piece all the same. A refusal says why once, with "Move back to Drafts".
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var DraftLists = root.WriteOnDraftLists;
  var Finish = root.WriteOnFinish;
  var Notes = root.WriteOnNotes;
  var Publish = root.WriteOnPublish;
  var Commands = root.WriteOnCommands;

  var FINISHED_PAGE = 'wo-finished-page';

  // The controls outside the page that would change the text, and the line that says why they are off (fq-37).
  var CHANGES = '[data-changes-text]';
  var WHY = 'finishedWhy';

  function install(app) {
    var el = app.el;
    // The message that stays, where the keyboard was when it was said, and one waiting for Publish to close.
    var message = null;
    var before = null;
    var waiting = null;
    // The finished draft shown, as it was when it last stood unchanged (Finish.kept): what guard() holds it to.
    var held = null;
    var checking = false;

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

    /** The gate: whether the draft shown cannot be changed. */
    function locked() {
      return Finish.locked(app.activeDoc());
    }

    function noticeShown() {
      return Array.prototype.some.call(el('toastContainer').children, function (toast) {
        return toast.firstChild.textContent === Finish.READ_ONLY.text;
      });
    }

    /** Why nothing changed, once while it shows, with the way to change the piece. */
    function sayReadOnly() {
      if (noticeShown()) return;
      var id = app.state.activeDocId;
      app.showToast(Finish.READ_ONLY.text, { label: Finish.READ_ONLY.back, run: function () { app.moveDraftBack(id); } });
    }

    /** Asked by what is about to change the text: true, and said, when the draft shown is finished. */
    function refuses() {
      if (!locked()) return false;
      sayReadOnly();
      return true;
    }

    /** The draft that was held, if another is now shown: put back as it was kept if it was changed and not yet saved. */
    function leave(doc) {
      var left = held && held.id !== doc.id && app.state.docs.filter(function (d) { return d.id === held.id; })[0];
      if (Finish.locked(left) && Finish.changed(held, left)) Finish.putBack(held, left);
    }

    /** The finished draft shown, kept as it is now; nothing kept for a draft that can be changed. */
    function keep() {
      var doc = app.activeDoc();
      leave(doc);
      if (!Finish.locked(doc)) held = null;
      else if (!held || held.id !== doc.id) held = Finish.kept(doc);
    }

    /**
     * The guard where changes are committed (every save): a finished draft whose piece is not as it
     * was kept is put back whole, drawn again and the reason said. What is not the piece (where it
     * went, its tags, its cards) is kept as it now is.
     */
    function guard() {
      var doc = app.activeDoc();
      checking = false;
      keep();
      if (!held) return;
      if (!Finish.changed(held, doc)) {
        held = Finish.kept(doc);
        return;
      }
      Finish.putBack(held, doc);
      app.modal.closePopovers();
      app.renderPageBlocks();
      sayReadOnly();
    }

    /** An undo step is about to be taken for a change: none is on a finished draft, and the guard looks once the change is made. */
    function holds() {
      if (!locked()) return false;
      if (!checking) Promise.resolve().then(guard);
      checking = true;
      return true;
    }

    /** A finished draft has arrived from another device (the later save wins, as for any draft): it is kept as it comes. */
    function arrived() {
      held = null;
    }

    /** A paragraph or a cell on the page: said to be read-only while the draft is finished, and no keyboard raised for it. */
    function mark(editable) {
      if (!locked()) return;
      editable.setAttribute('aria-readonly', 'true');
      editable.setAttribute('inputmode', 'none');
    }

    function stop(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      sayReadOnly();
    }

    /** A key in the finished page's text: one that types or deletes is refused; Tab moves on, as anywhere; the rest read. */
    function onKey(ev) {
      if (app.state.earState.active && ev.key === ' ') return; // Read aloud's pause, answered with the page's other keys
      var kind = locked() ? Finish.keyIn(ev) : '';
      if (kind === 'refused') stop(ev);
      if (kind === 'tab') ev.stopPropagation();
    }

    function refuseEvent(ev) {
      if (locked()) stop(ev);
    }

    /** Words the browser put in all the same (an input method's): the page is drawn again as the draft is kept. */
    function onInput(ev) {
      if (!locked()) return;
      ev.stopPropagation();
      app.renderPageBlocks();
      sayReadOnly();
    }

    /** A click on the control of a command that changes the text (Insert's items, Replace…), or on one greyed (fq-37). */
    function onClick(ev) {
      if (!locked() || !ev.target.closest(changingControls + ', ' + CHANGES)) return;
      stop(ev);
    }

    /**
     * A control outside the page that would change the text (the Lab's, Overflow's, Sources' and the
     * Board's): while the draft is finished it is greyed and says why, by its title and, for a screen
     * reader, the line it is described by. It stays a Tab stop, so the reason is reached; a press is
     * refused above, with the way to change the piece. Its own title comes back with the draft.
     */
    function setGreyed(control, off) {
      if (off === (control.getAttribute('aria-describedby') === WHY)) return;
      if (off) {
        if (control.title) control.setAttribute('data-own-title', control.title);
        control.title = Finish.READ_ONLY.text;
        control.setAttribute('aria-disabled', 'true');
        control.setAttribute('aria-describedby', WHY);
        return;
      }
      control.removeAttribute('aria-disabled');
      control.removeAttribute('aria-describedby');
      if (control.hasAttribute('data-own-title')) control.title = control.getAttribute('data-own-title');
      else control.removeAttribute('title');
      control.removeAttribute('data-own-title');
    }

    /** Said of a control as it is made: it would change the text. The control, greyed if the draft is finished. */
    function changing(control) {
      control.setAttribute('data-changes-text', '');
      setGreyed(control, locked());
      return control;
    }

    /** Every such control on screen, greyed or not as the draft shown is finished or not. */
    function greyChanging() {
      var off = locked();
      Array.prototype.forEach.call(document.querySelectorAll(CHANGES), function (control) { setGreyed(control, off); });
    }

    var changingControls = Commands.changingControls().map(function (id) { return '#' + id; }).join(', ');

    /** The page's text and its title refuse changes ahead of every other listener while the draft is finished. */
    function bindReadOnly() {
      var page = el('editorContainer');
      page.addEventListener('keydown', onKey, true);
      ['beforeinput', 'paste', 'cut', 'drop'].forEach(function (type) { page.addEventListener(type, refuseEvent, true); });
      page.addEventListener('input', onInput, true);
      document.addEventListener('click', onClick, true);
    }

    /** The page of `doc`: its finished line, and the reviewing tools aside while it is finished. */
    function render(doc) {
      var finished = isFinished(doc);
      keep();
      el('docTitleInput').readOnly = finished;
      el('sourceTextarea').readOnly = finished;
      var html = document.documentElement;
      var was = html.classList.contains(FINISHED_PAGE);
      el('finishedNote').classList.toggle('wo-hidden', !finished);
      el('finishedLine').textContent = finished ? Finish.line(doc, wordsOf(doc)) : '';
      html.classList.toggle(FINISHED_PAGE, finished);
      greyChanging();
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
     * A file went out: named in the message; a zip says what it holds. `how` is 'shared' or 'downloaded' where the share sheet was in question: the way kept says which.
     */
    function saved(file, how) {
      var name = file.filename;
      var kind = how ? (how === 'shared' ? 'share-' : '') + file.kind.replace(/^share-/, '') : file.kind;
      wentOut({ kind: kind, name: file.format === 'zip' ? name + ' (' + file.label + ')' : name, downloaded: how === 'downloaded' });
    }

    async function copy(kind, text) {
      await app.writeClipboard(text);
      return copied(kind, text);
    }

    function copied(kind, text) {
      app.state.lastExport = { kind: kind, filename: 'clipboard', data: text };
      wentOut({ kind: kind });
      return text;
    }

    /** The text as it will print, plain, each heading a line of its own. */
    function copyText() {
      app.settleTyping();
      return copy('copy-text', Publish.formatDraftForLinkedin(app.activeDoc()).text);
    }

    /** The text for a LinkedIn post: a saved mention's markup left as its name. Nothing is sent. */
    function copyForLinkedin() {
      app.settleTyping();
      return copy('linkedin-copy', Publish.stripLinkedinMentionsForClipboard(Publish.formatDraftForLinkedin(app.activeDoc()).text));
    }

    /** The draft's body as HTML, for a blog editor: formatted and as its source where the clipboard takes both. */
    async function copyAsHtml() {
      app.settleTyping();
      var html = Notes.plainHtml(app.activeDoc(), Core, Publish.renderHtmlRuns);
      var both = await app.writeClipboard(html, html);
      return copied(both ? 'html-copy' : 'html-source-copy', html);
    }

    function copyMarkdown() {
      app.settleTyping();
      return copy('clean-md-copy', Core.serializeCleanMarkdown(app.activeDoc()));
    }

    function bind() {
      bindReadOnly();
      el(WHY).textContent = Finish.READ_ONLY.text;
      el('finishedCopyBtn').addEventListener('click', copyText);
      el('finishedSaveBtn').addEventListener('click', function (ev) {
        ev.stopPropagation(); // a click elsewhere closes the menu
        app.openFileMenu(el('finishedSaveBtn'));
      });
      new MutationObserver(sayWaiting).observe(el('publishModal'), { attributes: true, attributeFilter: ['class'] });
    }

    return {
      bind: bind,
      render: render,
      reading: reading,
      locked: locked,
      refuses: refuses,
      holds: holds,
      guard: guard,
      arrived: arrived,
      mark: mark,
      changing: changing,
      wentOut: wentOut,
      saved: saved,
      copyText: copyText,
      copyMarkdown: copyMarkdown,
      copyForLinkedin: copyForLinkedin,
      copyAsHtml: copyAsHtml,
      dismiss: dismiss
    };
  }

  root.WriteOnFinishUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
