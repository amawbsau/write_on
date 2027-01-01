/*
 * Write_On's selection (ADR 0037; stream #188, app-split step 6 part 30): choosing several paragraphs, the
 * toolbar by the words or paragraphs chosen, and a take or a ghost made of them. Where a floating thing goes is
 * src/toolbar.js's; the formats on the toolbar are src/format-ui.js's. It asks the app context for what it uses
 * when it runs.
 * A UI part: app.js builds the app context and calls install(app) once, before the parts that keep these.
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var Audio = root.WriteOnAudio;
  var Core = root.WriteOnCore;
  var FormatMarks = root.WriteOnFormatMarks;
  var Commands = root.WriteOnCommands;
  var Formats = root.WriteOnFormats;
  var Toolbar = root.WriteOnToolbar;

  // The words of a cut, without the spaces and line breaks at their edges.
  var EDGES = /^((?:\\\n|\s)*)([\s\S]*?)((?:(?<!\\)\\\n|\s)*)$/;
  // A press on any of these inside a paragraph is theirs: no paragraphs are chosen.
  var OWN_PRESS = 'button, input, select, textarea, .wo-gutter-btn, .wo-alt, .wo-ghost, .wo-math, .wo-inline-image, .wo-spine-controls';
  var BLOCK = '.wo-block[data-block-id]';
  // Letters and digits of any script, with their accents and joiners; an apostrophe or a hyphen is in a word, never at its ends.
  var WORD_LETTERS = /[\p{L}\p{N}\p{M}\p{Join_Control}'\u2019-]+/gu;
  var WORD = /[\p{L}\p{N}](?:.*[\p{L}\p{N}\p{M}])?/u;
  var IN_SOURCE = 'Source shows the Markdown: go back to the page to do that';
  var WHOLE_CODE = 'Words in code can\u2019t be ghosted, only all of it, from its menu';

  /** The nearest `selector` round a node; null for one that can't be asked, as the document can't. */
  function near(node, selector) { return node && node.closest ? node.closest(selector) : null; }

  function editableOf(node) { return near(node.nodeType === 1 ? node : node.parentElement, '.wo-editable'); }

  function shownWords(block) { return block.variants[block.activeVariant] || ''; }

  /** Whether the range ends in the paragraph before any of its letters. */
  function endsBefore(editable, range) {
    var probe = document.createRange();
    probe.selectNodeContents(editable);
    probe.setEnd(range.endContainer, range.endOffset);
    return probe.toString().replace(/\u200B/g, '').length === 0;
  }

  /** What stands before a paragraph's words in Markdown. */
  function markOf(block, number) {
    if (/^h[1-6]$/.test(block.type)) return '#'.repeat(Number(block.type[1])) + ' ';
    if (block.type === 'quote') return '> ';
    if (!Formats.isItem(block)) return '';
    return Formats.indentText(Formats.levelOf(block)) + (block.type === 'ol' ? number + '. ' : '- ');
  }

  /** A paragraph as it is copied: the words that show, or with `asMarkdown` its Markdown. */
  function lineOf(block, number, asMarkdown) {
    if (block.type === 'hr') return '---';
    if (block.type === 'code') return asMarkdown ? Formats.fence(shownWords(block), block.lang) : shownWords(block);
    var clean = Core.resolveInlineClean(shownWords(block), { keepNotes: asMarkdown }).trim();
    return asMarkdown ? markOf(block, number) + clean : Core.stripMarkdownFormatting(clean);
  }

  /** The word round a place in the text, { from, to }; null when it is in none. */
  function wordAround(text, at) {
    var run = Array.from(text.matchAll(WORD_LETTERS)).find(function (m) { return m.index <= at && at <= m.index + m[0].length; });
    var word = run && WORD.exec(run[0]);
    return word ? { from: run.index + word.index, to: run.index + word.index + word[0].length } : null;
  }

  function wordsOf(editable, range) {
    return { blockId: editable.getAttribute('data-block-id'), text: range.toString(), range: range, editable: editable };
  }

  /** The words chosen, or the word at the caret; null when there are none. */
  function expandCaretToWordIfCollapsed() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    var range = sel.getRangeAt(0);
    var node = range.startContainer;
    var editable = editableOf(node);
    if (!editable) return null;
    if (range.toString().trim()) return wordsOf(editable, range.cloneRange());
    var word = node.nodeType === 3 ? wordAround(node.nodeValue, range.startOffset) : null;
    if (!word) return null;
    var over = document.createRange();
    over.setStart(node, word.from);
    over.setEnd(node, word.to);
    return wordsOf(editable, over);
  }

  function isSamePlace(a, b) {
    return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }

  function liveRange() {
    var sel = window.getSelection();
    return sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  }

  /** Whether what is held as chosen is still what is: paragraphs, or the words the selection is on; with no selection, those of a paragraph still on the page. */
  function isStill(held) {
    if (!held || !held.range) return Boolean(held);
    var live = liveRange();
    return live ? isSamePlace(held.range, live) : held.editable.isConnected;
  }

  function clearBrowserSelection() {
    var sel = window.getSelection();
    if (sel) sel.removeAllRanges();
  }

  /** The first take the selection is on, in or reaches into (its span), or undefined. */
  function takeUnder(selInfo) {
    return Array.from(selInfo.editable.querySelectorAll('.wo-alt')).find(function (span) { return selInfo.range.intersectsNode(span); });
  }

  /**
   * A button that leaves the selection as it is. Cancelling mousedown and touchstart keeps it (on iPad a tap
   * would otherwise clear it), but cancelling touchstart also cancels the tap's click, so a tap that ends on the
   * button runs it here; cancelling touchend stops any later click, so a tap runs the action once.
   */
  function keepSelection(btn) {
    btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    btn.addEventListener('touchstart', function (ev) { ev.preventDefault(); }, { passive: false });
    btn.addEventListener('touchend', function (ev) {
      ev.preventDefault();
      var touch = ev.changedTouches && ev.changedTouches[0];
      var under = touch ? document.elementFromPoint(touch.clientX, touch.clientY) : btn;
      if (under && btn.contains(under)) btn.click();
    }, { passive: false });
  }

  function positionFloatingElement(node, rect, preferAbove) {
    if (!node || !rect) return;
    // Measured from the left edge: a fixed node's shrink-to-fit width narrows where it was last put.
    node.style.left = '0px';
    var size = { width: node.offsetWidth, height: node.offsetHeight };
    putAt(node, Toolbar.floatingPosition(rect, size, { width: window.innerWidth, height: window.innerHeight }, preferAbove));
  }

  function putAt(node, at) {
    node.style.left = at.left + 'px';
    node.style.top = at.top + 'px';
  }

  function install(app) {
    var state = app.state;
    var el = app.el;

    function blockNode(blockId) { return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]'); }

    function hideToolbar() { el('selectionToolbar').classList.add('wo-hidden'); }

    /** Nothing chosen: no toolbar, and nothing for it to act on. */
    function nothingChosen() {
      hideToolbar();
      state.selectionState = null;
    }

    /** What was chosen is done with. */
    function letGo() {
      nothingChosen();
      clearBrowserSelection();
    }

    /* ---- Several paragraphs ---- */

    /** The paragraphs chosen, down the page: { lo, hi, blocks }, or null. */
    function getMultiSelectedBlockRange() {
      var doc = app.activeDoc();
      if (!state.multiBlockSelection || !doc) return null;
      var a = app.findBlockIndex(doc, state.multiBlockSelection.anchorBlockId);
      var b = app.findBlockIndex(doc, state.multiBlockSelection.focusBlockId);
      if (a === -1 || b === -1) return null;
      var lo = Math.min(a, b);
      var hi = Math.max(a, b);
      return { lo: lo, hi: hi, blocks: doc.blocks.slice(lo, hi + 1) };
    }

    function refreshMultiBlockSelectionClasses() {
      var over = getMultiSelectedBlockRange();
      var ids = over ? over.blocks.map(function (b) { return b.id; }) : [];
      Array.from(el('editorContainer').querySelectorAll('.wo-block')).forEach(function (node) {
        node.classList.toggle('is-multi-selected', ids.indexOf(node.getAttribute('data-block-id')) !== -1);
      });
      app.tuckedNotesUi.settle(); // what is chosen shows its notes
    }

    /** The paragraphs chosen as text: a list's items on lines of their own, an empty line between the rest. */
    function getMultiSelectedText(asMarkdown) {
      var over = getMultiSelectedBlockRange();
      if (!over) return '';
      var numbers = Formats.numbers(over.blocks);
      return over.blocks.reduce(function (text, b, i) {
        var between = i === 0 ? '' : Formats.isItem(over.blocks[i - 1]) && Formats.isItem(b) ? '\n' : '\n\n';
        return text + between + lineOf(b, numbers[i], asMarkdown);
      }, '');
    }

    function clearMultiBlockSelection() {
      var had = Boolean(state.multiBlockSelection);
      state.multiBlockSelection = null;
      refreshMultiBlockSelectionClasses();
      if (had) nothingChosen();
    }

    function setMultiBlockSelection(anchorBlockId, focusBlockId) {
      var doc = app.activeDoc();
      if (app.findBlockIndex(doc, anchorBlockId) === -1 || app.findBlockIndex(doc, focusBlockId) === -1) return null;
      if (anchorBlockId === focusBlockId) {
        clearMultiBlockSelection();
        return null;
      }
      state.multiBlockSelection = { anchorBlockId: anchorBlockId, focusBlockId: focusBlockId };
      state.activeBlockId = focusBlockId;
      clearBrowserSelection();
      refreshMultiBlockSelectionClasses();
      updateSelectionToolbar();
      return getMultiSelectedBlockRange();
    }

    /** Shift and an arrow: one paragraph more, or fewer, the way `delta` points. */
    function extendMultiBlockSelectionByStep(fromBlockId, delta) {
      var blocks = app.activeDoc().blocks;
      var chosen = state.multiBlockSelection || { anchorBlockId: fromBlockId, focusBlockId: fromBlockId };
      var at = app.findBlockIndex(app.activeDoc(), chosen.focusBlockId);
      var next = blocks[at + (delta >= 0 ? 1 : -1)];
      return at === -1 || !next ? null : setMultiBlockSelection(chosen.anchorBlockId, next.id);
    }

    function deleteMultiSelectedBlocks() {
      var over = getMultiSelectedBlockRange();
      if (!over) return false;
      var blocks = app.activeDoc().blocks;
      app.pushUndoSnapshot();
      blocks.splice(over.lo, over.blocks.length);
      if (blocks.length === 0) blocks.push(Core.createBlock('p', ['']));
      clearMultiBlockSelection();
      app.renderPageBlocks();
      app.focusBlock(blocks[Math.min(over.lo, blocks.length - 1)].id, false);
      app.saveToStorage();
      app.showToast('Deleted ' + over.blocks.length + ' selected blocks');
      return true;
    }

    /** The paragraph under the pointer or, between or beside them, the one at its height. */
    function blockIdAt(ev) {
      var direct = near(ev.target, BLOCK);
      if (direct) return direct.getAttribute('data-block-id');
      if (ev.clientY === 0) return null;
      var beside = Array.from(el('editorContainer').querySelectorAll(BLOCK)).find(function (node) {
        var r = node.getBoundingClientRect();
        return ev.clientY >= r.top - 10 && ev.clientY <= r.bottom + 10;
      });
      return beside ? beside.getAttribute('data-block-id') : null;
    }

    function endDrag() {
      state.pointerMouseIsDown = false;
      state.pointerDragAnchorBlockId = null;
    }

    function onPress(ev) {
      if (ev.button !== 0 || near(ev.target, OWN_PRESS)) return;
      var block = near(ev.target, BLOCK);
      if (!block) return void clearMultiBlockSelection();
      var id = block.getAttribute('data-block-id');
      if (ev.shiftKey && state.activeBlockId && state.activeBlockId !== id) {
        ev.preventDefault();
        setMultiBlockSelection(state.activeBlockId, id);
        return void endDrag();
      }
      clearMultiBlockSelection();
      state.pointerMouseIsDown = true;
      state.pointerDragAnchorBlockId = id;
      state.activeBlockId = id;
    }

    function onDrag(ev) {
      if (!state.pointerMouseIsDown || !state.pointerDragAnchorBlockId) return;
      var over = blockIdAt(ev);
      if (over && (over !== state.pointerDragAnchorBlockId || state.multiBlockSelection)) setMultiBlockSelection(state.pointerDragAnchorBlockId, over);
    }

    /** Paragraphs chosen by a drag over them, or by a click and another with Shift. */
    function bindChoosing() {
      el('editorContainer').addEventListener('mousedown', onPress);
      document.addEventListener('mousemove', onDrag);
      document.addEventListener('mouseup', endDrag);
      window.addEventListener('blur', endDrag);
    }

    /* ---- The toolbar ---- */

    /**
     * Show the selection toolbar by the selection. By touch (slice M1) it is the compact one, formats
     * first, above the selection (below when there is no room) inside what the keyboard leaves.
     */
    function placeToolbar(rect) {
      var toolbar = el('selectionToolbar');
      var touch = app.touchMode();
      toolbar.classList.toggle('is-touch', touch);
      if (!touch) return void positionFloatingElement(toolbar, rect, true);
      toolbar.style.left = '0px';
      var vv = window.visualViewport;
      var view = vv ? { width: vv.width, height: vv.height, top: vv.offsetTop } : { width: window.innerWidth, height: window.innerHeight, top: 0 };
      putAt(toolbar, Toolbar.touchPosition(rect, { width: toolbar.offsetWidth, height: toolbar.offsetHeight }, view));
    }

    /** The toolbar by the first of several paragraphs chosen. Whether there are several. */
    function showForParagraphs() {
      var over = getMultiSelectedBlockRange();
      if (!over || over.blocks.length < 2) return false;
      var first = over.blocks[0].id;
      var node = blockNode(first);
      state.selectionState = {
        multiBlock: true,
        blockId: first,
        startBlockId: first,
        endBlockId: over.blocks[over.blocks.length - 1].id,
        text: getMultiSelectedText(true),
        range: null,
        editable: node ? node.querySelector('.wo-editable') : null
      };
      el('selectionToolbar').classList.remove('wo-hidden');
      if (node) placeToolbar(node.getBoundingClientRect());
      return true;
    }

    /** What the browser's selection chose: words of one paragraph, or from one into another; null in code or in none. */
    function chosenBy(selected) {
      var from = editableOf(selected.startContainer);
      var to = editableOf(selected.endContainer) || from;
      if (!from) return null;
      var range = selected.cloneRange();
      var several = from !== to && !endsBefore(to, selected);
      if (from !== to && !several) range.setEnd(from, from.childNodes.length); // it only reaches the next one's start
      if (!several && from.classList.contains('wo-code')) return null; // code is code: no formats inside it
      var words = wordsOf(from, range);
      return Object.assign(words, { multiBlock: several, startBlockId: words.blockId, endBlockId: several ? to.getAttribute('data-block-id') : words.blockId });
    }

    /** The toolbar as the selection is now: shown by it, or gone. */
    function updateSelectionToolbar() {
      if (state.sourceMode) return void hideToolbar();
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        if (!showForParagraphs()) nothingChosen();
        return;
      }
      var range = sel.getRangeAt(0);
      if (!range.toString().trim()) return void nothingChosen();
      var chosen = chosenBy(range);
      if (!chosen) return void nothingChosen();
      showForWords(chosen, range);
    }

    /**
     * What is chosen now, or null. The browser says a selection moved a moment after it has, and a key or a
     * press can come first: then what is held is still the last.
     */
    function chosenNow() {
      if (!isStill(state.selectionState)) updateSelectionToolbar();
      return state.selectionState;
    }

    /** The caret or the selection as it is: what puts it back, where the page still holds it, once a field has had the focus. */
    function keepPlace() {
      var range = liveRange();
      var kept = range && range.cloneRange();
      return function () {
        if (!kept || !el('editorContainer').contains(kept.startContainer)) return;
        clearBrowserSelection();
        window.getSelection().addRange(kept);
      };
    }

    /** Asked by what acts on the page's words: true, and said, while Source is shown in the page's place. */
    function refusesInSource() {
      if (state.sourceMode) app.showToast(IN_SOURCE);
      return state.sourceMode;
    }

    /** Insert's items and the like, clicked while Source is shown: refused before their own listeners hear of it. */
    function bindInSource() {
      var controls = Commands.pageControls().map(function (id) { return '#' + id; }).join(', ');
      document.addEventListener('click', function (ev) {
        if (ev.defaultPrevented || !ev.target.closest(controls) || !refusesInSource()) return;
        ev.preventDefault();
        ev.stopPropagation();
      }, true);
    }

    function showForWords(chosen, range) {
      if (!chosen.multiBlock && state.multiBlockSelection) {
        state.multiBlockSelection = null;
        refreshMultiBlockSelectionClasses();
      }
      state.selectionState = chosen;
      el('selSuggestBtn').classList.toggle('wo-hidden', !chosen.multiBlock && !app.suggestOffered(chosen.text));
      el('selectionToolbar').classList.remove('wo-hidden');
      var rect = range.getBoundingClientRect ? range.getBoundingClientRect() : { width: 0 };
      placeToolbar(rect.width ? rect : chosen.editable.getBoundingClientRect());
    }

    /** The whole text of the paragraph with the caret, when the caret is not on a word. */
    function activeParagraph() {
      var editable = state.activeBlockId ? el('editorContainer').querySelector('.wo-editable[data-block-id="' + state.activeBlockId + '"]') : null;
      if (!editable || !editable.textContent.trim()) return null;
      var range = document.createRange();
      range.selectNodeContents(editable);
      return { range: range };
    }

    /** Format, on a phone: the selection toolbar (bold, italic, ghost, alternative) for the words at the caret. */
    function openFormatAtCaret() {
      if (refusesInSource()) return;
      app.closeAllPopoversExcept(null);
      var info = expandCaretToWordIfCollapsed() || activeParagraph();
      if (!info) return void app.showToast('Put the caret in a paragraph to format it');
      clearBrowserSelection();
      window.getSelection().addRange(info.range);
      updateSelectionToolbar();
    }

    /* ---- A take or a ghost made of the words ---- */

    /** + Take on a take (ED-01): its list opens with the box for a new take focused; nothing is wrapped. */
    function openTake(blockId, span) {
      app.openInlineAltPopover(blockId, span.getAttribute('data-alt-id'), span);
      el('altNewInput').focus();
    }

    /** The chosen words cut out of their paragraph, the spaces and line breaks at their edges left outside. */
    function cutOut(selInfo) {
      var parts = app.splitEditable(selInfo.editable, selInfo.range).asShown();
      // {~~ opens a ghost, so a take can't begin with struck words: struck words alone are taken unstruck.
      var cut = EDGES.exec(parts.selectedMd.replace(/^~~([^~\n]+)~~$/, '$1'));
      return { parts: parts, before: parts.beforeMd + cut[1], words: cut[2], after: cut[3] + parts.afterMd };
    }

    /** Whether the words are the whole of a paragraph long enough, or with takes enough, to have takes of its own. Code has no other kind: it holds no marks. */
    function isParagraph(block, cut) {
      if (block.type === 'code') return true;
      return !cut.parts.beforeMd.trim() && !cut.parts.afterMd.trim() && (block.variants.length > 1 || Core.countWords(cut.words) >= 10);
    }

    /** The words wrapped as a take, and its list opened. */
    function wrapAsTake(block, cut) {
      var takesBefore = Core.parseInlineTokens(cut.parts.beforeMd).filter(function (t) { return t.kind === 'alt'; }).length;
      var take = { kind: 'alt', options: [cut.words, cut.words], active: 0 };
      if (!Core.newTakesHold([{ kind: 'text', value: cut.before }, take, { kind: 'text', value: cut.after }])) {
        return void app.showToast(Alternatives.refusedNote(cut.words));
      }
      app.pushUndoSnapshot();
      block.variants[block.activeVariant] = cut.before + Core.serializeInlineTokens([take]) + cut.after;
      app.renderSingleBlock(block.id);
      letGo();
      app.scheduleSave();
      var node = blockNode(block.id);
      var spans = node ? node.querySelectorAll('.wo-alt') : [];
      var made = spans[takesBefore] || spans[spans.length - 1];
      if (made) openTake(block.id, made);
    }

    /** The paragraph the words chosen are in; null when they are in several. */
    function blockWith(selInfo) {
      return !selInfo.multiBlock && selInfo.editable && selInfo.range ? app.findBlock(app.activeDoc(), selInfo.blockId) : null;
    }

    /** + Take: on a take its list, on a whole paragraph or in code, the paragraph's takes, else the words become a take. */
    function makeInlineAltFromSelection(selInfo) {
      var block = blockWith(selInfo);
      if (!block) return;
      var span = takeUnder(selInfo);
      if (span) {
        letGo();
        return void openTake(block.id, span);
      }
      var cut = cutOut(selInfo);
      if (!cut.words) return;
      if (!isParagraph(block, cut)) return void wrapAsTake(block, cut);
      letGo();
      app.openBlockAltPopover(block.id);
      el('altNewInput').focus();
    }

    /** What + Take acts on: the words chosen, the take the caret is straight after (ED-01), or the word it is in. */
    function toTake() {
      var chosen = chosenNow();
      var take = chosen ? null : app.takesCaret.takeAtCaret();
      if (!take) return chosen || expandCaretToWordIfCollapsed();
      var on = document.createRange();
      on.selectNode(take);
      return wordsOf(editableOf(take), on);
    }

    /** Add a take, by its key or from a list of commands: of the words chosen, the word at the caret, or the paragraph. */
    function takeOfChosen() {
      var info = toTake();
      if (info) makeInlineAltFromSelection(info);
      else if (state.activeBlockId) app.openBlockAltPopover(state.activeBlockId);
    }

    /** What is said when the words can't be ghosted, or ''. */
    function whyNotGhosted(block, parts, words) {
      if (block.type === 'code') return WHOLE_CODE;
      return words !== null && Core.newGhostHolds(parts.beforeMd, words, parts.afterMd) ? '' : Alternatives.notGhostedNote(parts.selectedMd);
    }

    /** The words ghosted; or, said, why they can't be. False when there are none. */
    function ghostInlineSelection(selInfo) {
      var block = blockWith(selInfo);
      var parts = block && app.splitEditable(selInfo.editable, selInfo.range).asShown();
      if (!parts || !parts.selectedMd.trim()) return false;
      var words = FormatMarks.unghosted(parts.selectedMd); // no ghost inside a ghost
      var why = whyNotGhosted(block, parts, words);
      if (why) {
        app.showToast(why);
        return true;
      }
      app.pushUndoSnapshot();
      block.variants[block.activeVariant] = parts.beforeMd + '{~~' + words + '~~}' + parts.afterMd;
      app.markSessionActivity(block.id, 'ghosted');
      app.recordHistorySnapshot('Ghosted selection');
      app.renderSingleBlock(block.id);
      letGo();
      Audio.playSweep();
      app.saveToStorage();
      app.showToast('Ghosted selection (excluded from word count & exports)');
      return true;
    }

    /** Every paragraph from the first chosen to the last ghosted. Whether they are in the draft. */
    function ghostParagraphs(selInfo) {
      var doc = app.activeDoc();
      var a = app.findBlockIndex(doc, selInfo.startBlockId);
      var b = app.findBlockIndex(doc, selInfo.endBlockId);
      if (a === -1 || b === -1) return false;
      app.pushUndoSnapshot();
      doc.blocks.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (block) { block.ghosted = true; });
      clearMultiBlockSelection();
      app.renderPageBlocks();
      letGo();
      Audio.playSweep();
      app.saveToStorage();
      app.showToast('Ghosted selected blocks');
      return true;
    }

    /** Ghost: the paragraphs or the words chosen, else the paragraph with the caret. */
    function ghostSelectionOrActiveBlock() {
      var chosen = chosenNow();
      if (chosen && chosen.multiBlock && ghostParagraphs(chosen)) return true;
      if (chosen && chosen.text.trim() && ghostInlineSelection(chosen)) return true;
      return state.activeBlockId ? toggleGhostBlock(state.activeBlockId) : false;
    }

    function toggleGhostBlock(blockId) {
      var block = app.findBlock(app.activeDoc(), blockId);
      if (!block) return false;
      app.pushUndoSnapshot();
      block.ghosted = !block.ghosted;
      if (block.ghosted) app.markSessionActivity(blockId, 'ghosted');
      app.recordHistorySnapshot(block.ghosted ? 'Ghosted paragraph' : 'Restored paragraph');
      app.renderSingleBlock(blockId);
      Audio.playSweep();
      app.saveToStorage();
      app.showToast(block.ghosted ? 'Paragraph ghosted (excluded from exports)' : 'Paragraph restored');
      return true;
    }

    /* ---- The buttons ---- */

    /** A button of the toolbar's that acts on the words chosen, or the word at the caret. */
    function takeWith(then) {
      return function (ev) {
        ev.stopPropagation();
        var info = toTake();
        if (!info || info.multiBlock) return;
        makeInlineAltFromSelection(info);
        then();
      };
    }

    /** •••: the right-click menu, under the button. */
    function openMore(ev) {
      ev.stopPropagation();
      var rect = el('selMoreBtn').getBoundingClientRect();
      app.openContextMenu({
        fromMore: true,
        preventDefault: function () {},
        target: (state.selectionState && state.selectionState.editable) || el('editorContainer'),
        clientX: rect.left || 140,
        clientY: rect.bottom ? rect.bottom + 6 : 140
      });
    }

    /** The toolbar's buttons but the formats (src/format-ui.js). */
    function bind() {
      bindInSource();
      var buttons = {
        selAltBtn: takeWith(function () {}),
        selSuggestBtn: takeWith(function () { app.triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: true }); }),
        selGhostBtn: ghostSelectionOrActiveBlock,
        selOverflowBtn: function () { app.sweepSelectionOrBlockToOverflow(); },
        selLinkBtn: function (ev) { ev.stopPropagation(); app.startLink(); },
        selMathBtn: function (ev) { ev.stopPropagation(); app.insertOrWrapMathSelection(); },
        selMoreBtn: openMore
      };
      Object.keys(buttons).forEach(function (id) {
        keepSelection(el(id));
        el(id).addEventListener('click', buttons[id]);
      });
    }

    return {
      bind: bind,
      bindChoosing: bindChoosing,
      chosenNow: chosenNow,
      clearBrowserSelection: clearBrowserSelection,
      clearMultiBlockSelection: clearMultiBlockSelection,
      deleteMultiSelectedBlocks: deleteMultiSelectedBlocks,
      expandCaretToWordIfCollapsed: expandCaretToWordIfCollapsed,
      extendMultiBlockSelectionByStep: extendMultiBlockSelectionByStep,
      getMultiSelectedBlockRange: getMultiSelectedBlockRange,
      getMultiSelectedText: getMultiSelectedText,
      ghostInlineSelection: ghostInlineSelection,
      ghostSelectionOrActiveBlock: ghostSelectionOrActiveBlock,
      keepPlace: keepPlace,
      keepSelection: keepSelection,
      makeInlineAltFromSelection: makeInlineAltFromSelection,
      openFormatAtCaret: openFormatAtCaret,
      positionFloatingElement: positionFloatingElement,
      refreshMultiBlockSelectionClasses: refreshMultiBlockSelectionClasses,
      refusesInSource: refusesInSource,
      setMultiBlockSelection: setMultiBlockSelection,
      takeOfChosen: takeOfChosen,
      toggleGhostBlock: toggleGhostBlock,
      updateSelectionToolbar: updateSelectionToolbar
    };
  }

  root.WriteOnSelectionUi = { install: install };
})(globalThis);
