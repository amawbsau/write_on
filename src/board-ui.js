/*
 * Write_On's Board (docs/adr/0052, stream #259 slice G3): a place of its own for planning a piece.
 * Tools › Board… (and the palette, and the phone's More menu) opens it: the draft steps aside and
 * a free canvas has the window, with a card for each paragraph under its heading's column. The
 * writer moves cards, draws, connects and pins notes; the panel says what moving the cards would
 * change in the draft, and "Apply to the draft" does it, undone by Undo here or the page's own
 * undo. The board is stored with the draft (meta.board) as it changes. A UI part (docs/adr/0037):
 * app.js calls install(app) once. The canvas is the drawing bundle's (docs/adr/0044), asked for
 * through the drawing place's loader; a copy of the app without it says where the Board opens and
 * leaves a stored board as it is. The rules are in board.js.
 */
(function (root) {
  'use strict';

  var Board = root.WriteOnBoard;
  var Drawings = root.WriteOnDrawings;
  var Core = root.WriteOnCore;

  var OPENING = 'Opening the board…';
  var APPLIED = 'Applied to the draft';
  var APPLIED_DETAIL = 'The draft’s paragraphs are in the order of the cards. Undo puts them back.';
  var STORE_AFTER_MS = 1500;

  function install(app) {
    var state = app.state;
    var el = app.el;
    // The open board: { canvas (the bundle's handle, once up), plan, pending, applied, changed, timer, at (the block to go back to) }.
    var board = null;

    function plainText(block) {
      return Core.stripMarkdownFormatting(Core.resolveInlineClean(Core.shownVariant(block)));
    }

    /** The draft's blocks as the rules read them: plain words, ghosted or not. */
    function blocksOf(doc) {
      return doc.blocks.map(function (b) {
        return { id: b.id, type: b.type || 'p', ghosted: Boolean(b.ghosted), text: b.type === 'code' || b.type === 'hr' ? '' : plainText(b) };
      });
    }

    function setNote(words, urgent) {
      el('boardNote').setAttribute('role', urgent ? 'alert' : 'status');
      el('boardNote').textContent = words;
    }

    /** The panel's box: what the cards would change, or that it has been applied. */
    function renderChange() {
      var waiting = board.pending;
      var shown = Boolean(waiting) || board.applied;
      el('boardChange').classList.toggle('wo-hidden', !shown);
      el('boardPanel').classList.toggle('has-change', shown);
      el('boardChangeTitle').textContent = waiting ? waiting.title : shown ? APPLIED : '';
      el('boardChangeDetail').textContent = waiting ? waiting.detail : shown ? APPLIED_DETAIL : '';
      el('boardApplyBtn').classList.toggle('wo-hidden', !waiting);
    }

    function showPlace() {
      el('boardTitle').textContent = Board.placeTitle(app.activeDoc().title);
      setNote(OPENING, false);
      renderChange();
      document.body.classList.add('wo-drawing-open');
      el('boardView').classList.remove('wo-hidden');
      el('boardTitle').focus();
    }

    function hidePlace() {
      var at = board.at;
      clearTimeout(board.timer);
      board = null;
      el('boardView').classList.add('wo-hidden');
      document.body.classList.remove('wo-drawing-open');
      setNote('', false);
      var doc = app.activeDoc();
      var first = doc && doc.blocks[0];
      // Back in the draft: in the paragraph the caret was in, or the first when it was in none.
      if (at || first) app.focusBlock(at || first.id);
    }

    /** The board kept with the draft; one over the limit is not, and the place says so. */
    function store() {
      clearTimeout(board.timer);
      var doc = app.activeDoc();
      var record = Board.record(board.canvas.scene(), board.plan.items);
      if (Board.tooLarge(record)) return setNote(Board.sizeWords(record), true);
      setNote('', false);
      doc.meta.board = record;
      board.changed = false;
      app.saveToStorage();
    }

    /** The cards the draft has now, where the board has them; where the two disagree the draft wins unless `keep`. */
    function sync(keep) {
      var items = board.plan.items;
      var places = board.canvas.setCards(items);
      var moves = Board.arrange(items, places, keep);
      if (moves.length) places = board.canvas.move(moves);
      board.pending = Board.pending(items, places);
      renderChange();
    }

    /** The draft read again, and the cards made to agree with it. */
    function follow() {
      board.plan = Board.plan(blocksOf(app.activeDoc()), null);
      sync(false);
      store();
    }

    /** The writer changed the board: say what it would do to the draft, and store it soon. */
    function onChange(places) {
      board.applied = false;
      board.changed = true;
      board.pending = Board.pending(board.plan.items, places);
      renderChange();
      clearTimeout(board.timer);
      board.timer = setTimeout(store, STORE_AFTER_MS);
    }

    function apply() {
      var doc = app.activeDoc();
      var blocks = board.pending && Board.reorder(doc.blocks, board.pending.order);
      if (!blocks) return;
      app.pushUndoSnapshot();
      doc.blocks = blocks;
      app.renderPageBlocks();
      board.applied = true;
      follow();
      el('boardUndoBtn').focus();
    }

    /** Undo: after Apply, the page's own undo and the cards follow; before it, the cards go back to the draft's order. */
    function undo() {
      if (board.applied) app.performUndo();
      board.applied = false;
      follow();
      el('boardTitle').focus();
    }

    function close() {
      if (!board) return;
      if (board.canvas && board.changed) store();
      if (board.canvas) board.canvas.close();
      hidePlace();
    }

    /** No canvas in this copy of the app: back in the draft, told where the Board opens. The stored board is not touched. */
    function noCanvas() {
      hidePlace();
      app.showToast(Board.WHERE, null, 9000);
    }

    function start(bridge) {
      if (!bridge.openBoard) return noCanvas();
      var mine = board;
      var doc = app.activeDoc();
      var stored = Board.stored(doc.meta);
      mine.plan = Board.plan(blocksOf(doc), stored);
      return bridge.openBoard({
        host: el('boardHost'),
        scene: stored && stored.scene,
        renames: mine.plan.renames,
        theme: Drawings.theme(document.documentElement.dataset.scheme),
        labels: { name: 'Board', canvas: 'Board canvas' },
        onChange: onChange
      }).then(function (canvas) {
        if (board !== mine) return canvas.close();
        mine.canvas = canvas;
        setNote('', false);
        sync(mine.plan.inStep);
        if (!stored) canvas.fit();
      });
    }

    /** Open the Board on the active draft. */
    function open() {
      if (board || !app.activeDoc()) return Promise.resolve();
      if (state.sourceMode) app.toggleSourceMode();
      app.modal.closePopovers();
      board = { canvas: null, plan: null, pending: null, applied: false, changed: false, timer: null, at: state.activeBlockId };
      showPlace();
      return app.loadCanvas().then(start, noCanvas);
    }

    // Esc on the place's own bar and panel leaves; on the canvas it is the canvas's own key. It goes
    // no further, so the page's Esc does nothing behind the board.
    function onKeydown(ev) {
      if (ev.key !== 'Escape' || ev.target.closest('#boardHost')) return;
      ev.stopPropagation();
      close();
    }

    function bind() {
      el('boardBtn').addEventListener('click', open);
      el('boardCloseBtn').addEventListener('click', close);
      el('boardApplyBtn').addEventListener('click', apply);
      el('boardUndoBtn').addEventListener('click', undo);
      el('boardView').addEventListener('keydown', onKeydown);
    }

    return {
      bind: bind,
      open: open,
      close: close,
      isOpen: function () { return Boolean(board); }
    };
  }

  root.WriteOnBoardUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
