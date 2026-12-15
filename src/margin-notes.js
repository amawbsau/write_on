/*
 * Write_On margin notes, by hand
 * A Review setting (issue #42, slice CM7): Tidy, the default, keeps the Lab's findings as cards;
 * By hand draws them on the page as handwritten questions in the margin, in Caveat, with circles,
 * wavy underlines, crossings-out, brackets and arrows to the words, in a pen colour the author
 * picks, each note tagged with its idea's source, and a tally line at the foot. Pure: which mark,
 * which question, which tag, the tally, where a phrase is among a paragraph's text nodes, how the
 * notes stack and the hand-drawn paths. src/app.js measures the page and draws.
 */
(function (root) {
  'use strict';

  var STYLES = ['tidy', 'hand'];

  /** The pens, in the order offered: the stored id and the name. Their inks are in styles.css. */
  var PENS = [
    { id: 'red', name: 'Red pen' },
    { id: 'blue', name: 'Blue pen' },
    { id: 'pencil', name: 'Pencil' }
  ];

  /** The room beside the page, in px, below which the notes go to its foot instead. */
  var MARGIN_ROOM = 180;

  /** The longest question a margin holds. */
  var LONGEST = 90;

  function style(stored) {
    return STYLES.indexOf(stored) > 0 ? stored : 'tidy';
  }

  function pen(stored) {
    return PENS.some(function (p) { return p.id === stored; }) ? stored : 'red';
  }

  /** The ink shows in Review, set to By hand, with the draft's checks on, until Esc hides it. */
  function shows(o) {
    return Boolean(o.review && o.style === 'hand' && o.checksOn && !o.hidden);
  }

  var MARKS = {
    claim: 'circle', greenClaim: 'circle', vague: 'circle', slip: 'circle', nearEcho: 'circle',
    filler: 'cross', cut: 'cross', swap: 'cross',
    point: 'bracket', ending: 'bracket', longSentence: 'bracket', veryLongSentence: 'bracket',
    sentence: 'bracket', abstract: 'bracket', consistency: 'bracket', stumble: 'bracket',
    concrete: 'bracket', firstSentence: 'bracket'
  };

  /** How a finding is marked: a phrase circled, crossed out or underlined; a whole paragraph bracketed. */
  function mark(f) {
    return MARKS[f.kind] || 'wavy';
  }

  function q(words) {
    return '“' + words + '”';
  }

  function first(f) {
    return q(f.matches[0]);
  }

  var QUESTIONS = {
    claim: function (f) { return first(f) + '? Says who? Prove it, or cut it.'; },
    greenClaim: function (f) { return first(f) + ': measured, modelled or hoped for?'; },
    benefit: function () { return 'So what? What does that let them do?'; },
    jargon: function (f) { return first(f) + ': will they know this word?'; },
    compare: function (f) { return first(f) + ': compared with what?'; },
    vague: function (f) { return first(f) + '? How many, exactly?'; },
    point: function () { return 'Where’s your point? Lead with it.'; },
    ending: function () { return 'How does it end? Give them the next step.'; },
    longSentence: function (f) { return f.wordCount + ' words. Two sentences?'; },
    veryLongSentence: function (f) { return f.wordCount + ' words. Two sentences?'; },
    passive: function (f) { return first(f) + ': who did it?'; },
    filler: function (f) { return 'Cut ' + f.matches.map(q).join(', ') + '?'; },
    adverb: function (f) { return first(f) + ': a stronger verb?'; },
    buzzword: function (f) { return first(f) + ': what do you mean, exactly?'; },
    concrete: function () { return 'An example, a number or a story?'; },
    firstSentence: function (f) { return f.wordCount + ' words to start. Shorter, to get the second read?'; },
    rivalWord: function (f) { return first(f) + ': a rival’s word. Which word is yours?'; }
  };

  function clip(text) {
    return text.length <= LONGEST ? text : text.slice(0, LONGEST - 1).replace(/\s+\S*$/, '') + '…';
  }

  /** The note's question: short, in the margin's voice; else the finding's own question or description. */
  function question(f) {
    var ask = QUESTIONS[f.kind];
    if (ask) return ask(f);
    return clip((f.questions && f.questions[0]) || f.description);
  }

  var SOURCES = {
    badStrategy: 'Rumelt',
    claim: 'Hopkins',
    greenClaim: 'CMA Green Claims Code',
    benefit: 'Ogilvy',
    vague: 'Ogilvy',
    ending: 'Kahneman, peak-end',
    compare: 'Kahneman, anchoring',
    point: 'Minto, point first',
    jargon: 'Orwell',
    passive: 'Orwell',
    filler: 'Strunk & White',
    longSentence: 'Gowers, Plain Words',
    veryLongSentence: 'Gowers, Plain Words',
    buzzword: 'GOV.UK style guide',
    concrete: 'Heath, Made to Stick',
    firstSentence: 'Sugarman, the first sentence',
    rivalWord: 'Ries & Trout, Exclusivity'
  };

  var LENS_NAMES = {
    slips: 'Likely slips',
    phrases: 'Phrase lists',
    consistency: 'Consistency',
    rhythm: 'Rhythm',
    repeats: 'Used often',
    stumbles: 'Read aloud',
    echo: 'Echo Radar',
    abstract: 'Abstraction'
  };

  /** The tag naming where the note's idea comes from: a writer, a code, a style guide or a lens. */
  function source(f) {
    if (f.lens === 'style' && f.guideName) return f.guideName;
    return SOURCES[f.kind] || LENS_NAMES[f.lens] || 'The Lab';
  }

  /** The notes, one a finding, in the page's order (by paragraph, then as ranked), numbered from 1. */
  function notes(findings) {
    var ordered = (findings || []).map(function (f, i) { return { f: f, i: i }; }).sort(function (a, b) {
      return (a.f.paragraph || 0) - (b.f.paragraph || 0) || a.i - b.i;
    }).map(function (x) { return x.f; });
    return ordered.map(function (f, i) {
      return {
        n: i + 1, key: f.key, blockId: f.blockId, mark: mark(f), phrases: f.matches,
        question: question(f), source: source(f), finding: f
      };
    });
  }

  var TALLY = [
    ['claims', 'claim to prove', 'claims to prove'],
    ['benefits', 'feature with no “so what”', 'features with no “so what”'],
    ['jargon', 'term to explain', 'terms to explain'],
    ['compare', 'figure to compare', 'figures to compare'],
    ['vague', 'vague word', 'vague words'],
    ['point', 'point to lead with', 'points to lead with'],
    ['end', 'weak ending', 'weak endings']
  ];

  function counted(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  function youWe(counts) {
    if (!counts || counts.you + counts.we === 0) return [];
    return ['you ' + counts.you + ' · we ' + counts.we + (counts.we > counts.you ? '. Flip it.' : '')];
  }

  /** The tally line: you and we, then what the notes ask, lens by lens, the rest as "more from the Lab". */
  function tally(findings, counts) {
    var by = {};
    var rest = 0;
    var named = TALLY.map(function (t) { return t[0]; });
    findings.forEach(function (f) {
      if (named.indexOf(f.lens) === -1) rest += 1;
      else by[f.lens] = (by[f.lens] || 0) + f.matches.length;
    });
    var parts = TALLY.filter(function (t) { return by[t[0]]; }).map(function (t) { return counted(by[t[0]], t[1], t[2]); });
    if (rest) parts.push(rest + ' more from the Lab');
    return youWe(counts).concat(parts);
  }

  function nodeAt(texts, at) {
    var i = 0;
    while (at > texts[i].length && i < texts.length - 1) {
      at -= texts[i].length;
      i += 1;
    }
    return { node: i, offset: at };
  }

  /** Where phrase is among a paragraph's text nodes, ignoring case: its start and end, or null. */
  function locate(texts, phrase) {
    var all = texts.join('').toLowerCase();
    var at = phrase ? all.indexOf(String(phrase).toLowerCase()) : -1;
    if (at === -1) return null;
    var start = nodeAt(texts, at);
    if (start.offset === texts[start.node].length && start.node < texts.length - 1) start = { node: start.node + 1, offset: 0 };
    return { start: start, end: nodeAt(texts, at + phrase.length) };
  }

  /**
   * The room beside the page for the notes (slice U9): up to the window's right edge, or to the
   * left of an open panel along it (the Lab, Overflow), so no note is drawn under a panel. A panel
   * elsewhere (the drafts, on the left) or hidden (no width) takes nothing.
   */
  function room(pageRight, windowRight, panels) {
    var edge = (panels || []).reduce(function (at, p) {
      return p.width > 0 && p.right >= windowRight - 1 ? Math.min(at, p.left) : at;
    }, windowRight);
    return edge - pageRight;
  }

  function placement(room) {
    return room >= MARGIN_ROOM ? 'margin' : 'foot';
  }

  /** The first top at or below top where a note of height h clears every obstacle. */
  function clear(top, h, obstacles, gap) {
    obstacles.forEach(function (o) {
      if (top < o.bottom + gap && top + h + gap > o.top) top = o.bottom + gap;
    });
    return top;
  }

  /** The notes' tops down the margin: each as near its words as it can be, none over another or an obstacle. */
  function stack(items, obstacles, gap) {
    var sorted = obstacles.slice().sort(function (a, b) { return a.top - b.top; });
    var floor = -Infinity;
    return items.map(function (it) {
      var top = clear(Math.max(it.top, floor), it.height, sorted, gap);
      floor = top + it.height + gap;
      return top;
    });
  }

  function n(v) {
    return String(Math.round(v * 10) / 10);
  }

  function pt(x, y) {
    return n(x) + ' ' + n(y);
  }

  /** One quarter-turn or less of a loop, as a cubic curve: from angle a0 at radius f0 to a1 at f1. */
  function arc(o, a0, a1, f0, f1) {
    var k = (4 / 3) * Math.tan((a1 - a0) / 4);
    var at = function (a, f) { return { x: o.cx + Math.cos(a) * o.rx * f, y: o.cy + Math.sin(a) * o.ry * f }; };
    var p0 = at(a0, f0);
    var p1 = at(a1, f1);
    return ' C' + pt(p0.x - k * f0 * o.rx * Math.sin(a0), p0.y + k * f0 * o.ry * Math.cos(a0)) + ' ' +
      pt(p1.x + k * f1 * o.rx * Math.sin(a1), p1.y - k * f1 * o.ry * Math.cos(a1)) + ' ' + pt(p1.x, p1.y);
  }

  /** The pen's loop (CM7b, 6C): one smooth stroke a little more than once round, opening out so its end overlaps its start. */
  function loop(o, start) {
    var sweep = Math.PI * 2 + OVERLAP;
    var parts = Math.ceil(sweep / (Math.PI / 2));
    var f = function (i) { return 1 + GROW * i / parts; };
    var d = 'M' + pt(o.cx + Math.cos(start) * o.rx, o.cy + Math.sin(start) * o.ry);
    for (var i = 0; i < parts; i += 1) {
      d += arc(o, start + sweep * i / parts, start + sweep * (i + 1) / parts, f(i), f(i + 1));
    }
    return d;
  }

  /** How far past its start the pen runs, in radians, and how far the loop opens out by its end. */
  var OVERLAP = 0.5;
  var GROW = 0.06;

  /** A loop round the words, as wide as their line and a little more, each a little different by its seed. */
  function circle(r, seed) {
    return loop({
      cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2,
      rx: (r.right - r.left) / 2 + 7, ry: (r.bottom - r.top) / 2 + 4
    }, 2.6 + (seed % 5) * 0.35);
  }

  /** How tall Caveat's figures stand, in em: what a number's oval clears. */
  var FIGURE_HEIGHT = 0.72;

  /** How far a number's oval keeps from its figures, in px: 3 clear and half the stroke. */
  var OVAL_CLEAR = 4;

  /**
   * A number's oval (CM7b, 5A), sized to its figures (their width and height in px) and clear of
   * them all round: the smallest ellipse round the figures' box grown by the clearance. Its box's
   * size and the path within it, the figures at its centre.
   */
  function oval(figures, seed) {
    var rx = (figures.width / 2 + OVAL_CLEAR) * Math.SQRT2;
    var ry = (figures.height / 2 + OVAL_CLEAR) * Math.SQRT2;
    var width = Math.ceil(2 * rx * (1 + GROW) + 2);
    var height = Math.ceil(2 * ry * (1 + GROW) + 2);
    return { width: width, height: height, d: loop({ cx: width / 2, cy: height / 2, rx: rx, ry: ry }, 3.4 + (seed % 3) * 0.5) };
  }

  /** A wavy line under the words. */
  function wavy(r) {
    var y = r.bottom + 3;
    var d = 'M' + pt(r.left, y);
    for (var x = r.left, up = true; x < r.right; x += 6, up = !up) {
      d += ' Q' + pt(x + 3, y + (up ? -2.5 : 2.5)) + ' ' + pt(Math.min(x + 6, r.right), y);
    }
    return d;
  }

  /** A stroke through the words, a little aslant. */
  function cross(r, seed) {
    var mid = (r.top + r.bottom) / 2;
    var tilt = 1.5 + (seed % 3);
    return 'M' + pt(r.left - 3, mid + tilt) + ' L' + pt(r.right + 3, mid - tilt);
  }

  /** A bracket in the margin left of a paragraph. */
  function bracket(r) {
    var x = r.left - 16;
    return 'M' + pt(x + 7, r.top) + ' C' + pt(x, r.top) + ' ' + pt(x, r.top + 2) + ' ' + pt(x, r.top + 10) +
      ' L' + pt(x, r.bottom - 10) + ' C' + pt(x, r.bottom - 2) + ' ' + pt(x, r.bottom) + ' ' + pt(x + 7, r.bottom);
  }

  /** How far a paragraph's rule wobbles either side of its line, in px. */
  var WOBBLE = 1.2;

  /**
   * A paragraph's bracket in the margin notes (CM7b, 3C and 4A): a gently wavy rule down its
   * height, leaning a touch, with no hooks, never right of x (8 px left of the gutter's contents).
   */
  function rule(r, x, seed) {
    var lean = 2 + (seed % 2);
    var parts = Math.max(2, Math.round((r.bottom - r.top) / 16));
    var side = seed % 2 ? 1 : -1;
    var line = function (t) { return x - 2 * WOBBLE - lean * (1 - t); };
    var d = 'M' + pt(line(0), r.top);
    for (var i = 0; i < parts; i += 1, side = -side) {
      var mid = (i + 0.5) / parts;
      d += ' Q' + pt(line(mid) + side * 2 * WOBBLE, r.top + (r.bottom - r.top) * mid) + ' ' +
        pt(line((i + 1) / parts), r.top + (r.bottom - r.top) * (i + 1) / parts);
    }
    return d;
  }

  /** A curved arrow from the note to its words, with a head pointing at them. */
  function arrow(from, to) {
    var c1 = { x: from.x - (from.x - to.x) * 0.4, y: from.y };
    var c2 = { x: to.x + (from.x - to.x) * 0.25, y: to.y + (from.y - to.y) * 0.5 };
    var angle = Math.atan2(to.y - c2.y, to.x - c2.x);
    var head = function (turn) { return pt(to.x - Math.cos(angle + turn) * 10, to.y - Math.sin(angle + turn) * 10); };
    return 'M' + pt(from.x, from.y) + ' C' + pt(c1.x, c1.y) + ' ' + pt(c2.x, c2.y) + ' ' + pt(to.x, to.y) +
      ' M' + head(0.45) + ' L' + pt(to.x, to.y) + ' M' + head(-0.45) + ' L' + pt(to.x, to.y);
  }

  var WriteOnMarginNotes = {
    STYLES: STYLES,
    PENS: PENS,
    MARGIN_ROOM: MARGIN_ROOM,
    style: style,
    pen: pen,
    shows: shows,
    mark: mark,
    question: question,
    source: source,
    notes: notes,
    tally: tally,
    locate: locate,
    room: room,
    placement: placement,
    stack: stack,
    FIGURE_HEIGHT: FIGURE_HEIGHT,
    circle: circle,
    oval: oval,
    rule: rule,
    wavy: wavy,
    cross: cross,
    bracket: bracket,
    arrow: arrow
  };

  root.WriteOnMarginNotes = WriteOnMarginNotes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMarginNotes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
