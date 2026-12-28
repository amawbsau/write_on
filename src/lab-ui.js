/*
 * Write_On's Lab places that read the draft (ADR 0037): the style guides' Copy Desk and its findings, the
 * Echo Radar, the checks the Lab runs on the plain paragraphs (clashes, slips, listed phrases, claims,
 * benefits, words used often), "Show me" on a finding, and the reader's report. A UI part: app.js builds
 * the app context and calls install(app) once; what this part draws and binds lives here, and every
 * rule it follows lives in its gated logic modules (style-guides.js, lab-view.js, readers-report.js,
 * and the check modules).
 */
(function (root) {
  'use strict';

  var Alternatives = root.WriteOnAlternatives;
  var Audio = root.WriteOnAudio;
  var Claims = root.WriteOnClaims;
  var Consistency = root.WriteOnConsistency;
  var Core = root.WriteOnCore;
  var FeedbackOnly = root.WriteOnFeedbackOnly;
  var Guides = root.WriteOnGuides;
  var LabView = root.WriteOnLabView;
  var Marketing = root.WriteOnMarketingChecks;
  var PhraseLists = root.WriteOnPhraseLists;
  var Quotes = root.WriteOnQuotes;
  var ReadersReport = root.WriteOnReadersReport;
  var Repeats = root.WriteOnRepeats;
  var Slips = root.WriteOnSlips;
  var WatchList = root.WriteOnWatchList;
  var AiProviders = root.WriteOnAiProviders;
  var OfflineTakes = root.WriteOnOfflineTakes;

  /**
   * The part, wired to the app context. Returns what app.js still calls: the style guides and the
   * Echo Radar drawn, the checks the Lab runs, "Show me", and the reader's report.
   */
  function install(app) {
    var aiAttempt = app.aiAttempt;
    var aiAzure = app.aiAzure;
    var aiKeyParam = app.aiKeyParam;
    var aiParams = app.aiParams;
    var aiReady = app.aiReady;
    var aiTransport = app.aiTransport;
    var bodyParagraphs = app.bodyParagraphs;
    var cardButton = app.cardButton;
    var findBlock = app.findBlock;
    var labFindingCard = app.labFindingCard;
    var labWorthALook = app.labWorthALook;
    var markSessionActivity = app.markSessionActivity;
    var markShownWords = app.markShownWords;
    var phraseListIds = app.phraseListIds;
    var plainParagraphs = app.plainParagraphs;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var renderLabDrawer = app.renderLabDrawer;
    var renderPageBlocks = app.renderPageBlocks;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;
    var showMeButton = app.showMeButton;
    var showToast = app.showToast;
    var activeDoc = app.activeDoc;
    var state = app.state;
    var el = app.el;

    /* --------------------------------------------------------------------------
     * Place 3: The Lab, Style Guides Copy Desk, Lab Guide & Craft Lenses
     * ------------------------------------------------------------------------*/

    /** A paragraph scrolled to the middle of the page; null when it isn't on the page. */
    function scrollToBlock(blockId) {
      var blkEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
      if (blkEl && typeof blkEl.scrollIntoView === 'function') blkEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return blkEl;
    }

    function focusAndPulseBlock(blockId) {
      var blkEl = scrollToBlock(blockId);
      if (!blkEl) return;
      blkEl.classList.add('is-pulse');
      setTimeout(function () {
        blkEl.classList.remove('is-pulse');
      }, 1100);
    }

    /** The suggestion in the case of the words it stands for: a capital begins it when a capital began them. */
    function inCaseOf(matched, suggestion) {
      if (/^[A-Z]/.test(matched) && /^[a-z]/.test(suggestion)) return suggestion.charAt(0).toUpperCase() + suggestion.slice(1);
      return suggestion;
    }

    /** Where the phrase stands in a run of text (its own case first, then any), or -1. */
    function phraseAt(val, phrase) {
      var idx = val.indexOf(phrase);
      return idx === -1 ? val.toLowerCase().indexOf(phrase.toLowerCase()) : idx;
    }

    /** The tokens a run of text becomes when the phrase in it takes the suggestion as an alternative. */
    function altTokensFor(val, idx, phrase, suggestion) {
      var matched = val.slice(idx, idx + phrase.length);
      var before = val.slice(0, idx);
      var after = val.slice(idx + phrase.length);
      var out = [];
      if (before) out.push({ kind: 'text', value: before });
      out.push({ kind: 'alt', options: [matched, inCaseOf(matched, suggestion)], active: 1 });
      if (after) out.push({ kind: 'text', value: after });
      return out;
    }

    function replaceFirstPhraseWithAlt(rawVariant, phrase, suggestion) {
      if (!rawVariant || !phrase || !suggestion) return { applied: false, text: rawVariant };
      var tokens = Core.parseInlineTokens(rawVariant);
      for (var i = 0; i < tokens.length; i += 1) {
        if (tokens[i].kind !== 'text') continue;
        var val = tokens[i].value || '';
        var idx = phraseAt(val, phrase);
        if (idx === -1) continue;
        tokens.splice.apply(tokens, [i, 1].concat(altTokensFor(val, idx, phrase, suggestion)));
        if (!Core.newTakesHold(tokens)) return { applied: false, refused: true, text: rawVariant };
        if (Guides.syncArticlesInTokens) tokens = Guides.syncArticlesInTokens(tokens).tokens;
        return { applied: true, text: Core.serializeInlineTokens(Core.mergeAdjacentTextTokens(tokens)) };
      }
      return { applied: false, text: rawVariant };
    }

    function applyStyleFindingAsAlt(blockId, phrase, suggestion) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk || !phrase || !suggestion) return false;
      var res = replaceFirstPhraseWithAlt(blk.variants[blk.activeVariant], phrase, suggestion);
      if (res.refused) showToast(Alternatives.refusedNote(suggestion));
      if (!res.applied) return false;
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = res.text;
      state.styleReport = null;
      recordHistorySnapshot('Stacked style suggestion as Alt');
      renderSingleBlock(blockId);
      if (state.labOpen) renderLabDrawer();
      saveToStorage();
      if (Audio) Audio.playTick(1);
      showToast('Stacked "' + suggestion + '" as a take');
      return true;
    }

    function applyStyleFindingAsGhost(blockId, phrase) {
      var doc = activeDoc();
      var blk = findBlock(doc, blockId);
      if (!blk || !phrase) return false;
      var res = OfflineTakes.applyTrimToVariant(blk.variants[blk.activeVariant], { phrase: phrase, replacement: '' });
      if (!res.applied) return false;
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = res.text;
      state.styleReport = null;
      markSessionActivity(blockId, 'ghosted');
      recordHistorySnapshot('Ghosted style flag');
      renderSingleBlock(blockId);
      if (state.labOpen) renderLabDrawer();
      saveToStorage();
      if (Audio) Audio.playSweep();
      showToast('Ghosted flagged phrase');
      return true;
    }

    /**
     * The style guides' report on this draft as it is now: made again whenever the draft, the take
     * shown, the ghosting or the guides change, so the Lab never shows another draft's findings.
     * An AI review stands only while the draft it read is unchanged.
     */
    function refreshStyleReport(doc) {
      var ids = state.activeStyleGuides || [];
      if (!doc || !ids.length || !Guides.analyzeStyleGuides) {
        state.styleReport = null;
        return null;
      }
      var key = LabView.draftKey(doc, ids);
      if (!state.styleReport || state.styleReport.draftKey !== key) {
        state.styleReport = Guides.analyzeStyleGuides(doc, ids);
        state.styleReport.draftKey = key;
      }
      return state.styleReport;
    }

    /** A craft lens's report on this draft as it is now, made once per change of the draft. */
    var lensReports = { key: null, reports: {} };
    function craftLensReport(name, doc, make) {
      var key = LabView.draftKey(doc, []);
      if (lensReports.key !== key) lensReports = { key: key, reports: {} };
      if (!lensReports.reports[name]) lensReports.reports[name] = make();
      return lensReports.reports[name];
    }

    function toggleStyleGuide(guideId, force) {
      var list = Array.isArray(state.activeStyleGuides) ? state.activeStyleGuides.slice() : [];
      var idx = list.indexOf(guideId);
      var shouldEnable = typeof force === 'boolean' ? force : idx === -1;
      if (shouldEnable && idx === -1) list.push(guideId);
      else if (!shouldEnable && idx !== -1) list.splice(idx, 1);
      state.activeStyleGuides = list;
      state.styleReport = null;
      if (state.labOpen) renderStyleGuidesSection();
      renderPageBlocks();
      return state.activeStyleGuides;
    }

    /** The guide chips lit for the guides that are on. */
    function markGuideChips(activeIds) {
      var chips = document.querySelectorAll('.js-style-guide-chip');
      for (var i = 0; i < chips.length; i += 1) {
        var gid = chips[i].getAttribute('data-guide');
        chips[i].classList.toggle('is-active', activeIds.indexOf(gid) !== -1);
      }
    }

    function renderScorecard(scoreEl, report) {
      scoreEl.innerHTML = '';
      var sc = report.scorecard || {};
      [
        { label: 'Flags', val: sc.flags || 0 },
        { label: 'Passive verbs', val: sc.passive || 0 },
        { label: 'Words you could cut', val: sc.wordsToCut || 0 }
      ].forEach(function (item) {
        var chip = document.createElement('span');
        chip.className = 'wo-count-chip';
        chip.textContent = item.label + ': ' + item.val;
        scoreEl.appendChild(chip);
      });
    }

    function styleFindingsEmpty(activeIds) {
      var msg = document.createElement('div');
      msg.className = 'wo-empty-state';
      msg.textContent = activeIds.length
        ? 'Nothing from the style guides that the Lab hasn’t said already.'
        : 'Select one or more Style Guides above (Orwell, Economist, Strunk & White, Zinsser, Tufte, Plain English, Hemingway).';
      return msg;
    }

    function renderStyleGuidesSection() {
      var doc = activeDoc();
      if (!doc) return;
      var activeIds = state.activeStyleGuides || [];
      markGuideChips(activeIds);
      var report = refreshStyleReport(doc) || { scorecard: {}, findings: [] };
      var scoreEl = el('styleScorecardGrid');
      var listEl = el('styleFindingsList');
      if (!scoreEl || !listEl) return;
      renderScorecard(scoreEl, report);
      listEl.innerHTML = '';
      var shown = labWorthALook().filter(function (f) { return f.lens === 'style'; });
      if (!shown.length) {
        listEl.appendChild(styleFindingsEmpty(activeIds));
        return;
      }
      shown.forEach(function (f) {
        listEl.appendChild(labFindingCard(f));
      });
    }

    /** The AI style review's button: busy while it runs, as it was after. */
    function setStyleReviewBusy(btn, busy, prev) {
      if (!btn) return;
      btn.disabled = busy;
      btn.textContent = busy ? 'Reviewing…' : prev || 'Deepen w/ AI';
    }

    async function runAiStyleReview() {
      var doc = activeDoc();
      if (!doc || !Guides.requestAiStyleReview) return null;
      var btn = el('aiStyleReviewBtn');
      var prev = btn ? btn.textContent : '';
      setStyleReviewBusy(btn, true, prev);
      try {
        var res = FeedbackOnly.styleReview(await Guides.requestAiStyleReview({
          provider: state.settings.provider,
          apiKey: aiKeyParam(),
          model: state.settings.model,
          baseUrl: state.settings.baseUrl,
          azure: aiAzure(),
          blocks: doc.blocks,
          guideIds: state.activeStyleGuides
        }, aiTransport()), state.settings);
        res.draftKey = LabView.draftKey(doc, state.activeStyleGuides);
        state.styleReport = res;
        renderStyleGuidesSection();
        renderPageBlocks();
        showToast(['Editorial Desk refreshed (' + (res.source || 'offline') + ')', FeedbackOnly.droppedNote(res.dropped)].filter(Boolean).join('. '));
        return res;
      } catch (err) {
        showToast(err && err.message ? err.message : 'AI style review failed');
        return null;
      } finally {
        setStyleReviewBusy(btn, false, prev);
      }
    }

    function renderEchoRadarList() {
      var listEl = el('echoRadarList');
      if (!listEl) return;
      listEl.innerHTML = '';

      if (el('craftCadenceToggle')) el('craftCadenceToggle').checked = Boolean(state.craftCadence);
      if (el('craftAbstractToggle')) el('craftAbstractToggle').checked = Boolean(state.craftAbstract);
      if (el('craftEchoToggle')) el('craftEchoToggle').checked = Boolean(state.craftEcho);
      el('craftRepeatsToggle').checked = Boolean(state.craftRepeats);
      if (el('craftSpineToggle')) el('craftSpineToggle').checked = Boolean(state.spineView);
      if (el('craftTodaysInkToggle')) el('craftTodaysInkToggle').checked = Boolean(state.todaysInk);

      if (!state.craftEcho || !Guides.analyzeEchoRadar) return;
      var echoes = Guides.analyzeEchoRadar(activeDoc(), 60);
      state.echoReport = echoes;

      if (echoes.length === 0) {
        var clean = document.createElement('div');
        clean.className = 'wo-empty-state';
        clean.textContent = 'Echo Radar clear — no unintentional repeated words within 60 words.';
        listEl.appendChild(clean);
        return;
      }

      echoes.slice(0, 8).forEach(function (ec) {
        var card = document.createElement('div');
        card.className = 'wo-card wo-finding-card';

        var badge = document.createElement('span');
        badge.className = 'wo-finding-kind';
        badge.textContent = 'Echo · ' + ec.distanceWords + 'w apart';

        var msg = document.createElement('p');
        msg.className = 'wo-card-text';
        msg.textContent = '"' + ec.word + '" repeats nearby.';

        var acts = document.createElement('div');
        acts.className = 'wo-card-actions';
        // A chip only for a synonym there is (writing help item 6, the owner's decision of 13 December).
        (ec.suggestions || []).slice(0, 3).forEach(function (syn) {
          acts.appendChild(app.finishUi.changing(cardButton('+ Take: ' + syn, function () {
            applyStyleFindingAsAlt(ec.secondBlockId, ec.word, syn);
          })));
        });
        acts.appendChild(showMeButton('Show me', function () {
          showLabFinding({ kind: 'nearEcho', matches: [ec.word], blockId: ec.secondBlockId, alsoIn: [ec.firstBlockId] });
        }));

        card.addEventListener('click', function () {
          focusAndPulseBlock(ec.secondBlockId);
        });
        card.appendChild(badge);
        card.appendChild(msg);
        card.appendChild(acts);
        listEl.appendChild(card);
      });
    }

    /**
     * Where the draft disagrees with itself (src/consistency.js, writing help item 2a): its shown,
     * unghosted paragraphs as plain text, quotations left out of the words it counts.
     */
    function consistencyClashes(doc) {
      return Consistency.clashes(plainParagraphs(doc), Quotes.withoutQuotes);
    }

    /** The likely slips (src/slips.js, writing help item 2b), asked of the same plain paragraphs. */
    function likelySlips(doc) {
      return Slips.slips(plainParagraphs(doc), Quotes.withoutQuotes);
    }

    /**
     * The phrase lists' findings (src/phrase-lists.js, writing help item 4a), asked of the same
     * plain paragraphs, with the author's watch list and "never check" (src/watch-list.js, item 4b).
     */
    function listedPhrases(doc) {
      var opts = WatchList.options(state.settings, phraseListIds());
      opts.unquote = Quotes.withoutQuotes;
      return PhraseLists.find(plainParagraphs(doc), opts);
    }

    /**
     * The claims that need proof (src/claims.js, issue #42 CM2), asked of the same plain paragraphs,
     * less those the author ticked as backed in this draft.
     */
    function claimsFound(doc) {
      return Claims.find(plainParagraphs(doc), { unquote: Quotes.withoutQuotes, backed: doc.meta.backedClaims });
    }

    function isHeading(b) {
      return /^h[1-6]$/.test(b.type);
    }

    /**
     * The specs and features with no "so what" (src/marketing-checks.js, issue #42 CM3), asked of
     * the plain paragraphs less the headings: a heading names a topic, it doesn't sell one.
     */
    function benefitsFound(doc) {
      return Marketing.benefits(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes });
    }

    /**
     * The words and phrases used often across the draft (src/repeats.js, writing help item 6), asked
     * of the paragraphs less the headings, without the author's "never check" phrases.
     */
    function usedOftenFound(doc) {
      return Repeats.find(bodyParagraphs(doc), {
        unquote: Quotes.withoutQuotes, skip: WatchList.stored(state.settings.phraseNeverCheck)
      }).items;
    }

    /**
     * Show me: a finding's paragraph, or for one in several (used often), the next of them each time.
     * A finding about repeated words marks the words (slice U8); any other pulses the paragraph.
     */
    function showLabFinding(f) {
      var target = f.blockId;
      if (f.blockIds) {
        target = Repeats.nextPlace(f, state.usedOftenShown[f.key]);
        state.usedOftenShown[f.key] = target;
      }
      if (markShownWords(f, target)) scrollToBlock(target);
      else focusAndPulseBlock(target);
    }

    /* --------------------------------------------------------------------------
     * The reader's report (writing help item 12; logic in src/readers-report.js): the author's AI
     * provider says what the draft is saying and comments on up to five phrases it quotes. It is
     * sent only when asked, the active draft's shown words only, as AI trims are; the answer is
     * kept for this session only, never stored. Comments are found again in the draft each time
     * they're shown, so one whose words were edited away goes.
     * ------------------------------------------------------------------------*/

    function readerItem(c) {
      var row = document.createElement('li');
      row.className = 'wo-reader-item';
      row.setAttribute('data-reader-key', c.key);
      var quote = document.createElement('q');
      quote.className = 'wo-reader-quote';
      quote.textContent = c.quote;
      var said = document.createElement('p');
      said.className = 'wo-reader-comment';
      said.textContent = c.comment;
      var show = showMeButton('Show me “' + c.quote + '”', function () { showLabFinding(c); });
      row.appendChild(quote);
      row.appendChild(said);
      row.appendChild(show);
      return row;
    }

    function readerGoneNote(gone) {
      if (!gone) return '';
      return gone + (gone === 1 ? ' comment no longer matches' : ' comments no longer match') + ' the draft: its words have changed.';
    }

    /** The active draft's report, its comments found again in the draft as it is now. */
    function renderReadersReport() {
      var doc = activeDoc();
      var report = state.readerReport;
      var mine = Boolean(doc && report && report.docId === doc.id);
      el('readerReportBtn').disabled = state.readerAsking;
      el('readerReportBody').classList.toggle('wo-hidden', !mine);
      var list = el('readerReportList');
      list.innerHTML = '';
      if (!mine) return;
      var placed = ReadersReport.place(report.comments, plainParagraphs(doc));
      el('readerReportSaying').textContent = report.saying;
      placed.comments.forEach(function (c) { list.appendChild(readerItem(c)); });
      el('readerReportStatus').textContent = readerGoneNote(placed.gone);
    }

    function readerStatus(text) {
      el('readerReportStatus').textContent = text;
    }

    /*
     * A report's reply may hold the model's thinking before its answer (a current Claude model thinks
     * when the request leaves `thinking` out, and the thinking counts against the limit): 8,000 tokens
     * leaves room for both on a long draft (WH12c, the owner's decision of 14 December 2026; WH12b's
     * 4,000 could run short, and 1,500 cut reports off).
     */
    var REPORT_TOKENS = 8000;

    /**
     * The provider's report for `prompt`, read as a reader's report is: pinned, wording cut. As
     * { report, why }: no report, and why, when the reply can't be read (cut off, no text, not one).
     */
    async function fetchAiReport(prompt, paragraphs) {
      var reply = await AiProviders.requestAiReply(aiParams(REPORT_TOKENS), prompt.system, prompt.user, aiTransport());
      var read = ReadersReport.read(reply);
      if (!read.body) return { report: null, why: read.why };
      var clean = FeedbackOnly.report(read.body);
      var report = ReadersReport.pin(clean, paragraphs);
      report.wordingCut += clean.dropped;
      return { report: report, why: '' };
    }

    /** The toast after asking for a report: why it failed, or `note` on the report that came. */
    function reportToast(got, note) {
      if (got.failed) return 'The AI didn’t answer (' + got.failed + '): the report is as it was';
      if (got.value.why) return got.value.why + ': the report is as it was. Try again';
      return note(got.value.report);
    }

    /** Ask the author's AI provider for a reader's report on the active draft. */
    async function askReadersReport() {
      var doc = activeDoc();
      if (!doc || state.readerAsking) return null;
      if (!aiReady()) {
        readerStatus('Choose an AI provider and its key in Settings, AI: the report comes from your provider.');
        return null;
      }
      state.readerAsking = true;
      renderReadersReport();
      readerStatus('Asking your AI provider…');
      var paragraphs = plainParagraphs(doc);
      var got = await aiAttempt(function () { return fetchAiReport(ReadersReport.prompts(paragraphs), paragraphs); });
      var report = got.value && got.value.report;
      state.readerAsking = false;
      if (report) state.readerReport = { docId: doc.id, saying: report.saying, comments: report.comments };
      readerStatus('');
      renderReadersReport();
      showToast(reportToast(got, ReadersReport.note));
      return report || null;
    }

    return {
      focusAndPulseBlock: focusAndPulseBlock,
      applyStyleFindingAsAlt: applyStyleFindingAsAlt,
      applyStyleFindingAsGhost: applyStyleFindingAsGhost,
      refreshStyleReport: refreshStyleReport,
      craftLensReport: craftLensReport,
      toggleStyleGuide: toggleStyleGuide,
      renderStyleGuidesSection: renderStyleGuidesSection,
      runAiStyleReview: runAiStyleReview,
      renderEchoRadarList: renderEchoRadarList,
      consistencyClashes: consistencyClashes,
      likelySlips: likelySlips,
      listedPhrases: listedPhrases,
      claimsFound: claimsFound,
      isHeading: isHeading,
      benefitsFound: benefitsFound,
      usedOftenFound: usedOftenFound,
      showLabFinding: showLabFinding,
      readerItem: readerItem,
      renderReadersReport: renderReadersReport,
      fetchAiReport: fetchAiReport,
      reportToast: reportToast,
      askReadersReport: askReadersReport
    };
  }

  root.WriteOnLabUi = { install: install };
})(globalThis);
