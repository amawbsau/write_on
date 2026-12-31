/*
 * Write_On inline runs
 * A line's inline Markdown read as runs: words, bold, italic, both, code, equations, images,
 * links, struck words, raised and lowered words (m^2^, H~2~O), and notes to develop and terms
 * ([? find it], [= sill], src/flow-marks.js), emphasis nested as CommonMark
 * nests it (src/emphasis.js) unless the app's older flat reading leaves fewer marks showing. Moved out of core.js so words.js can take
 * Markdown off a line without core (stream #187, plainText). Pure.
 */
(function (root) {
  'use strict';

  var Links = sibling('WriteOnLinks', './links.js');
  var Emphasis = sibling('WriteOnEmphasis', './emphasis.js');
  var FlowMarks = sibling('WriteOnFlowMarks', './flow-marks.js');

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

  // Raised words, ^2^, and lowered ones, ~2~ (ADR 0096), as Pandoc writes them: no space inside, either
  // mark inside only after a backslash, and never stars or underscores alone (^_^ is a face). A ~ beside
  // another is a struck word's, unless those two are a whole ~~. A ^ that begins a side note is the note's.
  var WORDS_INSIDE = /(?:\\\S|[^\s~^\\])+/.source;
  var LOWERED = /(?<!\\|(?<!~)~)~(?!~|[*_]+~)/.source + WORDS_INSIDE + /~(?!~(?!~))/.source;
  var RAISED_OPEN = /(?<!\\)\^(?!\[|[*_]+\^)/.source + WORDS_INSIDE + /\^/.source;
  // Brackets that are something else than a note, even straight after ^: a citation, a link, a margin note, a new thought, a note to develop, a term.
  var OWN_BRACKETS = /\[(?:-?@|[?=]\s+[^\s\]]|(?:\\.|[^\]\\\n[])*\](?:\([^()\s]+\)|\{\.(?:marginnote|newthought)\}))/.source;
  var RAISED = RAISED_OPEN + '(?!(?!' + OWN_BRACKETS + ')' + /\[[^\]\n]*\]/.source + ')';
  var SCRIPT = RAISED + '|' + LOWERED;
  // Struck words with a lowered one among them are left as typed: ~~H~2~O~~.
  var STRUCK_AS_TYPED = /(?<![{~])~~(?!~)/.source + '(?:[^~\\n]|' + LOWERED + ')+' + /~~(?!\})/.source;

  var RAISED_HERE = new RegExp(RAISED_OPEN + '$');
  var OWN_BRACKETS_HERE = new RegExp(OWN_BRACKETS, 'y');

  /** Whether the ^ at i ends raised words, and the brackets after it are its own kind (OWN_BRACKETS): no side note begins there. */
  function endsRaised(str, i) {
    OWN_BRACKETS_HERE.lastIndex = i + 1;
    return OWN_BRACKETS_HERE.test(str) && RAISED_HERE.test(str.slice(0, i + 1));
  }

  /** Text with the marks of its raised and lowered words taken off, for a place that takes marks off by itself. */
  function withoutScripts(text) {
    return String(text).replace(new RegExp(SCRIPT, 'g'), function (token) { return token.slice(1, -1); });
  }

  /** Where the raised and lowered words of a run of bold or italic are: [{ start, end }]. */
  function scriptsIn(text) {
    var at = 0;
    return text.split(SCRIPT_APART).reduce(function (out, part, i) {
      if (i % 2 && scriptOf(part)) out.push({ start: at, end: at + part.length });
      at += part.length;
      return out;
    }, []);
  }

  var SCRIPT_OF = { '^': 'sup', '~': 'sub' };

  /** 'sup' for ^raised^ words, 'sub' for ~lowered~ ones, '' for any other token. */
  function scriptOf(token) {
    return token[1] === '~' ? '' : SCRIPT_OF[token[0]] || '';
  }

  function plain(md) {
    return parseInlineRuns(md).map(function (r) { return r.link ? plain(r.text) : r.text; }).join('');
  }

  /** Whether the Markdown is all raised ('sup') or lowered ('sub'). */
  function isAll(md, script) { return parseInlineRuns(md).every(function (r) { return r.script === script; }); }

  /**
   * Words' Markdown raised ('sup') or lowered ('sub'), as far as their first space, which no mark can hold;
   * as they are when they can't be. A mark typed among them is written as itself.
   */
  function writeScript(script, words) {
    var mark = script === 'sup' ? '^' : '~';
    var cut = /^(\s*)((?:\\\S|[^\s\\])*)([\s\S]*)$/.exec(words);
    var escaped = cut[2].replace(/\\\S|[~^]/g, function (m) { return m.length > 1 ? m : '\\' + m; });
    var way = [cut[2], escaped].find(function (head) {
      return head && isAll(mark + head + mark, script) && plain(cut[1] + mark + head + mark + cut[3]) === plain(words.replace(cut[2], head));
    });
    return way ? cut[1] + mark + way + mark + cut[3] : words;
  }

  /** Whether the token is struck words left as typed. */
  function isStruckAsTyped(token) {
    return token.startsWith('~~') && token.slice(2, -2).indexOf('~') !== -1;
  }

  function createInlineRunRegex() {
    return new RegExp('(' + [SUBSTITUTION, RUNS.source, STRUCK_AS_TYPED, SCRIPT, FlowMarks.EITHER].join('|') + ')', 'g');
  }

  var RUNS = /(?:`[^`]+`|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|(?<!\{)~~[^~\n]+~~(?!\})|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*|(?<!\w)__[^_]+__(?!\w)|(?<!\w)_[^_\n]+_(?!\w))/;

  // The marks a run of marked words opens and closes with, and the delimiter each gives; the first
  // whose opening and closing marks the token has wins. Links, images and equations have none.
  var DELIMITERS = [
    ['`', '`', '`'], ['$$', '$$', ''], ['$', '$', ''], ['![', '', ''], ['[', '', ''], ['~~', '~~', '~~'],
    ['~', '~', '~'], ['^', '^', '^'], ['***', '***', '***'], ['**', '**', '**'], ['__', '__', '__'], ['*', '*', '*'], ['_', '_', '_']
  ];

  /** The delimiter around a run of marked words: `, ~~, ~, ^, ***, **, __, * or _, or '' for none. */
  function getInlineRunDelimiter(token) {
    var str = String(token || '');
    if (isStruckAsTyped(str)) return '';
    var found = DELIMITERS.find(function (d) { return str && str.startsWith(d[0]) && str.endsWith(d[1]); });
    return found ? found[2] : '';
  }

  var STRUCK = new RegExp(SUBSTITUTION + '|(?<!\\{)~~([^~\\n]+)~~(?!\\})|' + STRUCK_AS_TYPED, 'g'); // group 1: the struck words

  var SCRIPT_APART = new RegExp('(' + [SUBSTITUTION, STRUCK_AS_TYPED, SCRIPT].join('|') + ')');

  /** Push a run, cut at its notes to develop and its terms, then as pushStruckRuns. */
  function pushLinkedRuns(runs, run) {
    var at = 0;
    marksIn(run.text, FlowMarks.EITHER).concat({ start: run.text.length, end: run.text.length }).forEach(function (mark) {
      if (mark.start > at) pushStruckRuns(runs, Object.assign({}, run, { text: run.text.slice(at, mark.start) }));
      if (mark.end > mark.start) markRuns(run.text.slice(mark.start, mark.end)).forEach(function (r) { runs.push(withEmphasis(r, run)); });
      at = mark.end;
    });
  }

  /** Push a run, cut at its struck words (slice M2) and its links, each piece keeping the run's bold or italic. */
  function pushStruckRuns(runs, run) {
    var at = 0;
    var str = run.text;
    STRUCK.lastIndex = 0;
    for (var m = STRUCK.exec(str); m; m = STRUCK.exec(str)) {
      if (m[1] === undefined) continue; // a substitution, or struck words as typed, stays with the words round it
      if (m.index > at) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at, m.index) }));
      pushLinkParts(runs, Object.assign({}, run, { text: m[1], strike: true }));
      at = STRUCK.lastIndex;
    }
    if (at < str.length) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at) }));
  }

  /** Push a run cut at its links, each link a run of its own words with link and href, and the words between at their raised and lowered ones. */
  function pushLinkParts(runs, run) {
    Links.split(run.text).forEach(function (part) {
      if (part.href) runs.push(Object.assign({}, run, { text: part.text, link: true, href: part.href }));
      else pushScriptParts(runs, Object.assign({}, run, { text: part.text }));
    });
  }

  /** Push a run cut at its raised and lowered words. */
  function pushScriptParts(runs, run) {
    run.text.split(SCRIPT_APART).forEach(function (part, i) {
      var script = i % 2 ? scriptOf(part) : '';
      if (part) runs.push(Object.assign({}, run, script ? { text: part.slice(1, -1), script: script } : { text: part }));
    });
  }

  // What is read whole inside a line: a backslash escape, code (any number of backticks), equations,
  // images, links (and <address> links), struck words, raised and lowered ones, and notes to develop and terms. Bold and
  // italic around them are paired by src/emphasis.js. Group 1 is a code span's backticks.
  var KEPT = /\\\n|\\[!-/:-@[-`{-~]|(?<!`)(`+)(?!`)(?:[^`\n]|[^`\n][^\n]*?[^`\n])\1(?!`)|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|<(?:https?:\/\/|mailto:)[^\s<>]+>/;
  var INLINE_ATOMS = new RegExp([SUBSTITUTION, KEPT.source, /(?<!\{)~~[^~\n]+~~(?!\})/.source, STRUCK_AS_TYPED, SCRIPT, FlowMarks.EITHER].join('|'));

  /**
   * Where the marks `source` finds are in a text, { start, end }: none in code, an equation, a picture or a link, nor
   * where the bracket is a side note's (^[? really]).
   */
  function marksIn(text, source) {
    var out = [];
    if (!FlowMarks.mayHold(text)) return out;
    var pattern = new RegExp(KEPT.source + '|' + source, 'g');
    for (var m = pattern.exec(text); m; m = pattern.exec(text)) {
      if (!FlowMarks.kindOf(m[0])) continue;
      var ofSideNote = text[m.index - 1] === '^' && !endsRaised(text, m.index - 1);
      if (ofSideNote) pattern.lastIndex = m.index + 1;
      else out.push({ start: m.index, end: pattern.lastIndex });
    }
    return out;
  }

  /** Where the notes to develop are in a text, one in a term's words included. */
  function notesIn(text) { return marksIn(text, FlowMarks.NOTE); }

  /**
   * What passes over typed text that only looks like the app's own braces, a substitution or a note to develop:
   * (i) → where the one that starts at i in the text ends, or -1.
   */
  function typedEnds(text) {
    var notes = notesIn(text);
    return function (i) {
      var note = notes.find(function (n) { return n.start === i; });
      return note ? note.end : substitutionEnd(text, i);
    };
  }

  function joined(a, b) { return a + b; }

  /** Where the terms are in a text, one in another's words left to it. */
  function termsIn(text) { return marksIn(text, FlowMarks.TERM); }

  /** A text with each term's brackets taken off, and its words left; `join` puts two pieces together, side by side unless given. */
  function withoutTerms(text, join) {
    var put = join || joined;
    var at = 0;
    var before = termsIn(text).reduce(function (out, m) {
      var words = withoutTerms(FlowMarks.partsOf(text.slice(m.start, m.end)).words, put);
      var next = put(put(out, text.slice(at, m.start)), words);
      at = m.end;
      return next;
    }, '');
    return at ? put(before, text.slice(at)) : text;
  }

  /** A take's words with no note to develop and no term's brackets, for a label: the spaces are left as they fall. */
  function wordsOnly(text) {
    var at = 0;
    var str = String(text);
    return withoutTerms(notesIn(str).reduce(function (out, n) {
      var before = str.slice(at, n.start);
      at = n.end;
      return out + before;
    }, '') + str.slice(at));
  }

  /** A note to develop as its one run: no words of its own (`text` is empty), and `develop`, the note as typed. */
  function noteRun(token) { return { text: '', develop: token }; }

  /**
   * A term's words as their runs, each with `term`: { open, text, bold, italic, strike }, the one term they are all
   * in, its bracket as typed, its words' Markdown and the looks round it. What only wants words needs to know nothing of it.
   */
  function markRuns(token) {
    if (FlowMarks.kindOf(token) === 'develop') return [noteRun(token)];
    var parts = FlowMarks.partsOf(token);
    var term = { open: parts.open, text: parts.words };
    return parseInlineRuns(parts.words).map(function (r) { return Object.assign(r, { term: term }); });
  }

  /** The runs with each term's as one: { text (its Markdown), term, bold, italic, strike }, for what draws it. */
  function whole(runs) {
    return runs.reduce(function (out, r) {
      var last = out[out.length - 1];
      if (!r.term) out.push(r);
      else if (!last || last.term !== r.term) out.push({ text: r.term.text, term: r.term, bold: r.term.bold, italic: r.term.italic, strike: r.term.strike });
      return out;
    }, []);
  }

  /** Whether the token is words that show their marks: a substitution, or struck words left as typed. */
  function showsMarks(token) { return token.startsWith('{~~') || isStruckAsTyped(token); }

  /** Such a token, or a code, equation or image one, as its run; null for any other. */
  function atomRun(token) {
    if (showsMarks(token)) return { text: token };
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

  var LOOKS = ['bold', 'italic', 'strike'];

  /** The run with the bold, italic and strikethrough around it added, to it and to the term it is in. */
  function withEmphasis(run, style) {
    LOOKS.forEach(function (look) {
      if (!style[look]) return;
      run[look] = true;
      if (run.term) run.term[look] = true;
    });
    return run;
  }

  /** The runs of raised, lowered or struck words, each with that look as well as its own; null for any other token. */
  function lookRuns(token) {
    var script = scriptOf(token);
    if (!script && !token.startsWith('~~')) return null;
    return parseInlineRuns(script ? token.slice(1, -1) : token.slice(2, -2)).map(function (r) {
      return script ? Object.assign(r, { script: script }) : withEmphasis(r, { strike: true });
    });
  }

  /** Push an atom's runs: a link, a mark, or struck, raised or lowered words, take the emphasis around them; code, equations and images keep their own look. */
  function pushAtomRuns(runs, token, style) {
    var own = atomRun(token);
    if (own) {
      runs.push(showsMarks(token) ? withEmphasis(own, style) : own);
    } else if (token === '\\\n') {
      runs.push(withEmphasis({ text: '\n', hardBreak: true }, style));
    } else if (token[0] === '\\') {
      runs.push(withEmphasis({ text: token[1], escaped: true }, style));
    } else if (token[0] === '<') {
      var address = token.slice(1, -1);
      runs.push(withEmphasis({ text: address, link: true, href: address }, style));
    } else if (FlowMarks.kindOf(token)) {
      markRuns(token).forEach(function (r) { runs.push(withEmphasis(r, style)); });
    } else if (token.startsWith('[')) {
      pushLinkedRuns(runs, withEmphasis({ text: token }, style));
    } else {
      lookRuns(token).forEach(function (r) { runs.push(withEmphasis(r, style)); });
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

  /** The notes and terms among the runs, as one text: a reading that finds others has broken one with a * in it. */
  function marksRead(runs) {
    return whole(runs).map(function (r) { return r.develop || (r.term ? r.term.open + r.term.text : ''); }).join('');
  }

  /** The line's runs, and whether they are the app's old reading (flat) rather than CommonMark's. */
  function readInline(str) {
    var nested = parseNestedRuns(str);
    var stray = Emphasis.strayMarks(nested.runs);
    if (stray === 0 && !nested.doubled) return { runs: nested.runs, flat: false };
    var flat = parseFlatRuns(str);
    var flatStray = Emphasis.strayMarks(flat);
    var useFlat = (flatStray < stray || (nested.doubled && flatStray === stray)) && marksRead(flat) === marksRead(nested.runs);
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
      var looks = own ? [own] : lookRuns(token);
      if (looks) {
        runs.push.apply(runs, looks);
      } else if (token.startsWith('[')) {
        pushLinkedRuns(runs, { text: token });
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

  // The characters that are digits and signs raised or lowered, for a way out that takes plain text alone.
  var SIGNS = '0123456789+-\u2212=()';
  var CHARACTERS = {
    sup: '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u207b\u207c\u207d\u207e',
    sub: '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089\u208a\u208b\u208b\u208c\u208d\u208e'
  };

  /** Words raised ('sup') or lowered ('sub') as characters of their own (m², CO₂), or null when any of them has none. */
  function charactersFor(script, words) {
    var out = Array.from(words, function (ch) { return CHARACTERS[script].charAt(SIGNS.indexOf(ch)); });
    return out.length && out.every(Boolean) ? out.join('') : null;
  }

  /** A run's words with every mark taken off: a link's are its own words', a picture's its description. */
  function runWords(r) {
    if (r.image) return r.alt;
    return r.link ? plainCharacters(r.text) : r.text;
  }

  /**
   * The runs for plain text: each raised or lowered word written as characters, or, when one of its letters has
   * none, all of it left flat. Runs that are neither stay as they are.
   */
  function asCharacters(runs) {
    var out = [];
    var i = 0;
    while (i < runs.length) {
      var end = i + 1;
      while (runs[i].script && end < runs.length && runs[end].script === runs[i].script) end += 1;
      out.push.apply(out, runs[i].script ? markAsCharacters(runs.slice(i, end)) : [runs[i]]);
      i = end;
    }
    return out;
  }

  /** The runs of one mark, as characters when all of its words have them. */
  function markAsCharacters(runs) {
    var written = runs.map(function (r) { return charactersFor(r.script, runWords(r)); });
    if (written.indexOf(null) !== -1) return runs;
    return runs.map(function (r, k) { return Object.assign({}, r, { text: written[k] }); });
  }

  /** A line of Markdown's words as plain text takes them, raised and lowered digits and signs as characters. */
  function plainCharacters(md) {
    return asCharacters(parseInlineRuns(md)).map(runWords).join('');
  }

  /** Whether any words of the line, a link's among them, are raised or lowered. */
  function hasScripts(md) {
    return parseInlineRuns(md).some(function (r) { return Boolean(r.script) || Boolean(r.link && hasScripts(r.text)); });
  }

  var WriteOnInlineRuns = {
    asCharacters: asCharacters,
    charactersFor: charactersFor,
    hasScripts: hasScripts,
    plainCharacters: plainCharacters,
    INLINE_ATOMS: INLINE_ATOMS,
    substitutionEnd: substitutionEnd,
    notesIn: notesIn,
    termsIn: termsIn,
    typedEnds: typedEnds,
    wordsOnly: wordsOnly,
    withoutTerms: withoutTerms,
    whole: whole,
    endsRaised: endsRaised,
    withoutScripts: withoutScripts,
    scriptsIn: scriptsIn,
    scriptOf: scriptOf,
    writeScript: writeScript,
    showsMarks: showsMarks,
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
