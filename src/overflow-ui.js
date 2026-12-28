/*
 * Write_On's Overflow (ADR 0037; stream #188, app-split step 6 part 16): the panel's opening and
 * closing, its cards with their editor, drag and Recently deleted, the note box and scratch notes,
 * and sweeping words or whole paragraphs off the page into a card (ADR 0075).
 * A UI part: app.js builds the app context and calls install(app) once, before the right-click menu's.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var OverflowBin = root.WriteOnOverflowBin;
  var OverflowCards = root.WriteOnOverflowCards;
  var Audio = root.WriteOnAudio;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var el = app.el;
    var state = app.state;
    var showToast = app.showToast;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var markSessionActivity = app.markSessionActivity;
    var renderPageBlocks = app.renderPageBlocks;
    var focusBlock = app.focusBlock;
    var findBlockIndex = app.findBlockIndex;
    var splitEditableSelectionMarkdown = app.splitEditableSelectionMarkdown;
    var hiddenQuoteMark = app.hiddenQuoteMark;
    var withQuoteClosing = app.withQuoteClosing;
    var currentViewMode = app.currentViewMode;
    var clearMultiBlockSelection = app.clearMultiBlockSelection;
    var clearBrowserSelection = app.clearBrowserSelection;
    var appendGhostDisplayRuns = app.appendGhostDisplayRuns;
    var copyToClipboard = app.copyToClipboard;
    var phoneWidth = app.phoneWidth;
    var onlyPanelWhenNarrow = app.onlyPanelWhenNarrow;
    var syncOpenDrawersLayout = app.syncOpenDrawersLayout;
    var renderHandInk = app.renderHandInk;

    /** Overflow's tab of the panel it shares with Sources (src/source-cards-ui.js, ADR 0069). */
    function toggleOverflowDrawer(force) {
      app.toggleSidePanel('overflow', force);
    }

    /** The panel itself, open or closed; which tab it shows is the part's. */
    function setSidePanel(open) {
      state.overflowOpen = open;
      if (state.overflowOpen) onlyPanelWhenNarrow('overflow');
      el('overflowDrawer').classList.toggle('wo-hidden', !state.overflowOpen);
      if (!state.overflowOpen) setOverflowExtras(false);
      syncOpenDrawersLayout();
      if (state.overflowOpen) renderOverflowDrawer();
      renderHandInk();
    }

    /*
     * Overflow's stash box and scratch notes (slice 15f). Midnight blue's Overflow shows only the
     * cards, as the reference's does; "notes" on its hint line and the palette bring the two up,
     * until Overflow closes. Other themes always show them; the command takes you there.
     */
    function setOverflowExtras(open) {
      el('overflowDrawer').classList.toggle('is-extras-open', open);
      el('overflowExtrasBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function openOverflowExtras(open) {
      if (!state.overflowOpen) toggleOverflowDrawer(true);
      setOverflowExtras(open);
      if (open) el('overflowInput').focus();
    }

    /**
     * What the selection covers of one paragraph: `kept`, for its card, and `left`, the words that stay
     * on the page (null: none, so the paragraph goes whole, its other takes with it). In Write, ghosted
     * text is out of sight, so a paragraph with nothing else left goes whole too.
     */
    function cutFromBlock(blk, editable, range, fallback) {
      var parts = splitEditableSelectionMarkdown(editable, range);
      var shown = blk.type === 'code' ? parts : parts.asShown();
      var before = parts.beforeMd === hiddenQuoteMark(editable) ? '' : parts.beforeMd;
      var after = parts.afterMd === withQuoteClosing(editable, '') ? '' : parts.afterMd;
      var stays = currentViewMode() === 'write' ? Core.resolveInlineClean(before + after, { keepNotes: true }) : before + after;
      if (!stays.trim()) return { kept: blk, left: null };
      var kept = OverflowCards.part(blk, shown.selectedMd.trim() ? shown.selectedMd : fallback);
      if (blk.type === 'code') return { kept: kept, left: (parts.beforeMd + parts.afterMd).replace(/\n$/, '') };
      return { kept: kept, left: parts.left() };
    }

    /** What a selection covers of each paragraph it reaches, first to last; nothing when one has gone from the draft. */
    function cutsOfSelection(doc, selInfo) {
      var ends = [selInfo.startBlockId || selInfo.blockId, selInfo.endBlockId || selInfo.blockId].map(function (id) { return findBlockIndex(doc, id); });
      if (ends.indexOf(-1) !== -1) return [];
      return doc.blocks.slice(Math.min(ends[0], ends[1]), Math.max(ends[0], ends[1]) + 1).map(function (blk) {
        var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + blk.id + '"] .wo-editable');
        var range = editable && selInfo.range ? withinEditable(selInfo.range, editable) : null;
        return Object.assign({ blk: blk }, range ? cutFromBlock(blk, editable, range, selInfo.multiBlock ? '' : selInfo.text) : { kept: blk, left: null });
      });
    }

    /** The part of `range` inside this editable, or null when neither of its ends is. */
    function withinEditable(range, editable) {
      var startsIn = editable.contains(range.startContainer);
      var endsIn = editable.contains(range.endContainer);
      if (!startsIn && !endsIn) return null;
      var part = document.createRange();
      part.selectNodeContents(editable);
      if (startsIn) part.setStart(range.startContainer, range.startOffset);
      if (endsIn) part.setEnd(range.endContainer, range.endOffset);
      return part;
    }

    /** Paragraphs, or the part of them each cut covers, to one new card at the top of Overflow; the page keeps what is left. */
    function sweepCuts(doc, cuts) {
      var text = OverflowCards.write(cuts.map(function (cut) { return cut.kept; }));
      if (text) doc.overflow.unshift({ id: Core.nextId('ov'), text: text, createdAt: Date.now() });
      cuts.forEach(function (cut) {
        if (cut.left === null) doc.blocks.splice(doc.blocks.indexOf(cut.blk), 1);
        else cut.blk.variants[cut.blk.activeVariant] = cut.left;
      });
      if (!doc.blocks.length) doc.blocks.push(Core.createBlock('p', ['']));
    }

    function sweepSelectionOrBlockToOverflow(explicitSelInfo) {
      var asked = explicitSelInfo && typeof explicitSelInfo.text === 'string' && (explicitSelInfo.range || explicitSelInfo.multiBlock);
      var selInfo = asked ? explicitSelInfo : app.chosenNow();
      if (!selInfo || !selInfo.text.trim()) return state.activeBlockId ? sweepBlockToOverflow(state.activeBlockId) : false;
      var doc = activeDoc();
      var cuts = cutsOfSelection(doc, selInfo);
      if (!cuts.length) return false;
      pushUndoSnapshot();
      sweepCuts(doc, cuts);
      clearMultiBlockSelection();
      renderPageBlocks();
      clearBrowserSelection();
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
      if (Audio) Audio.playSweep();
      saveToStorage();
      showToast('Swept selection to Overflow');
      return true;
    }

    function sweepBlockToOverflow(blockId) {
      var doc = activeDoc();
      var idx = findBlockIndex(doc, blockId);
      if (idx === -1) return false;
      pushUndoSnapshot();
      sweepCuts(doc, [{ blk: doc.blocks[idx], kept: doc.blocks[idx], left: null }]);
      recordHistorySnapshot('Swept paragraph to Overflow');
      renderPageBlocks();
      if (Audio) Audio.playSweep();
      saveToStorage();
      showToast('Swept block to Overflow');
      return true;
    }

    function renderOverflowDrawer() {
      var doc = activeDoc();
      var list = el('overflowList');
      if (!doc || !list) return;
      var meta = doc.meta;

      var scratch = el('overflowScratchpad');
      if (scratch && !app.fields.inUse(scratch)) app.fields.draw(scratch, meta.overflowNotes || ''); // every key is stored: it holds no other edit

      list.innerHTML = '';

      if (doc.overflow.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'wo-empty-state';
        empty.textContent = 'Overflow is empty. Write a note to keep it here, or select lines or blocks and sweep them here to keep spare thoughts nearby.';
        list.appendChild(empty);
      }

      doc.overflow.forEach(function (card) {
        list.appendChild(buildOverflowCard(doc, card));
      });
      var deleted = buildDeletedCards(doc);
      if (deleted) list.appendChild(deleted);
    }

    function afterOverflowChange() {
      refreshStatsAndLabIndicators();
      saveToStorage();
    }

    /** A card's Delete (ED-02): it waits in Recently deleted, and "Card deleted · Undo" puts it back where it was. */
    function deleteOverflowCard(doc, cardId) {
      app.noteStepsLeft(doc);
      var at = OverflowBin.remove(doc, cardId, Date.now());
      if (at === -1) return;
      afterOverflowChange();
      showToast('Card deleted', { label: 'Undo', run: function () {
        app.noteStepsLeft(doc);
        if (OverflowBin.restore(doc, cardId, at)) afterOverflowChange();
      } });
    }

    function deletedCardButton(text, label, run) {
      var btn = overflowCardButton(text, run);
      btn.setAttribute('aria-label', label);
      return btn;
    }

    /** One card waiting in Recently deleted: its words, when it goes for good, Restore and Delete now. */
    function buildDeletedCard(doc, card, now) {
      var plain = Core.stripMarkdownFormatting(Core.resolveInlineClean(OverflowCards.shown(card.text)));
      var name = OverflowBin.name(plain);
      var row = document.createElement('li');
      row.className = 'wo-deleted-card';
      var text = document.createElement('p');
      text.className = 'wo-deleted-card-text';
      text.textContent = plain;
      var gone = document.createElement('p');
      gone.className = 'wo-deleted-card-gone';
      gone.textContent = OverflowBin.goneIn(card, now);
      var actions = document.createElement('div');
      actions.className = 'wo-card-actions';
      actions.appendChild(deletedCardButton('Restore', 'Restore card: ' + name, function () {
        app.noteStepsLeft(doc);
        if (OverflowBin.restore(doc, card.id)) afterOverflowChange();
      }));
      var deleteNow = deletedCardButton('Delete now', 'Delete now, card: ' + name, function () {
        app.noteStepsLeft(doc);
        if (OverflowBin.deleteNow(doc, card.id)) afterOverflowChange();
      });
      deleteNow.classList.add('wo-card-delete');
      actions.appendChild(deleteNow);
      row.appendChild(text);
      row.appendChild(gone);
      row.appendChild(actions);
      return row;
    }

    /** Recently deleted, at the foot of Overflow (ED-02 C, ADR 0045): null while no card is waiting. */
    function buildDeletedCards(doc) {
      var cards = OverflowBin.list(doc);
      if (!cards.length) return null;
      var now = Date.now();
      var section = document.createElement('section');
      section.id = 'overflowDeleted';
      section.className = 'wo-overflow-deleted';
      section.setAttribute('aria-labelledby', 'overflowDeletedTitle');
      var title = document.createElement('h3');
      title.id = 'overflowDeletedTitle';
      title.className = 'wo-lab-section-title';
      title.textContent = 'Recently deleted (' + cards.length + ')';
      var rows = document.createElement('ul');
      rows.className = 'wo-deleted-cards';
      cards.forEach(function (card) { rows.appendChild(buildDeletedCard(doc, card, now)); });
      section.appendChild(title);
      section.appendChild(rows);
      return section;
    }

    /** A plain Enter adds or keeps (U2); Shift+Enter is a new line, and an IME's Enter ends its word. */
    function isPlainEnter(ev) {
      return ev.key === 'Enter' && !ev.shiftKey && !ev.altKey && !ev.isComposing;
    }

    function overflowCardButton(label, onClick) {
      var btn = document.createElement('button');
      btn.type = 'button';
      // Quiet words in the card's size, no box; by touch a 44 px target that isn't drawn (U11c).
      btn.className = 'wo-btn wo-btn-plain wo-btn-quiet wo-btn-xs';
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    }

    function wireOverflowCardDrag(cardEl, card) {
      cardEl.setAttribute('draggable', 'true');
      cardEl.addEventListener('dragstart', function (ev) {
        if (ev.target !== cardEl) return; // words of its text being edited, not the card
        state.draggedOverflowId = card.id;
        cardEl.classList.add('is-dragging');
        if (ev.dataTransfer) {
          // A move, not a copy: iPadOS draws a green "+" on a copy (slice U10).
          ev.dataTransfer.effectAllowed = 'move';
          try {
            ev.dataTransfer.setData('text/wo-overflow-id', card.id);
            ev.dataTransfer.setData('text/plain', OverflowCards.shown(card.text));
          } catch (_) {
            // ignore
          }
        }
      });
      cardEl.addEventListener('dragend', function () {
        state.draggedOverflowId = null;
        cardEl.classList.remove('is-dragging');
      });
    }

    /** What a card keeps when words dragged out of it go in the page, whose undo step has them; with none left, it goes, as at Use. */
    function dragOut(card, left) {
      var cards = activeDoc().overflow;
      if (left) card.text = OverflowCards.edited(card.text, left);
      else cards.splice(cards.indexOf(card), 1);
    }

    /**
     * A card's text edited in place (U2): a tap, click or Edit turns it into a box with the caret at
     * the end; Enter or leaving keeps it (Shift+Enter a new line, Ctrl+Enter as before), Escape
     * leaves it as it was. The card doesn't drag while its text is being edited. A card that holds a
     * whole paragraph is edited as the working .md writes it, its takes and ghosted text in sight (ADR 0075).
     */
    function beginOverflowCardEdit(cardEl, textEl, card) {
      if (cardEl.querySelector('.wo-card-editor')) return;
      var ta = document.createElement('textarea');
      ta.className = 'wo-card-editor';
      ta.rows = 3;
      ta.value = OverflowCards.editable(card.text);
      ta.setAttribute('aria-label', 'Edit this Overflow card');
      cardEl.setAttribute('draggable', 'false');
      cardEl.replaceChild(ta, textEl);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = ta.value.length;
      var keep = true;
      var done = false;
      ta.addEventListener('blur', function () {
        if (done) return;
        done = true;
        var nextVal = ta.value.trim();
        if (app.movingWords()) dragOut(card, nextVal);
        else {
          app.noteStepsLeft(activeDoc());
          if (keep && nextVal) card.text = OverflowCards.edited(card.text, nextVal);
        }
        renderOverflowDrawer();
        refreshStatsAndLabIndicators();
        saveToStorage();
      });
      ta.addEventListener('keydown', function (kev) {
        if (kev.key === 'Escape') keep = false;
        if (kev.key === 'Escape' || isPlainEnter(kev) || ((kev.ctrlKey || kev.metaKey) && kev.key === 'Enter')) {
          kev.preventDefault();
          kev.stopPropagation();
          ta.blur();
        }
      });
    }

    function buildOverflowCard(doc, card) {
      var cardEl = document.createElement('div');
      cardEl.className = 'wo-card';
      cardEl.setAttribute('data-overflow-id', card.id);
      wireOverflowCardDrag(cardEl, card);

      var textEl = document.createElement('p');
      textEl.className = 'wo-card-text';
      textEl.title = 'Tap or click to edit · Use, or drag into the page';
      appendGhostDisplayRuns(textEl, OverflowCards.shown(card.text));
      function edit() {
        beginOverflowCardEdit(cardEl, textEl, card);
      }
      textEl.addEventListener('click', edit);

      var actions = document.createElement('div');
      actions.className = 'wo-card-actions';
      var useBtn = overflowCardButton('Use', function () {
        useOverflowCard(card.id);
      });
      useBtn.classList.add('wo-card-use');
      app.finishUi.changing(useBtn);
      useBtn.setAttribute('aria-label', 'Use: put this card into the page at the caret');
      actions.appendChild(useBtn);
      actions.appendChild(overflowCardButton('Edit', edit));
      actions.appendChild(overflowCardButton('Copy', function () {
        copyToClipboard(OverflowCards.shown(card.text), 'Copied Overflow card');
      }));
      // Delete at the right end of the row, apart from Copy (ED-02 B).
      var deleteBtn = deletedCardButton('Delete', 'Delete this card', function () {
        deleteOverflowCard(doc, card.id);
      });
      deleteBtn.classList.add('wo-card-delete');
      actions.appendChild(deleteBtn);

      cardEl.appendChild(textEl);
      var more = OverflowCards.more(card.text);
      if (more) {
        var moreEl = document.createElement('p');
        moreEl.className = 'wo-card-more';
        moreEl.textContent = more;
        cardEl.appendChild(moreEl);
      }
      cardEl.appendChild(actions);
      return cardEl;
    }

    /** Use (U2): the card goes in as a drop on the caret's paragraph would; on a phone Overflow then closes. */
    function useOverflowCard(cardId) {
      if (!insertOverflowCard(cardId)) return;
      if (phoneWidth()) toggleOverflowDrawer(false);
    }

    /** The writing box as tall as its note, nothing scrolled inside; empty, its two rows again (U11c). */
    function fitOverflowInput() {
      var input = el('overflowInput');
      input.style.height = '';
      if (!input.value) return;
      input.style.height = (input.scrollHeight + input.offsetHeight - input.clientHeight) + 'px';
    }

    /** Stash the "Write a note…" field's text as a new card at the top; false when it was empty. */
    function addOverflowNoteFromInput() {
      var input = el('overflowInput');
      var txt = input.value.trim();
      if (!txt) return false;
      app.noteStepsLeft(activeDoc());
      activeDoc().overflow.unshift({ id: Core.nextId('ov'), text: txt, createdAt: Date.now() });
      input.value = '';
      fitOverflowInput();
      if (Audio) Audio.playSweep();
      refreshStatsAndLabIndicators();
      saveToStorage();
      return true;
    }

    function insertOverflowCard(cardId) {
      var doc = activeDoc();
      var idx = -1;
      for (var i = 0; i < doc.overflow.length; i += 1) {
        if (doc.overflow[i].id === cardId) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return false;
      pushUndoSnapshot();
      var card = doc.overflow[idx];
      var blocks = OverflowCards.read(card.text);
      var insertPos = doc.blocks.length;
      if (state.activeBlockId) {
        var activeIdx = findBlockIndex(doc, state.activeBlockId);
        if (activeIdx !== -1) insertPos = activeIdx + 1;
      }
      doc.blocks.splice.apply(doc.blocks, [insertPos, 0].concat(blocks));
      doc.overflow.splice(idx, 1);
      blocks.forEach(function (blk) { markSessionActivity(blk.id, 'drafted'); });
      recordHistorySnapshot('Inserted Overflow card');
      renderPageBlocks();
      focusBlock(blocks[blocks.length - 1].id, true);
      if (Audio) Audio.playSettle();
      saveToStorage();
      showToast('Inserted card back into draft');
      return true;
    }

    function bind() {
      // Overflow form & scratchpad
      el('overflowExtrasBtn').addEventListener('click', function () {
        openOverflowExtras(!el('overflowDrawer').classList.contains('is-extras-open'));
      });
      el('overflowAddForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        addOverflowNoteFromInput();
      });
      el('overflowInput').addEventListener('input', fitOverflowInput);
      el('overflowInput').addEventListener('keydown', function (ev) {
        if (!isPlainEnter(ev) || ev.ctrlKey || ev.metaKey) return;
        ev.preventDefault();
        ev.stopPropagation();
        addOverflowNoteFromInput();
      });

      if (el('overflowScratchpad')) {
        el('overflowScratchpad').addEventListener('input', function (e) {
          var meta = activeMeta();
          if (!app.movingWords()) app.noteStepsLeft(activeDoc());
          meta.overflowNotes = e.target.value;
          scheduleSave();
        });
      }
    }

    return {
      bind: bind,
      insertOverflowCard: insertOverflowCard,
      openOverflowExtras: openOverflowExtras,
      renderOverflowDrawer: renderOverflowDrawer,
      setSidePanel: setSidePanel,
      sweepBlockToOverflow: sweepBlockToOverflow,
      sweepSelectionOrBlockToOverflow: sweepSelectionOrBlockToOverflow,
      toggleOverflowDrawer: toggleOverflowDrawer
    };
  }

  root.WriteOnOverflowUi = { install: install };
})(globalThis);
