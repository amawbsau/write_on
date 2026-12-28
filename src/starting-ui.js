/*
 * Write_On: starting, on the page (focused writing review FW-01, FW-03; docs/adr/0067). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It shows the
 * first launch's one quiet line at the foot of the window ("New here? Take the tour · Open the
 * sample draft"), which goes at the first word typed, by its × or when either is taken; typed past
 * and never answered, it is offered at a later opening too, three in all (`settings.startOwed`, on
 * this device); held back for a session that came by a link, it is offered when that session is over (ADR 0072); and it
 * keeps the place the caret was in when the focus left the page, so that a place that closes (the
 * Library, a popover) can put it back. It also tells a writer who never chose a view, once, that the
 * view is now Write (F6). The rules and the words are starting.js.
 */
(function (root) {
  'use strict';

  var Starting = root.WriteOnStarting;

  /** A paragraph's text on the page, and what typing in counts as the first keystroke. */
  var EDITABLE = '#editorContainer .wo-editable';
  var TYPED_IN = EDITABLE + ', #docTitleInput';
  var TAKE = '#editorContainer .wo-alt';
  /** On the page's root while the line is at the foot of the window, for whatever shares the foot. */
  var AT_FOOT = 'wo-start-foot';

  function install(app) {
    var el = app.el;
    var state = app.state;
    var sampleId = null; // the sample this launch made, for "Open the sample draft"
    var kept = null; // where the caret was when the focus last left the page
    var atTake = null; // the end of the take whose list is open: where the caret goes when `kept` is out of sight
    var owed = false; // the line is still to be answered, and may be shown in this opening
    var done = false; // answered in this opening, before or after it could be offered
    var counted = false; // this opening is one of those the line was shown at
    var waits = false; // offered again after a sprint: a key typed does not take it away

    /* The first launch's line (FW-01) ------------------------------------------------------------ */

    function lineShown() {
      return !el('startOffer').classList.contains('wo-hidden');
    }

    function hideOffer() {
      el('startOffer').classList.add('wo-hidden');
      document.documentElement.classList.remove(AT_FOOT);
    }

    /** What is owed, kept in the settings on this device (`Starting.owed`); stored only when it changes. */
    function keep(next) {
      var was = Starting.owed(state.settings);
      Object.assign(state.settings, next);
      var now = Starting.owed(state.settings);
      if (was.left !== now.left || was.sample !== now.sample) app.saveSettings();
    }

    /** A first launch owes the line from now until it is answered, whatever comes before it can be shown. */
    function owe(boot) {
      if (!done && Starting.owes(boot)) keep(Starting.owing(boot.sampleId));
    }

    /** The line shown; the sample only while it is still a draft here. `staying`: a key typed leaves it. */
    function show(staying) {
      var noSample = !Starting.sampleIn(state.docs, sampleId);
      el('startOfferSampleBtn').classList.toggle('wo-hidden', noSample);
      el('startOfferDot').classList.toggle('wo-hidden', noSample);
      el('startOffer').classList.remove('wo-hidden');
      document.documentElement.classList.add(AT_FOOT);
      waits = staying;
      if (!counted) keep(Starting.shownOnce(state.settings)); // one opening of the few it is offered at
      counted = true;
    }

    /**
     * The line, when this launch is one to offer it on: a first launch, or a device that still owes it.
     * `held`: a session that came by a link has the foot (ADR 0072), and the line is owed until it is over,
     * whatever was typed in that session before this was asked.
     */
    function offer(boot, held) {
      var mark = Starting.owed(state.settings);
      if (done || !Starting.offers(Object.assign({}, boot, { owed: mark.left > 0, edited: boot.edited && !held }))) return false;
      sampleId = boot.sampleId || mark.sample || null;
      owed = true;
      if (held) return false;
      show(false);
      return true;
    }

    /** The session is over: the line that was held back is offered. After a sprint it waits for an answer. */
    function again(afterSprint) {
      if (owed) show(afterSprint);
    }

    /** The line used or closed, the tour taken from anywhere, or drafts brought by signing in: it is not owed again. */
    function answered() {
      hideOffer();
      owed = false;
      done = true;
      keep(Starting.ANSWERED);
    }

    /* The note to a writer who never chose a view (F6; OQ-04 B) ---------------------------------- */

    var writeNote = null;

    function closeWriteNote() {
      if (writeNote) writeNote.remove();
      writeNote = null;
    }

    /** A button of the note: it answers the note, does its work, and the caret is back where it was. */
    function noteButton(label, run) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-toast-act';
      btn.textContent = label;
      btn.addEventListener('click', function () {
        closeWriteNote();
        run();
        backIfLost();
      });
      return btn;
    }

    /**
     * Said once, with the way back to Review and a close. It stays until it is answered: it is never
     * said again, so it does not leave by itself; the first word typed takes it away.
     */
    function tellOfWrite(backToReview) {
      writeNote = document.createElement('div');
      writeNote.className = 'wo-toast wo-write-note';
      writeNote.textContent = Starting.WRITE_NOTE.text;
      writeNote.appendChild(noteButton(Starting.WRITE_NOTE.back, backToReview));
      var close = noteButton('\u00D7', function () {});
      close.classList.add('wo-toast-close');
      close.setAttribute('aria-label', Starting.WRITE_NOTE.close);
      close.title = Starting.WRITE_NOTE.close;
      writeNote.appendChild(close);
      el('toastContainer').appendChild(writeNote);
    }

    function takeTour() {
      answered();
      backToCaret(); // the tour ends where the caret was
      app.startTour();
    }

    function openSample() {
      answered();
      var sample = Starting.sampleIn(state.docs, sampleId);
      if (sample) app.chooseDraft(sample.id);
    }

    function closeOffer() {
      answered();
      if (!backToCaret()) app.skipToPage();
    }

    /**
     * The first word typed takes the line away for this opening, unless it came back after a sprint
     * (the sprint ends mid-sentence). It is no answer: the line is still owed at a later opening.
     */
    function onInput(ev) {
      if (!ev.target.closest(TYPED_IN)) return;
      closeWriteNote();
      if (!lineShown() || waits) return;
      hideOffer();
      owed = false;
    }

    /* The caret, kept and put back (FW-03) ------------------------------------------------------- */

    /** The focus leaving a paragraph: where its caret was. */
    function keepCaret(ev) {
      var editable = ev.target.closest(EDITABLE);
      if (!editable || onPiece(editable)) return; // a caret on a take is no place to type: the one before it stays kept (fq-34)
      var blockId = editable.closest('.wo-block').getAttribute('data-block-id');
      var offset = app.caretOffsetIn(editable);
      // The selection gone on ahead of the focus (a press elsewhere): the place just kept for this paragraph is the better one.
      if (offset === -1 && kept && kept.blockId === blockId && kept.docId === state.activeDocId) return;
      kept = Starting.caretPlace(state.activeDocId, blockId, offset);
    }

    /** Whether the selection is in the paragraph on a piece that takes no typing (a take, a note, a picture). */
    function onPiece(editable) {
      var sel = window.getSelection();
      var node = sel && sel.rangeCount && editable.contains(sel.anchorNode) ? sel.anchorNode : null;
      var inside = node && (node.nodeType === 1 ? node : node.parentElement);
      return Boolean(inside) && inside !== editable && Boolean(inside.closest('[contenteditable="false"]'));
    }

    function pageBlockIds() {
      return Array.prototype.map.call(el('editorContainer').querySelectorAll('.wo-block'), function (b) {
        return b.getAttribute('data-block-id');
      });
    }

    /** The caret back where it was in the open draft. False when that place is not known, or has gone. */
    function backToCaret() {
      var holds = Starting.placeHolds(kept, state.activeDocId, pageBlockIds());
      var editable = holds ? el('editorContainer').querySelector('.wo-block[data-block-id="' + kept.blockId + '"] .wo-editable') : null;
      if (!editable) return false;
      // Kept by its distance from the paragraph's end when a take before it may have changed (steadyCaret).
      if (kept.fromEnd !== undefined) kept = Starting.caretPlace(kept.docId, kept.blockId, Math.max(0, editable.textContent.length - kept.fromEnd));
      app.placeCaretAt(editable, kept.offset);
      pastPiece(editable);
      return true;
    }

    /** A caret that landed on a piece that takes no typing (the end of a take) goes straight after it. */
    function pastPiece(editable) {
      if (!onPiece(editable)) return;
      var sel = window.getSelection();
      var piece = null; // the outermost: a picture or an equation may be inside a take
      for (var node = sel.anchorNode; node !== editable; node = node.parentNode) {
        if (node.nodeType === 1 && node.getAttribute('contenteditable') === 'false') piece = node;
      }
      var range = document.createRange();
      range.setStartAfter(piece);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    /** Whether the focus is nowhere: on the body, or on something that has just been hidden. */
    function focusLost() {
      var at = document.activeElement;
      return at === document.body || Boolean(at.closest('.wo-hidden'));
    }

    /** After something closed: the caret back where it was, only if the focus was left nowhere. */
    function backIfLost() {
      return focusLost() && backToCaret();
    }

    /** A press on a word's take, before the browser moves the caret onto it: where the caret is now is where it was. */
    function keepCaretAtTake(ev) {
      var at = document.activeElement;
      var sel = window.getSelection();
      if (!ev.target.closest(TAKE) || !at.matches(EDITABLE) || !sel.rangeCount || !sel.isCollapsed || !at.contains(sel.anchorNode)) return;
      keepCaret({ target: at });
    }

    /** Whether the page has the keyboard but no caret to type at: none in the paragraph, or one on a piece that takes no typing. */
    function caretAstray() {
      var at = document.activeElement;
      if (!at.matches(EDITABLE)) return false;
      var sel = window.getSelection();
      return !sel.rangeCount || !at.contains(sel.anchorNode) || onPiece(at);
    }

    function editableOf(blockId) {
      return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
    }

    function lettersBefore(editable, node) {
      var range = document.createRange();
      range.setStart(editable, 0);
      range.setEndBefore(node);
      return range.toString().length;
    }

    /**
     * A takes list has opened on `target` (a word's take, or a paragraph's): Keep or another pick will
     * change how long the take is, so a caret kept after it in the same paragraph is now kept by its
     * distance from the paragraph's end, which the take does not change; one kept inside the take goes
     * to its end. Where the take ends is kept too, for a caret that is out of sight (backFromTakes).
     */
    function steadyCaret(target) {
      var editable = target && editableOf(target.blockId);
      atTake = null;
      if (!editable) return;
      var total = editable.textContent.length;
      var order = target.mode === 'inline' ? target.domOrder : -1;
      var take = editable.querySelectorAll('.wo-alt')[order] || null;
      var from = take ? lettersBefore(editable, take) : 0;
      var to = take ? from + take.textContent.length : total;
      // `astray`: the caret is on the take as the list opens (a press on it); it has no place of its own to stay at.
      atTake = { docId: state.activeDocId, blockId: target.blockId, fromEnd: total - to, order: order, astray: caretAstray() };
      if (Starting.placeHolds(kept, state.activeDocId, [target.blockId])) holdFromEnd(total, from, to);
    }

    /** The kept caret, in a paragraph `total` letters long whose take runs from `from` to `to`: by the end when it is past the take's start. */
    function holdFromEnd(total, from, to) {
      var offset = kept.fromEnd === undefined ? kept.offset : total - kept.fromEnd;
      if (offset <= from) delete kept.fromEnd;
      else kept.fromEnd = total - Math.max(offset, to);
    }

    /** The caret straight after the take whose list was open, where typing goes on; false when that take is no longer there. */
    function afterTake() {
      var editable = editableOf(atTake.blockId);
      var take = editable.querySelectorAll('.wo-alt')[atTake.order];
      if (!take) return false;
      editable.focus({ preventScroll: true });
      var range = document.createRange();
      range.setStartAfter(take);
      range.collapse(true);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      return true;
    }

    /** Whether the paragraph the kept caret is in can be seen: putting the caret there scrolls nothing away. */
    function keptInSight() {
      if (!Starting.placeHolds(kept, state.activeDocId, pageBlockIds())) return false;
      var box = editableOf(kept.blockId).getBoundingClientRect();
      return box.bottom >= 0 && box.top <= window.innerHeight;
    }

    /**
     * After a takes list closed (fq-34): the caret back where it was before the list was opened, when
     * the focus was left nowhere or the caret on the take itself, where the next key would type nothing.
     * With that place out of sight the caret goes to the end of the take instead: the page is not
     * scrolled away from what the writer is looking at. With no place known, nothing moves.
     */
    function backFromTakes() {
      var astray = focusLost() || caretAstray() || Boolean(atTake && atTake.astray && document.activeElement === editableOf(atTake.blockId));
      if (!astray || !Starting.placeHolds(kept, state.activeDocId, pageBlockIds())) return false;
      if (keptInSight() || !Starting.placeHolds(atTake, state.activeDocId, pageBlockIds())) return backToCaret();
      if (afterTake()) return true;
      kept = atTake; // the take is words again (Keep): where it ended
      return backToCaret();
    }

    function bind() {
      el('startOffer').setAttribute('aria-label', Starting.OFFER.name);
      el('startOfferLead').textContent = Starting.OFFER.lead;
      el('startOfferTourBtn').textContent = Starting.OFFER.tour;
      el('startOfferSampleBtn').setAttribute('aria-label', Starting.OFFER.sample);
      el('startOfferSampleWide').textContent = Starting.OFFER.sample;
      el('startOfferSampleNarrow').textContent = Starting.OFFER.sampleShort; // on a phone, where the line is one row
      el('startOfferCloseBtn').setAttribute('aria-label', Starting.OFFER.close);
      el('startOfferCloseBtn').title = Starting.OFFER.close;
      el('startOfferTourBtn').addEventListener('click', takeTour);
      el('startOfferSampleBtn').addEventListener('click', openSample);
      el('startOfferCloseBtn').addEventListener('click', closeOffer);
      document.addEventListener('input', onInput);
      // In the capture phase: a title is drawn again by its own blur handler, and the caret must be read before that.
      document.addEventListener('blur', keepCaret, true);
      // Before the browser's own answer to the press, which puts the caret on the take.
      document.addEventListener('mousedown', keepCaretAtTake, true);
    }

    return {
      bind: bind,
      owe: owe,
      offer: offer,
      again: again,
      answered: answered,
      tellOfWrite: tellOfWrite,
      backToCaret: backToCaret,
      backIfLost: backIfLost,
      backFromTakes: backFromTakes,
      steadyCaret: steadyCaret
    };
  }

  root.WriteOnStartingUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
