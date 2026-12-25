/*
 * Write_On's Plan checks in the Lab (ADR 0037; stream #188, app-split step 6 part 17): experiment
 * cards, who else reads this (its rows in the brief and the Lab's list) and estimate pads.
 * A UI part: app.js builds the app context and calls install(app) once, before the Lab drawer's.
 */
(function (root) {
  'use strict';

  var Brief = root.WriteOnBrief;
  var Core = root.WriteOnCore;
  var Estimates = root.WriteOnEstimates;
  var Experiments = root.WriteOnExperiments;
  var PieceKinds = root.WriteOnPieceKinds;
  var Readers = root.WriteOnReaders;

  /** The part, wired to the app context. Returns what app.js calls. */
  function install(app) {
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var askAiReader = app.askAiReader;
    var draftKind = app.draftKind;
    var el = app.el;
    var findBlockIndex = app.findBlockIndex;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var focusBlock = app.focusBlock;
    var labButton = app.labButton;
    var openBrief = app.openBrief;
    var plainParagraphs = app.plainParagraphs;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var renderPageBlocks = app.renderPageBlocks;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var showToast = app.showToast;
    var state = app.state;

    /*
     * Plan checks in the Lab (issue #147, slice TS2): experiment cards (src/experiments.js), who else
     * reads this (src/readers.js) and estimate pads (src/estimates.js). Shown only while the draft has
     * the checks on. The cards and the readers live in the draft's own record (doc.meta.experiments,
     * doc.meta.readers: the owner's decision of 15 December 2026), only what says something; a pad
     * is the draft's own text, a fenced ```estimate block. They ask questions and never rewrite.
     * ------------------------------------------------------------------------*/

    var plan = { drawn: '' };

    function setPlanMeta(key, kept) {
      var meta = activeMeta();
      delete meta[key];
      Object.assign(meta, kept);
      scheduleSave();
    }

    /** The cards being written: those stored and any empty one just added (kept only while open). */
    function planCards() {
      var doc = activeDoc();
      var stored = Experiments.list(doc.meta.experiments);
      if (plan.cardsFor !== doc.id || JSON.stringify(Experiments.list(plan.cards)) !== JSON.stringify(stored)) plan.cards = stored;
      plan.cardsFor = doc.id;
      return plan.cards;
    }

    /** What the cards show: the draft and its cards; drawn again only when that changes elsewhere. */
    function planKey(doc) {
      return doc.id + JSON.stringify(plan.cards);
    }

    function setPlanCards(cards) {
      plan.cards = cards;
      setPlanMeta('experiments', Experiments.metaFields({ experiments: cards }));
    }

    function planField(label, hint, value, onInput) {
      var wrap = document.createElement('label');
      wrap.className = 'wo-plan-field';
      var name = document.createElement('span');
      name.textContent = label;
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'wo-setting-textarea';
      input.placeholder = hint;
      input.value = value;
      input.addEventListener('input', function () { onInput(input.value); });
      wrap.appendChild(name);
      wrap.appendChild(input);
      return { wrap: wrap, input: input };
    }

    function questionList(questions) {
      var list = document.createElement('ul');
      list.className = 'wo-plan-questions';
      questions.forEach(function (q) {
        var li = document.createElement('li');
        li.textContent = q;
        list.appendChild(li);
      });
      return list;
    }

    function experimentCard(card) {
      var item = document.createElement('li');
      item.className = 'wo-plan-card';
      item.setAttribute('data-card-id', card.id);
      Experiments.FIELDS.forEach(function (f) {
        var field = planField(f.label, f.hint, card[f.id], function (value) {
          setPlanCards(Experiments.change(plan.cards, card.id, f.id, value));
          plan.drawn = planKey(activeDoc());
          renderPlanCounts();
        });
        field.input.setAttribute('data-field', f.id);
        item.appendChild(field.wrap);
      });
      item.appendChild(questionList([]));
      var remove = labButton('Remove', 'wo-btn-plain wo-plan-remove', function () {
        setPlanCards(Experiments.remove(plan.cards, card.id));
        renderPlan();
      });
      remove.setAttribute('aria-label', 'Remove this experiment card');
      item.appendChild(remove);
      return item;
    }

    function addExperimentCard() {
      var cards = Experiments.add(planCards());
      setPlanCards(cards);
      renderPlan();
      var input = el('planExperimentsList').querySelector('[data-card-id="' + cards[cards.length - 1].id + '"] [data-field="belief"]');
      if (input) input.focus();
    }

    function readerRow(row) {
      var role = Readers.ROLES.filter(function (r) { return r.id === row.role; })[0];
      var box = document.createElement('div');
      box.className = 'wo-plan-reader';
      var name = document.createElement('span');
      name.className = 'wo-plan-role';
      name.textContent = role.label;
      box.appendChild(name);
      [['who', role.hint], ['cares', 'What they care about']].forEach(function (pair) {
        var input = document.createElement('input');
        input.type = 'text';
        input.className = 'wo-setting-textarea';
        input.placeholder = pair[1];
        input.value = row[pair[0]];
        input.setAttribute('data-field', pair[0]);
        input.id = 'briefReader-' + row.role + '-' + pair[0];
        input.setAttribute('aria-label', role.label + ': ' + (pair[0] === 'who' ? 'who' : 'what they care about'));
        input.addEventListener('input', function () {
          var rows = Readers.change(activeMeta().readers, row.role, pair[0], input.value);
          setPlanMeta('readers', Readers.metaFields({ readers: rows }));
        });
        box.appendChild(input);
      });
      return box;
    }

    /** The brief's rows for who else reads this (TS2), drawn as the brief opens; shown by kind (syncBriefKind). */
    function renderBriefReaders() {
      var rows = el('briefReadersRows');
      rows.innerHTML = '';
      Readers.rows(activeMeta().readers).forEach(function (r) { rows.appendChild(readerRow(r)); });
    }

    /** The cards, drawn again only for another draft or another set of cards, so typing keeps its place. */
    function renderPlanInputs() {
      var doc = activeDoc();
      var cards = planCards();
      var key = planKey(doc);
      if (plan.drawn === key) return;
      plan.drawn = key;
      var list = el('planExperimentsList');
      list.innerHTML = '';
      cards.forEach(function (c) { list.appendChild(experimentCard(c)); });
    }

    function missedItem(row) {
      var li = document.createElement('li');
      var said = document.createElement('span');
      said.className = 'wo-plan-missed';
      said.textContent = Readers.missedText(row);
      li.appendChild(said);
      var ask = labButton('Read as them', 'wo-btn-plain wo-plan-read-as', function () { askAiReaderAs(row); });
      ask.title = 'Ask your AI provider (Settings, AI) to read this draft as ' + Readers.personaLabel(row) + '. Sent only now.';
      li.appendChild(document.createTextNode(' '));
      li.appendChild(ask);
      return li;
    }

    /** Ask the persona reader to read the draft as one of its other readers; the report shows under Marketing. */
    async function askAiReaderAs(row) {
      var report = await askAiReader('persona', row);
      el('planReadersStatus').textContent = report ? 'Read as ' + (row.who || row.cares) + ': the report is under Marketing, above.' : '';
      return report;
    }

    function codeBlocks(doc) {
      return doc.blocks.map(function (b) {
        return { id: b.id, type: b.type, lang: b.lang, text: b.variants[b.activeVariant] };
      });
    }

    function estimateItem(pad, n) {
      var li = document.createElement('li');
      li.className = 'wo-plan-estimate';
      var range = document.createElement('span');
      range.className = 'wo-plan-range';
      var text = Estimates.rangeText(pad.estimate);
      range.textContent = 'Pad ' + n + (text ? ' = ' + text : ': no parts yet');
      li.appendChild(range);
      li.appendChild(questionList(Estimates.questions(pad.estimate)));
      li.appendChild(labButton('Show me', 'wo-btn-plain', function () {
        focusBlock(pad.blockId);
        focusAndPulseBlock(pad.blockId);
      }));
      return li;
    }

    /** A new pad after the caret's paragraph (else at the end), as one undo step. */
    function insertEstimatePad() {
      var doc = activeDoc();
      var at = state.activeBlockId ? findBlockIndex(doc, state.activeBlockId) : -1;
      var pos = at === -1 ? doc.blocks.length : at + 1;
      var made = Core.createBlock('code', [Estimates.TEMPLATE]);
      made.lang = Estimates.LANG;
      pushUndoSnapshot();
      doc.blocks.splice(pos, 0, made);
      recordHistorySnapshot('Inserted an estimate pad');
      renderPageBlocks();
      focusBlock(made.id);
      saveToStorage();
      renderPlan();
      showToast('Estimate pad inserted: one part a line, “label: low to high · source”');
    }

    /** What changes as the author types: the count, each card's questions, the readers missed and the pads. */
    function renderPlanCounts() {
      var doc = activeDoc();
      var cards = Experiments.list(planCards());
      var label = Experiments.untestedLabel(Experiments.untested(cards), cards.length);
      el('labPlanCount').textContent = label;
      el('labPlanCount').classList.toggle('wo-hidden', !label);
      plan.cards.forEach(function (c) {
        var item = el('planExperimentsList').querySelector('[data-card-id="' + c.id + '"] .wo-plan-questions');
        if (item) item.replaceWith(questionList(Experiments.questions(c)));
      });
      var missed = el('planReadersMissed');
      missed.innerHTML = '';
      var named = Readers.named(doc.meta.readers).length;
      el('planReadersNote').textContent = named
        ? 'Who signs, pays, uses and can block, from the brief: those this draft says nothing to are below.'
        : 'Name who signs, pays, uses and can block in the brief, and the Lab asks which of them this draft says nothing to.';
      Readers.unaddressed(doc.meta.readers, plainParagraphs(doc)).forEach(function (r) { missed.appendChild(missedItem(r)); });
      var pads = el('planEstimatesList');
      pads.innerHTML = '';
      Estimates.pads(codeBlocks(doc)).forEach(function (p, i) { pads.appendChild(estimateItem(p, i + 1)); });
    }

    /** The Plan section, only while the draft has the checks on; its parts follow the kind of piece (TS1). */
    function renderPlan() {
      var doc = activeDoc();
      var on = Boolean(doc) && Brief.checksOn(doc.meta);
      el('labPlan').classList.toggle('wo-hidden', !on);
      if (!on) return;
      var parts = PieceKinds.planParts(draftKind(doc));
      el('planExperiments').classList.toggle('wo-hidden', parts.indexOf('experiments') === -1);
      el('planReaders').classList.toggle('wo-hidden', parts.indexOf('readers') === -1);
      el('planEstimates').classList.toggle('wo-hidden', parts.indexOf('estimates') === -1);
      renderPlanInputs();
      renderPlanCounts();
      if (parts.indexOf('experiments') === -1) el('labPlanCount').classList.add('wo-hidden');
    }

    function bind() {
      el('planAddExperimentBtn').addEventListener('click', addExperimentCard);
      el('planAddEstimateBtn').addEventListener('click', insertEstimatePad);
      el('planReadersBriefBtn').addEventListener('click', function () { openBrief(el('planReadersBriefBtn')); });
    }

    return {
      askAiReaderAs: askAiReaderAs,
      bind: bind,
      renderBriefReaders: renderBriefReaders,
      renderPlan: renderPlan
    };
  }

  root.WriteOnLabPlanUi = { install: install };
})(globalThis);
