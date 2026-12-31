/*
 * Write_On review ink: the Lab's findings by hand
 * A Review setting (issue #42, slice CM7): Tidy, the default, keeps the Lab's findings as cards;
 * By hand draws them on the page as handwritten questions in the margin, in Caveat, with circles,
 * wavy underlines, crossings-out, brackets and arrows to the words, in a pen colour the author
 * picks, each note tagged with its idea's source, and a tally line at the foot. Pure: which mark,
 * which question, which tag, the tally, where a phrase is among a paragraph's text nodes, how the
 * notes stack and the hand-drawn paths. src/app.js measures the page and draws.
 */
(function (root) {
  'use strict';

  var Paths = root.WriteOnShowPaths || require('./show-paths.js');
  var pt = Paths.pt;
  var loop = Paths.loop;
  var GROW = Paths.GROW;
  var circle = Paths.circle;
  var rule = Paths.rule;

  var STYLES = ['tidy', 'hand'];

  /** The pens, in the order offered: the stored id and the name. Their inks are in src/styles/review-ink.css. */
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
    vague: 'circle', slip: 'circle', nearEcho: 'circle',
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
    firstSentence: function (f) { return f.wordCount + ' words to start. Shorter, to get the second read?'; }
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
    vague: 'Ogilvy',
    ending: 'Kahneman, peak-end',
    point: 'Minto, point first',
    passive: 'Orwell',
    filler: 'Strunk & White',
    longSentence: 'Gowers, Plain Words',
    veryLongSentence: 'Gowers, Plain Words',
    buzzword: 'GOV.UK style guide',
    concrete: 'Heath, Made to Stick',
    firstSentence: 'Sugarman, the first sentence'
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
    ['vague', 'vague word', 'vague words'],
    ['point', 'point to lead with', 'points to lead with'],
    ['end', 'weak ending', 'weak endings']
  ];

  function counted(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /** The tally line: what the notes ask, lens by lens, the rest as "more from the Lab". */
  function tally(findings) {
    var by = {};
    var rest = 0;
    var named = TALLY.map(function (t) { return t[0]; });
    findings.forEach(function (f) {
      if (named.indexOf(f.lens) === -1) rest += 1;
      else by[f.lens] = (by[f.lens] || 0) + f.matches.length;
    });
    var parts = TALLY.filter(function (t) { return by[t[0]]; }).map(function (t) { return counted(by[t[0]], t[1], t[2]); });
    if (rest) parts.push(rest + ' more from the Lab');
    return parts;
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

  /** A curved arrow from the note to its words, with a head pointing at them. */
  function arrow(from, to) {
    var c1 = { x: from.x - (from.x - to.x) * 0.4, y: from.y };
    var c2 = { x: to.x + (from.x - to.x) * 0.25, y: to.y + (from.y - to.y) * 0.5 };
    var angle = Math.atan2(to.y - c2.y, to.x - c2.x);
    var head = function (turn) { return pt(to.x - Math.cos(angle + turn) * 10, to.y - Math.sin(angle + turn) * 10); };
    return 'M' + pt(from.x, from.y) + ' C' + pt(c1.x, c1.y) + ' ' + pt(c2.x, c2.y) + ' ' + pt(to.x, to.y) +
      ' M' + head(0.45) + ' L' + pt(to.x, to.y) + ' M' + head(-0.45) + ' L' + pt(to.x, to.y);
  }

  var WriteOnReviewInk = {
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
    arrow: arrow
  };

  root.WriteOnReviewInk = WriteOnReviewInk;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReviewInk;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
