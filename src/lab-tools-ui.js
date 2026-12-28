/*
 * Write_On's Lab tools (ADR 0037): the idea tools (prompt cards, scaffolds, the headline workshop and the shrink
 * ladder), the shelves (proof, the reader's own words, the swipe file) and Review ink (the Lab's findings as
 * ink on the page). A UI part: app.js builds the app context and calls install(app) once; what these places draw
 * and bind lives here, and every rule they follow lives in their gated logic modules (prompt-cards.js,
 * shelves.js, review-ink.js).
 */
(function (root) {
  'use strict';

  var Brief = root.WriteOnBrief;
  var Claims = root.WriteOnClaims;
  var Core = root.WriteOnCore;
  var Marketing = root.WriteOnMarketingChecks;
  var PieceKinds = root.WriteOnPieceKinds;
  var ProblemLog = root.WriteOnProblemLog;
  var PromptCards = root.WriteOnPromptCards;
  var Quotes = root.WriteOnQuotes;
  var ReviewInk = root.WriteOnReviewInk;
  var Shelves = root.WriteOnShelves;
  var ViewMode = root.WriteOnViewMode;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the idea tools and the shelves
   * it opens and fills, and the ink it draws, hides and redraws.
   */
  function install(app) {
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var bodyParagraphs = app.bodyParagraphs;
    var currentViewMode = app.currentViewMode;
    var draftKind = app.draftKind;
    var el = app.el;
    var findBlock = app.findBlock;
    var findBlockIndex = app.findBlockIndex;
    var focusBlock = app.focusBlock;
    var labButton = app.labButton;
    var labFindingCard = app.labFindingCard;
    var labWorthALook = app.labWorthALook;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var renderAiTakes = app.renderAiTakes;
    var renderPageBlocks = app.renderPageBlocks;
    var renderPositioning = app.renderPositioning;
    var renderProblems = app.renderProblems;
    var renderSingleBlock = app.renderSingleBlock;
    var saveSettings = app.saveSettings;
    var saveToStorage = app.saveToStorage;
    var syncSoon = app.syncSoon;
    var scheduleSave = app.scheduleSave;
    var showToast = app.showToast;
    var popoverIds = app.popoverIds;
    var state = app.state;
    var openAccessibleModal = app.modal.open;
    var closeAccessibleModal = app.modal.close;

    /* --------------------------------------------------------------------------
     * Idea tools (issue #42, CM9; src/prompt-cards.js): prompt cards, scaffolds, the headline
     * workshop and the shrink ladder. They open only when the author asks, and only while the
     * draft has the checks on. Nothing new is stored: takes are the heading's own, a card or a rung
     * goes to Overflow when the author keeps it, and the rungs otherwise last while the app is open.
     * ------------------------------------------------------------------------*/

    var ideas = { tab: 'cards', deck: 'clarity', index: 0, rungs: {}, kind: '' };

    /** When the draft's kind of piece differs from the last one opened, the cards start at its group (#147 TS1). */
    function ideasFollowKind() {
      var kind = draftKind(activeDoc());
      if (kind === ideas.kind) return;
      Object.assign(ideas, { kind: kind, deck: PieceKinds.deck(kind), index: 0 });
    }

    /** The scaffolds the draft's kind offers; with no kind, all of them. */
    function renderScaffolds() {
      var kind = draftKind(activeDoc());
      Array.prototype.forEach.call(el('ideasFrameworks').children, function (box) {
        box.classList.toggle('wo-hidden', !PieceKinds.offersFramework(kind, box.getAttribute('data-framework')));
      });
    }

    function openIdeas(trigger, tab) {
      if (!Brief.checksOn(activeMeta())) return;
      if (tab) ideas.tab = tab;
      ideasFollowKind();
      renderIdeas();
      openAccessibleModal('ideasModal', trigger);
    }

    function renderIdeas() {
      Array.prototype.forEach.call(document.querySelectorAll('[data-ideas-tab]'), function (btn) {
        var on = btn.getAttribute('data-ideas-tab') === ideas.tab;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', String(on));
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-ideas-panel]'), function (panel) {
        panel.classList.toggle('wo-hidden', panel.getAttribute('data-ideas-panel') !== ideas.tab);
      });
      var render = {
        cards: renderIdeaCard, scaffolds: renderScaffolds, headlines: renderWorkshop, ladder: renderLadder,
        proof: renderShelf, words: renderWords, swipe: renderShelf, problems: renderProblems, positioning: renderPositioning
      };
      render[ideas.tab]();
    }

    function renderIdeaCard() {
      Array.prototype.forEach.call(el('ideasDecks').children, function (btn) {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-deck') === ideas.deck));
      });
      var c = PromptCards.card(ideas.deck, ideas.index);
      el('ideasCardTitle').textContent = c.title;
      el('ideasCardTitle').classList.toggle('wo-hidden', !c.title);
      el('ideasCardText').textContent = c.text;
      var questions = el('ideasCardQuestions');
      questions.innerHTML = '';
      c.questions.forEach(function (q) {
        var li = document.createElement('li');
        li.textContent = q;
        questions.appendChild(li);
      });
      questions.classList.toggle('wo-hidden', !c.questions.length);
      el('ideasCardLine').textContent = c.line;
    }

    function stepIdeaCard(delta) {
      ideas.index = PromptCards.card(ideas.deck, ideas.index + delta).index;
      renderIdeaCard();
    }

    function keepInOverflow(text, message) {
      app.noteStepsLeft(activeDoc());
      activeDoc().overflow.unshift({ id: Core.nextId('ov'), text: text, createdAt: Date.now() });
      refreshStatsAndLabIndicators();
      saveToStorage();
      showToast(message);
    }

    function ideaButton(label, cls, onClick) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn ' + cls;
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    }

    function frameworkNode(f) {
      var box = document.createElement('div');
      box.className = 'wo-ideas-framework';
      box.setAttribute('data-framework', f.id);
      var heading = document.createElement('h3');
      heading.textContent = f.label;
      var list = document.createElement('ul');
      f.parts.forEach(function (p) {
        var li = document.createElement('li');
        var b = document.createElement('strong');
        b.textContent = p.heading + ': ';
        li.appendChild(b);
        li.appendChild(document.createTextNode(p.prompt));
        list.appendChild(li);
      });
      var insert = ideaButton('Insert', 'wo-btn-outline wo-btn-sm', function () { insertScaffold(f.id); });
      insert.setAttribute('aria-label', 'Insert ' + f.label);
      app.finishUi.changing(insert);
      [heading, list, insert].forEach(function (n) { box.appendChild(n); });
      return box;
    }

    /** The framework's headed blocks after the caret's paragraph (else at the end), as one undo step. */
    function insertScaffold(id) {
      var doc = activeDoc();
      var at = state.activeBlockId ? findBlockIndex(doc, state.activeBlockId) : -1;
      var pos = at === -1 ? doc.blocks.length : at + 1;
      var before = doc.blocks[pos - 1];
      var made = PromptCards.scaffold(id, PromptCards.headingAbove(doc.blocks, before ? before.id : null))
        .map(function (b) { return Core.createBlock(b.type, [b.text]); });
      pushUndoSnapshot();
      Array.prototype.splice.apply(doc.blocks, [pos, 0].concat(made));
      recordHistorySnapshot('Inserted a scaffold');
      closeAccessibleModal('ideasModal');
      renderPageBlocks();
      focusBlock(made[1].id, true);
      saveToStorage();
      showToast('Scaffold inserted: write under each heading');
    }

    function workshopBlock() {
      var doc = activeDoc();
      var id = PromptCards.workshopTarget(doc.blocks, state.activeBlockId);
      return id ? findBlock(doc, id) : null;
    }

    function takeHasClaim(text) {
      return Claims.find([{ id: 'take', text: text }]).some(function (c) { return c.kind !== 'figure'; });
    }

    function ideaCell(tr, text, rating) {
      var td = document.createElement('td');
      td.textContent = text;
      if (rating) td.setAttribute('data-rating', rating);
      tr.appendChild(td);
      return td;
    }

    function takeRow(r, i) {
      var tr = document.createElement('tr');
      tr.classList.toggle('is-showing', r.showing);
      ideaCell(tr, r.text);
      ideaCell(tr, String(r.chars), r.long ? 'long' : '').title = r.long ? 'Over 60: a search result cuts it' : '';
      ideaCell(tr, PromptCards.ratingLabel(r.benefit), r.benefit);
      ideaCell(tr, PromptCards.ratingLabel(r.specific), r.specific);
      var use = ideaCell(tr, r.showing ? 'Showing' : '');
      if (!r.showing) {
        var btn = ideaButton('Use', 'wo-btn-plain wo-btn-xs', function () { useTake(i); });
        btn.setAttribute('aria-label', 'Use take ' + (i + 1) + ' as the heading');
        app.finishUi.changing(btn);
        use.appendChild(btn);
      }
      return tr;
    }

    function renderWorkshop() {
      var blk = workshopBlock();
      var body = el('ideasTakesBody');
      body.innerHTML = '';
      el('ideasTakesWrap').classList.toggle('wo-hidden', !blk);
      el('ideasTakeForm').classList.toggle('wo-hidden', !blk);
      el('ideasAiTakes').classList.toggle('wo-hidden', !blk);
      if (!blk) {
        el('ideasWorkshopNote').textContent = 'Add a heading to the draft first: the workshop works on its takes.';
        return;
      }
      var clean = blk.variants.map(function (v) { return Core.resolveInlineClean(v); });
      var rows = PromptCards.takes(clean, blk.activeVariant, { claims: takeHasClaim });
      el('ideasWorkshopNote').textContent = PromptCards.workshopNote(rows.length);
      rows.forEach(function (r, i) { body.appendChild(takeRow(r, i)); });
      renderAiTakes(blk);
    }

    function headingChanged(blk) {
      renderSingleBlock(blk.id);
      scheduleSave();
      renderWorkshop();
    }

    function useTake(i) {
      var blk = workshopBlock();
      if (!blk) return;
      pushUndoSnapshot();
      blk.activeVariant = i;
      headingChanged(blk);
    }

    /** A take of the author's on the heading, kept as one of its takes; false when empty or already there. */
    function addTake(text) {
      var blk = workshopBlock();
      var t = String(text).trim();
      var key = t.toLowerCase();
      var there = blk.variants.some(function (v) { return Core.resolveInlineClean(v).trim().toLowerCase() === key; });
      if (!t || there) return false;
      pushUndoSnapshot();
      blk.variants.push(t);
      headingChanged(blk);
      return true;
    }

    function ladderTexts() {
      var id = activeDoc().id;
      if (!ideas.rungs[id]) ideas.rungs[id] = PromptCards.RUNGS.map(function () { return ''; });
      return ideas.rungs[id];
    }

    function rungNode(limit, i, texts) {
      var wrap = document.createElement('div');
      wrap.className = 'wo-ideas-rung';
      wrap.setAttribute('data-rung', String(limit));
      var label = document.createElement('label');
      label.setAttribute('for', 'ideasRung' + limit);
      label.textContent = limit + ' words';
      var ta = document.createElement('textarea');
      ta.id = 'ideasRung' + limit;
      ta.className = 'wo-setting-textarea';
      ta.rows = limit > 25 ? 3 : 2;
      ta.value = texts[i];
      var count = document.createElement('span');
      count.id = 'ideasRungCount' + limit;
      count.className = 'wo-ideas-rung-count';
      function update() {
        var r = PromptCards.rung(limit, ta.value);
        count.textContent = r.note;
        wrap.setAttribute('data-over', String(r.over));
      }
      ta.addEventListener('input', function () {
        texts[i] = ta.value;
        update();
      });
      var keep = ideaButton('Keep in Overflow', 'wo-btn-plain wo-btn-xs', function () {
        if (ta.value.trim()) keepInOverflow(ta.value.trim(), 'Kept the ' + limit + '-word version in Overflow');
      });
      update();
      [label, ta, count, keep].forEach(function (n) { wrap.appendChild(n); });
      return wrap;
    }

    function renderLadder() {
      el('ideasLadderNote').textContent = PromptCards.ladderNote(Core.computeDocumentStats(activeDoc()).activeWords);
      var box = el('ideasRungs');
      box.innerHTML = '';
      var texts = ladderTexts();
      PromptCards.RUNGS.forEach(function (limit, i) { box.appendChild(rungNode(limit, i, texts)); });
    }

    /* --------------------------------------------------------------------------
     * The shelves (issue #42, CM10; src/shelves.js): the proof shelf, the reader's own words and the
     * swipe file, three tabs in the idea tools. Each is kept on this device as a setting, for every
     * draft (the owner's "Storage" decision); signed in on the hosted app, they also sync with the
     * author's account (CM12, ADR 0015), and are sent nowhere else. A claim's card offers the
     * proof, a feature's card the reader's words; pasted notes are read for recurring phrases and
     * not kept. The panels' ids start with the shelf's name: proofForm, proofList, proofEmpty...
     * ------------------------------------------------------------------------*/

    function proofLine(e) {
      return [Shelves.kindLabel(e.kind), e.source].filter(Boolean).join(' · ');
    }

    var SHELVES = {
      proof: {
        setting: 'proofShelf', kept: Shelves.proofShelf, add: 'Add to the shelf', first: 'proofText',
        blank: { kind: 'result', text: '', source: '' },
        fields: { kind: 'proofKind', text: 'proofText', source: 'proofSource' },
        text: function (e) { return e.text; },
        line: proofLine
      },
      words: {
        setting: 'customerWords', kept: function (list) { return Shelves.customerWords(list.map(wordsOf)); }, add: 'Keep', first: 'wordsText', blank: '',
        fields: { text: 'wordsText' },
        text: function (e) { return e; },
        line: function () { return ''; }
      },
      swipe: {
        setting: 'swipeFile', kept: Shelves.swipeFile, add: 'Add to the file', first: 'swipeText',
        blank: { text: '', note: '' },
        fields: { text: 'swipeText', note: 'swipeNote' },
        text: function (e) { return e.text; },
        line: function (e) { return e.note; },
        more: function (e) {
          return ideaButton('Keep in Overflow', 'wo-btn-plain wo-btn-xs', function () { keepInOverflow(e.text, 'Line kept in Overflow'); });
        }
      },
      // The problem log (issue #147, TS3, P1; src/problem-log.js): shown ranked, how often × how painful × fit.
      problems: {
        setting: 'problemLog', kept: ProblemLog.list, add: 'Log it', first: 'problemsText',
        blank: { text: '', who: '', heard: 1, pain: 'costly', now: '', fit: 'fits' },
        fields: { text: 'problemsText', who: 'problemsWho', heard: 'problemsHeard', pain: 'problemsPain', now: 'problemsNow', fit: 'problemsFit' },
        text: function (e) { return e.text; },
        line: ProblemLog.line,
        order: function (list) { return ProblemLog.ranked(list); },
        more: function (e, index) {
          var btn = ideaButton('Heard again', 'wo-btn-plain wo-btn-xs', function () {
            setShelf('problems', ProblemLog.heardAgain(state.settings.problemLog, index));
          });
          btn.setAttribute('aria-label', 'Heard “' + e.text + '” again');
          return btn;
        }
      }
    };

    /** A shelf's entry as its words: a customer's words are an entry by themselves. */
    function wordsOf(entry) {
      return typeof entry === 'string' ? entry : entry.text;
    }

    // The entry each shelf's form is editing, by its key: another window or a sync may move it. None while it adds a new one.
    var shelfEditing = {};

    /** Where the entry being edited is on its shelf now; -1 for a new one, or one deleted elsewhere. */
    function editedAt(name) {
      return state.settings[SHELVES[name].setting].findIndex(function (e) { return Shelves.keyOf(e) === shelfEditing[name]; });
    }

    /** Each field of a shelf's form: `each`(the field, `entry`'s text for it, its name). */
    function eachShelfField(name, entry, each) {
      var fields = SHELVES[name].fields;
      Object.keys(fields).forEach(function (f) { each(el(fields[f]), String(f === 'text' ? wordsOf(entry) : entry[f]), f); });
    }

    /** What the shelf's form says: a field not edited is `entry`'s as it is now, if there is one. */
    function readShelfForm(name, entry) {
      var out = {};
      eachShelfField(name, entry || {}, function (field, now, f) { out[f] = entry && !app.fields.edited(field) ? now : field.value; });
      return out;
    }

    /** The tab's lists as another window or a sync has left them, and the entry open in each form. */
    function shelvesCame() {
      Object.keys(SHELVES).forEach(function (name) {
        var entry = state.settings[SHELVES[name].setting][editedAt(name)];
        if (entry) eachShelfField(name, entry, function (field, text) { app.fields.follow([field], [text]); });
      });
      if (SHELVES[ideas.tab] || ideas.tab === 'positioning') app.fields.keeping('ideasModal', renderIdeas);
    }

    /** Keep the shelf, normalised, as a setting; then redraw its tab and the Lab's cards that offer it. Signed in, it syncs (CM12). */
    function setShelf(name, list) {
      state.settings[SHELVES[name].setting] = SHELVES[name].kept(list);
      saveSettings();
      refreshStatsAndLabIndicators();
      renderIdeas();
      syncSoon();
    }

    function shelfForm(name, index) {
      var shelf = SHELVES[name];
      var entry = index >= 0 ? state.settings[shelf.setting][index] : shelf.blank;
      shelfEditing[name] = index >= 0 ? Shelves.keyOf(entry) : null;
      eachShelfField(name, entry, app.fields.draw);
      el(name + 'SaveBtn').textContent = index >= 0 ? 'Save' : shelf.add;
      el(name + 'CancelBtn').classList.toggle('wo-hidden', index < 0);
    }

    function shelfFormEdited(name) {
      return Object.keys(SHELVES[name].fields).some(function (f) { return app.fields.edited(el(SHELVES[name].fields[f])); });
    }

    function saveShelfForm(name) {
      var shelf = SHELVES[name];
      var list = state.settings[shelf.setting];
      var at = editedAt(name);
      var entry = shelf.kept([readShelfForm(name, list[at])])[0];
      if (!entry) return;
      // Deleted elsewhere: it stays deleted, unless it was edited here.
      var gone = Boolean(shelfEditing[name]) && at === -1 && !shelfFormEdited(name);
      shelfForm(name, -1);
      setShelf(name, gone ? list : Shelves.withEntry(list, at, entry));
    }

    function shelfItem(name, entry, index) {
      var shelf = SHELVES[name];
      var li = document.createElement('li');
      li.className = 'wo-shelf-item';
      li.appendChild(handText('p', 'wo-shelf-text', shelf.text(entry)));
      if (shelf.line(entry)) li.appendChild(handText('p', 'wo-shelf-line', shelf.line(entry)));
      var acts = document.createElement('div');
      acts.className = 'wo-shelf-actions';
      var edit = ideaButton('Edit', 'wo-btn-plain wo-btn-xs', function () {
        shelfForm(name, index);
        el(shelf.first).focus();
      });
      edit.setAttribute('aria-label', 'Edit “' + shelf.text(entry) + '”');
      var del = ideaButton('Delete', 'wo-btn-plain wo-btn-xs', function () {
        shelfForm(name, -1);
        setShelf(name, Shelves.withoutEntry(state.settings[shelf.setting], index));
      });
      del.setAttribute('aria-label', 'Delete “' + shelf.text(entry) + '”');
      [edit, del].concat(shelf.more ? [shelf.more(entry, index)] : []).forEach(function (b) { acts.appendChild(b); });
      li.appendChild(acts);
      return li;
    }

    /** A shelf's entries in its order (the problem log ranked), each with its place in the stored list. */
    function shelfRows(name, list) {
      if (SHELVES[name].order) return SHELVES[name].order(list);
      return list.map(function (entry, index) { return { entry: entry, index: index }; });
    }

    function renderShelfList(name) {
      var list = state.settings[SHELVES[name].setting];
      var holder = el(name + 'List');
      holder.innerHTML = '';
      shelfRows(name, list).forEach(function (r) { holder.appendChild(shelfItem(name, r.entry, r.index)); });
      el(name + 'Empty').classList.toggle('wo-hidden', list.length > 0);
    }

    function renderShelf() {
      renderShelfList(ideas.tab);
    }

    function briefProblem() {
      return (Brief.forChecks(activeMeta()) || {}).problem || '';
    }

    function renderWords() {
      var problem = briefProblem();
      el('wordsProblem').textContent = problem
        ? 'Their problem, in the brief: “' + problem + '”. A feature’s card offers it first.'
        : 'Put the reader’s problem in the brief, in their words, and a feature’s card offers it first.';
      renderRecurring();
      renderShelfList('words');
    }

    /** The phrases recurring in the pasted notes, less those kept, each with how often and Keep. */
    function renderRecurring() {
      var holder = el('wordsRecurring');
      holder.innerHTML = '';
      var kept = state.settings.customerWords.map(function (w) { return w.toLowerCase(); });
      Shelves.recurring(el('wordsNotes').value).filter(function (p) { return kept.indexOf(p.phrase) === -1; }).forEach(function (p) {
        var li = document.createElement('li');
        li.className = 'wo-shelf-item wo-shelf-found';
        li.appendChild(handText('span', 'wo-shelf-phrase', p.phrase + ' ×' + p.count));
        li.appendChild(ideaButton('Keep “' + p.phrase + '”', 'wo-btn-outline wo-btn-xs', function () {
          setShelf('words', Shelves.withEntry(state.settings.customerWords, -1, p.phrase));
        }));
        holder.appendChild(li);
      });
    }

    /* --------------------------------------------------------------------------
     * Review ink (issue #42, CM7; src/review-ink.js): the Lab's findings as ink on
     * the page in Review, for a draft with its checks on, once Settings chooses By hand
     * ------------------------------------------------------------------------*/

    var SVG_NS = 'http://www.w3.org/2000/svg';

    /** Whether the ink would show for the open draft, Esc aside. */
    function handInkWanted(doc) {
      return ReviewInk.shows({
        review: ViewMode.shows(currentViewMode(), 'lab'), style: state.settings.reviewNotes,
        checksOn: Boolean(doc && Brief.checksOn(doc.meta)), hidden: false
      });
    }

    function handText(tag, className, text) {
      var node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      return node;
    }

    /** A note's number, its figures and the oval round them, drawn once they are measured (ringNumbers). */
    function handNumber(n) {
      var span = handText('span', 'wo-hand-n', '');
      span.appendChild(handText('span', 'wo-hand-figures', String(n)));
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('focusable', 'false');
      span.appendChild(svg);
      return span;
    }

    /** Size each number's oval to its figures as they stand on the page (CM7b, 5A): clear of them by 3 px. */
    function ringNumbers(list) {
      Array.prototype.forEach.call(list.querySelectorAll('.wo-hand-n'), function (span, i) {
        var figures = span.firstChild;
        var size = parseFloat(window.getComputedStyle(figures).fontSize) || 0;
        var oval = ReviewInk.oval({ width: figures.getBoundingClientRect().width, height: size * ReviewInk.FIGURE_HEIGHT }, i + 1);
        var svg = span.lastChild;
        svg.setAttribute('width', String(oval.width));
        svg.setAttribute('height', String(oval.height));
        svg.innerHTML = '';
        svgPath(svg, oval.d, 'wo-hand-oval');
        span.style.width = oval.width + 'px';
      });
    }

    /** One note: a button with its number, its question and its source's tag; it opens its tidy card. */
    function handNoteItem(note) {
      var li = document.createElement('li');
      li.className = 'wo-hand-item';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-hand-note';
      btn.setAttribute('data-key', note.key);
      var open = state.handCard === note.key;
      btn.setAttribute('aria-expanded', String(open));
      btn.appendChild(handNumber(note.n));
      btn.appendChild(handText('span', 'wo-hand-q', note.question));
      btn.appendChild(handText('span', 'wo-hand-tag', note.source));
      btn.addEventListener('click', function () {
        state.handCard = state.handCard === note.key ? null : note.key;
        renderHandInk();
      });
      li.appendChild(btn);
      if (open) {
        var card = document.createElement('div');
        card.className = 'wo-hand-card';
        card.appendChild(labFindingCard(note.finding));
        li.appendChild(card);
      }
      return li;
    }

    /** Draw the ink for the open draft, or clear it: the notes, the tally line, then the marks. */
    function renderHandInk() {
      var box = el('handInk');
      var doc = activeDoc();
      var wanted = Boolean(doc) && handInkWanted(doc);
      box.innerHTML = '';
      box.className = 'wo-hand-ink wo-pen-' + state.settings.reviewPen;
      if (!wanted || state.handInkHidden) {
        if (wanted) box.appendChild(labButton('Show the ink (hidden with Esc)', 'wo-btn-plain wo-hand-show', showHandInk));
        box.classList.toggle('wo-hidden', !wanted);
        return;
      }
      var findings = labWorthALook();
      var notes = ReviewInk.notes(findings);
      if (!notes.some(function (n) { return n.key === state.handCard; })) state.handCard = null;
      var list = document.createElement('ol');
      list.className = 'wo-hand-notes';
      notes.forEach(function (note) { list.appendChild(handNoteItem(note)); });
      box.appendChild(list);
      ringNumbers(list);
      var tally = document.createElement('p');
      tally.className = 'wo-hand-tally';
      var counts = Marketing.youAndWe(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes });
      ReviewInk.tally(findings, counts).forEach(function (t) { tally.appendChild(handText('span', '', t)); });
      box.appendChild(tally);
      drawHandInk(box, list, notes);
    }

    function showHandInk() {
      state.handInkHidden = false;
      renderHandInk();
    }

    /** Settings' choice of notes and pen: stored, and the ink drawn again, shown afresh. */
    function setReviewNotes(style, pen) {
      state.settings.reviewNotes = style;
      state.settings.reviewPen = pen;
      state.handInkHidden = false;
      saveSettings();
      renderHandInk();
    }

    function anyPopoverOpen() {
      return popoverIds().some(function (id) { return el(id) && !el(id).classList.contains('wo-hidden'); }) ||
        !el('selectionToolbar').classList.contains('wo-hidden');
    }

    /** Esc: an open card closes first; then, with nothing else open, the ink hides. False when Esc is for something else. */
    function escapeHandInk() {
      if (state.handCard) {
        state.handCard = null;
        renderHandInk();
        return true;
      }
      if (state.handInkHidden || anyPopoverOpen() || !handInkWanted(activeDoc())) return false;
      state.handInkHidden = true;
      renderHandInk();
      return true;
    }

    /** A paragraph's text nodes, in order. */
    function textNodesOf(node) {
      var walker = document.createTreeWalker(node, 4);
      var out = [];
      while (walker.nextNode()) out.push(walker.currentNode);
      return out;
    }

    function relRect(r, origin) {
      return { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top };
    }

    /** Where a phrase sits in a paragraph, a rect a line, relative to origin; none when it isn't there as typed. */
    function phraseRects(editable, phrase, origin) {
      var nodes = textNodesOf(editable);
      var at = ReviewInk.locate(nodes.map(function (t) { return t.nodeValue; }), phrase);
      var range = document.createRange();
      if (!at || !range.getClientRects) return [];
      range.setStart(nodes[at.start.node], at.start.offset);
      range.setEnd(nodes[at.end.node], at.end.offset);
      return Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; }).map(function (r) {
        return relRect(r, origin);
      });
    }

    /**
     * The left of whatever stands left of a paragraph's text (CM7b, 4A): its handle or takes counter
     * in the gutter, its list bullet or number, else the text itself; relative to origin.
     */
    function gutterLeft(editable, origin) {
      var parts = editable.closest('.wo-block').querySelectorAll('.wo-block-gutter > *, .wo-list-marker');
      return Array.prototype.reduce.call(parts, function (left, part) {
        var r = part.getBoundingClientRect();
        return r.width > 0 ? Math.min(left, r.left - origin.left) : left;
      }, editable.getBoundingClientRect().left - origin.left);
    }

    /** A note's marks, as SVG paths, and the point its arrow goes to; null when its paragraph isn't on the page. */
    function handMarks(note, origin) {
      var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + note.blockId + '"] .wo-editable');
      if (!editable) return null;
      var rects = [];
      if (note.mark !== 'bracket') {
        note.phrases.forEach(function (p) { rects = rects.concat(phraseRects(editable, p, origin)); });
      }
      if (!rects.length) {
        var block = relRect(editable.getBoundingClientRect(), origin);
        var x = gutterLeft(editable, origin) - 8;
        return { paths: [ReviewInk.rule(block, x, note.n)], to: { x: x, y: block.top + 12 } };
      }
      var draw = ReviewInk[note.mark];
      return {
        paths: rects.map(function (r, i) { return draw(r, note.n + i); }),
        to: { x: rects[0].right + 4, y: rects[0].top + (rects[0].bottom - rects[0].top) / 2 }
      };
    }

    function svgPath(svg, d, className) {
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', className);
      svg.appendChild(path);
    }

    function svgNumber(svg, n, at) {
      var text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', String(at.x + 2));
      text.setAttribute('y', String(at.y - 6));
      text.setAttribute('class', 'wo-hand-num');
      text.textContent = String(n);
      svg.appendChild(text);
    }

    /** The author's own margin notes, as obstacles down the margin, relative to origin. */
    function authorNotesInMargin(origin, pageRight) {
      var bodies = el('editorContainer').querySelectorAll('.wo-note-body');
      return Array.prototype.map.call(bodies, function (b) { return relRect(b.getBoundingClientRect(), origin); })
        .filter(function (r) { return r.right > pageRight - origin.left; });
    }

    /** The room beside the page, up to the window's edge or an open panel's (slice U9). */
    function inkRoom(page) {
      var panels = Array.prototype.map.call(document.querySelectorAll('.wo-drawer:not(.wo-hidden)'), function (d) {
        return d.getBoundingClientRect();
      });
      return ReviewInk.room(page.right, document.documentElement.clientWidth, panels);
    }

    /**
     * Measure the page and draw: the marks on the words, then, where there is room beside the page,
     * the notes stacked down the margin with arrows to their marked lines, ending in the gutter so
     * they never cross the text; else the notes at the page's
     * foot, and a number by each mark.
     */
    function drawHandInk(box, list, notes) {
      var origin = box.getBoundingClientRect();
      var page = el('pageView').getBoundingClientRect();
      var room = inkRoom(page);
      var inMargin = ReviewInk.placement(room) === 'margin';
      box.classList.toggle('is-margin', inMargin);
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'wo-hand-svg');
      svg.setAttribute('aria-hidden', 'true');
      box.insertBefore(svg, box.firstChild);
      var items = list.children;
      var placed = [];
      notes.forEach(function (note, i) {
        var marks = handMarks(note, origin);
        if (!marks) return;
        marks.paths.forEach(function (d) { svgPath(svg, d, 'wo-hand-mark'); });
        if (!inMargin) svgNumber(svg, note.n, marks.to);
        placed.push({ item: items[i], to: marks.to });
      });
      if (!inMargin) return;
      placed.sort(function (a, b) { return a.to.y - b.to.y; });
      var left = page.right - origin.left + 28;
      var gutter = el('editorContainer').getBoundingClientRect().right - origin.left + 8;
      box.style.setProperty('--wo-hand-left', left + 'px');
      box.style.setProperty('--wo-hand-width', Math.min(260, room - 48) + 'px');
      var tops = ReviewInk.stack(placed.map(function (p) {
        return { top: p.to.y - 14, height: p.item.offsetHeight };
      }), authorNotesInMargin(origin, page.right), 10);
      placed.forEach(function (p, i) {
        p.item.style.top = tops[i] + 'px';
        svgPath(svg, ReviewInk.arrow({ x: left - 6, y: tops[i] + 14 }, { x: Math.max(gutter, p.to.x), y: p.to.y }), 'wo-hand-arrow');
      });
    }

    app.fields.whenListsCome(shelvesCame);

    /** Draw the ink again once the window settles at a new size. */
    function bindHandInk() {
      var queued = false;
      window.addEventListener('resize', function () {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(function () {
          queued = false;
          renderHandInk();
        });
      });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(renderHandInk);
    }

    return {
      ideas: ideas,
      openIdeas: openIdeas,
      renderIdeas: renderIdeas,
      renderIdeaCard: renderIdeaCard,
      stepIdeaCard: stepIdeaCard,
      keepInOverflow: keepInOverflow,
      ideaButton: ideaButton,
      frameworkNode: frameworkNode,
      workshopBlock: workshopBlock,
      renderWorkshop: renderWorkshop,
      addTake: addTake,
      proofLine: proofLine,
      SHELVES: SHELVES,
      setShelf: setShelf,
      shelfForm: shelfForm,
      saveShelfForm: saveShelfForm,
      renderShelfList: renderShelfList,
      briefProblem: briefProblem,
      renderRecurring: renderRecurring,
      SVG_NS: SVG_NS,
      handText: handText,
      renderHandInk: renderHandInk,
      setReviewNotes: setReviewNotes,
      escapeHandInk: escapeHandInk,
      textNodesOf: textNodesOf,
      relRect: relRect,
      gutterLeft: gutterLeft,
      svgPath: svgPath,
      bindHandInk: bindHandInk
    };
  }

  root.WriteOnLabToolsUi = { install: install };
})(globalThis);
