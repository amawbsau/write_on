/*
 * Write_On kinds of piece
 * Thinking and strategy (issue #147, slice TS1, option X1; ADR 0019): a draft says what it is,
 * a marketing piece, a proposal or bid, a problem statement, a strategy or a decision memo, or
 * nothing (the default, which keeps every check as it was). The kind is kept in the draft's own
 * record beside its brief (doc.meta.pieceKind). The brief's fields, the scaffolds offered, the
 * prompt cards' first group and the Lab's lenses follow it: a strategy isn't asked for a call to
 * action or a "so what" for the reader, and gets the bad-strategy lens (src/strategy.js) instead.
 * Pure: this module says what each kind shows; src/app.js draws it and stores the choice.
 */
(function (root) {
  'use strict';

  var ALL_FIELDS = ['audience', 'audienceOwn', 'awareness', 'readers', 'problem', 'oneThing', 'proof', 'callToAction', 'tone'];
  var PLAN_FIELDS = ['audience', 'audienceOwn', 'readers', 'problem', 'oneThing', 'proof', 'tone'];
  /** The Lab's Plan parts (TS2): experiment cards, the readers the draft says nothing to, estimate pads. */
  var ALL_PARTS = ['experiments', 'readers', 'estimates'];
  var ALL_FRAMEWORKS = ['pas', 'aida', 'bab', 'kernel'];

  /**
   * The kinds, in the picker's order. Each says which brief fields it shows and what it calls
   * them, the lenses it leaves out and adds, the scaffolds it offers, the prompt cards' group it
   * opens at (Laws, first for a marketing piece or a strategy, issue #166 ML1), whether the sceptic reads it as a plan, the Lab's Plan parts (TS2), whether it
   * speaks for the business (so the positioning card's lens reads it, #147 TS3) and the line
   * shown under the picker.
   */
  var KINDS = [
    {
      id: 'marketing', label: 'Marketing piece', fields: ALL_FIELDS, labels: {}, off: [], add: [],
      frameworks: ['pas', 'aida', 'bab'], deck: 'laws', plan: false, positioning: true, parts: ['readers'],
      note: 'Checks for this kind: claims and proof, “so what?”, jargon and a call to action.'
    },
    {
      id: 'proposal', label: 'Proposal or bid', fields: ALL_FIELDS, labels: {}, off: [], add: [],
      frameworks: ['pas', 'bab', 'kernel'], deck: 'plans', plan: true, positioning: true, parts: ALL_PARTS,
      note: 'Checks for this kind: claims and proof, jargon and a call to action; the sceptic reads it as a plan.'
    },
    {
      id: 'problem', label: 'Problem statement', fields: PLAN_FIELDS,
      labels: { problem: 'The problem, in the words of those who have it', proof: 'How you know' },
      off: ['benefits'], add: [], frameworks: ['bab'], deck: 'clarity', plan: false, positioning: false, parts: ['readers', 'estimates'],
      note: 'Checks for this kind: claims, jargon and point first. No call to action, no “so what?”.'
    },
    {
      id: 'strategy', label: 'Strategy', fields: PLAN_FIELDS,
      labels: { problem: 'The challenge, as you diagnose it', oneThing: 'The guiding policy, in a sentence', proof: 'Evidence' },
      off: ['benefits'], add: ['badStrategy'], frameworks: ['kernel'], deck: 'laws', plan: true, positioning: false, parts: ALL_PARTS,
      note: 'Checks for this kind: a diagnosis, a guiding policy and coherent actions (after Rumelt). No call to action.'
    },
    {
      id: 'decision', label: 'Decision memo', fields: PLAN_FIELDS,
      labels: { problem: 'The decision to make', oneThing: 'The recommendation', proof: 'Evidence' },
      off: ['benefits'], add: [], frameworks: ['kernel'], deck: 'plans', plan: true, positioning: false, parts: ALL_PARTS,
      note: 'Checks for this kind: claims, jargon and point first. No call to action; the sceptic reads it as a plan.'
    }
  ];

  /** No kind chosen: every field, lens and scaffold as before kinds existed. */
  var NONE = {
    id: '', label: 'Not set', fields: ALL_FIELDS, labels: {}, off: [], add: [],
    frameworks: ALL_FRAMEWORKS, deck: 'clarity', plan: false, positioning: true, parts: ALL_PARTS, note: ''
  };

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function find(id) {
    for (var i = 0; i < KINDS.length; i += 1) {
      if (KINDS[i].id === id) return KINDS[i];
    }
    return NONE;
  }

  /** The draft's kind of piece, or '' when it has none (or one this version doesn't know). */
  function kindOf(meta) {
    return isRecord(meta) ? find(meta.pieceKind).id : '';
  }

  /** What the draft stores of it: the kind only when it has one. */
  function metaFields(meta) {
    var id = kindOf(meta);
    return id ? { pieceKind: id } : {};
  }

  /** The kind as the picker offers it: { id, label, note }. */
  function describe(id) {
    var k = find(id);
    return { id: k.id, label: k.label, note: k.note };
  }

  /** Whether the brief's field shows for this kind. */
  function showsField(id, field) {
    return find(id).fields.indexOf(field) !== -1;
  }

  /** The field's label for this kind, or '' to keep the brief's own. */
  function fieldLabel(id, field) {
    return find(id).labels[field] || '';
  }

  /**
   * The brief as the checks read it for this kind: the fields the kind doesn't show are blank, so
   * a strategy's checks never ask for a call to action, whatever was typed before the kind was
   * chosen (it is kept, and shows again if the kind changes back). null stays null.
   */
  function briefFor(id, brief) {
    if (!brief) return brief;
    var out = Object.assign({}, brief);
    ALL_FIELDS.forEach(function (f) {
      if (!showsField(id, f)) out[f] = '';
    });
    if (!showsField(id, 'awareness')) out.awarenessLabel = '';
    return out;
  }

  /** The lenses less those the kind leaves out. */
  function lenses(id, report) {
    var out = Object.assign({}, report);
    find(id).off.forEach(function (lens) { delete out[lens]; });
    return out;
  }

  /** Whether the kind adds a lens of its own (the bad-strategy lens, for a strategy). */
  function addsLens(id, lens) {
    return find(id).add.indexOf(lens) !== -1;
  }

  /** Whether the kind offers a scaffold. */
  function offersFramework(id, framework) {
    return find(id).frameworks.indexOf(framework) !== -1;
  }

  /** The prompt cards' group the idea tools open at for this kind. */
  function deck(id) {
    return find(id).deck;
  }

  /** Whether the positioning card's lens reads this kind (#147 TS3): a piece that speaks for the business, or one with no kind. */
  function checksPositioning(id) {
    return find(id).positioning;
  }

  /** The kind's name for an AI prompt when the sceptic should read it as a plan, else ''. */
  function planName(id) {
    var k = find(id);
    return k.plan ? k.label.toLowerCase() : '';
  }

  /** The Lab's Plan parts this kind shows (TS2), in order. */
  function planParts(id) {
    return find(id).parts.slice();
  }

  var WriteOnPieceKinds = {
    KINDS: KINDS.map(function (k) { return { id: k.id, label: k.label }; }),
    FIELDS: ALL_FIELDS,
    kindOf: kindOf,
    metaFields: metaFields,
    describe: describe,
    showsField: showsField,
    fieldLabel: fieldLabel,
    briefFor: briefFor,
    lenses: lenses,
    addsLens: addsLens,
    offersFramework: offersFramework,
    deck: deck,
    planName: planName,
    planParts: planParts,
    checksPositioning: checksPositioning
  };

  root.WriteOnPieceKinds = WriteOnPieceKinds;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPieceKinds;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
