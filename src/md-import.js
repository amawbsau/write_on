/*
 * Write_On Markdown import (slice M3, issue #21)
 * Markdown from elsewhere that the working .md writes its own way, rewritten as it is opened or
 * pasted. Footnotes ([^1] referring to a "[^1]: text" line) become side notes, ^[text], as the app
 * keeps them (ADR 0008); reference links ([words][ref], [ref][] and [ref], with "[ref]: address")
 * become ordinary [words](address) links. Definitions go, used or not, as CommonMark shows none.
 * Code, fenced or inline, is left as it is. Pure: text in, text out.
 */
(function (root) {
  'use strict';

  var FENCE = /^ {0,3}(`{3,}|~{3,})/;
  var FOOTNOTE_DEF = /^ {0,3}\[\^([^\]\n]+)\]:[ \t]*(.*)$/;
  // [? source]: tbd is a note to develop and what follows it (ADR 0097), not a link's address.
  var LINK_DEF = /^ {0,3}\[(?![?=]\s)([^\]^\n][^\]\n]*)\]:[ \t]*(<[^>\n]*>|\S+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/;
  var CONTINUED = /^(?: {4}|\t)/;
  var CODE_SPAN = /(`+)[\s\S]*?\1/g;
  var FOOTNOTE_REF = /\[\^([^\]\n]+)\]/g;
  var LINK_REF = /(\]|\^)?\[([^\]\n]+)\](?:\[([^\]\n]*)\])?(?![[({:])/g;

  /** A label as CommonMark matches it: case and runs of space ignored. */
  function key(label) {
    return String(label).trim().replace(/\s+/g, ' ').toLowerCase();
  }

  /** An address as a link in the working .md can hold it: no angle brackets, spaces or parentheses. */
  function address(raw) {
    return raw.replace(/^<|>$/g, '').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  }

  /** Whether each line is inside fenced code (its fences included). */
  function codeLines(lines) {
    var open = null;
    return lines.map(function (line) {
      var m = FENCE.exec(line);
      if (open) {
        if (m && m[1][0] === open[0] && m[1].length >= open.length && line.trim() === m[1]) open = null;
        return true;
      }
      if (m) open = m[1];
      return Boolean(m);
    });
  }

  /** A footnote's text: its first line and the indented lines (and blank lines between them) that follow. */
  function footnoteAt(lines, i, inCode) {
    var parts = [FOOTNOTE_DEF.exec(lines[i])[2].trim()];
    var end = i + 1;
    for (var j = i + 1; j < lines.length && !inCode[j]; j += 1) {
      if (CONTINUED.test(lines[j])) {
        parts.push(lines[j].trim());
        end = j + 1;
      } else if (lines[j].trim() !== '') {
        break;
      }
    }
    return { text: parts.filter(Boolean).join(' '), end: end };
  }

  /** The definitions outside code, and the lines left once they are taken out. */
  function collect(lines) {
    var inCode = codeLines(lines);
    var out = { notes: {}, links: {}, kept: [], keptCode: [] };
    for (var i = 0; i < lines.length; i += 1) {
      var link = inCode[i] ? null : LINK_DEF.exec(lines[i]);
      if (!inCode[i] && FOOTNOTE_DEF.test(lines[i])) {
        var note = footnoteAt(lines, i, inCode);
        out.notes[key(FOOTNOTE_DEF.exec(lines[i])[1])] = note.text;
        i = note.end - 1;
      } else if (link) {
        out.links[key(link[1])] = address(link[2]);
      } else {
        out.kept.push(lines[i]);
        out.keptCode.push(inCode[i]);
      }
    }
    return out;
  }

  /** A line's text outside code spans, rewritten by `fn`; code spans kept as they are. */
  function outsideCode(line, fn) {
    var out = '';
    var at = 0;
    CODE_SPAN.lastIndex = 0;
    for (var m = CODE_SPAN.exec(line); m; m = CODE_SPAN.exec(line)) {
      out += fn(line.slice(at, m.index)) + m[0];
      at = CODE_SPAN.lastIndex;
    }
    return out + fn(line.slice(at));
  }

  function rewrite(text, defs) {
    var noted = text.replace(FOOTNOTE_REF, function (whole, label) {
      var note = defs.notes[key(label)];
      return note === undefined ? whole : '^[' + note + ']';
    });
    return noted.replace(LINK_REF, function (whole, before, words, label) {
      var href = defs.links[key(label || words)];
      if (before || href === undefined) return whole;
      return '[' + words + '](' + href + ')';
    });
  }

  /** The Markdown with its footnotes as side notes and its reference links as ordinary links. */
  function resolveReferences(md) {
    var text = String(md == null ? '' : md);
    if (text.indexOf('[') === -1) return text;
    var defs = collect(text.split('\n'));
    if (!Object.keys(defs.notes).length && !Object.keys(defs.links).length) return text; // nothing refers to anything
    return defs.kept
      .map(function (line, i) {
        return defs.keptCode[i] ? line : outsideCode(line, function (part) { return rewrite(part, defs); });
      })
      .join('\n');
  }

  var WriteOnMdImport = { resolveReferences: resolveReferences };

  root.WriteOnMdImport = WriteOnMdImport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMdImport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
