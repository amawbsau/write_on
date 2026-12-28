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
  /** On the page's root while the line is at the foot of the window, for whatever shares the foot. */
  var AT_FOOT = 'wo-start-foot';

  function install(app) {
    var el = app.el;
    var state = app.state;
    var sampleId = null; // the sample this launch made, for "Open the sample draft"
    var kept = null; // where the caret was when the focus last left the page
    var atTake = null; // the take a takes list is open on: { docId, blockId, order, after }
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

    /**
     * After something closed: the caret back where it was, only if the focus was left nowhere. After a
     * takes list (Esc), the caret goes after its take instead (afterTheTake).
     */
    function backIfLost() {
      if (atTake) return afterTheTake();
      return focusLost() && backToCaret();
    }

    /* The caret after a takes list (fq-34) ---------------------------------------------------------
     * When a takes list closes (its ×, Keep, Cancel, a pick, Set the others aside, Esc), the caret goes
     * straight after the take it was opened on; where Keep, Cancel or Esc left plain words, straight
     * after those words. No caret place is remembered across the redraw: only which take, and how many
     * letters follow it in its paragraph, which nothing done in the list changes. A list opened on a
     * paragraph's own takes leaves the caret at the paragraph's end. Never at its start, never mid-word. */

    function editableOf(blockId) {
      return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
    }

    /** How many letters of the paragraph follow the node. */
    function lettersAfter(editable, node) {
      var range = document.createRange();
      range.selectNodeContents(editable);
      range.setStartAfter(node);
      return range.toString().length;
    }

    /** Whether the list, open on a take already, is now on that same take: another tab of it (Paragraph, Sentence) is; a list moved to another take is not. */
    function sameTake(target, order) {
      return Boolean(atTake) && atTake.blockId === target.blockId && (order === -1 || order === atTake.order);
    }

    /** A takes list has opened on `target`: which take, until the list has closed. */
    function takeOpened(target) {
      if (!target) return;
      var order = target.mode === 'inline' ? target.domOrder : -1;
      var editable = sameTake(target, order) ? null : editableOf(target.blockId);
      if (!editable) return;
      var take = editable.querySelectorAll('.wo-alt')[order];
      atTake = { docId: state.activeDocId, blockId: target.blockId, order: order, after: take ? lettersAfter(editable, take) : 0 };
    }

    /** The list has closed with nobody asking for the caret (an Undo, another place opened): nothing moves. */
    function takeClosed() {
      atTake = null;
    }

    function caretTo(editable, node, offset) {
      editable.focus({ preventScroll: true });
      var range = document.createRange();
      if (node) range.setStart(node, offset);
      else range.selectNodeContents(editable);
      range.collapse(Boolean(node));
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      app.updateSelectionToolbar();
    }

    /** The place `after` letters before the paragraph's end, outside any piece that takes no typing: { node, offset }, or null for the paragraph's end. */
    function placeFromEnd(editable, after) {
      var walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      var nodes = [];
      for (var node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
      var left = after;
      for (var i = nodes.length - 1; i >= 0 && left > 0; i -= 1) {
        var own = !nodes[i].parentElement.closest('[contenteditable="false"]');
        if (own && nodes[i].nodeValue.length >= left) return { node: nodes[i], offset: nodes[i].nodeValue.length - left };
        left -= nodes[i].nodeValue.length;
      }
      return null;
    }

    /** The caret straight after the take the list was opened on, or after the words it has become. False when its paragraph has gone. */
    function afterTheTake() {
      var place = atTake;
      atTake = null;
      var editable = Starting.placeHolds(place, state.activeDocId, pageBlockIds()) ? editableOf(place.blockId) : null;
      if (!editable) return false;
      var take = editable.querySelectorAll('.wo-alt')[place.order];
      if (take && lettersAfter(editable, take) === place.after) {
        caretTo(editable, take.parentNode, Array.prototype.indexOf.call(take.parentNode.childNodes, take) + 1);
        return true;
      }
      var at = place.after > 0 ? placeFromEnd(editable, place.after) : null;
      caretTo(editable, at && at.node, at ? at.offset : 0);
      return true;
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
      owe: owe,
      offer: offer,
      again: again,
      answered: answered,
      tellOfWrite: tellOfWrite,
      backToCaret: backToCaret,
      backIfLost: backIfLost,
      takeOpened: takeOpened,
      takeClosed: takeClosed,
      afterTheTake: afterTheTake
    };
  }

  root.WriteOnStartingUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
