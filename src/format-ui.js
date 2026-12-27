/*
 * Write_On's formats on the page (ADR 0037; stream #188, app-split step 6 part 29): bold, italic and
 * strikethrough on the selection, the word at the caret or what is typed next, on several paragraphs and in
 * Source; and quote and the kinds of block. What the Markdown becomes is src/format-marks.js's. It asks the app
 * context for what it uses when it runs.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var FormatMarks = root.WriteOnFormatMarks;
  var Formats = root.WriteOnFormats;
  var Toolbar = root.WriteOnToolbar;

  /** Each marker's format, as src/format-marks.js names it, and its elements on the page: the app's own first, then a browser's. */
  var FORMATS = {
    '**': { name: 'bold', tags: ['STRONG', 'B'] },
    '*': { name: 'italic', tags: ['EM', 'I'] }
  };
  var NO_WIDTH = /[\u200B\u2060]/g; // the places the page makes for the caret

  /** The blocks whose text isn't words to format: a table's Markdown holds its cells, and code is code. */
  var NO_FORMATS = { hr: true, table: true, code: true };

  function elementOf(node) { return node.nodeType === 1 ? node : node.parentElement; }

  /** The format's element round a node in the paragraph, or null. */
  function formatRound(node, editable, marker) {
    for (var at = elementOf(node); at && at !== editable; at = at.parentElement) {
      if (FORMATS[marker].tags.indexOf(at.tagName) !== -1) return at;
    }
    return null;
  }

  function endsAtCaret(format, range) {
    var rest = range.cloneRange();
    rest.selectNodeContents(format);
    rest.setStart(range.endContainer, range.endOffset);
    return rest.toString().replace(NO_WIDTH, '').length === 0;
  }

  function isSamePlace(a, b) {
    return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }

  function putCaret(node, offset) {
    var range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** Whether the caret or the selection begins in a code block. */
  function inCode() {
    var at = window.getSelection().anchorNode;
    return Boolean(at && elementOf(at) && elementOf(at).closest('.wo-code'));
  }

  function shownWords(block) { return String(block.variants[block.activeVariant] || ''); }

  /** A paragraph's words, and what a quote keeps apart from them and shows as its own marks: inside a format those would show as well. */
  function wordsApart(block) {
    return block.type === 'quote' ? Formats.quoteMarks(shownWords(block)) : { open: '', words: shownWords(block), close: '', tail: '' };
  }

  /** Whether there are words in one paragraph to put a format on. */
  function holdsWords(selInfo) {
    return Boolean(selInfo && !selInfo.multiBlock && selInfo.editable && selInfo.range && selInfo.text.trim());
  }

  function install(app) {
    var state = app.state;
    var el = app.el;
    var lastWord = null; // the word at a caret a format was last given on, and where both are: lastWordAgain

    function toggleInSource(marker) {
      var field = el('sourceTextarea');
      var next = FormatMarks.inSource(field.value, field.selectionStart, field.selectionEnd, marker);
      field.value = next.text;
      field.focus();
      field.setSelectionRange(next.start, next.end);
      app.scheduleSave();
    }

    /** Several paragraphs selected: the format on each that hasn't it, or off them all when they all have. Code, tables and rules stay as they are. */
    function toggleOnBlocks(marker) {
      var chosen = app.getMultiSelectedBlockRange();
      if (!chosen) return;
      var blocks = chosen.blocks.filter(function (b) { return !NO_FORMATS[b.type]; });
      var texts = blocks.map(wordsApart);
      var next = FormatMarks.toggledAll(texts, FORMATS[marker].name);
      if (next.every(function (md) { return md === null; })) return;
      app.pushUndoSnapshot();
      blocks.forEach(function (b, i) {
        if (next[i] !== null) b.variants[b.activeVariant] = texts[i].open + next[i] + texts[i].close + texts[i].tail;
      });
      app.renderPageBlocks();
      app.setMultiBlockSelection(chosen.blocks[0].id, chosen.blocks[chosen.blocks.length - 1].id);
      app.scheduleSave();
    }

    /** The words chosen now. The browser says a selection moved a moment after it has, and a key can come first: then the app still holds the last. */
    function chosenWords() {
      var held = state.selectionState;
      var sel = window.getSelection();
      if (held && held.range && sel.rangeCount && !isSamePlace(held.range, sel.getRangeAt(0))) app.updateSelectionToolbar();
      return state.selectionState || app.expandCaretToWordIfCollapsed();
    }

    /** The caret in a paragraph with nothing selected: { range, editable }, or null. */
    function caretAlone() {
      var sel = window.getSelection();
      if (state.selectionState || !sel || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0);
      var editable = range.collapsed ? elementOf(range.startContainer).closest('.wo-editable') : null;
      return editable && { range: range, editable: editable };
    }

    /** What is typed next is, or no longer is, in a format the caret went into. */
    function nowTyping(live) {
      state.liveFormatEntered = live;
      app.updateSelectionToolbar();
    }

    /** The caret out of the format it is in: an empty one goes, and one just typed in is left behind it. Whether it went out. */
    function leaveFormat(caret, marker) {
      var format = formatRound(caret.range.startContainer, caret.editable, marker);
      if (!format) return false;
      if (!format.textContent.replace(NO_WIDTH, '')) {
        var place = document.createTextNode('');
        format.parentNode.replaceChild(place, format);
        putCaret(place, 0);
        nowTyping(null);
        return true;
      }
      var live = state.liveFormatEntered;
      if (!live || live.el !== format || !endsAtCaret(format, caret.range)) return false;
      var after = document.createTextNode('\u200B');
      format.parentNode.insertBefore(after, format.nextSibling);
      putCaret(after, 1);
      nowTyping(null);
      return true;
    }

    /** No word at the caret: the format opened there, for what is typed next. Whether it was. */
    function enterFormat(caret, marker) {
      if (app.expandCaretToWordIfCollapsed()) return false;
      var format = document.createElement(FORMATS[marker].tags[0]);
      var place = document.createTextNode('\u200B');
      format.appendChild(place);
      var live = state.liveFormatEntered;
      try {
        caret.range.cloneRange().insertNode(format);
        putCaret(place, 1);
        live = { el: format, marker: marker };
      } catch (_) {
        // the caret is where nothing can go in: a comment a browser left
      }
      nowTyping(live);
      return true;
    }

    /**
     * The format on the chosen words, or off them, as one undo step, the paragraph drawn again: the block and
     * where the words stand in its letters. null when nothing changes: no words, or none that can take it.
     */
    function toggleIn(selInfo, format) {
      var block = holdsWords(selInfo) ? app.findBlock(app.activeDoc(), selInfo.blockId) : null;
      if (!block || block.type === 'code') return null;
      var parts = app.splitEditable(selInfo.editable, selInfo.range);
      var md = parts.toggle(format);
      if (md === null) return null;
      app.pushUndoSnapshot();
      block.variants[block.activeVariant] = md;
      app.renderSingleBlock(block.id);
      return { block: block, from: parts.from, to: parts.to };
    }

    /** Bold or italic on the words, or off them; the selection stays on them, and `caret`, when given, where it was. */
    function toggleOnWords(marker, selInfo, caret) {
      var at = caret ? lettersBefore(caret) : -1;
      var done = toggleIn(selInfo, FORMATS[marker].name);
      if (!done) return;
      state.liveFormatEntered = null;
      var block = done.block;
      var editable = app.blockEditable(block.id);
      // Some of the marks are joined by hand; stored as the editor writes it, nesting is standard (slice M3).
      var standard = app.serializeEditable(editable);
      if (FormatMarks.sameLooks(standard, shownWords(block).replace(/(\\\n)+$/, ''))) block.variants[block.activeVariant] = standard;
      app.scheduleSave();
      if (caret) app.selectPlainOffsetRangeInEditable(editable, at, at);
      else app.selectPlainOffsetRangeInEditable(editable, done.from, done.to);
      lastWord = caret ? { id: block.id, text: shownWords(block), at: at, from: done.from, to: done.to } : null;
    }

    function lettersBefore(caret) {
      return app.measureVisibleOffsetAtBoundary(caret.editable, caret.range.startContainer, caret.range.startOffset);
    }

    /** Whether the caret and its paragraph are as the last format on its word left them. */
    function isAtLastWord(caret) {
      if (!caret || !lastWord || caret.editable.getAttribute('data-block-id') !== lastWord.id) return false;
      var block = app.findBlock(app.activeDoc(), lastWord.id);
      return Boolean(block) && shownWords(block) === lastWord.text && lettersBefore(caret) === lastWord.at;
    }

    /**
     * The word the last format was given on, while the caret hasn't moved, when it is no longer the word at the
     * caret: a caret at its start is now in the words before it, and words in one format with it have joined it.
     */
    function lastWordAgain(caret) {
      if (!isAtLastWord(caret)) return null;
      var own = app.expandCaretToWordIfCollapsed();
      var from = own ? lettersBefore({ editable: caret.editable, range: own.range }) : -1;
      if (from === lastWord.from && from + own.text.length === lastWord.to) return null;
      app.selectPlainOffsetRangeInEditable(caret.editable, lastWord.from, lastWord.to);
      return app.expandCaretToWordIfCollapsed();
    }

    /**
     * Bold ('**') and italic ('*'): in Source its marks; on several paragraphs each of them; at a caret the word
     * it is in, or what is typed next; else the selection.
     */
    function toggleFormatOnSelection(marker) {
      if (state.sourceMode) return void toggleInSource(marker);
      if (state.multiBlockSelection) return void toggleOnBlocks(marker);
      if (inCode()) return;
      var words = chosenWords();
      var caret = caretAlone();
      var word = lastWordAgain(caret);
      if (word) return void toggleOnWords(marker, word, caret);
      if (caret && (leaveFormat(caret, marker) || enterFormat(caret, marker))) return;
      toggleOnWords(marker, words, caret);
    }

    /** Strikethrough (slice M2) on the selection or the word at the caret, or off when it is all struck. One undo step. */
    function toggleStrike(given) {
      var selInfo = given && given.range ? given : !inCode() && chosenWords();
      var done = state.sourceMode ? null : toggleIn(selInfo, 'struck');
      if (!done) return;
      app.scheduleSave();
      app.selectPlainOffsetRangeInEditable(app.blockEditable(done.block.id), done.from, done.to);
    }

    /** The blocks a kind of block acts on: those selected, else those the selection spans, else the caret's. */
    function chosenBlocks() {
      var doc = app.activeDoc();
      var several = app.getMultiSelectedBlockRange();
      if (several && several.blocks.length >= 2) return several.blocks;
      var s = state.selectionState || { blockId: state.activeBlockId };
      var from = app.findBlockIndex(doc, s.multiBlock ? s.startBlockId : s.blockId);
      var to = s.multiBlock ? app.findBlockIndex(doc, s.endBlockId) : from;
      if (from === -1 || to === -1) return [];
      return doc.blocks.slice(Math.min(from, to), Math.max(from, to) + 1);
    }

    /**
     * Quote (U5), a heading or a list: the paragraphs under the caret or selection become `kind`, or, when all
     * already are, paragraphs again. One undo step; the caret keeps its place in a single paragraph.
     */
    function toggleBlockType(kind) {
      var blocks = chosenBlocks();
      var next = Toolbar.blockToggle(blocks.map(function (b) { return b.type; }), kind);
      if (!next) return;
      var editable = blocks.length === 1 ? app.blockEditable(blocks[0].id) : null;
      var offset = editable ? app.caretOffsetIn(editable) : -1;
      app.pushUndoSnapshot();
      blocks.forEach(function (b) { if (b.type !== 'hr') Formats.retype(b, next); });
      Formats.settleStarts(app.activeDoc().blocks);
      if (state.multiBlockSelection) app.clearMultiBlockSelection();
      app.renderPageBlocks();
      if (offset !== -1) app.placeCaretAt(app.blockEditable(blocks[0].id), offset);
      else app.focusBlock(blocks[0].id, true);
      app.saveToStorage();
    }

    function toggleQuote() { toggleBlockType('quote'); }

    /** A kind of block chosen in the paragraph's own menu: the paragraph is it, whatever it was. */
    function chooseBlockType(kind) {
      var id = state.blockMenuId;
      app.closeAllPopoversExcept(null);
      var block = app.findBlock(app.activeDoc(), id);
      if (!block) return;
      app.pushUndoSnapshot();
      Formats.retype(block, kind);
      Formats.settleStarts(app.activeDoc().blocks);
      app.renderPageBlocks();
      app.focusBlock(block.id, true);
      app.saveToStorage();
    }

    /** The toolbar's buttons and the paragraph menu's kinds. `keepSelection` makes a button leave the selection as it is when pressed. */
    function bind(keepSelection) {
      var buttons = {
        selBoldBtn: function () { toggleFormatOnSelection('**'); },
        selItalicBtn: function () { toggleFormatOnSelection('*'); },
        selStrikeBtn: function () { toggleStrike(); },
        selQuoteBtn: toggleQuote
      };
      [['selH1Btn', 'h1'], ['selH2Btn', 'h2'], ['selH3Btn', 'h3'], ['selBulletBtn', 'ul'], ['selNumberBtn', 'ol']].forEach(function (pair) {
        buttons[pair[0]] = function () { toggleBlockType(pair[1]); };
      });
      Object.keys(buttons).forEach(function (id) {
        keepSelection(el(id));
        el(id).addEventListener('click', buttons[id]);
      });
      Array.prototype.forEach.call(document.querySelectorAll('.js-blk-type'), function (chip) {
        chip.addEventListener('click', function () { chooseBlockType(chip.getAttribute('data-type')); });
      });
    }

    return { bind: bind, toggleFormatOnSelection: toggleFormatOnSelection, toggleQuote: toggleQuote, toggleStrike: toggleStrike };
  }

  root.WriteOnFormatUi = { install: install };
})(globalThis);
