/*
 * Write_On's takes popover (ADR 0037; stream #188, app-split step 6 parts 10 and 11): opening it on
 * a word, sentence or paragraph, placing it beside what it is for, trying takes in place from the
 * arrow keys and the pointer, dropping a new take nothing was typed into, reading and writing a word's
 * takes (and the choices linked to it), and wiring the list's controls. A UI part: app.js builds the
 * app context, calls install(app) once, then bind(takes, list) with the parts that act on its takes
 * (takes-ui.js) and draw them (takes-list-ui.js). Undo is app.js's.
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var Audio = root.WriteOnAudio;
  var Core = root.WriteOnCore;
  var Guides = root.WriteOnGuides;

  /** The part, wired to the app context. Returns what app.js and the other takes parts open and move. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var activeDoc = app.activeDoc;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var findBlock = app.findBlock;
    var finishTakeEdit = app.finishTakeEdit;
    var holdAltWidth = app.holdAltWidth;
    var openTakeEditor = app.openTakeEditor;
    var placeCaretAt = app.placeCaretAt;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var renderAltPopoverContent = app.renderAltPopoverContent;
    var renderSingleBlock = app.renderSingleBlock;
    var scheduleSave = app.scheduleSave;
    var takeCopyAway = app.takeCopyAway;

    function blockElement(blockId) {
      var editor = el('editorContainer');
      return editor ? editor.querySelector('.wo-block[data-block-id="' + blockId + '"]') : null;
    }

    function altSpansIn(blockEl) {
      return blockEl ? blockEl.querySelectorAll('.wo-alt') : [];
    }

    /** The popover's target while it is on a word of this paragraph; null otherwise. */
    function wordTargetOn(blockId) {
      var target = state.altTarget;
      return target && target.mode === 'inline' && target.blockId === blockId ? target : null;
    }

    function syncAltTargetDomIdsForBlock(blockId) {
      var target = wordTargetOn(blockId);
      if (!target) return;
      var spans = altSpansIn(blockElement(blockId));
      if (!spans.length) return;
      var idx = typeof target.domOrder === 'number' && spans[target.domOrder] ? target.domOrder : (spans.length === 1 ? 0 : -1);
      if (idx !== -1 && spans[idx]) {
        target.altId = spans[idx].getAttribute('data-alt-id');
        target.domOrder = idx;
      }
    }

    /** Where the popover's word stood among its paragraph's choices; -1 when not known. */
    function heldAltOrder(blockId) {
      var target = wordTargetOn(blockId);
      return target && typeof target.domOrder === 'number' && target.domOrder >= 0 ? target.domOrder : -1;
    }

    /** The only choice there is, on the page or in the words; -1 when there are several or none. */
    function loneAltOrder(spans, tokens) {
      if (spans.length === 1) return 0;
      return tokens.filter(function (t) { return t.kind === 'alt'; }).length === 1 ? 0 : -1;
    }

    /** Which of a paragraph's choices is asked for: by its mark on the page, else as held, else the only one. */
    function askedAltOrder(blockId, altId, blockEl, tokens) {
      var spans = altSpansIn(blockEl);
      var span = blockEl && altId ? blockEl.querySelector('.wo-alt[data-alt-id="' + altId + '"]') : null;
      if (span) return Array.prototype.indexOf.call(spans, span);
      var held = heldAltOrder(blockId);
      return held >= 0 ? held : loneAltOrder(spans, tokens);
    }

    /** The choice with this id or this place among the choices, and where it is in the tokens. */
    function findAltToken(tokens, altId, order) {
      var seen = 0;
      for (var i = 0; i < tokens.length; i += 1) {
        if (tokens[i].kind !== 'alt') continue;
        if ((altId && tokens[i].id === altId) || seen === order) return { tokenIndex: i, domOrder: seen };
        seen += 1;
      }
      return null;
    }

    /** Keep the popover on the word it was asked about, under the mark that word has now. */
    function retargetWord(blockId, spans, order) {
      var target = wordTargetOn(blockId);
      if (!target) return;
      target.domOrder = order;
      if (spans[order]) target.altId = spans[order].getAttribute('data-alt-id');
    }

    function getAltTokenContext(blockId, altId) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk) return null;
      var tokens = Core.parseInlineTokens(blk.variants[blk.activeVariant] || '');
      var blockEl = blockElement(blockId);
      var found = findAltToken(tokens, altId, askedAltOrder(blockId, altId, blockEl, tokens));
      if (!found) return null;
      retargetWord(blockId, altSpansIn(blockEl), found.domOrder);
      return { doc: doc, block: blk, tokens: tokens, tokenIndex: found.tokenIndex, token: tokens[found.tokenIndex], domOrder: found.domOrder };
    }

    /** Show the take that goes with `chosen`'s in every other choice of its link; true when one here changed. */
    function followLink(tokens, chosen) {
      var moved = false;
      tokens.forEach(function (t) {
        if (t.kind !== 'alt' || t === chosen || t.chordGroup !== chosen.chordGroup) return;
        var place = Alternatives.linkedPlace(chosen.options, chosen.active, t.options, t.active);
        if (t.active === place) return;
        t.active = place;
        moved = true;
      });
      return moved;
    }

    function serializeTakes(tokens) {
      return Core.serializeInlineTokens(Core.mergeAdjacentTextTokens(tokens));
    }

    /** Propagate a linked choice's switch across its siblings in the paragraph and the draft. */
    function propagateLink(doc, blockId, tokens, order) {
      var found = findAltToken(tokens, null, order);
      var changed = found && tokens[found.tokenIndex];
      if (!changed || !changed.chordGroup) return;
      followLink(tokens, changed);
      doc.blocks.forEach(function (other) {
        if (other.id === blockId) return;
        var otherTokens = Core.parseInlineTokens(other.variants[other.activeVariant] || '');
        if (!followLink(otherTokens, changed)) return;
        other.variants[other.activeVariant] = serializeTakes(Guides.syncArticlesInTokens(otherTokens).tokens);
        renderSingleBlock(other.id);
      });
    }

    /** The paragraph was drawn again: point the popover and the hover at the word's new mark. */
    function rebindAltMarks(blockId, order) {
      var span = altSpansIn(blockElement(blockId))[order];
      if (!span) return;
      var nextAltId = span.getAttribute('data-alt-id');
      var target = wordTargetOn(blockId);
      if (target) {
        target.altId = nextAltId;
        target.domOrder = order;
      }
      if (state.hoveredAlt && state.hoveredAlt.blockId === blockId) state.hoveredAlt.altId = nextAltId;
    }

    function commitInlineTokens(blockId, tokens, domOrderToRebind) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk) return;
      var rebinds = typeof domOrderToRebind === 'number';
      blk.variants[blk.activeVariant] = serializeTakes(Guides.syncArticlesInTokens(tokens).tokens);
      renderSingleBlock(blockId);
      if (rebinds) rebindAltMarks(blockId, domOrderToRebind);
      scheduleSave();
    }

    /**
     * The same when the writer chose the take now showing in the choice at `order`: only that switches
     * the choices linked to it. Removing, adding or editing a take leaves what they show (stream #188,
     * linked-remove; the owner's decision of 26 December 2026).
     */
    function commitChosenTake(blockId, tokens, order) {
      propagateLink(activeDoc(), blockId, tokens, order);
      commitInlineTokens(blockId, tokens, order);
    }

    function cycleInlineAlt(blockId, altId, delta) {
      var ctx = getAltTokenContext(blockId, altId);
      if (!ctx) return false;
      var opts = ctx.token.options;
      var next = (ctx.token.active + delta + opts.length) % opts.length;
      ctx.token.active = next;
      commitChosenTake(blockId, ctx.tokens, ctx.domOrder);
      if (Audio) Audio.playTick(next);
      if (state.altTarget && state.altTarget.mode === 'inline' && state.altTarget.blockId === blockId) {
        renderAltPopoverContent();
      }
      return true;
    }

    /** A take as plain words: for what to offer or show, never for what to drop or leave out. */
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

    /** A choice's options as paragraph takes, and which shows; an untouched copy is not a second one. */
    function choiceAsTakes(choice) {
      var opts = choice.options;
      if (Alternatives.isUntouched(opts)) return { takes: [opts[0]], active: 0 };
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
      var spans = altSpansIn(blockElement(blockId));
      for (var s = 0; s < spans.length; s += 1) {
        if ((anchorEl && spans[s] === anchorEl) || (altId && spans[s].getAttribute('data-alt-id') === altId)) {
          domOrder = s;
          break;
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
      if (!Alternatives.isUntouched(blk.variants)) return;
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
      if (!ctx || !Alternatives.isUntouched(ctx.token.options, ctx.token.chordGroup)) return;
      var after = caretAfterTake();
      ctx.tokens[ctx.tokenIndex] = { kind: 'text', value: ctx.token.options[ctx.token.active] || ctx.token.options[0] };
      takeCopyAway(function () { commitInlineTokens(target.blockId, ctx.tokens); });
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
      if (!blk || !Alternatives.isUntouched(blk.variants)) return;
      takeCopyAway(function () {
        blk.variants = [blk.variants[blk.activeVariant]];
        blk.activeVariant = 0;
      });
      renderSingleBlock(blockId);
      scheduleSave();
    }

    /** Close, Another, More, and what follows the list however it closes. */
    function bindListChrome(list) {
      el('altCloseBtn').addEventListener('click', function () {
        el('altPopover').classList.add('wo-hidden');
        state.altTarget = null;
      });

      el('altAnotherBtn').addEventListener('click', list.writeAnotherVersion);
      // However the popover closes, the word's held width goes with it (slice U11a), and a take's edit ends.
      var answering = false; // a click in the list is being answered: its listeners, then ours below
      new MutationObserver(function () {
        // Open: which take the list is on, for where the caret goes when it closes (fq-34).
        if (!el('altPopover').classList.contains('wo-hidden')) return void app.takesCaret.opened(state.altTarget);
        list.releaseAltWidth();
        finishTakeEdit();
        list.setAsideHeld(el('altPopover'));
        // Closed by something else (an Undo, another place): its take is forgotten, and nothing moves.
        // A click in the list still being answered takes the caret first, below.
        if (!answering) app.takesCaret.closed();
      }).observe(el('altPopover'), { attributes: true, attributeFilter: ['class'] });
      // The list closed by a control of its own (its ×, Keep, Cancel, a pick): the caret goes straight
      // after the take it was opened on, so the next key types there (fq-34; Esc does the same through
      // app.js's backIfLost). By touch it stays away: the caret would bring the on-screen keyboard up.
      el('altPopover').addEventListener('click', function () { answering = true; }, true);
      el('altPopover').addEventListener('click', function () {
        answering = false;
        if (!el('altPopover').classList.contains('wo-hidden')) return;
        if (app.typingOnTouch()) app.takesCaret.closed();
        else app.takesCaret.after();
      });
      el('altMoreBtn').addEventListener('click', function () {
        setAltMoreOpen(el('altMoreMenu').classList.contains('wo-hidden'));
      });
      el('altMoreMenu').addEventListener('click', function () { setAltMoreOpen(false); });
      app.wireAccessibleMenu('altMoreBtn', 'altMoreMenu');
      list.renderAltKeys();
      window.addEventListener('resize', positionAltPopover);
      window.addEventListener('scroll', positionAltPopover, true);
    }

    function bindTabs(takes) {
      if (el('altTabWord')) el('altTabWord').addEventListener('click', function () { takes.switchAltGranularityTab('word'); });
      if (el('altTabSentence')) el('altTabSentence').addEventListener('click', function () { takes.switchAltGranularityTab('sentence'); });
      if (el('altTabParagraph')) el('altTabParagraph').addEventListener('click', function () { takes.switchAltGranularityTab('paragraph'); });
    }

    /** The takes the new take line adds to; null when there is nothing to add to. */
    function targetOptions(target) {
      if (target.mode === 'inline') {
        var ctx = getAltTokenContext(target.blockId, target.altId);
        return ctx && ctx.token ? ctx.token.options : null;
      }
      var blk = findBlock(activeDoc(), target.blockId);
      return blk ? blk.variants : null;
    }

    function foldTake(words) {
      return String(words == null ? '' : words).replace(/\s+/g, ' ').trim().toLowerCase();
    }

    /** Add the words to the open takes, or show the take that already says them. */
    function addTypedTake(val, takes, list) {
      var target = state.altTarget;
      var options = target && targetOptions(target);
      if (!options) {
        el('altPopover').classList.add('wo-hidden');
        if (target) state.altTarget = null;
        return;
      }
      var listed = options.map(foldTake).indexOf(foldTake(val));
      if (listed !== -1) {
        list.activateAltIndex(listed);
        app.showToast('That option is already in the list');
        return;
      }
      var added = takes.appendAltOptions([val], true, false);
      if (!added || !added.length) app.showToast('That option is already in the list');
    }

    /** Return in the new take line, or its button: "??" asks for suggestions instead. */
    function submitNewTake(takes, list) {
      list.clearTakePreview();
      var val = el('altNewInput').value.trim();
      if (!val || list.holdNewTake()) return;
      el('altNewInput').value = '';
      if (val === '??' || val.startsWith('?? ')) takes.triggerSuggestForCurrentAlt(val.slice(2).trim());
      else addTypedTake(val, takes, list);
    }

    function bindNewTake(takes, list) {
      el('altNewInput').addEventListener('input', function (ev) { list.showTakePreview(ev.target.value); });
      el('altNewInput').addEventListener('blur', list.clearTakePreview);
      el('altNewInput').addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' || ev.key === 'Enter') list.clearTakePreview();
      });
      el('altNewInput').addEventListener('keydown', list.returnAddsTake);
      el('altNewInput').addEventListener('beforeinput', list.returnAddsTake);
      el('altAddForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        submitNewTake(takes, list);
      });
    }

    function bindFoot(takes) {
      el('altAiSuggestBtn').addEventListener('click', function () {
        var steerVal = el('altNewInput').value.trim();
        if (steerVal.startsWith('??')) steerVal = steerVal.slice(2).trim();
        el('altNewInput').value = '';
        takes.triggerSuggestForCurrentAlt(steerVal);
      });

      el('altSettleBtn').addEventListener('click', function () {
        takes.settleActiveAlt(false);
      });
      if (el('altBlindSettleBtn')) {
        el('altBlindSettleBtn').addEventListener('click', function () {
          takes.startBlindSettle();
        });
      }
      if (el('altClearBotBtn')) {
        el('altClearBotBtn').addEventListener('click', function () {
          takes.clearBotAlternatives();
        });
      }
      if (el('altChordBtn')) {
        el('altChordBtn').addEventListener('click', function () {
          takes.linkInlineChords();
        });
      }
      el('altStashUnusedBtn').addEventListener('click', function () {
        takes.settleActiveAlt(true);
      });

      if (el('blindChooseLeftBtn')) el('blindChooseLeftBtn').addEventListener('click', function () { takes.chooseBlindCandidate('left'); });
      if (el('blindChooseRightBtn')) el('blindChooseRightBtn').addEventListener('click', function () { takes.chooseBlindCandidate('right'); });
      if (el('closeBlindSettleBtn')) {
        el('closeBlindSettleBtn').addEventListener('click', function () {
          app.modal.close('blindSettleModal');
          state.blindState = null;
        });
      }
    }

    /** Wire the list's controls, once, when the parts that draw it and act on its takes are installed. */
    function bind(takes, list) {
      bindListChrome(list);
      bindTabs(takes);
      bindNewTake(takes, list);
      bindFoot(takes);
    }

    return {
      altAnchorEl: altAnchorEl,
      autoSizeAllAltTextareas: autoSizeAllAltTextareas,
      autoSizeAltTextarea: autoSizeAltTextarea,
      bind: bind,
      bindParagraphHover: bindParagraphHover,
      countDistinctCleanOptions: countDistinctCleanOptions,
      cycleBlockAlt: cycleBlockAlt,
      commitChosenTake: commitChosenTake,
      commitInlineTokens: commitInlineTokens,
      cycleInlineAlt: cycleInlineAlt,
      dropUntouchedTake: dropUntouchedTake,
      getAltTokenContext: getAltTokenContext,
      handleAltPopoverArrows: handleAltPopoverArrows,
      handleParagraphHoverArrows: handleParagraphHoverArrows,
      normalizeOptionKey: normalizeOptionKey,
      openBlockAltPopover: openBlockAltPopover,
      openInlineAltPopover: openInlineAltPopover,
      positionAltPopover: positionAltPopover,
      setAltMoreOpen: setAltMoreOpen,
      syncAltTargetDomIdsForBlock: syncAltTargetDomIdsForBlock
    };
  }

  root.WriteOnTakesPopoverUi = { install: install };
})(globalThis);
