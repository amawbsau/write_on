'use strict';

// What a paragraph shows, letter by letter, read from the page and nothing of the app's own reading
// (tests/format-rule.e2e.test.js, tests/format-rule.journey.test.js): the model the rule for formats is held to.
// `shownLetters` is one function on its own, so Chromium can be given it as text.

/** Paragraphs that hold what formats have lost or changed, and what they can't be put on. */
var LINES = ['The boats came in late and the gulls waited.', 'The **boats came** in *late* and ***the gulls*** waited.', '**The whole of it is bold.**',
  '*[The harbour](https://e.com/h)*', '**[The harbour](https://e.com/h)**', '**~~struck~~**', '*~~struck~~*', '2 \\* 3 \\* 4', 'The $a*b*c$ line, $x^2$.', 'See https://e.com/x**y there.',
  '**The first** `code` word', '**Bold** {now || >later} and `code`', '`all code`', '**`all code`**', '$x$', 'a*b and 2 * 3', '**One** **two**', '*a **b***', 'One *two **three** four* five.',
  '[The *old* quay](https://e.com/q_a*b) at **[night](https://e.com/n)**.', 'A ~~struck *and slanted*~~ line, ~~**then bold**~~.', '[A new]{.newthought} day, ^[a *note*].', '“The gulls *sat* there.”',
  'See [@smith2000, p. 4] and {~~*gone*~~} words.', '**The boats\\\ncame in.**', '', '{one || two}', 'x~y ~~z~~', '__Old__ and _older_ marks.', '`a*b*` and *`c`*'];

/**
 * Each letter in `root` but its spaces, and each piece kept whole, in order: { at: what it is, word: whether bold
 * and italic show on it, chosen: whether `range` holds it, bold, italic, struck, rest: its link's address, and
 * whether it is code or in a new thought }.
 */
function shownLetters(root, range) {
  var PIECES = '.wo-alt, .wo-ghost, .wo-note, .wo-cite, .wo-math, .wo-inline-image';
  var KEPT = ['data-options', 'data-active', 'data-chord', 'data-ghost-text', 'data-note-text', 'data-note-style', 'data-cite', 'data-math-tex', 'data-math-display', 'data-img-src', 'data-img-alt'];
  var out = [];
  var codes = [];
  function isIn(node, tags) {
    for (var at = node.parentElement; at && at !== root; at = at.parentElement) if (tags.indexOf(at.tagName) !== -1) return at;
    return null;
  }
  function add(node, what, word, chosen) {
    var link = isIn(node, ['A']);
    var code = isIn(node, ['CODE']);
    var began = code && codes.indexOf(code) === -1 ? 'code begins' : 'code';
    if (code) codes.push(code);
    var thought = node.parentElement.closest('.wo-newthought');
    out.push({
      at: what, word: word && !code, chosen: chosen,
      bold: Boolean(isIn(node, ['STRONG', 'B'])), italic: Boolean(isIn(node, ['EM', 'I'])), struck: Boolean(isIn(node, ['S', 'DEL', 'STRIKE'])),
      rest: [link ? link.getAttribute('data-href') : '', code ? began : '', thought ? 'thought' : ''].join('|')
    });
  }
  function letters(node) {
    for (var i = 0; i < node.nodeValue.length; i += 1) {
      if (/[\s\u200B\u2060]/.test(node.nodeValue[i])) continue;
      add(node, node.nodeValue[i], true, Boolean(range) && range.comparePoint(node, i) >= 0 && range.comparePoint(node, i + 1) <= 0 && range.comparePoint(node, i) === 0);
    }
  }
  (function walk(node) {
    if (node.nodeType === 3) return void letters(node);
    if (node.nodeType !== 1) return;
    if (node.matches(PIECES)) return void add(node, node.classList[0] + KEPT.map(function (name) { return node.getAttribute(name) || ''; }).join('|'), false, false);
    if (node.tagName === 'BR' && node.classList.contains('wo-br')) return void add(node, 'break', false, false);
    Array.from(node.childNodes).forEach(walk);
  })(root);
  // A line break nothing comes after isn't stored, whatever is done to the paragraph (serializeEditable).
  while (out.length && out[out.length - 1].at === 'break') out.pop();
  // The punctuation after a quote's closing mark takes no format: the mark, not drawn from the text, would go after it.
  var tail = (root.getAttribute('data-quote-tail') || '').replace(/\s/g, '').length;
  for (var i = out.length - tail; i < out.length; i += 1) out[i].word = false;
  // A quote's typed marks, which the page keeps and draws as its own: no format shows on them, and they are still there.
  function kept(name) {
    return (root.getAttribute(name) || '').replace(/\s/g, '').split('').map(function (mark) {
      return { at: mark, word: false, chosen: false, bold: false, italic: false, struck: false, rest: '||' };
    });
  }
  return kept('data-quote-open').concat(out.slice(0, out.length - tail), kept('data-quote-close'), out.slice(out.length - tail));
}

/** How many of the chosen letters aren't as they were to be: those Markdown can't write the format on. */
function kept(before, after, format, on) {
  return before.filter(function (a, i) { return a.word && a.chosen && after[i] && after[i][format] !== on; }).length;
}

/**
 * What is wrong with what `after` shows, given what `before` did, once `format` was put on (or off) what was
 * chosen; '' when the rule holds. `on` null is either, for each letter. A chosen letter may stay as it was: `kept` counts those.
 */
function wrong(before, after, format, on) {
  if (before.length !== after.length) return before.length + ' letters became ' + after.length;
  for (var i = 0; i < before.length; i += 1) {
    var a = before[i];
    var b = after[i];
    if (a.at !== b.at) return 'letter ' + i + ' was ' + a.at + ' and is ' + b.at;
    if (a.rest !== b.rest) return 'letter ' + i + ' (' + a.at + ') was in ' + a.rest + ' and is in ' + b.rest;
    if (!a.word) continue;
    for (var f of ['bold', 'italic', 'struck']) {
      if (f === format && a.chosen && on === null) continue;
      var want = f === format && a.chosen ? on : a[f];
      if (b[f] !== want && b[f] !== a[f]) return 'letter ' + i + ' (' + a.at + ') should ' + (want ? '' : 'not ') + 'be ' + f;
    }
  }
  return '';
}

/** Whether the format goes on: when a chosen word hasn't it. */
function goesOn(letters, format) { return letters.some(function (l) { return l.word && l.chosen && !l[format]; }); }

module.exports = { LINES: LINES, shownLetters: shownLetters, wrong: wrong, kept: kept, goesOn: goesOn };
