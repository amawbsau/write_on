/*
 * Write_On: starting (focused writing review FW-01 to FW-04; docs/adr/0067). The rules of the first
 * launch and of coming back: a first launch opens an empty draft with the sample kept in the
 * Library, and offers the tour and the sample in one line; "Where you left off" is on until the
 * writer says otherwise; and the place the caret was in, so that a place that closes can put it
 * back. Pure: the page draws and keeps focus (src/starting-ui.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var DraftLists = root.WriteOnDraftLists || require('./draft-lists.js');

  /** The first launch's one line, at the foot of the window. */
  var OFFER = {
    name: 'New to Write_On',
    lead: 'New here?',
    tour: 'Take the tour',
    sample: 'Open the sample draft',
    sampleShort: 'Sample draft',
    close: 'Close'
  };

  /** A draft with nothing in it: an empty title line and one empty paragraph. */
  function blankDraft() {
    var doc = Core.createDocument({ title: '', blocks: [Core.createBlock('h1', ['']), Core.createBlock('p', [''])] });
    doc.title = ''; // "Untitled draft" is the title line's placeholder, not its text
    return doc;
  }

  /**
   * The drafts a first launch starts with: an empty one, open, and the sample kept in the Library
   * behind it. `sampleFirst` is the journeys' kit (tests/helpers/sample-first.js): the sample alone.
   */
  function firstDrafts(blank, sample, sampleFirst) {
    if (sampleFirst) return { docs: [sample], activeDocId: sample.id, sampleId: sample.id };
    return { docs: [blank, sample], activeDocId: blank.id, sampleId: sample.id };
  }

  /**
   * Whether the line is offered: on a first launch (`boot.firstRun`) or while this tab still owes it
   * (`boot.owed`), not over a recovered copy, not once anything has been written, and not in the
   * journeys' kit.
   */
  function offers(boot) {
    return Boolean(boot && (boot.firstRun || boot.owed)) && boot.source !== 'recovery' && !boot.edited && !boot.sampleFirst;
  }

  /**
   * The line held back for a session that came by a link (ADR 0072), or still showing when a link
   * reloads the page, is owed. That is kept in the tab's history entry, which a reload keeps and a
   * new tab does not have: `true`, or the id of the sample to offer with it. Never in storage.
   */
  var OWED = 'woStartOwed';

  /** What the entry says is owed: the sample's id, true, or false. Anything else is not believed. */
  function owedIn(entry) {
    var mark = entry && typeof entry === 'object' ? entry[OWED] : false;
    return mark === true || (typeof mark === 'string' && mark !== '') ? mark : false;
  }

  /** The entry with the mark set (`true` or a sample's id) or taken away; whatever else it holds is kept. */
  function withOwed(entry, mark) {
    var next = Object.assign({}, entry && typeof entry === 'object' ? entry : null);
    if (mark) next[OWED] = mark;
    else delete next[OWED];
    return next;
  }

  /** The sample, while it is still among the drafts and not deleted: what "Open the sample draft" opens. */
  function sampleIn(docs, sampleId) {
    var found = (docs || []).filter(function (doc) { return doc.id === sampleId && DraftLists.listOf(doc) !== 'deleted'; });
    return sampleId && found.length ? found[0] : null;
  }

  /**
   * "Where you left off" as the stored settings have it: on, unless the writer turned it off.
   * `leftOffChosen` is set the first time the switch is used, so an `off` without it is the
   * default every copy stored before ADR 0067, never a choice.
   */
  function leftOff(settings) {
    var s = settings || {};
    return s.leftOffChosen === true ? s.leftOff === true : true;
  }

  /** The switch, used: its value, and that it was chosen. */
  function chooseLeftOff(on) {
    return { leftOff: on === true, leftOffChosen: true };
  }

  /**
   * An account's Goals & habits as this device reads them: a copy kept before ADR 0067 has no
   * `leftOffChosen`, so its "on" was chosen and its "off" was only the default.
   */
  function goalsRead(goals) {
    if (!goals || typeof goals.leftOffChosen === 'boolean') return goals;
    return Object.assign({}, goals, { leftOffChosen: goals.leftOff === true });
  }

  /**
   * The note a writer who never chose a view gets once (F6, ADR 0067): their theme showed Review,
   * and the view is now Write. "Showing Write · Review ×", the button going back to Review. It
   * stays until it is answered: Review, its close, or the first word typed (OQ-04 B).
   */
  var WRITE_NOTE = { text: 'Showing Write', back: 'Review', close: 'Close this note' };

  /**
   * Whether this launch says so: drafts were stored (a return, so not a new writer), no view was
   * ever chosen, and it has not been said (`writeFirstTold`, set at every launch). The journeys'
   * kit starts in Review, so it has nothing to say.
   */
  function tellsOfWrite(settings, boot) {
    var s = settings || {};
    if (!boot || boot.firstRun || boot.sampleFirst) return false;
    return !s.viewMode && s.writeFirstTold !== true;
  }

  /** Where the caret is: the draft, the paragraph and how far into its text. Null when it is nowhere on the page. */
  function caretPlace(docId, blockId, offset) {
    if (!docId || !blockId) return null;
    return { docId: docId, blockId: blockId, offset: offset > 0 ? Math.floor(offset) : 0 };
  }

  /** Whether a kept place is in the draft now open, in a paragraph it still has. */
  function placeHolds(place, docId, blockIds) {
    return Boolean(place) && place.docId === docId && (blockIds || []).indexOf(place.blockId) !== -1;
  }

  var WriteOnStarting = {
    OFFER: OFFER,
    blankDraft: blankDraft,
    firstDrafts: firstDrafts,
    offers: offers,
    owedIn: owedIn,
    withOwed: withOwed,
    sampleIn: sampleIn,
    leftOff: leftOff,
    chooseLeftOff: chooseLeftOff,
    goalsRead: goalsRead,
    WRITE_NOTE: WRITE_NOTE,
    tellsOfWrite: tellsOfWrite,
    caretPlace: caretPlace,
    placeHolds: placeHolds
  };

  root.WriteOnStarting = WriteOnStarting;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStarting;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
