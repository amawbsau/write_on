/*
 * Write_On's Cut, Copy and Paste (ADR 0037, ADR 0089; stream #188, cut-keeps). The clipboard is given the
 * words that show and nothing else; what they hold beside those (takes, notes, links, ghosted words) stays in
 * this page's memory, in `kept`, and a paste in the page has it while the clipboard still holds those words.
 * `kept` is never stored: a reload, another window, or another copy ends it, and a paste is then the words.
 * Words cut and copied as plain Markdown already (a table's cell, code, a text field) need none of this.
 * A UI part: app.js builds the app context and calls install(app) once, first of all the parts.
 */
(function (root) {
  'use strict';

  var Clips = root.WriteOnClips;
  var Core = root.WriteOnCore;
  var Drops = root.WriteOnDrops;
  var Formats = root.WriteOnFormats;
  var GhostPlaces = root.WriteOnGhostPlaces;
  var Ghosts = root.WriteOnGhosts;
  var OverflowCards = root.WriteOnOverflowCards;
  var Places = root.WriteOnWordPlaces;

  var WORDS_ONLY = 'Only the words went in: this place holds no takes, notes, links or ghosted text. Paste in a paragraph to have them';

  function copyBlocks(blocks) { return JSON.parse(JSON.stringify(blocks)); }

  function inField() { return /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName); }

  /** Ctrl+Shift+V, or Cmd: a paste of the words alone. */
  function isPlainPaste(ev) {
    return Boolean(ev.shiftKey && (ev.ctrlKey || ev.metaKey)) && String(ev.key).toLowerCase() === 'v';
  }

  function install(app) {
    var state = app.state;

    /**
     * The words last cut or copied from the page, or null: `clip`, what the clipboard was given, and `images`, the
     * pictures in them; `html` if it has HTML too, and `given`, that HTML when the page wrote it; then `blocks`, whole paragraphs, or `words`, the Markdown of part of one. `more` says
     * whether they hold more than `clip` does; `cut`, for words that have left the page, { id, left }: their
     * paragraph and what is left of it.
     */
    var kept = null;
    var flat = ''; // the last words copied, as the browser itself writes them
    var plain = false; // the last key pressed was that of a plain paste

    /* ---- The clipboard ---- */

    /** The words as HTML and as plain text together; false where the browser has no such clipboard or refuses. */
    async function writeBoth(html, val) {
      try {
        await navigator.clipboard.write([new window.ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([val], { type: 'text/plain' })
        })]);
        return true;
      } catch (_) {
        return false;
      }
    }

    /**
     * Text put on the clipboard by the app: what was kept of the last copy goes. Given `html`, that goes
     * with it where the browser takes both; true when it did.
     */
    async function writeClipboard(text, html) {
      var val = String(text === null || text === undefined ? '' : text);
      kept = null;
      state.internalClipboard = val; // for readClipboard, where the browser refuses
      if (html && await writeBoth(html, val)) return true;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') await navigator.clipboard.writeText(val);
      } catch (_) {
        // the browser refuses: a paste from the menu still has it
      }
      return false;
    }

    async function readClipboard() {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
          var txt = await navigator.clipboard.readText();
          if (txt !== undefined && txt !== null) return txt;
        }
      } catch (_) {
        // the browser refuses: what the app itself put there last
      }
      return state.internalClipboard || '';
    }

    async function copyToClipboard(text, toastMsg) {
      kept = null;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        app.showToast(toastMsg || 'Copied to clipboard');
      } catch (_) {
        app.showToast(toastMsg || 'Ready');
      }
    }

    /* ---- What is kept ---- */

    function blockOf(box) { return app.findBlock(app.activeDoc(), box.closest('.wo-block').getAttribute('data-block-id')); }

    function keep(clip, blocks, held) {
      kept = Object.assign({ clip: clip, images: Clips.pictures(blocks, app.activeMeta().images) }, held);
    }

    function isPlain(box) { return Places.isCell(box) || Places.isCode(box); }

    /** Whether a range is only some of the words of one piece (a word out of a take). */
    function partOfPiece(box, range) {
      var piece = Places.lockedRound(range.commonAncestorContainer, box);
      return Boolean(piece) && !Clips.same(range.toString(), (piece.querySelector('.wo-alt-label, .wo-note-body') || piece).textContent);
    }

    /**
     * The words of a range copied from a paragraph: whole pieces, but a word out of a take is a word. Where
     * `clip` writes raised or lowered words as characters, their marks are kept wherever it was copied from, so
     * that pasting it back writes the marks, not the characters.
     */
    function keepWords(box, range, clip) {
      kept = null;
      if (!isPlain(box) && !app.finishUi.holds() && !partOfPiece(box, range)) keepTaken(box, Places.takenBy(box, range, true), clip);
      if (kept || clip === flat) return;
      var words = app.serializeDomNodes(Places.withMarks(box, range).cloneContents(), true);
      keep(clip, [words], { words: words, more: false, flat: flat });
    }

    function keepTaken(box, taken, clip) {
      var words = app.splitEditable(box, taken, true, true).selectedMd;
      keep(clip, [words], { words: words, more: Places.holdsPieces(taken), flat: flat });
    }

    /** The words of a range leave their paragraph, whole pieces with them, as one undo step; the caret stays there. */
    function takeOut(box, range, clip) {
      var taken = Places.takenBy(box, range, true);
      var blk = blockOf(box);
      if (!blk) return; // gone from the draft since the menu was opened
      app.pushUndoSnapshot();
      keepTaken(box, taken, clip);
      var inGhost = Boolean(Places.ghostRound(range.startContainer));
      taken.deleteContents();
      var caret = Object.assign(GhostPlaces.counted(box, [taken.startContainer, taken.startOffset]), { blockId: blk.id, inside: inGhost });
      GhostPlaces.mended(box, [taken.startContainer, taken.startOffset]);
      var left = app.serializeEditable(box);
      kept.cut = { id: blk.id, left: left };
      blk.variants[blk.activeVariant] = left;
      app.renderSingleBlock(blk.id);
      app.markSessionActivity(blk.id, 'drafted');
      app.nameFromHeading(blk);
      if (Places.isCode(box)) app.placeCaretAt(app.blockEditable(blk.id), caret.at);
      else app.caretUi.returnTo(caret);
      app.saveToStorage();
    }

    /** The selected paragraphs (`over`), copied or about to be cut. */
    function keepBlocks(over, clip, cut) {
      var blocks = over ? over.blocks : [];
      if (blocks.length && !app.finishUi.holds()) keep(clip, blocks, { blocks: copyBlocks(blocks), more: Clips.blocksHoldMore(blocks), cut: cut ? {} : null });
    }

    /* ---- Cut and Copy ---- */

    /** The place and the range the browser is about to copy from, or null. */
    function chosen() {
      var range = app.liveRange();
      var box = range && !range.collapsed && !inField() ? Places.placeOf(range.commonAncestorContainer) : null;
      return box ? { box: box, range: range } : null;
    }

    /**
     * Where the words hold a take, ghosted words or a note, or raised or lowered words the plain text writes as
     * characters, the clipboard is given what shows of them here. The HTML given; null when the browser copies.
     */
    function giveShown(ev, at, clip) {
      if (!ev.clipboardData || !(clip !== flat || Places.holdsMoreThanShows(Places.takenBy(at.box, at.range, true)))) return null;
      var html = Places.shownHtml(at.box, at.range);
      ev.preventDefault();
      ev.clipboardData.setData('text/plain', clip);
      ev.clipboardData.setData('text/html', html);
      return html;
    }

    /** The selected paragraphs, by the keys or a menu. Whether there were any. */
    function copySelected(ev, cut) {
      var over = app.getMultiSelectedBlockRange();
      if (!over || inField()) return false;
      ev.preventDefault();
      var text = app.getMultiSelectedText(true);
      if (ev.clipboardData && typeof ev.clipboardData.setData === 'function') ev.clipboardData.setData('text/plain', text);
      writeClipboard(text);
      keepBlocks(over, text, cut);
      return true;
    }

    /** The clipboard has these words as HTML too, so a paste of plain text alone can be told from one of them. */
    function asHtml(given) {
      if (kept) Object.assign(kept, { html: true, given: given });
    }

    /**
     * The selected words as the browser would write them (it gives a picture's description before it), but
     * raised and lowered digits and signs as characters (ADR 0096) and no notes to develop, nor terms' brackets
     * (ADR 0097), but in a cell or code, which show what is typed. `flat` is left as the browser's own.
     */
    function selectedWords(at) {
      var said = Array.from(at.box.querySelectorAll('img[alt]')).filter(function (img) { return at.range.intersectsNode(img); }).map(function (img) {
        return img.parentNode.insertBefore(document.createTextNode(img.alt), img);
      });
      var read = function () { return Clips.plainWords(window.getSelection().toString()); };
      flat = read();
      var words = Places.asCharacters(at.box, at.range, read);
      said.forEach(function (node) { node.remove(); });
      return isPlain(at.box) ? words : Places.givenWords(words, app.serializeDomNodes(at.range.cloneContents()));
    }

    function onCopy(ev) {
      if (ev.defaultPrevented) return;
      if (copySelected(ev, false)) return void app.showToast('Copied selected blocks');
      var at = chosen();
      if (!at) return void forgetIfCopied();
      var clip = selectedWords(at);
      keepWords(at.box, at.range, clip);
      asHtml(giveShown(ev, at, clip));
    }

    /** The browser copies from somewhere else on the page (Source, a field): what was kept is no longer what the clipboard holds. */
    function forgetIfCopied() {
      if (inField() || !window.getSelection().isCollapsed) kept = null;
    }

    function onCut(ev) {
      if (ev.defaultPrevented || app.finishUi.holds()) return;
      if (copySelected(ev, true)) {
        app.deleteMultiSelectedBlocks();
        return void app.showToast('Cut selected blocks');
      }
      var at = chosen();
      if (!at) return void forgetIfCopied();
      kept = null;
      var clip = selectedWords(at);
      var given = isPlain(at.box) ? null : giveShown(ev, at, clip);
      if (given === null) return; // the browser copies them, then onDeleteByCut
      takeOut(at.box, at.range, clip);
      asHtml(given);
    }

    /** The browser has copied the words, and is about to delete them: they go as others do. */
    function onDeleteByCut(ev) {
      var at = ev.inputType === 'deleteByCut' && !app.finishUi.holds() ? chosen() : null;
      if (!at || isPlain(at.box)) return;
      ev.preventDefault();
      ev.stopPropagation();
      takeOut(at.box, at.range, selectedWords(at));
      asHtml(null);
    }

    /** The words that show of what the right-click menu was opened on (`info`, a selection's), as the keys copy them. */
    function wordsOf(info) {
      if (!info.range) return info.text;
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(info.range);
      return selectedWords({ box: info.editable, range: info.range });
    }

    /** Copy, in the right-click menu. */
    function copyChosen(info) {
      var clip = wordsOf(info);
      writeClipboard(clip);
      if (!info.range) keepBlocks(app.getMultiSelectedBlockRange(), clip, false);
      else keepWords(info.editable, info.range, clip);
      app.showToast('Copied selection');
    }

    function cutChosen(info) {
      var clip = wordsOf(info);
      writeClipboard(clip);
      if (!info.range) {
        keepBlocks(app.getMultiSelectedBlockRange(), clip, true);
        app.deleteMultiSelectedBlocks();
        return void app.showToast('Cut selected blocks');
      }
      takeOut(info.editable, info.range, clip);
      if (Places.isCode(info.editable)) kept = null;
      app.showToast('Cut selection');
    }

    /* ---- Paste ---- */

    /** Say so when words that were cut go where some of what they held can't: never lost without a word. */
    function sayWordsOnly() {
      if (kept.cut && kept.more) app.showToast(WORDS_ONLY);
    }

    function bringPictures() {
      var images = app.activeMeta().images;
      Object.keys(kept.images).forEach(function (id) {
        if (!images[id]) images[id] = Object.assign({}, kept.images[id]);
      });
    }

    /** The kept paragraphs, or the kept words as one, new to the draft: ids of their own. */
    function newBlocks() {
      if (kept.words) return [Core.createBlock('p', [kept.words])];
      return copyBlocks(kept.blocks).map(function (b) { return Object.assign(b, { id: Core.nextId('blk') }); });
    }

    function pasteWords(box, range) {
      var blk = blockOf(box);
      var parts = app.linksUi.partsForPaste(box, range, true);
      var words = /^(p|quote)$/.test(blk.type) ? kept.words : Places.onOneLine(kept.words);
      if (parts.inGhost && Ghosts.ofWritten(words) === null) parts.inGhost = false; // what can't be ghosted goes in between, as it is
      var left = kept.cut && kept.cut.id === blk.id ? kept.cut.left : null;
      app.pushUndoSnapshot();
      app.markSessionActivity(blk.id, 'drafted');
      app.putWords(blk, parts, 'written', Clips.ownGroups(words, parts.beforeMd + parts.afterMd, left));
      return true;
    }

    /** What stands before the range in a paragraph and after it; '' where there is nothing but a quotation's own marks. */
    function sidesOf(box, range) {
      var parts = app.linksUi.partsForPaste(box, range, true);
      return {
        before: parts.beforeMd === app.hiddenQuoteMark(box) ? '' : parts.beforeMd,
        after: parts.afterMd === app.withQuoteClosing(box, '') ? '' : parts.afterMd,
        inGhost: parts.inGhost
      };
    }

    /** An empty paragraph gives its place to the first one pasted; an empty heading, quotation or item makes a plain one its own kind. */
    function takePlace(blk, made) {
      if (blk.type !== 'p' && made[0].type === 'p' && made[0].variants.length === 1) {
        made[0].type = blk.type;
        if (blk.indent) made[0].indent = blk.indent;
      }
      return made;
    }

    /** What takes the paragraph's place: whole paragraphs stay whole, so words on both sides of the caret become two. */
    function withPasted(blk, sides, made) {
      if (!sides.before.trim() && !sides.after.trim()) return blk.variants.length > 1 || blk.ghosted ? [blk].concat(made) : takePlace(blk, made);
      blk.variants[blk.activeVariant] = sides.before.trim() ? sides.before : sides.after;
      if (!sides.before.trim()) return made.concat(blk);
      if (!sides.after.trim()) return [blk].concat(made);
      var rest = Core.createBlock(/^h[1-6]$/.test(blk.type) ? 'p' : blk.type, [sides.after]);
      if (blk.indent) rest.indent = blk.indent;
      return [blk].concat(made, rest);
    }

    function pasteBlocks(box, range) {
      var doc = app.activeDoc();
      var blk = blockOf(box);
      var sides = sidesOf(box, range);
      var made = newBlocks();
      if (sides.inGhost) made.forEach(function (b) { b.ghosted = true; }); // in the middle of ghosted words
      app.pushUndoSnapshot();
      doc.blocks.splice.apply(doc.blocks, [doc.blocks.indexOf(blk), 1].concat(withPasted(blk, sides, made)));
      Formats.settleStarts(doc.blocks);
      made.forEach(function (b) { app.markSessionActivity(b.id); });
      app.markSessionActivity(null, 'drafted');
      app.renderPageBlocks();
      app.nameFromHeading(made[0]);
      app.focusBlock(made[made.length - 1].id, true);
      app.saveToStorage();
      return true;
    }

    /** The words on one line, for a cell: Markdown, which holds all but whole paragraphs' other takes and their ghosting. */
    function pasteInCell(blockId) {
      var words = kept.words ? kept.words : kept.blocks.map(Core.shownVariant).join(' ');
      if (kept.blocks) sayWordsOnly();
      return app.pasteInCell(blockId, Drops.oneLine(words));
    }

    /** What was kept, put at a range in a place to write, or over the selected paragraphs. Whether it went in. */
    function pasteAt(box, range, clip) {
      var over = app.getMultiSelectedBlockRange();
      if (!over && !range) return false;
      if (!over && Places.isCode(box)) {
        sayWordsOnly();
        return app.pasteInCode(blockOf(box), box, range, kept.flat || clip); // code takes no marks
      }
      bringPictures();
      if (over) return app.pasteOverBlocks(over, clip, newBlocks());
      if (Places.isCell(box)) return pasteInCell(blockOf(box).id);
      return kept.words ? pasteWords(box, range) : pasteBlocks(box, range);
    }

    /** The kept words as a Markdown field has them; whole paragraphs alone in an Overflow note are the card that gives them back whole (ADR 0075). */
    function writtenFor(field) {
      if (kept.words) return kept.words;
      return field.id === 'overflowInput' && !field.value.trim() ? OverflowCards.write(kept.blocks) : Core.writeBlocks(kept.blocks);
    }

    function pasteInField(ev, field) {
      if (field.readOnly || field.disabled) return;
      if (!Places.takesMarkdown(field)) return void sayWordsOnly();
      ev.preventDefault();
      bringPictures();
      Places.typeInField(field, writtenFor(field));
    }

    /** Whether the clipboard still holds what was kept: the same words, or, where none show (a picture, a note's mark), the same HTML. */
    function stillKept(clip, html) {
      if (!kept || !Clips.same(kept.clip, clip)) return false;
      if (clip.trim()) return true;
      return kept.given ? html.indexOf(kept.given) !== -1 : Clips.samePictures(kept.words || '', html);
    }

    /** "Paste as plain text" from a browser's Edit menu: the page is told only of the text. */
    function lacksHtml(data) { return Boolean(data.types) && Array.prototype.indexOf.call(data.types, 'text/html') === -1; }

    /** The clipboard's text when a paste event is of what was kept, and not of its words alone; else null. */
    function clipOf(ev) {
      var data = ev.clipboardData;
      var wordsAlone = plain;
      plain = false;
      if (wordsAlone || !data || (data.files && data.files.length)) return null;
      var clip = data.getData('text/plain');
      return stillKept(clip, data.getData('text/html')) && !(kept.html && lacksHtml(data)) ? clip : null;
    }

    /** A paste by the keys or a menu, ahead of the paste of words (src/links-ui.js, src/table-ui.js). */
    function onPaste(ev) {
      var clip = clipOf(ev);
      if (clip === null) return;
      if (Places.isField(ev.target)) return void pasteInField(ev, ev.target);
      var box = Places.placeOf(ev.target);
      var range = app.liveRange();
      if (!box || app.finishUi.holds() || !pasteAt(box, range && box.contains(range.startContainer) ? range : null, clip)) return;
      ev.preventDefault();
      ev.stopPropagation();
    }

    function bind() {
      document.addEventListener('keydown', function (ev) { plain = isPlainPaste(ev); }, true);
      document.addEventListener('copy', onCopy);
      document.addEventListener('cut', onCut);
      app.el('editorContainer').addEventListener('beforeinput', onDeleteByCut, true);
      document.addEventListener('paste', onPaste, true);
    }

    return {
      bind: bind,
      copyChosen: copyChosen,
      copyToClipboard: copyToClipboard,
      cutChosen: cutChosen,
      /** What was kept goes: the drafts are about to be another person's (src/whose-ui.js). */
      forget: function () { kept = null; },
      /** Paste, in the right-click menu: what was kept, if `clip`, the clipboard's text, still is those words. */
      pasteAt: function (box, range, clip) { return stillKept(clip, '') && pasteAt(box, range, clip); },
      readClipboard: readClipboard,
      writeClipboard: writeClipboard
    };
  }

  root.WriteOnClipUi = { install: install };
})(globalThis);
