/*
 * Write_On's paragraph menu and the ghosted words' popover (ADR 0037; stream #188, app-split step 6 part 31):
 * what the handle beside a paragraph opens, and what a click on ghosted words opens, restores, moves to
 * Overflow or deletes. What a table adds to the menu is src/table-ui.js's, the takes it offers are
 * src/takes-ui.js's, and its keys are src/page-keys-ui.js's. It asks the app context for what it uses when it runs.
 * A UI part: app.js builds the app context and calls install(app) once, before the right-click menu, which keeps
 * resolveGhostAction.
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var GhostPlaces = root.WriteOnGhostPlaces;
  var Core = root.WriteOnCore;
  var Places = root.WriteOnWordPlaces;
  var Toolbar = root.WriteOnToolbar;

  /** Two texts now side by side as one, the spaces that stood on each side of what went between them made one. */
  function joined(before, after) {
    var text = Core.joinMarkdownSegments(before, after);
    var seam = before.length - (before.length + after.length - text.length) / 2;
    var doubled = seam > 0 && text[seam - 1] === ' ' && text[seam] === ' ';
    return doubled ? text.slice(0, seam) + text.slice(seam + 1) : text;
  }

  /** The tokens with the one at `at` gone. */
  function without(tokens, at) {
    var left = tokens.slice(0, at).concat(tokens.slice(at + 1));
    var before = left[at - 1];
    var after = left[at];
    if (before && after && before.kind === 'text' && after.kind === 'text') {
      left.splice(at - 1, 2, { kind: 'text', value: joined(before.value, after.value) });
    }
    return Core.mergeAdjacentTextTokens(left);
  }

  function install(app) {
    var state = app.state;
    var el = app.el;

    function placeBy(node, anchorEl) {
      node.classList.remove('wo-hidden');
      if (anchorEl) app.positionFloatingElement(node, anchorEl.getBoundingClientRect(), false);
    }

    /* ---- Ghosted words ---- */

    /** Which of the paragraph's ghosts on the page, counted from its start, has this id; -1 for none. */
    function ghostOrder(blockId, ghostId) {
      var ghosts = Array.from(el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blockId + '"] .wo-ghost'));
      return ghosts.findIndex(function (span) { return span.getAttribute('data-ghost-id') === ghostId; });
    }

    /** The ghost as the draft has it: { doc, block, tokens, at }, or null. */
    function ghostIn(blockId, ghostId) {
      var doc = app.activeDoc();
      var block = app.findBlock(doc, blockId);
      if (!block) return null;
      var tokens = Core.parseInlineTokens(block.variants[block.activeVariant] || '');
      var ghosts = tokens.filter(function (token) { return token.kind === 'ghost'; });
      var order = ghostOrder(blockId, ghostId);
      var ghost = ghosts.find(function (token, i) { return token.id === ghostId || i === order; });
      return ghost ? { doc: doc, block: block, tokens: tokens, at: tokens.indexOf(ghost) } : null;
    }

    function openGhostPopover(blockId, ghostId, anchorEl) {
      app.closeAllPopoversExcept('ghostPopover');
      var found = ghostIn(blockId, ghostId);
      if (!found) return;
      state.ghostTarget = { blockId: blockId, ghostId: ghostId };
      el('ghostPopover').classList.remove('wo-hidden');
      placeGhostMenu(anchorEl);
    }

    function ghostPressed() {
      var target = state.ghostTarget;
      return target && el('editorContainer').querySelector('.wo-ghost[data-ghost-id="' + target.ghostId + '"]');
    }

    /** The menu by the caret, or by the words (`anchorEl`, or the ones pressed) when it isn't in them, and never over its line: the page scrolls, and a keyboard comes up, under it. */
    function placeGhostMenu(anchorEl) {
      var menu = el('ghostPopover');
      var words = anchorEl || ghostPressed();
      var sel = window.getSelection();
      if (!words) return;
      var at = Toolbar.besideLine(sel.rangeCount && words.contains(sel.focusNode) ? app.caretUi.caretRect(sel) : words.getBoundingClientRect(), { width: menu.offsetWidth, height: menu.offsetHeight }, Object.assign({ width: window.innerWidth }, app.caretUi.visibleWritingArea()), app.touchMode());
      menu.style.left = at.left + 'px';
      menu.style.top = at.top + 'px';
    }

    function closeGhostPopover() {
      el('ghostPopover').classList.add('wo-hidden');
      state.ghostTarget = null;
    }

    /** Where the caret goes once the menu has acted on ghosted words, in a paragraph that has the focus: where it was in them, or, with them gone, where they were. */
    function caretAfter(target, action) {
      var place = app.caretUi.placeNow();
      if (!place || place.blockId !== target.blockId) return null;
      var ghost = Places.openGhosts(app.blockEditable(target.blockId)).find(function (span) { return span.getAttribute('data-ghost-id') === target.ghostId; });
      if (ghost && action !== 'restore') place.at = GhostPlaces.before(app.blockEditable(target.blockId), ghost);
      return Object.assign(place, { inside: false });
    }

    /** What each button does: the paragraph's tokens after it. */
    var GHOST_ACTIONS = {
      restore: function (found) {
        var tokens = found.tokens.slice();
        tokens[found.at] = { kind: 'text', value: found.tokens[found.at].text };
        app.showToast('Restored ghosted text');
        return Core.mergeAdjacentTextTokens(tokens);
      },
      overflow: function (found) {
        found.doc.overflow.unshift({ id: Core.nextId('ov'), text: found.tokens[found.at].text.trim(), createdAt: Date.now() });
        Audio.playSweep();
        app.showToast('Moved ghosted text to Overflow');
        return without(found.tokens, found.at);
      },
      delete: function (found) {
        app.showToast('Deleted ghosted text');
        return without(found.tokens, found.at);
      }
    };

    function resolveGhostAction(action) {
      var target = state.ghostTarget;
      var found = target && ghostIn(target.blockId, target.ghostId);
      if (!found) return;
      var caret = caretAfter(target, action);
      app.pushUndoSnapshot();
      found.block.variants[found.block.activeVariant] = Core.serializeInlineTokens(GHOST_ACTIONS[action](found));
      app.renderSingleBlock(target.blockId);
      app.saveToStorage();
      closeGhostPopover();
      if (caret) app.caretUi.returnTo(caret);
    }

    /* ---- The paragraph's menu ---- */

    function openBlockMenu(blockId, anchorEl) {
      if (app.finishUi.refuses()) return; // every item of it changes the paragraph (OQ-09, ADR 0065)
      app.closeAllPopoversExcept('blockMenu');
      state.blockMenuId = blockId;
      var block = app.findBlock(app.activeDoc(), blockId);
      if (!block) return;
      ['blkFlipAltBtn', 'blkSettleAltBtn', 'blkBlindAltBtn', 'blkStashUnusedBtn'].forEach(function (id) { el(id).disabled = block.variants.length < 2; });
      el('blkGhostToggleBtn').querySelector('span').textContent = block.ghosted ? 'Restore paragraph' : 'Ghost paragraph';
      Array.from(el('blockMenu').querySelectorAll('.js-blk-type')).forEach(function (chip) {
        chip.classList.toggle('is-current', chip.getAttribute('data-type') === block.type);
      });
      app.tableUi.syncMenu(block);
      placeBy(el('blockMenu'), anchorEl);
    }

    /** An item of the menu: the menu closes, then `run` has the paragraph it was open for. */
    function item(run) {
      return function () {
        var blockId = state.blockMenuId;
        app.closeAllPopoversExcept(null);
        if (blockId) run(blockId);
      };
    }

    /** An item for the paragraph's takes. */
    function onTakes(run) {
      return function () {
        var blockId = state.blockMenuId;
        app.runOnTakes(blockId ? { mode: 'block', blockId: blockId } : null, run);
      };
    }

    function settle(blockId) {
      state.altTarget = { mode: 'block', blockId: blockId };
      app.settleActiveAlt(false);
    }

    function remove(blockId) {
      var blocks = app.activeDoc().blocks;
      var idx = app.findBlockIndex(app.activeDoc(), blockId);
      if (idx === -1) return;
      app.pushUndoSnapshot();
      if (blocks.length === 1) blocks[0] = Core.createBlock('p', ['']);
      else blocks.splice(idx, 1);
      app.renderPageBlocks();
      app.saveToStorage();
    }

    function bind() {
      var buttons = {
        ghostRestoreBtn: function () { resolveGhostAction('restore'); },
        ghostToOverflowBtn: function () { resolveGhostAction('overflow'); },
        ghostDeleteBtn: function () { resolveGhostAction('delete'); },
        blkAddAltBtn: item(function (blockId) { app.openBlockAltPopover(blockId); }),
        blkFlipAltBtn: function () { if (state.blockMenuId) app.cycleBlockAlt(state.blockMenuId, 1); },
        blkSettleAltBtn: item(settle),
        blkBlindAltBtn: onTakes(app.startBlindSettle),
        blkStashUnusedBtn: onTakes(function () { app.settleActiveAlt(true); }),
        blkGhostToggleBtn: item(app.toggleGhostBlock),
        blkSweepOverflowBtn: item(function (blockId) { app.sweepBlockToOverflow(blockId); }),
        blkDeleteBtn: item(remove)
      };
      Object.keys(buttons).forEach(function (id) { el(id).addEventListener('click', buttons[id]); });
      ['ghostRestoreBtn', 'ghostToOverflowBtn', 'ghostDeleteBtn'].forEach(function (id) { app.selectionUi.keepSelection(el(id)); }); // the caret stays, and a phone's keyboard with it
    }

    return { bind: bind, placeGhostMenu: placeGhostMenu, openBlockMenu: openBlockMenu, openGhostPopover: openGhostPopover, resolveGhostAction: resolveGhostAction };
  }

  root.WriteOnParagraphMenuUi = { install: install };
})(globalThis);
