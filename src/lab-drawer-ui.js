/*
 * Write_On's Lab drawer and its advice (ADR 0037): the AI's headline takes, on the idea tools' Headlines
 * tab, and the Lab drawer itself, which draws the scores, the findings and every fold below them. A UI
 * part: app.js builds the app context and calls install(app) once; what these places draw and bind lives
 * here, and every rule they follow lives in their gated logic modules (ai-options.js, lab-view.js).
 */
(function (root) {
  'use strict';

  var AiOptions = root.WriteOnAiOptions;
  var AiProviders = root.WriteOnAiProviders;
  var ClearWriting = root.WriteOnClearWriting;
  var Core = root.WriteOnCore;
  var FeedbackOnly = root.WriteOnFeedbackOnly;
  var Lab = root.WriteOnLab;
  var LabView = root.WriteOnLabView;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the AI options it wires and
   * asks, and the Lab drawer it redraws.
   */
  function install(app) {
    var activeDoc = app.activeDoc;
    var addTake = app.addTake;
    var aiAttempt = app.aiAttempt;
    var aiParams = app.aiParams;
    var aiReady = app.aiReady;
    var aiTransport = app.aiTransport;
    var el = app.el;
    var ideaButton = app.ideaButton;
    var labFindingCard = app.labFindingCard;
    var labWorthALook = app.labWorthALook;
    var plainParagraphs = app.plainParagraphs;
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
    var showToast = app.showToast;
    var state = app.state;
    var workshopBlock = app.workshopBlock;

    /* --------------------------------------------------------------------------
     * More headline takes from the author's AI (issue #42, CM11; src/ai-options.js). Asked for only when
     * the author asks, only while the draft has the checks on and an AI provider is set up; only the
     * heading's takes and the draft's shown words go. The answers are kept for this session only, never
     * stored; nothing joins the draft until the author adds it.
     * ------------------------------------------------------------------------*/

    var aiTakes = { blockId: null, takes: [], asking: false };
    var TAKES_FEEDBACK_ONLY = 'AI gives feedback only is on (Settings, AI), so the AI proposes no takes.';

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

    function aiTakesOpen(blk) {
      return Boolean(blk) && ClearWriting.isOn(activeDoc().meta) && !aiTakes.asking && !FeedbackOnly.isOn(state.settings);
    }

    /** Ask the author's AI provider for more takes on the workshop's heading. */
    async function askAiTakes() {
      var blk = workshopBlock();
      if (!aiTakesOpen(blk)) return null;
      if (!aiReady()) {
        el('ideasAiTakesStatus').textContent = 'Choose an AI provider and its key in Settings, AI: the takes come from your provider.';
        return null;
      }
      var existing = blk.variants.map(function (v) { return Core.resolveInlineClean(v); });
      var prompt = AiOptions.headlinePrompts({ takes: existing, paragraphs: plainParagraphs(activeDoc()) });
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

    function wireAiOptions() {
      el('ideasAiTakesBtn').addEventListener('click', askAiTakes);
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
      app.openNotesUi.render();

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
      wireAiOptions: wireAiOptions,
      renderLabDrawer: renderLabDrawer
    };
  }

  root.WriteOnLabDrawerUi = { install: install };
})(globalThis);
