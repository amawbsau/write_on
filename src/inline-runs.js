/*
 * Write_On inline runs
 * A line's inline Markdown read as runs: words, bold, italic, both, code, equations, images,
 * links and struck words, emphasis nested as CommonMark nests it (src/emphasis.js) unless the
 * app's older flat reading leaves fewer marks showing. Moved out of core.js so words.js can take
 * Markdown off a line without core (stream #187, plainText). Pure.
 */
(function (root) {
  'use strict';

  var Links = sibling('WriteOnLinks', './links.js');
  var Emphasis = sibling('WriteOnEmphasis', './emphasis.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  // CriticMarkup's substitution, {~~old~>new~~}: the app's ghost marks with ~> between them. It is plain
  // typed text (ADR 0008): read as a ghost, or its tildes as struck words, the words would be lost to
  // every export unseen. It ends at the first ~~}, as a ghost does.
  var SUBSTITUTION = '\\{~~(?:(?!~~\\}|~>)[\\s\\S])*~>(?:(?!~~\\})[\\s\\S])*~~\\}';
  var SUBSTITUTION_HERE = new RegExp(SUBSTITUTION, 'y');

  /** Where the substitution that starts at i ends, or -1 when none does. */
  function substitutionEnd(str, i) {
    SUBSTITUTION_HERE.lastIndex = i;
    return SUBSTITUTION_HERE.test(str) ? SUBSTITUTION_HERE.lastIndex : -1;
  }

  function createInlineRunRegex() {
    return new RegExp('(' + SUBSTITUTION + '|' + RUNS.source + ')', 'g');
  }

  var RUNS = /(?:`[^`]+`|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|(?<!\{)~~[^~\n]+~~(?!\})|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*|(?<!\w)__[^_]+__(?!\w)|(?<!\w)_[^_\n]+_(?!\w))/;

  // The marks a run of marked words opens and closes with, and the delimiter each gives; the first
  // whose opening and closing marks the token has wins. Links, images and equations have none.
  var DELIMITERS = [
    ['`', '`', '`'], ['$$', '$$', ''], ['$', '$', ''], ['![', '', ''], ['[', '', ''], ['~~', '~~', '~~'],
    ['***', '***', '***'], ['**', '**', '**'], ['__', '__', '__'], ['*', '*', '*'], ['_', '_', '_']
  ];

  /** The delimiter around a run of marked words: `, ~~, ***, **, __, * or _, or '' for none. */
  function getInlineRunDelimiter(token) {
    var str = String(token || '');
    var found = DELIMITERS.find(function (d) { return str && str.startsWith(d[0]) && str.endsWith(d[1]); });
    return found ? found[2] : '';
  }

  var STRUCK = new RegExp(SUBSTITUTION + '|(?<!\\{)~~([^~\\n]+)~~(?!\\})', 'g'); // group 1: the struck words

  /** Push a run, cut at its struck words (slice M2) and its links, each piece keeping the run's bold or italic. */
  function pushLinkedRuns(runs, run) {
    var at = 0;
    var str = run.text;
    STRUCK.lastIndex = 0;
    for (var m = STRUCK.exec(str); m; m = STRUCK.exec(str)) {
      if (m[1] === undefined) continue; // a substitution stays with the words round it
      if (m.index > at) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at, m.index) }));
      pushLinkParts(runs, Object.assign({}, run, { text: m[1], strike: true }));
      at = STRUCK.lastIndex;
    }
    if (at < str.length) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at) }));
  }

  /** Push a run cut at its links: each link a run of its own words with link and href. */
  function pushLinkParts(runs, run) {
    Links.split(run.text).forEach(function (part) {
      var piece = Object.assign({}, run, { text: part.text });
      if (part.href) {
        piece.link = true;
        piece.href = part.href;
      }
      runs.push(piece);
    });
  }

  // What is read whole inside a line: a backslash escape, code (any number of backticks), equations,
  // images, links (and <address> links) and struck words. Bold and italic around them are paired by
  // src/emphasis.js. Group 1 is a code span's backticks.
  var ATOMS = /\\\n|\\[!-/:-@[-`{-~]|(?<!`)(`+)(?!`)(?:[^`\n]|[^`\n][^\n]*?[^`\n])\1(?!`)|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|<(?:https?:\/\/|mailto:)[^\s<>]+>|(?<!\{)~~[^~\n]+~~(?!\})/;
  var INLINE_ATOMS = new RegExp(SUBSTITUTION + '|' + ATOMS.source);

  /** A substitution, code, equation or image token as its run, or null for any other token. */
  function atomRun(token) {
    if (token.startsWith('{~~')) return { text: token };
    if (token[0] === '`') return codeRun(token);
    if (token.startsWith('$$')) return { text: token.slice(2, -2), math: true, display: true };
    if (token[0] === '$') return { text: token.slice(1, -1), math: true, display: false };
    return token.startsWith('![') ? imageRun(token) : null;
  }

  /** A code span's run: inside its fences, one space taken off each side when both have one (CommonMark). */
  function codeRun(token) {
    var n = /^`+/.exec(token)[0].length;
    var inner = token.slice(n, -n);
    var padded = /^ [\s\S]* $/.test(inner) && inner.trim() !== '';
    return { text: padded ? inner.slice(1, -1) : inner, code: true };
  }

  function imageRun(token) {
    var imgM = token.match(/^!\[([^\]\n]*)\]\(([^)\n]+)\)$/);
    return imgM ? { text: imgM[1], image: true, alt: imgM[1], src: imgM[2].trim() } : { text: token };
  }

  /** A link's words as runs { text, bold, italic, strike, code }, each with the formats it has inside the link. */
  function linkRuns(link) {
    return parseInlineRuns(link.text).map(function (r) {
      return Object.assign({}, r, { text: r.image ? r.alt : r.text });
    });
  }

  /** The run with the bold and italic of the emphasis around it added. */
  function withEmphasis(run, style) {
    if (style.bold) run.bold = true;
    if (style.italic) run.italic = true;
    return run;
  }

  /** Push an atom's runs: a link or struck words take the emphasis around them; code, equations and images keep their own look. */
  function pushAtomRuns(runs, token, style) {
    var own = atomRun(token);
    if (own) {
      runs.push(token[0] === '{' ? withEmphasis(own, style) : own);
    } else if (token === '\\\n') {
      runs.push(withEmphasis({ text: '\n', hardBreak: true }, style));
    } else if (token[0] === '\\') {
      runs.push(withEmphasis({ text: token[1], escaped: true }, style));
    } else if (token[0] === '<') {
      var address = token.slice(1, -1);
      runs.push(withEmphasis({ text: address, link: true, href: address }, style));
    } else if (token.startsWith('[')) {
      pushLinkedRuns(runs, withEmphasis({ text: token }, style));
    } else {
      parseInlineRuns(token.slice(2, -2)).forEach(function (r) {
        runs.push(withEmphasis(Object.assign(r, { strike: true }), style));
      });
    }
  }

  /** The line read as CommonMark reads it, bold and italic nested, and whether it doubles them. */
  function parseNestedRuns(str) {
    var runs = [];
    var reading = Emphasis.read(str, INLINE_ATOMS);
    reading.pieces.forEach(function (p) {
      if (p.atom !== undefined) {
        pushAtomRuns(runs, p.atom, p);
      } else {
        runs.push(withEmphasis({ text: p.text }, p));
      }
    });
    return { runs: runs, doubled: reading.doubled };
  }

  /**
   * The line's runs: words, bold, italic, both, code, equations, images, links and struck words.
   * Read as CommonMark nests emphasis, except where the editor's own writing shows: the reading the
   * app always made is kept when it leaves fewer * and _ showing (a space inside the marks,
   * `**very **words`, or runs side by side, `*a**b*`), or no more of them where CommonMark's would
   * put bold inside bold (a word un-bolded in a bold phrase, `**very **bold** phrase**`). So files
   * already written look as they did.
   */
  function parseInlineRuns(text) {
    return readInline(String(text == null ? '' : text)).runs;
  }

  /** The line's runs, and whether they are the app's old reading (flat) rather than CommonMark's. */
  function readInline(str) {
    var nested = parseNestedRuns(str);
    var stray = Emphasis.strayMarks(nested.runs);
    if (stray === 0 && !nested.doubled) return { runs: nested.runs, flat: false };
    var flat = parseFlatRuns(str);
    var flatStray = Emphasis.strayMarks(flat);
    var useFlat = flatStray < stray || (nested.doubled && flatStray === stray);
    return useFlat ? { runs: flat, flat: true } : { runs: nested.runs, flat: false };
  }

  /** The line as the app always read it: one run of marks at a time, leftmost first, none inside another. */
  function parseFlatRuns(str) {
    var runs = [];
    var pattern = createInlineRunRegex();
    var lastIdx = 0;
    var match;

    while ((match = pattern.exec(str)) !== null) {
      if (match.index > lastIdx) {
        runs.push({ text: str.slice(lastIdx, match.index) });
      }
      var token = match[0];
      var own = atomRun(token);
      if (own) {
        runs.push(own);
      } else if (token.startsWith('[')) {
        pushLinkedRuns(runs, { text: token });
      } else if (token.startsWith('~~')) {
        parseInlineRuns(token.slice(2, -2)).forEach(function (r) { runs.push(Object.assign(r, { strike: true })); });
      } else {
        pushLinkedRuns(runs, emphasisRun(token));
      }
      lastIdx = pattern.lastIndex;
    }

    if (lastIdx < str.length) {
      runs.push({ text: str.slice(lastIdx) });
    }
    return runs.reduce(splitBreaks, []);
  }

  /** A run of words cut at its hard line breaks (slice M4), each break a run of its own; others as they are. */
  function splitBreaks(out, run) {
    if (run.code || run.math || run.image || run.link || String(run.text).indexOf('\\\n') === -1) {
      out.push(run);
      return out;
    }
    run.text.split('\\\n').forEach(function (part, k) {
      if (k > 0) out.push(Object.assign({}, run, { text: '\n', hardBreak: true }));
      if (part) out.push(Object.assign({}, run, { text: part }));
    });
    return out;
  }

  /** A run of marked words, ***both***, **bold** or __bold__, *italic* or _italic_, as its run. */
  function emphasisRun(token) {
    var d = getInlineRunDelimiter(token);
    var inner = token.slice(d.length, token.length - d.length);
    if (d === '***') return { text: inner, bold: true, italic: true };
    if (d.length === 2) return { text: inner, bold: true };
    return { text: inner, italic: true };
  }

  var WriteOnInlineRuns = {
    INLINE_ATOMS: INLINE_ATOMS,
    substitutionEnd: substitutionEnd,
    createInlineRunRegex: createInlineRunRegex,
    getInlineRunDelimiter: getInlineRunDelimiter,
    parseInlineRuns: parseInlineRuns,
    linkRuns: linkRuns,
    readInline: readInline
  };

  root.WriteOnInlineRuns = WriteOnInlineRuns;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnInlineRuns;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
