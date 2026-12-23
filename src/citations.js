/*
 * Write_On Citations
 * A citation in a draft (review of 23 December 2026, EN-04 C; docs/adr/0055): Pandoc's syntax,
 * kept in the paragraph's text as notes are. [@key], [@key, p. 12], [see @a; @b] and [-@key] (the
 * author left out) are citations wherever they are written; @key in running text is one only when
 * the draft has a reference with that key, so an @name in a post stays a name. Here: reading a
 * line into its words and citations, writing a citation back, and a citation as natbib's LaTeX.
 * What a citation shows ((Author, year)) is src/references.js. Nothing here touches the page.
 */
(function (root) {
  'use strict';

  // A key: a letter, digit or _, then those and Pandoc's inner punctuation, which never ends it.
  var KEY = '[A-Za-z0-9_](?:[A-Za-z0-9_]|[:.#$%&+?<>~/-](?=[A-Za-z0-9_]))*';
  var BARE = new RegExp('@(' + KEY + ')', 'y');
  var ITEM = new RegExp('^(?:([^@]*\\s)|)(-?)@(' + KEY + ')([^@]*)$');
  var LOCATOR = /^ \[([^\][@*`$\n]+)\](?![({])/;
  var NOT_INSIDE = /[[*`$\n]/;

  function item(text) {
    var m = ITEM.exec(text.trim());
    if (!m) return null;
    return { key: m[3], prefix: (m[1] || '').trim(), locator: m[4].replace(/^\s*,?\s*/, '').trim(), noAuthor: m[2] === '-' };
  }

  /** The bracketed citation that opens at i, or null: a note's or a link's bracket is not one. */
  function readBracket(str, i) {
    var close = str.indexOf(']', i);
    if (close === -1 || str[i - 1] === '^' || /[({]/.test(str[close + 1] || '')) return null;
    var inner = str.slice(i + 1, close);
    if (NOT_INSIDE.test(inner)) return null;
    var items = inner.split(';').map(item);
    if (items.indexOf(null) !== -1) return null;
    return { kind: 'cite', inText: false, items: items, raw: str.slice(i, close + 1), end: close + 1 };
  }

  /** The @key in running text at i, with a locator in brackets after it, when the draft knows the key. */
  function readBare(str, i, known) {
    if (!known || /[A-Za-z0-9_.]/.test(str[i - 1] || '')) return null;
    BARE.lastIndex = i;
    var m = BARE.exec(str);
    if (!m || !known(m[1])) return null;
    var end = i + m[0].length;
    var loc = LOCATOR.exec(str.slice(end));
    var one = { key: m[1], prefix: '', locator: loc ? loc[1].trim() : '', noAuthor: false };
    end += loc ? loc[0].length : 0;
    return { kind: 'cite', inText: true, items: [one], raw: str.slice(i, end), end: end };
  }

  function readAt(str, i, known) {
    if (str[i] === '[') return readBracket(str, i);
    return str[i] === '@' ? readBare(str, i, known) : null;
  }

  /**
   * A line cut into { kind: 'text', value } and the citations between them ({ kind: 'cite', inText,
   * items: [{ key, prefix, locator, noAuthor }], raw }). `known(key)` says whether the draft has a
   * reference; without it no @key in running text is read. A backslash keeps the next character.
   */
  function split(text, known) {
    var str = String(text == null ? '' : text);
    var out = [];
    var buf = '';
    var i = 0;
    while (i < str.length) {
      var hit = readAt(str, i, known);
      if (hit) {
        if (buf) out.push({ kind: 'text', value: buf });
        buf = '';
        out.push({ kind: 'cite', inText: hit.inText, items: hit.items, raw: hit.raw });
        i = hit.end;
      } else {
        var step = str[i] === '\\' ? 2 : 1;
        buf += str.substr(i, step);
        i += step;
      }
    }
    if (buf) out.push({ kind: 'text', value: buf });
    return out;
  }

  /** The pieces of a line that citations are read in: all of it, less what `atoms` matches (code, equations, links). */
  function pieces(str, atoms) {
    if (!atoms) return [{ text: str, read: true }];
    var out = [];
    var at = 0;
    var re = new RegExp(atoms.source, 'g');
    for (var m = re.exec(str); m; m = re.exec(str)) {
      out.push({ text: str.slice(at, m.index), read: true }, { text: m[0], read: false });
      at = m.index + m[0].length;
    }
    out.push({ text: str.slice(at), read: true });
    return out;
  }

  /**
   * A line with each citation put through `fn` (citation → text). opts.known as for split;
   * opts.atoms, the pattern of what a line keeps whole (core's INLINE_ATOMS), so a citation in code
   * is left as written. A citation replaced by nothing takes the space before it.
   */
  function replace(text, fn, opts) {
    var str = String(text == null ? '' : text);
    var o = opts || {};
    if (str.indexOf('@') === -1) return str;
    var out = '';
    var dropped = false;
    pieces(str, o.atoms).forEach(function (piece) {
      var segs = piece.read ? split(piece.text, o.known) : [{ kind: 'text', value: piece.text }];
      segs.forEach(function (seg) {
        var made = seg.kind === 'cite' ? fn(seg) : seg.value;
        if (seg.kind === 'cite' && !made) {
          out = out.replace(/[ \t]+$/, '');
          dropped = true;
        }
        out += made;
      });
    });
    return dropped ? out.trim() : out;
  }

  /** The keys a line cites, in order, each as often as it is cited. */
  function keys(text, opts) {
    var out = [];
    replace(text, function (cite) {
      cite.items.forEach(function (it) { out.push(it.key); });
      return cite.raw;
    }, opts);
    return out;
  }

  /** A citation as Pandoc's syntax. */
  function write(cite) {
    var one = cite.items[0];
    if (cite.inText) return '@' + one.key + (one.locator ? ' [' + one.locator + ']' : '');
    return '[' + cite.items.map(function (it) {
      return (it.prefix ? it.prefix + ' ' : '') + (it.noAuthor ? '-' : '') + '@' + it.key + (it.locator ? ', ' + it.locator : '');
    }).join('; ') + ']';
  }

  /** What was typed as a key, as a key: the characters a key may hold, no punctuation at its end. */
  function cleanKey(text) {
    return String(text == null ? '' : text).replace(/[^A-Za-z0-9_:.#$%&+?<>~/-]/g, '').replace(/^[^A-Za-z0-9_]+|[^A-Za-z0-9_]+$/g, '');
  }

  /** What was typed as a locator or a prefix, as one: a citation's own marks taken out. */
  function cleanWords(text) {
    return String(text == null ? '' : text).replace(/[[\];@*`$]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** A bracketed citation of one key, or null when there is no key. */
  function make(key, locator) {
    var k = cleanKey(key);
    if (!k) return null;
    return { kind: 'cite', inText: false, items: [{ key: k, prefix: '', locator: cleanWords(locator), noAuthor: false }] };
  }

  function isPlain(it) {
    return !it.prefix && !it.locator && !it.noAuthor;
  }

  function optional(text, escape) {
    return '[' + escape(text) + ']';
  }

  function latexOne(it, command, escape) {
    var args = it.prefix ? optional(it.prefix, escape) + optional(it.locator, escape) : it.locator ? optional(it.locator, escape) : '';
    return '\\' + command + args + '{' + it.key + '}';
  }

  /** Several keys, some with words of their own: natbib's \citetext round each one's \citealp or \citeyear. */
  function latexMixed(items, escape) {
    return '\\citetext{' + items.map(function (it) {
      return (it.prefix ? escape(it.prefix) + ' ' : '') + '\\' + (it.noAuthor ? 'citeyear' : 'citealp') + '{' + it.key + '}' +
        (it.locator ? ', ' + escape(it.locator) : '');
    }).join('; ') + '}';
  }

  /** A citation as natbib's LaTeX: \citet in running text, \citep in brackets, \citeyearpar without the author. */
  function latex(cite, escape) {
    var items = cite.items;
    if (cite.inText) return latexOne(items[0], 'citet', escape);
    if (items.length === 1) return latexOne(items[0], items[0].noAuthor ? 'citeyearpar' : 'citep', escape);
    if (items.every(isPlain)) return '\\citep{' + items.map(function (it) { return it.key; }).join(',') + '}';
    return latexMixed(items, escape);
  }

  var WriteOnCitations = {
    split: split,
    replace: replace,
    keys: keys,
    write: write,
    make: make,
    cleanKey: cleanKey,
    cleanWords: cleanWords,
    latex: latex
  };

  root.WriteOnCitations = WriteOnCitations;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCitations;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
