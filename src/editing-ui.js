/*
 * Write_On's typing in a paragraph (ADR 0037; stream #188, app-split step 6 part 33): what each letter stores and
 * its steps for Undo; a paragraph made a heading, a quotation, an item or a rule by its first letters; bold and
 * italic as the browser asks for them; the paragraph's keys, each handed to the part that does it; a paragraph
 * arrived at and left; clicks on the links, takes, ghosted words, notes, equations and pictures in it; the take
 * under the pointer; and pictures pasted and dropped.
 * A UI part: app.js builds the app context and calls install(app) once; page-blocks-ui.js wires each paragraph.
 */
(function (root) {
  'use strict';

  var Clips = root.WriteOnClips;
  var Core = root.WriteOnCore;
  var DraftLists = root.WriteOnDraftLists;
  var Formats = root.WriteOnFormats;
  var LineNav = root.WriteOnLineNav;
  var Places = root.WriteOnWordPlaces;

  var HIDDEN_SPACE = /\u200B/g; // where a format was begun with nothing chosen
  var FORMAT_OF = { formatBold: '**', formatItalic: '*' };

  function setShown(block, text) { block.variants[block.activeVariant] = text; }

  function isSome(list) { return Boolean(list && list.length); }

  function isPicture(file) { return Boolean(file && file.type) && file.type.indexOf('image/') === 0; }

  /** The files a paste carries, of its things that say they are pictures. */
  function picturesOf(items) {
    return Array.from(items).filter(function (item) { return item.kind === 'file' && isPicture(item); })
      .map(function (item) { return item.getAsFile(); }).filter(Boolean);
  }

  /** Whether what is pasted is words, and the pictures with them are only of them. */
  function isOfWords(data, pictures) {
    var html = data.getData('text/html');
    return Clips.wordsWithPicture(data.getData('text/plain'), html ? Places.wordsInHtml(html) : null, pictures.map(function (file) { return file.name; }));
  }

  /** The text the caret is in, when a hidden space is there with letters beside it, else null. */
  function textWithHiddenSpace(sel) {
    var node = sel.rangeCount && sel.isCollapsed ? sel.getRangeAt(0).startContainer : null;
    if (!node || node.nodeType !== 3 || node.nodeValue.indexOf('\u200B') === -1) return null;
    return /[^\u200B\u2060]/.test(node.nodeValue) ? node : null;
  }

  /** Once letters are typed beside a hidden space it goes, and the caret stays by them. */
  function dropHiddenSpaces() {
    var sel = window.getSelection();
    var node = textWithHiddenSpace(sel);
    if (!node) return;
    var before = node.nodeValue.slice(0, sel.getRangeAt(0).startOffset).replace(HIDDEN_SPACE, '');
    node.nodeValue = node.nodeValue.replace(HIDDEN_SPACE, '');
    sel.collapse(node, before.length);
  }

  /** A word deleted as it was composed leaves the caret in the piece beside it, where no letter can go: it goes out, to the side it was. Ghosted words can be typed in. */
  function leavePiece(editable) {
    var sel = window.getSelection();
    var at = sel.rangeCount && sel.isCollapsed ? sel.getRangeAt(0) : null;
    var piece = at && editable.contains(at.startContainer) ? Places.lockedRound(at.startContainer, editable) : null;
    if (!piece) return;
    var place = document.createRange();
    if (at.startOffset) place.setStartAfter(piece);
    else place.setStartBefore(piece);
    sel.collapse(place.startContainer, place.startOffset);
  }

  function install(app) {
    var el = app.el;
    var state = app.state;

    /** The first heading's words, once changed, are the draft's title. */
    function nameFromHeading(block) {
      var doc = app.activeDoc();
      if (block.type !== 'h1' || app.findBlockIndex(doc, block.id) !== 0 || block.ghosted) return;
      // Emptied, the draft is untitled again: "Untitled draft" shows as a placeholder (WH17).
      var cleanTitle = Core.stripMarkdownFormatting(Core.resolveInlineClean(Core.shownVariant(block))).trim();
      doc.title = cleanTitle;
      el('docTitleInput').value = cleanTitle;
      document.title = DraftLists.windowTitle(cleanTitle);
      state.titleTyped = true; // the Library names the draft once typing pauses (ED-04, ED-03)
    }

    /* ---- Arrived at and left ---- */

    /** Whether the page marks a paragraph's words, or a finding in them, when it is drawn. */
    function marksShow() {
      return state.spineView || isSome(state.activeLabLenses) || isSome(state.activeStyleGuides) || state.walkthroughActive;
    }

    /** A paragraph changed and left is drawn again, for the marks its new words have. */
    function leftChanged(blockId) {
      if (!marksShow()) return;
      if (state.styleReport && state.styleReport.source !== 'ai') state.styleReport = null;
      app.renderSingleBlock(blockId);
    }

    /* ---- Letters ---- */

    /** Several paragraphs are chosen no more once something goes in one of them, or Delete would take them all with it. */
    function letGoOfSeveral() { if (state.multiBlockSelection) app.clearMultiBlockSelection(); }

    /** The browser's own Undo or Redo (a touch gesture, the keyboard's button): the app's is done instead, as the browser's goes by where letters were, and the app has moved them. */
    function isHistory(ev) {
      var act = { historyUndo: app.performUndo, historyRedo: app.performRedo }[ev.inputType];
      if (!act) return false;
      ev.preventDefault();
      act();
      return true;
    }

    function onBeforeInput(ev, editable, blockId) {
      if (isHistory(ev)) return;
      var marker = FORMAT_OF[ev.inputType];
      if (marker) {
        ev.preventDefault();
        app.formatUi.toggleFormatOnSelection(marker);
        return;
      }
      if (app.breaksUi.deleteSeveral(ev)) return;
      if (!/^delete/.test(ev.inputType)) letGoOfSeveral();
      if (app.breaksUi.onInputAhead(ev, editable)) return;
      app.caretUi.beforeTyping(blockId);
      app.breaksUi.changeSeen(ev, editable);
      app.ghostUi.change(ev, editable);
    }

    /** An input method begins a word over what is chosen, which its `beforeinput` can't keep from the browser. */
    function onComposing(ev, editable, blockId) {
      app.breaksUi.composeSeen(editable, blockId);
      app.ghostUi.composeBegins(editable, blockId);
    }

    /**
     * The paragraph is the kind its first letters make it, and typing goes on in it, `caret` letters in, or below
     * a rule. A rule holds no words, so it goes below a paragraph that has other takes.
     */
    function become(block, prefix, caret) {
      var blocks = app.activeDoc().blocks;
      if (prefix.type === 'hr') block = app.breaksUi.roomFor(block);
      var next = block;
      block.type = prefix.type;
      setShown(block, prefix.rest);
      if (prefix.start !== undefined) block.start = prefix.start;
      Formats.settleStarts(blocks);
      if (prefix.type === 'hr') {
        next = Core.createBlock('p', ['']);
        blocks.splice(blocks.indexOf(block) + 1, 0, next);
      }
      nameFromHeading(block);
      app.renderPageBlocks();
      if (caret > 0 && next === block) app.placeCaretAt(app.blockEditable(block.id), caret);
      else app.focusBlock(next.id, false);
      app.scheduleSave();
    }

    /** The row of the takes list that shows says the paragraph's words as they are typed. */
    function sayInRow(block) {
      var row = el('altOptionsList').querySelector('.wo-alt-option-row.is-active .wo-alt-option-input');
      if (row && document.activeElement !== row) {
        row.value = Core.shownVariant(block);
        app.autoSizeAltTextarea(row);
      }
      el('altBlindSettleBtn').disabled = app.countDistinctCleanOptions(block.variants) < 2;
    }

    /** The takes list, when it is open on this paragraph or a word of it. */
    function keepTakesInStep(block) {
      var target = state.altTarget;
      if (!target || target.blockId !== block.id || el('altPopover').classList.contains('wo-hidden')) return;
      if (target.mode === 'block') sayInRow(block);
      else app.renderAltPopoverContent();
    }

    /** The paragraph's words, read back from the page, with what their end makes of them: a link, a quotation's marks. */
    function readWords(ev, editable, block) {
      var quote = block.type === 'quote';
      app.linksUi.linkBareAddressAtCaret(editable, block, ev);
      if (quote) app.inlineRenderUi.followQuoteClosing(editable, ev);
      var words = app.serializeEditable(editable);
      setShown(block, words);
      if (quote && !ev.isComposing) app.inlineRenderUi.syncQuoteMarks(editable, words);
      return words;
    }

    function markTouched(editable, blockId) {
      var node = editable.closest('.wo-block');
      state.sessionTouchedBlocks[blockId] = true;
      if (node) node.classList.add('is-session-touched');
      app.ensureStartOfDay();
    }

    function setsType(ev, block) {
      return block.type !== 'code' && !ev.isComposing && !/^delete/.test(ev.inputType || '');
    }

    function onInput(ev, editable, blockId) {
      var block = app.findBlock(app.activeDoc(), blockId);
      if (!block) return;
      if (!ev.isComposing) dropHiddenSpaces(); // text changed under a word being composed makes the browser begin another
      if (setsType(ev, block)) app.mediaUi.applyLiveSmartTypographyAtCaret(editable, block);
      app.ghostUi.changed(ev, editable);
      markTouched(editable, blockId);
      if (block.type === 'code') {
        setShown(block, app.codeText(editable));
        app.countSoon();
        app.scheduleSave();
        return;
      }
      var words = readWords(ev, editable, block);
      var prefix = block.type === 'p' && !ev.isComposing ? Formats.typedPrefix(words) : null;
      if (prefix) return void become(block, prefix, 0);
      nameFromHeading(block);
      app.countSoon();
      keepTakesInStep(block);
      app.scheduleSave();
    }

    /** A word an input method composed is done: marks it began with make the paragraph what they say now, not while it was composed. */
    function onComposed(ev, editable, blockId) {
      app.breaksUi.composedSeen(editable);
      leavePiece(editable);
      dropHiddenSpaces();
      app.ghostUi.composed(editable);
      var block = app.findBlock(app.activeDoc(), blockId);
      var words = block && block.type === 'p' ? Core.shownVariant(block) : '';
      var prefix = Formats.typedPrefix(words);
      if (prefix) become(block, prefix, app.caretOffsetIn(editable) - (words.length - prefix.rest.length));
    }

    /* ---- Keys ---- */

    /** Whether Shift with Up or Down leaves the paragraph, so that whole paragraphs are chosen. */
    function leavesByStep(editable, idx, step) {
      if (state.multiBlockSelection) return true;
      return (step > 0 ? app.isCaretAtEnd(editable) : app.isCaretAtStart(editable)) || app.caretUi.caretOnEdgeLine(editable, idx, step);
    }

    /** A key that acts on whole paragraphs, or begins to choose them. Whether it was one. */
    function onSeveral(ev, editable, idx) {
      var step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      if (state.multiBlockSelection && (ev.key === 'Backspace' || ev.key === 'Delete')) {
        ev.preventDefault();
        app.deleteMultiSelectedBlocks();
        return true;
      }
      if (!step || !ev.shiftKey || !leavesByStep(editable, idx, step)) return false;
      ev.preventDefault();
      app.selectionUi.extendMultiBlockSelectionByStep(app.activeDoc().blocks[idx].id, step);
      return true;
    }

    /** Tab in a list item: a level in, or out with Shift. At the last level the browser has the key. */
    function onTab(ev, editable, idx) {
      if (ev.key !== 'Tab' || ev.ctrlKey || ev.metaKey || ev.altKey || !Formats.isItem(app.activeDoc().blocks[idx])) return false;
      if (app.indentListItem(editable, idx, ev.shiftKey ? -1 : 1)) ev.preventDefault();
      return true;
    }

    /** The arrows by line and across paragraphs; Up and Down are the takes' while the pointer is over one. */
    function onArrow(ev, editable, idx) {
      return app.ghostUi.step(ev, editable) || (!state.hoveredAlt && app.caretUi.moveCaretByLine(editable, idx, ev)) || app.caretUi.moveCaretAcrossBlock(editable, idx, ev);
    }

    /** The next block that isn't a rule, or undefined. */
    function beyondRules(idx, step) {
      var blocks = app.activeDoc().blocks;
      return blocks[LineNav.nextTextBlock(blocks.map(function (b) { return b.type; }), idx, step)];
    }

    function upFromStart(ev, idx) {
      var above = beyondRules(idx, -1);
      if (!above) return;
      ev.preventDefault();
      app.focusBlock(above.id, true);
    }

    function downFromEnd(ev, idx) {
      if (idx === app.activeDoc().blocks.length - 1) return;
      var below = beyondRules(idx, 1);
      ev.preventDefault();
      if (below) app.focusBlock(below.id, false);
      else app.typeAfterTheDraft(); // only rules follow: Down makes the paragraph "+ Add paragraph" used to (FW-05)
    }

    /** Up at a paragraph's start and Down at its end, where no line was found to go to. */
    function pastTheEdge(ev, editable, idx) {
      if (state.hoveredAlt || ev.shiftKey) return;
      if (ev.key === 'ArrowUp' && app.isCaretAtStart(editable)) upFromStart(ev, idx);
      if (ev.key === 'ArrowDown' && app.isCaretAtEnd(editable)) downFromEnd(ev, idx);
    }

    function onKeyDown(ev, editable, blockId) {
      app.ghostUi.onKey(ev);
      // Alt+Enter is the paragraph's menu (ADR 0062), answered with the page's other shortcuts: no new paragraph here.
      if (ev.altKey && ev.key === 'Enter') return;
      var idx = app.findBlockIndex(app.activeDoc(), blockId);
      if (idx === -1) return;
      if (onSeveral(ev, editable, idx)) return;
      if (app.breaksUi.onKey(ev, editable)) return void letGoOfSeveral();
      if (onTab(ev, editable, idx) || onArrow(ev, editable, idx)) return;
      pastTheEdge(ev, editable, idx);
    }

    /* ---- The mouse ---- */

    /** What a click on each thing in a paragraph opens; the first of these the click is in. */
    var OPENS = [
      ['.wo-alt', function (blockId, take, ev) {
        var id = take.getAttribute('data-alt-id');
        if (ev.altKey) app.cycleInlineAlt(blockId, id, 1);
        else app.openInlineAltPopover(blockId, id, take);
      }],
      ['.wo-ghost', function (blockId, ghost) { app.ghostUi.pressed(blockId, ghost); }],
      ['.wo-note', function (blockId, note) {
        app.notesUi.openNotePopover(blockId, Array.from(note.closest('.wo-editable').querySelectorAll('.wo-note')).indexOf(note));
      }],
      ['.wo-math', function (blockId, equation) { app.mediaUi.openMathPopover(blockId, equation); }],
      ['.wo-inline-image', function (blockId, picture) { app.openImagePopover(blockId, picture); }]
    ];

    /** A link: the editor never follows one itself. Whether it was one the writer can edit, not one inside a piece. */
    function onLink(ev) {
      var link = ev.target.closest('a.wo-link');
      if (!link) return false;
      ev.preventDefault();
      if (link.closest('.wo-alt, .wo-ghost, .wo-note')) return false;
      ev.stopPropagation();
      app.linksUi.onLinkClick(link, ev);
      return true;
    }

    function onClick(ev, editable, blockId) {
      if (onLink(ev)) return;
      var opens = OPENS.find(function (one) { return ev.target.closest(one[0]); });
      if (!opens) return void app.ghostUi.pressedBeside();
      ev.stopPropagation();
      opens[1](blockId, ev.target.closest(opens[0]), ev);
    }

    function onMouseOver(ev, editable, blockId) {
      var take = ev.target.closest('.wo-alt');
      if (take) state.hoveredAlt = { blockId: blockId, altId: take.getAttribute('data-alt-id') };
    }

    function onMouseOut(ev) {
      var take = ev.target.closest('.wo-alt');
      if (take && !take.contains(ev.relatedTarget)) state.hoveredAlt = null;
    }

    /* ---- Pictures brought ---- */

    function takePictures(ev, files, blockId) {
      if (!files.length) return;
      ev.preventDefault();
      letGoOfSeveral();
      app.mediaUi.insertImageFiles(files, blockId);
    }

    function onPaste(ev, editable, blockId) {
      var data = ev.clipboardData;
      var pictures = data && data.items ? picturesOf(data.items) : [];
      if (pictures.length && !isOfWords(data, pictures)) takePictures(ev, pictures, blockId);
    }

    function onDrop(ev, editable, blockId) {
      if (ev.dataTransfer && ev.dataTransfer.files) takePictures(ev, Array.from(ev.dataTransfer.files).filter(isPicture), blockId);
    }

    /* ---- Each paragraph's own ---- */

    /** The paragraph's listeners, as it is drawn. */
    function wire(editable, blockId) {
      var changed = false; // since it was arrived at

      function on(type, does) {
        editable.addEventListener(type, function (ev) { does(ev, editable, blockId); });
      }

      on('focus', function () {
        state.activeBlockId = blockId;
        app.markCaretBlock(blockId);
        changed = false;
      });
      on('blur', function () {
        if (changed) leftChanged(blockId);
        changed = false;
      });
      on('beforeinput', onBeforeInput);
      on('input', function (ev) {
        changed = true;
        onInput(ev, editable, blockId);
        if (!ev.isComposing) app.ghostUi.settle();
      });
      on('compositionstart', onComposing);
      on('compositionend', onComposed);
      on('keydown', onKeyDown);
      on('click', onClick);
      on('paste', onPaste);
      app.linksUi.bindPaste(editable, blockId); // words, when no picture was taken
      on('drop', onDrop);
      on('mouseover', onMouseOver);
      on('mouseout', onMouseOut);
    }

    return { nameFromHeading: nameFromHeading, wire: wire };
  }

  root.WriteOnEditingUi = { install: install };
})(globalThis);
