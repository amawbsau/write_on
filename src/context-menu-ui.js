/*
 * Write_On's right-click menu (ADR 0037; stream #188, app-split step 6 parts 12 and 13): opening it,
 * where its words come from (a selection, several paragraphs, the pointer or the caret), which of its
 * actions fit there, its buttons with Cut, Copy and Paste, and its spelling section.
 * A UI part: app.js builds the app context and calls install(app) once, after the takes parts.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var WordPlaces = root.WriteOnWordPlaces;

  // Punctuation at either end of a word, which the spelling check leaves where it is.
  var LEADING_PUNCT = /^["'\u201C\u2018([{<\u2014\u2013.,;:!?…]+/;
  var TRAILING_PUNCT = /["'\u201D\u2019)\]}>\u2014\u2013.,;:!?…]+$/;

  function truncateLabel(str, maxLen) {
    var clean = String(str || '').trim().replace(/\s+/g, ' ');
    if (clean.length <= maxLen) return clean;
    return clean.slice(0, maxLen - 1) + '…';
  }

  function plainApostrophes(word) {
    return String(word).replace(/\u2019/g, "'").toLowerCase();
  }

  /** The element a node is, or is in, that matches the selector. */
  function closestTo(node, selector) {
    var element = node && node.nodeType === 3 ? node.parentElement : node;
    return element && element.closest ? element.closest(selector) : null;
  }

  function editableAt(node) {
    return closestTo(node.nodeType === 1 ? node : node.parentElement, '.wo-editable');
  }

  function getCaretRangeFromPoint(x, y) {
    try {
      if (typeof document.caretRangeFromPoint === 'function') {
        return document.caretRangeFromPoint(x, y);
      }
      if (typeof document.caretPositionFromPoint === 'function') {
        return rangeAtPosition(document.caretPositionFromPoint(x, y));
      }
    } catch (_) {
      // ignore
    }
    return null;
  }

  function rangeAtPosition(pos) {
    if (!pos || !pos.offsetNode) return null;
    var r = document.createRange();
    r.setStart(pos.offsetNode, pos.offset);
    r.collapse(true);
    return r;
  }

  function buildSpellcheckDocWords(doc) {
    var counts = {};
    if (!doc || !Array.isArray(doc.blocks)) return counts;
    for (var i = 0; i < doc.blocks.length; i += 1) {
      countBlockWords(counts, doc.blocks[i]);
    }
    return counts;
  }

  function countBlockWords(counts, b) {
    if (!b || b.ghosted || b.type === 'hr') return;
    var raw = Core.shownVariant(b);
    var plain = Core.stripMarkdownFormatting(Core.resolveInlineClean(raw));
    var matches = plain.match(/[A-Za-z'\u2019-]{2,}/g) || [];
    for (var m = 0; m < matches.length; m += 1) {
      var key = plainApostrophes(matches[m]);
      counts[key] = (counts[key] || 0) + 1;
    }
  }

  function isRangeAtSentenceStart(range, editableEl) {
    if (!range || !editableEl) return false;
    try {
      var pre = document.createRange();
      pre.selectNodeContents(editableEl);
      pre.setEnd(range.startContainer, range.startOffset);
      var before = pre.toString().replace(/[\s"'\u201C\u2018([]+$/, '');
      if (!before) return true;
      return /[.!?]$/.test(before);
    } catch (_) {
      return false;
    }
  }

  /** The one word in the text, without its punctuation; '' when it is not a word the check takes. */
  function spellWord(text) {
    var clean = String(text || '').replace(LEADING_PUNCT, '').replace(TRAILING_PUNCT, '');
    return /^[A-Za-z][A-Za-z'\u2019-]{1,48}$/.test(clean) ? clean : '';
  }

  function spellSource(info, word) {
    if (!word) return null;
    return { blockId: info.blockId, text: word, range: info.range.cloneRange(), editable: info.editable };
  }

  function selectedSpellSource(selInfo) {
    var trimmed = String(selInfo.text || '').trim();
    return spellSource(selInfo, /\s/.test(trimmed) ? '' : spellWord(trimmed));
  }

  function usableSelection(selInfo) {
    return Boolean(selInfo && !selInfo.multiBlock && selInfo.range && selInfo.editable);
  }

  function getSingleWordSpellTarget(selInfo, wordInfo) {
    var src = null;
    if (usableSelection(selInfo)) {
      src = selectedSpellSource(selInfo);
    } else if (wordInfo && wordInfo.range && wordInfo.editable) {
      src = spellSource(wordInfo, spellWord(wordInfo.text));
    }
    if (src) {
      src.sentenceStart = isRangeAtSentenceStart(src.range, src.editable);
    }
    return src;
  }

  /** The words the right-click menu's ?? would ask about: the alternative's take, the selection, the word, or the paragraph. */
  function contextSuggestText(altSpan, selInfo, wordInfo, blk) {
    if (altSpan) return altSpan.querySelector('.wo-alt-label').textContent;
    if (selInfo && !selInfo.multiBlock) return selInfo.text;
    if (wordInfo) return wordInfo.text;
    return Core.resolveInlineClean(blk.variants[blk.activeVariant]);
  }

  function addTakeLabel(selInfo, wordInfo) {
    if (selInfo && !selInfo.multiBlock) return '+ Take';
    return wordInfo ? '+ Take on "' + truncateLabel(wordInfo.text, 16) + '"' : '+ Paragraph take';
  }

  function ghostLabel(selInfo, blk) {
    if (selInfo) return selInfo.multiBlock ? 'Ghost Selected Blocks' : 'Ghost Selection';
    return blk.ghosted ? 'Restore paragraph' : 'Ghost paragraph';
  }

  function tokenLabel(altSpan, ghostSpan) {
    if (altSpan) return 'Take';
    return ghostSpan ? 'Ghosted text' : 'Active token';
  }

  function putCaretAfter(node, offset) {
    try {
      var sel = window.getSelection();
      if (sel) {
        var collapsed = document.createRange();
        collapsed.setStart(node, offset);
        collapsed.collapse(true);
        sel.removeAllRanges();
        sel.addRange(collapsed);
      }
    } catch (_) {
      // ignore
    }
  }

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var serializeEditableDom = app.serializeEditable;
    var activeDoc = app.activeDoc;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var findBlock = app.findBlock;
    var renderSingleBlock = app.renderSingleBlock;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var saveSettings = app.saveSettings;
    var saveToStorage = app.saveToStorage;
    var showToast = app.showToast;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var touchMode = app.touchMode;
    var updateSelectionToolbar = app.updateSelectionToolbar;
    var expandCaretToWordIfCollapsed = app.expandCaretToWordIfCollapsed;
    var getMultiSelectedBlockRange = app.getMultiSelectedBlockRange;
    var getMultiSelectedText = app.getMultiSelectedText;
    var suggestOffered = app.suggestOffered;
    var clearBotAlternatives = app.clearBotAlternatives;
    var cycleInlineAlt = app.cycleInlineAlt;
    var ghostInlineSelection = app.ghostInlineSelection;
    var ghostSelectionOrActiveBlock = app.ghostSelectionOrActiveBlock;
    var insertOrWrapMathSelection = app.insertOrWrapMathSelection;
    var linkInlineChords = app.linkInlineChords;
    var makeInlineAltFromSelection = app.makeInlineAltFromSelection;
    var openBlockAltPopover = app.openBlockAltPopover;
    var openInlineAltPopover = app.openInlineAltPopover;
    var readClipboard = app.readClipboard;
    var resolveGhostAction = app.resolveGhostAction;
    var runOnTakes = app.runOnTakes;
    var settleActiveAlt = app.settleActiveAlt;
    var startBlindSettle = app.startBlindSettle;
    var sweepBlockToOverflow = app.sweepBlockToOverflow;
    var sweepSelectionOrBlockToOverflow = app.sweepSelectionOrBlockToOverflow;
    var toggleFullScreen = app.toggleFullScreen;
    var toggleGhostBlock = app.toggleGhostBlock;
    var toggleStrike = app.toggleStrike;
    var triggerSuggestForCurrentAlt = app.triggerSuggestForCurrentAlt;
    var nativeWanted = null; // where the desktop's own menu was asked for, until main has the word

    function clampContextMenuPosition(x, y) {
      var menu = el('contextMenu');
      if (!menu) return;
      var vw = window.innerWidth || 1024;
      var vh = window.innerHeight || 768;
      var w = menu.offsetWidth || 288;
      var h = menu.offsetHeight || 420;
      var left = Math.max(8, Math.min(x, vw - w - 8));
      var top = Math.max(8, Math.min(y, vh - h - 8));
      menu.style.left = Math.round(left) + 'px';
      menu.style.top = Math.round(top) + 'px';
    }

    /* ---- Spelling ---- */

    function replaceableSpellWord(target, replacement) {
      if (!target || !target.spellTarget || !replacement) return null;
      var st = target.spellTarget;
      var blk = findBlock(activeDoc(), st.blockId || target.blockId);
      return blk && st.range && st.editable ? { st: st, blk: blk } : null;
    }

    function replaceContextSpellWord(target, replacement) {
      var found = replaceableSpellWord(target, replacement);
      if (!found) return false;
      var st = found.st;
      var blk = found.blk;
      pushUndoSnapshot();
      var range = st.range.cloneRange();
      var origSlice = range.toString();
      var leadPunct = (origSlice.match(LEADING_PUNCT) || [''])[0];
      var trailPunct = (origSlice.match(TRAILING_PUNCT) || [''])[0];
      var finalText = leadPunct + replacement + trailPunct;
      range.deleteContents();
      var tn = document.createTextNode(finalText);
      range.insertNode(tn);
      putCaretAfter(tn, finalText.length);
      blk.variants[blk.activeVariant] = serializeEditableDom(st.editable);
      renderSingleBlock(blk.id);
      refreshStatsAndLabIndicators();
      saveToStorage();
      showToast('Replaced with "' + replacement + '"');
      return true;
    }

    function spellSectionWanted(target) {
      if (state.settings.spellcheck === false) return false;
      return Boolean(target && target.spellTarget && !target.altSpan && !target.ghostSpan);
    }

    /** What the desktop's own spellchecker reported for this word, just now; null when it did not. */
    function nativeSpellFor(lowWord) {
      var nativeSpell = state.pendingElectronSpell;
      if (!nativeSpell || !nativeSpell.at || !(Date.now() - nativeSpell.at < 1500)) return null;
      return plainApostrophes(nativeSpell.misspelledWord || nativeSpell.word || '') === lowWord ? nativeSpell : null;
    }

    function checkSpelling(spellTarget) {
      var checker = globalThis.WriteOnSpellcheck;
      if (!checker || typeof checker.checkWord !== 'function') return { misspelled: false, suggestions: [] };
      return checker.checkWord(spellTarget.text, {
        customWords: state.settings.customDictionary || [],
        ignoredWords: state.ignoredSpellWords || {},
        docWords: buildSpellcheckDocWords(activeDoc()),
        sentenceStart: Boolean(spellTarget.sentenceStart),
        maxSuggestions: 5
      });
    }

    /** The desktop's suggestions first, then the page's, each once and none the word itself. */
    function mergedSuggestions(lowWord, lists) {
      var suggestions = [];
      var seenSug = {};
      lists.forEach(function (list) {
        if (!Array.isArray(list)) return;
        list.forEach(function (s) {
          var val = String(s || '').trim();
          var k = val.toLowerCase();
          if (!val || k === lowWord || seenSug[k]) return;
          seenSug[k] = true;
          suggestions.push(val);
        });
      });
      return suggestions;
    }

    function suggestionButton(sug) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-menu-item wo-ctx-spell-suggestion';
      var strong = document.createElement('strong');
      strong.textContent = sug;
      btn.appendChild(strong);
      btn.addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        replaceContextSpellWord(t, sug);
      });
      return btn;
    }

    function showSpellSection(sec, listEl, target, suggestions) {
      suggestions.slice(0, 5).forEach(function (sug) {
        listEl.appendChild(suggestionButton(sug));
      });

      if (el('ctxSpellAddDictLabel')) {
        el('ctxSpellAddDictLabel').textContent = 'Add "' + truncateLabel(target.spellTarget.text, 20) + '" to Dictionary';
      }
      sec.classList.remove('wo-hidden');
      if (typeof target.x === 'number' && typeof target.y === 'number') {
        clampContextMenuPosition(target.x, target.y);
      }
    }

    function renderContextSpellSection(target) {
      var sec = el('ctxSpellSection');
      var listEl = el('ctxSpellSuggestionsList');
      if (!sec || !listEl) return;
      listEl.innerHTML = '';

      if (!spellSectionWanted(target)) {
        sec.classList.add('wo-hidden');
        return;
      }

      var lowWord = plainApostrophes(target.spellTarget.text);
      var native = nativeSpellFor(lowWord);
      var checkRes = checkSpelling(target.spellTarget);
      var suggestions = mergedSuggestions(lowWord, [native && native.suggestions, checkRes.suggestions]);

      if (!suggestions.length && !checkRes.misspelled && !native) {
        sec.classList.add('wo-hidden');
        return;
      }
      showSpellSection(sec, listEl, target, suggestions);
    }

    /* ---- Opening: whose words the menu is about ---- */

    function nativeMenuApi() {
      return Boolean(window.electronAPI && typeof window.electronAPI.showNativeContextMenu === 'function');
    }

    /**
     * In the desktop app a right-click is left to go on: that is what has Chromium look the word up
     * and main tell the page of it (`takeNativeSpelling`), and Electron draws no menu of its own
     * for it (fq-08). In a browser the page's menu stands in for the browser's.
     */
    function reportsSpelling() {
      return Boolean(window.electronAPI && typeof window.electronAPI.onSpellcheckContext === 'function');
    }

    /**
     * Shift asks for the desktop's own menu; in a browser, its own comes by itself. The desktop's is
     * asked for once main has the word pointed at, or it would offer the last one's suggestions.
     */
    function openNativeMenu(ev) {
      if (nativeMenuApi() && reportsSpelling()) nativeWanted = { x: ev.clientX, y: ev.clientY };
    }

    function showNativeMenu() {
      var at = nativeWanted;
      nativeWanted = null;
      window.electronAPI.showNativeContextMenu(at);
    }

    /** The paragraph under the pointer, or else the active one, or else the first. */
    function clickedBlockId(doc, targetNode) {
      var blockEl = closestTo(targetNode, '.wo-block');
      if (!blockEl && state.activeBlockId) {
        blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + state.activeBlockId + '"]');
      }
      if (!blockEl) {
        blockEl = el('editorContainer').querySelector('.wo-block');
      }
      return blockEl ? blockEl.getAttribute('data-block-id') : (doc.blocks[0] && doc.blocks[0].id);
    }

    function moveTo(found, doc, blockId) {
      found.blockId = blockId;
      found.blk = findBlock(doc, blockId) || found.blk;
    }

    function takeMultiBlockSelection(found) {
      var mbRange = getMultiSelectedBlockRange();
      if (!mbRange || !(mbRange.blocks.length >= 2)) return;
      var first = mbRange.blocks[0];
      found.selInfo = {
        multiBlock: true,
        blockId: first.id,
        startBlockId: first.id,
        endBlockId: mbRange.blocks[mbRange.blocks.length - 1].id,
        text: getMultiSelectedText(true),
        range: null,
        editable: el('editorContainer').querySelector('.wo-block[data-block-id="' + first.id + '"] .wo-editable')
      };
      found.blockId = first.id;
      found.blk = first;
    }

    function takeTextSelection(found, doc, sel) {
      if (!sel || !(sel.rangeCount > 0)) return;
      var preR = sel.getRangeAt(0);
      var preEditable = editableAt(preR.commonAncestorContainer);
      if (!preEditable || preR.collapsed || !preR.toString().trim()) return;
      var preBlockId = preEditable.getAttribute('data-block-id');
      found.selInfo = {
        blockId: preBlockId,
        text: preR.toString(),
        range: preR.cloneRange(),
        editable: preEditable
      };
      moveTo(found, doc, preBlockId);
    }

    function pointerCaretRange(ev) {
      var hasPointerCoords = typeof ev.clientX === 'number' && typeof ev.clientY === 'number' && (ev.clientX !== 0 || ev.clientY !== 0);
      return hasPointerCoords ? getCaretRangeFromPoint(ev.clientX, ev.clientY) : null;
    }

    function wordAt(range) {
      try {
        var sPt = window.getSelection();
        sPt.removeAllRanges();
        sPt.addRange(range);
        return expandCaretToWordIfCollapsed();
      } catch (_) {
        return null;
      }
    }

    function takePointedWord(found, doc, ev) {
      var ptRange = pointerCaretRange(ev);
      if (!ptRange) return;
      var ptEditable = editableAt(ptRange.startContainer);
      if (!ptEditable) return;
      var ptBlockId = ptEditable.getAttribute('data-block-id');
      if (ptBlockId) {
        moveTo(found, doc, ptBlockId);
        state.activeBlockId = ptBlockId;
      }
      found.caretRange = ptRange.cloneRange();
      if (ptRange.startContainer.nodeType === 3) found.wordInfo = wordAt(ptRange);
    }

    function takeCaretWord(found, doc, sel) {
      if (!sel || !(sel.rangeCount > 0)) return;
      var r = sel.getRangeAt(0);
      var editable = editableAt(r.commonAncestorContainer);
      if (!editable) return;
      var selBlockId = editable.getAttribute('data-block-id');
      if (selBlockId) moveTo(found, doc, selBlockId);
      found.caretRange = r.cloneRange();
      found.wordInfo = expandCaretToWordIfCollapsed();
    }

    /** The selection, the word and the caret the menu acts on, and the paragraph they are in. */
    function wordsUnderMenu(ev, doc, blockId, blk) {
      var found = { blockId: blockId, blk: blk, selInfo: null, wordInfo: null, caretRange: null };
      takeMultiBlockSelection(found);
      var sel = !found.selInfo ? window.getSelection() : null;
      takeTextSelection(found, doc, sel);
      if (!found.selInfo) takePointedWord(found, doc, ev);
      if (!found.selInfo && !found.caretRange) takeCaretWord(found, doc, sel);
      return found;
    }

    function contextTargetFor(ev, targetNode, found) {
      var altSpan = closestTo(targetNode, '.wo-alt');
      var ghostSpan = closestTo(targetNode, '.wo-ghost');
      return {
        x: typeof ev.clientX === 'number' ? ev.clientX : 120,
        y: typeof ev.clientY === 'number' ? ev.clientY : 120,
        blockId: found.blockId,
        altId: altSpan ? altSpan.getAttribute('data-alt-id') : null,
        altSpan: altSpan,
        ghostId: ghostSpan ? ghostSpan.getAttribute('data-ghost-id') : null,
        ghostSpan: ghostSpan,
        selectionInfo: found.selInfo,
        wordInfo: found.wordInfo,
        caretRange: found.caretRange,
        spellTarget: !altSpan && !ghostSpan ? getSingleWordSpellTarget(found.selInfo, found.wordInfo) : null
      };
    }

    function hide(id, hidden) {
      el(id).classList.toggle('wo-hidden', hidden);
    }

    // Contextual token section (.wo-alt or .wo-ghost)
    // Only what fits where you clicked (ED-16): on a take or ghosted words their own actions, on
    // plain text Write_On's; Cut, Copy and Paste after either.
    function showTokenActions(altSpan, ghostSpan) {
      var showTokenSec = Boolean(altSpan || ghostSpan);
      hide('ctxTokenSection', !showTokenSec);
      hide('ctxTextSection', showTokenSec);
      ['ctxEditAltBtn', 'ctxFlipAltBtn', 'ctxSettleAltBtn', 'ctxBlindAltBtn', 'ctxStashUnusedBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'].forEach(function (id) {
        hide(id, !altSpan);
      });
      ['ctxRestoreGhostBtn', 'ctxGhostToOverflowBtn', 'ctxDeleteGhostBtn'].forEach(function (id) {
        hide(id, !ghostSpan);
      });
      el('ctxTokenLabel').textContent = tokenLabel(altSpan, ghostSpan);
    }

    // Dynamic Write_On labels
    function labelTextActions(selInfo, wordInfo, blk) {
      el('ctxAddAltLabel').textContent = addTakeLabel(selInfo, wordInfo);
      el('ctxGhostLabel').textContent = ghostLabel(selInfo, blk);
      el('ctxOverflowLabel').textContent = selInfo
        ? 'Sweep Selection to Overflow'
        : 'Sweep paragraph to Overflow';

      var hasSelection = Boolean(selInfo && selInfo.text.trim());
      el('ctxCutBtn').disabled = !hasSelection;
      el('ctxCopyBtn').disabled = !hasSelection;
    }

    function showMenuFor(ev, doc, targetNode, blockId, blk) {
      var found = wordsUnderMenu(ev, doc, blockId, blk);
      var target = contextTargetFor(ev, targetNode, found);
      state.contextTarget = target;

      renderContextSpellSection(target);
      hide('ctxSuggestBtn', !suggestOffered(contextSuggestText(target.altSpan, found.selInfo, found.wordInfo, found.blk)));
      showTokenActions(target.altSpan, target.ghostSpan);
      labelTextActions(found.selInfo, found.wordInfo, found.blk);

      el('contextMenu').classList.remove('wo-hidden');
      clampContextMenuPosition(target.x, target.y);
    }

    /** A long-press (slice M1): the compact selection toolbar, not the full menu over the words. */
    function showToolbarInstead(ev) {
      ev.preventDefault();
      closeAllPopoversExcept(null);
      updateSelectionToolbar();
      setTimeout(updateSelectionToolbar, 0);
    }

    function pageShown() {
      var pageView = el('pageView');
      return !state.sourceMode && Boolean(pageView) && !pageView.classList.contains('wo-hidden');
    }

    function openOnPage(ev) {
      if (!reportsSpelling()) ev.preventDefault();
      closeAllPopoversExcept('contextMenu');

      var doc = activeDoc();
      if (!doc) return;

      var targetNode = ev.target && ev.target.nodeType === 3 ? ev.target.parentElement : ev.target;
      var blockId = clickedBlockId(doc, targetNode);
      var blk = findBlock(doc, blockId);
      if (!blk) return;

      state.activeBlockId = blockId;
      showMenuFor(ev, doc, targetNode, blockId, blk);
    }

    function openContextMenu(ev) {
      if (ev.shiftKey) {
        openNativeMenu(ev);
        return;
      }
      if (touchMode() && !ev.fromMore) {
        showToolbarInstead(ev);
        return;
      }
      el('contextMenu').classList.toggle('is-touch', touchMode());
      if (pageShown()) openOnPage(ev);
    }

    /* ---- The menu's own listeners and the spelling buttons ---- */

    /** A button: it closes the menu, then acts on what the menu was opened on. */
    function onChoose(id, act) {
      el(id).addEventListener('click', function () {
        var t = state.contextTarget;
        closeAllPopoversExcept(null);
        act(t);
      });
    }

    function addToDictionary(t) {
      var w = t && t.spellTarget ? t.spellTarget.text : '';
      if (!w) return;
      var norm = plainApostrophes(w);
      if (!Array.isArray(state.settings.customDictionary)) state.settings.customDictionary = [];
      if (state.settings.customDictionary.indexOf(norm) === -1) {
        state.settings.customDictionary.push(norm);
      }
      saveSettings();
      if (window.electronAPI && typeof window.electronAPI.addSpellWord === 'function') {
        window.electronAPI.addSpellWord(norm);
      }
      showToast('Added "' + w + '" to dictionary');
    }

    function ignoreWord(t) {
      var w = t && t.spellTarget ? t.spellTarget.text : '';
      if (!w) return;
      state.ignoredSpellWords[plainApostrophes(w)] = true;
      showToast('Ignored "' + w + '" for this session');
    }

    /**
     * Chromium selects a misspelt word as it is looked up. With nothing selected before, the caret
     * goes back where the pointer put it: Esc and a key must not type over the word.
     */
    function keepCaret(target) {
      if (el('contextMenu').classList.contains('wo-hidden') || !target || target.selectionInfo) return;
      var caret = target.caretRange;
      if (caret && caret.startContainer.isConnected) putCaretAfter(caret.startContainer, caret.startOffset);
    }

    function takeNativeSpelling(data) {
      state.pendingElectronSpell = {
        misspelledWord: (data && data.misspelledWord) || '',
        suggestions: Array.isArray(data && data.suggestions) ? data.suggestions : [],
        at: Date.now()
      };
      if (nativeWanted) {
        showNativeMenu();
        return;
      }
      keepCaret(state.contextTarget);
      if (state.contextTarget && !el('contextMenu').classList.contains('wo-hidden')) {
        renderContextSpellSection(state.contextTarget);
      }
    }

    function bindSpelling() {
      if (el('ctxSpellAddDictBtn')) onChoose('ctxSpellAddDictBtn', addToDictionary);
      if (el('ctxSpellIgnoreBtn')) onChoose('ctxSpellIgnoreBtn', ignoreWord);
      if (window.electronAPI && typeof window.electronAPI.onSpellcheckContext === 'function') {
        window.electronAPI.onSpellcheckContext(takeNativeSpelling);
      }
    }

    function bindMenu() {
      el('pageView').addEventListener('contextmenu', openContextMenu);

      // Keep text selection alive when clicking items inside custom context menu
      el('contextMenu').addEventListener('mousedown', function (ev) {
        ev.preventDefault();
      });
    }

    /* ---- The actions on a take or on ghosted words ---- */

    function editTake(t) {
      if (t && t.altId) openInlineAltPopover(t.blockId, t.altId, t.altSpan);
    }

    function flipTake(t) {
      if (t && t.altId) cycleInlineAlt(t.blockId, t.altId, 1);
    }

    function keepTake(t) {
      if (t && t.altId) {
        state.altTarget = { mode: 'inline', blockId: t.blockId, altId: t.altId };
        settleActiveAlt(false);
      }
    }

    // A take's rarer actions (slice 15e: Midnight blue's takes list keeps only the takes).
    function onTake(id, action) {
      el(id).addEventListener('click', function () {
        var t = state.contextTarget;
        runOnTakes(t && t.altId ? { mode: 'inline', blockId: t.blockId, altId: t.altId } : null, action);
      });
    }

    function onGhost(id, action) {
      onChoose(id, function (t) {
        if (t && t.ghostId) {
          state.ghostTarget = { blockId: t.blockId, ghostId: t.ghostId };
          resolveGhostAction(action);
        }
      });
    }

    function bindTokenActions() {
      onChoose('ctxEditAltBtn', editTake);
      onChoose('ctxFlipAltBtn', flipTake);
      onChoose('ctxSettleAltBtn', keepTake);
      onTake('ctxBlindAltBtn', startBlindSettle);
      onTake('ctxStashUnusedBtn', function () { settleActiveAlt(true); });
      onTake('ctxChordAltBtn', function () { linkInlineChords(); });
      onTake('ctxClearBotBtn', clearBotAlternatives);
      onGhost('ctxRestoreGhostBtn', 'restore');
      onGhost('ctxGhostToOverflowBtn', 'overflow');
      onGhost('ctxDeleteGhostBtn', 'delete');
    }

    /* ---- Write_On's actions on plain text ---- */

    /** The takes of the menu's words: the take there, or a new one of the selection, the word or the paragraph. */
    function openTakeFor(t) {
      if (t.altSpan && t.altId) openInlineAltPopover(t.blockId, t.altId, t.altSpan);
      else if (t.selectionInfo) makeInlineAltFromSelection(t.selectionInfo);
      else if (t.wordInfo) makeInlineAltFromSelection(t.wordInfo);
      else openBlockAltPopover(t.blockId);
    }

    function addTake(t) {
      if (t) openTakeFor(t);
    }

    function suggestTake(t) {
      if (!t) return;
      var createdFresh = !(t.altSpan && t.altId) && Boolean(t.selectionInfo || t.wordInfo);
      openTakeFor(t);
      triggerSuggestForCurrentAlt('', { collapsePlaceholderOnEmpty: createdFresh });
    }

    function ghostWords(t) {
      if (!t) return;
      if (t.selectionInfo && t.selectionInfo.multiBlock) {
        state.selectionState = t.selectionInfo;
        ghostSelectionOrActiveBlock();
      } else if (t.selectionInfo && t.selectionInfo.text.trim()) {
        ghostInlineSelection(t.selectionInfo);
      } else if (t.blockId) {
        toggleGhostBlock(t.blockId);
      }
    }

    function sweepWords(t) {
      if (!t) return;
      if (t.selectionInfo && t.selectionInfo.text.trim()) {
        sweepSelectionOrBlockToOverflow(t.selectionInfo);
      } else if (t.blockId) {
        sweepBlockToOverflow(t.blockId);
      }
    }

    function strikeWords(t) {
      if (t) toggleStrike(t.selectionInfo || t.wordInfo);
    }

    function insertMath(t) {
      insertOrWrapMathSelection(t ? t.blockId : state.activeBlockId, t ? (t.selectionInfo || t.wordInfo) : null);
    }

    function bindTextActions() {
      onChoose('ctxAddAltBtn', addTake);
      onChoose('ctxSuggestBtn', suggestTake);
      onChoose('ctxGhostBtn', ghostWords);
      onChoose('ctxOverflowBtn', sweepWords);
      onChoose('ctxStrikeBtn', strikeWords);
      onChoose('ctxInsertMathBtn', insertMath);
    }

    /* ---- Cut, Copy and Paste ---- */

    /** After words leave or join a paragraph from the menu: no selection left. */
    function dropSelection() {
      el('selectionToolbar').classList.add('wo-hidden');
      state.selectionState = null;
    }

    /** The menu's selection or caret, while it is still the place on the page it was; else null. */
    function placeLeft(target, editable) {
      var info = target.selectionInfo;
      var range = info ? info.range : target.caretRange;
      if (!range || !editable.contains(range.startContainer)) return null;
      return !info || range.toString() === info.text ? range : null;
    }

    function endOf(editable) {
      var range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      return range;
    }

    /** How much of the code comes before a place in its block. */
    function codeLengthTo(editable, node, offset) {
      var before = document.createRange();
      before.setStart(editable, 0);
      before.setEnd(node, offset);
      var part = editable.cloneNode(false);
      part.appendChild(before.cloneContents());
      part.appendChild(document.createTextNode('\n')); // the extra line break a code block ends with
      return serializeEditableDom(part).length;
    }

    /** Into code exactly as it was copied, from Ctrl+V or the menu: its lines are not Markdown. Whether the words went in. */
    function pasteInCode(blk, editable, range, clip) {
      var text = lines(clip);
      if (!text || !range) return false;
      var code = serializeEditableDom(editable);
      var start = code.slice(0, codeLengthTo(editable, range.startContainer, range.startOffset)) + text;
      var rest = code.slice(codeLengthTo(editable, range.endContainer, range.endOffset));
      pushUndoSnapshot();
      app.markSessionActivity(blk.id, 'drafted');
      blk.variants[blk.activeVariant] = start + rest;
      renderSingleBlock(blk.id);
      app.placeCaretAt(editable, start.length);
      saveToStorage();
      return true;
    }

    /** At the menu's place in the paragraph, as Ctrl+V does; at its end, a space between, when that place has gone. */
    function pasteInParagraph(blk, target, clip) {
      var editable = app.blockEditable(blk.id);
      if (!editable) return false;
      var range = placeLeft(target, editable);
      if (blk.type === 'code') return pasteInCode(blk, editable, range || endOf(editable), clip);
      var text = app.pastedWords(clipWords(clip));
      var spacer = !range && /\S$/.test(Core.shownVariant(blk)) ? ' ' : '';
      return app.pasteAt(blk.id, editable, range || endOf(editable), spacer + text);
    }

    /** Over the paragraphs the menu was opened on, if they are all still there. */
    function pasteOverSelected(info, clip) {
      var over = app.setMultiBlockSelection(info.startBlockId, info.endBlockId);
      return Boolean(over) && (app.clipUi.pasteAt(null, null, clip) || app.pasteOverBlocks(over, app.pastedWords(clipWords(clip))));
    }

    /** Words cut or copied in the page, as they were written (src/clip-ui.js), if the clipboard still holds them. */
    function pasteKept(blk, target, clip) {
      var caret = app.liveRange();
      var box = blk.type === 'table' ? caret && WordPlaces.placeOf(caret.startContainer) : app.blockEditable(blk.id);
      return Boolean(box) && app.clipUi.pasteAt(box, blk.type === 'table' ? caret : placeLeft(target, box) || endOf(box), clip);
    }

    /** The clipboard's text with the page's line breaks, for Windows' own. */
    function lines(clip) {
      return String(clip).replace(/\r\n?/g, '\n');
    }

    /** A line copied with its line break stays on its line. */
    function clipWords(clip) {
      var text = lines(clip);
      return /\n/.test(text.trim()) ? text : text.replace(/\n+/g, ' ');
    }

    /** The words put where the menu was opened, by the same code as Ctrl+V. Whether they are on the page. */
    function pasteIntoTarget(target, clip) {
      var info = target.selectionInfo;
      if (info && info.multiBlock) return pasteOverSelected(info, clip);
      var blk = findBlock(activeDoc(), target.blockId);
      if (!blk) return false;
      if (pasteKept(blk, target, clip)) return true;
      if (blk.type === 'table') return app.pasteInCell(blk.id, clipWords(clip));
      return pasteInParagraph(blk, target, clip);
    }

    function hasWords(t) { return Boolean(t && t.selectionInfo && t.selectionInfo.text); }

    function copySelection(t) {
      if (hasWords(t)) app.clipUi.copyChosen(t.selectionInfo);
    }

    function cutSelection(t) {
      if (!hasWords(t)) return;
      app.clipUi.cutChosen(t.selectionInfo);
      dropSelection();
    }

    async function pasteClipboard(t) {
      if (!t) return;
      var clip = await readClipboard();
      if (!clip) {
        showToast('Clipboard empty or unavailable — press Ctrl+V');
        return;
      }
      var pasted = pasteIntoTarget(t, clip);
      if (pasted) dropSelection();
      showToast(pasted ? 'Pasted' : 'Nothing pasted: put the caret in a paragraph first');
    }

    function bindClipboard() {
      onChoose('ctxCopyBtn', copySelection);
      onChoose('ctxCutBtn', cutSelection);
      onChoose('ctxPasteBtn', pasteClipboard);
    }

    function bindFullScreen() {
      ['menuFullScreen', 'settingFullScreenBtn'].forEach(function (id) {
        onChoose(id, function () { toggleFullScreen(); });
      });
    }

    /** Every listener of the menu, once at boot. */
    function bind() {
      if (!el('pageView') || !el('contextMenu')) return;
      bindMenu();
      bindTokenActions();
      bindTextActions();
      bindClipboard();
      bindFullScreen();
      bindSpelling();
    }

    return { bind: bind, codeLengthTo: codeLengthTo, open: openContextMenu, pasteInCode: pasteInCode };
  }

  root.WriteOnContextMenuUi = { install: install };
})(globalThis);
