/*
 * Write_On: starting, on the page (focused writing review FW-01, FW-03; docs/adr/0067). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It shows the
 * first launch's one quiet line at the foot of the window ("New here? Take the tour · Open the
 * sample draft"), which goes at the first word typed, by its × or when either is taken; held back
 * for a session that came by a link, it is offered again when that session is over (ADR 0072); and it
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
  /** On the page's root while the line is at the foot of the window, for whatever shares the foot. */
  var AT_FOOT = 'wo-start-foot';

  function install(app) {
    var el = app.el;
    var state = app.state;
    var sampleId = null; // the sample this launch made, for "Open the sample draft"
    var kept = null; // where the caret was when the focus last left the page
    var owed = false; // the line held back for a session, or carried over a reload: still to be answered
    var waits = false; // offered again after a sprint: a key typed does not take it away

    /* The first launch's line (FW-01) ------------------------------------------------------------ */

    function lineShown() {
      return !el('startOffer').classList.contains('wo-hidden');
    }

    function hideOffer() {
      el('startOffer').classList.add('wo-hidden');
      document.documentElement.classList.remove(AT_FOOT);
    }

    /** What this tab's history entry says is owed: nothing, where there is no entry to read. */
    function carried() {
      try {
        return Starting.owedIn(history.state);
      } catch (_) {
        return false;
      }
    }

    /** Whether the line is owed, kept in this tab's history entry: a reload keeps it, nothing stores it. */
    function mark(on) {
      owed = on;
      try {
        if (Boolean(carried()) !== on) history.replaceState(Starting.withOwed(history.state, on && (sampleId || true)), '');
      } catch (_) {
        // an entry that cannot be written: the line is still owed for as long as this page lives
      }
    }

    /** The line shown; the sample only while it is still a draft here. `staying`: a key typed leaves it. */
    function show(staying) {
      var noSample = !Starting.sampleIn(state.docs, sampleId);
      el('startOfferSampleBtn').classList.toggle('wo-hidden', noSample);
      el('startOfferDot').classList.toggle('wo-hidden', noSample);
      el('startOffer').classList.remove('wo-hidden');
      document.documentElement.classList.add(AT_FOOT);
      waits = staying;
    }

    /**
     * The line, when this launch is one to offer it on: a first launch, or a tab that still owes it.
     * `held`: a session that came by a link has the foot (ADR 0072), and the line is owed until it is over,
     * whatever was typed in that session before this was asked.
     */
    function offer(boot, held) {
      var was = carried();
      if (!Starting.offers(Object.assign({}, boot, { owed: was, edited: boot.edited && !held }))) return false;
      sampleId = boot.sampleId || (was === true ? null : was);
      mark(Boolean(held || was));
      if (held) return false;
      show(false);
      return true;
    }

    /** The session is over: the line that was held back is offered. After a sprint it waits for an answer. */
    function again(afterSprint) {
      if (owed) show(afterSprint);
    }

    /** The line used, closed or typed past, or the tour taken from anywhere: it is not owed again. */
    function answered() {
      hideOffer();
      mark(false);
    }

    /** The page is about to load again for a link (ADR 0072): a line still showing is owed after it. */
    function carry() {
      if (lineShown()) mark(true);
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

    /** The first word typed takes the line away, unless it came back after a sprint (the sprint ends mid-sentence). */
    function onInput(ev) {
      if (!ev.target.closest(TYPED_IN)) return;
      closeWriteNote();
      if (lineShown() && !waits) answered();
    }

    /* The caret, kept and put back (FW-03) ------------------------------------------------------- */

    /** The focus leaving a paragraph: where its caret was. */
    function keepCaret(ev) {
      var editable = ev.target.closest(EDITABLE);
      if (!editable) return;
      kept = Starting.caretPlace(state.activeDocId, editable.closest('.wo-block').getAttribute('data-block-id'), app.caretOffsetIn(editable));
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
      app.placeCaretAt(editable, kept.offset);
      return true;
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
    }

    return {
      bind: bind,
      offer: offer,
      again: again,
      answered: answered,
      carry: carry,
      tellOfWrite: tellOfWrite,
      backToCaret: backToCaret,
      backIfLost: backIfLost
    };
  }

  root.WriteOnStartingUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
