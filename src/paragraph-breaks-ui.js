/*
 * Write_On's keys that part and join paragraphs (ADR 0037; stream #188, typing-fixes): Enter, Shift+Enter and
 * Backspace at a paragraph's start, whether they come as keys by name or, as a phone's keyboard may send them,
 * as `beforeinput` alone; the words chosen go with them, and nothing else does; code or a table begun by Enter;
 * several paragraphs deleted from such a keyboard; and, in Write, letters deleted,
 * or typed or pasted over, beside ghosted words, which are out of sight there. What can't be joined
 * without a loss is left as it was, and a message says why. Each key is one step for Undo.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var FormatMarks = root.WriteOnFormatMarks;
  var Formats = root.WriteOnFormats;
  var Ghosts = root.WriteOnGhosts;
  var Places = root.WriteOnWordPlaces;

  var SAYS = {
    takes: 'Not joined: this paragraph has other takes, which would be lost',
    ghosted: 'Not joined: one of the two paragraphs is ghosted',
    code: 'Not joined: code can’t hold this paragraph’s takes, notes, links, pictures or equations',
    below: 'It starts below: this paragraph keeps its other takes'
  };

  /** The keys a `beforeinput` stands for, where no key by name came before it: [key, with Shift]. */
  var KEY_OF = {
    insertParagraph: ['Enter', false],
    insertLineBreak: ['Enter', true],
    deleteContentBackward: ['Backspace', false],
    deleteWordBackward: ['Backspace', false],
    deleteSoftLineBackward: ['Backspace', false]
  };

  function isBreak(node) { return node.tagName === 'BR' && node.classList.contains('wo-br'); }

  /** The place just after each thing a paragraph shows: every letter, and each of the page's own pieces that can't be typed in and line breaks, whole. */
  function placesIn(node, out) {
    Array.from(node.childNodes).forEach(function (child, i) {
      if (child.nodeType === 3) {
        for (var at = 0; at < child.length; at += 1) if (Places.letters(child.data[at])) out.push([child, at + 1]);
      } else if (child.nodeType === 1) {
        if (Places.isLocked(child) || isBreak(child)) out.push([node, i + 1]);
        else placesIn(child, out);
      }
    });
    return out;
  }

  function putCaret(place) { window.getSelection().collapse(place[0], place[1]); }

  function isBlank(block) { return block.variants.length === 1 && !block.ghosted && !Core.shownVariant(block).trim(); }

  function setShown(block, text) { block.variants[block.activeVariant] = text; }

  function install(app) {
    var besideWord = []; // the ghosted words out of sight while a word is composed (unseenPlaces)

    function unseen(selector) { return app.currentViewMode() === 'write' ? selector : null; }

    /** The selection as far as it is in the paragraph, or null when none of it is. */
    function rangeIn(editable) {
      var sel = window.getSelection();
      var range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      if (!range || !range.intersectsNode(editable)) return null;
      if (!editable.contains(range.startContainer)) range.setStart(editable, 0);
      if (!editable.contains(range.endContainer)) range.setEnd(editable, editable.childNodes.length);
      return range;
    }

    /** The range out of any piece an end of it is inside: one reached only in part stays, and a caret in one goes after it. */
    function pastPieces(editable, range) {
      var out = range.cloneRange();
      var starts = Places.lockedRound(range.startContainer, editable);
      var ends = Places.lockedRound(range.endContainer, editable);
      if (ends) out.setEndBefore(ends);
      if (starts) out.setStartAfter(starts);
      return out;
    }

    /** Copies of the ghosted words in a range, when they are out of sight. */
    function unseenIn(range) {
      var hidden = unseen('.wo-ghost');
      return hidden ? Array.from(range.cloneContents().querySelectorAll(hidden)) : [];
    }

    /**
     * What a range covers leaves the page, and, in Write, the ghosted words in it stay, as nobody saw them
     * chosen. The place it leaves, after any that stay.
     */
    function takeOut(editable, range) {
      var cut = pastPieces(editable, range);
      if (!cut.collapsed) cut = Places.takenBy(editable, cut, true);
      var stay = unseenIn(cut);
      cut.deleteContents();
      stay.forEach(function (ghost) {
        cut.insertNode(ghost);
        cut.collapse(false);
      });
      return cut;
    }

    /* ---- Enter ---- */

    /** The paragraph parted where the caret is, the words chosen gone: the Markdown each part is left with. */
    function partedAt(editable, range) {
      var inGhost = Boolean(Places.ghostRound(range.startContainer));
      var after = takeOut(editable, range);
      after.setEnd(editable, editable.childNodes.length);
      var rest = document.createElement('div');
      rest.appendChild(after.extractContents());
      var tail = app.serializeEditable(rest);
      if (app.serializeDomNodes(editable, true).trim()) return { head: app.serializeEditable(editable), tail: tail, inGhost: inGhost };
      // Nothing left before it: a quotation's own marks go with its words.
      return { head: '', tail: tail.trim() ? app.hiddenQuoteMark(editable) + app.withQuoteClosing(editable, tail) : tail, inGhost: inGhost };
    }

    /** The page drawn, and the caret at the start of a block: in the ghosted words it begins with, when the caret was in them. */
    function drawnAt(blockId, inGhost) {
      app.renderPageBlocks();
      app.focusBlock(blockId, false);
      if (inGhost) app.caretUi.returnTo({ blockId: blockId, at: 0, inside: true });
      app.scheduleSave();
    }

    /** Enter in an empty item: back a level, or, at the top, the list ends. */
    function leaveItem(blocks, idx) {
      if (!Formats.indent(blocks, idx, -1)) Formats.retype(blocks[idx], 'p');
      Formats.settleStarts(blocks);
      drawnAt(blocks[idx].id);
    }

    function part(editable, block, idx) {
      var blocks = app.activeDoc().blocks;
      var range = rangeIn(editable);
      var atCaret = Boolean(range) && range.collapsed; // before the words go, which leaves any range a caret
      app.pushUndoSnapshot();
      var parts = range ? partedAt(editable, range) : { head: Core.shownVariant(block), tail: '' };
      setShown(block, parts.head);
      if (Formats.isItem(block) && atCaret && !parts.head.trim() && !parts.tail) return void leaveItem(blocks, idx);
      var made = Core.createBlock(Formats.isItem(block) ? block.type : 'p', [parts.tail]);
      if (Formats.isItem(block) && block.indent) made.indent = block.indent;
      blocks.splice(idx + 1, 0, made);
      app.nameFromHeading(block);
      drawnAt(made.id, parts.inGhost);
    }

    /** Shift+Enter in a paragraph or a quotation: a line break in place of the words chosen. */
    function breakLine(editable, block) {
      var range = rangeIn(editable);
      if (!range || !/^(p|quote)$/.test(block.type)) return;
      var at = takeOut(editable, range);
      putCaret([at.startContainer, at.startOffset]);
      app.insertHardBreak(editable);
    }

    /**
     * Enter in a code block: a new line in place of what is chosen. On an empty last line (Enter twice at
     * the end), the line goes and a paragraph follows the code. Shift+Enter is always a new line.
     */
    function codeEnter(editable, block, idx, shift) {
      var text = app.codeText(editable);
      var range = rangeIn(editable);
      var from = range ? app.codeLengthTo(editable, range.startContainer, range.startOffset) : text.length;
      var to = range ? app.codeLengthTo(editable, range.endContainer, range.endOffset) : text.length;
      app.pushUndoSnapshot();
      if (!shift && from === to && from >= text.length && /\n$/.test(text)) {
        setShown(block, text.slice(0, -1));
        var para = Core.createBlock('p', ['']);
        app.activeDoc().blocks.splice(idx + 1, 0, para);
        return void drawnAt(para.id);
      }
      setShown(block, text.slice(0, from) + '\n' + text.slice(to));
      app.renderCodeInto(editable, Core.shownVariant(block));
      app.placeCaretAt(editable, from + 1);
      app.scheduleSave();
    }

    /**
     * The block for what the paragraph's typed line begins, code or a table: the paragraph itself, or, when it
     * has other takes, which are words and neither, a new one below it, the line gone from the take that shows.
     */
    function roomFor(block) {
      if (block.variants.length === 1) return block;
      var blocks = app.activeDoc().blocks;
      var made = Core.createBlock('p', ['']);
      setShown(block, '');
      blocks.splice(blocks.indexOf(block) + 1, 0, made);
      app.showToast(SAYS.below);
      return made;
    }

    /** "```" (and a language) then Enter: an empty code block. */
    function startCode(block, lang) {
      app.pushUndoSnapshot();
      var code = Formats.retype(roomFor(block), 'code');
      if (lang) code.lang = lang;
      setShown(code, '');
      drawnAt(code.id);
    }

    /** What the paragraph's words begin, at Enter: code, a table, or the paragraph waiting under a new draft's title. Whether they did. */
    function begins(editable, block, idx) {
      var doc = app.activeDoc();
      if (!window.getSelection().isCollapsed) return false;
      var text = block.type === 'p' ? app.serializeEditable(editable) : '';
      var code = Formats.codeTrigger(text);
      if (code) startCode(block, code.lang);
      if (code || app.tableUi.startFromTyped(block, text, roomFor)) return true;
      if (!app.titleLeadsToEmptyParagraph(doc, idx) || !app.isCaretAtEnd(editable)) return false;
      app.focusBlock(doc.blocks[1].id, false);
      return true;
    }

    function enter(editable, block, idx, shift) {
      if (block.type === 'code') codeEnter(editable, block, idx, shift);
      else if (shift) breakLine(editable, block);
      else if (!begins(editable, block, idx)) part(editable, block, idx);
      return true;
    }

    /* ---- Backspace at a paragraph's start ---- */

    /** The nearest paragraph above that shows, or null: in Write, ghosted ones don't. */
    function shownAbove(blocks, idx) {
      return blocks.slice(0, idx).reverse().find(function (b) { return !(b.ghosted && unseen(true)); }) || null;
    }

    /** Whether the empty paragraph above gives this one its place. */
    function givesPlace(above) { return above.type !== 'code' && isBlank(above); }

    /** Why a paragraph can't join the one above it without a loss; '' when it can. */
    function refusal(editable, block, above) {
      if (isBlank(block) || givesPlace(above)) return '';
      if (block.variants.length > 1) return SAYS.takes;
      if (Boolean(block.ghosted) !== Boolean(above.ghosted)) return SAYS.ghosted;
      return above.type === 'code' && Places.holdsPieces(inside(editable)) ? SAYS.code : '';
    }

    function inside(editable) {
      var all = document.createRange();
      all.selectNodeContents(editable);
      return all;
    }

    /** The empty paragraph above takes over this one's words, all its takes with them. */
    function moveUp(editable, block, above) {
      Object.assign(above, { variants: block.variants, activeVariant: block.activeVariant, ghosted: block.ghosted });
      app.renderPageBlocks();
      app.focusBlock(above.id, false);
      app.nameFromHeading(above);
      app.scheduleSave();
    }

    /** An empty paragraph goes. */
    function dropBlank(editable, block, above) {
      app.renderPageBlocks();
      app.focusBlock(above.id, true);
      app.scheduleSave();
    }

    /** The words that show, after the last of the code. */
    function joinCode(editable, block, above) {
      var code = Core.shownVariant(above);
      setShown(above, code + app.codeText(editable));
      app.renderPageBlocks();
      app.placeCaretAt(app.blockEditable(above.id), code.length);
      app.scheduleSave();
    }

    /** The words after those above, inside a quotation's marks as words typed there are, and the caret between the two: in ghosted words, if it was in them. */
    function joinWords(editable, block, above) {
      var words = app.serializeEditable(editable);
      var shown = placesIn(app.blockEditable(above.id), []).length;
      var inGhost = Boolean(Places.ghostRound(window.getSelection().focusNode));
      var quote = above.type === 'quote' ? Formats.quoteMarks(Core.shownVariant(above)) : null;
      var before = quote ? quote.open + quote.words + quote.tail : Core.shownVariant(above);
      var after = (/^(p|quote)$/.test(above.type) ? words : Places.onOneLine(words)) + (quote ? quote.close : '');
      var one = Ghosts.joined(before, after); // ghosted words on both sides are one again, as before Enter parted them
      app.renderPageBlocks();
      app.putWords(above, one === before + after ? { beforeMd: before, afterMd: after } : { beforeMd: one, afterMd: '' }, 'written', '');
      var place = placesIn(app.blockEditable(above.id), [])[shown - 1];
      if (place) app.caretUi.returnTo({ blockId: above.id, at: shown, inside: inGhost });
      else app.focusBlock(above.id, shown > 0); // marks left open above, closed by the words joined: the end
    }

    function wayToJoin(block, above) {
      if (isBlank(block)) return dropBlank;
      if (givesPlace(above)) return moveUp;
      return above.type === 'code' ? joinCode : joinWords;
    }

    /** Backspace at a paragraph's start: joined to the one above, or, if that would lose something, not. Whether there is one to join. */
    function join(editable, block, idx) {
      var blocks = app.activeDoc().blocks;
      var above = shownAbove(blocks, idx);
      if (!above || app.isWholeBlock(above)) return false;
      var why = refusal(editable, block, above);
      if (why) {
        app.showToast(why);
        return true;
      }
      app.pushUndoSnapshot();
      blocks.splice(idx, 1);
      wayToJoin(block, above)(editable, block, above);
      return true;
    }

    function backspace(editable, block, idx) {
      if (!app.isCaretAtStart(editable)) return false;
      if (Formats.isItem(block) && Formats.levelOf(block) > 0) {
        app.indentListItem(editable, idx, -1);
        return true;
      }
      if (block.type === 'p') return join(editable, block, idx);
      app.pushUndoSnapshot();
      var wasCode = block.type === 'code';
      Formats.retype(block, 'p');
      if (wasCode) block.variants = block.variants.map(FormatMarks.literal); // the marks that showed still do
      Formats.settleStarts(app.activeDoc().blocks);
      drawnAt(block.id);
      return true;
    }

    /* ---- The two roads a key comes by ---- */

    function pressed(editable, key, shift) {
      var blocks = app.activeDoc().blocks;
      var block = app.findBlock(app.activeDoc(), editable.getAttribute('data-block-id'));
      if (!block) return false;
      return (key === 'Enter' ? enter : backspace)(editable, block, blocks.indexOf(block), shift);
    }

    /** A key by name: Enter, Shift+Enter or Backspace. Whether it was one of these, and is done. */
    function onKey(ev, editable) {
      var enters = ev.key === 'Enter' && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
      if ((!enters && ev.key !== 'Backspace') || !pressed(editable, ev.key, ev.shiftKey)) return false;
      ev.preventDefault();
      return true;
    }

    /** The same from a keyboard that names no key, as a phone's may not. */
    function onInputAhead(ev, editable) {
      var key = ev.cancelable && !ev.isComposing ? KEY_OF[ev.inputType] : null;
      if (!key || !pressed(editable, key[0], key[1])) return false;
      ev.preventDefault();
      return true;
    }

    /** The page's own change told of as the browser tells of its own. */
    function told(editable, inputType, data) {
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: inputType, data: data }));
    }

    /** What the browser is about to put in place of the words chosen: letters typed, or a correction; null for none. */
    function lettersOf(ev) {
      if (ev.inputType === 'insertText') return ev.data;
      return ev.inputType === 'insertReplacementText' && ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : null;
    }

    /** The range a change is about to be made over, or null when it is none of ours: a deletion, or `letters` in place of words. */
    function changedRange(ev, letters) {
      var over = (/^delete/.test(ev.inputType) || letters) && ev.getTargetRanges ? ev.getTargetRanges()[0] : null;
      var range = over && Places.rangeOf(over.startContainer, over.startOffset, over.endContainer, over.endOffset);
      return !range || (letters && range.collapsed) ? null : range;
    }

    function putLetters(at, letters) {
      var node = document.createTextNode(letters);
      at.insertNode(node);
      putCaret([node, node.length]);
    }

    /**
     * Letters about to be deleted, or typed over, in Write, in a paragraph with ghosted words: the browser drops
     * a ghost it passes, unseen, so only what shows is taken out here, and what is typed put in its place.
     */
    function changeSeen(ev, editable) {
      var hidden = unseen('.wo-ghost');
      if (!hidden || !ev.cancelable || !editable.querySelector(hidden)) return;
      var letters = lettersOf(ev);
      var over = changedRange(ev, letters);
      if (!over) return;
      ev.preventDefault();
      var at = takeOut(editable, over);
      if (letters) putLetters(at, letters);
      else putCaret([at.startContainer, at.startOffset]);
      told(editable, ev.inputType, letters);
    }

    /** The same for a word an input method is about to compose over what is chosen: only what shows goes, before it does. */
    function composeSeen(editable, blockId) {
      takeOutSeen(editable, blockId);
      besideWord = unseenPlaces(editable);
    }

    function takeOutSeen(editable, blockId) {
      var hidden = unseen('.wo-ghost');
      var range = hidden && editable.querySelector(hidden) ? rangeIn(editable) : null;
      if (!range || range.collapsed) return;
      app.caretUi.beforeTyping(blockId);
      var at = takeOut(editable, range);
      putCaret([at.startContainer, at.startOffset]);
      told(editable, 'deleteContentBackward', null);
    }

    /** The ghosted words out of sight in a paragraph, and the spaces beside them, each with where it stands. */
    function unseenPlaces(editable) {
      var hidden = unseen('.wo-ghost, .wo-ghost-gap');
      return Array.from(hidden ? editable.querySelectorAll(hidden) : []).map(function (node) {
        return { node: node, parent: node.parentNode, next: node.nextSibling };
      });
    }

    /** One the browser took goes back before what it stood before, or, with that gone too, after the caret. */
    function putBack(editable, was) {
      var stands = editable.contains(was.parent) && (!was.next || was.next.parentNode === was.parent);
      if (stands) return void was.parent.insertBefore(was.node, was.next);
      var range = rangeIn(editable) || inside(editable);
      range.collapse(false);
      range.insertNode(was.node);
    }

    /**
     * The word is done. Deleted while it was composed, the browser takes the ghosted words just after it too, out of
     * sight, and can't be kept from it: nobody chose them, so they are put back.
     */
    function composedSeen(editable) {
      var taken = besideWord.filter(function (was) { return !editable.contains(was.node); });
      besideWord = [];
      if (!taken.length) return;
      taken.reverse().forEach(function (was) { putBack(editable, was); }); // the last first: each may stand before the next
      told(editable, 'deleteContentBackward', null);
    }

    /**
     * The parts a paragraph is cut in for a paste (app.splitEditable's), the ghosted words out of sight in what is
     * pasted over kept after the words before it: `kept` says there are some.
     */
    function withUnseen(parts) {
      var stay = unseenIn(parts.range);
      if (!stay.length) return parts;
      var ghosts = document.createElement('div');
      ghosts.append.apply(ghosts, stay);
      var shown = parts.asShown();
      return { beforeMd: shown.beforeMd + app.serializeDomNodes(ghosts), afterMd: shown.afterMd, kept: true };
    }

    /** Several paragraphs chosen, and a deletion from a keyboard that names no key: they go, as by the key. Whether they did. */
    function deleteSeveral(ev) {
      if (!app.state.multiBlockSelection || !/^delete(?!By)/.test(ev.inputType)) return false;
      ev.preventDefault();
      return app.deleteMultiSelectedBlocks();
    }

    return {
      changedRange: changedRange,
      changeSeen: changeSeen,
      composeSeen: composeSeen,
      composedSeen: composedSeen,
      deleteSeveral: deleteSeveral,
      lettersOf: lettersOf,
      onInputAhead: onInputAhead,
      onKey: onKey,
      pastPieces: pastPieces,
      roomFor: roomFor,
      takeOut: takeOut,
      told: told,
      withUnseen: withUnseen
    };
  }

  root.WriteOnParagraphBreaksUi = { install: install };
})(globalThis);
