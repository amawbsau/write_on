/*
 * Write_On's Starter and a-law-a-week places (slice K6; issue #166, ML1; ADR 0026): the three cards
 * dealt on the page when the author asks, and the opt-in 22-week course in Ries & Trout's laws. A UI
 * part (docs/adr/0037-a-ui-part-per-place.md): app.js builds the app context and calls install(app)
 * once; what this part draws and binds lives here, and every rule it follows lives in its gated
 * logic modules (starter.js, law-week.js, marketing-laws.js).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var OverflowCards = root.WriteOnOverflowCards;
  var AiProviders = root.WriteOnAiProviders;
  var Starter = root.WriteOnStarter;
  var LawWeek = root.WriteOnLawWeek;
  var MarketingLaws = root.WriteOnMarketingLaws;
  var Brief = root.WriteOnBrief;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the entry points drawn with
   * the settings, the starter put away, the course drawn, the settings fields filled, the controls bound.
   */
  function install(app) {
    var state = app.state;
    var el = app.el;

    // The starter (slice K6): three cards dealt on the page, only when the author asks.
    var starter = { hand: [], picked: null, made: null, asking: null };

    /** The starter's two ways in on the page, the Starter button and the Tools menu, shown only with it turned on. */
    function renderStarterEntryPoints() {
      ['starterBtn', 'menuStarter'].forEach(function (id) {
        if (el(id)) el(id).classList.toggle('wo-hidden', !state.settings.starter);
      });
      if (!state.settings.starter) putStarterAway();
    }

    function loadKeptStarters() {
      try {
        return Starter.parse(localStorage.getItem(app.startersKey));
      } catch (_) {
        return Starter.parse(null);
      }
    }

    function saveKeptStarters(book) {
      try {
        localStorage.setItem(app.startersKey, Starter.serialize(book));
        return true;
      } catch (_) {
        return false;
      }
    }

    function blockText(b) {
      return b.variants[b.activeVariant] || '';
    }

    /** The drafts as the starter reads them: words, and the passages set aside in Overflow as plain text (K6b). */
    function draftsForStarter() {
      return state.docs.map(function (d) {
        var overflow = (d.overflow || []).map(function (c) {
          return { id: c.id, text: Core.stripMarkdownFormatting(OverflowCards.shown(c.text || '')) };
        });
        return { id: d.id, title: d.title, words: Core.computeDocumentStats(d).activeWords, updatedAt: d.updatedAt, overflow: overflow };
      });
    }

    /** Three new cards on the page, none of the last three where it can be helped. */
    function dealStarter() {
      if (!state.settings.starter) return;
      app.modal.closePopovers();
      starter.hand = Starter.deal({
        today: new Date(),
        drafts: draftsForStarter(),
        customerWords: state.settings.customerWords,
        activeId: state.activeDocId,
        random: Math.random,
        previous: starter.hand.map(function (c) { return c.id; })
      });
      starter.picked = null;
      starter.made = null;
      el('starterAnswer').value = '';
      el('starterDeal').classList.remove('wo-hidden');
      renderStarter();
      var first = el('starterCards').querySelector('.wo-starter-card');
      if (first) first.focus();
      if (typeof el('starterDeal').scrollIntoView === 'function') el('starterDeal').scrollIntoView({ block: 'nearest' });
    }

    /** The cards put away, the answer with them; true if they were out. Focus inside them goes back to the text. */
    function putStarterAway() {
      var deal = el('starterDeal');
      if (!deal || deal.classList.contains('wo-hidden')) return false;
      var hadFocus = deal.contains(document.activeElement);
      deal.classList.add('wo-hidden');
      starter.picked = null;
      starter.made = null;
      el('starterAnswer').value = '';
      if (hadFocus) {
        var doc = app.activeDoc();
        var last = doc && doc.blocks[doc.blocks.length - 1];
        if (last) app.focusBlock(state.activeBlockId || last.id, true);
      }
      return true;
    }

    function starterCardButton(card) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wo-starter-card' + (card.asks ? ' is-question' : '');
      b.setAttribute('data-starter-id', card.id);
      b.setAttribute('aria-pressed', starter.picked && starter.picked.id === card.id ? 'true' : 'false');
      starterCardFace(b, card);
      b.addEventListener('click', function () { pickStarter(card); });
      return b;
    }

    function starterCardFace(b, card) {
      [['wo-starter-tag', card.tag], ['wo-starter-topic', card.topic], ['wo-starter-why', card.why]].forEach(function (part) {
        var span = document.createElement('span');
        span.className = part[0];
        span.textContent = part[1];
        b.appendChild(span);
      });
    }

    function renderStarterCards() {
      var box = el('starterCards');
      box.textContent = '';
      starter.hand.forEach(function (card) { box.appendChild(starterCardButton(card)); });
      if (app.aiReady()) box.appendChild(starterAskButton());
    }

    /** The fourth card, with an AI key set (K6b): it asks AI for three more, only when clicked. */
    function starterAskButton() {
      var asking = starter.asking === starter.hand;
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'starterAskAi';
      b.className = 'wo-starter-card is-ask';
      b.disabled = asking;
      starterCardFace(b, {
        tag: 'Asked of AI · only when you ask',
        topic: asking ? 'Asking AI…' : 'Ask AI for three more',
        why: 'Uses your AI key. Nothing you have written is sent.'
      });
      b.addEventListener('click', askAiForStarters);
      return b;
    }

    function aiCards() {
      return el('starterCards').querySelectorAll('[data-starter-id^="ai-"]');
    }

    /**
     * Three more cards from AI, in place of any it dealt before. The prompt names only the cards on
     * the table from the built-in list, the time of year and the questions; none of the author's
     * writing is sent. Cards put away or dealt again meanwhile are left as they are.
     */
    async function askAiForStarters() {
      var hand = starter.hand;
      var prompt = Starter.aiPrompt(hand, new Date());
      starter.asking = hand;
      renderStarterCards();
      var more = null;
      try {
        more = Starter.fromAi(await AiProviders.requestAiText({
          provider: state.settings.provider,
          apiKey: app.aiKeyParam(),
          model: state.settings.model,
          baseUrl: state.settings.baseUrl,
          azure: app.aiAzure()
        }, prompt.system, prompt.user, app.aiTransport()));
      } catch (_) {
        more = null;
      }
      if (starter.asking === hand) starter.asking = null;
      if (starter.hand !== hand || el('starterDeal').classList.contains('wo-hidden')) return;
      var got = Boolean(more && more.length);
      if (got) starter.hand = hand.filter(function (c) { return c.source !== 'ai'; }).concat(more);
      renderStarterCards();
      (got ? aiCards()[0] : el('starterAskAi')).focus();
      app.showToast(aiStartersNote(more));
    }

    function aiStartersNote(more) {
      if (!more) return 'AI didn’t answer: nothing changed';
      return more.length ? 'Three more from AI' : 'AI sent nothing to use: try again';
    }

    function pickStarter(card) {
      starter.picked = card;
      starter.made = null;
      el('starterAnswer').value = '';
      renderStarter();
      if (card.asks) el('starterAnswer').focus();
      else el('starterCards').querySelector('[data-starter-id="' + card.id + '"]').focus();
    }

    /** What the detail shows: the starter made from the answer, else the picked card, else for a question its example. */
    function shownStarter() {
      if (starter.made) return starter.made;
      var p = starter.picked;
      if (!p || !p.asks) return p;
      return Starter.fromAnswer(p, el('starterAnswer').value) || Starter.fromAnswer(p, p.example);
    }

    function renderStarterDetail() {
      var p = starter.picked;
      el('starterDetail').classList.toggle('wo-hidden', !p);
      if (!p) return;
      var asking = Boolean(p.asks) && !starter.made;
      el('starterAnswerBox').classList.toggle('wo-hidden', !asking);
      el('starterQuestion').textContent = p.asks ? p.topic : '';
      el('starterAnswer').placeholder = p.example || '';
      var s = shownStarter();
      el('starterLeadLabel').textContent = s.becomes ? 'Becomes (' + s.becomes + ')' : 'Angle';
      el('starterLead').textContent = s.becomes ? s.title : s.angle;
      el('starterFirst').textContent = s.first;
      el('starterShape').textContent = s.shape;
      el('starterActions').classList.toggle('wo-hidden', asking);
      el('starterUseBtn').textContent = s.draftId ? 'Open the draft' : 'Use this: put the title in';
      el('starterBothBtn').classList.toggle('wo-hidden', Boolean(s.draftId));
    }

    function renderStarterKept() {
      var book = loadKeptStarters();
      var list = el('starterKeptList');
      el('starterKeptBtn').textContent = 'Kept for later (' + book.kept.length + ')';
      list.textContent = '';
      book.kept.forEach(function (k) {
        var li = document.createElement('li');
        var title = document.createElement('span');
        title.className = 'wo-starter-kept-title';
        title.textContent = k.title + (k.answer ? ' (your answer: “' + k.answer + '”)' : '');
        li.appendChild(title);
        li.appendChild(keptButton('Open', 'Open kept starter: ' + k.title, function () { openKeptStarter(k); }));
        li.appendChild(keptButton('Delete', 'Delete kept starter: ' + k.title, function () { deleteKeptStarter(k.id); }));
        list.appendChild(li);
      });
    }

    function keptButton(label, aria, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wo-btn wo-btn-plain wo-btn-xs';
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', onClick);
      return b;
    }

    function renderStarter() {
      renderStarterCards();
      renderStarterDetail();
      renderStarterKept();
    }

    /** A kept starter opened in the detail, with its actions; its card is not one of the three. */
    function openKeptStarter(k) {
      starter.picked = k;
      starter.made = null;
      renderStarter();
      el('starterUseBtn').focus();
    }

    function deleteKeptStarter(id) {
      saveKeptStarters(Starter.remove(loadKeptStarters(), id));
      renderStarterKept();
      el('starterKeptBtn').focus();
      app.showToast('Kept starter deleted');
    }

    function turnAnswer() {
      var made = Starter.fromAnswer(starter.picked, el('starterAnswer').value);
      if (!made) {
        el('starterAnswer').focus();
        return;
      }
      starter.made = made;
      renderStarterDetail();
      el('starterUseBtn').focus();
    }

    function keepStarter() {
      var s = shownStarter();
      var book = loadKeptStarters(); // another window may have written since
      var next = Starter.keep(book, s, new Date());
      if (next !== book && !saveKeptStarters(next)) {
        app.showToast('Could not keep it: this browser is not saving');
        return;
      }
      renderStarterKept();
      app.showToast('Kept for later');
    }

    /**
     * The starter put to use: its title (and with `withFirst` its first line) in the open draft when
     * the draft is blank, otherwise in a new draft, so nothing written is replaced. An unfinished
     * draft's card opens that draft.
     */
    function useStarter(withFirst) {
      var s = shownStarter();
      putStarterAway();
      if (s.draftId) {
        app.switchDraft(s.draftId);
        return;
      }
      var doc = app.activeDoc();
      var blank = Starter.isBlank(doc.blocks.map(function (b) { return { type: b.type, text: blockText(b) }; }));
      if (!blank) {
        app.createNewDraft();
        doc = app.activeDoc();
      }
      var body = Core.createBlock('p', [withFirst ? s.first : '']);
      doc.title = s.title;
      doc.blocks = [Core.createBlock('h1', [s.title]), body];
      app.renderPageBlocks();
      app.renderDraftsList();
      app.focusBlock(body.id, true);
      app.saveToStorage();
      app.showToast(blank ? 'Starter put in' : 'Starter put in a new draft');
    }

    /** Typing in the text or the title puts the cards away. */
    function putStarterAwayOnTyping(e) {
      var t = e.target;
      if (t && (t.id === 'docTitleInput' || (t.closest && t.closest('#editorContainer')))) putStarterAway();
    }

    /*
     * A law a week (issue #166, ML1; logic in src/law-week.js, ADR 0026): an opt-in 22-week course in
     * Ries & Trout's laws (src/marketing-laws.js). Its start date and notes are a setting that syncs
     * with the shelves; turned off, the notes stay.
     */

    function lawWeekNow() {
      return LawWeek.current(state.settings.lawWeek, new Date());
    }

    function setLawWeek(list) {
      state.settings.lawWeek = LawWeek.list(list);
      app.saveSettings();
      renderLawWeek();
      app.syncSoon();
    }

    function renderLawWeekLine() {
      var now = lawWeekNow();
      el('lawWeekLine').classList.toggle('wo-hidden', !now);
      el('lawWeekLine').textContent = now ? now.line : '';
    }

    /** The week's one question in the Lab, while the course is on and this draft has the checks on. */
    function renderLabLawWeek(checksOn) {
      var ask = checksOn ? LawWeek.question(state.settings.lawWeek, new Date()) : null;
      el('labLawWeek').classList.toggle('wo-hidden', !ask);
      el('labLawWeekText').textContent = ask ? 'Week ' + ask.week + ' · ' + ask.text : '';
      el('labLawWeekSource').textContent = ask ? 'after ' + ask.source : '';
    }

    function renderLawWeek() {
      renderLawWeekLine();
      el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
      renderLabLawWeek(Brief.checksOn(app.activeMeta()));
      if (!el('lawWeekModal').classList.contains('wo-hidden')) renderLawWeekModal();
    }

    function renderLawWeekModal() {
      var now = lawWeekNow();
      if (!now) {
        app.modal.close('lawWeekModal');
        return;
      }
      el('lawWeekWhere').textContent = now.line;
      el('lawWeekLaw').classList.toggle('wo-hidden', now.finished);
      el('lawWeekDone').classList.toggle('wo-hidden', !now.finished);
      if (now.finished) return;
      el('lawWeekTitle').textContent = now.law.title;
      el('lawWeekText').textContent = now.law.line;
      var list = el('lawWeekQuestions');
      list.innerHTML = '';
      now.law.questions.forEach(function (q) {
        var li = document.createElement('li');
        li.textContent = q;
        list.appendChild(li);
      });
      el('lawWeekExercise').textContent = 'Ten minutes: ' + now.law.exercise;
      if (document.activeElement !== el('lawWeekNote')) el('lawWeekNote').value = now.note;
    }

    /** The course's exercise or notes as a new, ordinary draft; the draft open stays as it is. */
    function openLawWeekDraft(made, message) {
      app.modal.close('lawWeekModal');
      app.createNewDraft();
      var doc = app.activeDoc();
      doc.title = made.title;
      doc.blocks = made.blocks.map(function (b) { return Core.createBlock(b.type, [b.text]); });
      app.renderPageBlocks();
      app.renderDraftsList();
      app.focusBlock(doc.blocks[doc.blocks.length - 1].id, true);
      app.saveToStorage();
      app.showToast(message);
    }

    /** The week's law, opened from the Library's line or, on a phone, from its "•••" (src/library-menu-ui.js). */
    function openLawWeek(opener) {
      renderLawWeekModal();
      app.modal.open('lawWeekModal', opener);
    }

    function bindLawWeek() {
      el('lawWeekCredit').textContent = 'After ' + MarketingLaws.CREDIT + ': ' + MarketingLaws.BOOK + '. In Write_On’s own words.';
      el('settingLawWeek').addEventListener('change', function (e) {
        var list = state.settings.lawWeek;
        setLawWeek(e.target.checked ? LawWeek.begin(list, new Date()) : LawWeek.stop(list));
      });
      el('lawWeekLine').addEventListener('click', function () { openLawWeek(el('lawWeekLine')); });
      el('closeLawWeekBtn').addEventListener('click', function () { app.modal.close('lawWeekModal'); });
      el('lawWeekNote').addEventListener('input', function (e) {
        var now = lawWeekNow();
        if (now && now.law) setLawWeek(LawWeek.withNote(state.settings.lawWeek, now.law.id, e.target.value));
      });
      el('lawWeekExerciseBtn').addEventListener('click', function () {
        openLawWeekDraft(LawWeek.exercise(lawWeekNow()), 'This week’s exercise is in a new draft');
      });
      el('lawWeekNotesBtn').addEventListener('click', function () {
        openLawWeekDraft(LawWeek.notesDraft(state.settings.lawWeek), 'Your notes on the laws are in a new draft');
      });
      el('lawWeekAgainBtn').addEventListener('click', function () {
        setLawWeek(LawWeek.begin(state.settings.lawWeek, new Date()));
        app.showToast('A law a week starts again: your notes are kept');
      });
      el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
    }

    function bindStarter() {
      el('settingStarter').addEventListener('change', function (e) {
        state.settings.starter = Boolean(e.target.checked);
        app.saveSettings();
      });
      el('starterBtn').addEventListener('click', dealStarter);
      el('menuStarter').addEventListener('click', dealStarter);
      el('starterDealBtn').addEventListener('click', dealStarter);
      el('starterCloseBtn').addEventListener('click', putStarterAway);
      el('starterTurnBtn').addEventListener('click', turnAnswer);
      el('starterAnswer').addEventListener('input', renderStarterDetail);
      el('starterAnswer').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          turnAnswer();
        }
      });
      el('starterUseBtn').addEventListener('click', function () { useStarter(false); });
      el('starterBothBtn').addEventListener('click', function () { useStarter(true); });
      el('starterKeepBtn').addEventListener('click', keepStarter);
      el('starterKeptBtn').addEventListener('click', function () {
        var open = el('starterKeptList').classList.toggle('wo-hidden') === false;
        el('starterKeptBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('input', putStarterAwayOnTyping);
    }

    return {
      renderEntryPoints: renderStarterEntryPoints,
      putAway: putStarterAway,
      renderLawWeekLine: renderLawWeekLine,
      openLawWeek: openLawWeek,
      renderLabLawWeek: renderLabLawWeek,
      renderLawWeek: renderLawWeek,
      syncSettingsFields: function () {
        el('settingStarter').checked = state.settings.starter;
        el('settingLawWeek').checked = LawWeek.isOn(state.settings.lawWeek);
      },
      bind: function () {
        bindStarter();
        bindLawWeek();
      }
    };
  }

  root.WriteOnStarterUi = { install: install };
})(globalThis);
