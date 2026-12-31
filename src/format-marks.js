/*
 * Write_On's bold, italic and struck words (stream #188, app-split step 6 part 29 and format-words): a
 * paragraph's Markdown once a format ('bold', 'italic' or 'struck') is put on what is chosen in it, or taken
 * off; and the same in Source, where the marks beside the selection count too, a `marker` being '**' or '*'.
 * Nothing is given back that doesn't read as the paragraph did but for the format: the same letters and
 * marks, addresses, equations, code and takes. The page is src/format-ui.js's, and the paragraph as leaves
 * src/part-format.js's. Pure.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');
  var Citations = root.WriteOnCitations || require('./citations.js');
  var Core = root.WriteOnCore || require('./core.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var PartFormat = root.WriteOnPartFormat || require('./part-format.js');

  var PLAIN = { kind: '', chosen: true, bold: false, italic: false, struck: false, script: '', link: null, thought: null, code: null };

  /* A paragraph's Markdown read into leaves, all of them chosen, as the page shows it. */

  /** What a run that isn't words is kept whole as; undefined for words. */
  function wholeOf(run) {
    if (run.math) return { kind: 'atom', md: run.display ? '$$' + run.text + '$$' : '$' + run.text + '$' };
    if (run.image) return { kind: 'atom', md: '![' + run.alt + '](' + run.src + ')' };
    return run.hardBreak ? { kind: 'break', md: '\\\n' } : undefined;
  }

  /** The leaf's style with the run's looks added. */
  function lookedAt(run, style) {
    return Object.assign({}, style, {
      bold: style.bold || Boolean(run.bold), italic: style.italic || Boolean(run.italic), struck: style.struck || Boolean(run.strike), script: run.script || style.script
    });
  }

  function leavesOfRun(run, style) {
    var own = lookedAt(run, style);
    var whole = wholeOf(run);
    if (whole) return [Object.assign(own, whole)];
    if (run.link) return leavesOfRuns(run.text, Object.assign(own, { link: { id: run, href: run.href, bold: own.bold, italic: own.italic } }));
    if (run.code) return [Object.assign(own, { kind: 'code', code: { id: run }, text: run.text })];
    return [Object.assign(own, { kind: run.escaped ? 'mark' : '', text: run.text })];
  }

  /** A note to develop, or a term with its brackets, as the letters they are typed in, which the page has too. */
  function leavesOfMark(run, style) {
    var own = lookedAt(run, style);
    if (run.develop) return [Object.assign(own, { text: run.develop })];
    return [Object.assign({}, own, { text: run.term.open })].concat(leavesOfRuns(run.text, own), Object.assign({}, own, { text: ']' }));
  }

  function leavesOfRuns(md, style) {
    return InlineRuns.whole(InlineRuns.parseInlineRuns(md)).reduce(function (out, run) {
      return out.concat(run.develop || run.term ? leavesOfMark(run, style) : leavesOfRun(run, style));
    }, []);
  }

  function read(md) {
    return Core.parseInlineTokens(md).reduce(function (out, tok) {
      if (tok.kind === 'text') return out.concat(leavesOfRuns(tok.value, PLAIN));
      if (tok.kind === 'newthought') return out.concat(leavesOfRuns(tok.text, Object.assign({}, PLAIN, { thought: { id: tok } })));
      return out.concat(Object.assign({}, PLAIN, { kind: 'token', md: Core.serializeInlineTokens([tok]) }));
    }, []);
  }

  /* What leaves show, to hold two against each other: each letter with its looks, and each piece kept whole. */

  /** Whether bold and italic show on it: not on code, an equation or a picture, but in a link they are the link's. */
  function takesLooks(leaf) { return Boolean(leaf.link) || (leaf.kind !== 'code' && !/^(?:\$|!\[)/.test(leaf.md || '')); }

  function looksOf(leaf) {
    var looks = takesLooks(leaf) ? [leaf.bold, leaf.italic] : [];
    return '|' + looks.concat(leaf.struck, leaf.kind === 'code', Boolean(leaf.thought)).map(Number).join('') + (leaf.script || '') + (leaf.link ? leaf.link.href : '');
  }

  function shown(leaves) {
    return leaves.reduce(function (out, leaf, i) {
      if (leaf.code && (i === 0 || leaves[i - 1].code !== leaf.code)) out.push('`'); // one piece of code isn't two
      if (leaf.kind === 'token' || leaf.kind === 'break') return out.concat(leaf.md);
      var letters = (leaf.md === undefined ? leaf.text : leaf.md).replace(/\s/g, '').split('');
      return out.concat(letters.map(function (letter) { return letter + looksOf(leaf); }));
    }, []).join('\n');
  }

  /** Whether two texts read alike: the same words and pieces, in the same looks. */
  function sameLooks(a, b) { return shown(read(a)) === shown(read(b)); }

  /** The text as leaves like `leaf`, each star, tilde, caret and backtick (or each of `marks`) one of its own, written as itself. */
  function marksApart(leaf, text, marks) {
    var at = marks || /([*~^`])/;
    return text.split(at).filter(Boolean).map(function (part) {
      return Object.assign({}, leaf, { text: part, kind: at.test(part) ? 'mark' : '' });
    });
  }

  // Every sign that can begin or end something inside a line.
  var ANY_MARK = /([\\`*_~$[\]{}|<^@!])/;

  /** The leaves with every such sign in their words written as itself. */
  function allMarksKept(leaves) {
    return leaves.reduce(function (out, leaf) { return out.concat(leaf.kind === '' ? marksApart(leaf, leaf.text, ANY_MARK) : leaf); }, []);
  }

  function isChosen(leaf) { return Boolean(leaf) && leaf.chosen; }

  /** The leaves with the marks shown in the chosen words, and in a word that touches them, written as themselves, where they would else be read as marks. The rest is as written. */
  function marksKept(leaves) {
    return leaves.reduce(function (out, leaf, i) {
      if (leaf.kind !== '') return out.concat(leaf);
      if (leaf.chosen) return out.concat(marksApart(leaf, leaf.text));
      var from = isChosen(leaves[i - 1]) ? /^\S*/.exec(leaf.text)[0].length : 0;
      var to = isChosen(leaves[i + 1]) ? Math.max(from, /\S*$/.exec(leaf.text).index) : leaf.text.length;
      var between = to > from ? Object.assign({}, leaf, { text: leaf.text.slice(from, to) }) : [];
      return out.concat(marksApart(leaf, leaf.text.slice(0, from)), between, marksApart(leaf, leaf.text.slice(to)));
    }, []);
  }

  /** The Markdown with the format on the chosen leaves, or off them, that reads so: `near` when it does. null when none does, or nothing would change. */
  function written(leaves, format, on, near) {
    var next = PartFormat.put(leaves, format, on);
    var wanted = shown(next);
    if (wanted === shown(leaves)) return null;
    var ways = [function () { return near; }, function () { return PartFormat.write(next); }, function () { return PartFormat.write(marksKept(next)); }];
    for (var i = 0; i < ways.length; i += 1) {
      var md = ways[i]();
      if (md && shown(read(md)) === wanted) return md;
    }
    return null;
  }

  /** `md` when it reads as the leaves show; else the leaves written so that it does, or null when they can't be. */
  function readingAs(leaves, md) {
    var wanted = shown(leaves);
    var all = leaves.map(function (leaf) { return Object.assign({}, leaf, { chosen: true }); });
    var ways = [function () { return md; }, function () { return PartFormat.write(all); }, function () { return PartFormat.write(marksKept(all)); }];
    for (var i = 0; i < ways.length; i += 1) {
      var way = ways[i]();
      if (shown(read(way)) === wanted) return way;
    }
    return null;
  }

  /** The Markdown before what is chosen, in it and after it, each reading by itself as its leaves show: a mark without its pair can read otherwise once cut from the rest. */
  function cutAsShown(leaves, parts) {
    var from = leaves.findIndex(isChosen);
    var to = leaves.length - leaves.slice().reverse().findIndex(isChosen);
    if (from === -1) return parts;
    return [leaves.slice(0, from), leaves.slice(from, to), leaves.slice(to)].map(function (group, i) {
      var md = readingAs(group, parts[i]);
      return md === null ? parts[i] : md;
    });
  }

  function withoutBreaks(leaves) { return leaves.filter(function (leaf) { return leaf.kind !== 'break'; }); }

  /**
   * What is left once the chosen words go: `joined`, the Markdown on both sides of them put together, when it
   * still reads as they showed (a line break where they met may go); else the two written as one so that it
   * does. Marks with no pair on either side can find each other once nothing is between them.
   */
  function leftAsShown(leaves, joined) {
    var rest = leaves.filter(function (leaf) { return !isChosen(leaf); });
    if (shown(withoutBreaks(read(joined))) === shown(withoutBreaks(rest))) return joined;
    var md = readingAs(rest, joined) || readingAs(rest, PartFormat.write(allMarksKept(rest)));
    return md === null ? joined : Core.closeGap(Core.closeGap('', md), '');
  }

  /** A piece's Markdown with no ghost in it: ghosted words are words again, in a take or a note too. As it was where it would be no take without them: one can't begin with ~~. */
  function withoutGhosts(tok) {
    var was = Core.serializeInlineTokens([tok]);
    if (was.indexOf('{~~') === -1) return was;
    if (tok.kind === 'ghost') return pieces(tok.text).join('');
    var own = Object.assign({}, tok);
    if (tok.options) own.options = tok.options.map(function (words) { return pieces(words).join(''); });
    else if (tok.kind === 'note') own.text = pieces(tok.text).join('');
    var md = Core.serializeInlineTokens([own]);
    return Core.parseInlineTokens(md)[0].kind === tok.kind ? md : was;
  }

  /** Whether Markdown reads as these very letters, in a paragraph: no marks, takes, notes or citations, and no other kind of block, here or in the working .md. */
  function readsAs(md, text) {
    var blocks = Core.readBlocks(md);
    return shown(read(md)) === shown([Object.assign({}, PLAIN, { text: text })]) && !Citations.split(md, function () { return true; }).some(function (seg) { return seg.kind === 'cite'; }) &&
      blocks.length === 1 && blocks[0].type === 'p' && blocks[0].variants[0] === md;
  }

  /** Text as Markdown that shows it as it is: as it stands, else with the marks in it escaped, else every sign. */
  function literal(text) {
    if (!text.trim()) return text;
    var ways = [text, PartFormat.write(allMarksKept([Object.assign({}, PLAIN, { text: text })]))];
    return ways.find(function (md) { return readsAs(md, text); }) || Formats.escapeMarks(text);
  }

  function pieces(md) { return Core.parseInlineTokens(md).map(withoutGhosts); }

  /** The Markdown with its ghosted words among the rest, reading as they did; null when it can't be. */
  function unghosted(md) {
    var all = pieces(md);
    return readingAs(all.reduce(function (out, piece) { return out.concat(read(piece)); }, []), all.join(''));
  }

  /** The leaves whose text `holds` something cut at each space, so some of their words can take a format and others not. */
  function wordByWord(leaves, holds) {
    return leaves.reduce(function (out, leaf) {
      if (!leaf.chosen || leaf.kind !== '' || leaf.text.indexOf(holds) === -1) return out.concat(leaf);
      return out.concat(leaf.text.split(/(?<=\s)(?=\S)/).map(function (text) { return Object.assign({}, leaf, { text: text }); }));
    }, []);
  }

  /** `done` with as many of the leaves at `places` as can have the format too: { places, md }. Halved where they can't together. */
  function most(leaves, format, on, places, done) {
    var all = done.places.concat(places);
    var md = written(leaves.map(function (leaf, i) { return Object.assign({}, leaf, { chosen: all.indexOf(i) !== -1 }); }), format, on, null);
    if (md !== null) return { places: all, md: md };
    if (places.length < 2) return done;
    var half = places.length >> 1;
    return most(leaves, format, on, places.slice(half), most(leaves, format, on, places.slice(0, half), done));
  }

  /** As `written`, or, where Markdown can't write it on all that is chosen, on what it can: the rest stays as it is. */
  function put(given, format, on, near) {
    var leaves = format === 'struck' ? wordByWord(given, '~') : given; // no ~ can stand between ~~
    var whole = written(leaves, format, on, near);
    if (whole !== null || shown(PartFormat.put(leaves, format, on)) === shown(leaves)) return whole;
    if (shown(read(PartFormat.write(leaves))) !== shown(leaves)) return null; // not even as it is: no part of it could be
    var words = wordByWord(leaves, '');
    var places = words.map(function (_, i) { return i; }).filter(function (i) { return words[i].chosen; });
    return most(words, format, on, places, { places: [], md: null }).md;
  }

  /** What is chosen with the format on, or, when all its words have it, or no more can have it, off. null when nothing changes. */
  function toggled(leaves, format, near) {
    var on = PartFormat.holds(leaves, format) ? null : put(leaves, format, true, near);
    return on === null ? put(leaves, format, false, near) : on;
  }

  /** The leaves with the punctuation after a quote's closing mark not chosen: in a format, the mark would go after it. */
  function tailApart(leaves, tail) {
    var last = leaves[leaves.length - 1];
    if (!tail || last.kind !== '' || last.text.slice(-tail.length) !== tail) return leaves;
    return leaves.slice(0, -1).concat(
      Object.assign({}, last, { text: last.text.slice(0, -tail.length) }), Object.assign({}, last, { text: tail, chosen: false }));
  }

  /**
   * Several paragraphs, each { words, tail }, `tail` the punctuation after a quote's closing mark or '': the
   * Markdown of each one's words in the format, or, when they all are, or no more can be, out of it. null for
   * each that stays as it is.
   */
  function toggledAll(paragraphs, format) {
    var all = paragraphs.map(function (one) {
      var near = nearly(one.words, format);
      return {
        leaves: tailApart(read(one.words + one.tail), one.tail), // read as the page shows them, together
        near: /\*{4}/.test(near) ? null : near + one.tail, // bold inside bold: the marks would pile up, format by format
        tail: one.tail
      };
    });
    function each(on) {
      return all.map(function (one) {
        var md = put(one.leaves, format, on, one.near);
        return md !== null && md.endsWith(one.tail) ? md.slice(0, md.length - one.tail.length) : null;
      });
    }
    var next = each(true);
    return next.some(function (md) { return md !== null; }) ? next : each(false);
  }

  /* The plainest marks for whole words, which read right for most: tried first, so what is stored for them is as it was. */

  var MARKS = { bold: '**', italic: '*' };
  /** The marks a format is taken off with, before it goes round the whole. */
  var OWN_MARKS = { bold: /\*\*/g, italic: /(?<!\*)\*(?!\*)/g };

  /** The words with the format's marks round them, or without when they are one run that has it; the other format stays. */
  function nearly(md, format) {
    if (format === 'struck') return Formats.toggleStrike(md);
    var runs = InlineRuns.parseInlineRuns(md);
    var only = runs.length === 1 ? runs[0] : {};
    if (only.bold || only.italic) {
      var bold = Boolean(only.bold) !== (format === 'bold');
      var italic = Boolean(only.italic) !== (format === 'italic');
      var marks = (bold ? '**' : '') + (italic ? '*' : '');
      return marks + only.text + marks;
    }
    // A take, a ghost or code keeps what is in it as it is.
    return MARKS[format] + (/[{`]/.test(md) ? md : md.replace(OWN_MARKS[format], '')) + MARKS[format];
  }

  /* In Source. */

  var NAMES = { '**': 'bold', '*': 'italic' };

  /** How many stars the text ends with, less one a backslash before them makes the writer's own. */
  function starsAtEnd(text) {
    var m = /(\\*)(\**)$/.exec(text);
    return m[2].length - (m[2] && m[1].length % 2);
  }

  function starsAtStart(text) { return /^\**/.exec(text)[0].length; }

  /** Whether `stars` on both sides of the words hold the marker: three are bold and italic at once. */
  function standRound(stars, marker) {
    return marker === '**' ? stars >= 2 : stars === 1 || stars >= 3;
  }

  /** Whether Source reads as `given` does, but with the format on it, or off it. */
  function readsWith(text, given, marker, on) {
    return shown(read(text)) === shown(PartFormat.put(read(given), NAMES[marker], on));
  }

  /** The selected Source without the marker, when it stands at both ends of it and all of it is in the format; else null. */
  function withoutMarks(selected, marker) {
    var stand = standRound(Math.min(starsAtStart(selected), starsAtEnd(selected)), marker);
    if (!stand || !PartFormat.holds(read(selected), NAMES[marker])) return null;
    var ways = [selected.replace(OWN_MARKS[NAMES[marker]], ''), selected.slice(marker.length, -marker.length)];
    return ways.find(function (way) { return way && readsWith(way, selected, marker, false); }) || null;
  }

  /** The selected Source in the marker; its own marks inside go only where they would run into the new ones. */
  function withMarks(selected, marker) {
    var round = marker + selected + marker;
    var alone = marker + selected.replace(OWN_MARKS[NAMES[marker]], '') + marker;
    return !readsWith(round, selected, marker, true) && readsWith(alone, selected, marker, true) ? alone : round;
  }

  /** Source with the marker put round the selection, or taken off from round it or inside it: { text, start, end }, the selection on the same words. */
  function onWords(text, start, end, marker) {
    var size = marker.length;
    var before = text.slice(0, start);
    var selected = text.slice(start, end);
    var after = text.slice(end);
    var stars = Math.min(starsAtEnd(before), starsAtStart(after));
    if (standRound(stars, marker)) {
      return { text: before.slice(0, -size) + selected + after.slice(size), start: start - size, end: end - size };
    }
    var inner = stars === 0 ? withoutMarks(selected, marker) : null;
    if (inner !== null) return { text: before + inner + after, start: start, end: start + inner.length };
    var marked = withMarks(selected, marker);
    return { text: before + marked + after, start: start + size, end: start + marked.length - size };
  }

  /** Whether the Markdown, read by itself, shows a star as a letter: a mark whose pair is outside it. */
  function showsStar(md) {
    return read(md).some(function (leaf) { return leaf.kind === '' && leaf.text.indexOf('*') !== -1; });
  }

  /**
   * The selection without half a pair of marks at its edge (fq-40): stars against its first or last
   * word whose pair is outside it are marks, not words, and stand outside what is chosen.
   */
  function wholePairs(text, start, end) {
    var selected = text.slice(start, end);
    if (!showsStar(selected)) return { start: start, end: end };
    var lead = /^\*+(?=\S)/.exec(selected);
    if (lead && !showsStar(selected.slice(lead[0].length))) return { start: start + lead[0].length, end: end };
    var trail = /(?<=[^\s\\])\*+$/.exec(selected);
    if (trail && !showsStar(selected.slice(0, trail.index))) return { start: start, end: end - trail[0].length };
    return { start: start, end: end };
  }

  /** A line of Source with no words to format: a rule, a table's row, a fence, a comment or a picture's data, or a frame of the working text. */
  var NOT_WORDS = /^\s*(?:(?:```|~~~|:::|\||<!--|data:[a-z]+\/).*|([-*_])(?:\s*\1){2,}\s*)$/;
  var FENCE = /^\s*(?:```|~~~)/gm;
  /** What stands before a line's words: a heading's, a quote's or a list item's mark. */
  var LINE_MARK = /^\s*(?:(?:#{1,6}|>|[-+*]|\d+[.)])\s+)*/;

  /** The words of each line the selection reaches: [{ start, end }], without the line's own mark and the spaces round them. */
  function wordsByLine(text, start, end) {
    var out = [];
    var at = text.lastIndexOf('\n', start - 1) + 1;
    var code = (text.slice(0, at).match(FENCE) || []).length % 2 === 1; // whether the line is inside a fence
    while (at < end) {
      var stop = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
      var line = text.slice(at, stop);
      var fence = /^\s*(?:```|~~~)/.test(line);
      var from = Math.max(start, at + LINE_MARK.exec(line)[0].length);
      var words = code || NOT_WORDS.test(line) ? '' : text.slice(from, Math.max(from, Math.min(end, stop)));
      if (fence) code = !code;
      if (words.trim()) out.push({ start: from + words.length - words.trimStart().length, end: from + words.trimEnd().length });
      at = stop + 1;
    }
    return out;
  }

  /** A line's words with all that holds no marks of the line's own (a take, a ghost, a note, code, a typed star) as one letter each. */
  function marksOnly(words) {
    return Core.parseInlineTokens(words).map(function (tok) { return tok.kind === 'text' ? tok.value : 'x'; }).join('')
      .replace(/`[^`]*`/g, 'x').replace(/\\\*/g, 'x');
  }

  /**
   * The lengths of the runs of stars in the words that are marks (not a star with a space on each side),
   * when each opens what a later run of the same length closes; null when one is half a pair.
   */
  function pairedRuns(words) {
    var text = marksOnly(words);
    var open = [];
    var runs = [];
    var halved = false;
    Array.from(text.matchAll(/\*+/g)).forEach(function (run) {
      var size = run[0].length;
      var closes = /\S/.test(text[run.index - 1] || ' ');
      var opens = /\S/.test(text[run.index + size] || ' ');
      if (!opens && !closes) return;
      runs.push(size);
      if (closes && open[open.length - 1] === size) open.pop();
      else if (opens) open.push(size);
      else halved = true;
    });
    return halved || open.length ? null : runs;
  }

  /**
   * Whether the marker can stand round the words and be told from their own marks: all of theirs in
   * pairs, and none of the marker's own kind among them (bold round words with bold in them would
   * take that bold off, and its marks would pile up).
   */
  function takesRound(words, marker) {
    var runs = words.trim() ? pairedRuns(words) : null;
    var other = marker === '**' ? 1 : 2;
    return Boolean(runs) && runs.every(function (n) { return n === other; });
  }

  /** Whether a line's words stand in the marker, written round them whole: marks that are only a part's ("**a** b **c**") are not the whole's. */
  function wrapped(words, marker) {
    var size = marker.length;
    return standRound(Math.min(starsAtStart(words), starsAtEnd(words)), marker) && takesRound(words.slice(size, -size), marker);
  }

  /**
   * A selection over several lines of Source (fq-40): the marker round each line's own words that
   * haven't it, or off them all when they all have, so no mark stands across a line's end or round a
   * heading's or a list item's mark, where it would show. A line the marker would not read right
   * round (its marks would pile up with the line's own) is left as it is. On, then off, gives back
   * the text exactly; the selection still holds every line.
   */
  function onLines(text, start, end, marker) {
    var size = marker.length;
    var lines = wordsByLine(text, start, end).map(function (at) {
      var words = text.slice(at.start, at.end);
      var has = wrapped(words, marker);
      return { at: at, has: has, next: has ? words.slice(size, -size) : marker + words + marker };
    }).filter(function (line) { return line.has || takesRound(text.slice(line.at.start, line.at.end), marker); });
    var lacking = lines.filter(function (line) { return !line.has; });
    var todo = lacking.length ? lacking : lines;
    var out = text;
    for (var i = todo.length - 1; i >= 0; i -= 1) out = out.slice(0, todo[i].at.start) + todo[i].next + out.slice(todo[i].at.end);
    return { text: out, start: start, end: end + out.length - text.length };
  }

  /**
   * Source with the marker put round the selection, or taken off from round it or inside it: { text,
   * start, end }, the selection on the same words. Over several lines, each line's words by themselves.
   */
  function inSource(text, start, end, marker) {
    if (text.slice(start, end).indexOf('\n') !== -1) return onLines(text, start, end, marker);
    var at = wholePairs(text, start, end);
    return onWords(text, at.start, at.end, marker);
  }

  var api = { sameLooks: sameLooks, read: read, toggled: toggled, toggledAll: toggledAll, cutAsShown: cutAsShown, leftAsShown: leftAsShown, unghosted: unghosted, literal: literal, tailApart: tailApart, nearly: nearly, inSource: inSource };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WriteOnFormatMarks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
