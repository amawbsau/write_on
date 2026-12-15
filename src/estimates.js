/*
 * Write_On Estimates
 * The estimate pad (issue #147, slice TS2, option N6; after Enrico Fermi's estimates and Douglas
 * Hubbard, How to Measure Anything): a rough estimate built from parts, written in the draft as a
 * fenced ```estimate block so it exports as text, one part per line:
 *
 *   Housing associations in Wales: 30 to 40 · NHF list
 *   × share we could win: 5% to 15%
 *
 * Each part has a low and a high figure and where it came from. The app multiplies (or divides)
 * through, shows the range and names the part the answer is most sensitive to: the one whose high
 * is the most times its low, so the one to find out about first. Pure; nothing is stored.
 */
(function (root) {
  'use strict';

  var LANG = 'estimate';
  var TEMPLATE = [
    'People who might buy: 30 to 40 · where this came from',
    '× times a year each: 1 to 3 · source',
    '× share you could win: 5% to 15% · source',
    '× fee: £8k to £20k · source'
  ].join('\n');

  var OP = /^(?:([×*÷/])\s*|([xX])\s+)/;
  var NUMBER = /^([£$€]?)\s*(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(?:(k|m|bn|%)(?![a-z0-9²³]))?/i;
  var BETWEEN = /^\s*(?:to|-|–|—)\s*/i;
  var SCALE = { k: 1e3, m: 1e6, bn: 1e9, '%': 0.01 };

  function figure(s) {
    var m = NUMBER.exec(s);
    if (!m) return null;
    var suffix = (m[3] || '').toLowerCase();
    var value = Number(m[2].replace(/,/g, '')) * (SCALE[suffix] || 1);
    return { value: value, unit: m[1] || (suffix === '%' ? '%' : ''), rest: s.slice(m[0].length) };
  }

  /** The words after the range: its source, without the separator or brackets around it. */
  function sourceOf(rest) {
    return rest.trim().replace(/^[·;,—–(-]\s*/, '').replace(/\)\s*$/, '').trim();
  }

  function opOf(line) {
    var m = OP.exec(line);
    if (!m) return { op: '×', rest: line };
    var sign = m[1] || m[2];
    return { op: sign === '÷' || sign === '/' ? '÷' : '×', rest: line.slice(m[0].length) };
  }

  /** One line as a part, or null when it isn't "label: low to high · source". */
  function part(line) {
    var o = opOf(line);
    var colon = o.rest.indexOf(':');
    if (colon < 1) return null;
    var low = figure(o.rest.slice(colon + 1).trim());
    if (!low) return null;
    var between = BETWEEN.exec(low.rest);
    var high = between ? figure(low.rest.slice(between[0].length)) : null;
    var top = high || low;
    return {
      label: o.rest.slice(0, colon).trim(), op: o.op,
      low: Math.min(low.value, top.value), high: Math.max(low.value, top.value),
      unit: low.unit || top.unit, source: sourceOf(top.rest)
    };
  }

  function spread(p) {
    return p.low > 0 ? p.high / p.low : Infinity;
  }

  /** The part with the widest spread; on a tie, the later one. '' when there is only one part. */
  function widestOf(parts) {
    if (parts.length < 2) return '';
    var best = parts[0];
    parts.forEach(function (p) {
      if (spread(p) >= spread(best) * (1 - 1e-9)) best = p;
    });
    return spread(best) > 1 ? best.label : '';
  }

  function through(parts, side) {
    return parts.reduce(function (acc, p, i) {
      if (i === 0) return p[side];
      if (p.op === '÷') return acc / p[side === 'low' ? 'high' : 'low'];
      return acc * p[side];
    }, 0);
  }

  function moneyUnit(parts) {
    var money = parts.filter(function (p) { return /[£$€]/.test(p.unit); })[0];
    return money ? money.unit : '';
  }

  /** A pad's text read: its parts, the lines it couldn't read, the range, its unit and widest part. */
  function read(text) {
    var parts = [];
    var errors = [];
    String(text || '').split('\n').forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || line.charAt(0) === '=') return;
      var p = part(line);
      if (p) parts.push(p);
      else errors.push({ line: i + 1, text: line });
    });
    return {
      parts: parts, errors: errors,
      low: through(parts, 'low'), high: through(parts, 'high'), unit: moneyUnit(parts),
      widest: widestOf(parts),
      unsourced: parts.filter(function (p) { return !p.source; }).map(function (p) { return p.label; })
    };
  }

  var SIZES = [{ at: 1e9, suffix: 'bn' }, { at: 1e6, suffix: 'm' }, { at: 1e3, suffix: 'k' }];

  /** A figure to two significant figures, in thousands, millions or billions where it is that big. */
  function short(n, unit) {
    var size = SIZES.filter(function (s) { return Math.abs(n) >= s.at; })[0] || { at: 1, suffix: '' };
    return unit + String(Number((n / size.at).toPrecision(2))) + size.suffix;
  }

  /** "£12k to £360k", or '' for a pad with no parts. */
  function rangeText(estimate) {
    if (!estimate.parts.length) return '';
    return short(estimate.low, estimate.unit) + ' to ' + short(estimate.high, estimate.unit);
  }

  /** What the pad asks: lines it can't read, the part to narrow first, and parts with no source. */
  function questions(estimate) {
    var out = estimate.errors.map(function (e) {
      return 'Line ' + e.line + ' isn’t a part yet: write it as “label: low to high · source”.';
    });
    if (estimate.widest) out.push('Widest part: ' + estimate.widest + '. What would narrow it?');
    estimate.unsourced.forEach(function (label) { out.push('Where did this come from: ' + label + '?'); });
    return out;
  }

  /** The draft's ```estimate blocks, each read: [{ blockId, estimate }]. Blocks are { id, type, lang, text }. */
  function pads(blocks) {
    return (blocks || []).filter(function (b) { return b.type === 'code' && b.lang === LANG; })
      .map(function (b) { return { blockId: b.id, estimate: read(b.text) }; });
  }

  var WriteOnEstimates = {
    LANG: LANG,
    TEMPLATE: TEMPLATE,
    read: read,
    rangeText: rangeText,
    questions: questions,
    pads: pads
  };

  root.WriteOnEstimates = WriteOnEstimates;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnEstimates;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
