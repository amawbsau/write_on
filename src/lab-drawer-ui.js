/*
 * Write_On's Lab drawer and its advice (ADR 0037): the AI options fold (more headline takes, a sceptic's
 * objections, the brief's reader), the problem log and the positioning card with the reader's ladders, and
 * the Lab drawer itself, which draws the scores, the findings and every fold below them. A UI part: app.js
 * builds the app context and calls install(app) once; what these places draw and bind lives here, and
 * every rule they follow lives in their gated logic modules (ai-options.js, problem-log.js, positioning.js,
 * positioning-laws.js, ladder.js, lab-view.js).
 */
(function (root) {
  'use strict';

  var AiOptions = root.WriteOnAiOptions;
  var AiProviders = root.WriteOnAiProviders;
  var Core = root.WriteOnCore;
  var FeedbackOnly = root.WriteOnFeedbackOnly;
  var Ladder = root.WriteOnLadder;
  var Lab = root.WriteOnLab;
  var LabView = root.WriteOnLabView;
  var PieceKinds = root.WriteOnPieceKinds;
  var Positioning = root.WriteOnPositioning;
  var PositioningLaws = root.WriteOnPositioningLaws;
  var ProblemLog = root.WriteOnProblemLog;
  var ReadersReport = root.WriteOnReadersReport;
  var Readers = root.WriteOnReaders;
  var ReviewInk = root.WriteOnReviewInk;
  var Shelves = root.WriteOnShelves;
  var Windows = root.WriteOnWindows;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the AI options it wires and
   * asks, the problem log and positioning card it wires and draws, and the Lab drawer it redraws.
   */
  function install(app) {
    var activeMeta = app.activeMeta;
    var labButton = app.labButton;
    var activeDoc = app.activeDoc;
    var addTake = app.addTake;
    var aiAttempt = app.aiAttempt;
    var aiParams = app.aiParams;
    var aiReady = app.aiReady;
    var aiTransport = app.aiTransport;
    var draftBrief = app.draftBrief;
    var draftKind = app.draftKind;
    var el = app.el;
    var fetchAiReport = app.fetchAiReport;
    var handText = app.handText;
    var ideaButton = app.ideaButton;
    var labFindingCard = app.labFindingCard;
    var labWorthALook = app.labWorthALook;
    var plainParagraphs = app.plainParagraphs;
    var readerItem = app.readerItem;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var renderEchoRadarList = app.renderEchoRadarList;
    var renderIdeas = app.renderIdeas;
    var renderLabClearWriting = app.renderLabClearWriting;
    var renderLensLegend = app.renderLensLegend;
    var renderPhraseSources = app.renderPhraseSources;
    var renderReadersReport = app.renderReadersReport;
    var renderRhythmSummary = app.renderRhythmSummary;
    var renderShelfList = app.renderShelfList;
    var renderStyleGuidesSection = app.renderStyleGuidesSection;
    var renderThingsToVerify = app.renderThingsToVerify;
    var renderTrimProposals = app.renderTrimProposals;
    var renderWorkshop = app.renderWorkshop;
    var reportToast = app.reportToast;
    var saveSettings = app.saveSettings;
    var setShelf = app.setShelf;
    var shelfForm = app.shelfForm;
    var showToast = app.showToast;
    var state = app.state;
    var syncSoon = app.syncSoon;
    var workshopBlock = app.workshopBlock;

    /* --------------------------------------------------------------------------
     * AI-key options (issue #42, CM11; src/ai-options.js): more headline takes, a sceptic's
     * objections and the brief's reader. Each is sent only when the author asks, only while the
     * draft has the checks on and an AI provider is set up; the draft's shown words and its brief
     * go, and the proof shelf and customer words only while Settings, AI says to send them. Answers
     * are kept for this session only, never stored; nothing joins the draft until the author adds it.
     * ------------------------------------------------------------------------*/

    var aiTakes = { blockId: null, takes: [], asking: false };
    var TAKES_FEEDBACK_ONLY = 'AI gives feedback only is on (Settings, AI), so the AI proposes no takes.';

    /** The brief as the AI options read it, or null while the draft has the checks off. */
    function aiBrief() {
      return draftBrief(activeDoc());
    }

    function aiTakeItem(text) {
      var li = document.createElement('li');
      li.className = 'wo-shelf-item';
      var span = document.createElement('span');
      span.textContent = text;
      var add = ideaButton('Add as a take', 'wo-btn-plain wo-btn-xs', function () {
        addTake(text);
        aiTakes.takes = aiTakes.takes.filter(function (t) { return t !== text; });
        renderWorkshop();
      });
      add.setAttribute('aria-label', 'Add “' + text + '” as a take');
      li.appendChild(span);
      li.appendChild(add);
      return li;
    }

    /** The AI's takes for this heading, each to add; while feedback only is on, it says why there are none. */
    function renderAiTakes(blk) {
      var list = el('ideasAiTakesList');
      list.innerHTML = '';
      var off = FeedbackOnly.isOn(state.settings);
      el('ideasAiTakesBtn').disabled = off || aiTakes.asking;
      var status = el('ideasAiTakesStatus');
      if (off) {
        status.textContent = TAKES_FEEDBACK_ONLY;
        return;
      }
      if (status.textContent === TAKES_FEEDBACK_ONLY) status.textContent = '';
      if (aiTakes.blockId !== blk.id) return;
      aiTakes.takes.forEach(function (t) { list.appendChild(aiTakeItem(t)); });
    }

    function aiTakesOpen(blk, brief) {
      return Boolean(blk && brief) && !aiTakes.asking && !FeedbackOnly.isOn(state.settings);
    }

    /** Ask the author's AI provider for more takes on the workshop's heading. */
    async function askAiTakes() {
      var blk = workshopBlock();
      var brief = aiBrief();
      if (!aiTakesOpen(blk, brief)) return null;
      if (!aiReady()) {
        el('ideasAiTakesStatus').textContent = 'Choose an AI provider and its key in Settings, AI: the takes come from your provider.';
        return null;
      }
      var existing = blk.variants.map(function (v) { return Core.resolveInlineClean(v); });
      var prompt = AiOptions.headlinePrompts({ takes: existing, brief: brief, paragraphs: plainParagraphs(activeDoc()) });
      aiTakes.asking = true;
      renderWorkshop();
      el('ideasAiTakesStatus').textContent = 'Asking your AI provider…';
      var got = await aiAttempt(async function () {
        return AiOptions.headlines(await AiProviders.requestAiText(aiParams(600), prompt.system, prompt.user, aiTransport()),
          existing, FeedbackOnly.isOn(state.settings));
      });
      var res = got.value;
      var failed = got.failed;
      aiTakes.asking = false;
      if (res) Object.assign(aiTakes, { blockId: blk.id, takes: res.takes });
      el('ideasAiTakesStatus').textContent = '';
      renderWorkshop();
      showToast(failed ? 'The AI didn’t answer (' + failed + ')' : AiOptions.headlinesNote(res));
      return res;
    }

    var AI_READER_TITLES = { sceptic: 'A sceptic’s objections', persona: 'The brief’s reader: ' };

    /** The sceptic's or persona's report on the active draft, found again in the draft as it is now. */
    function renderAiReaders() {
      var doc = activeDoc();
      var r = state.aiReaders;
      var mine = Boolean(doc && r && r.docId === doc.id);
      var who = AiOptions.persona(aiBrief());
      el('aiPersonaBtn').textContent = who ? 'Read as: ' + who : 'The brief’s reader';
      el('aiScepticBtn').disabled = state.aiAsking;
      el('aiPersonaBtn').disabled = state.aiAsking;
      renderOtherReaders();
      el('aiReadersBody').classList.toggle('wo-hidden', !mine);
      var list = el('aiReadersList');
      list.innerHTML = '';
      if (!mine) return;
      var placed = ReadersReport.place(r.comments, plainParagraphs(doc));
      el('aiReadersTitle').textContent = AI_READER_TITLES[r.kind] + (r.kind === 'persona' ? r.persona : '');
      el('aiReadersSaying').textContent = r.saying;
      placed.comments.forEach(function (c) { list.appendChild(readerItem(c)); });
    }

    /** A button for each other reader the brief names (who signs, pays, uses, can block): read as them. */
    function renderOtherReaders() {
      var holder = el('aiOtherReaders');
      holder.innerHTML = '';
      Readers.named(activeMeta().readers).forEach(function (row) {
        var ask = labButton('Read as: ' + (row.who || row.cares), 'wo-btn-outline wo-btn-xs', function () { askAiReader('persona', row); });
        ask.title = 'Ask your AI provider (Settings, AI) to read this draft as ' + Readers.personaLabel(row) + '. Sent only now.';
        ask.disabled = state.aiAsking;
        holder.appendChild(ask);
      });
    }

    function aiReaderPrompts(kind, brief, paragraphs) {
      var shelves = AiOptions.shelvesFor(state.settings);
      var ctx = { brief: brief, paragraphs: paragraphs, shelves: shelves, plan: PieceKinds.planName(draftKind(activeDoc())) };
      return kind === 'sceptic' ? AiOptions.scepticPrompts(ctx) : AiOptions.personaPrompts(ctx);
    }

    function aiReaderBlocked(kind, brief) {
      if (!aiReady()) return 'Choose an AI provider and its key in Settings, AI: the report comes from your provider.';
      if (kind === 'persona' && !AiOptions.persona(brief)) return 'Say who it’s for in the brief first: the reader reads as them.';
      return '';
    }

    /** Ask the author's AI provider to read the active draft as a sceptic or as the brief's reader. */
    async function askAiReader(kind, asReader) {
      var doc = activeDoc();
      var brief = readerBrief(asReader);
      if (!doc || !brief || state.aiAsking) return null;
      var blocked = aiReaderBlocked(kind, brief);
      el('aiReadersStatus').textContent = blocked;
      if (blocked) return null;
      var paragraphs = plainParagraphs(doc);
      var prompt = aiReaderPrompts(kind, brief, paragraphs);
      state.aiAsking = true;
      renderAiReaders();
      el('aiReadersStatus').textContent = 'Asking your AI provider…';
      var got = await aiAttempt(function () { return fetchAiReport(prompt, paragraphs); });
      var report = got.value && got.value.report;
      state.aiAsking = false;
      if (report) {
        state.aiReaders = { docId: doc.id, kind: kind, persona: AiOptions.persona(brief), saying: report.saying, comments: report.comments };
      }
      el('aiReadersStatus').textContent = '';
      renderAiReaders();
      showToast(reportToast(got, function (r) { return AiOptions.reportNote(kind, r); }));
      return report || null;
    }

    /** The brief as the AI readers take it: as it is, or reading as one of the draft's other readers (TS2). */
    function readerBrief(asReader) {
      var brief = aiBrief();
      return brief && asReader ? Readers.asBrief(brief, asReader) : brief;
    }

    function wireAiOptions() {
      el('ideasAiTakesBtn').addEventListener('click', askAiTakes);
      el('aiScepticBtn').addEventListener('click', function () { askAiReader('sceptic'); });
      el('aiPersonaBtn').addEventListener('click', function () { askAiReader('persona'); });
    }

    /* --------------------------------------------------------------------------
     * The problem log and the positioning card (issue #147, TS3; src/problem-log.js,
     * src/positioning.js; ADR 0021): two more tabs in the idea tools, for every draft, kept on this
     * device as settings and, signed in on the hosted app, synced with the author's account with the
     * shelves. The log is fed from customer words and from phrases recurring in pasted notes, only
     * when the author logs one (the notes aren't kept); a new brief can start from the card; a draft
     * with the checks on gets the positioning lens.
     * ------------------------------------------------------------------------*/

    var MAX_PROBLEM_OFFERS = 12;

    function renderProblems() {
      renderProblemOffers();
      renderShelfList('problems');
    }

    /** Customer words, and phrases recurring in the pasted notes, not yet in the log: each with "Log it". */
    function renderProblemOffers() {
      var holder = el('problemsOffered');
      holder.innerHTML = '';
      var recurring = Shelves.recurring(el('problemsNotes').value).map(function (p) { return p.phrase; });
      var phrases = ProblemLog.notLogged(state.settings.problemLog, recurring.concat(state.settings.customerWords));
      phrases.slice(0, MAX_PROBLEM_OFFERS).forEach(function (phrase) {
        var li = document.createElement('li');
        li.className = 'wo-shelf-item wo-shelf-found';
        li.appendChild(handText('span', 'wo-shelf-phrase', phrase));
        li.appendChild(ideaButton('Log “' + phrase + '”', 'wo-btn-outline wo-btn-xs', function () { logProblem(phrase); }));
        holder.appendChild(li);
      });
      el('problemsOfferedNone').classList.toggle('wo-hidden', phrases.length > 0);
    }

    /** Log a phrase as a problem, then open it in the form to say who has it, how often and how painful. */
    function logProblem(phrase) {
      setShelf('problems', Shelves.withEntry(state.settings.problemLog, -1, ProblemLog.entry({ text: phrase })));
      shelfForm('problems', 0);
      el('problemsWho').focus();
    }

    var POSITIONING_FIELDS = {
      who: 'positioningWho', problem: 'positioningProblem', different: 'positioningDifferent',
      // Read through the laws (issue #166, ML2, option L4).
      word: 'positioningWord', firstIn: 'positioningFirstIn', rung: 'positioningRung', givenUp: 'positioningGivenUp'
    };
    var POSITIONING_WORDS = { use: 'positioningUse', avoid: 'positioningAvoid', rivalWords: 'positioningRivalWords' };
    var POSITIONING_PROOFS = ['positioningProof1', 'positioningProof2', 'positioningProof3'];

    function renderPositioning() {
      var empty = Positioning.isEmpty(state.settings.positioning);
      el('positioningEmpty').classList.toggle('wo-hidden', !empty);
      renderLawAsks();
      renderWordSuggest();
      renderLadders();
      drawPositioningForm(app.fields.follow);
    }

    /** The card in its form, by `show`(fields, their texts): what is typed stays until it is kept, whatever comes in meanwhile. */
    function drawPositioningForm(show) {
      var card = Positioning.card(state.settings.positioning);
      Object.keys(POSITIONING_FIELDS).forEach(function (f) { show([el(POSITIONING_FIELDS[f])], [card[f]]); });
      show(POSITIONING_PROOFS.map(el), POSITIONING_PROOFS.map(function (id, i) { return card.proofs[i] || ''; }));
      Object.keys(POSITIONING_WORDS).forEach(function (f) { show([el(POSITIONING_WORDS[f])], [card[f].join(', ')]); });
    }

    /** The form as a stored list, each field read by `read`; the ladders as they are. */
    function readPositioningForm(read) {
      var card = { proofs: POSITIONING_PROOFS.map(el).map(read), ladders: ladders() };
      Object.keys(POSITIONING_WORDS).forEach(function (f) { card[f] = Positioning.words(read(el(POSITIONING_WORDS[f]))); });
      Object.keys(POSITIONING_FIELDS).forEach(function (f) { card[f] = read(el(POSITIONING_FIELDS[f])); });
      return Positioning.fromCard(card);
    }

    /** The card with what was changed in its form since each field was drawn (ADR 0081). */
    function editedPositioning() {
      var typed = readPositioningForm(function (field) { return field.value; });
      var joined = Windows.joinList(state.settings.positioning, readPositioningForm(app.fields.was), typed, Positioning.placeOf);
      return Positioning.fromCard(Positioning.card(joined));
    }

    /* The card and the reader's ladder read through the laws (issue #166, ML2, options L4 and L7;
     * src/positioning-laws.js, src/ladder.js): the card's questions and the ladders in the margin
     * notes' hand and pen, each tagged with its law, credited to Ries & Trout. Questions only. */

    function inPen(node) {
      ReviewInk.PENS.forEach(function (p) { node.classList.remove('wo-pen-' + p.id); });
      node.classList.add('wo-pen-' + state.settings.reviewPen);
    }

    function lawAsk(a) {
      var li = document.createElement('li');
      li.appendChild(handText('span', 'wo-law-question', a.question));
      li.appendChild(handText('span', 'wo-law-source', a.credit));
      return li;
    }

    /** The card's own questions, once it holds something. */
    function renderLawAsks() {
      var holder = el('positioningAsks');
      holder.innerHTML = '';
      inPen(holder);
      if (Positioning.isEmpty(state.settings.positioning)) return;
      PositioningLaws.asks(Positioning.card(state.settings.positioning)).forEach(function (a) { holder.appendChild(lawAsk(a)); });
    }

    /** Words for the card from the problem log, what clients say most: one goes into the field, kept with the card. */
    function renderWordSuggest() {
      var holder = el('positioningWordSuggest');
      var words = PositioningLaws.suggest(state.settings.problemLog, Positioning.card(state.settings.positioning));
      holder.innerHTML = '';
      holder.classList.toggle('wo-hidden', !words.length);
      if (!words.length) return;
      holder.appendChild(handText('span', 'wo-ideas-small', 'From your problem log:'));
      words.forEach(function (w) {
        holder.appendChild(ideaButton('Use “' + w + '”', 'wo-btn-outline wo-btn-xs', function () {
          el('positioningWord').value = w;
          el('positioningWord').focus();
        }));
      });
    }

    function ladders() {
      return Positioning.card(state.settings.positioning).ladders;
    }

    /** Keep the ladders on the card (synced with it); then redraw them, focusing `focus` (a selector) if given. */
    function keepLadders(next, focus) {
      state.settings.positioning = Positioning.withLadders(state.settings.positioning, next);
      saveSettings();
      syncSoon();
      renderPositioning();
      var node = focus && el('ladderList').querySelector(focus);
      if (node) node.focus();
    }

    function changeLadder(i, ladder, focus) {
      var next = ladders();
      next[i] = ladder;
      keepLadders(next, focus);
    }

    function moveRung(i, from, to) {
      changeLadder(i, Ladder.move(ladders()[i], from, to), '[data-ladder="' + i + '"] [data-rung="' + Math.max(0, Math.min(to, ladders()[i].rivals.length)) + '"] .wo-ladder-name');
    }

    function svgNode(name, attrs) {
      var node = document.createElementNS('http://www.w3.org/2000/svg', name);
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
      return node;
    }

    function ladderSvg(count, seed) {
      var d = Ladder.drawing(count, seed);
      var svg = svgNode('svg', { viewBox: '0 0 ' + d.width + ' ' + d.height, preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
      d.rails.concat(d.rungs).forEach(function (path) { svg.appendChild(svgNode('path', { d: path })); });
      return svg;
    }

    function rungButton(label, aria, onClick) {
      var btn = ideaButton(label, 'wo-btn-plain wo-btn-xs', onClick);
      btn.setAttribute('aria-label', aria);
      return btn;
    }

    function ladderRungNode(i, r, j, count) {
      var li = document.createElement('li');
      li.className = 'wo-ladder-rung' + (r.you ? ' is-you' : '');
      li.setAttribute('data-rung', String(j));
      var name = rungButton(r.name, r.name + ', rung ' + (j + 1) + ' of ' + count + '. Drag, or use the arrow keys, to move it', function () {});
      name.className = 'wo-ladder-name';
      name.addEventListener('keydown', function (ev) {
        var by = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
        if (!by) return;
        ev.preventDefault();
        moveRung(i, j, j + by);
      });
      li.appendChild(name);
      li.appendChild(rungButton('↑', 'Move ' + r.name + ' up', function () { moveRung(i, j, j - 1); }));
      li.appendChild(rungButton('↓', 'Move ' + r.name + ' down', function () { moveRung(i, j, j + 1); }));
      if (!r.you) li.appendChild(rungButton('×', 'Take ' + r.name + ' off the ladder', function () { changeLadder(i, Ladder.removeRung(ladders()[i], j)); }));
      return li;
    }

    function rivalForm(i, l) {
      var form = document.createElement('form');
      form.className = 'wo-ladder-add';
      var input = document.createElement('input');
      input.className = 'wo-setting-textarea';
      input.type = 'text';
      input.maxLength = 60;
      input.setAttribute('aria-label', 'A rival in ' + l.field);
      form.appendChild(input);
      form.appendChild(ideaButton('Add a rival', 'wo-btn-outline wo-btn-xs', function () {}));
      form.lastChild.type = 'submit';
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        changeLadder(i, Ladder.addRival(ladders()[i], input.value), '[data-ladder="' + i + '"] .wo-ladder-add input');
      });
      return form;
    }

    /** Offer an empty ladder for a narrower field, where you would be on the top rung (Category). */
    function offerNarrower(l) {
      var field = el('ladderField');
      field.value = '';
      field.placeholder = 'A narrower field than “' + l.field + '”';
      field.focus();
    }

    function ladderAsksNode(l) {
      var ul = document.createElement('ul');
      ul.className = 'wo-ladder-asks';
      ul.setAttribute('aria-label', 'Questions for this ladder, after Ries & Trout');
      PositioningLaws.ladderAsks(l).forEach(function (a) {
        var li = lawAsk(a);
        if (a.narrower) li.appendChild(ideaButton('Sketch an empty ladder for a narrower field', 'wo-btn-outline wo-btn-xs', function () { offerNarrower(l); }));
        ul.appendChild(li);
      });
      return ul;
    }

    function ladderNode(l, i) {
      var box = document.createElement('div');
      box.className = 'wo-ladder';
      box.setAttribute('data-ladder', String(i));
      var head = document.createElement('div');
      head.className = 'wo-ladder-head';
      head.appendChild(handText('p', 'wo-ladder-field', l.field));
      head.appendChild(rungButton('Remove', 'Remove the ladder for ' + l.field, function () {
        keepLadders(ladders().filter(function (x, k) { return k !== i; }));
      }));
      box.appendChild(head);
      var rungs = Ladder.rungs(l);
      var drawing = document.createElement('div');
      drawing.className = 'wo-ladder-drawing';
      drawing.appendChild(ladderSvg(rungs.length, i + l.field.length));
      var ol = document.createElement('ol');
      ol.className = 'wo-ladder-rungs';
      ol.setAttribute('aria-label', l.field + ', the top rung first');
      rungs.forEach(function (r, j) { ol.appendChild(ladderRungNode(i, r, j, rungs.length)); });
      drawing.appendChild(ol);
      box.appendChild(drawing);
      if (!Ladder.full(l)) box.appendChild(rivalForm(i, l));
      box.appendChild(ladderAsksNode(l));
      return box;
    }

    function renderLadders() {
      var holder = el('ladderList');
      holder.innerHTML = '';
      inPen(el('positioningLadders'));
      ladders().forEach(function (l, i) { holder.appendChild(ladderNode(l, i)); });
      el('ladderForm').classList.toggle('wo-hidden', ladders().length >= Positioning.MAX_LADDERS);
    }

    function addLadder() {
      var ladder = Ladder.create(el('ladderField').value);
      if (!ladder) return;
      var known = ladders().some(function (l) { return l.field.toLowerCase() === ladder.field.toLowerCase(); });
      if (known) {
        showToast('There’s a ladder for that field already');
        return;
      }
      el('ladderField').value = '';
      el('ladderField').placeholder = 'Passivhaus consultants in Wales';
      keepLadders(ladders().concat([ladder]));
      showToast('Ladder drawn: you on the top rung');
    }

    // Dragging a name to another rung of its ladder (pointer, touch or pen); the arrows do the same.
    var ladderDrag = null;

    function rungFrom(node) {
      var li = node && node.closest ? node.closest('.wo-ladder-rung') : null;
      var box = li && li.closest('.wo-ladder');
      return li ? { ladder: Number(box.getAttribute('data-ladder')), rung: Number(li.getAttribute('data-rung')), li: li } : null;
    }

    function wireLadders() {
      Object.keys(PositioningLaws.FIELDS).forEach(function (f) {
        var law = PositioningLaws.FIELDS[f];
        document.querySelector('[data-law-field="' + f + '"]').textContent = PositioningLaws.LAWS[law.law].title + ' · ' + law.question;
      });
      el('ladderForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        addLadder();
      });
      el('ladderList').addEventListener('pointerdown', function (ev) {
        if (!ev.target.classList.contains('wo-ladder-name')) return;
        ladderDrag = rungFrom(ev.target);
        ladderDrag.li.classList.add('is-dragging');
      });
      document.addEventListener('pointerup', function (ev) {
        if (!ladderDrag) return;
        var from = ladderDrag;
        ladderDrag = null;
        from.li.classList.remove('is-dragging');
        var over = (document.elementFromPoint && document.elementFromPoint(ev.clientX, ev.clientY)) || ev.target;
        var to = rungFrom(over);
        if (from.li.isConnected && to && to.ladder === from.ladder && to.rung !== from.rung) moveRung(from.ladder, from.rung, to.rung);
      });
    }

    /** Keep the card as a setting, for every draft; redraw the Lab, whose positioning lens reads it. Signed in, it syncs. */
    function savePositioning() {
      state.settings.positioning = editedPositioning();
      saveSettings();
      drawPositioningForm(function (fields, texts) { fields.forEach(function (field, i) { app.fields.draw(field, texts[i]); }); });
      refreshStatsAndLabIndicators();
      renderIdeas();
      syncSoon();
      showToast('Positioning card kept');
    }

    function wireProblemsAndPositioning() {
      [['problemsPain', ProblemLog.PAINS], ['problemsFit', ProblemLog.FITS]].forEach(function (pair) {
        pair[1].forEach(function (c) {
          var opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = c.label;
          el(pair[0]).appendChild(opt);
        });
      });
      shelfForm('problems', -1);
      el('problemsNotes').addEventListener('input', renderProblemOffers);
      el('positioningForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        savePositioning();
      });
      wireLadders();
    }

    function renderLabDrawer() {
      renderPhraseSources();
      renderLabClearWriting();
      if (!state.labReport) state.labReport = Lab.analyzeLab(activeDoc());
      var scoresEl = el('labScores');
      var listEl = el('labFindingsList');
      scoresEl.innerHTML = '';
      listEl.innerHTML = '';

      var sentences = Core.computeDocumentStats(activeDoc()).sentences;
      LabView.scores(state.labReport.counts, sentences).forEach(function (sc) {
        var item = document.createElement('div');
        item.className = 'wo-lab-score';
        item.setAttribute('role', 'listitem');
        var value = document.createElement('span');
        value.className = 'wo-lab-score-value';
        value.textContent = sc.value;
        var label = document.createElement('span');
        label.className = 'wo-lab-score-label';
        label.textContent = sc.label;
        item.appendChild(value);
        item.appendChild(label);
        scoresEl.appendChild(item);
      });

      var findings = labWorthALook();
      if (findings.length === 0) {
        var cleanState = document.createElement('div');
        cleanState.className = 'wo-empty-state';
        cleanState.textContent = 'Nothing worth a look: no long sentences, filler or passive voice.';
        listEl.appendChild(cleanState);
      }
      findings.forEach(function (f) {
        listEl.appendChild(labFindingCard(f));
      });
      renderLensLegend(findings);
      app.labFold.refresh();

      renderTrimProposals();
      renderStyleGuidesSection();
      renderEchoRadarList();
      renderRhythmSummary();
      renderThingsToVerify();
      renderReadersReport();
    }

    return {
      renderAiTakes: renderAiTakes,
      askAiTakes: askAiTakes,
      renderAiReaders: renderAiReaders,
      askAiReader: askAiReader,
      wireAiOptions: wireAiOptions,
      renderProblems: renderProblems,
      renderPositioning: renderPositioning,
      wireProblemsAndPositioning: wireProblemsAndPositioning,
      renderLabDrawer: renderLabDrawer
    };
  }

  root.WriteOnLabDrawerUi = { install: install };
})(globalThis);
