/*
 * Write_On's Lab tools (ADR 0037): the idea tools (prompt cards, scaffolds, the headline workshop and the shrink
 * ladder). A UI part: app.js builds the app context and calls install(app) once; what these places draw
 * and bind lives here, and every rule they follow lives in their gated logic modules (prompt-cards.js).
 */
(function (root) {
  'use strict';

  var Claims = root.WriteOnClaims;
  var ClearWriting = root.WriteOnClearWriting;
  var Core = root.WriteOnCore;
  var PromptCards = root.WriteOnPromptCards;
  var MarketingLaws = root.WriteOnMarketingLaws;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the idea tools
   * it opens and fills.
   */
  function install(app) {
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var el = app.el;
    var findBlock = app.findBlock;
    var findBlockIndex = app.findBlockIndex;
    var focusBlock = app.focusBlock;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var renderAiTakes = app.renderAiTakes;
    var renderPageBlocks = app.renderPageBlocks;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var showToast = app.showToast;
    var state = app.state;
    var openAccessibleModal = app.modal.open;
    var closeAccessibleModal = app.modal.close;

    /* --------------------------------------------------------------------------
     * Idea tools (issue #42, CM9; src/prompt-cards.js): prompt cards, scaffolds, the headline
     * workshop and the shrink ladder. They open only when the author asks, and only while the
     * draft has the checks on. Nothing new is stored: takes are the heading's own, a card or a rung
     * goes to Overflow when the author keeps it, and the rungs otherwise last while the app is open.
     * ------------------------------------------------------------------------*/

    var ideas = { tab: 'cards', deck: 'clarity', index: 0, rungs: {} };

    function openIdeas(trigger) {
      if (!ClearWriting.isOn(activeMeta())) return;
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
        cards: renderIdeaCard, headlines: renderWorkshop, ladder: renderLadder
      };
      // The scaffolds are written once, when the tools are wired: nothing to redraw.
      if (render[ideas.tab]) render[ideas.tab]();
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
      renderAllLaws();
    }

    function node(tag, text) {
      var made = document.createElement(tag);
      made.textContent = text;
      return made;
    }

    /** Under the Laws deck, all 22 to read in one list; written the first time it is shown. */
    function renderAllLaws() {
      el('ideasAllLaws').classList.toggle('wo-hidden', ideas.deck !== 'laws');
      var list = el('ideasAllLawsList');
      if (ideas.deck !== 'laws' || list.firstChild) return;
      MarketingLaws.reading().forEach(function (l) {
        var item = node('li', '');
        var questions = node('ul', '');
        l.questions.forEach(function (q) { questions.appendChild(node('li', q)); });
        [node('h3', l.title), node('p', l.line), questions, node('p', l.exercise)].forEach(function (n) { item.appendChild(n); });
        list.appendChild(item);
      });
      el('ideasLawsCredit').textContent = MarketingLaws.attribution();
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
      var rows = PromptCards.takes(clean, blk.activeVariant, { claims: Claims.boasts });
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
      addTake: addTake
    };
  }

  root.WriteOnLabToolsUi = { install: install };
})(globalThis);
