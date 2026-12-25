/*
 * Write_On's takes popover (ADR 0037; stream #188, app-split step 6 part 10): opening it on a word,
 * sentence or paragraph, placing it beside what it is for, trying takes in place from the arrow keys
 * and the pointer, and dropping a new take nothing was typed into. A UI part: app.js builds the app
 * context and calls install(app) once. Its rows are drawn and edited in takes-list-ui.js, what is
 * done with the open take is takes-ui.js, and app.js still reads and writes a word's takes.
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var Audio = root.WriteOnAudio;
  var Core = root.WriteOnCore;

  /** The part, wired to the app context. Returns what app.js and the other takes parts open and move. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var activeDoc = app.activeDoc;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var commitInlineTokens = app.commitInlineTokens;
    var dropIdleUndoStep = app.dropIdleUndoStep;
    var findBlock = app.findBlock;
    var finishTakeEdit = app.finishTakeEdit;
    var getAltTokenContext = app.getAltTokenContext;
    var holdAltWidth = app.holdAltWidth;
    var openTakeEditor = app.openTakeEditor;
    var placeCaretAt = app.placeCaretAt;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var renderAltPopoverContent = app.renderAltPopoverContent;
    var renderSingleBlock = app.renderSingleBlock;
    var scheduleSave = app.scheduleSave;

    function cycleInlineAlt(blockId, altId, delta) {
      var ctx = getAltTokenContext(blockId, altId);
      if (!ctx) return false;
      var opts = ctx.token.options;
      var next = (ctx.token.active + delta + opts.length) % opts.length;
      ctx.token.active = next;
      commitInlineTokens(blockId, ctx.tokens, ctx.domOrder);
      if (Audio) Audio.playTick(next);
      if (state.altTarget && state.altTarget.mode === 'inline' && state.altTarget.blockId === blockId) {
        renderAltPopoverContent();
      }
      return true;
    }

    function normalizeOptionKey(rawMd) {
      return Core.stripMarkdownFormatting(Core.resolveInlineClean(String(rawMd == null ? '' : rawMd)))
        .replace(/\s+/g, ' ')
        .trim();
    }

    function countDistinctCleanOptions(list) {
      if (!Array.isArray(list)) return 0;
      var seen = {};
      var count = 0;
      for (var i = 0; i < list.length; i += 1) {
        var key = normalizeOptionKey(list[i]);
        if (key && !seen[key]) {
          seen[key] = true;
          count += 1;
        }
      }
      return count;
    }

    /** The choice a paragraph's take is nothing but; null when there is more to it. */
    function wholeTakeChoice(raw) {
      var said = Core.parseInlineTokens(raw).filter(function (t) { return t.kind !== 'text' || t.value.trim(); });
      var choice = said.length === 1 && said[0].kind === 'alt' ? said[0] : null;
      // A linked choice stays as it is: paragraph takes can't hold its link.
      return choice && choice.options.length >= 2 && !choice.chordGroup ? choice : null;
    }

    /** A choice's options as paragraph takes, and which shows; a pair that reads the same is one take. */
    function choiceAsTakes(choice) {
      var opts = choice.options;
      var key = normalizeOptionKey(opts[0]);
      if (opts.length === 2 && key && key === normalizeOptionKey(opts[1])) return { takes: [opts[0]], active: 0 };
      return { takes: opts, active: Math.max(0, Math.min(choice.active || 0, opts.length - 1)) };
    }

    /** Turn takes that are each one whole choice into paragraph takes, as one undo step. */
    function normalizeWholeBlockInlineAlts(blk) {
      if (!blk || !Array.isArray(blk.variants)) return false;
      var unpacked = [];
      var changed = false;
      var nextActive = 0;

      for (var i = 0; i < blk.variants.length; i += 1) {
        var raw = blk.variants[i] || '';
        var choice = wholeTakeChoice(raw);
        var own = choice ? choiceAsTakes(choice) : { takes: [raw], active: 0 };
        if (choice) changed = true;
        if (i === blk.activeVariant) nextActive = unpacked.length + own.active;
        unpacked.push.apply(unpacked, own.takes);
      }

      if (!changed) return false;
      pushUndoSnapshot();
      blk.variants = unpacked;
      blk.activeVariant = Math.max(0, Math.min(nextActive, unpacked.length - 1));
      return true;
    }

    /** Remember the paragraph under the pointer, so the arrows can try its takes in place. */
    function bindParagraphHover(blockId, node) {
      node.addEventListener('mouseover', function () {
        state.hoveredPara = blockId;
      });
      node.addEventListener('mouseout', function (ev) {
        if (!ev.relatedTarget || !node.contains(ev.relatedTarget)) state.hoveredPara = null;
      });
    }

    /** Up or Down alone, as the step through a paragraph's takes; 0 for any other key. */
    function paragraphHoverStep(ev) {
      var step = { ArrowDown: 1, ArrowUp: -1 }[ev.key] || 0;
      return ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey ? 0 : step;
    }

    /**
     * With the pointer on a paragraph that has takes and the caret not in the page or a field, Up
     * and Down try its takes in place, as they do for a hovered word (his "same thing at the
     * paragraph level"). While someone is typing, the arrows stay the caret's.
     */
    function handleParagraphHoverArrows(ev) {
      var step = paragraphHoverStep(ev);
      if (!step || !state.hoveredPara) return false;
      var active = document.activeElement;
      if (active && active.closest && active.closest('.wo-editable, input, textarea, select')) return false;
      if (!cycleBlockAlt(state.hoveredPara, step)) return false;
      ev.preventDefault();
      return true;
    }

    function cycleBlockAlt(blockId, delta) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk || blk.variants.length < 2) return false;
      blk.activeVariant = (blk.activeVariant + delta + blk.variants.length) % blk.variants.length;
      renderSingleBlock(blockId);
      if (Audio) Audio.playTick(blk.activeVariant);
      if (state.altTarget && state.altTarget.blockId === blockId) {
        if (state.altTarget.mode === 'block') {
          renderAltPopoverContent();
        } else {
          el('altPopover').classList.add('wo-hidden');
          state.altTarget = null;
        }
      }
      scheduleSave();
      return true;
    }

    function openInlineAltPopover(blockId, altId, anchorEl) {
      closeAllPopoversExcept('altPopover');
      var domOrder = 0;
      var blockEl = el('editorContainer') ? el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]') : null;
      if (blockEl) {
        var spans = blockEl.querySelectorAll('.wo-alt');
        for (var s = 0; s < spans.length; s += 1) {
          if ((anchorEl && spans[s] === anchorEl) || (altId && spans[s].getAttribute('data-alt-id') === altId)) {
            domOrder = s;
            break;
          }
        }
      }
      state.altTarget = { mode: 'inline', blockId: blockId, altId: altId, domOrder: domOrder };
      state.altSentenceOffer = false;
      renderAltPopoverContent();
      state.altAnchor = null;
      showAltPopover();
    }

    /** Open the alternatives popover with More closed, beside the word or paragraph it is for. */
    function showAltPopover() {
      setAltMoreOpen(false);
      el('altPopover').classList.remove('wo-hidden');
      holdAltWidth();
      positionAltPopover();
    }

    /** What the popover points at: the alternative's word, or the paragraph's badge. */
    function altAnchorEl() {
      var target = state.altTarget;
      var blockEl = target && el('editorContainer').querySelector('.wo-block[data-block-id="' + target.blockId + '"]');
      if (!blockEl) return null;
      if (target.mode === 'inline') return blockEl.querySelectorAll('.wo-alt')[target.domOrder] || null;
      return state.altAnchor && state.altAnchor.isConnected ? state.altAnchor : blockEl;
    }

    /** The block the popover is for carries `is-alt-target`, so a theme can set it apart (slice 15). */
    function markAltTargetBlock(anchor) {
      var marked = el('editorContainer').querySelectorAll('.wo-block.is-alt-target');
      for (var i = 0; i < marked.length; i += 1) marked[i].classList.remove('is-alt-target');
      anchor.closest('.wo-block').classList.add('is-alt-target');
    }

    /** Under the word with a pointer at it, or above it near the foot; always in the viewport. */
    function positionAltPopover() {
      var pop = el('altPopover');
      var anchor = altAnchorEl();
      if (!anchor || pop.classList.contains('wo-hidden')) return;
      markAltTargetBlock(anchor);
      var place = Alternatives.placeBeside(
        anchor.getBoundingClientRect(),
        { width: pop.offsetWidth || 390, height: pop.offsetHeight || 300 },
        { width: window.innerWidth || 1024, height: window.innerHeight || 768 }
      );
      pop.style.left = place.left + 'px';
      pop.style.top = place.top + 'px';
      pop.setAttribute('data-side', place.side);
      pop.querySelector('.wo-alt-pointer').style.left = place.arrowX + 'px';
    }

    function setAltMoreOpen(open) {
      el('altMoreMenu').classList.toggle('wo-hidden', !open);
      el('altMoreBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    /** Try the previous or next take in place, from the popover's stepper or the arrow keys. */
    function cyclePopoverAlt(delta) {
      var target = state.altTarget;
      if (!target) return;
      if (target.mode === 'inline') cycleInlineAlt(target.blockId, target.altId, delta);
      else cycleBlockAlt(target.blockId, delta);
    }

    /** A plain Up or Down, with no modifier. */
    function isPlainUpDown(ev) {
      var upDown = ev.key === 'ArrowUp' || ev.key === 'ArrowDown';
      return upDown && !(ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey);
    }

    /** True where the arrows are the focused control's own: a text field, the page, a menu. */
    function arrowsBelongToFocus() {
      var focus = document.activeElement;
      if (!focus) return false;
      return /^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName) || focus.isContentEditable || Boolean(focus.closest('.wo-menu'));
    }

    /** Up and Down with the popover open try the takes in place, unless the focus uses them. */
    function handleAltPopoverArrows(ev) {
      if (!isPlainUpDown(ev) || !state.altTarget || el('altPopover').classList.contains('wo-hidden')) return false;
      if (arrowsBelongToFocus()) return false;
      ev.preventDefault();
      cyclePopoverAlt(ev.key === 'ArrowDown' ? 1 : -1);
      return true;
    }

    function autoSizeAltTextarea(ta) {
      if (!ta) return;
      ta.style.height = 'auto';
      if (ta.scrollHeight > 0) {
        ta.style.height = ta.scrollHeight + 'px';
      }
    }

    function autoSizeAllAltTextareas() {
      var list = el('altOptionsList');
      if (!list) return;
      var areas = list.querySelectorAll('.wo-alt-option-textarea');
      for (var i = 0; i < areas.length; i += 1) {
        autoSizeAltTextarea(areas[i]);
      }
    }

    function openBlockAltPopover(blockId, anchorEl) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk) return;
      // Opening the tab never adds a take (slice U11a): with one take it offers "Write another take".
      if (normalizeWholeBlockInlineAlts(blk)) {
        renderSingleBlock(blockId);
        scheduleSave();
      }
      closeAllPopoversExcept('altPopover');
      state.altSentenceOffer = false;
      state.altTarget = { mode: 'block', blockId: blockId };
      state.altAnchor = anchorEl || null;
      renderAltPopoverContent();
      showAltPopover();
      openUntouchedCopy(blk);
      autoSizeAllAltTextareas();
    }

    /** Two identical takes: the second is a copy to rewrite (the Lab's shorter take), so it opens for editing. */
    function openUntouchedCopy(blk) {
      if (blk.variants.length !== 2 || normalizeOptionKey(blk.variants[0]) !== normalizeOptionKey(blk.variants[1])) return;
      var row = el('altOptionsList').querySelectorAll('.wo-alt-option-row')[1];
      openTakeEditor(row, row.querySelector('.wo-alt-option-input'));
    }

    /**
     * Esc on a new take that never got a second one leaves no take behind (ED-05; the focused-writing
     * review's FW-11): the word, sentence or paragraph is as it was before + Take.
     */
    function dropUntouchedTake() {
      var target = state.altTarget;
      if (!target || el('altPopover').classList.contains('wo-hidden')) return;
      finishTakeEdit();
      if (target.mode === 'inline') dropUntouchedInlineTake(target);
      else dropUntouchedCopy(target.blockId);
    }

    function dropUntouchedInlineTake(target) {
      var ctx = getAltTokenContext(target.blockId, target.altId);
      if (!ctx || !Alternatives.isUntouched(ctx.token.options.map(normalizeOptionKey))) return;
      var after = caretAfterTake();
      ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: ctx.token.options[ctx.token.active] || ctx.token.options[0] };
      commitInlineTokens(target.blockId, ctx.tokens);
      dropIdleUndoStep();
      if (after) placeCaretAt(after.editable, after.offset);
    }

    /** Where the caret goes once the open take's mark is gone: after its word, in its paragraph. */
    function caretAfterTake() {
      var span = altAnchorEl();
      var editable = span && span.closest('.wo-editable');
      if (!editable) return null;
      var before = document.createRange();
      before.setStart(editable, 0);
      before.setEndBefore(span);
      var label = span.querySelector('.wo-alt-label') || span;
      return { editable: editable, offset: before.toString().length + label.textContent.length };
    }

    function dropUntouchedCopy(blockId) {
      var blk = findBlock(activeDoc(), blockId);
      if (!blk || !Alternatives.isUntouched(blk.variants.map(normalizeOptionKey))) return;
      blk.variants = [blk.variants[blk.activeVariant]];
      blk.activeVariant = 0;
      dropIdleUndoStep();
      renderSingleBlock(blockId);
      scheduleSave();
    }

    return {
      altAnchorEl: altAnchorEl,
      autoSizeAllAltTextareas: autoSizeAllAltTextareas,
      autoSizeAltTextarea: autoSizeAltTextarea,
      bindParagraphHover: bindParagraphHover,
      countDistinctCleanOptions: countDistinctCleanOptions,
      cycleBlockAlt: cycleBlockAlt,
      cycleInlineAlt: cycleInlineAlt,
      dropUntouchedTake: dropUntouchedTake,
      handleAltPopoverArrows: handleAltPopoverArrows,
      handleParagraphHoverArrows: handleParagraphHoverArrows,
      normalizeOptionKey: normalizeOptionKey,
      openBlockAltPopover: openBlockAltPopover,
      openInlineAltPopover: openInlineAltPopover,
      positionAltPopover: positionAltPopover,
      setAltMoreOpen: setAltMoreOpen
    };
  }

  root.WriteOnTakesPopoverUi = { install: install };
})(globalThis);
