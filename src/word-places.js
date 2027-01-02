/*
 * Write_On's words on the page, for a drag (src/drop-ui.js) and for Cut, Copy and Paste (src/clip-ui.js): the
 * places to write, what a selection takes with it, and typing into a text field (stream #188, drop-words and
 * cut-keeps). A place to write is a paragraph, a code block or a table's cell. Every node is passed in.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns;
  var FlowMarks = root.WriteOnFlowMarks;

  var Core = root.WriteOnCore;
  var Drops = root.WriteOnDrops;

  var PLACES = '#editorContainer .wo-editable, #editorContainer .wo-cell';
  var PIECES = '.wo-alt, .wo-ghost, .wo-ghost-piece, .wo-note, .wo-cite, .wo-math, .wo-inline-image';
  /** Ghosted words that can be typed in (ADR 0098): not those out of sight in Write. */
  var OPEN_GHOST = '.wo-ghost:not([contenteditable="false"])';
  /** The fields whose text is Markdown, as the working .md writes it: Overflow's, and Source. */
  var MARKDOWN_FIELDS = '#overflowInput, .wo-card-editor, #sourceTextarea';

  function elementOf(node) { return node && node.nodeType === 3 ? node.parentElement : node; }

  /** The nearest element round a node that matches, or null. */
  function around(node, selector) {
    var element = elementOf(node);
    return element && element.closest ? element.closest(selector) : null;
  }

  /** The place to write a node is in, or null. */
  function placeOf(node) { return around(node, PLACES); }

  /** Whether an element is one of the page's own pieces. */
  function isPiece(element) { return element.matches(PIECES); }

  function isField(node) { return Boolean(node) && /^(INPUT|TEXTAREA)$/.test(node.tagName); }

  function takesMarkdown(field) { return field.matches(MARKDOWN_FIELDS); }

  function isCell(box) { return box.classList.contains('wo-cell'); }

  function isCode(box) { return box.classList.contains('wo-code'); }

  function letters(text) { return text.replace(/[\u200B\u2060]/g, ''); }

  function rangeOf(startNode, startOffset, endNode, endOffset) {
    var range = startNode.ownerDocument.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
  }

  /** The words that show before a range in its place, and after it. */
  function shownBeside(box, range) {
    return {
      before: letters(rangeOf(box, 0, range.startContainer, range.startOffset).toString()),
      after: letters(rangeOf(range.endContainer, range.endOffset, box, box.childNodes.length).toString())
    };
  }

  /** The page's own piece round a node (a take, ghosted words, a note, a citation, maths, a picture), the outermost where one holds another, or null. */
  function pieceRound(node, box) {
    var piece = null;
    for (var element = elementOf(node); element && element !== box; element = element.parentElement) {
      if (element.matches(PIECES)) piece = element;
    }
    return piece;
  }

  function isOpenGhost(element) { return element.matches(OPEN_GHOST); }

  /** Whether an element is one of the page's own pieces that the caret stays out of: any but ghosted words that can be typed in. */
  function isLocked(element) { return element.matches(PIECES) && !isOpenGhost(element); }

  /** The piece round a node that the caret stays out of, the outermost, or null. */
  function lockedRound(node, box) {
    var piece = null;
    for (var element = elementOf(node); element && element !== box; element = element.parentElement) {
      if (isLocked(element)) piece = element;
    }
    return piece;
  }

  /** The ghosted words round a node that can be typed in, or null. */
  function ghostRound(node) { return around(node, OPEN_GHOST); }

  /** The sign round a node that is written with a backslash, or null. */
  function signRound(node) { return around(node, '.wo-esc'); }

  /** The ghosted words in a place that can be typed in, in order. */
  function openGhosts(box) { return Array.from(box.querySelectorAll(OPEN_GHOST)); }

  /**
   * What moving a range takes: each piece it reaches into, whole; and where it is all the words of a link
   * or of bold, the link or the bold too, so its address goes with it. With `open`, part of the ghosted words
   * that can be typed in is only that part.
   */
  function takenBy(box, range, open) {
    var grown = range.cloneRange();
    var round = open ? lockedRound : pieceRound;
    var starts = round(grown.startContainer, box);
    var ends = round(grown.endContainer, box);
    if (starts) grown.setStartBefore(starts);
    if (ends) grown.setEndAfter(ends);
    for (var mark = elementOf(grown.commonAncestorContainer); mark && mark !== box; mark = mark.parentElement) {
      var beside = shownBeside(mark, grown);
      if (beside.before || beside.after) break;
      grown.selectNode(mark);
    }
    return grown;
  }

  /** Whether the words hold more than words: a take, a note, a link, a picture, a note to develop, a term. */
  function holdsPieces(range) {
    return Boolean(range.cloneContents().querySelector(PIECES + ', a, .wo-develop, .wo-term'));
  }

  /** Whether the words hold a take, ghosted words or a note: another app is then given the HTML of what shows (shownHtml). */
  function holdsMoreThanShows(range) {
    return Boolean(range.cloneContents().querySelector('.wo-alt, .wo-ghost, .wo-note'));
  }

  /** The words without their hard line breaks, for a heading or a list's item; a take or a note keeps its own. */
  function onOneLine(md) {
    return Core.parseInlineTokens(md).map(function (tok) {
      return tok.kind === 'text' ? Drops.oneLine(tok.value) : Core.serializeInlineTokens([tok]);
    }).join('');
  }

  /** `text` in place of what is selected in a field, told to the app as typing is, by the browser's own editing where it can: the field's Undo then takes it back. */
  function typeInField(field, text) {
    var doc = field.ownerDocument;
    var done = doc.execCommand && doc.execCommand(text ? 'insertText' : 'delete', false, text);
    if (done) return;
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
    field.dispatchEvent(new doc.defaultView.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  }

  /* ---- Raised and lowered words as plain text ---- */

  // A sup with a class is a count or a note's number.
  var MARKS = 'sup:not([class]), sub';

  function marksIn(box, range) {
    return Array.from(box.querySelectorAll(MARKS)).filter(function (mark) { return range.intersectsNode(mark); });
  }

  /** The range with each raised or lowered word it takes part of taken whole, so its mark goes with it. */
  function withMarks(box, range) {
    var grown = range.cloneRange();
    marksIn(box, range).forEach(function (mark) {
      if (mark.contains(grown.startContainer)) grown.setStartBefore(mark);
      if (mark.contains(grown.endContainer)) grown.setEndAfter(mark);
    });
    return grown;
  }

  function textNodes(element) {
    var walker = element.ownerDocument.createTreeWalker(element, 4); // NodeFilter.SHOW_TEXT
    var out = [];
    for (var node = walker.nextNode(); node; node = walker.nextNode()) out.push(node);
    return out;
  }

  /** Write a raised or lowered word's digits and signs as characters, noting what was there; a word with any other letter is left. */
  function writeCharacters(mark, was) {
    var script = mark.tagName.toLowerCase();
    if (InlineRuns.charactersFor(script, letters(mark.textContent)) === null) return;
    textNodes(mark).forEach(function (node) {
      was.push([node, node.data]);
      // One character for one, so a place in the words stays the place it was.
      node.data = Array.from(node.data, function (ch) { return InlineRuns.charactersFor(script, ch) || ch; }).join('');
    });
  }

  /**
   * `read()` while the raised and lowered digits and signs the range takes are written as characters (m², CO₂),
   * as plain text takes them (ADR 0096). The page and the range are left as they were.
   */
  function asCharacters(box, range, read) {
    var ends = [range.startContainer, range.startOffset, range.endContainer, range.endOffset];
    var put = function () {
      range.setStart(ends[0], ends[1]);
      range.setEnd(ends[2], ends[3]);
      var selection = box.ownerDocument.defaultView.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    };
    var was = [];
    marksIn(box, range).forEach(function (mark) { writeCharacters(mark, was); });
    if (!was.length) return read();
    put(); // writing in a text puts a range's end in it back at its start
    var out = read();
    was.forEach(function (one) { one[0].data = one[1]; });
    put();
    return out;
  }

  /* ---- A selection as HTML for other apps ---- */

  /** What may stand on an element given to another app: what shows, and nothing of the page's own. */
  var GIVEN = /^(?:href|src|alt|xmlns)$/;
  var LOOKS = ['color', 'background-color', 'font-family', 'font-size', 'font-style', 'font-weight', 'text-decoration-line', 'vertical-align', 'white-space'];

  /** An element's look; an equation's parts have their line's. */
  function styleOf(node, parentStyle) {
    return /MathML$/.test(node.namespaceURI) ? parentStyle : node.ownerDocument.defaultView.getComputedStyle(node);
  }

  /** Whether an element isn't seen on the page, an equation's source among them. */
  function outOfSight(node, style) {
    return node.tagName === 'annotation' || style.display === 'none' || style.visibility === 'hidden' || style.getPropertyValue('user-select') === 'none';
  }

  /** The part of a text node that is in the range. */
  function textIn(node, range) {
    var from = node === range.startContainer ? range.startOffset : 0;
    var to = node === range.endContainer ? range.endOffset : node.nodeValue.length;
    return node.ownerDocument.createTextNode(letters(node.nodeValue.slice(from, to)));
  }

  /** A copy of an element, with the look it has on the page where that isn't its parent's, and no more of the page's own. */
  function bare(node, style, parentStyle) {
    var copy = node.cloneNode(false);
    Array.from(copy.attributes).forEach(function (a) { if (!GIVEN.test(a.name)) copy.removeAttribute(a.name); });
    LOOKS.forEach(function (look) {
      var value = style.getPropertyValue(look);
      if (value && (!parentStyle || parentStyle.getPropertyValue(look) !== value)) copy.style.setProperty(look, value);
    });
    return copy;
  }

  /* A note to develop never leaves the app with the words round it, nor a term's brackets (ADR 0097). */

  /** The words of a selection as another app is given them, from `words`, what the browser says they are, and `md`, their Markdown. A note chosen by itself is given as it is. */
  function givenWords(words, md) {
    if (Core.withoutMarks(md) === md) return words;
    var given = Core.withoutMarks(words);
    return given.trim() ? given : words;
  }

  /** The words in a text node of code are as they are; of any other, its notes are each GONE and its terms words. */
  function markGone(node) {
    if (!node.parentElement || node.parentElement.closest('code')) return;
    var at = 0;
    var text = node.data;
    var out = InlineRuns.notesIn(text).reduce(function (before, note) {
      var part = text.slice(at, note.start) + FlowMarks.GONE;
      at = note.end;
      return before + part;
    }, '') + text.slice(at);
    node.data = InlineRuns.withoutTerms(out);
  }

  /** What was copied for another app without its notes and its terms' brackets, or as it is when there was nothing else. */
  function withoutMarks(line) {
    var copy = line.cloneNode(true);
    var nodes = textNodes(copy);
    nodes.forEach(markGone);
    var text = nodes.map(function (node) { return node.data; }).join('');
    var spaces = FlowMarks.spacesWith(text);
    var from = 0;
    nodes.forEach(function (node) {
      var words = node.data;
      node.data = words.split('').filter(function (ch, i) { return ch !== FlowMarks.GONE && spaces.indexOf(from + i) === -1; }).join('');
      from += words.length;
    });
    return copy.textContent.trim() || copy.querySelector('img, math') ? copy : line;
  }

  function copyOf(node, range, parentStyle) {
    if (node.nodeType === 3) return textIn(node, range);
    if (node.classList && node.classList.contains('wo-term-mark')) return null;
    var style = node.nodeType === 1 ? styleOf(node, parentStyle) : null;
    if (!style || outOfSight(node, style)) return null;
    var copy = bare(node, style, parentStyle);
    Array.from(node.childNodes).forEach(function (child) {
      var part = range.intersectsNode(child) ? copyOf(child, range, style) : null;
      if (part) copy.appendChild(part);
    });
    return node.hasChildNodes() && !copy.hasChildNodes() ? null : copy;
  }

  /** What a range of a place shows, as HTML: its words, links and pictures as they look, and nothing out of sight. */
  function shownHtml(box, range) {
    var copy = copyOf(box, range, null);
    if (!copy) return '';
    var line = box.ownerDocument.createElement('span');
    line.setAttribute('style', copy.getAttribute('style') || '');
    line.append.apply(line, Array.from(copy.childNodes));
    return (FlowMarks.mayHold(line.textContent) ? withoutMarks(line) : line).outerHTML;
  }

  /** The words some HTML shows, on one line. Read apart from the page, so nothing in it loads or runs. */
  function wordsInHtml(html) {
    return new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  }

  root.WriteOnWordPlaces = {
    asCharacters: asCharacters,
    givenWords: givenWords,
    withMarks: withMarks,
    holdsPieces: holdsPieces,
    holdsMoreThanShows: holdsMoreThanShows,
    isCell: isCell,
    isCode: isCode,
    isField: isField,
    isPiece: isPiece,
    isLocked: isLocked,
    isOpenGhost: isOpenGhost,
    lockedRound: lockedRound,
    ghostRound: ghostRound,
    openGhosts: openGhosts,
    signRound: signRound,
    letters: letters,
    onOneLine: onOneLine,
    pieceRound: pieceRound,
    placeOf: placeOf,
    rangeOf: rangeOf,
    shownBeside: shownBeside,
    shownHtml: shownHtml,
    takenBy: takenBy,
    takesMarkdown: takesMarkdown,
    textNodes: textNodes,
    typeInField: typeInField,
    wordsInHtml: wordsInHtml
  };
})(globalThis);
