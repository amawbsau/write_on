/*
 * Write_On's formats on the page (ADR 0037; stream #188, app-split step 6 part 29): bold, italic and
 * strikethrough on the selection, the word at the caret or what is typed next, on several paragraphs and in
 * Source; and quote and the kinds of block. What the marks become is src/format-marks.js's, and on part of a
 * link, struck words or a new thought src/part-format.js's. It asks the app context for what it uses when it runs.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var FormatMarks = root.WriteOnFormatMarks;
  var Formats = root.WriteOnFormats;
  var Toolbar = root.WriteOnToolbar;

  /** Each marker's format, as src/part-format.js names it, and its elements on the page: the app's own first, then a browser's. */
  var FORMATS = {
    '**': { name: 'bold', tags: ['STRONG', 'B'] },
    '*': { name: 'italic', tags: ['EM', 'I'] }
  };
  var NO_WIDTH = /[\u200B\u2060]/g; // the places the page makes for the caret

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

  function putCaret(node, offset) {
    var range = document.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function shownWords(block) { return String(block.variants[block.activeVariant] || ''); }

  /** Whether there are words in one paragraph to put a format on. */
  function holdsWords(selInfo) {
    return Boolean(selInfo && !selInfo.multiBlock && selInfo.editable && selInfo.range && selInfo.text.trim());
  }

  function install(app) {
    var state = app.state;
    var el = app.el;

    function toggleInSource(marker) {
      var field = el('sourceTextarea');
      var next = FormatMarks.inSource(field.value, field.selectionStart, field.selectionEnd, marker);
      field.value = next.text;
      field.focus();
      field.setSelectionRange(next.start, next.end);
      app.scheduleSave();
    }

    /** Several paragraphs selected: the format on each that hasn't it, or off them all when they all have. */
    function toggleOnBlocks(marker) {
      var chosen = app.getMultiSelectedBlockRange();
      if (!chosen) return;
      var withWords = chosen.blocks.filter(function (b) { return b.type !== 'hr' && shownWords(b).trim(); });
      if (!withWords.length) return;
      function has(block) { return FormatMarks.holds(shownWords(block), marker); }
      var off = withWords.every(has);
      app.pushUndoSnapshot();
      withWords.forEach(function (b) {
        if (off || !has(b)) b.variants[b.activeVariant] = FormatMarks.toggled(shownWords(b), marker);
      });
      app.renderPageBlocks();
      app.setMultiBlockSelection(chosen.blocks[0].id, chosen.blocks[chosen.blocks.length - 1].id);
      app.scheduleSave();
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

    /** The chosen words cut out of their paragraph, the spaces at their edges apart, and where they stand in its letters; null when none are left. */
    function cutOut(block, selInfo) {
      var parts = app.splitEditable(selInfo.editable, selInfo.range);
      var cut = /^(\s*)([\s\S]*?)(\s*)$/.exec(parts.selectedMd);
      if (!cut[2]) return null;
      function lettersTo(node, offset) { return app.measureVisibleOffsetAtBoundary(selInfo.editable, node, offset); }
      return {
        block: block,
        parts: parts,
        lead: cut[1],
        words: cut[2],
        trail: cut[3],
        from: lettersTo(parts.range.startContainer, parts.range.startOffset),
        to: lettersTo(parts.range.endContainer, parts.range.endOffset)
      };
    }

    /** One undo step: the words put back as `words`, or, on part of a link, struck words or a new thought, in the format there (src/part-format.js). */
    function putBack(cut, words, format) {
      app.pushUndoSnapshot();
      var parts = cut.parts;
      var joined = Core.joinMarkdownSegments(Core.joinMarkdownSegments(parts.beforeMd, cut.lead + words + cut.trail), parts.afterMd);
      cut.block.variants[cut.block.activeVariant] = parts.format ? parts.format.toggle(format) : joined;
      app.renderSingleBlock(cut.block.id);
    }

    /** Bold or italic on the words, or off them; the selection stays on them, and `caret`, when given, where it was. */
    function toggleOnWords(marker, selInfo, caret) {
      var block = holdsWords(selInfo) ? app.findBlock(app.activeDoc(), selInfo.blockId) : null;
      var cut = block && cutOut(block, selInfo);
      if (!cut) return;
      var at = caret ? app.measureVisibleOffsetAtBoundary(selInfo.editable, caret.range.startContainer, caret.range.startOffset) : -1;
      putBack(cut, FormatMarks.toggled(cut.words, marker), FORMATS[marker].name);
      state.liveFormatEntered = null;
      var editable = app.blockEditable(block.id);
      // The marks are joined by hand; stored as the editor writes it, nesting is standard (slice M3).
      block.variants[block.activeVariant] = app.serializeEditable(editable);
      app.scheduleSave();
      if (caret) app.selectPlainOffsetRangeInEditable(editable, at, at);
      else app.selectPlainOffsetRangeInEditable(editable, cut.from, cut.to);
    }

    /**
     * Bold ('**') and italic ('*'): in Source its marks; on several paragraphs each of them; at a caret the word
     * it is in, or what is typed next; else the selection.
     */
    function toggleFormatOnSelection(marker) {
      if (state.sourceMode) return void toggleInSource(marker);
      if (state.multiBlockSelection) return void toggleOnBlocks(marker);
      var caret = caretAlone();
      if (caret && (leaveFormat(caret, marker) || enterFormat(caret, marker))) return;
      toggleOnWords(marker, state.selectionState || app.expandCaretToWordIfCollapsed(), caret);
    }

    /** Strikethrough (slice M2) on the selection or the word at the caret, or off when it is all struck. One undo step. */
    function toggleStrike(given) {
      var selInfo = given && given.range ? given : state.selectionState || app.expandCaretToWordIfCollapsed();
      if (state.sourceMode || !holdsWords(selInfo)) return;
      var block = app.findBlock(app.activeDoc(), selInfo.blockId);
      var cut = block && block.type !== 'code' ? cutOut(block, selInfo) : null;
      if (!cut) return;
      putBack(cut, Formats.toggleStrike(cut.words), 'struck');
      app.scheduleSave();
      app.selectPlainOffsetRangeInEditable(app.blockEditable(block.id), cut.from, cut.to);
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
