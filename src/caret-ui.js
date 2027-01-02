/*
 * Write_On's caret (ADR 0037; stream #188, app-split step 6 part 31): a paragraph focused, the caret moved
 * within one and from one to the next, a list item in and out, typing after the draft and in a
 * block that isn't a paragraph; the caret kept in view above a phone's keyboard, and whether the last pointer was
 * a finger. The rules are src/line-nav.js's, src/quiet-page.js's and src/toolbar.js's; the keys themselves, and
 * focus mode's scrolling and dimming, src/focus-help-ui.js's. It asks the app context for what it uses when it runs.
 * A UI part: app.js builds the app context and calls install(app) once, before the parts that keep these.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Formats = root.WriteOnFormats;
  var GhostPlaces = root.WriteOnGhostPlaces;
  var LineNav = root.WriteOnLineNav;
  var QuietPage = root.WriteOnQuietPage;
  var Places = root.WriteOnWordPlaces;
  var Toolbar = root.WriteOnToolbar;

  var POINTER_MODE_WAIT_MS = 350; // longer than a tap takes to become its click (ED-17)
  var TYPING_STEP_MS = 1200; // typing on after a longer pause than this is a new step for Undo

  function elementOf(node) { return node.nodeType === 1 ? node : node.parentNode; }

  /** Where the caret is: the collapsed selection's last box, or the foot line of the element it is in. */
  function caretRect(sel) {
    var range = sel.getRangeAt(0).cloneRange();
    range.collapse(false);
    var rects = typeof range.getClientRects === 'function' ? range.getClientRects() : [];
    if (rects.length) return rects[rects.length - 1];
    var node = elementOf(sel.focusNode);
    var box = node.getBoundingClientRect();
    var line = parseFloat(window.getComputedStyle(node).lineHeight) || 24;
    return { top: Math.max(box.top, box.bottom - line), bottom: box.bottom };
  }

  /** A block text can't be joined to or put into: a rule or a table. */
  function isWholeBlock(blk) {
    return blk.type === 'hr' || blk.type === 'table';
  }

  /** Whether block `idx` is the draft's title with an empty paragraph waiting under it, as in a new draft (ED-04). */
  function titleLeadsToEmptyParagraph(doc, idx) {
    var title = doc.blocks[0];
    var next = doc.blocks[1];
    if (idx !== 0 || title.type !== 'h1' || !next || next.type !== 'p' || next.ghosted) return false;
    return next.variants.length === 1 && next.variants[0].trim() === '';
  }

  /** The caret as a range; null when there is none, or a selection. */
  function caretRange() {
    var sel = window.getSelection();
    var range = sel.rangeCount ? sel.getRangeAt(0) : null;
    return range && range.collapsed ? range : null;
  }

  /** Whether a range shows nothing: no letters, and no picture or line break, which have none. */
  function hasNoLetters(range) {
    return range.toString().replace(/\u200B/g, '').length === 0 && !range.cloneContents().querySelector('img, .wo-br');
  }

  function isCaretAtStart(editable) {
    var caret = caretRange();
    if (!caret) return false;
    var before = document.createRange();
    before.selectNodeContents(editable);
    before.setEnd(caret.startContainer, caret.startOffset);
    return hasNoLetters(before);
  }

  function isCaretAtEnd(editable) {
    var caret = caretRange();
    if (!caret) return false;
    var after = document.createRange();
    after.selectNodeContents(editable);
    after.setStart(caret.endContainer, caret.endOffset);
    return hasNoLetters(after);
  }

  /** The caret's offset into `editable`'s text, or -1 when the selection is elsewhere. */
  function caretOffsetIn(editable) {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !editable.contains(sel.focusNode)) return -1;
    var range = document.createRange();
    range.selectNodeContents(editable);
    range.setEnd(sel.focusNode, sel.focusOffset);
    return range.toString().length;
  }

  /** The caret at `offset` characters into `editable`'s text. */
  function placeCaretAt(editable, offset) {
    var walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
    var left = offset;
    var node = walker.nextNode();
    while (node && left > node.nodeValue.length) {
      left -= node.nodeValue.length;
      node = walker.nextNode();
    }
    var range = document.createRange();
    if (node) range.setStart(node, left);
    else range.selectNodeContents(editable);
    range.collapse(Boolean(node));
    editable.focus();
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function install(app) {
    var state = app.state;
    var el = app.el;

    /* ---- A finger or a mouse ---- */

    /** Was the last touch, click or pen a finger? Before any, whether the device is a touch one. */
    function touchMode() {
      return state.lastPointerType ? state.lastPointerType === 'touch' : app.isTouchDevice();
    }

    /** By touch the page shows no key hints (DR4): data-pointer is "touch" or "fine", for the stylesheets in src/styles/ (ADR 0033). */
    function syncPointerMode() {
      var mode = touchMode() ? 'touch' : 'fine';
      // Asked on every click (ED-17): written only when it changes, so nothing watching the attribute is woken for nothing.
      if (document.documentElement.getAttribute('data-pointer') !== mode) document.documentElement.setAttribute('data-pointer', mode);
    }

    /**
     * Touch or mouse: the last pointer decides which selection toolbar shows (slice M1).
     * The stylesheets follow it (data-pointer) only once the press is over (ED-17): changed on
     * pointerdown, the bar was laid out again under the pointer, so a mouse's click on More on a
     * touch device landed on what had moved there. The click comes first; a press that ends in
     * none (a drag, a scroll) is followed a moment after it ends.
     */
    function bindPointer() {
      var timer = 0;
      function syncSoon() {
        clearTimeout(timer);
        timer = setTimeout(syncPointerMode, POINTER_MODE_WAIT_MS);
      }
      document.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType) state.lastPointerType = ev.pointerType;
        clearTimeout(timer);
      }, true);
      document.addEventListener('click', syncPointerMode, true);
      document.addEventListener('pointerup', syncSoon, true);
      document.addEventListener('pointercancel', syncSoon, true);
    }

    /* ---- In view ---- */

    // Typing on a phone (slice U1): with the keyboard open, the caret and its line stay in view,
    // above the keyboard and the bar over it and below the top bar (logic in Toolbar.caretScroll).

    function phoneBarShows() { return el('mobileBar').getClientRects().length > 0; }

    /** A phone or a touch screen, where the on-screen keyboard can hide the caret. */
    function typingOnTouch() { return phoneBarShows() || touchMode(); }

    /** The part of the screen the writing shows in: below the top bar, above the keyboard and the phone's bar. */
    function visibleWritingArea() {
      var vv = window.visualViewport;
      var bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      if (phoneBarShows()) bottom = Math.min(bottom, el('mobileBar').getBoundingClientRect().top);
      var top = Math.max(0, el('pageContainer').getBoundingClientRect().top, document.querySelector('.wo-topbar').getBoundingClientRect().bottom);
      return { top: top, bottom: bottom };
    }

    /** The selection, when its caret is in the page's text; else null. */
    function pageSelection() {
      var sel = window.getSelection();
      return sel.rangeCount && el('editorContainer').contains(sel.focusNode) ? sel : null;
    }

    function keepCaretInView() {
      var sel = pageSelection();
      if (!sel || !typingOnTouch()) return;
      var rect = caretRect(sel);
      var shift = Toolbar.caretScroll(rect, visibleWritingArea(), Math.max(24, 2 * (rect.bottom - rect.top)));
      if (shift) el('pageContainer').scrollTop += shift;
    }

    function updateKeyboardOffset() {
      var offset = Toolbar.keyboardOffset(window.innerHeight, window.visualViewport);
      document.documentElement.style.setProperty('--wo-kb-offset', offset + 'px');
    }

    function bindInView() {
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', updateKeyboardOffset);
        window.visualViewport.addEventListener('scroll', updateKeyboardOffset);
        window.visualViewport.addEventListener('resize', keepCaretInView);
      }
      el('editorContainer').addEventListener('input', function () { setTimeout(keepCaretInView, 0); });
    }

    /* ---- A paragraph focused, and typing outside one ---- */

    function blockNode(blockId) { return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]'); }

    /** The caret in a block: at its start, or with `atEnd` its end. */
    function focusBlock(blockId, atEnd) {
      if (app.tableUi.focus(blockId, atEnd)) return;
      var editable = app.blockEditable(blockId);
      if (!editable) return;
      if (atEnd && editable.classList.contains('wo-code')) {
        return void app.placeCaretAt(editable, app.codeText(editable).length); // before the extra line break
      }
      editable.focus();
      var range = document.createRange();
      var sel = window.getSelection();
      range.selectNodeContents(editable);
      range.collapse(!atEnd);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    /**
     * The caret after the draft's last block (FW-05, src/quiet-page.js): at the end of its text, or
     * in a new paragraph when it ends in a rule, a table, a code block or a figure.
     */
    function typeAfterTheDraft() {
      var doc = app.activeDoc();
      var last = doc.blocks[doc.blocks.length - 1];
      if (QuietPage.needsParagraphAfter(last && { type: last.type, text: last.variants[last.activeVariant] })) {
        app.pushUndoSnapshot();
        last = Core.createBlock('p', ['']);
        doc.blocks.push(last);
        app.renderPageBlocks();
        app.saveToStorage();
      }
      focusBlock(last.id, true);
    }

    /** "Write something…" shows only in the empty paragraph that holds the caret (slice U1; the stylesheet keys on is-caret). */
    function markCaretBlock(blockId) {
      Array.from(el('editorContainer').querySelectorAll('.wo-block.is-caret')).forEach(function (node) { node.classList.remove('is-caret'); });
      var block = blockNode(blockId);
      if (block) block.classList.add('is-caret');
    }

    /** Where the caret, or the moving end of what is chosen, is in the paragraph that has the focus: { blockId, at, inside }, counted in what shows, for a page that is drawn again; null anywhere else. */
    function placeNow() {
      var sel = window.getSelection();
      var box = sel.rangeCount ? Places.placeOf(sel.focusNode) : null;
      if (!box || box !== document.activeElement || !box.classList.contains('wo-editable')) return null;
      return Object.assign({ blockId: box.getAttribute('data-block-id') }, GhostPlaces.counted(box, [sel.focusNode, sel.focusOffset]));
    }

    /** The caret back at such a place, and in view. */
    function returnTo(place) {
      var box = app.blockEditable(place.blockId);
      if (!box) return;
      var at = GhostPlaces.found(box, place);
      box.focus({ preventScroll: true });
      window.getSelection().collapse(at[0], at[1]);
      app.ghostUi.settle();
      reveal(caretRect(window.getSelection()));
    }

    /** Words are about to be typed: after a pause, what was there is a step for Undo, and the day's work has begun on the block. */
    function beforeTyping(blockId) {
      var now = Date.now();
      if (now - state.lastTypingUndoAt <= TYPING_STEP_MS) return;
      app.pushUndoSnapshot();
      state.lastTypingUndoAt = now;
      app.markSessionActivity(blockId, 'drafted');
    }

    /**
     * Typing in a block that isn't a paragraph's own editable (a table's cell, ADR 0053): `write` puts
     * the words in the draft, between Undo's snapshot and the day's marks, the count after the pause and the save.
     */
    function typeInBlock(blockId, write) {
      beforeTyping(blockId);
      write();
      blockChanged(blockId);
    }

    /** After a change to a block made outside a paragraph's own editable: the day's marks, the count after the pause, the save. */
    function blockChanged(blockId) {
      state.sessionTouchedBlocks[blockId] = true;
      app.ensureStartOfDay();
      app.countSoon();
      app.scheduleSave();
    }

    /* ---- From line to line and paragraph to paragraph ---- */

    /** Whether there is a block beyond in `dir` and the selection's focus is on the editable's first (-1) or last (1) line. */
    function caretOnEdgeLine(editable, idx, dir) {
      var sel = window.getSelection();
      if (!app.activeDoc().blocks[idx + dir] || !sel.focusNode) return false;
      return LineNav.onEdgeLine(editable, sel.focusNode, sel.focusOffset, dir);
    }

    /** The editable of the next text block from block `idx` in `dir` (rules stepped over), or null. */
    function neighbourEditable(idx, dir) {
      var blocks = app.activeDoc().blocks;
      var n = LineNav.nextTextBlock(blocks.map(function (b) { return b.type; }), idx, dir);
      return n === -1 ? null : app.blockEditable(blocks[n].id);
    }

    /** A line gone past a long ghosted passage can be off the screen: bring it into view. */
    function revealLine(editable, node, offset) {
      var y = LineNav.caretBox(editable, node, offset).y;
      reveal({ top: y, bottom: y });
    }

    function reveal(rect) {
      var shift = Toolbar.caretScroll(rect, visibleWritingArea(), 24);
      if (shift) el('pageContainer').scrollTop += shift;
    }

    /** Up or Down to the goal column on the line above or below, across blocks (line-nav.js). */
    function moveCaretByLine(editable, idx, ev) {
      var dir = LineNav.direction(ev);
      var sel = window.getSelection();
      if (!dir || !sel.focusNode) return false;
      var move = LineNav.move(editable, sel.focusNode, sel.focusOffset, dir, state.lineGoalX, neighbourEditable(idx, dir));
      if (!move || (move.crossed && ev.shiftKey)) return false;
      ev.preventDefault();
      state.lineGoalX = move.goal;
      if (move.crossed) move.editable.focus({ preventScroll: true });
      if (ev.shiftKey) sel.extend(move.node, move.offset);
      else sel.collapse(move.node, move.offset);
      if (move.far) revealLine(move.editable, move.node, move.offset);
      return true;
    }

    /**
     * Left at the very start of a paragraph goes to the end of the text block before it, Right at
     * the very end to the start of the next (slice U11a; rules stepped over, line-nav.js).
     */
    function moveCaretAcrossBlock(editable, idx, ev) {
      var dir = LineNav.sideways(ev);
      if (!dir) return false;
      var caret = { collapsed: window.getSelection().isCollapsed, atStart: isCaretAtStart(editable), atEnd: isCaretAtEnd(editable) };
      var neighbour = LineNav.crosses(dir, caret) ? neighbourEditable(idx, dir) : null;
      if (!neighbour) return false;
      ev.preventDefault();
      focusBlock(neighbour.closest('.wo-block').getAttribute('data-block-id'), dir < 0);
      return true;
    }

    function forgetGoal() { state.lineGoalX = null; }

    /** Up and Down keep their goal column only over a run of presses: any other key or a click ends it. */
    function bindGoal() {
      document.addEventListener('keydown', function (ev) {
        if (!LineNav.keepsGoal(ev)) forgetGoal();
      }, true);
      document.addEventListener('mousedown', forgetGoal, true);
    }

    /* ---- Nested lists (slice M2) ---- */

    /** Tab (+1) or Shift+Tab (-1) on a list item: a level in or out, the caret kept. False when it can't move. */
    function indentListItem(editable, idx, delta) {
      var blocks = app.activeDoc().blocks;
      var probe = blocks.map(function (b) { return Object.assign({}, b); });
      if (!Formats.indent(probe, idx, delta)) return false;
      var offset = app.caretOffsetIn(editable);
      app.pushUndoSnapshot();
      Formats.indent(blocks, idx, delta);
      Formats.settleStarts(blocks);
      app.renderPageBlocks();
      if (offset !== -1) app.placeCaretAt(app.blockEditable(blocks[idx].id), offset);
      else focusBlock(blocks[idx].id, false);
      app.scheduleSave();
      return true;
    }

    function bind() {
      bindInView();
      bindGoal();
    }

    return {
      beforeTyping: beforeTyping,
      bind: bind,
      bindPointer: bindPointer,
      blockChanged: blockChanged,
      caretOffsetIn: caretOffsetIn,
      caretOnEdgeLine: caretOnEdgeLine,
      caretRect: caretRect,
      focusBlock: focusBlock,
      indentListItem: indentListItem,
      isCaretAtEnd: isCaretAtEnd,
      isCaretAtStart: isCaretAtStart,
      isWholeBlock: isWholeBlock,
      markCaretBlock: markCaretBlock,
      moveCaretAcrossBlock: moveCaretAcrossBlock,
      moveCaretByLine: moveCaretByLine,
      pageSelection: pageSelection,
      placeCaretAt: placeCaretAt,
      placeNow: placeNow,
      returnTo: returnTo,
      syncPointerMode: syncPointerMode,
      titleLeadsToEmptyParagraph: titleLeadsToEmptyParagraph,
      touchMode: touchMode,
      typeAfterTheDraft: typeAfterTheDraft,
      typeInBlock: typeInBlock,
      typingOnTouch: typingOnTouch,
      visibleWritingArea: visibleWritingArea
    };
  }

  root.WriteOnCaretUi = { install: install };
})(globalThis);
