/*
 * Write_On's links and pasting (ADR 0037; stream #188, app-split step 6 part 14): text pasted by
 * Ctrl+V or from the right-click menu, the link box, a click on a link, Link on the words or the
 * caret's place, and a bare address becoming a link as it is typed.
 * A UI part: app.js builds the app context and calls install(app) once, before the right-click menu's.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var GhostPlaces = root.WriteOnGhostPlaces;
  var Ghosts = root.WriteOnGhosts;
  var Links = root.WriteOnLinks;
  var Places = root.WriteOnWordPlaces;
  var Tables = root.WriteOnTables;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var el = app.el;
    var state = app.state;
    var activeDoc = app.activeDoc;
    var blockEditable = app.blockEditable;
    var clearMultiBlockSelection = app.clearMultiBlockSelection;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var expandCaretToWordIfCollapsed = app.expandCaretToWordIfCollapsed;
    var findAtomicTokenInEditable = app.findAtomicTokenInEditable;
    var findBlock = app.findBlock;
    var findBlockIndex = app.findBlockIndex;
    var focusBlock = app.focusBlock;
    var getMultiSelectedBlockRange = app.getMultiSelectedBlockRange;
    var isWholeBlock = app.isWholeBlock;
    var linkElement = app.linkElement;
    var liveRange = app.liveRange;
    var markSessionActivity = app.markSessionActivity;
    var openExternalUrl = app.openExternalUrl;
    var pasteInCode = app.pasteInCode;
    var positionFloatingElement = app.positionFloatingElement;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var renderPageBlocks = app.renderPageBlocks;
    var renderRawVariantIntoElement = app.renderRawVariantIntoElement;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;
    var serializeDomNodes = app.serializeDomNodes;
    var showToast = app.showToast;
    var splitEditableSelectionMarkdown = app.splitEditableSelectionMarkdown;
    var serializeEditableDom = app.serializeEditable;

    /** How many letters and pieces a box shows. */
    function shownIn(box) { return GhostPlaces.counted(box, [box, box.childNodes.length]).at; }

    /** How many some of a paragraph's Markdown does. */
    function shownLength(md) {
      var probe = document.createElement('div');
      renderRawVariantIntoElement(probe, md);
      return shownIn(probe);
    }

    /** Put the caret in the block just before the words `afterMd` shows at its end: in ghosted words there (`inGhost`), or beside them. */
    function caretBeforeTail(blockId, afterMd, inGhost) {
      var editable = blockEditable(blockId);
      if (editable) app.caretUi.returnTo({ blockId: blockId, at: shownIn(editable) - shownLength(afterMd), inside: Boolean(inGhost) });
    }

    /** Ctrl+V: the clipboard's text over the selected paragraphs, or else at the live selection in this one; in code, as it was copied. */
    function pasteText(ev, blockId, editable, clip) {
      var sel = window.getSelection();
      var range = sel && sel.rangeCount && editable.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0) : null;
      var over = getMultiSelectedBlockRange();
      var blk = findBlock(activeDoc(), blockId);
      var done;
      if (over) done = pasteOverBlocks(over, pastedWords(clip));
      else if (blk && blk.type === 'code') done = pasteInCode(blk, editable, range, clip);
      else done = pasteAt(blockId, editable, range, pastedWords(clip));
      if (done) ev.preventDefault();
    }

    /** A caret inside a take, ghosted words, a note, a citation, maths or a picture, moved to just after it: a paste there must not take the piece's place. With `open`, one in ghosted words that can be typed in stays in them. */
    function caretOutsidePiece(editable, range, open) {
      var piece = range.collapsed ? (open ? Places.lockedRound : findAtomicTokenInEditable)(range.startContainer, editable) : null;
      if (!piece) return range;
      var after = document.createRange();
      after.setStartAfter(piece);
      after.collapse(true);
      return caretOutsidePiece(editable, after, open); // a picture may be in ghosted words
    }

    /** The parts a paragraph is cut in for a paste at a range, and whether that is in ghosted words (`inGhost`): where the first letter pasted over is, or the caret. */
    function partsForPaste(editable, range, apart) {
      var at = caretOutsidePiece(editable, range, true);
      var inGhost = Boolean(Places.ghostRound((at.collapsed ? at : GhostPlaces.fromFirst(editable, at)).startContainer));
      return Object.assign(app.breaksUi.withUnseen(app.splitEditable(editable, at, apart, true)), { inGhost: inGhost });
    }

    /** What goes in ghosted words for a paste over `parts` of them: letters, read as typed ones are; the page's own words, as drawn; or those chosen, linked. */
    function nodesForGhost(parts, kind, text) {
      if (kind === 'link') return linkElement({ text: Ghosts.wordsOf(parts.selectedMd), href: Links.normalizeUrl(text) });
      if (kind !== 'written') return document.createTextNode(text);
      var drawn = document.createElement('div');
      app.appendGhostDisplayRuns(drawn, Ghosts.ofWritten(text), true);
      var nodes = document.createDocumentFragment();
      nodes.append.apply(nodes, Array.from(drawn.childNodes));
      return nodes;
    }

    /** Words pasted in ghosted words, one with them, and the caret after them. */
    function pasteInGhost(blk, parts, kind, text) {
      var editable = blockEditable(blk.id);
      app.ghostUi.putIn(editable, parts.range, nodesForGhost(parts, kind, text));
      var place = app.caretUi.placeNow();
      var after = shownIn(editable) - place.at;
      blk.variants[blk.activeVariant] = serializeEditableDom(editable);
      renderSingleBlock(blk.id);
      app.caretUi.returnTo({ blockId: blk.id, at: shownIn(blockEditable(blk.id)) - after, inside: true });
      app.nameFromHeading(blk);
      saveToStorage();
    }

    /**
     * A paste of text at a range (slice M1), from Ctrl+V or the right-click menu: an address over a
     * selection links it; several lines become their own blocks, read as Markdown; one line goes in at
     * the caret and shows its formats at once. Whether the words went in.
     */
    function pasteAt(blockId, editable, range, text) {
      var kind = Links.pasteKind(text, Boolean(range && range.toString().trim()));
      var blk = findBlock(activeDoc(), blockId);
      if (kind === 'none' || !range || !blk) return false;
      pushUndoSnapshot();
      markSessionActivity(blockId, 'drafted');
      var parts = kind === 'link' ? null : partsForPaste(editable, range);
      if (!parts) parts = Places.ghostRound(range.startContainer) ? partsForPaste(editable, range) : splitEditableSelectionMarkdown(editable, range);
      putWords(blk, parts, kind, text);
      return true;
    }

    /** Whether two elements that touch are one run: the same format, the same address. */
    function alike(one, other) {
      if (!one || !other || one.nodeType !== 1 || one.tagName !== other.tagName) return false;
      return /^(?:STRONG|EM|S|CODE|SUP|SUB)$/.test(one.tagName) || (one.tagName === 'A' && one.getAttribute('data-href') === other.getAttribute('data-href'));
    }

    /** What `from` holds, after what `into` holds; a run the two were cut from is one again, and so is one inside it. */
    function joinOnto(into, from) {
      var first = from.firstChild;
      if (alike(into.lastChild, first)) {
        joinOnto(into.lastChild, first);
        first.remove();
      }
      into.append.apply(into, Array.from(from.childNodes));
    }

    /** Markdown that stands side by side as one text, joined as the page shows it: marks that would touch, and be read as others, are written once. */
    function asOne(texts) {
      var line = document.createElement('div');
      texts.forEach(function (md) {
        var part = document.createElement('div');
        renderRawVariantIntoElement(part, md);
        joinOnto(line, part);
      });
      return serializeDomNodes(line, true);
    }

    /**
     * Text put between the parts a paragraph is cut in, as `kind` (Links.pasteKind) says: a paste's, or a
     * drop's (src/drop-ui.js), whose words from the page itself ('written') join the bold or code they touch.
     * The parts of those are each cut to stand on their own (splitEditable's `apart`).
     */
    function putWords(blk, parts, kind, text) {
      if (parts.inGhost && kind !== 'blocks') return void pasteInGhost(blk, parts, kind, text);
      if (kind === 'blocks') return void pasteBlocks(blk, parts, text);
      if (kind === 'link') blk.variants[blk.activeVariant] = textWithNewLink(parts, Links.normalizeUrl(text));
      else blk.variants[blk.activeVariant] = kind === 'written' ? asOne([parts.beforeMd, text, parts.afterMd]) : parts.beforeMd + text + parts.afterMd;
      renderSingleBlock(blk.id);
      caretBeforeTail(blk.id, parts.afterMd);
      if (kind === 'written') mendRound(blk, shownLength(parts.beforeMd));
      app.nameFromHeading(blk);
      saveToStorage();
    }

    /** Ghosted words put in that touch others, at the caret or `from` letters in, where they begin, are one with them. */
    function mendRound(blk, from) {
      var editable = blockEditable(blk.id);
      var place = app.caretUi.placeNow();
      var mended = [{ at: from, inside: false }, place].filter(function (at) { return at && GhostPlaces.mended(editable, GhostPlaces.found(editable, at)); });
      if (!mended.length) return;
      blk.variants[blk.activeVariant] = serializeEditableDom(editable);
      renderSingleBlock(blk.id);
      app.caretUi.returnTo(place);
    }

    /** Pasted text, read as Markdown, or the paragraphs `made` of it (src/clip-ui.js), in place of whole selected ones (`over`, from getMultiSelectedBlockRange). Whether the words went in. */
    function pasteOverBlocks(over, text, made) {
      if (!text.trim()) return false;
      pushUndoSnapshot();
      var doc = activeDoc();
      var pasted = made || Core.parseWorkingMarkdown(text).blocks;
      doc.blocks.splice.apply(doc.blocks, [over.lo, over.blocks.length].concat(pasted));
      clearMultiBlockSelection();
      pasted.forEach(function (b) { markSessionActivity(b.id); });
      markSessionActivity(null, 'drafted');
      renderPageBlocks();
      focusBlock(pasted[pasted.length - 1].id, true);
      app.nameFromHeading(pasted[0]);
      saveToStorage();
      return true;
    }

    /** Pasted text as Markdown: a spreadsheet's rows, or a web page's table, as a pipe table (ADR 0053). */
    function pastedWords(text) {
      return Tables.fromTabbed(text) || text;
    }

    /**
     * The pasted block that joins the words before the caret, taken off the list; a table can't join words, so an empty
     * one stands in and the table follows. The same for code and a rule, where only ghosted words out of sight are before it.
     */
    function pastedLead(pasted, parts, begins) {
      var apart = begins ? /^(?:table|code|hr)$/ : /^table$/;
      return apart.test(pasted[0].type) && parts.beforeMd.trim() ? Core.createBlock('p', ['']) : pasted.shift();
    }

    /** Whether nothing that shows is before the caret. */
    function beginsBlock(parts) {
      return !(parts.kept ? Core.resolveInlineClean(parts.beforeMd, { keepNotes: true, keepMarks: true }) : parts.beforeMd).trim();
    }

    /** The block the words after the caret close: the last one pasted, or a new paragraph after a table (always) or a rule (when there are words). */
    function pastedTail(pasted, blk, afterMd) {
      var last = pasted.length ? pasted[pasted.length - 1] : blk;
      if (last.type !== 'table' && !(last.type === 'hr' && afterMd.trim())) return last;
      pasted.push(Core.createBlock('p', ['']));
      return pasted[pasted.length - 1];
    }

    /** Several pasted lines: the first joins the paragraph at the caret, the rest follow as blocks, and the words after the caret close the last. */
    function pasteBlocks(blk, parts, text) {
      var doc = activeDoc();
      var pasted = Core.parseWorkingMarkdown(text).blocks;
      var join = parts.inGhost ? Ghosts.joined : function (before, after) { return before + after; };
      if (parts.inGhost) Ghosts.pastedBlocks(pasted);
      var begins = beginsBlock(parts);
      var first = pastedLead(pasted, parts, begins);
      var lead = /^\s/.test(text) && /\S$/.test(parts.beforeMd) ? ' ' : '';
      if (begins && blk.type === 'p') blk.type = first.type;
      blk.variants[blk.activeVariant] = join(parts.beforeMd + lead, first.variants[first.activeVariant]);
      var last = pastedTail(pasted, blk, parts.afterMd);
      if (!isWholeBlock(last)) last.variants[last.activeVariant] = join(last.variants[last.activeVariant], parts.afterMd);
      doc.blocks.splice.apply(doc.blocks, [findBlockIndex(doc, blk.id) + 1, 0].concat(pasted));
      renderPageBlocks();
      if (isWholeBlock(last)) focusBlock(blk.id, true);
      else caretBeforeTail(last.id, parts.afterMd, parts.inGhost);
      app.nameFromHeading(blk);
      saveToStorage();
    }

    /** Which of its block's links (an index into Links.find of the raw text) the link on the page is. */
    function linkIndexOf(a) {
      var editable = a.closest('.wo-editable');
      var blk = findBlock(activeDoc(), editable.getAttribute('data-block-id'));
      var label = serializeDomNodes(a);
      var href = a.getAttribute('data-href');
      var same = Array.prototype.filter.call(editable.querySelectorAll('a.wo-link'), function (x) {
        return !x.closest('.wo-alt, .wo-ghost, .wo-note') && x.getAttribute('data-href') === href && serializeDomNodes(x) === label;
      });
      return Links.nth(blk.variants[blk.activeVariant] || '', label, href, same.indexOf(a));
    }

    /** The link the range sits in, or null. */
    function linkAround(range) {
      var node = range.commonAncestorContainer;
      var elNode = node.nodeType === 1 ? node : node.parentElement;
      var a = elNode && elNode.closest ? elNode.closest('a.wo-link') : null;
      return a && !a.closest('.wo-alt, .wo-ghost, .wo-note') ? a : null;
    }

    /** The link box for an existing link, under it. */
    function editLink(a, focusInput) {
      var blockId = a.closest('.wo-editable').getAttribute('data-block-id');
      var target = { blockId: blockId, index: linkIndexOf(a), href: a.getAttribute('data-href') };
      openLinkPopover(target, a.getBoundingClientRect(), focusInput);
    }

    /** A click on a link in the page: Ctrl or Cmd opens it; a plain click shows its box (the caret stays where it was put). */
    function onLinkClick(a, ev) {
      if (ev.ctrlKey || ev.metaKey) {
        closeAllPopoversExcept(null);
        openExternalUrl(Links.safeHref(a.getAttribute('data-href')));
        return;
      }
      editLink(a, false);
    }

    function openLinkPopover(target, rect, focusInput) {
      closeAllPopoversExcept('linkPopover');
      state.linkTarget = target;
      el('linkUrlInput').value = target.href || '';
      el('linkStatus').textContent = '';
      el('linkRemoveBtn').classList.toggle('wo-hidden', target.index == null);
      el('linkOpenBtn').classList.toggle('wo-hidden', !Links.safeHref(target.href));
      el('selectionToolbar').classList.add('wo-hidden');
      el('linkPopover').classList.remove('wo-hidden');
      positionFloatingElement(el('linkPopover'), rect, false);
      if (focusInput) el('linkUrlInput').focus();
    }

    /** The caret's place, when it is in a paragraph: { blockId, range, editable }. */
    function caretInfo() {
      var range = liveRange();
      var node = range ? range.startContainer : null;
      var elNode = node && (node.nodeType === 1 ? node : node.parentElement);
      var editable = elNode && elNode.closest ? elNode.closest('#editorContainer .wo-editable') : null;
      return editable ? { blockId: editable.getAttribute('data-block-id'), range: range.cloneRange(), editable: editable } : null;
    }

    /**
     * Link (slice M1): the selected words, else the word at the caret, else the caret's place, get
     * an address from the link box; on a link's words the box edits that link.
     */
    /** What Link acts on: the selection given, else the toolbar's, else the word at the caret, else the caret. */
    function linkPlace(explicit) {
      var picked = state.selectionState && !state.selectionState.multiBlock ? state.selectionState : null;
      var info = explicit || picked || expandCaretToWordIfCollapsed() || caretInfo();
      return info && info.range && info.editable ? info : null;
    }

    function startLink(explicit) {
      var info = linkPlace(explicit);
      if (!info) {
        showToast('Put the caret in a paragraph to add a link');
        return;
      }
      var a = linkAround(info.range);
      if (a) {
        editLink(a, true);
        return;
      }
      var rect = info.range.getBoundingClientRect ? info.range.getBoundingClientRect() : null;
      var target = { blockId: info.blockId || info.editable.getAttribute('data-block-id'), parts: splitEditableSelectionMarkdown(info.editable, info.range) };
      openLinkPopover(target, rect && rect.width ? rect : info.editable.getBoundingClientRect(), true);
    }

    /** The block's text with the new link in it: the selected words linked, out of any link they were in, or the address itself at the caret. */
    function textWithNewLink(parts, url) {
      if (parts.format) return parts.format.link(url);
      var spacer = !parts.selectedMd && /\S$/.test(parts.beforeMd) ? ' ' : '';
      return parts.beforeMd + spacer + Links.markdown(parts.selectedMd, url) + parts.afterMd;
    }

    /** Put the caret just after the block's nth link on the page. */
    function caretAfterLink(blockId, n) {
      var editable = blockEditable(blockId);
      var a = editable ? editable.querySelectorAll('a.wo-link')[n] : null;
      if (!a) return;
      var outer = a;
      while (outer.parentNode !== editable) outer = outer.parentNode;
      var range = document.createRange();
      range.setStartAfter(outer);
      range.collapse(true);
      editable.focus();
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }

    /** Apply the link box: a new link, or the link's new address. False when the address isn't one. */
    function applyLink() {
      var t = state.linkTarget;
      var blk = t ? findBlock(activeDoc(), t.blockId) : null;
      if (!blk) return false;
      var url = Links.normalizeUrl(el('linkUrlInput').value);
      if (!url) {
        el('linkStatus').textContent = 'Enter a web address, such as https://example.com';
        return false;
      }
      pushUndoSnapshot();
      var raw = blk.variants[blk.activeVariant] || '';
      blk.variants[blk.activeVariant] = t.parts ? textWithNewLink(t.parts, url) : Links.replace(raw, t.index, url);
      var n = t.parts ? Links.find(t.parts.beforeMd).length : t.index;
      closeAllPopoversExcept(null);
      renderSingleBlock(t.blockId);
      caretAfterLink(t.blockId, n);
      saveToStorage();
      return true;
    }

    /** Remove the link the box shows, keeping its words. */
    function removeLink() {
      var t = state.linkTarget;
      var blk = t ? findBlock(activeDoc(), t.blockId) : null;
      if (!blk || t.index == null) return;
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = Links.unlink(blk.variants[blk.activeVariant] || '', t.index);
      closeAllPopoversExcept(null);
      renderSingleBlock(t.blockId);
      saveToStorage();
    }

    /** A caret given as an element and a child offset, as the text node just before it and that node's end. */
    function textPointOf(container, offset) {
      var before = container && container.nodeType === 1 ? container.childNodes[offset - 1] : null;
      if (before && before.nodeType === 3) return { node: before, offset: before.nodeValue.length };
      return { node: container, offset: offset };
    }

    /** Inside a link, code, or an alternative, ghost, note, equation or image: no address is linked there. */
    function insideLinkOrAtom(node, editable) {
      var parent = node.parentElement;
      return Boolean(findAtomicTokenInEditable(node, editable) || (parent && parent.closest('a, code') && editable.contains(parent.closest('a, code'))));
    }

    /** Whether this input was a space, or another blank, typed. */
    function blankWasTyped(ev) {
      return Boolean(ev && ev.inputType === 'insertText' && /\s$/.test(ev.data || ''));
    }

    /** The text point of a selection that is only a caret, or null. */
    function collapsedCaretPoint(sel) {
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
      return textPointOf(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset);
    }

    /**
     * A bare web address becomes a link once the space after it is typed. What was typed is kept
     * as an undo step first, so Ctrl+Z straight after takes back only the link.
     */
    function linkBareAddressAtCaret(editable, block, ev) {
      if (!blankWasTyped(ev)) return false;
      var sel = window.getSelection();
      var at = collapsedCaretPoint(sel);
      if (!at) return false;
      var node = at.node;
      var offset = at.offset;
      if (!node || node.nodeType !== 3 || insideLinkOrAtom(node, editable)) return false;
      var hit = Links.bareBefore(node.nodeValue.slice(0, offset));
      if (!hit) return false;
      block.variants[block.activeVariant] = serializeEditableDom(editable);
      pushUndoSnapshot();
      var address = node.splitText(hit.start);
      var rest = address.splitText(hit.end - hit.start);
      address.parentNode.replaceChild(linkElement({ text: address.nodeValue, href: hit.href }), address);
      var range = document.createRange();
      range.setStart(rest, offset - hit.end);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }

    /** An editable's text paste; the image paste's listener is added first, and takes a picture. */
    function bindPaste(editable, blockId) {
      // Text, when no image took the paste (slice M1).
      editable.addEventListener('paste', function (ev) {
        if (ev.defaultPrevented || !ev.clipboardData || typeof ev.clipboardData.getData !== 'function') return;
        pasteText(ev, blockId, editable, ev.clipboardData.getData('text/plain'));
      });
    }

    /** The link box's own controls (slice M1). */
    function bindLinkBox() {
      el('linkForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        applyLink();
      });
      el('linkCloseBtn').addEventListener('click', function () { closeAllPopoversExcept(null); });
      el('linkRemoveBtn').addEventListener('click', removeLink);
      el('linkOpenBtn').addEventListener('click', function () {
        var t = state.linkTarget;
        closeAllPopoversExcept(null);
        if (t) openExternalUrl(Links.safeHref(t.href));
      });
    }

    return {
      bindLinkBox: bindLinkBox,
      bindPaste: bindPaste,
      caretOutsidePiece: caretOutsidePiece,
      linkBareAddressAtCaret: linkBareAddressAtCaret,
      onLinkClick: onLinkClick,
      pasteAt: pasteAt,
      pasteOverBlocks: pasteOverBlocks,
      partsForPaste: partsForPaste,
      pastedWords: pastedWords,
      putWords: putWords,
      startLink: startLink
    };
  }

  root.WriteOnLinksUi = { install: install };
})(typeof window !== 'undefined' ? window : globalThis);
