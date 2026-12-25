/*
 * Write_On's Readwise picker (stream #293, slice C3b; docs/adr/0070 and 0069): "From Readwise…" in
 * the Sources tab, on the hosted app for a signed-in writer. A dialog: search the library, choose
 * a source, tick its highlights, add them to this essay as source cards. A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once; the rules and every word
 * are src/readwise.js, the cards src/source-cards.js. Every read goes to Write_On's own server,
 * which asks Readwise: this page never does. Ticks are kept as the writer moves between sources,
 * and the foot counts them all. A highlight that is already a card in the essay can't be ticked.
 * On a phone the two columns are two steps: the sources, then one source's highlights with Back.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Cards = root.WriteOnSourceCards;
  var Readwise = root.WriteOnReadwise;

  var MODAL = 'readwisePickerModal';
  // How long the box waits after a key before it searches: the server allows a writer sixty reads a minute.
  var SEARCH_PAUSE_MS = 300;
  var MOVES = { ArrowUp: -1, ArrowDown: 1 };

  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  /** What the picker holds while it is open; made again each time it opens. */
  function fresh() {
    return {
      found: null, // the last search's answer: { sources, matched, total }
      chosen: null, // the source whose highlights show
      shown: null, // its highlights as read: { source, highlights }
      read: {}, // what was read of each source while the picker is open, by its id
      picks: {}, // the ticked highlights, of every source: { highlightId: { source, highlight, at } }
      turn: { sources: 0, highlights: 0 }, // only the latest answer of each read is drawn
      drawn: { sources: '', highlights: '' } // what each list was last drawn from
    };
  }

  function install(app) {
    var el = app.el;
    var state = app.state;
    var account = app.accountUi.account;
    var view = fresh();
    var pause = null;

    /** Each read leaves its promise here, for the journeys to wait on. */
    function work(promise) {
      state.readwiseReady = promise;
      return promise;
    }

    function isOpen() {
      return !el(MODAL).classList.contains('wo-hidden');
    }

    /* What can go wrong, said where it happens ----------------------------------------------- */

    function toConnections() {
      close();
      if (el('settingsModal').classList.contains('wo-hidden')) {
        app.modal.closePopovers();
        app.syncSettingsModalFields();
        app.modal.open('settingsModal', el('fromReadwiseBtn'));
      }
      app.showSettingsSection(el('settingsTab-connections'));
    }

    /** A pane's failure in words with its one way on (Connections, or the same read again); none clears it. */
    function problem(pane, failure, again) {
      el('readwise' + pane + 'Problem').classList.toggle('wo-hidden', !failure);
      el('readwise' + pane + 'Said').textContent = failure ? failure.message : '';
      if (!failure) return;
      var act = el('readwise' + pane + 'Act');
      act.textContent = failure.connect ? 'Open Connections' : 'Try again';
      act.onclick = failure.connect ? toConnections : again;
    }

    /** A failed read: a session the server ended signs the page out; the words go in the pane. */
    function failed(pane, result, again) {
      app.accountUi.serverFailed(result, function (r) { problem(pane, r, again); });
    }

    /* The foot --------------------------------------------------------------------------------- */

    function picked() {
      return Object.keys(view.picks).map(function (id) { return view.picks[id]; });
    }

    function drawFoot() {
      var n = picked().length;
      el('readwiseChosen').textContent = Readwise.chosenLine(n);
      el('readwiseAddBtn').textContent = Readwise.addLabel(n);
      el('readwiseAddBtn').disabled = n === 0;
    }

    /* A source's highlights ---------------------------------------------------------------------- */

    function taken() {
      return Readwise.taken(Cards.read(app.activeDoc()).cards);
    }

    function meta(highlight, isCard) {
      return [Readwise.place(highlight), isCard ? 'Already a card in this essay' : ''].filter(Boolean).join(' \u00b7 ');
    }

    function tick(source, highlight, at, on) {
      if (on) view.picks[highlight.id] = { source: source, highlight: highlight, at: at };
      else delete view.picks[highlight.id];
      drawFoot();
    }

    function buildHighlight(source, highlight, at, isCard) {
      var item = node('li', 'wo-rw-highlight' + (isCard ? ' is-card' : ''));
      var label = node('label');
      var box = node('input');
      box.type = 'checkbox';
      box.disabled = isCard;
      box.checked = !isCard && Boolean(view.picks[highlight.id]);
      box.addEventListener('change', function () { tick(source, highlight, at, box.checked); });
      var says = node('span', 'wo-rw-highlight-says');
      says.appendChild(node('span', 'wo-rw-highlight-text', highlight.text));
      if (highlight.note) says.appendChild(node('span', 'wo-rw-highlight-note', 'Note: ' + highlight.note));
      var under = meta(highlight, isCard);
      if (under) says.appendChild(node('span', 'wo-rw-highlight-meta', under));
      label.appendChild(box);
      label.appendChild(says);
      item.appendChild(label);
      return item;
    }

    /** The highlights' list, drawn only when what it shows has changed (a tick is the box's own). */
    function drawHighlights() {
      var list = el('readwiseHighlightList');
      var shown = view.shown || { source: { id: null }, highlights: [] };
      var cards = taken();
      var shows = JSON.stringify([shown.source.id, shown.highlights.map(function (h) { return [h.id, Boolean(cards[h.id])]; })]);
      if (shows === view.drawn.highlights) return;
      view.drawn.highlights = shows;
      list.innerHTML = '';
      shown.highlights.forEach(function (highlight, at) {
        list.appendChild(buildHighlight(shown.source, highlight, at, Boolean(cards[highlight.id])));
      });
    }

    /** The right-hand pane's head: the chosen source and what is known of it; before one is chosen, what to do. */
    function drawHead(line) {
      el('readwiseSourceTitle').textContent = view.chosen ? view.chosen.title || 'Untitled' : '';
      el('readwiseSourceLine').textContent = view.chosen ? line : 'Choose a source to see its highlights.';
    }

    function showHighlights(result) {
      view.read[result.source.id] = result;
      view.shown = result;
      el('readwiseHighlightList').removeAttribute('aria-busy');
      drawHead(Readwise.headLine(result.source, result.highlights.length));
      drawHighlights();
    }

    function readHighlights() {
      var source = view.chosen;
      var turn = (view.turn.highlights += 1);
      problem('Highlights', null);
      if (view.read[source.id]) return showHighlights(view.read[source.id]);
      view.shown = null;
      drawHighlights();
      el('readwiseHighlightList').setAttribute('aria-busy', 'true');
      drawHead('Reading its highlights\u2026');
      return work(Readwise.highlights(account.api, source.id).then(function (result) {
        if (turn !== view.turn.highlights || !isOpen()) return;
        if (result.ok) return showHighlights(result);
        el('readwiseHighlightList').removeAttribute('aria-busy');
        drawHead('');
        failed('Highlights', result, readHighlights);
      }));
    }

    /* The sources -------------------------------------------------------------------------------- */

    function options() {
      return Array.prototype.slice.call(el('readwiseSourceList').children);
    }

    /** The list's one Tab stop is the chosen source, or its first. */
    function markChosen() {
      var all = options();
      var id = view.chosen ? String(view.chosen.id) : null;
      var stop = all.filter(function (option) { return option.dataset.sourceId === id; })[0] || all[0];
      all.forEach(function (option) {
        option.setAttribute('aria-selected', option.dataset.sourceId === id ? 'true' : 'false');
        option.tabIndex = option === stop ? 0 : -1;
      });
    }

    function step(name) {
      el(MODAL).setAttribute('data-step', name);
    }

    /** Choose a source: its highlights are read (once), and on a phone they become the step shown. */
    function choose(source) {
      view.chosen = source;
      markChosen();
      step('highlights');
      if (app.phoneWidth()) el('readwiseSourceTitle').focus();
      return readHighlights();
    }

    function back() {
      step('sources');
      var chosen = options().filter(function (option) { return option.tabIndex === 0; })[0];
      (chosen || el('readwiseSearch')).focus();
    }

    function onOptionKey(ev, source) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        return void choose(source);
      }
      var all = options();
      var at = all.indexOf(ev.currentTarget);
      var to = ev.key === 'Home' ? 0 : ev.key === 'End' ? all.length - 1 : at + (MOVES[ev.key] || 0);
      if (to === at || !all[to]) return;
      ev.preventDefault();
      all[to].focus();
    }

    function buildSource(source) {
      var option = node('div', 'wo-rw-source');
      option.setAttribute('role', 'option');
      option.dataset.sourceId = String(source.id);
      option.appendChild(node('span', 'wo-rw-source-title', source.title || 'Untitled'));
      option.appendChild(node('span', 'wo-rw-source-line', Readwise.sourceLine(source)));
      option.addEventListener('click', function () { choose(source); });
      option.addEventListener('keydown', function (ev) { onOptionKey(ev, source); });
      return option;
    }

    /** The sources' list, drawn only when the sources in it have changed. */
    function drawSources(sources) {
      var list = el('readwiseSourceList');
      var shows = JSON.stringify(sources);
      if (shows !== view.drawn.sources) {
        view.drawn.sources = shows;
        list.innerHTML = '';
        sources.forEach(function (source) { list.appendChild(buildSource(source)); });
      }
      markChosen();
    }

    function settledSearch(result, q) {
      el('readwiseSourceList').removeAttribute('aria-busy');
      if (!result.ok) {
        el('readwiseMatchLine').textContent = '';
        drawSources([]);
        return failed('Sources', result, search);
      }
      view.found = result;
      el('readwiseMatchLine').textContent = Readwise.matchLine(result, q);
      drawSources(result.sources);
    }

    /** Ask for the sources that match the box now. The list stays as it is until the answer comes, so nothing jumps. */
    function search() {
      clearTimeout(pause);
      if (!isOpen()) return null; // closed with Esc while the box was still waiting
      var q = el('readwiseSearch').value;
      var turn = (view.turn.sources += 1);
      problem('Sources', null);
      el('readwiseMatchLine').textContent = view.found ? 'Searching\u2026' : 'Reading your Readwise library\u2026';
      el('readwiseSourceList').setAttribute('aria-busy', 'true');
      return work(Readwise.sources(account.api, q).then(function (result) {
        if (turn === view.turn.sources && isOpen()) settledSearch(result, q);
      }));
    }

    function searchSoon() {
      clearTimeout(pause);
      pause = setTimeout(search, SEARCH_PAUSE_MS);
    }

    /* Opening, adding, closing ------------------------------------------------------------------- */

    function close() {
      clearTimeout(pause);
      if (isOpen()) app.modal.close(MODAL);
    }

    function open() {
      view = fresh();
      el('readwiseSearch').value = '';
      el('readwiseSourceList').innerHTML = '';
      el('readwiseHighlightList').innerHTML = '';
      problem('Highlights', null);
      step('sources');
      drawHead('');
      drawFoot();
      app.modal.closePopovers();
      app.modal.open(MODAL, el('fromReadwiseBtn'));
      el('readwiseSearch').focus();
      return search();
    }

    function cardsChanged() {
      app.saveToStorage();
      app.sourceCardsUi.render();
    }

    /** The cards an add made, taken out again (the toast's Undo): those still in the draft that is on the page. */
    function takeBack(made) {
      var doc = app.activeDoc();
      made.forEach(function (card) { Cards.remove(doc, card.id); });
      cardsChanged();
    }

    /** The ticked highlights become cards of the draft that is on the page now; the Sources tab shows them. */
    function add() {
      var made = Readwise.importInto(app.activeDoc(), picked(), Date.now(), Core.nextId);
      close();
      if (!made.length) return;
      app.saveToStorage();
      app.sourceCardsUi.toggle('sources', true);
      app.showToast(Readwise.addedLine(made.length), { label: 'Undo', run: function () { takeBack(made); } });
    }

    /** "From Readwise…": the picker, or Settings' Connections while the account is known not to be connected. */
    function start() {
      if (app.readwise.disconnected()) return toConnections();
      return open();
    }

    function bind() {
      el('fromReadwiseBtn').addEventListener('click', start);
      el('readwisePickerClose').addEventListener('click', close);
      el('readwisePickerCancel').addEventListener('click', close);
      el('readwiseBackBtn').addEventListener('click', back);
      el('readwiseAddBtn').addEventListener('click', add);
      el('readwiseSearch').addEventListener('input', searchSoon);
      el('readwiseSearch').addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        search();
      });
    }

    bind();
    return { open: open };
  }

  root.WriteOnReadwisePickerUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
