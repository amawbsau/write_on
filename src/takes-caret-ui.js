/*
 * Write_On's caret once the takes list closes (fq-34; stream #188, caret-after-takes): straight after the take the
 * list was for, or after the words that were the take, so the next letter typed goes there. The place is found from
 * what the draft and the page hold once the list has closed, never from a count kept from before: the paragraph is
 * drawn aside with a mark after the take, the mark's place among what shows is that of the caret, and the mark put
 * there on a copy must read back as the only change. Where any of that fails, the caret is left as it is.
 * By touch it is left too, as the focus would raise the keyboard; and so is a caret the writer has moved since.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Places = root.WriteOnWordPlaces;

  /** Stands for the letter to come: a private letter, in no draft. */
  var MARK = '\uE00F';
  /** What a piece (a take, ghosted words, a picture) counts as: one letter, whatever it shows. */
  var PIECE = '\uFFFC';
  var NO_WIDTH = /[\u200B\u2060]/;

  /* ---- What a paragraph shows, one unit for each letter, piece and line break ---- */

  function isPiece(node) { return node.nodeType === 1 && Places.isPiece(node); }

  function lettersOf(node) {
    return Array.from({ length: node.length }, function (_, i) { return { sign: node.nodeValue.charAt(i), node: node, at: i + 1 }; })
      .filter(function (unit) { return !NO_WIDTH.test(unit.sign); });
  }

  /** Each thing the element shows, in order: { sign, node, at }, `at` the offset after a letter; a piece has none. */
  function unitsOf(element) {
    return Array.from(element.childNodes).reduce(function (units, node) {
      if (node.nodeType === 3) return units.concat(lettersOf(node));
      if (node.nodeType !== 1) return units;
      if (isPiece(node)) return units.concat({ sign: PIECE, node: node });
      if (node.tagName === 'BR') return node.classList.contains('wo-br') ? units.concat({ sign: '\n', node: node }) : units;
      return units.concat(unitsOf(node));
    }, []);
  }

  function signsOf(units) { return units.map(function (unit) { return unit.sign; }).join(''); }

  /**
   * A take's words with the mark after them; where they end in bold or the like, inside its marks too, for
   * what is joined to the words beside it once it is no longer a take.
   */
  function markedWords(words) {
    var inside = /[^*~^][*~^]+$/.test(words) && !/[*~^]$/.test(Core.stripMarkdownFormatting(words));
    return [words + MARK].concat(inside ? words.replace(/[*~^]+$/, MARK + '$&') : []);
  }

  /** A take or ghosted words as a note, when a paragraph is only drawn to be counted: a piece all the same, and one that uses up no id. */
  function asNote(token) {
    return token.kind === 'alt' || token.kind === 'ghost' ? { kind: 'note', style: 'side', text: 'x' } : token;
  }

  /* ---- The caret's place ---- */

  /** The space beside ghosted words, which Write hides with them: a letter typed in it would not show. */
  function gapRound(node) { return node.parentElement.closest('.wo-ghost-gap'); }

  /** The start of the text at `next`, or, where that is a piece, an element or nothing, of a hidden space put in before it. */
  function startOfText(parent, next) {
    if (next && next.nodeType === 3 && next.length) return { node: next, at: 0 };
    return { node: parent.insertBefore(document.createTextNode('\u200B'), next), at: 1 };
  }

  /** Where the caret goes for a letter typed straight after `unit`; with none, at the paragraph's start. */
  function placeAfter(editable, unit) {
    if (!unit) return startOfText(editable, editable.firstChild);
    var gap = gapRound(unit.node);
    if (unit.at && !gap) return { node: unit.node, at: unit.at };
    var last = gap || unit.node;
    return startOfText(last.parentNode, last.nextSibling);
  }

  /** The way down to a node, as places among children, so that it can be found in a copy. */
  function wayTo(node, box) {
    if (node === box) return [];
    return wayTo(node.parentNode, box).concat(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
  }

  function copyWithMark(editable, place) {
    var copy = editable.cloneNode(true);
    var text = wayTo(place.node, editable).reduce(function (node, i) { return node.childNodes[i]; }, copy);
    text.insertData(place.at, MARK);
    return copy;
  }

  /* ---- The caret as it is ---- */

  /** The selection in the paragraph that has the focus; null when it is elsewhere. */
  function liveRange() {
    var sel = window.getSelection();
    var range = sel.rangeCount ? sel.getRangeAt(0) : null;
    var box = range && Places.placeOf(range.startContainer);
    return box && box === document.activeElement ? range : null;
  }

  function isOnPiece(range) { return Boolean(range.collapsed && Places.lockedRound(range.startContainer, Places.placeOf(range.startContainer))); }

  /** The caret there, where a letter can be typed; null for words chosen, or a caret on a piece. */
  function liveCaret() {
    var range = liveRange();
    return range && range.collapsed && !isOnPiece(range) ? range : null;
  }

  function isSame(a, b) {
    return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }

  /** The take the caret is straight after, or null: nothing that shows is between them. */
  function takeBehind(caret, editable) {
    var takes = Array.from(editable.querySelectorAll('.wo-alt'));
    return takes.reverse().find(function (take) {
      var between = document.createRange();
      between.setStartAfter(take);
      if (between.comparePoint(caret.startContainer, caret.startOffset) === -1) return false;
      between.setEnd(caret.startContainer, caret.startOffset);
      var held = document.createElement('div');
      held.appendChild(between.cloneContents());
      return !unitsOf(held).length;
    }) || null;
  }

  function install(app) {
    var el = app.el;
    var state = app.state;
    // The list that is open: { target, docId, editable, at, own, opener, pressed, take, left }; null when it is closed or done with.
    var list = null;

    /* ---- While the list is open ---- */

    /** The list's take on the page: { span, words }, `words` telling it from any other; null for a paragraph's list. */
    function takeNow(target) {
      var editable = target.mode === 'inline' ? app.blockEditable(target.blockId) : null;
      var spans = editable ? editable.querySelectorAll('.wo-alt') : [];
      var span = spans[target.domOrder];
      return span ? { span: span, words: spans.length + ' ' + span.getAttribute('data-options') } : null;
    }

    function noteTake() {
      var take = takeNow(list.target);
      list.take = take && take.words;
    }

    /** The list is open on `state.altTarget`: where the caret is, so that one the writer moves is told from it. */
    function opened() {
      var at = liveRange();
      var caret = liveCaret();
      // `at`, where the selection was, follows what the list does to the page; `own` is the writer's caret, or null.
      list = {
        target: state.altTarget,
        docId: state.activeDocId,
        editable: app.blockEditable(state.altTarget.blockId),
        at: at && at.cloneRange(),
        own: caret && caret.cloneRange(),
        opener: document.activeElement,
        pressed: null,
        left: null
      };
      noteTake();
    }

    /** The list has changed its take. */
    function changed() {
      if (list) noteTake();
    }

    /** The take at `index` of `tokens` is words now: the paragraph as it is stored, with the mark after them, each way it can be written. */
    function becameWords(blockId, tokens, index, write) {
      if (!list) return;
      var ways = markedWords(tokens[index].value).map(function (words) {
        var marked = tokens.slice();
        marked[index] = { kind: 'text', value: words };
        return { md: write(marked), aside: write(marked.map(asNote)) };
      });
      list.left = { blockId: blockId, ways: ways };
    }

    /** What the last press was on: the page's words, where the writer puts the caret, or anything else. */
    function onPress(ev) {
      if (list) list.pressed = Places.placeOf(ev.target) && !Places.lockedRound(ev.target, null) ? 'words' : 'elsewhere';
    }

    /**
     * A press beside the page may have put the browser's caret in the words nearest it, which nobody chose. Asked
     * before anything answers the click, so a caret the app puts in answer to it (under the text, FW-05) is kept.
     */
    function onClick() {
      var at = list && list.pressed === 'elsewhere' ? liveRange() : null;
      if (at) list.at = at.cloneRange();
    }

    /* ---- Once it has closed ---- */

    /** Whether the writer has put the caret somewhere, or chosen words, since the list opened. */
    function movedSince(was) {
      var now = liveRange();
      return was.pressed === 'words' || Boolean(now && !isOnPiece(now) && !(was.at && isSame(was.at, now)));
    }

    /** Whether the focus is nowhere, in the list, on what opened it, or in the page's words still: anything else that has it keeps it. */
    function focusIsFree(was) {
      var at = document.activeElement;
      return !at || at === document.body || at === was.opener || Boolean(at.closest('.wo-hidden')) || Boolean(Places.placeOf(at));
    }

    function pageIsBehind(was) {
      return was.docId === state.activeDocId && !state.sourceMode && !app.openModalId() && !app.anyPopoverOpen();
    }

    /** Where the mark in `md` is among what the paragraph shows, `signs`; -1 when it is drawn as anything else. */
    function countIn(md, block, signs) {
      if (md.slice(-1) === MARK) return signs.length; // nothing is after it, not even a quotation's closing mark, which isn't shown
      var aside = document.createElement('div');
      app.renderBlockText(aside, { type: block.type, variants: [md], activeVariant: 0 });
      var marked = signsOf(unitsOf(aside));
      return marked.replace(MARK, '') === signs ? marked.indexOf(MARK) : -1;
    }

    /** How many units stand before the end of the words the take left: as the paragraph is drawn with the mark there. */
    function countToWords(left, block, signs) {
      var shown = Core.shownVariant(block);
      var ways = left.blockId === block.id ? left.ways.filter(function (way) { return way.md.replace(MARK, '') === shown; }) : [];
      return ways.reduce(function (found, way) { return found === -1 ? countIn(way.aside, block, signs) : found; }, -1);
    }

    /** How many units stand before the end of the list's take, itself the last of them; -1 when that isn't the take it was. */
    function countToTake(was, units) {
      var take = takeNow(was.target);
      return take && take.words === was.take ? units.findIndex(function (unit) { return unit.node === take.span; }) + 1 || -1 : -1;
    }

    /** How many of the paragraph's units stand before the caret's place, or -1. */
    function countBefore(was, block, units) {
      if (was.left) return countToWords(was.left, block, signsOf(units));
      return was.target.mode === 'block' ? units.length : countToTake(was, units);
    }

    /** Whether a letter at the place is read back as itself, and nothing else of the words shown changes. */
    function isOnlyChange(editable, place) {
      var read = app.serializeDomNodes(copyWithMark(editable, place), true);
      return read.indexOf(MARK) !== -1 && read.replace(MARK, '') === app.serializeDomNodes(editable, true);
    }

    /** The place straight after the list's take in its paragraph's editable; null when it isn't found for certain. */
    function placeIn(editable, was, block) {
      var units = unitsOf(editable);
      var count = countBefore(was, block, units);
      if (count === -1) return null;
      var place = placeAfter(editable, units[count - 1]);
      return isOnlyChange(editable, place) ? place : null;
    }

    function putCaret(editable, place) {
      editable.focus({ preventScroll: true });
      window.getSelection().collapse(place.node, place.at);
      return true;
    }

    /** The paragraph's list opened by a key with the caret in its words: the caret where it was, while its text is still there. */
    function ownPlace(was, editable) {
      var node = was.target.mode === 'block' && was.own ? was.own.startContainer : null;
      return node && node.nodeType === 3 && editable.contains(node) ? { node: node, at: was.own.startOffset } : null;
    }

    function putBack(was) {
      var block = app.findBlock(app.activeDoc(), was.target.blockId);
      var editable = block && block.type !== 'code' ? was.editable : null;
      // The list only fills its paragraph again: one no longer on the page went with Undo, or a draft drawn afresh.
      if (!editable || !editable.isConnected || editable.getAttribute('contenteditable') !== 'true') return false;
      var place = ownPlace(was, editable) || placeIn(editable, was, block);
      return Boolean(place) && putCaret(editable, place);
    }

    /**
     * The list has closed: the caret back by its take, once. Whether it is seen to, there or where the writer
     * put it since. `byKey`: closed by a key, so a finger used before it raises no keyboard.
     */
    function closed(byKey) {
      var was = list;
      list = null;
      if (!was || (!byKey && app.touchMode()) || !pageIsBehind(was) || !focusIsFree(was)) return false;
      return movedSince(was) || putBack(was);
    }

    /** The take the caret is straight after, for + Take; null when there is none, or words are chosen. */
    function takeAtCaret() {
      var caret = liveCaret();
      return caret ? takeBehind(caret, Places.placeOf(caret.startContainer)) : null;
    }

    function bind() {
      document.addEventListener('pointerdown', onPress, true);
      document.addEventListener('click', onClick, true);
      // However the list closes. Asked after the other parts have settled what they had open in it.
      new MutationObserver(function () {
        if (el('altPopover').classList.contains('wo-hidden')) closed(false);
      }).observe(el('altPopover'), { attributes: true, attributeFilter: ['class'] });
    }

    return { becameWords: becameWords, bind: bind, changed: changed, closed: closed, opened: opened, takeAtCaret: takeAtCaret };
  }

  root.WriteOnTakesCaretUi = { install: install };
})(globalThis);
