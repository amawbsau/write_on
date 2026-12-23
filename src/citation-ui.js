/*
 * Write_On Citation UI part (docs/adr/0037-a-ui-part-per-place.md; docs/adr/0055)
 * Citations on the page. A citation in a paragraph shows as (Author, year), one piece the caret
 * steps over, in the manner of a side note; a key with no reference is marked. Clicking one opens
 * the citation popover: its reference, its key and locator to change, Remove. The same popover,
 * with a search over the draft's references, puts a new one at the caret (Tools › Insert ›
 * Citation…, the palette). References… is the dialog that holds the draft's BibTeX. The rules are
 * in src/citations.js, src/bibtex.js and src/references.js; app.js draws a paragraph's words
 * through `words` and gives this part what it needs of the page.
 */
(function (root) {
  'use strict';

  var Citations = root.WriteOnCitations;
  var References = root.WriteOnReferences;
  var Core = root.WriteOnCore;

  var MAX_RESULTS = 8;
  // What a paragraph keeps whole: a citation inside one of these is part of it, not a piece of its own.
  var INSIDE = '.wo-alt, .wo-ghost, .wo-note';
  var NOT_TYPED = '.wo-cite, .wo-alt, .wo-ghost, .wo-note, .wo-math, code, a';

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

    /** A run of a paragraph's words as nodes: `styled` draws the words, and each citation among them is a chip. */
    function words(run, styled) {
      if (run.escaped || run.text.indexOf('@') === -1) return styled(run);
      var idx = index();
      var segs = Citations.split(run.text, idx.has);
      var frag = document.createDocumentFragment();
      segs.forEach(function (seg) {
        frag.appendChild(seg.kind === 'cite' ? chip(seg, idx) : styled(Object.assign({}, run, { text: seg.value })));
      });
      return frag;
    }

    function editableOf(blockId) {
      return el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-editable');
    }

    function blockIdOf(node) {
      var block = node && node.closest ? node.closest('.wo-block') : null;
      return block ? block.getAttribute('data-block-id') : null;
    }

    /** The citation a chip holds, read from the syntax it carries. */
    function citeOf(node) {
      var raw = decodeURIComponent(node.getAttribute('data-cite') || '');
      return Citations.split(raw, function () { return true; }).filter(function (s) { return s.kind === 'cite'; })[0] || null;
    }

    /** The paragraph's words written back to the draft from the page, as typing writes them, and drawn again. */
    function store(blockId) {
      var block = app.findBlock(app.activeDoc(), blockId);
      var box = editableOf(blockId);
      if (!block || !box) return;
      block.variants[block.activeVariant] = app.serializeEditable(box);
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

    function rectOf(node) {
      return node && node.getBoundingClientRect ? node.getBoundingClientRect() : null;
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
      app.positionFloatingElement(el('citePopover'), rectOf(at), false);
      el(focusId).focus();
    }

    function close() {
      el('citePopover').classList.add('wo-hidden');
      target = null;
    }

    /** The popover on a citation of the page; `piece` is the key clicked, else its first. */
    function openChip(node, piece) {
      var cite = citeOf(node);
      if (!cite) return;
      var item = piece ? Number(piece.getAttribute('data-cite-item')) : 0;
      var it = cite.items[item] || cite.items[0];
      target = { blockId: blockIdOf(node), chip: node, item: cite.items.indexOf(it) };
      show(node, it.key, it.locator, 'citeKey');
    }

    /** The citation just before the caret, which Citation… then opens: how one is reached without a mouse. */
    function chipBefore(range) {
      if (!range || !range.collapsed) return null;
      var node = range.startContainer;
      var before = node.nodeType === 3 ? (range.startOffset === 0 || !node.nodeValue.slice(0, range.startOffset).replace(/\u200B/g, '') ? node.previousSibling : null)
        : node.childNodes[range.startOffset - 1];
      return before && before.classList && before.classList.contains('wo-cite') ? before : null;
    }

    function caretHere() {
      if (!caret || !caret.range.startContainer.isConnected) return null;
      var box = editableOf(caret.blockId);
      return box && box.contains(caret.range.startContainer) ? caret : null;
    }

    /** Citation…: the citation before the caret to change, or a new one where the caret is (else at the end of its paragraph). */
    function insert() {
      var here = caretHere();
      var before = here ? chipBefore(here.range) : null;
      if (before && !before.closest(INSIDE)) return openChip(before, null);
      var blockId = here ? here.blockId : app.state.activeBlockId;
      var block = app.findBlock(app.activeDoc(), blockId);
      if (!block || block.type === 'table' || block.type === 'hr' || block.type === 'code') {
        return app.showToast('Put the caret in a paragraph first, where the citation should go.');
      }
      target = { blockId: block.id, range: here ? here.range : null };
      return show(editableOf(block.id), '', '', 'citeSearch');
    }

    /** A new citation's place in its paragraph: the words before the caret and after it. */
    function placeOf(block, range) {
      var box = editableOf(block.id);
      if (box && range && box.contains(range.startContainer)) return app.splitEditable(box, range);
      return { beforeMd: Core.shownVariant(block), selectedMd: '', afterMd: '' };
    }

    function addNew(cite) {
      var block = app.findBlock(app.activeDoc(), target.blockId);
      if (!block) return;
      var parts = placeOf(block, target.range);
      var lead = (parts.beforeMd + parts.selectedMd).replace(/\s+$/, '');
      var tail = parts.afterMd.replace(/^\s+/, '');
      var gap = tail && /^[\p{L}\p{N}([]/u.test(tail) ? ' ' : '';
      block.variants[block.activeVariant] = lead + (lead ? ' ' : '') + Citations.write(cite) + gap + tail;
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

    function apply() {
      var made = Citations.make(el('citeKey').value, el('citeLocator').value);
      if (!target) return;
      if (!made) return say('A citation needs a key.');
      app.pushUndoSnapshot();
      if (target.chip) rewrite(changed(citeOf(target.chip), target.item, made));
      else addNew(made);
      close();
    }

    /** Remove: the one key of several, or the citation with the space before it. */
    function remove() {
      if (!target || !target.chip) return;
      var cite = citeOf(target.chip);
      app.pushUndoSnapshot();
      if (cite.items.length > 1) {
        cite.items.splice(target.item, 1);
        rewrite(cite);
      } else {
        var prev = target.chip.previousSibling;
        if (prev && prev.nodeType === 3) prev.nodeValue = prev.nodeValue.replace(/ (\u200B*)$/, '$1');
        target.chip.remove();
        store(target.blockId);
      }
      close();
    }

    /* A paragraph's own citations --------------------------------------------------------------- */

    function onPageClick(ev) {
      var node = ev.target && ev.target.closest ? ev.target.closest('.wo-cite') : null;
      if (!node || node.closest(INSIDE) || !node.closest('.wo-editable')) return;
      ev.stopPropagation();
      ev.preventDefault();
      openChip(node, ev.target.closest('.wo-cite-item'));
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
      var box = ev.target && ev.target.classList && ev.target.classList.contains('wo-editable') ? ev.target : null;
      var blockId = box ? blockIdOf(box) : null;
      if (blockId && hasTyped(box)) app.renderSingleBlock(blockId);
    }

    function onSelection() {
      var sel = root.getSelection ? root.getSelection() : null;
      var range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
      var start = range ? (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement) : null;
      var box = start && start.closest ? start.closest('#editorContainer .wo-editable') : null;
      if (box) caret = { blockId: blockIdOf(box), range: range.cloneRange() };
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
      if (!app.activeDoc()) return;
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
        el('referencesInput').value = (had ? had + '\n\n' : '') + String(reader.result || '').replace(/\r\n/g, '\n').trim();
        showStatus();
      };
      reader.readAsText(file);
    }

    function onEnter(id, run) {
      el(id).addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        run();
      });
    }

    function bind() {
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
