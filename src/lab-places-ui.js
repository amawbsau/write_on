/*
 * Write_On's Lab places that stand on their own (ADR 0037): the switch for the draft's clear
 * writing checks and the Lab Guide with the cut-by-cut trim walkthrough. A UI part: app.js
 * builds the app context and calls install(app) once; what these places draw and bind lives here, and
 * every rule they follow lives in their gated logic modules (clear-writing.js, guides.js, lab.js).
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var ClearWriting = root.WriteOnClearWriting;
  var Core = root.WriteOnCore;
  var Guides = root.WriteOnGuides;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the checks' switch drawn and
   * wired, and the Lab Guide and the trim walkthrough.
   */
  function install(app) {
    var acceptTrimProposal = app.acceptTrimProposal;
    var activeDoc = app.activeDoc;
    var el = app.el;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var renderPageBlocks = app.renderPageBlocks;
    var renderTrimProposals = app.renderTrimProposals;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var showToast = app.showToast;
    var state = app.state;
    var updateBudgetAndSessionUi = app.updateBudgetAndSessionUi;
    var viewModeForLab = app.viewModeForLab;
    var wireIdeas = app.wireIdeas;

    /* --------------------------------------------------------------------------
     * The draft's clear writing checks (issue #42, CM1; src/clear-writing.js) and the idea tools' button
     * ------------------------------------------------------------------------*/

    /** The Lab's switch as the draft has it, and the way to the idea tools while it is on. */
    function renderLabClearWriting() {
      var on = ClearWriting.isOn(activeDoc().meta);
      el('labClearWritingToggle').checked = on;
      el('labIdeasBtn').classList.toggle('wo-hidden', !on);
    }

    function onChecksSwitched() {
      ClearWriting.set(activeDoc().meta, el('labClearWritingToggle').checked);
      scheduleSave();
      refreshStatsAndLabIndicators();
    }

    function wireClearWriting() {
      el('labClearWritingToggle').addEventListener('change', onChecksSwitched);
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
      return willOpen;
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
      wireClearWriting: wireClearWriting,
      updateLabGuideLensBadges: updateLabGuideLensBadges,
      openLabGuideOverlay: openLabGuideOverlay,
      markGuideTrim: markGuideTrim,
      toggleLabLens: toggleLabLens,
      startTrimWalkthrough: startTrimWalkthrough,
      walkthroughStep: walkthroughStep,
      keepCurrentWalkthroughCut: keepCurrentWalkthroughCut,
      ghostCurrentWalkthroughCut: ghostCurrentWalkthroughCut,
      makeAllWalkthroughCuts: makeAllWalkthroughCuts,
      stopTrimWalkthrough: stopTrimWalkthrough
    };
  }

  root.WriteOnLabPlacesUi = { install: install };
})(globalThis);
