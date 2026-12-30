/*
 * Write_On's Lab drawer and its advice (ADR 0037): the AI options fold (more headline takes, a sceptic's
 * objections, the brief's reader) and the Lab drawer itself, which draws the scores, the findings and
 * every fold below them. A UI part: app.js builds the app context and calls install(app) once; what these
 * places draw and bind lives here, and every rule they follow lives in their gated logic modules
 * (ai-options.js, lab-view.js).
 */
(function (root) {
  'use strict';

  var AiOptions = root.WriteOnAiOptions;
  var AiProviders = root.WriteOnAiProviders;
  var Core = root.WriteOnCore;
  var FeedbackOnly = root.WriteOnFeedbackOnly;
  var Lab = root.WriteOnLab;
  var LabView = root.WriteOnLabView;
  var PieceKinds = root.WriteOnPieceKinds;
  var ReadersReport = root.WriteOnReadersReport;
  var Readers = root.WriteOnReaders;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the AI options it wires and
   * asks, and the Lab drawer it redraws.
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
    var ideaButton = app.ideaButton;
    var labFindingCard = app.labFindingCard;
    var labWorthALook = app.labWorthALook;
    var plainParagraphs = app.plainParagraphs;
    var readerItem = app.readerItem;
    var renderEchoRadarList = app.renderEchoRadarList;
    var renderLabClearWriting = app.renderLabClearWriting;
    var renderLensLegend = app.renderLensLegend;
    var renderPhraseSources = app.renderPhraseSources;
    var renderReadersReport = app.renderReadersReport;
    var renderRhythmSummary = app.renderRhythmSummary;
    var renderStyleGuidesSection = app.renderStyleGuidesSection;
    var renderThingsToVerify = app.renderThingsToVerify;
    var renderTrimProposals = app.renderTrimProposals;
    var renderWorkshop = app.renderWorkshop;
    var reportToast = app.reportToast;
    var showToast = app.showToast;
    var state = app.state;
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
      renderLabDrawer: renderLabDrawer
    };
  }

  root.WriteOnLabDrawerUi = { install: install };
})(globalThis);
