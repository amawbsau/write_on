/*
 * Write_On: starting, on the page (focused writing review FW-01, FW-03; docs/adr/0067). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once, then bind(). It shows the
 * first launch's one quiet line at the foot of the window ("New here? Take the tour · Open the
 * sample draft"), which goes at the first word typed, by its × or when either is taken; and it
 * keeps the place the caret was in when the focus left the page, so that a place that closes (the
 * Library, a popover) can put it back. The rules and the words are starting.js.
 */
(function (root) {
  'use strict';

  var Starting = root.WriteOnStarting;

  /** A paragraph's text on the page, and what typing in counts as the first keystroke. */
  var EDITABLE = '#editorContainer .wo-editable';
  var TYPED_IN = EDITABLE + ', #docTitleInput';

  function install(app) {
    var el = app.el;
    var state = app.state;
    var sampleId = null; // the sample this launch made, for "Open the sample draft"
    var kept = null; // where the caret was when the focus last left the page

    function within(node, selector) {
      return node && node.closest ? node.closest(selector) : null;
    }

    /* The first launch's line (FW-01) ------------------------------------------------------------ */

    function hideOffer() {
      el('startOffer').classList.add('wo-hidden');
    }

    /** The line, when this launch is one to offer it on; the sample only while it is still a draft here. */
    function offer(boot) {
      if (!Starting.offers(boot)) return false;
      sampleId = boot.sampleId;
      var noSample = !Starting.sampleIn(state.docs, sampleId);
      el('startOfferSampleBtn').classList.toggle('wo-hidden', noSample);
      el('startOfferDot').classList.toggle('wo-hidden', noSample);
      el('startOffer').classList.remove('wo-hidden');
      return true;
    }

    function takeTour() {
      hideOffer();
      backToCaret(); // the tour ends where the caret was
      app.startTour();
    }

    function openSample() {
      hideOffer();
      var sample = Starting.sampleIn(state.docs, sampleId);
      if (sample) app.chooseDraft(sample.id);
    }

    function closeOffer() {
      hideOffer();
      if (!backToCaret()) app.skipToPage();
    }

    function onInput(ev) {
      if (within(ev.target, TYPED_IN)) hideOffer();
    }

    /* The caret, kept and put back (FW-03) ------------------------------------------------------- */

    /** The focus leaving a paragraph: where its caret was. */
    function keepCaret(ev) {
      var editable = within(ev.target, EDITABLE);
      if (!editable) return;
      var block = editable.closest('.wo-block');
      kept = Starting.caretPlace(state.activeDocId, block && block.getAttribute('data-block-id'), app.caretOffsetIn(editable));
    }

    function pageBlockIds() {
      return Array.prototype.map.call(el('editorContainer').querySelectorAll('.wo-block'), function (b) {
        return b.getAttribute('data-block-id');
      });
    }

    /** The caret back where it was in the open draft. False when that place is not known, or has gone. */
    function backToCaret() {
      if (!Starting.placeHolds(kept, state.activeDocId, pageBlockIds())) return false;
      var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + kept.blockId + '"] .wo-editable');
      if (!editable) return false;
      app.placeCaretAt(editable, kept.offset);
      return true;
    }

    /** Whether the focus is nowhere: on the body, or on something that has just been hidden. */
    function focusLost() {
      var at = document.activeElement;
      return !at || at === document.body || Boolean(within(at, '.wo-hidden'));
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
      backToCaret: backToCaret,
      backIfLost: backIfLost
    };
  }

  root.WriteOnStartingUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
