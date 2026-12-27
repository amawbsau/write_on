/*
 * Write_On's paragraph read back from the page (ADR 0037; stream #188, app-split step 6 part 27): the
 * Markdown of a block's editable, which is what typing stores, and of a piece of it; Shift+Enter's hard
 * break; a paragraph cut at a selection; and a selection's place counted in the letters that show, so it
 * can be put back once the paragraph is drawn again. What draws a paragraph is src/inline-render-ui.js.
 * What these read is pinned by tests/inline-read-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before init and before every
 * part that is handed one of these. It and what draws a paragraph need each other: this one is installed
 * first, and asks for the other's functions through `app` when it reads.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Emphasis = root.WriteOnEmphasis;
  var Formats = root.WriteOnFormats;
  var Notes = root.WriteOnNotes;

  /** Text without the zero-width characters the page puts in for the caret. */
  function letters(text) { return (text || '').replace(/[\u200B\u2060]/g, ''); }

  function has(element, className) { return element.classList.contains(className); }

  /** The place in `classNames` of the first the element has, or -1. Asked of every element at every letter typed: most have no class. */
  function firstClass(element, classNames) {
    var own = element.classList;
    if (!own.length) return -1;
    for (var i = 0; i < classNames.length; i += 1) {
      if (own.contains(classNames[i])) return i;
    }
    return -1;
  }

  function hasAny(element, classNames) { return firstClass(element, classNames) !== -1; }

  /* What each of the page's own pieces is written as: from what it keeps, never from what it shows. */

  function kept(node, name) { return decodeURIComponent(node.getAttribute(name) || ''); }

  function takeMarkdown(node) {
    var options = [];
    try {
      options = JSON.parse(decodeURIComponent(node.getAttribute('data-options') || '%5B%5D'));
    } catch (_) {
      options = [];
    }
    var tok = { kind: 'alt', options: options, active: parseInt(node.getAttribute('data-active') || '0', 10) || 0 };
    var group = node.getAttribute('data-chord');
    if (group) tok.chordGroup = group;
    return Core.serializeInlineTokens([tok]);
  }

  function mathMarkdown(node) {
    var mark = node.getAttribute('data-math-display') === '1' ? '$$' : '$';
    return mark + kept(node, 'data-math-tex') + mark;
  }

  function imageMarkdown(node) {
    return '![' + kept(node, 'data-img-alt').replace(/[[\]\r\n]/g, ' ').trim() + '](' + kept(node, 'data-img-src') + ')';
  }

  /** What writes each piece, in the order they are looked for. */
  var PIECES = [
    ['wo-alt', takeMarkdown],
    ['wo-ghost', function (node) { return '{~~' + kept(node, 'data-ghost-text') + '~~}'; }],
    ['wo-note', function (node) { return Notes.markup(node.getAttribute('data-note-style'), kept(node, 'data-note-text')); }],
    ['wo-cite', function (node) { return kept(node, 'data-cite'); }],
    ['wo-math', mathMarkdown],
    ['wo-inline-image', imageMarkdown]
  ];
  var PIECE_CLASSES = PIECES.map(function (piece) { return piece[0]; });

  function between(mark) {
    return function (inner) { return mark + inner + mark; };
  }

  /** What each element's words are written in; one with no words is written as the spaces it holds. */
  var TAGS = {
    STRONG: between('**'), B: between('**'), EM: between('*'), I: between('*'),
    S: between('~~'), DEL: between('~~'), STRIKE: between('~~'),
    CODE: function (inner) { return Formats.codeSpan(inner); }
  };

  /** An element's words, `inner`, in the Markdown of the element. */
  function wrapped(node, inner) {
    if (node.tagName === 'A') return linkMarkdown(node, inner);
    if (!inner.trim()) return inner;
    if (TAGS[node.tagName]) return TAGS[node.tagName](inner);
    return has(node, 'wo-newthought') ? '[' + inner + ']{.newthought}' : inner;
  }

  /** A link's Markdown from the page: [words](address), brackets in the words escaped; its words alone when it has no address. */
  function linkMarkdown(node, inner) {
    var href = node.getAttribute('data-href') || node.getAttribute('href') || '';
    if (!href || !inner.trim()) return inner;
    return '[' + inner.replace(/([[\]])/g, '\\$1') + '](' + href + ')';
  }

  /** The Markdown of one node of the paragraph and everything in it. A line break the browser put in is nothing. */
  function markdownOf(node) {
    if (node.nodeType === 3) return letters(node.nodeValue);
    if (node.nodeType !== 1) return '';
    var piece = firstClass(node, PIECE_CLASSES);
    if (piece !== -1) return PIECES[piece][1](node);
    if (node.tagName === 'BR') return has(node, 'wo-br') ? '\\\n' : '';
    if (has(node, 'wo-esc')) return Formats.escapeMarks(node.textContent);
    return wrapped(node, joinChildren(node));
  }

  var RUN_TAGS = { STRONG: 'b', B: 'b', EM: 'i', I: 'i' };

  /** 'b' for bold, 'i' for italic, '' for any other node. */
  function runTag(node) { return (node.nodeType === 1 && RUN_TAGS[node.tagName]) || ''; }

  /** Whether a run ending `out` and the next, `md`, both marked `mark` (and neither bold italic), join into one. */
  function runsJoin(out, md, mark) {
    return out.slice(-mark.length) === mark && md.slice(0, mark.length) === mark && out.slice(-3) !== '***' && md.slice(0, 3) !== '***';
  }

  /** A node's children's Markdown; bold (or italic) beside bold joins into one run, so a bold link in bold words stays **go [here](…)**. */
  function joinChildren(parent) {
    var out = '';
    var prevTag = '';
    for (var i = 0; i < parent.childNodes.length; i += 1) {
      var child = parent.childNodes[i];
      var md = markdownOf(child);
      var tag = runTag(child);
      var mark = tag === 'b' ? '**' : '*';
      out = tag && tag === prevTag && runsJoin(out, md, mark) ? out.slice(0, -mark.length) + md.slice(mark.length) : out + md;
      prevTag = tag;
    }
    return out;
  }

  var KEPT_WHOLE = PIECE_CLASSES.concat(['wo-esc', 'wo-newthought', 'wo-br']);
  var KEPT_WHOLE_TAGS = { A: true, CODE: true, S: true, DEL: true, STRIKE: true };

  /** Whether the writer keeps an element's Markdown whole rather than reading its words. */
  function keptWhole(node) { return KEPT_WHOLE_TAGS[node.tagName] || hasAny(node, KEPT_WHOLE); }

  /**
   * The paragraph as pieces for Emphasis.write (slice M3): its words with their bold and italic,
   * and everything else (links, code, escapes, notes, takes) as the Markdown markdownOf writes for it.
   * Spans that only mark words (Find, the Lab, spelling) are looked through.
   */
  function flatten(parent, style, pieces) {
    for (var i = 0; i < parent.childNodes.length; i += 1) {
      var child = parent.childNodes[i];
      var tag = runTag(child);
      if (child.nodeType === 3) {
        pieces.push({ text: markdownOf(child), bold: style.bold, italic: style.italic });
      } else if (tag) {
        flatten(child, { bold: style.bold || tag === 'b', italic: style.italic || tag === 'i' }, pieces);
      } else if (child.nodeType === 1 && !keptWhole(child)) {
        flatten(child, style, pieces);
      } else {
        pieces.push({ md: markdownOf(child), bold: style.bold, italic: style.italic });
      }
    }
    return pieces;
  }

  /**
   * The Markdown of a paragraph's nodes, or of a piece of one. `standard` (a whole paragraph only)
   * writes bold and italic nested the standard way with the spaces outside the marks (slice M3);
   * a piece keeps its edge spaces inside, so pieces joined back together keep their looks.
   */
  function serializeDomNodes(rootNode, standard) {
    var written = standard ? Emphasis.write(flatten(rootNode, { bold: false, italic: false }, []), Core.INLINE_ATOMS) : null;
    return written !== null ? written : joinChildren(rootNode);
  }

  /*
   * HTML the page never draws, which a browser puts in by itself: what its own menu or dictation enters, a
   * drag by touch, what its undo brings back. Words that a block element or a plain br parts are read back
   * with a space between them. A br beside no words, or beside a space, is one browsers leave while someone
   * types, and is nothing.
   */

  /** Whether a node is an element that parts words: one on a line of its own, or a browser's own br. */
  function partsWords(node) {
    return node.tagName === 'BR' ? !has(node, 'wo-br') : Formats.onOwnLine(node.tagName);
  }

  /** Whether there is any such element in the paragraph. Asked at every letter typed: a selector of all their names takes three times as long. */
  function holdsParting(editable) {
    var all = editable.getElementsByTagName('*');
    for (var i = 0; i < all.length; i += 1) {
      if (partsWords(all[i])) return true;
    }
    return false;
  }

  /** Put a space at each place in `rootNode` where only such an element parts two words. The spaces put in. */
  function partWords(rootNode) {
    var spaces = [];
    var last = ''; // the last character before here
    var gap = null; // where the first such element since then stands
    function parted(parent, before) {
      if (/\S/.test(last) && !gap) gap = { parent: parent, before: before };
    }
    function words(text) {
      if (gap && /^\S/.test(text)) spaces.push(gap.parent.insertBefore(document.createTextNode(' '), gap.before));
      gap = null;
      last = text.slice(-1);
    }
    function walkChildren(node) {
      for (var child = node.firstChild; child; child = child.nextSibling) walk(child);
    }
    function walkElement(node) {
      if (hasAny(node, PIECE_CLASSES)) return words('.'); // any letter: a piece is read whole
      if (node.tagName === 'BR') return has(node, 'wo-br') ? words('\n') : parted(node.parentNode, node);
      var own = Formats.onOwnLine(node.tagName);
      if (own) parted(node.parentNode, node);
      walkChildren(node);
      return own && parted(node.parentNode, node.nextSibling);
    }
    function walk(node) {
      if (node.nodeType === 1) return void walkElement(node);
      var text = node.nodeType === 3 ? letters(node.nodeValue) : '';
      if (text) words(text);
    }
    walkChildren(rootNode);
    return spaces;
  }

  /** The same place, [node, offset], once `spaces` are in: one put in just there comes after it. */
  function pastSpaces(place, spaces) {
    return spaces.reduce(function (at, space) {
      var before = space.parentNode === at[0] && Array.prototype.indexOf.call(at[0].childNodes, space) < at[1];
      return before ? [at[0], at[1] + 1] : at;
    }, place);
  }

  function rangeOf(from, to) {
    var range = document.createRange();
    range.setStart(from[0], from[1]);
    range.setEnd(to[0], to[1]);
    return range;
  }

  /** The element, or, when a browser has parted words in it, a copy of it with them spaced. */
  function spacedCopy(editable) {
    if (!holdsParting(editable)) return editable;
    var copy = editable.cloneNode(true);
    partWords(copy);
    return copy;
  }

  /** The page's own piece (a take, ghosted words, a note, a citation, maths, a picture) the node is in, or null. */
  function findAtomicTokenInEditable(node, editable) {
    var cur = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
    while (cur && cur !== editable) {
      if (hasAny(cur, PIECE_CLASSES)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  /** The range, or one that takes in whole any piece either of its ends is inside. */
  function roundPieces(range, editable) {
    var whole = range.cloneRange();
    var startAtom = findAtomicTokenInEditable(whole.startContainer, editable);
    var endAtom = findAtomicTokenInEditable(whole.endContainer, editable);
    if (startAtom) whole.setStartBefore(startAtom);
    if (endAtom) whole.setEndAfter(endAtom);
    return whole;
  }

  var AROUND_WORDS = { STRONG: true, B: true, EM: true, I: true, CODE: true };

  /** A copy of what the range holds, in the bold, italic and code it is cut out of. */
  function copyInStyle(range, editable) {
    var copy = document.createElement('div');
    copy.appendChild(range.cloneContents());
    var ancestor = range.commonAncestorContainer;
    if (ancestor.nodeType !== 1) ancestor = ancestor.parentElement;
    while (ancestor && ancestor !== editable) {
      if (AROUND_WORDS[ancestor.tagName]) {
        var wrap = document.createElement(ancestor.tagName);
        while (copy.firstChild) wrap.appendChild(copy.firstChild);
        copy.appendChild(wrap);
      }
      ancestor = ancestor.parentElement;
    }
    return copy;
  }

  /* A selection's place, counted in the letters that show: what is drawn beside the words isn't counted. */

  var CHROME = ['wo-alt-badge', 'wo-alt-dots', 'wo-alt-chord-tag', 'wo-inline-image-caption', 'wo-inline-image-missing', 'wo-math'];

  function isIgnoredEditableChrome(node) { return Boolean(node) && node.nodeType === 1 && hasAny(node, CHROME); }

  function isVisibleTextNodeInEditable(textNode, editable) {
    var cur = textNode.parentElement;
    while (cur && cur !== editable) {
      if (isIgnoredEditableChrome(cur)) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  /** Visit the node's first `most` children until one of the visits says it is done; whether one did. */
  function visit(node, most, walk) {
    for (var i = 0; i < most && i < node.childNodes.length; i += 1) {
      if (walk(node.childNodes[i])) return true;
    }
    return false;
  }

  /** How many letters show before a place in the paragraph. */
  function measureVisibleOffsetAtBoundary(editable, targetContainer, targetOffset) {
    var count = 0;
    /** The last node, counted as far as the place. */
    function last(node) {
      if (node.nodeType === 3) count += letters((node.nodeValue || '').slice(0, targetOffset)).length;
      else visit(node, targetOffset, walk);
      return true;
    }
    function walk(node) {
      if (node === targetContainer) return last(node);
      if (node.nodeType === 3) {
        if (isVisibleTextNodeInEditable(node, editable)) count += letters(node.nodeValue).length;
        return false;
      }
      return node.nodeType === 1 && !isIgnoredEditableChrome(node) && visit(node, node.childNodes.length, walk);
    }
    walk(editable);
    return count;
  }

  /** Where in the text the letter after `want` letters that show is. */
  function offsetAfter(text, want) {
    var seen = 0;
    var at = 0;
    while (at < text.length && seen < want) {
      if (letters(text[at])) seen += 1;
      at += 1;
    }
    return at;
  }

  /** The place `targetChars` letters that show into the paragraph; past them all, the end of the last. */
  function resolveVisibleOffsetBoundary(editable, targetChars) {
    var before = 0;
    var place = { node: editable, offset: 0 };
    /** Whether the place is in this text; if not, the end of it is the best yet. */
    function inText(node) {
      var text = node.nodeValue || '';
      var shown = letters(text).length;
      var here = targetChars <= before + shown;
      place = { node: node, offset: here ? offsetAfter(text, targetChars - before) : text.length };
      before += shown;
      return here;
    }
    function walk(node) {
      if (node.nodeType === 3) return inText(node);
      return node.nodeType === 1 && !isIgnoredEditableChrome(node) && visit(node, node.childNodes.length, walk);
    }
    walk(editable);
    return place;
  }

  function install(app) {
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var updateSelectionToolbar = app.updateSelectionToolbar;

    /** What a block's editable holds, as it is stored. */
    function serializeEditableDom(editable) {
      if (has(editable, 'wo-code')) return app.codeText(editable);
      var md = app.hiddenQuoteMark(editable) + app.withQuoteClosing(editable, serializeDomNodes(spacedCopy(editable), true));
      return md.replace(/(\\\n)+$/, '');
    }

    /**
     * Shift+Enter in a paragraph or quote (slice M4): a hard line break at the caret, in place of what
     * is selected, the caret after it. At the end, a plain br after it gives the new line its height;
     * the writer leaves that one out. Then the paragraph is stored as any edit stores it.
     */
    function insertHardBreak(editable) {
      var sel = window.getSelection();
      var range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
      if (!range || !editable.contains(range.startContainer)) return;
      pushUndoSnapshot();
      range.deleteContents();
      var br = app.hardBreakElement();
      range.insertNode(br);
      if (endsEditable(editable, br)) editable.appendChild(document.createElement('br'));
      var after = document.createRange();
      after.setStartAfter(br);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertLineBreak' }));
    }

    /** Whether nothing that shows comes after node in the paragraph. */
    function endsEditable(editable, node) {
      var rest = document.createRange();
      rest.setStartAfter(node);
      rest.setEnd(editable, editable.childNodes.length);
      return rest.toString() === '' && !rest.cloneContents().querySelector('br, img, .wo-math, .wo-inline-image');
    }

    /**
     * The paragraph's Markdown before the range, in it and after it, and the range as it was cut: never
     * inside a piece. The three joined again are what reading it whole gives, words a browser parted included.
     * `apart` is for parts that go to different places (src/drop-ui.js): the spaces at their edges stand outside
     * their bold and italic, which would else not be read as such beside other words.
     */
    function splitEditableSelectionMarkdown(editable, range, apart) {
      var whole = roundPieces(range, editable);
      if (!holdsParting(editable)) return cutAt(editable, whole, apart);
      var from = [whole.startContainer, whole.startOffset];
      var to = [whole.endContainer, whole.endOffset];
      var spaces = partWords(editable);
      var parts = cutAt(editable, rangeOf(pastSpaces(from, spaces), pastSpaces(to, spaces)), apart);
      spaces.forEach(function (space) { space.remove(); });
      parts.range = rangeOf(from, to);
      return parts;
    }

    function cutAt(editable, normRange, apart) {
      var beforeRange = document.createRange();
      beforeRange.setStart(editable, 0);
      beforeRange.setEnd(normRange.startContainer, normRange.startOffset);

      var afterRange = document.createRange();
      afterRange.setStart(normRange.endContainer, normRange.endOffset);
      afterRange.setEnd(editable, editable.childNodes.length);

      return {
        beforeMd: app.hiddenQuoteMark(editable) + serializeDomNodes(beforeRange.cloneContents(), apart),
        selectedMd: serializeDomNodes(copyInStyle(normRange, editable), apart),
        afterMd: app.withQuoteClosing(editable, serializeDomNodes(afterRange.cloneContents(), apart)),
        range: normRange
      };
    }

    /** Select from one count of the letters that show to another; a caret when the second isn't after the first. */
    function selectPlainOffsetRangeInEditable(editable, startChars, endChars) {
      if (!editable) return;
      try {
        editable.focus();
        var startPos = resolveVisibleOffsetBoundary(editable, startChars);
        var endPos = endChars <= startChars ? startPos : resolveVisibleOffsetBoundary(editable, endChars);
        var r = document.createRange();
        r.setStart(startPos.node, startPos.offset);
        r.setEnd(endPos.node, endPos.offset);
        var sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(r);
        }
      } catch (_) {
        // ignore in headless DOM
      }
      updateSelectionToolbar();
    }

    return {
      findAtomicTokenInEditable: findAtomicTokenInEditable,
      insertHardBreak: insertHardBreak,
      measureVisibleOffsetAtBoundary: measureVisibleOffsetAtBoundary,
      selectPlainOffsetRangeInEditable: selectPlainOffsetRangeInEditable,
      serializeDomNodes: serializeDomNodes,
      serializeEditableDom: serializeEditableDom,
      spacedCopy: spacedCopy,
      splitEditableSelectionMarkdown: splitEditableSelectionMarkdown
    };
  }

  root.WriteOnInlineReadUi = { install: install };
})(globalThis);
