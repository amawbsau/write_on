/*
 * Write_On: starting (focused writing review FW-01 to FW-04; docs/adr/0067). The rules of the first
 * launch and of coming back: a first launch opens an empty draft with the sample kept in the
 * Library, and offers the tour and the sample in one line, owed until it is answered; "Where you left off" is on until the
 * writer says otherwise; and the place the caret was in, so that a place that closes can put it
 * back. Pure: the page draws and keeps focus (src/starting-ui.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var DraftLists = root.WriteOnDraftLists || require('./draft-lists.js');

  /** The first launch's one line, at the foot of the window. */
  var OFFER = {
    name: 'New to drafti.ng',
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

  /** The recovery copy brought the drafts back, or couldn't be read: not a new writer, as far as can be told (ADR 0080). */
  function hasDrafts(boot) {
    return boot.source === 'recovery' || boot.source === 'unread';
  }

  /**
   * Whether the line is offered: on a first launch (`boot.firstRun`) or while this device still owes
   * it (`boot.owed`), not over a recovered copy, not once anything has been written, and not in the
   * journeys' kit.
   */
  function offers(boot) {
    return Boolean(boot && (boot.firstRun || boot.owed)) && !hasDrafts(boot) && !boot.edited && !boot.sampleFirst;
  }

  /**
   * The line is owed from a first launch until it is answered: the tour started, the sample opened
   * from it, or × pressed (T6, ADR 0067 as amended). That is kept in the settings record, on this
   * device only, as `startOwed`: the openings it may still be offered at, and the sample to offer
   * with it. A copy stored before this has none and owes nothing: a writer already at work is never
   * offered it. Typing past it is no answer, so it is offered at no more than OPENINGS openings.
   */
  var OPENINGS = 3;
  var ANSWERED = Object.freeze({ startOwed: Object.freeze({ left: 0, sample: '' }) });

  /** Whether this launch is one that owes the line: a first launch, not one whose drafts the recovery copy brought back. */
  function owes(boot) {
    return Boolean(boot && boot.firstRun) && !hasDrafts(boot) && !boot.sampleFirst;
  }

  /** What the settings say is owed: `{ left, sample }`. Anything but a count from 1 to OPENINGS owes nothing. */
  function owed(settings) {
    var mark = settings && settings.startOwed;
    var left = mark && !Array.isArray(mark) ? mark.left : 0;
    if (!Number.isInteger(left) || left < 1 || left > OPENINGS) return { left: 0, sample: '' };
    return { left: left, sample: typeof mark.sample === 'string' ? mark.sample : '' };
  }

  /** The setting at a first launch: owed, with the sample that launch made. */
  function owing(sampleId) {
    return { startOwed: { left: OPENINGS, sample: sampleId || '' } };
  }

  /** The setting once the line has been shown at one more opening; after the last, nothing is kept. */
  function shownOnce(settings) {
    var mark = owed(settings);
    return mark.left > 1 ? { startOwed: { left: mark.left - 1, sample: mark.sample } } : { startOwed: { left: 0, sample: '' } };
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
    OPENINGS: OPENINGS,
    ANSWERED: ANSWERED,
    owes: owes,
    owed: owed,
    owing: owing,
    shownOnce: shownOnce,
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
