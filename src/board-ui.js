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
 *
 * Slice G4: the panel also holds the cards as a list (the canvas is opaque to the keyboard and a
 * screen reader), each with "move up", "move down" and "to column…", which move the card on the
 * canvas; "New card" makes a card for a paragraph not written yet, which Apply makes an empty
 * paragraph with the card's line as its note; the one card whose move waits is dressed as moved;
 * and "Board" in the view switch opens the place (it is a place, not a view of the page).
 */
(function (root) {
  'use strict';

  var Board = root.WriteOnBoard;
  var FocusLoop = root.WriteOnFocusLoop;
  var Drawings = root.WriteOnDrawings;
  var Core = root.WriteOnCore;

  var OPENING = 'Opening the board…';
  var APPLIED = 'Applied to the draft';
  var APPLIED_DETAIL = 'The draft’s paragraphs are in the order of the cards. Undo puts them back.';
  var IN_ORDER = 'The cards are in the draft’s order.';
  var NO_FURTHER = 'It cannot go further that way.';
  var STORE_AFTER_MS = 1500;
  // The moved card is dressed a moment after the writer lets go, never under their hand.
  var DRESS_AFTER_MS = 250;
  var PHONE = '(max-width: 760px)';
  var MOVES = [['up', '↑', 'up'], ['down', '↓', 'down']];

  function install(app) {
    var state = app.state;
    var el = app.el;
    // The open board: { canvas (the bundle's handle, once up), plan, places (the cards' on the canvas),
    // pending, applied, changed, timer, dressTimer, dressKey, at (the block to go back to) }.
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

    function make(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function items() {
      return board.plan.items;
    }

    /** What the list just did, for a screen reader: said even when the same words are said twice. */
    function say(words) {
      el('boardSaid').textContent = '';
      el('boardSaid').textContent = words;
    }

    /** The panel's words: what the cards would change, or that it has been applied. */
    function changeWords() {
      var waiting = board.pending;
      if (waiting) return waiting;
      return board.applied ? { title: APPLIED, detail: APPLIED_DETAIL, freshTitle: '', freshDetail: '', moved: 1 } : null;
    }

    /** The panel's box: what the cards would change, or that it has been applied. */
    function renderChange() {
      var words = changeWords() || { title: '', detail: '', freshTitle: '', freshDetail: '', moved: 0 };
      var shown = Boolean(changeWords());
      el('boardChange').classList.toggle('wo-hidden', !shown);
      el('boardPanel').classList.toggle('has-change', shown);
      el('boardChangeTitle').textContent = words.title;
      el('boardChangeDetail').textContent = words.detail;
      el('boardFreshTitle').textContent = words.freshTitle;
      el('boardFreshDetail').textContent = words.freshDetail;
      el('boardApplyBtn').classList.toggle('wo-hidden', !board.pending);
      // Undo puts moved paragraphs back; a new card alone has nothing to undo.
      el('boardUndoBtn').classList.toggle('wo-hidden', !words.moved);
    }

    function moveButton(item, move, ends) {
      var btn = make('button', 'wo-icon-btn', move[1]);
      btn.type = 'button';
      btn.setAttribute('data-move', move[0]);
      btn.setAttribute('aria-label', 'Move ' + item.name + ' ' + move[2]);
      btn.title = 'Move ' + move[2];
      if (ends[move[0]]) btn.setAttribute('aria-disabled', 'true');
      return btn;
    }

    function columnPicker(item, col, cols) {
      var pick = make('select', 'wo-board-to');
      pick.setAttribute('data-move', 'column');
      pick.setAttribute('aria-label', 'Move ' + item.name + ' to column…');
      pick.appendChild(make('option', '', 'To column…')).value = '';
      cols.forEach(function (other) {
        if (other !== col) pick.appendChild(make('option', '', other.title)).value = other.id;
      });
      return pick;
    }

    /** A new card's line, to edit here, and the way to take the card away. */
    function freshParts(item, row, moves) {
      var line = make('input', 'wo-board-line');
      line.type = 'text';
      line.value = item.words;
      line.maxLength = 200;
      line.placeholder = 'What this paragraph will do';
      line.setAttribute('aria-label', 'New card, not written yet: what its paragraph will do');
      row.appendChild(line);
      var drop = make('button', 'wo-icon-btn', '×');
      drop.type = 'button';
      drop.setAttribute('data-move', 'remove');
      drop.setAttribute('aria-label', 'Remove this new card');
      drop.title = 'Remove';
      moves.appendChild(drop);
    }

    function cardRow(item, at, col, cols) {
      var row = make('li', 'wo-board-row' + (item.fresh ? ' is-new' : ''));
      row.setAttribute('data-card', item.id);
      var moves = make('span', 'wo-board-moves');
      MOVES.forEach(function (move) {
        moves.appendChild(moveButton(item, move, { up: at === 0, down: at === col.cards.length - 1 }));
      });
      if (cols.length > 1) moves.appendChild(columnPicker(item, col, cols));
      if (item.fresh) freshParts(item, row, moves);
      else {
        var words = make('span', 'wo-board-words');
        words.appendChild(make('b', '', item.name + (item.planned ? ' · not written yet' : '')));
        words.appendChild(document.createTextNode(' ' + item.words));
        row.appendChild(words);
      }
      row.appendChild(moves);
      return row;
    }

    /** The cards as a list: each column with its cards as they sit, and the ways to move each. */
    function renderList() {
      var cols = Board.columns(items(), board.places);
      var list = el('boardList');
      list.textContent = '';
      var count = 0;
      cols.forEach(function (col) {
        var section = make('section', 'wo-board-col');
        section.appendChild(make('h4', '', col.title));
        var cards = section.appendChild(make('ol'));
        if (!col.cards.length) section.appendChild(make('p', 'wo-board-none', 'No cards.'));
        col.cards.forEach(function (item, at) { cards.appendChild(cardRow(item, at, col, cols)); });
        count += col.cards.length;
        list.appendChild(section);
      });
      el('boardCardsSummary').textContent = 'Cards (' + count + ')';
    }

    function control(id, move) {
      var rows = Array.prototype.filter.call(el('boardList').querySelectorAll('[data-card]'), function (row) {
        return row.getAttribute('data-card') === id;
      });
      return rows.length ? rows[0].querySelector(move === 'line' ? 'input' : '[data-move="' + move + '"]') : null;
    }

    function phone() {
      return typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;
    }

    function showPlace() {
      el('boardTitle').textContent = Board.placeTitle(app.activeDoc().title);
      setNote(OPENING, false);
      say('');
      renderChange();
      el('boardList').textContent = '';
      // On a phone the canvas has the room: the list is one tap away.
      el('boardCards').open = !phone();
      document.body.classList.add('wo-drawing-open');
      el('boardView').classList.remove('wo-hidden');
      el('boardTitle').focus();
    }

    function hidePlace() {
      var at = board.at;
      clearTimeout(board.timer);
      clearTimeout(board.dressTimer);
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

    /** The cards on the canvas are at `places`: say what that would change, in the panel and the list. */
    function read(places, keepList) {
      board.places = places;
      board.pending = Board.pending(items(), places);
      renderChange();
      if (!keepList) renderList();
    }

    /** The one card whose move waits is dressed as moved (and undressed when it no longer is). */
    function dress() {
      var list = Board.dressed(items(), board.pending);
      var key = list === items() ? '' : board.pending.one + ' ' + board.pending.order.join(' ');
      if (key === board.dressKey) return;
      board.dressKey = key;
      board.places = board.canvas.setCards(list);
    }

    function dressSoon() {
      clearTimeout(board.dressTimer);
      board.dressTimer = setTimeout(function () {
        if (board.canvas.busy()) return dressSoon();
        dress();
      }, DRESS_AFTER_MS);
    }

    /**
     * The cards the draft has now, where the board has them; where the two disagree the draft wins
     * unless `keep` (true, or the columns the draft has left as they were: a move there still waits).
     */
    function sync(keep) {
      var places = board.canvas.setCards(items());
      board.dressKey = '';
      var moves = Board.arrange(items(), places, keep);
      if (moves.length) places = board.canvas.move(moves);
      read(places, false);
      dress();
    }

    /** The draft read again, and the cards made to agree with it. */
    function follow() {
      var doc = app.activeDoc();
      board.plan = Board.plan(blocksOf(doc), null, doc.meta.paragraphNotes);
      sync(false);
      store();
    }

    /** The board changed, by the writer's hand or the list: say what it would do to the draft, and store it soon. */
    function touched(places, keepList) {
      board.applied = false;
      board.changed = true;
      read(places, keepList);
      clearTimeout(board.timer);
      board.timer = setTimeout(store, STORE_AFTER_MS);
    }

    function onChange(places) {
      touched(places, false);
      dressSoon();
    }

    /** A card moved from the list: the canvas puts it there, and where it now is is said. */
    function moveCard(id, to, from) {
      var next = Board.shift(items(), board.places, id, to);
      if (!next) return say(Board.seatWords(items(), board.places, id) + ' ' + NO_FURTHER);
      touched(board.canvas.move(Board.arrange(next, board.places, false)), false);
      dress();
      say(Board.seatWords(items(), board.places, id) + (board.pending ? '' : ' ' + IN_ORDER));
      control(id, from).focus();
    }

    /** A card for a paragraph not written yet, at the foot of the last column; its line is typed in the list. */
    function newCard() {
      if (!board.canvas) return;
      var had = {};
      board.places.forEach(function (p) { had[p.id] = true; });
      touched(board.canvas.addCard(Board.newCard(items(), board.places)), false);
      var made = board.places.filter(function (p) { return !had[p.id]; })[0];
      say('New card added. ' + Board.seatWords(items(), board.places, made.id));
      el('boardCards').open = true;
      control(made.id, 'line').focus();
    }

    function removeCard(id) {
      touched(board.canvas.remove(id), false);
      say('New card removed.');
      el('boardNewBtn').focus();
    }

    function cardOf(target) {
      return target.closest('[data-card]').getAttribute('data-card');
    }

    function onListClick(ev) {
      var btn = ev.target.closest('button[data-move]');
      if (!btn) return;
      var move = btn.getAttribute('data-move');
      if (move === 'remove') removeCard(cardOf(btn));
      else moveCard(cardOf(btn), move, move);
    }

    function cardName(pick) {
      return pick.getAttribute('aria-label').replace(/^Move | to column…$/g, '');
    }

    /** A column the arrows passed is let go: the list says "To column…" again. */
    function letGo(pick) {
      pick.removeAttribute('data-held');
      pick.value = '';
    }

    /**
     * "To column…" changed. From the open list, the choice is the move. An arrow on the closed list
     * changes it at each press (Chromium on Windows and Linux): that column is held, and Enter moves.
     */
    function onColumn(pick) {
      if (!pick.value) return letGo(pick);
      if (board.keyed !== pick) return moveCard(cardOf(pick), pick.value, 'column');
      pick.setAttribute('data-held', 'true');
      say(pick.options[pick.selectedIndex].textContent + ': press Enter to move ' + cardName(pick) + ' there, Esc to leave it.');
    }

    /** "To column…" chosen, or a new card's line typed: the list stays as it is under the writer's hands. */
    function onListChange(ev) {
      if (ev.target.matches('select')) return onColumn(ev.target);
      touched(board.canvas.setWords(cardOf(ev.target), Board.newText(Board.intent(ev.target.value))), true);
    }

    /** A key on "To column…": Enter moves the card to the column showing, Esc lets a held one go; any other may change it. */
    function onListKeydown(ev) {
      var pick = ev.target.closest('select[data-move]');
      if (!pick) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (pick.value) moveCard(cardOf(pick), pick.value, 'column');
      } else if (ev.key === 'Escape') {
        if (!pick.hasAttribute('data-held')) return;
        ev.preventDefault();
        ev.stopPropagation();
        letGo(pick);
        say(cardName(pick) + ' stays where it is.');
      } else {
        // A change this key makes comes before the next turn; one from an open list comes later.
        board.keyed = pick;
        setTimeout(function () { if (board && board.keyed === pick) board.keyed = null; }, 0);
      }
    }

    /** Left with a column held and no Enter: nothing was chosen. */
    function onListFocusout(ev) {
      if (ev.target.matches('select[data-held]')) letGo(ev.target);
    }

    function storeNotes(doc, notes) {
      if (notes.length) doc.meta.paragraphNotes = notes;
      else delete doc.meta.paragraphNotes;
    }

    function apply() {
      var doc = app.activeDoc();
      var next = board.pending && Board.applied(doc.blocks, doc.meta.paragraphNotes, board.pending, function () { return Core.createBlock('p', ['']); });
      if (!next) return;
      app.pushUndoSnapshot();
      doc.blocks = next.blocks;
      storeNotes(doc, next.notes);
      // Each new card is its paragraph's card from here on.
      board.canvas.adopt(next.adopted);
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
      mine.plan = Board.plan(blocksOf(doc), stored, doc.meta.paragraphNotes);
      return bridge.openBoard({
        host: el('boardHost'),
        scene: stored && stored.scene,
        renames: mine.plan.renames,
        theme: Drawings.theme(document.documentElement.dataset.scheme),
        labels: { name: 'Board', canvas: 'Board canvas', newCard: Board.NEW_TAG },
        openLink: app.drawingUi.openLink,
        onChange: onChange
      }).then(function (canvas) {
        if (board !== mine) return canvas.close();
        mine.canvas = canvas;
        setNote('', false);
        if (canvas.leftOut) app.showToast(Board.LEFT_OUT, null, Drawings.LEFT_OUT_MS);
        sync(mine.plan.inStep || mine.plan.kept);
        if (!stored) canvas.fit();
      });
    }

    /** Open the Board on the active draft. */
    function open() {
      if (board || !app.activeDoc()) return Promise.resolve();
      if (state.sourceMode) app.toggleSourceMode();
      app.earPassUi.stopIfReading(); // the page it marks is behind the Board
      app.modal.closePopovers();
      board = { canvas: null, plan: null, places: [], pending: null, applied: false, changed: false, timer: null, dressTimer: null, dressKey: '', at: state.activeBlockId };
      showPlace();
      return app.loadCanvas().then(start, noCanvas);
    }

    // Esc on the place's own bar and panel leaves; on the canvas it is the canvas's own key. It goes
    // no further, so the page's Esc does nothing behind the board. Tab stays in the place: from its
    // last control to its first, and back (src/focus-loop.js).
    function onKeydown(ev) {
      if (FocusLoop.keep(ev, el('boardView'))) return;
      if (ev.key !== 'Escape' || ev.target.closest('#boardHost')) return;
      ev.stopPropagation();
      close();
    }

    function bind() {
      el('boardBtn').addEventListener('click', open);
      // "Board" in the view switch opens the place: it is no view of the page, so the switch keeps the
      // view it had. The More sheet's entry (#mobileBoardBtn) is wired by app.js, which closes the sheet.
      el('viewBoardBtn').addEventListener('click', open);
      el('boardNewBtn').addEventListener('click', newCard);
      el('boardList').addEventListener('click', onListClick);
      el('boardList').addEventListener('change', onListChange);
      el('boardList').addEventListener('keydown', onListKeydown);
      el('boardList').addEventListener('focusout', onListFocusout);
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
