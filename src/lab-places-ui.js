/*
 * Write_On's Lab places that stand on their own (ADR 0037): Skim view, the brief and the draft's clear
 * writing and marketing checks, and the Lab Guide with the cut-by-cut trim walkthrough. A UI part: app.js
 * builds the app context and calls install(app) once; what these places draw and bind lives here, and
 * every rule they follow lives in their gated logic modules (skim.js, brief.js, guides.js, lab.js).
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var Brief = root.WriteOnBrief;
  var Core = root.WriteOnCore;
  var Guides = root.WriteOnGuides;
  var Marketing = root.WriteOnMarketingChecks;
  var PieceKinds = root.WriteOnPieceKinds;
  var Positioning = root.WriteOnPositioning;
  var Quotes = root.WriteOnQuotes;
  var Skim = root.WriteOnSkim;
  var ViewMode = root.WriteOnViewMode;

  /**
   * The part, wired to the app context. Returns what app.js still calls: Skim view drawn and switched,
   * the brief opened and wired, and the Lab Guide and the trim walkthrough.
   */
  function install(app) {
    var acceptTrimProposal = app.acceptTrimProposal;
    var activeDoc = app.activeDoc;
    var activeMeta = app.activeMeta;
    var currentViewMode = app.currentViewMode;
    var draftBrief = app.draftBrief;
    var el = app.el;
    var endingFound = app.endingFound;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var plainParagraphs = app.plainParagraphs;
    var pointFound = app.pointFound;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var refreshChannelPreviewsIfOpen = app.refreshChannelPreviewsIfOpen;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var renderAiReaders = app.renderAiReaders;
    var renderBackedClaims = app.renderBackedClaims;
    var renderBriefReaders = app.renderBriefReaders;
    var renderChannelPreviews = app.renderChannelPreviews;
    var renderLabLawWeek = app.renderLabLawWeek;
    var renderPageBlocks = app.renderPageBlocks;
    var renderTrimProposals = app.renderTrimProposals;
    var renderViewMode = app.renderViewMode;
    var saveSettings = app.saveSettings;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var setViewMode = app.setViewMode;
    var showToast = app.showToast;
    var shownThemeHas = app.shownThemeHas;
    var state = app.state;
    var updateBudgetAndSessionUi = app.updateBudgetAndSessionUi;
    var viewModeForLab = app.viewModeForLab;
    var wireIdeas = app.wireIdeas;
    var openAccessibleModal = app.modal.open;
    var closeAccessibleModal = app.modal.close;

    /* --------------------------------------------------------------------------
     * Skim view (issue #42, CM5; src/skim.js): what a skimmer sees, in place of the page
     * ------------------------------------------------------------------------*/

    /** Skim's button in both switches while Skim view is on in Settings; none while it is off. */
    function placeSkimButtons(on, mode) {
      ['viewModeSwitch', 'mobileViewModeSwitch'].forEach(function (id) {
        var group = el(id);
        var btn = group.querySelector('[data-mode="' + ViewMode.SKIM + '"]');
        if (!on && btn) group.removeChild(btn);
        if (!on || btn) return;
        btn = document.createElement('button');
        btn.className = 'wo-mode-btn';
        btn.type = 'button';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('data-mode', ViewMode.SKIM);
        btn.setAttribute('aria-checked', String(mode === ViewMode.SKIM));
        btn.title = 'Skim: the title, headings, first sentences, bold text and the last line';
        btn.textContent = ViewMode.label(ViewMode.SKIM);
        btn.addEventListener('click', function () { setViewMode(ViewMode.SKIM); });
        group.appendChild(btn);
      });
    }

    /** Leave Skim view for the mode it was entered from, at a paragraph. */
    function skimTo(blockId) {
      setViewMode(state.skimFrom || 'write');
      focusAndPulseBlock(blockId);
    }

    function skimLine(tag, className, text) {
      var node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      return node;
    }

    var SKIM_LABELS = { bold: 'Bold', last: 'Last line' };

    /** The questions under a line of the skim: point first under a first sentence, the ending under the last line. */
    function skimAsked(item, point) {
      if (item.kind === 'first' && point.asked[item.blockId]) return point.asked[item.blockId];
      var isLast = item.kind === 'last' || item.last;
      return isLast ? point.ended[item.blockId] : null;
    }

    /** One line of the skim: a button that goes to its paragraph, with its questions under it. */
    function skimItem(item, asked) {
      var li = document.createElement('li');
      li.className = 'wo-skim-item wo-skim-' + item.kind + (item.level ? ' wo-skim-level-' + item.level : '');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-skim-go';
      btn.setAttribute('data-block-id', item.blockId);
      var label = SKIM_LABELS[item.kind] || (item.last ? SKIM_LABELS.last : '');
      if (label) btn.appendChild(skimLine('span', 'wo-skim-label', label));
      btn.appendChild(document.createTextNode(item.text));
      btn.addEventListener('click', function () { skimTo(item.blockId); });
      li.appendChild(btn);
      if (asked) {
        li.classList.add('is-asked');
        asked.questions.forEach(function (q) { li.appendChild(skimLine('p', 'wo-skim-ask', q)); });
      }
      return li;
    }

    /** The one thing, and the questions keyed by paragraph, only while the draft has the checks on. */
    function skimPoint(doc) {
      var brief = draftBrief(doc);
      if (!brief) return { asked: {}, ended: {}, oneThing: '' };
      var asked = {};
      pointFound(doc, brief.oneThing).forEach(function (f) { asked[f.blockId] = f; });
      var ended = {};
      endingFound(doc, brief.callToAction).forEach(function (f) { ended[f.blockId] = f; });
      return { asked: asked, ended: ended, oneThing: brief.oneThing };
    }

    /** Draw Skim view from the open draft: the title, the one thing (checks on), then the skim. */
    function renderSkimView() {
      var doc = activeDoc();
      var box = el('skimView');
      if (!doc || !box) return;
      var skim = Skim.view(Core.resolveCleanBlocks(doc), { title: doc.title, plain: Core.stripMarkdownFormatting });
      var point = skimPoint(doc);
      box.innerHTML = '';
      // The title once (U15): the page's heading when it says the title, else Skim's own line.
      if (!Skim.titleInItems(skim)) box.appendChild(skimLine('h2', 'wo-skim-title', skim.title || 'Untitled'));
      if (point.oneThing) {
        box.appendChild(skimLine('p', 'wo-skim-one', 'Your one thing: ' + point.oneThing));
        var note = Skim.oneSentence(point.oneThing);
        if (note) box.appendChild(skimLine('p', 'wo-skim-ask', note));
      }
      var list = document.createElement('ol');
      list.className = 'wo-skim-list';
      skim.items.forEach(function (item) { list.appendChild(skimItem(item, skimAsked(item, point))); });
      box.appendChild(list);
      if (!skim.items.length) box.appendChild(skimLine('p', 'wo-skim-empty', 'Nothing to skim yet: write a paragraph.'));
    }

    /** Redraw Skim view while it is shown, after the draft or its brief changed. */
    function refreshSkimIfShown() {
      if (currentViewMode() === ViewMode.SKIM) renderSkimView();
    }

    /** Settings' switch for Skim view: off takes Skim out of the switch, and leaves it if it is on. */
    function setSkimView(on) {
      if (!on && currentViewMode() === ViewMode.SKIM) setViewMode(state.skimFrom || 'review');
      state.settings.skimView = on;
      saveSettings();
      renderViewMode(currentViewMode());
    }

    /* --------------------------------------------------------------------------
     * The brief and the draft's clear writing and marketing checks (issue #42, CM1; src/brief.js)
     * ------------------------------------------------------------------------*/

    /** Keep the brief and the switch in the draft's own record, only what says something. */
    function setDraftBrief(doc, brief, checksOn) {
      var meta = doc.meta;
      var kept = Brief.metaFields({ brief: brief, clearWriting: checksOn });
      delete meta.brief;
      delete meta.clearWriting;
      Object.assign(meta, kept);
      scheduleSave();
    }

    /** The Lab's switch, and the brief's summary only while the draft has the checks on. */
    function renderLabClearWriting() {
      var meta = activeMeta();
      var on = Brief.checksOn(meta);
      el('labClearWritingToggle').checked = on;
      var rows = on ? briefRows(meta) : [];
      var list = el('labBriefSummary');
      list.innerHTML = '';
      rows.forEach(function (row) {
        var dt = document.createElement('dt');
        dt.textContent = row.label;
        var dd = document.createElement('dd');
        dd.textContent = row.text;
        list.appendChild(dt);
        list.appendChild(dd);
      });
      list.classList.toggle('wo-hidden', rows.length === 0);
      renderBackedClaims(meta, on);
      renderYouWeMeter(on);
      if (on) renderAiReaders();
      el('labIdeasBtn').classList.toggle('wo-hidden', !on);
      renderLabLawWeek(on);
    }

    /** The brief's summary rows, its kind first, without the fields the kind doesn't ask for (#147 TS1). */
    function briefRows(meta) {
      var kind = PieceKinds.kindOf(meta);
      var rows = Brief.summary(PieceKinds.briefFor(kind, Brief.normalize(meta.brief)));
      return kind ? [{ label: 'Kind', text: PieceKinds.describe(kind).label }].concat(rows) : rows;
    }

    /** The Marketing meter (issue #42, CM3): "you/your" against "we/our/us" in this draft, while the checks are on. */
    function renderYouWeMeter(on) {
      el('labMarketing').classList.toggle('wo-hidden', !on);
      if (!on) return;
      var counts = Marketing.youAndWe(plainParagraphs(activeDoc()), { unquote: Quotes.withoutQuotes });
      var reading = Marketing.meter(counts);
      var meter = el('labYouWe');
      var percent = Math.round(reading.youShare * 100);
      meter.setAttribute('aria-valuenow', String(percent));
      meter.setAttribute('aria-valuetext', reading.you + ' “you”, ' + reading.we + ' “we”');
      el('labYouWeFill').style.width = percent + '%';
      el('labYouWeCounts').textContent = 'you ' + reading.you + ' · we ' + reading.we;
      el('labYouWeText').textContent = reading.text;
    }

    function briefFields() {
      return Array.prototype.slice.call(el('briefForm').querySelectorAll('[data-brief]'));
    }

    function readBriefForm() {
      var brief = {};
      briefFields().forEach(function (f) { brief[f.getAttribute('data-brief')] = f.value; });
      return brief;
    }

    function syncBriefAudienceOwn() {
      el('briefAudienceOwn').classList.toggle('wo-hidden', el('briefAudience').value !== 'own');
    }

    /** The brief's form as the draft has it. */
    function fillBrief() {
      var meta = activeMeta();
      var brief = Brief.normalize(meta.brief);
      briefFields().forEach(function (f) { f.value = brief[f.getAttribute('data-brief')]; });
      el('briefChecksToggle').checked = Brief.checksOn(meta);
      el('briefKind').value = PieceKinds.kindOf(meta);
      el('briefFromCardBtn').classList.toggle('wo-hidden', Positioning.isEmpty(state.settings.positioning));
      renderBriefReaders();
      syncBriefAudienceOwn();
      syncBriefKind();
    }

    function openBrief(trigger) {
      fillBrief();
      openAccessibleModal('briefModal', trigger);
    }

    /** The draft came from another window or a sync: its open brief shows it, since an edit there stores the whole form. */
    function refreshBrief() {
      if (!el('briefModal').classList.contains('wo-hidden')) fillBrief();
    }

    /**
     * The brief's form for its kind of piece (#147 TS1): its note, the fields it asks for under its
     * own names, the rest hidden (and kept: they show again if the kind changes back).
     */
    function syncBriefKind() {
      var kind = el('briefKind').value;
      el('briefKindNote').textContent = PieceKinds.describe(kind).note;
      Array.prototype.forEach.call(el('briefForm').querySelectorAll('.wo-setting-stack'), function (stack) {
        var field = stack.querySelector('[data-brief], [data-brief-field]');
        if (!field) return;
        var name = field.getAttribute('data-brief') || field.getAttribute('data-brief-field');
        var label = stack.querySelector('label');
        if (!label.hasAttribute('data-plain')) label.setAttribute('data-plain', label.textContent);
        label.textContent = PieceKinds.fieldLabel(kind, name) || label.getAttribute('data-plain');
        stack.classList.toggle('wo-hidden', !PieceKinds.showsField(kind, name));
      });
    }

    /** Keep the draft's kind of piece in its own record, beside the brief, only when it has one. */
    function setDraftKind(doc, kind) {
      var meta = doc.meta;
      delete meta.pieceKind;
      Object.assign(meta, PieceKinds.metaFields({ pieceKind: kind }));
    }

    function onBriefEdited() {
      syncBriefAudienceOwn();
      syncBriefKind();
      setDraftKind(activeDoc(), el('briefKind').value);
      setDraftBrief(activeDoc(), readBriefForm(), el('briefChecksToggle').checked);
      refreshStatsAndLabIndicators();
      refreshChannelPreviewsIfOpen();
      refreshSkimIfShown();
    }

    function onChecksSwitched(checked) {
      var doc = activeDoc();
      setDraftBrief(doc, doc.meta.brief, checked);
      refreshStatsAndLabIndicators();
      refreshChannelPreviewsIfOpen();
      refreshSkimIfShown();
    }

    /** Start the brief from the positioning card (#147 TS3): only its blank fields are filled. */
    function briefFromCard() {
      var brief = Positioning.briefFrom(state.settings.positioning, readBriefForm());
      briefFields().forEach(function (f) { f.value = brief[f.getAttribute('data-brief')]; });
      onBriefEdited();
      showToast('Blank fields filled from your positioning card');
    }

    function fillBriefChoices(select, list) {
      [{ id: '', label: 'Not set' }].concat(list).forEach(function (item) {
        var opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = item.label;
        select.appendChild(opt);
      });
    }

    function wireBrief() {
      fillBriefChoices(el('briefAudience'), Brief.AUDIENCES);
      fillBriefChoices(el('briefAwareness'), Brief.AWARENESS);
      fillBriefChoices(el('briefKind'), PieceKinds.KINDS);
      el('labBriefBtn').addEventListener('click', function () { openBrief(el('labBriefBtn')); });
      el('publishBriefBtn').addEventListener('click', function () { openBrief(el('publishBriefBtn')); });
      el('closeBriefBtn').addEventListener('click', function () { closeAccessibleModal('briefModal'); });
      el('briefForm').addEventListener('input', onBriefEdited);
      el('briefForm').addEventListener('change', onBriefEdited);
      el('briefForm').addEventListener('submit', function (ev) { ev.preventDefault(); });
      el('briefFromCardBtn').addEventListener('click', briefFromCard);
      el('labClearWritingToggle').addEventListener('change', function () {
        onChecksSwitched(el('labClearWritingToggle').checked);
      });
      ['blogTitleInput', 'blogExcerptInput'].forEach(function (id) {
        el(id).addEventListener('input', renderChannelPreviews);
      });
      wireIdeas();
    }

    /* --------------------------------------------------------------------------
     * Floating Lab Guide (6 Inline Lenses) & Cut-by-Cut Trim Walkthrough
     * ------------------------------------------------------------------------*/

    function updateLabGuideLensBadges() {
      var doc = activeDoc();
      if (!doc || !Guides.analyzeLabGuideLenses) return;
      var allIds = (Guides.LAB_GUIDE_LENSES || []).map(function (l) {
        return l.id;
      });
      var allCounts = Guides.analyzeLabGuideLenses(doc, allIds);
      allIds.forEach(function (id) {
        var badge = el('lensBadge-' + id);
        if (badge) badge.textContent = String((allCounts.countsByLens && allCounts.countsByLens[id]) || 0);
      });
      var checkboxes = document.querySelectorAll('.js-lab-lens');
      for (var i = 0; i < checkboxes.length; i += 1) {
        checkboxes[i].checked = state.activeLabLenses.indexOf(checkboxes[i].value) !== -1;
      }
    }

    function openLabGuideOverlay(force) {
      var overlay = el('labGuideOverlay');
      if (!overlay) return false;
      var willOpen = typeof force === 'boolean' ? force : overlay.classList.contains('wo-hidden');
      if (willOpen) {
        viewModeForLab();
        updateLabGuideLensBadges();
        updateBudgetAndSessionUi(activeDoc(), Core.computeDocumentStats(activeDoc()));
      }
      overlay.classList.toggle('wo-hidden', !willOpen);
      el('minLabBtn').setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      return willOpen;
    }

    /** In Midnight blue, LAB opens the Lab as a menu above it, as the reference does (slice 15e). */
    function labOpensAsMenu() {
      return shownThemeHas('labAsMenu');
    }

    /** Mark the trim whose cuts are on the page as the take showing; 0 is the original. */
    function markGuideTrim(pct) {
      Array.prototype.forEach.call(document.querySelectorAll('.js-guide-trim'), function (btn) {
        btn.setAttribute('aria-pressed', Number(btn.getAttribute('data-pct')) === pct ? 'true' : 'false');
      });
    }

    function toggleLabLens(lensId, checked) {
      var idx = state.activeLabLenses.indexOf(lensId);
      var enable = typeof checked === 'boolean' ? checked : idx === -1;
      if (enable && idx === -1) state.activeLabLenses.push(lensId);
      else if (!enable && idx !== -1) state.activeLabLenses.splice(idx, 1);

      if (Guides.analyzeLabGuideLenses) {
        state.labLensReport = state.activeLabLenses.length
          ? Guides.analyzeLabGuideLenses(activeDoc(), state.activeLabLenses)
          : null;
      }
      updateLabGuideLensBadges();
      renderPageBlocks();
      return state.activeLabLenses;
    }

    function updateWalkthroughBar() {
      var bar = el('trimWalkthroughBar');
      if (!bar) return;
      if (!state.walkthroughActive || !state.trimProposals || state.trimProposals.length === 0) {
        bar.classList.add('wo-hidden');
        state.walkthroughActive = false;
        return;
      }
      state.walkthroughIndex = Math.max(0, Math.min(state.walkthroughIndex, state.trimProposals.length - 1));
      var cur = state.trimProposals[state.walkthroughIndex];
      bar.classList.remove('wo-hidden');
      if (el('trimWalkSummary')) {
        el('trimWalkSummary').textContent =
          (state.walkthroughLabel || 'Trim preview') +
          ' · ' +
          (state.walkthroughIndex + 1) +
          ' of ' +
          state.trimProposals.length +
          ' cuts';
      }
      if (el('trimWalkPhrase')) {
        el('trimWalkPhrase').textContent =
          '"' + cur.phrase + '"' + (cur.replacement ? ' → "' + cur.replacement + '"' : '') + ' (' + cur.reason + ')';
      }
      focusAndPulseBlock(cur.blockId);
    }

    function startTrimWalkthrough(proposals, label) {
      state.trimProposals = Array.isArray(proposals) ? proposals.slice() : [];
      if (state.trimProposals.length === 0) {
        stopTrimWalkthrough();
        showToast('No trim candidates to walk through');
        return false;
      }
      state.walkthroughActive = true;
      state.walkthroughIndex = 0;
      state.walkthroughLabel = label || 'Trim preview';
      if (el('labGuideOverlay')) el('labGuideOverlay').classList.add('wo-hidden');
      updateWalkthroughBar();
      renderPageBlocks();
      return true;
    }

    function walkthroughStep(delta) {
      if (!state.walkthroughActive || !state.trimProposals.length) return;
      state.walkthroughIndex =
        (state.walkthroughIndex + delta + state.trimProposals.length) % state.trimProposals.length;
      updateWalkthroughBar();
      renderPageBlocks();
    }

    function keepCurrentWalkthroughCut() {
      if (!state.walkthroughActive || !state.trimProposals.length) return false;
      state.trimProposals.splice(state.walkthroughIndex, 1);
      renderTrimProposals();
      if (state.trimProposals.length === 0) {
        stopTrimWalkthrough();
      } else {
        updateWalkthroughBar();
        renderPageBlocks();
      }
      return true;
    }

    function ghostCurrentWalkthroughCut() {
      if (!state.walkthroughActive || !state.trimProposals.length) return false;
      var cur = state.trimProposals[state.walkthroughIndex];
      acceptTrimProposal(cur.id, false);
      if (state.trimProposals.length === 0) {
        stopTrimWalkthrough();
        recordHistorySnapshot('Completed trim walkthrough');
      } else {
        updateWalkthroughBar();
        renderPageBlocks();
      }
      return true;
    }

    function makeAllWalkthroughCuts() {
      if (!state.trimProposals || !state.trimProposals.length) return false;
      pushUndoSnapshot();
      var list = state.trimProposals.slice();
      list.forEach(function (p) {
        acceptTrimProposal(p.id, true);
      });
      state.trimProposals = [];
      recordHistorySnapshot('Made all walkthrough cuts');
      stopTrimWalkthrough();
      renderTrimProposals();
      renderPageBlocks();
      saveToStorage();
      if (Audio) Audio.playSweep();
      showToast('Ghosted ' + list.length + ' cuts safely in draft');
      return true;
    }

    function stopTrimWalkthrough() {
      state.walkthroughActive = false;
      markGuideTrim(0);
      if (el('trimWalkthroughBar')) el('trimWalkthroughBar').classList.add('wo-hidden');
      renderPageBlocks();
    }

    return {
      renderLabClearWriting: renderLabClearWriting,
      openBrief: openBrief,
      refreshBrief: refreshBrief,
      wireBrief: wireBrief,
      updateLabGuideLensBadges: updateLabGuideLensBadges,
      openLabGuideOverlay: openLabGuideOverlay,
      labOpensAsMenu: labOpensAsMenu,
      markGuideTrim: markGuideTrim,
      toggleLabLens: toggleLabLens,
      startTrimWalkthrough: startTrimWalkthrough,
      walkthroughStep: walkthroughStep,
      keepCurrentWalkthroughCut: keepCurrentWalkthroughCut,
      ghostCurrentWalkthroughCut: ghostCurrentWalkthroughCut,
      makeAllWalkthroughCuts: makeAllWalkthroughCuts,
      stopTrimWalkthrough: stopTrimWalkthrough,
      placeSkimButtons: placeSkimButtons,
      renderSkimView: renderSkimView,
      refreshSkimIfShown: refreshSkimIfShown,
      setSkimView: setSkimView
    };
  }

  root.WriteOnLabPlacesUi = { install: install };
})(globalThis);
