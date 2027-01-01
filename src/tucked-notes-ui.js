/*
 * Write_On's notes to develop tucked away in Write (ADR 0097, stream #420, T2): out of sight, with a dot in the
 * margin, while the writer is elsewhere. What keeps a note from being lost unseen is one rule: a note is in sight
 * wherever something can act on it. A paragraph's notes show while it has the caret, words of it are chosen, it is
 * one of several paragraphs chosen, a menu or a dialog opened from it is open, or the find bar is; so no key, menu,
 * paste, drag or sweep meets a note that isn't seen, and every way of acting on words is left as it is.
 * A press shows them only once it is over, or the words would move under the pointer; a key that comes before then
 * shows them and, if it would have changed them, does nothing else.
 * A press past the last word that shows, where a note out of sight comes after it, means the paragraph's end: the
 * caret goes after the note, or what is typed would go in front of it.
 * A table's cells are one block here. The spaces beside a note are src/note-gaps.js's.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var FlowMarks = root.WriteOnFlowMarks;
  var Gaps = root.WriteOnNoteGaps;
  var LineNav = root.WriteOnLineNav;
  var Places = root.WriteOnWordPlaces;

  var TUCKED = 'is-tucked';
  var BLOCK = '.wo-block[data-block-id]';
  var A_KEY_ALONE = /^(?:Shift|Control|Alt|Meta|CapsLock|AltGraph)$/;
  /** What can act on the words before a press is over. */
  var ACTS = ['keydown', 'beforeinput', 'compositionstart', 'cut', 'paste'];
  /** By touch the click, and the caret with it, come a moment after the finger has left. */
  var TAP_MS = 350;

  function idOf(blockEl) { return blockEl.getAttribute('data-block-id'); }

  /** The notes of a block that Write shows no other way: not those in ghosted text, which is out of sight there itself. */
  function notesOf(blockEl) {
    return Array.from(blockEl.querySelectorAll('.wo-develop')).filter(function (note) { return !note.closest('.wo-ghost'); });
  }

  function wordsOf(note) { return FlowMarks.partsOf(note.textContent).words; }

  /** The place a press is past the words of, in a block whose notes are out of sight; null for any other press. */
  function pressedPast(ev) {
    var target = ev.target;
    var blockEl = target.closest ? target.closest(BLOCK) : null; // the document has no block round it
    if (!blockEl || !blockEl.classList.contains(TUCKED) || target.closest('button')) return null;
    var box = target.closest('.wo-editable, .wo-cell') || blockEl.querySelector('.wo-editable');
    if (!box) return null;
    var words = document.createRange();
    words.selectNodeContents(box);
    var lines = LineNav.groupLines(words.getClientRects ? words.getClientRects() : []);
    return LineNav.pastEnd(lines, ev.clientX, ev.clientY) ? { blockEl: blockEl, box: box } : null;
  }

  /** The caret to the end of a place, when it is collapsed in it. */
  function caretToEnd(box) {
    var sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed || !box.contains(sel.anchorNode)) return;
    var end = document.createRange();
    end.selectNodeContents(box);
    sel.collapse(end.endContainer, end.endOffset);
  }

  /** What the dot is, for a screen reader and the pointer: "2 notes to develop: find a reference; which standard?". */
  function labelFor(notes) {
    return (notes.length === 1 ? 'Note' : notes.length + ' notes') + ' to develop: ' + notes.map(wordsOf).join('; ');
  }

  function mark(className, text) {
    var span = document.createElement('span');
    span.className = className;
    span.setAttribute('aria-hidden', 'true');
    span.textContent = text;
    return span;
  }

  function install(app) {
    var state = app.state;
    var atWork = []; // the ids of the blocks whose notes are in sight
    var pressing = false;
    var past = null; // the place the press was past the words of
    var timer = 0;

    function page() { return app.el('editorContainer'); }

    function blocks(selector) { return Array.from(page().querySelectorAll(selector)); }

    function finding() { return !app.el('findBar').classList.contains('wo-hidden'); }

    /* ---- Which blocks are at work ---- */

    function blockRound(node) {
      var box = node && Places.placeOf(node);
      return box ? [idOf(box.closest(BLOCK))] : [];
    }

    /** The blocks the browser's selection has words of. */
    function chosenBlocks() {
      var sel = window.getSelection();
      var range = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
      if (!range || !range.intersectsNode(page())) return [];
      return blocks(BLOCK).filter(function (blockEl) { return range.intersectsNode(blockEl); }).map(idOf);
    }

    function severalChosen() {
      var over = app.getMultiSelectedBlockRange();
      return over ? over.blocks.map(function (b) { return b.id; }) : [];
    }

    /** The paragraph whose words the toolbar holds as chosen, when a field has taken the selection. */
    function heldBlocks() {
      var held = window.getSelection().rangeCount ? null : state.selectionState;
      return held && held.range ? [held.blockId] : [];
    }

    function somethingOpen() { return Boolean(app.anyPopoverOpen() || app.openModalId()); }

    function blocksAtWork() {
      var now = blockRound(document.activeElement).concat(chosenBlocks(), severalChosen(), heldBlocks());
      return somethingOpen() ? now.concat(atWork) : now;
    }

    function isAtWork(blockEl) { return finding() || atWork.indexOf(idOf(blockEl)) !== -1; }

    /* ---- Out of sight, and back ---- */

    function untuck(blockEl) {
      blockEl.classList.remove(TUCKED);
      var dot = blockEl.querySelector('.wo-tucked-dot');
      if (dot) dot.remove();
    }

    function dotFor(blockEl, notes) {
      var dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'wo-tucked-dot';
      dot.title = labelFor(notes);
      dot.setAttribute('aria-label', labelFor(notes) + '. Show in the text');
      if (notes.length > 1) dot.appendChild(mark('wo-tucked-count', String(notes.length)));
      dot.appendChild(mark('wo-tucked-mark', ''));
      dot.addEventListener('click', function (ev) {
        ev.stopPropagation();
        bring(blockEl);
      });
      return dot;
    }

    /** A block's notes as the view and the writer's place have them now. */
    function tuck(blockEl) {
      untuck(blockEl);
      Gaps.open(blockEl);
      if (app.currentViewMode() !== 'write' || isAtWork(blockEl) || blockEl.classList.contains('is-ghosted')) return;
      var notes = notesOf(blockEl);
      if (!notes.length) return;
      new Set(notes.map(Places.placeOf)).forEach(Gaps.close);
      blockEl.classList.add(TUCKED);
      blockEl.insertBefore(dotFor(blockEl, notes), blockEl.firstChild);
    }

    /** One Tab stop among the dots, as the page is one (ADR 0062): the next note after the caret's paragraph, else the first. */
    function syncStop() {
      var dots = blocks('.wo-tucked-dot');
      var last = state.activeBlockId ? page().querySelector('.wo-block[data-block-id="' + state.activeBlockId + '"]') : null;
      var next = last && dots.find(function (dot) { return last.compareDocumentPosition(dot) & 4; }); // Node.DOCUMENT_POSITION_FOLLOWING
      dots.forEach(function (dot) { dot.tabIndex = dot === (next || dots[0]) ? 0 : -1; });
    }

    /** The whole page drawn, or its view changed, or the find bar opened or closed. */
    function follow() {
      atWork = blocksAtWork();
      new Set(blocks('.wo-develop, .wo-tucked-dot, .wo-develop-gap').map(function (node) { return node.closest(BLOCK); })).forEach(tuck);
      syncStop();
    }

    /** One block drawn again. */
    function afterBlock(blockEl) {
      tuck(blockEl);
      syncStop();
    }

    /** The writer may be somewhere else now: the blocks left are tucked, those come to shown. The blocks whose notes came into sight. */
    function settle() {
      if (pressing) return [];
      var was = atWork;
      atWork = blocksAtWork();
      if (was.join() === atWork.join()) return [];
      var here = blocks(BLOCK).filter(function (blockEl) { return was.concat(atWork).indexOf(idOf(blockEl)) !== -1; });
      var came = here.filter(function (blockEl) { return isAtWork(blockEl) && blockEl.classList.contains(TUCKED); });
      came.forEach(untuck); // the spaces stay as they are drawn: the caret may be in one
      here.filter(function (blockEl) { return !isAtWork(blockEl); }).forEach(tuck);
      syncStop();
      app.hungCaretUi.follow(); // the words have moved, and no event says so
      return came;
    }

    /** settle(), and after a press past the words of a block it shows, the caret goes to that place's end. */
    function settlePress() {
      var came = settle();
      if (past && came.indexOf(past.blockEl) !== -1) caretToEnd(past.box);
      past = null;
      return came;
    }

    /* ---- The dot pressed ---- */

    /** The caret just after a note; after the take or the side note it is in, where no letter can go. */
    function caretAfter(note, box) {
      var piece = Places.pieceRound(note, box);
      if (!piece) return void app.placeCaretAt(box, Places.rangeOf(box, 0, note, note.childNodes.length).toString().length);
      box.focus();
      var after = document.createRange();
      after.setStartAfter(piece);
      window.getSelection().collapse(after.startContainer, after.startOffset);
    }

    /** The caret after a note in a table: its cell shows what is typed there once the caret is in it. */
    function caretInCell(words, box) {
      box.focus();
      var at = box.textContent.indexOf(words);
      if (at !== -1) app.placeCaretAt(box, at + words.length);
    }

    /** A block's notes in sight again, with the caret by the first. False when it has none out of sight. */
    function bring(blockEl) {
      if (!blockEl.classList.contains(TUCKED)) return false;
      over();
      var note = notesOf(blockEl)[0];
      var box = Places.placeOf(note);
      if (Places.isCell(box)) caretInCell(note.textContent, box);
      else caretAfter(note, box);
      settle();
      if (note.isConnected && note.scrollIntoView) note.scrollIntoView({ block: 'nearest' });
      return true;
    }

    /** Show me, for a paragraph: false when it has no note out of sight that can be brought back. */
    function show(blockId) {
      var blockEl = page().querySelector('.wo-block[data-block-id="' + blockId + '"]');
      return Boolean(blockEl) && bring(blockEl);
    }

    /* ---- A press ---- */

    function onPress(ev) {
      past = pressedPast(ev);
      clearTimeout(timer);
      pressing = true;
    }

    function over() {
      clearTimeout(timer);
      pressing = false;
    }

    function overIn(ms) {
      if (!pressing) return;
      if (!page().querySelector('.wo-develop')) return void over(); // nothing to show or tuck
      clearTimeout(timer);
      timer = setTimeout(function () {
        over();
        settlePress();
      }, ms);
    }

    /** Whether what is about to happen may change a note in these blocks: one among what is chosen, or beside the caret for a deletion. */
    function reaches(ev, came) {
      if (state.multiBlockSelection) return true;
      var range = window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null;
      if (!range || range.collapsed) return /^(?:Backspace|Delete)$/.test(ev.key) || /^delete/.test(ev.inputType);
      return came.some(function (blockEl) { return notesOf(blockEl).some(function (note) { return range.intersectsNode(note); }); });
    }

    /** Something acts on the words before a press has shown what is hidden there: that comes first, and is all it does if it would reach a note. */
    function onAct(ev) {
      if (!pressing || A_KEY_ALONE.test(ev.key)) return; // Ctrl alone does nothing: the letter after it may cut
      over();
      var came = settlePress();
      if (!came.length || !reaches(ev, came)) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }

    /** The focus has left a place, for nowhere: to another place, its own arrival says so. */
    function onLeave(ev) {
      if (!ev.relatedTarget && ev.target !== document.activeElement) settle();
    }

    function bind() {
      page().addEventListener('focusout', onLeave);
      document.addEventListener('focusin', settle);
      document.addEventListener('selectionchange', settle);
      document.addEventListener('pointerdown', onPress, true);
      document.addEventListener('pointerup', function (ev) { overIn(ev.pointerType === 'touch' ? TAP_MS : 0); }, true);
      ['pointercancel', 'click', 'contextmenu', 'dragstart'].forEach(function (type) {
        document.addEventListener(type, function () { overIn(0); }, true);
      });
      window.addEventListener('blur', over);
      ACTS.forEach(function (type) { window.addEventListener(type, onAct, true); });
    }

    return { afterBlock: afterBlock, bind: bind, follow: follow, settle: settle, show: show };
  }

  root.WriteOnTuckedNotesUi = { install: install };
})(globalThis);
