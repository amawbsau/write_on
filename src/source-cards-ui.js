/*
 * Write_On: the panel Overflow and Sources share, and the source cards in it (stream #293, slice
 * C1; docs/adr/0069). A UI part (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app)
 * once, then bind(). The right-hand panel has two tabs, a real tablist the arrows move; the bar's
 * Overflow and Sources buttons each open it at their tab, and the tab last used is remembered on
 * this device (settings.panelTab). Here too: the list of cards grouped by source, the form a card
 * is made and edited in, and Remove with its Undo. A card goes into the essay (slice C2) as a
 * quotation after the caret's block with its citation on the line below, its source a reference of
 * the draft; a card whose quotation is there says so. A card imported from Readwise (slice C3b,
 * src/readwise-picker-ui.js) says "Readwise" and opens there. A source's details are edited in the
 * same form (slice C1b): with a card of it, or alone from its group's heading or a card's "•••";
 * the reference the app made from it follows while the writer has not changed it. The cards' rules
 * are source-cards.js.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Cards = root.WriteOnSourceCards;
  var Readwise = root.WriteOnReadwise;

  var TABS = ['overflow', 'sources'];
  var TAB_KEYS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  var NEW_SOURCE = '';
  var FIELDS = { title: 'sourceCardTitle', author: 'sourceCardAuthor', year: 'sourceCardYear', url: 'sourceCardUrl' };
  var CARD_ONLY = ['sourceCardExcerptField', 'sourceCardSourceField', 'sourceCardCardRow']; // not shown for a source alone
  var BACKUP_BYTES = 8000000; // more than the model reads of a .sources.json, whatever its letters: not read at all
  var WORDS = { card: ['Edit card', 'Save card'], source: ['Edit source', 'Save source'], fresh: ['New card', 'Add card'] };

  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  function button(text, label, run) {
    var btn = node('button', 'wo-btn wo-btn-plain wo-btn-quiet wo-btn-xs', text);
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', run);
    return btn;
  }

  function install(app) {
    var el = app.el;
    var state = app.state;
    var editing = null; // the id of the card in the form, or null for a new one
    var editingSource = null; // the id of the source whose details alone are in the form
    var detailsOf = NEW_SOURCE; // the id of the source whose details the form's four fields were filled with
    var drawn = ''; // what the list was last drawn from

    function tab() {
      return state.settings.panelTab === 'sources' ? 'sources' : 'overflow';
    }

    /** The bar's two buttons: pressed while the panel shows their tab. */
    function pressed() {
      [['overflow', 'overflowToggleBtn'], ['sources', 'sourcesToggleBtn']].forEach(function (pair) {
        var on = Boolean(state.overflowOpen) && tab() === pair[0];
        el(pair[1]).classList.toggle('is-active', on);
        el(pair[1]).setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    function showTab(name) {
      if (state.settings.panelTab !== name) {
        state.settings.panelTab = name;
        app.saveSettings();
      }
      TABS.forEach(function (t) {
        var on = t === name;
        var btn = el(t + 'Tab');
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
        el(t + 'Panel').classList.toggle('wo-hidden', !on);
        el(t + 'Sub').classList.toggle('wo-hidden', !on);
      });
      pressed();
      render();
    }

    /** Open the panel at a tab (the one last used when none is named), or close it. A second press on the open tab's button closes. */
    function toggle(name, force) {
      var to = name || tab();
      var open = typeof force === 'boolean' ? force : !(state.overflowOpen && to === tab());
      if (open) showTab(to);
      app.setSidePanel(open);
      pressed();
      render();
    }

    function onTabKey(ev) {
      var at = TABS.indexOf(tab());
      var to = ev.key === 'Home' ? 0 : ev.key === 'End' ? TABS.length - 1 : (at + (TAB_KEYS[ev.key] || 0) + TABS.length) % TABS.length;
      if (to === at) return;
      ev.preventDefault();
      showTab(TABS[to]);
      el(TABS[to] + 'Tab').focus();
    }

    /* The form ----------------------------------------------------------------------------- */

    function sourceOptions(doc, chosen) {
      var select = el('sourceCardSource');
      select.innerHTML = '';
      Cards.read(doc).sources.concat({ id: NEW_SOURCE }).forEach(function (source) {
        var option = node('option', '', source.id === NEW_SOURCE ? 'New source\u2026' : Cards.heading(source));
        option.value = source.id;
        select.appendChild(option);
      });
      select.value = chosen;
      showSource();
    }

    function sourceOf(doc, id) {
      return Cards.read(doc).sources.filter(function (source) { return source.id === id; })[0] || null;
    }

    /** The four details: those of the chosen source, which every card of it follows, or empty for a new one. */
    function showSource() {
      var source = sourceOf(app.activeDoc(), el('sourceCardSource').value) || { id: NEW_SOURCE };
      detailsOf = source.id;
      Object.keys(FIELDS).forEach(function (name) { el(FIELDS[name]).value = source[name] || ''; });
      el('sourceCardShared').classList.toggle('wo-hidden', source.id === NEW_SOURCE);
    }

    function setForm(open) {
      el('sourceCardForm').classList.toggle('wo-hidden', !open);
      el('newSourceCardBtn').classList.toggle('wo-hidden', open);
      el('newSourceCardBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    /** The form's words and parts for what it edits: a card's, or a source's details alone. */
    function dress(kind) {
      el('sourceCardFormTitle').textContent = WORDS[kind][0];
      el('sourceCardSave').textContent = WORDS[kind][1];
      CARD_ONLY.forEach(function (id) { el(id).classList.toggle('wo-hidden', kind === 'source'); });
      el('sourceCardExcerpt').required = kind !== 'source'; // a box that is not shown must not hold the form back
    }

    function kindOf(card, sourceId) {
      return sourceId ? 'source' : card ? 'card' : 'fresh';
    }

    /**
     * The form, for a new card, for `card`, or for the details alone of the source `sourceId`; the
     * keyboard goes to the excerpt, or to `focusId`.
     */
    function openForm(card, focusId, sourceId) {
      var c = Object.assign({ excerpt: '', page: '', note: '', sourceId: sourceId || NEW_SOURCE }, card);
      editing = card ? card.id : null;
      editingSource = sourceId || null;
      el('sourceCardForm').reset();
      dress(kindOf(card, sourceId));
      el('sourceCardExcerpt').value = c.excerpt;
      el('sourceCardPage').value = c.page || '';
      el('sourceCardNote').value = c.note || '';
      sourceOptions(app.activeDoc(), c.sourceId);
      setForm(true);
      el(focusId || 'sourceCardExcerpt').focus();
    }

    /** A source's details alone, from its group's heading or a card's "•••": the keyboard goes to the year when it has none. */
    function openSource(sourceId) {
      var source = sourceOf(app.activeDoc(), sourceId);
      if (source) openForm(null, source.year ? 'sourceCardTitle' : 'sourceCardYear', source.id);
    }

    function closeForm() {
      editing = null;
      editingSource = null;
      setForm(false);
    }

    function typed() {
      var source = {};
      Object.keys(FIELDS).forEach(function (name) { source[name] = el(FIELDS[name]).value; });
      return { excerpt: el('sourceCardExcerpt').value, sourceId: el('sourceCardSource').value, source: source, page: el('sourceCardPage').value, note: el('sourceCardNote').value };
    }

    function changed() {
      app.saveToStorage();
      render();
    }

    function saveCard(doc, input) {
      return editing ? Cards.update(doc, editing, input, Core.nextId) : Cards.add(doc, input, Date.now(), Core.nextId);
    }

    /**
     * The details typed for a source already here: what became of its reference ('rewritten', 'kept',
     * 'none'), or '' when the form's fields were not filled from it. The page's Undo gets a step, as
     * for References…, when the source has a reference.
     */
    function saveSource(doc, id, details) {
      var source = sourceOf(doc, id);
      if (!source || detailsOf !== id) return '';
      if (source.key) app.pushUndoSnapshot();
      return Cards.updateSource(doc, id, details).reference;
    }

    function submit(ev) {
      ev.preventDefault();
      var doc = app.activeDoc();
      var input = typed();
      if (!editingSource && !saveCard(doc, input)) return el('sourceCardExcerpt').focus();
      var reference = saveSource(doc, editingSource || input.sourceId, input.source);
      closeForm();
      if (reference === 'rewritten') app.renderPageBlocks(); // its citations on the page follow the entry
      changed();
      el('newSourceCardBtn').focus();
      if (reference === 'kept') app.showToast('The reference keeps its own details', { label: 'References\u2026', run: function () { el('menuReferences').click(); } });
    }

    function removeCard(card) {
      var doc = app.activeDoc(); // the draft as it is now: the list is not drawn again while it shows the same
      var taken = Cards.remove(doc, card.id);
      if (!taken) return;
      if (editing === card.id) closeForm();
      changed();
      el('newSourceCardBtn').focus();
      app.showToast('Card removed', { label: 'Undo', run: function () {
        Cards.restore(doc, taken);
        changed();
      } });
    }

    /* Back in from a backup ---------------------------------------------------------------- */

    function plural(n) {
      return n + (n === 1 ? ' card' : ' cards');
    }

    /** The words of a backup's .sources.json, read as data: its cards join the draft on the page, or a line says why not. */
    function restoreText(text) {
      var backup = Cards.fromBackup(text);
      if (!backup) return app.showToast('That file is not the cards of a Write_On backup (.sources.json)');
      var added = Cards.restoreFrom(app.activeDoc(), backup, Date.now(), Core.nextId);
      changed();
      app.showToast(added ? 'Added ' + plural(added) + ' from the backup' : 'Those cards are already here');
    }

    function restoreFile(file) {
      if (!file) return;
      if (file.size > BACKUP_BYTES) return restoreText(null);
      var reader = new FileReader();
      reader.onload = function () { restoreText(String(reader.result)); };
      reader.readAsText(file);
    }

    /* The list ----------------------------------------------------------------------------- */

    /** A card's source, and for a card imported from Readwise the one word that says so, at the line's end (owner, #293). */
    function sourceLine(source, card) {
      var parts = Cards.line(source, card);
      var p = node('p', 'wo-source-card-line');
      var ref = Readwise.isFrom(card) ? p.appendChild(node('span', 'wo-source-card-ref')) : p;
      if (parts.who) ref.appendChild(document.createTextNode(parts.who + (parts.title ? ', ' : '')));
      if (parts.title) ref.appendChild(node('cite', '', parts.title));
      ref.appendChild(document.createTextNode(parts.rest));
      if (ref !== p) p.appendChild(node('span', 'wo-source-card-from', 'Readwise'));
      return p;
    }

    function noteLine(card) {
      var p = node('p', 'wo-source-card-note');
      p.appendChild(node('strong', '', 'Note'));
      p.appendChild(document.createTextNode(' ' + card.note));
      return p;
    }

    /* Into the essay ------------------------------------------------------------------------ */

    function redraw() {
      app.renderPageBlocks();
      changed();
    }

    /** Undo of an add: its blocks out if they are still here, and the reference it made; the caret back in `was`. */
    function takeOut(made, ids, was) {
      var doc = app.activeDoc();
      var left = doc.blocks.filter(function (block) { return ids.indexOf(block.id) === -1; });
      if (left.length === doc.blocks.length) return;
      app.pushUndoSnapshot();
      doc.blocks = left;
      Cards.unquote(doc, made);
      redraw();
      app.focusBlock(was, true);
    }

    /**
     * The card's excerpt as a quotation after the block the caret is or was last in (after its whole
     * list; at the draft's end when it was nowhere), its citation a paragraph below, the caret after
     * that. On a phone the panel, which covers the page, closes.
     */
    function addToEssay(card) {
      if (app.finishUi.refuses()) return; // a finished draft is read-only (OQ-09, ADR 0065)
      if (state.sourceMode) app.toggleSourceMode(); // the page's blocks are read again from Source
      var doc = app.activeDoc();
      app.pushUndoSnapshot();
      var was = state.activeBlockId;
      var made = Cards.quote(doc, card.id);
      var added = [Core.createBlock('quote', [made.quote])];
      if (made.citation) added.push(Core.createBlock('p', [made.citation]));
      Array.prototype.splice.apply(doc.blocks, [Cards.placeAfter(doc.blocks, was), 0].concat(added));
      if (app.phoneWidth()) toggle(null, false);
      redraw();
      var ids = added.map(function (block) { return block.id; });
      app.focusBlock(ids[ids.length - 1], true);
      app.showToast('Added', { label: 'Undo', run: function () { takeOut(made, ids, was); } });
    }

    /** The cards whose quotation is in the essay: found in its quotations, not stored (ADR 0069). */
    function usedCards(doc) {
      var quotes = (doc.blocks || []).filter(function (block) { return block.type === 'quote' && !block.ghosted; });
      return Cards.inEssay(doc, quotes.map(Core.shownVariant));
    }

    function setMenu(more, open) {
      more.firstChild.setAttribute('aria-expanded', open ? 'true' : 'false');
      more.lastChild.classList.toggle('wo-hidden', !open);
    }

    /** "Open in Readwise": the highlight's own page there, in a new tab; only for an https address the server sent. */
    function readwiseLink(url) {
      var a = node('a', 'wo-btn wo-btn-plain wo-btn-quiet wo-btn-xs', 'Open in Readwise');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }

    /** "•••": Edit and Remove (and Open in Readwise for an imported card), shown under it; Escape or the keyboard leaving closes them. */
    function moreMenu(card) {
      var more = node('div', 'wo-source-card-more');
      var menu = node('div', 'wo-source-card-menu wo-hidden');
      more.appendChild(button('\u2022\u2022\u2022', 'More for this card', function () {
        var open = menu.classList.contains('wo-hidden');
        setMenu(more, open);
        if (open) menu.firstChild.focus();
      }));
      menu.appendChild(button('Edit', 'Edit this card', function () { openForm(card); }));
      menu.appendChild(button('Edit source\u2026', 'Edit the details of this card\u2019s source', function () { openSource(card.sourceId); }));
      menu.appendChild(button('Remove', 'Remove this card', function () { removeCard(card); }));
      if (Readwise.openUrl(card)) menu.appendChild(readwiseLink(Readwise.openUrl(card)));
      more.appendChild(menu);
      setMenu(more, false);
      more.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape' || menu.classList.contains('wo-hidden')) return;
        ev.stopPropagation();
        setMenu(more, false);
        more.firstChild.focus();
      });
      more.addEventListener('focusout', function (ev) {
        if (!more.contains(ev.relatedTarget)) setMenu(more, false);
      });
      return more;
    }

    function buildCard(source, card, used) {
      var item = node('li', 'wo-source-card' + (used ? ' is-used' : ''));
      item.dataset.cardId = card.id;
      item.appendChild(node('blockquote', 'wo-source-card-text', card.excerpt));
      item.appendChild(sourceLine(source, card));
      if (card.note) item.appendChild(noteLine(card));
      var actions = node('div', 'wo-source-card-actions');
      if (used) actions.appendChild(node('span', 'wo-source-card-used', '\u2713 In the essay'));
      else actions.appendChild(button('Add to essay', 'Add this card to the essay as a quotation', function () { addToEssay(card); }));
      actions.appendChild(button(card.note ? 'Edit note' : 'Note', (card.note ? 'Edit the note on this card' : 'Add a note to this card'), function () { openForm(card, 'sourceCardNote'); }));
      actions.appendChild(moreMenu(card));
      item.appendChild(actions);
      return item;
    }

    function buildGroup(group, used) {
      var section = node('section', 'wo-source-group');
      var head = node('h3', 'wo-source-group-head');
      head.appendChild(node('span', '', group.heading));
      head.appendChild(node('span', 'wo-source-group-count', String(group.cards.length)));
      var list = node('ul', 'wo-source-cards');
      group.cards.forEach(function (card) { list.appendChild(buildCard(group.source, card, Boolean(used[card.id]))); });
      var top = node('div', 'wo-source-group-top');
      top.appendChild(head);
      if (group.source) top.appendChild(button('Edit', 'Edit this source\u2019s details', function () { openSource(group.source.id); }));
      section.appendChild(top);
      section.appendChild(list);
      return section;
    }

    /**
     * The list, drawn only when what it shows has changed: leaving a paragraph draws the panels
     * again, and a button replaced between its press and its release would lose the click.
     */
    function renderList(doc) {
      var list = el('sourceCardsList');
      var groups = Cards.groups(doc);
      var used = usedCards(doc);
      var shows = JSON.stringify([doc.id, groups, used]);
      if (shows === drawn && list.firstChild) return;
      drawn = shows;
      list.innerHTML = '';
      if (!groups.length) list.appendChild(node('div', 'wo-empty-state', 'No cards yet. Paste a passage you mean to use, and name where it is from.'));
      groups.forEach(function (group) { list.appendChild(buildGroup(group, used)); });
    }

    /** The counts on the bar and the tabs, and the list while the panel shows it. */
    function render() {
      var doc = app.activeDoc();
      if (!doc) return;
      var count = String(Cards.count(doc));
      el('sourcesBadge').textContent = count;
      el('sourcesTabCount').textContent = count;
      el('overflowTabCount').textContent = String((doc.overflow || []).length); // a stored draft is put right after the first draw
      if (editing && !Cards.find(doc, editing)) closeForm(); // another draft is on the page
      if (editingSource && !sourceOf(doc, editingSource)) closeForm();
      if (state.overflowOpen && tab() === 'sources') renderList(doc);
    }

    function bind() {
      el('sourcesToggleBtn').addEventListener('click', function () { toggle('sources'); });
      TABS.forEach(function (name) {
        el(name + 'Tab').addEventListener('click', function () { showTab(name); });
        el(name + 'Tab').addEventListener('keydown', onTabKey);
      });
      el('newSourceCardBtn').addEventListener('click', function () { openForm(null); });
      el('sourceCardCancel').addEventListener('click', function () {
        closeForm();
        el('newSourceCardBtn').focus();
      });
      el('sourceCardSource').addEventListener('change', showSource);
      el('sourceCardForm').addEventListener('submit', submit);
      el('sourceCardsBackBtn').addEventListener('click', function () { el('sourceCardsBackInput').click(); });
      el('sourceCardsBackInput').addEventListener('change', function () {
        restoreFile(el('sourceCardsBackInput').files[0]);
        el('sourceCardsBackInput').value = '';
      });
      showTab(tab());
    }

    return { bind: bind, toggle: toggle, render: render };
  }

  root.WriteOnSourceCardsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
