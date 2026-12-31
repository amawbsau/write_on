/*
 * Write_On's gaps round a note to develop (ADR 0097): where a note is out of sight, in Write or on paper, the
 * space that went with it goes too, so there is no double space and none before a full stop. Each such space is
 * put in a span of its own, which the stylesheets hide with the note; the page's text, and so the draft, is
 * unchanged. Which spaces those are is src/flow-marks.js's. Every node is passed in.
 */
(function (root) {
  'use strict';

  var FlowMarks = root.WriteOnFlowMarks;

  /** What shows no words where notes are out of sight: a side note's have a text of their own. */
  var SKIPPED = '.wo-ghost, .wo-ghost-gap, .wo-term-mark, .wo-alt-dots, .wo-alt-badge, .wo-alt-chord-tag';
  /** What stands in the line as one thing, whatever is in it. */
  var WHOLE = '.wo-math, .wo-inline-image';
  var ONLY = 'is-only-develop'; // a side or margin note that is only a note to develop

  function all(box, selector) { return Array.from(box.querySelectorAll(selector)); }

  /** What an element shows: { node, text } for each text in it, a note to develop as the one letter GONE. */
  function wordsOfElement(element) {
    if (element.matches(SKIPPED)) return [];
    if (element.matches('.wo-develop') || element.classList.contains(ONLY)) return [{ node: null, text: FlowMarks.GONE }];
    if (element.matches('.wo-note')) return [];
    if (element.matches(WHOLE)) return [{ node: null, text: '\uFFFC' }];
    return element.tagName === 'BR' ? [{ node: null, text: '\n' }] : wordsIn(element);
  }

  function wordsIn(box) {
    return Array.from(box.childNodes).reduce(function (out, node) {
      if (node.nodeType === 3) return out.concat({ node: node, text: node.data });
      return node.nodeType === 1 ? out.concat(wordsOfElement(node)) : out;
    }, []);
  }

  /** The space at a place in a text, put in a span of its own. */
  function setApart(node, at) {
    var space = node.splitText(at);
    space.splitText(1);
    var gap = node.ownerDocument.createElement('span');
    gap.className = 'wo-develop-gap';
    space.replaceWith(gap);
    gap.appendChild(space);
  }

  function closeLine(line) {
    var words = wordsIn(line);
    var text = words.map(function (w) { return w.text; }).join('');
    FlowMarks.spacesWith(text).sort(function (a, b) { return b - a; }).forEach(function (at) {
      var before = 0;
      var on = words.find(function (w) {
        before += w.text.length;
        return at < before;
      });
      setApart(on.node, at - before + on.text.length);
    });
  }

  function isOnlyNotes(body) {
    var text = wordsIn(body).map(function (w) { return w.text; }).join('');
    return text.indexOf(FlowMarks.GONE) !== -1 && !text.split(FlowMarks.GONE).join('').trim();
  }

  /** The spaces that go with the notes of a place set apart, those in its side notes first. */
  function close(box) {
    all(box, '.wo-note').forEach(function (note) {
      var body = note.querySelector('.wo-note-body');
      closeLine(body);
      note.classList.toggle(ONLY, isOnlyNotes(body));
    });
    closeLine(box);
  }

  /** Everything under a node as it was: a letter typed in such a span is a letter of the text again. */
  function open(node) {
    all(node, '.wo-develop-gap').forEach(function (gap) {
      var beside = gap.parentNode;
      gap.replaceWith(gap.ownerDocument.createTextNode(gap.textContent));
      beside.normalize();
    });
    all(node, '.' + ONLY).forEach(function (note) { note.classList.remove(ONLY); });
  }

  root.WriteOnNoteGaps = { close: close, open: open };
})(globalThis);
