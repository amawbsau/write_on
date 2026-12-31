/*
 * Write_On Citation UI part (docs/adr/0037-a-ui-part-per-place.md; docs/adr/0055)
 * Citations on the page. A citation in a paragraph shows as (Author, year), one piece the caret
 * steps over, in the manner of a side note; a key with no reference is marked. Clicking one opens
 * the citation popover: its reference, its key and locator to change, Remove. The same popover,
 * with a search over the draft's references, puts a new one at the caret (Tools › Insert ›
 * Citation…, the palette). References… is the dialog that holds the draft's BibTeX. On paper the
 * piece ends with its reference list, drawn here when the page is printed. The rules are
 * in src/citations.js, src/bibtex.js and src/references.js; app.js draws a paragraph's words
 * through `words` and gives this part what it needs of the page.
 */
(function (root) {
  'use strict';

  var Citations = root.WriteOnCitations;
  var References = root.WriteOnReferences;
  var Core = root.WriteOnCore;
  var Publish = root.WriteOnPublish;

  var MAX_RESULTS = 8;
  // What a paragraph keeps whole: a citation inside one of these is part of it, not a piece of its own.
  var INSIDE = '.wo-alt, .wo-ghost, .wo-note';
  var NOT_TYPED = '.wo-cite, .wo-alt, .wo-ghost, .wo-note, .wo-develop, .wo-math, code, a';
  // What a removed citation's chip carries until its paragraph is written back, and it with the space before it.
  var GONE = '\uE000';
  var GONE_PATTERN = /^\uE000 ?| ?\uE000/;
  var NO_CITATIONS = { table: true, hr: true, code: true };

  function install(app) {
    var el = app.el;
    var target = null; // { blockId, chip, item } for a citation on the page, or { blockId, range } for a new one
    var caret = null; // { blockId, range }: where the caret last was in a paragraph

    function index() {
      return References.of(app.activeDoc());
    }

    /* On the page ---------------------------------------------------------------------------- */

    function chipTitle(cite, idx) {
      return cite.items.map(function (it) {
        var entry = idx.entry(it.key);
        return entry ? References.summary(entry) : 'No reference has the key ' + it.key;
      }).join('\n') + '\nClick to change';
    }

    /** A citation as the page shows it: (Author, year), each key a piece of its own to click. */
    function chip(cite, idx) {
      var parts = References.parts(cite, idx);
      var span = document.createElement('span');
      span.className = 'wo-cite';
      span.setAttribute('contenteditable', 'false');
      span.setAttribute('data-cite', encodeURIComponent(cite.raw));
      span.title = chipTitle(cite, idx);
      span.appendChild(document.createTextNode(parts.open));
      parts.items.forEach(function (it, i) {
        if (i > 0) span.appendChild(document.createTextNode(parts.sep));
        var piece = document.createElement('span');
        piece.className = 'wo-cite-item' + (it.missing ? ' is-missing' : '');
        piece.setAttribute('data-cite-item', String(i));
        piece.textContent = it.text;
        span.appendChild(piece);
      });
      span.appendChild(document.createTextNode(parts.close));
      span.classList.toggle('is-missing', parts.items.some(function (it) { return it.missing; }));
      return span;
    }

    /**
     * A run of a paragraph's words as nodes for `parent`: `styled` draws the words, and each citation
     * among them is a chip. A link's words are its own (no export reads a citation there).
     */
    function words(run, styled, parent) {
      if (run.escaped || run.text.indexOf('@') === -1 || parent.closest('a')) return styled(run);
      var idx = index();
      var segs = Citations.split(run.text, idx.has);
      var frag = document.createDocumentFragment();
      segs.forEach(function (seg) {
        frag.appendChild(seg.kind === 'cite' ? inStyle(chip(seg, idx), run) : styled(Object.assign({}, run, { text: seg.value })));
      });
      return frag;
    }

    /** A citation inside the bold or italic of the words round it, so the paragraph is written back with its marks unbroken. */
    function inStyle(node, run) {
      return ['italic', 'bold'].reduce(function (inner, look) {
        if (!run[look]) return inner;
        var wrap = document.createElement(look === 'bold' ? 'strong' : 'em');
        wrap.appendChild(inner);
        return wrap;
      }, node);
    }

    function editableOf(blockId) {
      return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
    }

    /** The id of the block a paragraph's node is in. */
    function blockIdOf(node) {
      return node.closest('.wo-block').getAttribute('data-block-id');
    }

    /** The citation a chip holds, read from the syntax it carries. */
    function citeOf(node) {
      return Citations.split(decodeURIComponent(node.getAttribute('data-cite')), function () { return true; })[0];
    }

    /**
     * The paragraph's words written back to the draft from the page, as typing writes them, and
     * drawn again. A chip whose syntax is GONE is taken out, with one space before it.
     */
    function store(blockId) {
      var block = app.findBlock(app.activeDoc(), blockId);
      block.variants[block.activeVariant] = app.serializeEditable(editableOf(blockId)).replace(GONE_PATTERN, '');
      app.renderSingleBlock(blockId);
      app.saveToStorage();
    }

    /* The popover ----------------------------------------------------------------------------- */

    function say(text) {
      el('citeReference').textContent = text;
    }

    /** The reference the key box names, in words; or that there is none. */
    function showReference() {
      var key = Citations.cleanKey(el('citeKey').value);
      var entry = index().entry(key);
      if (entry) say(Core.stripMarkdownFormatting(References.entryText(entry)).replace(/[<>]/g, ''));
      else say(key ? 'No reference has the key ' + key + '.' : '');
    }

    function resultsNote(idx, found) {
      if (!idx.entries.length) return 'This draft has no references yet. Add them in References\u2026';
      if (!found.length) return 'No reference matches.';
      return found.length > MAX_RESULTS ? 'The first ' + MAX_RESULTS + ' of ' + found.length + '. Type more to narrow them.' : '';
    }

    function choose(key) {
      el('citeKey').value = key;
      showReference();
      el('citeLocator').focus();
    }

    function showResults() {
      var idx = index();
      var found = References.search(idx, el('citeSearch').value);
      var list = el('citeResults');
      list.textContent = '';
      found.slice(0, MAX_RESULTS).forEach(function (entry) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wo-cite-result';
        btn.textContent = References.summary(entry);
        btn.addEventListener('click', function () { choose(entry.key); });
        list.appendChild(btn);
      });
      el('citeResultsNote').textContent = resultsNote(idx, found);
    }

    /** A popover taller than the room below its citation is moved up until its foot shows (a phone, a citation low on the page). */
    function keepInWindow(node) {
      var top = parseFloat(node.style.top);
      var room = root.innerHeight - node.offsetHeight - 8;
      if (top > room) node.style.top = Math.max(8, room) + 'px';
    }

    function show(at, key, locator, focusId) {
      app.modal.closePopovers();
      el('citeKey').value = key;
      el('citeLocator').value = locator;
      el('citeSearch').value = '';
      el('citeDeleteBtn').classList.toggle('wo-hidden', !target.chip);
      showReference();
      showResults();
      el('citePopover').classList.remove('wo-hidden');
      app.positionFloatingElement(el('citePopover'), at.getBoundingClientRect(), false);
      keepInWindow(el('citePopover'));
      el(focusId).focus();
    }

    function close() {
      el('citePopover').classList.add('wo-hidden');
      target = null;
    }

    /** The popover on a citation of the page, at its key number `item`. */
    function openChip(node, item) {
      var it = citeOf(node).items[item];
      target = { blockId: blockIdOf(node), chip: node, item: item };
      show(node, it.key, it.locator, 'citeKey');
    }

    function isChip(node) {
      return Boolean(node) && node.nodeType === 1 && node.classList.contains('wo-cite') && !node.closest(INSIDE);
    }

    /** The citation just before the caret, which Citation… then opens: how one is reached without a mouse. */
    function chipBefore(range) {
      var node = range.startContainer;
      var inWords = node.nodeType === 3;
      if (inWords && node.nodeValue.slice(0, range.startOffset).replace(/\u200B/g, '')) return null;
      var before = inWords ? node.previousSibling : node.childNodes[range.startOffset - 1];
      return isChip(before) ? before : null;
    }

    /** Where the caret last was, while that place is still in its paragraph on the page (a paragraph drawn again is new nodes). */
    function caretHere() {
      var box = caret ? editableOf(caret.blockId) : null;
      return box && box.contains(caret.range.startContainer) ? caret : null;
    }

    function openNew(block, range) {
      if (!block || NO_CITATIONS[block.type]) return app.showToast('Put the caret in a paragraph first, where the citation should go.');
      target = { blockId: block.id, range: range };
      return show(editableOf(block.id), '', '', 'citeSearch');
    }

    /** Citation…: the citation before the caret to change, or a new one where the caret is (else at the end of the caret's paragraph). */
    function insert() {
      var here = caretHere();
      if (!here) return openNew(app.findBlock(app.activeDoc(), app.state.activeBlockId), null);
      var before = chipBefore(here.range);
      return before ? openChip(before, 0) : openNew(app.findBlock(app.activeDoc(), here.blockId), here.range);
    }

    /** A new citation's place in its paragraph: the words before the caret and after it. */
    function placeOf(block, range) {
      if (range) {
        var end = range.cloneRange();
        end.collapse(false); // after what is selected, which so stays whole
        return app.splitEditable(editableOf(block.id), end);
      }
      return { beforeMd: Core.shownVariant(block), selectedMd: '', afterMd: '' };
    }

    function addNew(cite) {
      var block = app.findBlock(app.activeDoc(), target.blockId);
      var parts = placeOf(block, target.range);
      var lead = (parts.beforeMd + parts.selectedMd).replace(/[ \t]+$/, '');
      var tail = parts.afterMd.replace(/^\s+/, '');
      var gap = tail && /^[\p{L}\p{N}([]/u.test(tail) ? ' ' : '';
      block.variants[block.activeVariant] = lead + (/[^\n]$/.test(lead) ? ' ' : '') + Citations.write(cite) + gap + tail;
      app.renderSingleBlock(block.id);
      app.saveToStorage();
    }

    /** The chip's citation with one key changed; in running text it stays so only while the draft has the key. */
    function changed(cite, item, made) {
      cite.items[item] = Object.assign({}, cite.items[item], { key: made.items[0].key, locator: made.items[0].locator });
      if (cite.inText && !index().has(made.items[0].key)) cite.inText = false;
      return cite;
    }

    function rewrite(cite) {
      target.chip.setAttribute('data-cite', encodeURIComponent(Citations.write(cite)));
      store(target.blockId);
    }

    /** Whether what the popover was opened on is still there: its paragraph in this draft, its citation on the page. */
    function live() {
      if (!target || !app.findBlock(app.activeDoc(), target.blockId)) return false;
      var box = editableOf(target.blockId);
      return box.contains(target.chip || (target.range ? target.range.startContainer : box));
    }

    function apply() {
      var made = Citations.make(el('citeKey').value, el('citeLocator').value);
      if (!live()) return close();
      if (!made) return say('A citation needs a key.');
      app.pushUndoSnapshot();
      if (target.chip) rewrite(changed(citeOf(target.chip), target.item, made));
      else addNew(made);
      close();
    }

    /** Remove: the one key of several, or the citation with the space before it. */
    function remove() {
      if (!live() || !target.chip) return close();
      var cite = citeOf(target.chip);
      app.pushUndoSnapshot();
      cite.items.splice(target.item, 1);
      target.chip.setAttribute('data-cite', cite.items.length ? encodeURIComponent(Citations.write(cite)) : GONE);
      store(target.blockId);
      return close();
    }

    /* A paragraph's own citations --------------------------------------------------------------- */

    function onPageClick(ev) {
      var node = ev.target.closest('.wo-editable .wo-cite');
      if (!isChip(node)) return;
      ev.stopPropagation();
      ev.preventDefault();
      var piece = ev.target.closest('.wo-cite-item');
      openChip(node, piece ? Number(piece.getAttribute('data-cite-item')) : 0);
    }

    /** Whether the paragraph holds a citation typed as text, not yet drawn. */
    function hasTyped(box) {
      if (box.textContent.indexOf('@') === -1) return false;
      var copy = box.cloneNode(true);
      Array.prototype.forEach.call(copy.querySelectorAll(NOT_TYPED), function (node) { node.remove(); });
      return Citations.keys(copy.textContent, { known: index().has }).length > 0;
    }

    /** The caret leaves a paragraph: a citation typed there is drawn as (Author, year). */
    function onLeave(ev) {
      var box = ev.target;
      if (box.classList.contains('wo-editable') && hasTyped(box)) app.renderSingleBlock(blockIdOf(box));
    }

    /** The caret's place is kept while it is in a paragraph, so Citation… knows it after a menu or the palette took the focus. */
    function onSelection() {
      var sel = root.getSelection();
      var start = sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
      if (!start || !el('editorContainer').contains(start)) return;
      var box = (start.nodeType === 1 ? start : start.parentElement).closest('.wo-editable'); // it may be a comment a browser left
      if (box) caret = { blockId: blockIdOf(box), range: sel.getRangeAt(0).cloneRange() };
    }

    /* References… -------------------------------------------------------------------------------- */

    /** The dialog's line and its list of what could not be read, for the BibTeX in the box. */
    function showStatus() {
      var idx = References.index(el('referencesInput').value);
      var cited = Core.citedKeys(app.activeDoc());
      var missing = cited.found.concat(cited.missing).filter(function (key) { return !idx.has(key); });
      el('referencesStatus').textContent = References.status({ entries: idx.entries.length, unread: idx.unread.length, missing: missing });
      var list = el('referencesUnread');
      list.textContent = '';
      idx.unread.forEach(function (u) {
        var li = document.createElement('li');
        li.textContent = 'Line ' + u.line + ': ' + u.reason + '. ' + u.raw.split('\n')[0];
        list.appendChild(li);
      });
    }

    function openReferences(trigger) {
      close();
      app.modal.closePopovers();
      el('referencesInput').value = app.activeMeta().references || '';
      showStatus();
      app.modal.open('referencesModal', trigger);
    }

    function saveReferences() {
      app.pushUndoSnapshot();
      app.activeMeta().references = el('referencesInput').value.replace(/\r\n/g, '\n').trim();
      app.modal.close('referencesModal');
      app.renderPageBlocks();
      app.saveToStorage();
      app.showToast('References saved with this draft');
    }

    /** A .bib file's entries, added below what the box holds. */
    function addFile(file) {
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var had = el('referencesInput').value.trim();
        el('referencesInput').value = (had ? had + '\n\n' : '') + String(reader.result).replace(/\r\n/g, '\n').trim();
        showStatus();
      };
      reader.readAsText(file);
    }

    /* On paper ------------------------------------------------------------------------------- */

    /**
     * The reference list a printed piece ends with (OQ-17 of stream #259): the blocks the Word and
     * HTML exports end with (References.listBlocks: a heading and a line for each work the shown
     * words cite), set as an export sets them. Drawn when the page turns to paper, so it is the
     * draft as it is then; the stylesheet keeps it off the screen (src/styles/print.css).
     */
    function drawPrinted() {
      var box = el('printReferences');
      box.textContent = '';
      References.listBlocks(Core.citedKeys(app.activeDoc()).found, index()).forEach(function (b) {
        var line = document.createElement(b.type);
        line.innerHTML = Publish.renderScreenRuns(b.text, { parseInlineRuns: Core.parseInlineRuns }).html;
        box.appendChild(line);
      });
    }

    function toPaper() {
      app.flowMarksUi.toPaper(); // no notes to develop on paper (src/flow-marks-ui.js)
      drawPrinted();
    }

    /** Print says so before it lays the page out; a browser that doesn't still says its media is now print. */
    function bindPrint() {
      root.addEventListener('beforeprint', toPaper);
      root.addEventListener('afterprint', app.flowMarksUi.fromPaper);
      if (!root.matchMedia) return;
      var paper = root.matchMedia('print');
      paper.addEventListener('change', function () {
        if (paper.matches) toPaper();
        else app.flowMarksUi.fromPaper();
      });
    }

    function onEnter(id, run) {
      el(id).addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        run();
      });
    }

    function bind() {
      bindPrint();
      el('editorContainer').addEventListener('click', onPageClick);
      el('editorContainer').addEventListener('focusout', onLeave);
      document.addEventListener('selectionchange', onSelection);
      el('insertCitationBtn').addEventListener('click', function () { insert(); });
      el('citeSearch').addEventListener('input', showResults);
      el('citeKey').addEventListener('input', showReference);
      onEnter('citeSearch', function () {
        var first = References.search(index(), el('citeSearch').value)[0];
        if (first) choose(first.key);
      });
      onEnter('citeKey', apply);
      onEnter('citeLocator', apply);
      el('citeApplyBtn').addEventListener('click', apply);
      el('citeDeleteBtn').addEventListener('click', remove);
      el('citeCloseBtn').addEventListener('click', close);
      el('citeReferencesBtn').addEventListener('click', function () { openReferences(el('menuReferences')); });
      el('menuReferences').addEventListener('click', function () { openReferences(el('toolsMenuBtn')); });
      el('referencesInput').addEventListener('input', showStatus);
      el('referencesSaveBtn').addEventListener('click', saveReferences);
      el('closeReferencesBtn').addEventListener('click', function () { app.modal.close('referencesModal'); });
      el('referencesOpenBtn').addEventListener('click', function () { el('referencesFileInput').click(); });
      el('referencesFileInput').addEventListener('change', function () {
        addFile(el('referencesFileInput').files[0]);
        el('referencesFileInput').value = '';
      });
    }

    return { words: words, insert: insert, openReferences: openReferences, bind: bind };
  }

  root.WriteOnCitationUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
