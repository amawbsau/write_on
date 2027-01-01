/*
 * Write_On's drops of words (ADR 0037; stream #188, drop-words). Left to itself the browser puts the HTML it
 * was given into the paragraph. Here words dragged in from elsewhere go in as a paste of them does, where they
 * are dropped; words dragged from within the page move, with every take, note, link and picture they hold, or
 * are copied with the key that copies; and a drop is one undo step. A place to write is a paragraph, a code
 * block or a table's cell. Dropped in a text field, words go in as the browser puts them, but leave the page by
 * this code: the title holds only words, so it is given none that hold more. A file, and an Overflow card, are
 * taken by their own listeners; a finished draft refuses a drop before this hears of it (src/finish-ui.js).
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Drops = root.WriteOnDrops;
  var Links = root.WriteOnLinks;
  var Places = root.WriteOnWordPlaces;

  var isCell = Places.isCell;
  var isCode = Places.isCode;
  var isField = Places.isField;
  var letters = Places.letters;
  var onOneLine = Places.onOneLine;
  var placeOf = Places.placeOf;
  var rangeOf = Places.rangeOf;
  var shownBeside = Places.shownBeside;
  var takenBy = Places.takenBy;
  var typeInField = Places.typeInField;

  function joined(before, after) { return before + after; }

  /** The place on the page under the pointer, inside `box`: its end when the pointer is beside the words. */
  function caretUnder(ev, box) {
    var at = null;
    if (document.caretPositionFromPoint) {
      var position = document.caretPositionFromPoint(ev.clientX, ev.clientY);
      at = position && [position.offsetNode, position.offset];
    } else if (document.caretRangeFromPoint) {
      var range = document.caretRangeFromPoint(ev.clientX, ev.clientY);
      at = range && [range.startContainer, range.startOffset];
    }
    if (!at || !box.contains(at[0])) at = [box, box.childNodes.length];
    return rangeOf(at[0], at[1], at[0], at[1]);
  }

  /** Whether this drop copies: as the browser says, or, where it doesn't, by the key that copies. */
  function copies(ev) {
    var effect = ev.dataTransfer.dropEffect;
    if (effect === 'copy' || effect === 'move') return effect === 'copy';
    return Boolean(ev.ctrlKey || ev.altKey);
  }

  /** Whether the drop is a file's: a picture's is taken by its own listener. */
  function holdsFiles(data) {
    return Boolean(data.files && data.files.length) || Array.prototype.indexOf.call(data.types || [], 'Files') !== -1;
  }

  /** Words given by another page or app; null when there are none. A link dragged as one keeps its words and its address. */
  function fromElsewhere(data) {
    var url = Links.normalizeUrl(String(data.getData('text/uri-list') || '').split(/\r?\n/)[0]);
    var words = url ? Places.wordsInHtml(data.getData('text/html') || '') : Drops.trimmedLines(data.getData('text/plain') || '');
    if (url && !Links.looksLikeUrl(words || url)) return { words: Links.markdown(words, url), plain: url, shown: words, whole: true, written: true };
    words = url || words;
    return words ? { words: words, plain: words, shown: words, whole: true, written: false } : null;
  }

  function install(app) {
    var state = app.state;

    /** The words being dragged from within the page, or null: { box, range, text } or { field, start, end, text }, and `clip`, what the browser gave the drag. */
    var dragged = null;
    var leaving = false; // while they leave their place as part of a drop

    function blockOf(box) { return app.findBlock(app.activeDoc(), app.blockIdOf(box)); }

    /* ---- What is dragged ---- */

    function fieldWords(field) {
      if (!isField(field) || !(field.selectionEnd > field.selectionStart)) return null;
      return { field: field, start: field.selectionStart, end: field.selectionEnd, text: field.value.slice(field.selectionStart, field.selectionEnd) };
    }

    function pageWords(target) {
      var range = app.liveRange();
      var box = range && !range.collapsed ? placeOf(range.commonAncestorContainer) : null;
      if (!box || !range.intersectsNode(target)) return null;
      return { box: box, range: range.cloneRange(), text: range.toString() };
    }

    /** Another app is given what shows of the words, as Copy gives it (ADR 0089), and no notes to develop (ADR 0097). */
    function giveShown(ev) {
      if (!ev.dataTransfer || !dragged.box || isCell(dragged.box) || isCode(dragged.box)) return;
      var given = Places.givenWords(dragged.clip, app.serializeDomNodes(dragged.range.cloneContents()));
      if (given === dragged.clip && !Places.holdsMoreThanShows(takenBy(dragged.box, dragged.range))) return;
      ev.dataTransfer.setData('text/html', Places.shownHtml(dragged.box, dragged.range));
      if (given === dragged.clip) return;
      ev.dataTransfer.setData('text/plain', given);
      dragged.clip = given;
    }

    function onDragStart(ev) {
      dragged = null;
      leaving = false;
      state.pointerMouseIsDown = false; // the browser says nothing of the mouse until the drop, nor of its release
      if (ev.defaultPrevented || state.draggedOverflowId) return;
      dragged = fieldWords(ev.target) || pageWords(ev.target);
      if (!dragged) return;
      dragged.clip = ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : '';
      giveShown(ev);
    }

    function onDragEnd() {
      dragged = null;
      leaving = false;
    }

    /** The page's own words this drop is of; null when it is of anything else, a drag from elsewhere included. */
    function wordsOf(ev) {
      var clip = ev.dataTransfer.getData('text/plain');
      return dragged && (!dragged.clip || dragged.clip === clip) ? dragged : null;
    }

    /** Whether the words are still on the page as they were picked up. */
    function stillThere(from) {
      if (from.field) return from.field.isConnected && from.field.value.slice(from.start, from.end) === from.text;
      return from.box.isConnected && from.range.toString() === from.text;
    }

    /* ---- What leaves a place, and what it leaves: { words, plain, whole, leave } ---- */

    function setBlock(blk, text) {
      blk.variants[blk.activeVariant] = text;
      app.renderSingleBlock(blk.id);
      app.markSessionActivity(blk.id, 'drafted');
      app.nameFromHeading(blk);
    }

    /** Words of a paragraph, as the draft writes them; in a code block as they show, unless that would lose a take, a note, a link. */
    function paragraphCut(from) {
      var range = takenBy(from.box, from.range);
      var beside = shownBeside(from.box, range);
      var parts = app.splitEditable(from.box, range, true);
      var blk = blockOf(from.box);
      return {
        words: parts.selectedMd,
        plain: Places.holdsPieces(range) ? parts.selectedMd : letters(Drops.trimmedLines(from.clip || from.text)),
        shown: letters(range.toString()) || '.',
        whole: Drops.wholeWords(beside.before, letters(from.text), beside.after),
        written: true,
        leave: function () { setBlock(blk, Core.closeGap(parts.beforeMd, parts.afterMd)); }
      };
    }

    function textCut(text, start, end, written, leave) {
      var words = text.slice(start, end);
      return { words: words, plain: words, shown: words, whole: Drops.wholeWords(text.slice(0, start), words, text.slice(end)), written: written, leave: leave };
    }

    function codeCut(from) {
      var blk = blockOf(from.box);
      var at = linesAt(from.box, from.range);
      return textCut(at.text, at.start, at.end, false, function () { setBlock(blk, at.text.slice(0, at.start) + at.text.slice(at.end)); });
    }

    function cellCut(from) {
      var at = linesAt(from.box, from.range);
      return textCut(at.text, at.start, at.end, true, function () { at.put(Core.closeGap(at.text.slice(0, at.start), at.text.slice(at.end))); });
    }

    /** Text out of a field, by the browser's own editing where it can: the field's Undo then gives it back. */
    function takeFrom(from) {
      var field = from.field;
      var left = Drops.closed(field.value.slice(0, from.start), field.value.slice(from.end));
      field.focus();
      field.setSelectionRange(0, field.value.length);
      typeInField(field, left);
    }

    function fieldCut(from) {
      var field = from.field;
      var cut = textCut(field.value, from.start, from.end, false, function () {
        if (!field.readOnly && !field.disabled) takeFrom(from);
      });
      return Object.assign(cut, { isField: true });
    }

    function cutOf(from) {
      if (from.field) return fieldCut(from);
      if (isCell(from.box)) return cellCut(from);
      return isCode(from.box) ? codeCut(from) : paragraphCut(from);
    }

    /* ---- Where they go ---- */

    /** A code block or a cell as one text, where the range is in it, and how to store it again (with the caret `caret` letters in). */
    function linesAt(box, range) {
      if (isCell(box)) {
        var cell = app.cellAt(box);
        var before = shownBeside(box, range).before;
        var start = Drops.placeIn(cell.text, box.textContent, before.length);
        return { text: cell.text, start: start, end: start + range.toString().length, put: cell.put, line: true };
      }
      var blk = blockOf(box);
      return {
        text: app.serializeEditable(box),
        start: app.codeLengthTo(box, range.startContainer, range.startOffset),
        end: app.codeLengthTo(box, range.endContainer, range.endOffset),
        put: function (text, caret) {
          setBlock(blk, text);
          app.placeCaretAt(app.blockEditable(blk.id), caret);
        }
      };
    }

    /** The words into a code block, as plain text, or into a cell, on one line. */
    function putInLines(at, cut) {
      var words = at.line ? Drops.oneLine(cut.words) : cut.plain;
      var around = at.line && cut.whole ? Drops.spaces(at.before, cut.shown, at.after) : ['', ''];
      var start = at.before + around[0] + words;
      at.put(start + around[1] + at.after, start.length);
    }

    /** The words into a paragraph, between the parts it is cut in: the page's own as they are written, others read as a paste is. */
    function putInParagraph(at, cut) {
      var around = cut.whole ? Drops.spaces(at.shown.before, cut.shown, at.shown.after) : ['', ''];
      var parts = { beforeMd: at.before + around[0], afterMd: around[1] + at.after };
      var words = cut.written ? cut.words : app.pastedWords(cut.words);
      if (cut.written && !/^(p|quote)$/.test(at.blk.type)) words = onOneLine(words);
      app.markSessionActivity(at.blk.id, 'drafted');
      app.putWords(at.blk, parts, cut.written ? 'written' : Links.pasteKind(words, false), words);
    }

    /** The place words from elsewhere go: what is before it there, what is after it, and how they are put in. */
    function placeFor(box, range) {
      if (isCell(box) || isCode(box)) {
        var at = linesAt(box, range);
        return Object.assign(at, { before: at.text.slice(0, at.start), after: at.text.slice(at.start), take: putInLines });
      }
      var caret = app.caretOutsidePiece(box, range);
      var parts = app.splitEditable(box, caret, true);
      return { blk: blockOf(box), before: parts.beforeMd, after: parts.afterMd, shown: shownBeside(box, caret), take: putInParagraph };
    }

    /** The words' own code or cell as it is without them, cut where they are dropped. */
    function placeInLines(from, caret) {
      var at = linesAt(from.box, from.range);
      var to = linesAt(from.box, caret).start;
      var back = to < at.start;
      var cut = back ? [at.text.slice(0, to), at.text.slice(to, at.start), at.text.slice(at.end)] : [at.text.slice(0, at.start), at.text.slice(at.end, to), at.text.slice(to)];
      return Object.assign(at, Drops.moved(cut[0], cut[1], cut[2], back, at.line ? Core.closeGap : joined), { take: putInLines });
    }

    /** The words' own paragraph as it is without them, cut where they are dropped. */
    function placeInParagraph(from, range, caret) {
      var back = range.comparePoint(caret.startContainer, caret.startOffset) < 0;
      var words = app.splitEditable(from.box, range, true);
      var between = app.splitEditable(from.box, back
        ? rangeOf(caret.startContainer, caret.startOffset, range.startContainer, range.startOffset)
        : rangeOf(range.endContainer, range.endOffset, caret.startContainer, caret.startOffset), true);
      var cut = Drops.moved(back ? between.beforeMd : words.beforeMd, between.selectedMd, back ? words.afterMd : between.afterMd, back, Core.closeGap);
      return Object.assign({ blk: blockOf(from.box), shown: shownBeside(from.box, caret), take: putInParagraph }, cut);
    }

    /** Words moved within the paragraph, code or cell they are in; dropped on themselves, they stay. */
    function moveWithin(from, caret) {
      var inLines = isCell(from.box) || isCode(from.box);
      var range = inLines ? from.range : takenBy(from.box, from.range);
      var to = inLines ? caret : app.caretOutsidePiece(from.box, caret);
      if (range.comparePoint(to.startContainer, to.startOffset) === 0) return;
      var cut = cutOf(from);
      app.pushUndoSnapshot();
      var at = inLines ? placeInLines(from, to) : placeInParagraph(from, range, to);
      at.take(at, cut);
    }

    /** Words brought to a place: out of the one they came from, unless they are copied, and in where they are dropped, as one undo step. */
    function bring(cut, moving, ev, box) {
      var place = null;
      if (!cut.words) return;
      app.pushUndoSnapshot();
      leaving = moving;
      // A field tells the app of its change as it is made, which may draw the page again.
      if (!cut.isField) place = placeFor(box, caretUnder(ev, box));
      if (moving) cut.leave();
      if (!place) place = placeFor(box, caretUnder(ev, box));
      place.take(place, cut);
      leaving = false;
    }

    function dropFromElsewhere(ev, box) {
      var cut = fromElsewhere(ev.dataTransfer);
      if (!cut) return; // HTML alone: the browser puts it in, and src/inline-read-ui.js reads it back
      ev.preventDefault();
      app.clearMultiBlockSelection();
      bring(cut, false, ev, box);
      app.saveToStorage();
    }

    function dropFromPage(ev, box, from) {
      var moving = !copies(ev);
      ev.preventDefault();
      dragged = null;
      if (!stillThere(from) || !from.text) return;
      if (moving && from.box === box) moveWithin(from, caretUnder(ev, box));
      else bring(cutOf(from), moving, ev, box);
      app.saveToStorage();
    }

    function onDrop(ev) {
      var box = placeOf(ev.target);
      if (ev.defaultPrevented || !ev.dataTransfer || !box || holdsFiles(ev.dataTransfer)) return;
      var from = wordsOf(ev);
      if (from) dropFromPage(ev, box, from);
      else dropFromElsewhere(ev, box);
    }

    /* ---- Into a text field: the browser puts the words in, once they have left the page ---- */

    /** Why a field can't be given the words moved to it, which would lose some of them there; '' when it can. */
    function refusal(from, field) {
      if (Places.takesMarkdown(field)) return '';
      if (!isCell(from.box) && !isCode(from.box) && Places.holdsPieces(takenBy(from.box, from.range))) {
        return 'Not moved: that field holds only words, and these have a take, a note, a link or a picture';
      }
      var room = field.maxLength >= 0 ? field.maxLength - field.value.length : Infinity;
      return !/^(textarea|text|search|url)$/.test(field.type) || from.text.length + 1 > room ? 'Not moved: that field has no room for these words' : '';
    }

    /** The page's words are about to go in a field: not when it would lose any. */
    function onFieldDrop(ev) {
      if (!isField(ev.target) || !ev.dataTransfer) return;
      var from = wordsOf(ev);
      dragged = from && from.box && stillThere(from) ? from : null;
      if (!dragged || copies(ev) || app.finishUi.holds()) return;
      var why = refusal(dragged, ev.target);
      if (!why) return;
      ev.preventDefault();
      app.showToast(why);
    }

    /** The browser is about to take the words out of the page: the page does it, whole pieces and spaces kept right, as one undo step. */
    function onLeave(ev) {
      if (ev.inputType !== 'deleteByDrag' || !dragged || !dragged.box || app.finishUi.holds()) return;
      ev.preventDefault();
      ev.stopPropagation();
      app.pushUndoSnapshot();
      dragged.cut = cutOf(dragged);
      dragged.cut.leave();
      leaving = true;
      app.saveToStorage();
    }

    /** The browser is about to put the page's words in a field: apart from the words there, and in an Overflow field as they are written. */
    function onArrive(ev) {
      if (ev.inputType !== 'insertFromDrop' || !dragged || !dragged.box || !isField(ev.target)) return;
      var field = ev.target;
      var cut = dragged.cut || cutOf(dragged);
      var words = Places.takesMarkdown(field) ? cut.words : ev.data;
      if (!words) return;
      ev.preventDefault();
      var around = cut.whole ? Drops.spaces(field.value.slice(0, field.selectionStart), cut.shown, field.value.slice(field.selectionEnd)) : ['', ''];
      typeInField(field, around[0] + words + around[1]);
    }

    function bind() {
      var page = app.el('editorContainer');
      document.addEventListener('dragstart', onDragStart);
      document.addEventListener('dragend', onDragEnd, true);
      page.addEventListener('drop', onDrop);
      page.addEventListener('beforeinput', onLeave, true);
      document.addEventListener('drop', onFieldDrop);
      document.addEventListener('beforeinput', onArrive, true);
    }

    return {
      bind: bind,
      /** Whether a field's words are changing as part of a drop, whose undo step has them (src/overflow-ui.js). */
      moving: function () { return leaving; }
    };
  }

  root.WriteOnDropUi = { install: install };
})(globalThis);
