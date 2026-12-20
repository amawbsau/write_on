/*
 * Write_On Readers
 * Who else reads this (issue #147, slice TS2, option N7; after Mendelow's power and interest grid
 * and Webster and Wind's buying centre). The brief names one reader; a proposal is read by more:
 * who signs, who pays, who uses and who can block, each with a line on what they care about. Kept
 * in the draft's own record (doc.meta.readers, the owner's decision of 15 December 2026), only the
 * rows that say something. Pure: the check lists which of them the draft says nothing to, as a
 * question; with a key and when asked, src/app.js has the persona reader read as one of them.
 */
(function (root) {
  'use strict';

  var ROLES = [
    { id: 'signs', label: 'Signs', hint: 'Who signs it off' },
    { id: 'pays', label: 'Pays', hint: 'Who pays' },
    { id: 'uses', label: 'Uses', hint: 'Who lives with the result' },
    { id: 'blocks', label: 'Can block', hint: 'Who can stop it' }
  ];
  var FIELDS = ['who', 'cares'];
  var MAX_WHO = 80;
  var MAX_CARES = 160;
  var STOP = ['about', 'their', 'they', 'them', 'that', 'this', 'with', 'from', 'what', 'when', 'will', 'have',
    'more', 'less', 'over', 'into', 'than', 'your', 'ours', 'some', 'each', 'very', 'most'];

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value, max) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).trim().slice(0, max);
  }

  function roleOf(id) {
    return ROLES.filter(function (r) { return r.id === id; })[0] || null;
  }

  function row(role, value) {
    var v = isRecord(value) ? value : {};
    return { role: role, who: text(v.who, MAX_WHO), cares: text(v.cares, MAX_CARES) };
  }

  /** The form's rows: one per role, in order, from whatever was stored. */
  function rows(value) {
    var given = Array.isArray(value) ? value.filter(isRecord) : [];
    return ROLES.map(function (r) {
      return row(r.id, given.filter(function (v) { return v.role === r.id; })[0]);
    });
  }

  function isNamed(r) {
    return r.who !== '' || r.cares !== '';
  }

  /** The rows that name someone or something. */
  function named(value) {
    return rows(value).filter(isNamed);
  }

  /** One field of one role's row changed; an unknown field leaves the rows as they were. */
  function change(value, role, field, newText) {
    return rows(value).map(function (r) {
      if (r.role === role && FIELDS.indexOf(field) !== -1) r[field] = text(newText, field === 'who' ? MAX_WHO : MAX_CARES);
      return r;
    });
  }

  /** What the draft stores: the named rows only when there are some. */
  function metaFields(meta) {
    var list = named(isRecord(meta) ? meta.readers : null);
    return list.length ? { readers: list } : {};
  }

  function words(s) {
    return String(s || '').toLowerCase().match(/[a-zÀ-ɏ]+/g) || [];
  }

  /** The beginnings of a row's own words worth looking for: "elevation" looks for "elevat…". */
  function stems(r) {
    return words(r.who + ' ' + r.cares).filter(function (w) {
      return w.length >= 4 && STOP.indexOf(w) === -1;
    }).map(function (w) { return w.slice(0, Math.max(4, w.length - 3)); });
  }

  /** The named rows the draft says nothing to: none of their words appear in its paragraphs. */
  function unaddressed(value, paragraphs) {
    var seen = [];
    (paragraphs || []).forEach(function (p) { seen = seen.concat(words(p.text)); });
    return named(value).filter(function (r) {
      var look = stems(r);
      return look.length > 0 && !look.some(function (s) {
        return seen.some(function (w) { return w.indexOf(s) === 0; });
      });
    });
  }

  /** "Nothing in this draft for Can block: Planning officer (street elevation)". */
  function missedText(r) {
    var who = r.who && r.cares ? r.who + ' (' + r.cares + ')' : r.who || r.cares;
    return 'Nothing in this draft for ' + roleOf(r.role).label + ': ' + who;
  }

  /** Who the persona reader reads as: "Planning officer (can block; cares about street elevation)". */
  function personaLabel(r) {
    var role = roleOf(r.role).label;
    var cares = r.cares ? 'cares about ' + r.cares : '';
    if (!r.who) return role + ' (' + cares + ')';
    return r.who + ' (' + [role.toLowerCase(), cares].filter(Boolean).join('; ') + ')';
  }

  /** The brief as the persona reader takes it, reading as this row's reader; the brief is left as it was. */
  function asBrief(brief, r) {
    var out = Object.assign({}, brief);
    out.audienceLabel = personaLabel(r);
    out.awarenessLabel = '';
    return out;
  }

  var WriteOnReaders = {
    ROLES: ROLES,
    MAX_WHO: MAX_WHO,
    MAX_CARES: MAX_CARES,
    rows: rows,
    named: named,
    change: change,
    metaFields: metaFields,
    unaddressed: unaddressed,
    missedText: missedText,
    personaLabel: personaLabel,
    asBrief: asBrief
  };

  root.WriteOnReaders = WriteOnReaders;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReaders;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
