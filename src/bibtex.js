/*
 * Write_On BibTeX
 * A draft's references (docs/adr/0055) are BibTeX, kept as the writer gave it. Here it is read:
 * each entry's type, key and fields, its authors and editors as names, the LaTeX in a field as the
 * words it sets. Text between entries is a comment, as in BibTeX. An entry that can't be read is
 * not dropped: it is listed with its text, its line and why, and the reading goes on at the next
 * entry. The text itself is never changed here. Pure.
 */
(function (root) {
  'use strict';

  var MONTHS = {
    jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
    jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December'
  };
  var CLOSERS = { '{': '}', '(': ')' };
  // An accent command and the combining mark it puts on the letter after it.
  var ACCENTS = {
    '"': '\u0308', '\'': '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307',
    c: '\u0327', v: '\u030C', u: '\u0306', H: '\u030B', k: '\u0328', r: '\u030A'
  };
  var LETTERS = { ss: '\u00df', o: '\u00f8', O: '\u00d8', ae: '\u00e6', AE: '\u00c6', aa: '\u00e5', AA: '\u00c5', l: '\u0142', L: '\u0141', i: 'i', j: 'j' };
  var SKIPPED = { comment: true, preamble: true };

  /* LaTeX in a value ----------------------------------------------------------------------- */

  function accented(all, mark, a, word, b, c) {
    return ((a || b || c) + ACCENTS[mark || word]).normalize('NFC');
  }

  function letter(all, name) {
    return Object.prototype.hasOwnProperty.call(LETTERS, name) ? LETTERS[name] : all;
  }

  /** A field's value as the words LaTeX would set: accents, the usual symbols, commands and braces taken off. */
  function words(value) {
    return String(value)
      .replace(/\\([a-zA-Z]+)(?:\{\}|\s+|(?![a-zA-Z]))/g, letter)
      .replace(/\\(["'`^~=.])\s*\{?([A-Za-z])\}?|\\([cvuHkr])(?:\{([A-Za-z])\}|\s+([A-Za-z]))/g, accented)
      .replace(/\\([&%$#_{}])/g, '$1')
      .replace(/\\[a-zA-Z]+\*?\s*(?=\{)/g, '')
      .replace(/\\([a-zA-Z]+)/g, '$1')
      .replace(/\\(.)/g, '$1')
      .replace(/---/g, '\u2014').replace(/--/g, '\u2013')
      .replace(/[{}]/g, '').replace(/~/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Names ---------------------------------------------------------------------------------- */

  /** A value cut at each top-level match of `at` (outside braces). */
  function cut(value, at) {
    var out = [];
    var depth = 0;
    var start = 0;
    for (var i = 0; i < value.length; i += 1) {
      if (value[i] === '{') depth += 1;
      else if (value[i] === '}') depth -= 1;
      var m = depth === 0 ? at.exec(value.slice(i)) : null;
      if (m) {
        out.push(value.slice(start, i));
        start = i + m[0].length;
        i = start - 1;
      }
    }
    out.push(value.slice(start));
    return out;
  }

  /** "First von Last": the last word is the family name, with the lower-case words before it. */
  function fromWords(parts) {
    var at = parts.length - 1;
    while (at > 1 && /^[a-z]/.test(parts[at - 1])) at -= 1;
    return { family: words(parts.slice(at).join(' ')), given: words(parts.slice(0, at).join(' ')) };
  }

  function name(raw) {
    var text = raw.trim();
    if (text === 'others') return { others: true };
    if (/^\{[^{}]*\}$/.test(text)) return { family: words(text), given: '' };
    var byComma = cut(text, /^,/);
    if (byComma.length > 1) return { family: words(byComma[0]), given: words(byComma[byComma.length - 1]) };
    return fromWords(cut(text, /^\s+/).filter(Boolean));
  }

  /** An author or editor field as names: [{ family, given }], an "and others" as { others: true }. */
  function names(raw) {
    if (!raw || !raw.trim()) return [];
    return cut(raw, /^\s+and\s+/).map(name);
  }

  /* Reading an entry ----------------------------------------------------------------------- */

  /** The index of the character that closes the bracket at `open`, or -1. */
  function closing(text, open) {
    var close = CLOSERS[text[open]];
    var depth = 0;
    for (var i = open; i < text.length; i += 1) {
      if (text[i] === '\\') i += 1;
      else if (text[i] === text[open] || text[i] === '{') depth += 1;
      else if ((text[i] === close || text[i] === '}') && --depth === 0) return i;
    }
    return -1;
  }

  /** The end of a quoted value that opens at i (braces inside it pair up), or -1. */
  function quoteEnd(body, i) {
    var depth = 0;
    for (var j = i + 1; j < body.length; j += 1) {
      if (body[j] === '\\') j += 1;
      else if (body[j] === '{') depth += 1;
      else if (body[j] === '}') depth -= 1;
      else if (body[j] === '"' && depth === 0) return j;
    }
    return -1;
  }

  /** One piece of a value at i: braced, quoted, or a number or @string name: { text, end }, or null. */
  function valuePiece(body, i, strings) {
    if (body[i] === '{') {
      var close = closing(body, i);
      return close === -1 ? null : { text: body.slice(i + 1, close), end: close + 1 };
    }
    if (body[i] === '"') {
      var end = quoteEnd(body, i);
      return end === -1 ? null : { text: body.slice(i + 1, end), end: end + 1 };
    }
    var word = /^[A-Za-z0-9_.:+-]+/.exec(body.slice(i));
    if (!word) return null;
    var key = word[0].toLowerCase();
    var known = Object.prototype.hasOwnProperty.call(strings, key) ? strings[key] : MONTHS[key];
    return { text: known === undefined ? word[0] : known, end: i + word[0].length };
  }

  /** A field's value at i, its pieces joined across #: { text, end }, or null. */
  function readValue(body, i, strings) {
    var text = '';
    var at = i;
    for (;;) {
      var piece = valuePiece(body, at, strings);
      if (!piece) return null;
      text += piece.text;
      var more = /^\s*#\s*/.exec(body.slice(piece.end));
      if (!more) return { text: text, end: piece.end };
      at = piece.end + more[0].length;
    }
  }

  /** The fields of an entry's body after its key: { name: raw value }, or null when one can't be read. */
  function readFields(body, strings) {
    var fields = {};
    var i = 0;
    for (;;) {
      i += /^[\s,]*/.exec(body.slice(i))[0].length;
      if (i >= body.length) return fields;
      var head = /^([A-Za-z][\w-]*)\s*=\s*/.exec(body.slice(i));
      var value = head ? readValue(body, i + head[0].length, strings) : null;
      if (!value) return null;
      var field = head[1].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(fields, field)) fields[field] = value.text;
      i = value.end;
    }
  }

  /** Why an entry's key can't be used, or ''. */
  function keyFault(key, seen) {
    if (!key) return 'it has no key';
    if (/\s/.test(key)) return 'its key has a space in it';
    return seen[key] ? 'its key is used by an earlier entry' : '';
  }

  /** An entry from its type and body: { entry } or { reason }. */
  function readEntry(type, body, strings, seen) {
    var comma = body.indexOf(',');
    var key = (comma === -1 ? body : body.slice(0, comma)).trim();
    var fault = keyFault(key, seen);
    if (fault) return { reason: fault };
    var raw = readFields(comma === -1 ? '' : body.slice(comma + 1), strings);
    if (!raw) return { reason: 'a field has no value' };
    var fields = {};
    Object.keys(raw).forEach(function (field) { fields[field] = words(raw[field]); });
    return { entry: { key: key, type: type, fields: fields, authors: names(raw.author), editors: names(raw.editor) } };
  }

  /** Where the entry that opens at `at` stops when it never closes: the next line that starts an entry, or the end. */
  function nextEntry(text, at) {
    var next = /\n[ \t]*@/.exec(text.slice(at + 1));
    return next ? at + 1 + next.index : text.length;
  }

  function lineOf(text, at) {
    return text.slice(0, at).split('\n').length;
  }

  /** What was read into `read` from the entry at `at` (its type and opening bracket in `head`); the index reading goes on from. */
  function take(text, at, head, read, strings, seen) {
    var open = at + head[0].length - 1;
    var close = head[2] ? closing(text, open) : -1;
    var end = close === -1 ? nextEntry(text, at) : close + 1;
    var type = head[1].toLowerCase();
    var unread = function (reason) { read.unread.push({ raw: text.slice(at, end).trim(), line: lineOf(text, at), reason: reason }); };
    if (close === -1) {
      unread('it is never closed');
    } else if (type === 'string') {
      Object.assign(strings, lowerKeys(readFields(text.slice(open + 1, close), strings) || {}));
    } else if (!SKIPPED[type]) {
      var got = readEntry(type, text.slice(open + 1, close), strings, seen);
      if (got.entry) {
        seen[got.entry.key] = true;
        read.entries.push(got.entry);
      } else {
        unread(got.reason);
      }
    }
    return end;
  }

  function lowerKeys(fields) {
    var out = {};
    Object.keys(fields).forEach(function (k) { out[k.toLowerCase()] = fields[k]; });
    return out;
  }

  /**
   * BibTeX read: { entries: [{ key, type, fields, authors, editors }], unread: [{ raw, line, reason }] }.
   * An entry starts at an @ that begins a line or follows a closed entry; other text is passed over.
   */
  function parse(source) {
    var text = String(source == null ? '' : source).replace(/\r\n/g, '\n');
    var read = { entries: [], unread: [] };
    var strings = {};
    var seen = {};
    var start = /(^|\n)[ \t]*@/g;
    for (var m = start.exec(text); m; m = start.exec(text)) {
      var at = m.index + m[0].length - 1;
      var head = /^@([A-Za-z]+)\s*([{(])?/.exec(text.slice(at));
      if (head) start.lastIndex = Math.max(take(text, at, head, read, strings, seen) - 1, start.lastIndex);
    }
    return read;
  }

  var WriteOnBibtex = { parse: parse, names: names, words: words };

  root.WriteOnBibtex = WriteOnBibtex;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBibtex;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
