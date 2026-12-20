/*
 * Write_On Brief
 * A short brief kept with each draft, and the draft's switch for the clear writing and marketing
 * checks (issue #42, slice CM1). Both live in the draft's own record (doc.meta.brief and
 * doc.meta.clearWriting). Pure: this module normalises and validates them and hands later checks
 * a plain object; src/app.js draws the form and stores the result.
 */
(function (root) {
  'use strict';

  /** Who the piece is for; "own" takes the author's own words. */
  var AUDIENCES = [
    { id: 'homeowner', label: 'Homeowner' },
    { id: 'architect', label: 'Architect' },
    { id: 'developer', label: 'Developer' },
    { id: 'housing-association', label: 'Housing association' },
    { id: 'council', label: 'Council' },
    { id: 'own', label: 'In my own words' }
  ];

  /** How aware the reader is, after Schwartz's five stages. */
  var AWARENESS = [
    { id: 'unaware', label: 'Unaware' },
    { id: 'problem', label: 'Knows the problem' },
    { id: 'solution', label: 'Knows the solutions' },
    { id: 'product', label: 'Knows this' },
    { id: 'ready', label: 'Ready' }
  ];

  var TEXT_FIELDS = ['audienceOwn', 'problem', 'oneThing', 'proof', 'callToAction', 'tone'];
  var SHORT_FIELDS = { audienceOwn: true, tone: true };
  var MAX_TEXT = 600;
  var MAX_SHORT = 80;

  /** The summary's rows, in the form's order. */
  var SUMMARY = [
    { label: 'For', value: audienceLabel },
    { label: 'They', value: awarenessLabel },
    { label: 'Their problem', value: field('problem') },
    { label: 'One thing', value: field('oneThing') },
    { label: 'Proof', value: field('proof') },
    { label: 'Call to action', value: field('callToAction') },
    { label: 'Tone', value: field('tone') }
  ];

  function field(name) {
    return function (brief) { return brief[name]; };
  }

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value, max) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).trim().slice(0, max);
  }

  function choice(list, id) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  /** A brief as stored: every field a string, unknown choices and fields dropped, long text cut. */
  function normalize(value) {
    var v = isRecord(value) ? value : {};
    var out = {
      audience: choice(AUDIENCES, v.audience) ? v.audience : '',
      audienceOwn: '',
      awareness: choice(AWARENESS, v.awareness) ? v.awareness : ''
    };
    TEXT_FIELDS.forEach(function (name) {
      out[name] = text(v[name], SHORT_FIELDS[name] ? MAX_SHORT : MAX_TEXT);
    });
    if (out.audience !== 'own') out.audienceOwn = '';
    return out;
  }

  function isEmpty(value) {
    var b = normalize(value);
    return Object.keys(b).every(function (k) { return b[k] === ''; });
  }

  /** Who the brief is for: the audience's label, or the author's own words. */
  function audienceLabel(value) {
    var b = normalize(value);
    if (b.audience === 'own') return b.audienceOwn;
    var a = choice(AUDIENCES, b.audience);
    return a ? a.label : '';
  }

  function awarenessLabel(value) {
    var a = choice(AWARENESS, normalize(value).awareness);
    return a ? a.label : '';
  }

  /** Whether the draft has the clear writing and marketing checks on. Off unless it says so. */
  function checksOn(meta) {
    return isRecord(meta) && meta.clearWriting === true;
  }

  /**
   * What the draft stores of this: the brief only when it says something, and the switch only
   * when it is on. A draft without either keeps neither key.
   */
  function metaFields(meta) {
    var m = isRecord(meta) ? meta : {};
    var out = {};
    if (!isEmpty(m.brief)) out.brief = normalize(m.brief);
    if (checksOn(m)) out.clearWriting = true;
    return out;
  }

  /**
   * The brief as later checks read it, with its labels, or null while the draft has the checks off:
   * a check that gets null shows nothing.
   */
  function forChecks(meta) {
    if (!checksOn(meta)) return null;
    var b = normalize(meta.brief);
    b.audienceLabel = audienceLabel(b);
    b.awarenessLabel = awarenessLabel(b);
    b.empty = isEmpty(b);
    return b;
  }

  /** The filled fields as { label, text } rows, for the Lab's line about the brief. */
  function summary(value) {
    var b = normalize(value);
    return SUMMARY.map(function (row) {
      return { label: row.label, text: row.value(b) };
    }).filter(function (row) { return row.text !== ''; });
  }

  var WriteOnBrief = {
    AUDIENCES: AUDIENCES,
    AWARENESS: AWARENESS,
    TEXT_FIELDS: TEXT_FIELDS,
    MAX_TEXT: MAX_TEXT,
    MAX_SHORT: MAX_SHORT,
    normalize: normalize,
    isEmpty: isEmpty,
    audienceLabel: audienceLabel,
    awarenessLabel: awarenessLabel,
    checksOn: checksOn,
    metaFields: metaFields,
    forChecks: forChecks,
    summary: summary
  };

  root.WriteOnBrief = WriteOnBrief;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBrief;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
