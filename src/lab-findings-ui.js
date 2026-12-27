/*
 * Write_On's Lab findings and their marks (ADR 0037): "Show me", which marks a finding's words on the
 * page; the findings worth a look, ranked from every lens (the brief's checks, the draft's kind and the
 * rhythm view among them), each finding's card with its remedy, and the claims and things to verify. A UI
 * part: app.js builds the app context and calls install(app) once; what these places draw and bind lives
 * here, and every rule they follow lives in their gated logic modules (show-words.js, lab-view.js,
 * claims.js, jargon.js, marketing-checks.js, skim.js, rhythm.js, piece-kinds.js).
 */
(function (root) {
  'use strict';

  var Brief = root.WriteOnBrief;
  var Claims = root.WriteOnClaims;
  var Commands = root.WriteOnCommands;
  var Core = root.WriteOnCore;
  var Guides = root.WriteOnGuides;
  var Jargon = root.WriteOnJargon;
  var Lab = root.WriteOnLab;
  var LabView = root.WriteOnLabView;
  var Marketing = root.WriteOnMarketingChecks;
  var OfflineTakes = root.WriteOnOfflineTakes;
  var PieceKinds = root.WriteOnPieceKinds;
  var Positioning = root.WriteOnPositioning;
  var PositioningLaws = root.WriteOnPositioningLaws;
  var Preflight = root.WriteOnPreflight;
  var Quotes = root.WriteOnQuotes;
  var ReviewInk = root.WriteOnReviewInk;
  var Rhythm = root.WriteOnRhythm;
  var ShowWords = root.WriteOnShowWords;
  var Skim = root.WriteOnSkim;
  var Spell = root.WriteOnSpellcheck;
  var Strategy = root.WriteOnStrategy;
  var WatchList = root.WriteOnWatchList;

  /**
   * The part, wired to the app context. Returns what app.js and the other parts still call: the marks
   * and their button, the findings and their cards, and the draft's paragraphs as the checks read them.
   */
  function install(app) {
    var SVG_NS = app.SVG_NS;
    var activeDoc = app.activeDoc;
    var appendGlossButtons = app.appendGlossButtons;
    var appendNeverCheckButtons = app.appendNeverCheckButtons;
    var applyStyleFindingAsAlt = app.applyStyleFindingAsAlt;
    var benefitsFound = app.benefitsFound;
    var claimsFound = app.claimsFound;
    var consistencyClashes = app.consistencyClashes;
    var craftLensReport = app.craftLensReport;
    var el = app.el;
    var findBlock = app.findBlock;
    var focusAndPulseBlock = app.focusAndPulseBlock;
    var gutterLeft = app.gutterLeft;
    var isHeading = app.isHeading;
    var labFold = app.labFold;
    var likelySlips = app.likelySlips;
    var listedPhrases = app.listedPhrases;
    var markSessionActivity = app.markSessionActivity;
    var openBlockAltPopover = app.openBlockAltPopover;
    var openInlineAltPopover = app.openInlineAltPopover;
    var performUndo = app.performUndo;
    var pushUndoSnapshot = app.pushUndoSnapshot;
    var recordHistorySnapshot = app.recordHistorySnapshot;
    var refreshStatsAndLabIndicators = app.refreshStatsAndLabIndicators;
    var refreshStyleReport = app.refreshStyleReport;
    var relRect = app.relRect;
    var renderSingleBlock = app.renderSingleBlock;
    var saveToStorage = app.saveToStorage;
    var scheduleSave = app.scheduleSave;
    var shelfOffers = app.shelfOffers;
    var shorterTake = app.shorterTake;
    var shortcutLabel = app.shortcutLabel;
    var showLabFinding = app.showLabFinding;
    var showToast = app.showToast;
    var state = app.state;
    var stumblesFound = app.stumblesFound;
    var svgPath = app.svgPath;
    var textNodesOf = app.textNodesOf;
    var usedOftenFound = app.usedOftenFound;
    var writeAnotherVersion = app.writeAnotherVersion;

    /* --------------------------------------------------------------------------
     * "Show me" marks the words (slice U8, issue #21; logic in src/show-words.js). The owner's
     * decision of 13 December: B where the margin left of the text has room (a soft accent fill, a
     * hand-drawn circle round each occurrence, a bracket joining their lines and a note in Caveat),
     * the bracket the review ink's wavy rule, clear of the gutter (U18, the owner's decision of 15 December),
     * A where it hasn't (the fill alone). An overlay: the text and what is stored are untouched. The
     * marks clear on typing, a click, the next Show me or after a few seconds, and follow a resize.
     * ------------------------------------------------------------------------*/

    /**
     * Mark f's words (or `given`, a long sentence's own), with target the paragraph shown; false when
     * f names no words or none are on the page.
     */
    function markShownWords(f, target, given) {
      clearShownWords();
      var words = given || ShowWords.wordsFor(f);
      if (!words) return false;
      state.shownWords = { finding: f, words: words, target: target };
      if (!drawShownWords()) {
        clearShownWords();
        return false;
      }
      state.shownWordsTimer = setTimeout(clearShownWords, ShowWords.LASTS);
      redrawWhenHandLoads();
      return true;
    }

    /**
     * Outside Midnight blue the note is the first thing in Caveat, so the font may still be loading
     * when the marks are first drawn: draw them again once it is in, sized for it (U8 follow-up).
     */
    function redrawWhenHandLoads() {
      var shown = state.shownWords;
      if (!document.fonts || !document.fonts.load) return;
      document.fonts.load('22px Caveat').then(function () {
        if (state.shownWords === shown && !drawShownWords()) clearShownWords();
      }, function () {});
    }

    /** The Show me whose marks are showing: it reads Hide and takes them away (U11c). */
    var shownButton = null;

    /** Show me, as a quiet button that reads Hide while its marks show; label names it to a screen reader. */
    function showMeButton(label, show) {
      var btn = cardButton('Show me', function () {
        if (shownButton === btn) {
          clearShownWords();
          return;
        }
        show();
        if (state.shownWords) holdShowMe(btn, true);
      });
      btn.classList.add('wo-show-me');
      btn.setAttribute('data-show-label', label);
      if (label !== 'Show me') btn.setAttribute('aria-label', label);
      return btn;
    }

    function holdShowMe(btn, on) {
      var label = btn.getAttribute('data-show-label');
      btn.textContent = on ? 'Hide' : 'Show me';
      if (label !== 'Show me') btn.setAttribute('aria-label', on ? label.replace(/^Show me/, 'Hide') : label);
      shownButton = on ? btn : null;
    }

    /** Esc takes Show me's marks away first, when there are any. */
    function escapeShownWords() {
      if (!state.shownWords) return false;
      clearShownWords();
      return true;
    }

    function clearShownWords() {
      if (shownButton) holdShowMe(shownButton, false);
      clearTimeout(state.shownWordsTimer);
      state.shownWordsTimer = null;
      state.shownWords = null;
      el('shownWords').innerHTML = '';
      el('shownWords').removeAttribute('data-layout');
    }

    /** Each occurrence's rects, a rect a line, relative to origin, in one paragraph's editable. */
    function occurrenceRects(editable, words, origin) {
      var nodes = textNodesOf(editable);
      var texts = nodes.map(function (t) { return t.nodeValue; });
      var text = texts.join('');
      var found = [];
      words.words.forEach(function (w) { found = found.concat(ShowWords.occurrences(text, w, words.opener)); });
      return found.map(function (o) {
        var start = ShowWords.point(texts, o.start, true);
        var end = ShowWords.point(texts, o.end);
        var range = document.createRange();
        range.setStart(nodes[start.node], start.offset);
        range.setEnd(nodes[end.node], end.offset);
        return Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; })
          .map(function (r) { return relRect(r, origin); });
      }).filter(function (rects) { return rects.length; });
    }

    /** The marked paragraphs on the page: each one's id, text left and occurrences' rects. */
    function shownWordsPlaces(shown, origin) {
      return ShowWords.places(shown.finding).map(function (id, index) {
        var editable = el('editorContainer').querySelector('.wo-block[data-block-id="' + id + '"] .wo-editable');
        if (!editable || !editable.getClientRects().length) return null;
        var box = editable.getBoundingClientRect();
        var rails = editable.closest('.wo-block').querySelectorAll('.wo-cadence-rail');
        var left = ShowWords.edge(box.left, Array.prototype.map.call(rails, function (r) { return r.getBoundingClientRect().left; }));
        return {
          id: id, edge: left, left: left - origin.left, gutter: gutterLeft(editable, origin), seed: index,
          found: occurrenceRects(editable, shown.words, origin)
        };
      }).filter(function (p) { return p && p.found.length; });
    }

    function svgRect(svg, r, className) {
      var rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', String(r.left - 2));
      rect.setAttribute('y', String(r.top));
      rect.setAttribute('width', String(r.right - r.left + 4));
      rect.setAttribute('height', String(r.bottom - r.top));
      rect.setAttribute('rx', '3');
      rect.setAttribute('class', className);
      svg.appendChild(rect);
    }

    /** How far B's note ends left of the rule's line: the rule's wobble and lean, and 14 px clear. */
    var SHOWN_NOTE_GAP = 22;

    /**
     * B's note, right-aligned before the rule at the shown paragraph's first marked line, at its
     * widest starting at the page's edge (U8 follow-up: it was 2 px past it); room is from the
     * page's edge to the rule's line.
     */
    function shownWordsNote(box, text, span, room) {
      var note = document.createElement('p');
      note.className = 'wo-shown-note';
      note.textContent = text;
      note.style.left = (span.left - SHOWN_NOTE_GAP) + 'px';
      note.style.top = (span.top - 4) + 'px';
      note.style.maxWidth = Math.max(60, room - SHOWN_NOTE_GAP) + 'px';
      box.appendChild(note);
      return note;
    }

    /** Whether a note is on the page: a word wider than the margin can push it past the edge. */
    function noteOnPage(note, pageLeft) {
      return note.getBoundingClientRect().left >= pageLeft - 0.5;
    }

    /** Measure and draw the marks, A when asked; false when none of the words are on the page. */
    function drawShownWords(onlyA) {
      var box = el('shownWords');
      var shown = state.shownWords;
      box.innerHTML = '';
      if (!shown) return false;
      var origin = box.getBoundingClientRect();
      var places = shownWordsPlaces(shown, origin);
      if (!places.length) return false;
      var current = places.filter(function (p) { return p.id === shown.target; })[0] || places[0];
      var pageLeft = Math.max(0, el('pageContainer').getBoundingClientRect().left);
      var room = current.edge - pageLeft;
      var layout = ShowWords.layout(room, onlyA || shown.words.sentence);
      box.setAttribute('data-layout', layout);
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'wo-shown-svg');
      box.appendChild(svg);
      var count = 0;
      places.forEach(function (p) {
        var rects = [].concat.apply([], p.found);
        count += p.found.length;
        rects.forEach(function (r) { svgRect(svg, r, 'wo-shown-fill'); });
        if (layout === 'A') return;
        rects.forEach(function (r, i) { svgPath(svg, ReviewInk.circle(r, i + 1), 'wo-shown-circle'); });
        var span = ShowWords.span(rects, Math.min(p.gutter, p.left) - 8);
        svgPath(svg, ReviewInk.rule(span, span.left, p.seed), 'wo-shown-bracket');
        p.span = span;
      });
      if (layout !== 'B') return true;
      // A note that can't fit in the margin isn't drawn off the page: the marks are A instead.
      var noteRoom = origin.left + current.span.left - pageLeft;
      return noteOnPage(shownWordsNote(box, ShowWords.note(shown.words, count), current.span, noteRoom), pageLeft) || drawShownWords(true);
    }

    /** The marks clear on typing and on a click, and are drawn again once the window settles at a new size. */
    function bindShownWords() {
      el('editorContainer').addEventListener('input', clearShownWords);
      document.addEventListener('pointerdown', function (ev) {
        if (state.shownWords && !(shownButton && shownButton.contains(ev.target))) clearShownWords();
      }, true);
      var queued = false;
      window.addEventListener('resize', function () {
        if (queued || !state.shownWords) return;
        queued = true;
        window.requestAnimationFrame(function () {
          queued = false;
          if (state.shownWords && !drawShownWords()) clearShownWords();
        });
      });
    }

    /** The plain paragraphs less the headings. */
    function bodyParagraphs(doc) {
      var headings = doc.blocks.filter(isHeading).map(function (b) { return b.id; });
      return plainParagraphs(doc).filter(function (p) { return headings.indexOf(p.id) === -1; });
    }

    /**
     * The jargon (src/jargon.js, issue #42 CM4) for the brief's reader, with the author's glossary,
     * asked of the paragraphs less the headings.
     */
    function jargonFound(doc) {
      var brief = Brief.forChecks(doc.meta);
      return Jargon.find(bodyParagraphs(doc), {
        audience: brief.audience, glossary: state.settings.jargonGlossary, unquote: Quotes.withoutQuotes
      });
    }

    /** The figures with nothing to compare them with (src/marketing-checks.js, CM4), headings left out. */
    function comparisonsFound(doc) {
      return Marketing.comparisons(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes });
    }

    /** The shown, unghosted blocks with their type, as plain text: headings kept, rules left out. */
    function plainBlocks(doc) {
      return Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr' && b.type !== 'table'; }).map(function (b) {
        return { id: b.id, type: b.type, text: Core.stripMarkdownFormatting(b.text) };
      });
    }

    /**
     * Point first (src/skim.js, issue #42 CM5): the brief's one thing asked of the opening paragraph
     * and of each section's heading and first sentence, and a slow start asked for the point.
     */
    function pointFound(doc, oneThing) {
      return Skim.check(plainBlocks(doc), oneThing);
    }

    /** The vague words (src/marketing-checks.js, CM6), headings left out. */
    function vagueFound(doc) {
      return Marketing.vague(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes });
    }

    /**
     * Balance the sources (src/marketing-checks.js, issue #42 CM13), headings left out: GOV.UK's
     * buzzwords (never checking what the author said never to), a piece with nothing concrete to
     * stick, and a long first sentence.
     */
    function addSourcesLenses(lenses, doc, headings) {
      var skip = state.settings.phraseNeverCheck;
      lenses.buzzwords = craftLensReport('buzzwords ' + headings + ' ' + JSON.stringify(skip), doc, function () {
        return Marketing.buzzwords(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes, skip: WatchList.stored(skip) });
      });
      lenses.stick = craftLensReport('stick ' + headings, doc, function () { return Marketing.stick(bodyParagraphs(doc)); });
      lenses.opening = craftLensReport('opening ' + headings, doc, function () { return Marketing.opener(bodyParagraphs(doc)); });
    }

    /** The draft's kind of piece (src/piece-kinds.js, issue #147 TS1), '' for none. */
    function draftKind(doc) {
      return PieceKinds.kindOf(doc.meta);
    }

    /** The brief as the checks read it for the draft's kind (a strategy's has no call to action); null while the checks are off. */
    function draftBrief(doc) {
      return PieceKinds.briefFor(draftKind(doc), Brief.forChecks(doc.meta));
    }

    /**
     * The lenses as the draft's kind wants them (#147 TS1): those it leaves out go (a strategy has no
     * "so what?"), and a strategy gets the bad-strategy lens (src/strategy.js, after Rumelt). A kind
     * that speaks for the business, with a positioning card kept, gets the positioning lens (TS3).
     */
    function kindLenses(lenses, doc, headings) {
      var kind = draftKind(doc);
      var out = PieceKinds.lenses(kind, lenses);
      if (PieceKinds.addsLens(kind, 'badStrategy')) {
        out.badStrategy = craftLensReport('badStrategy ' + headings, doc, function () { return Strategy.check(plainBlocks(doc)); });
      }
      var card = state.settings.positioning;
      if (PieceKinds.checksPositioning(kind) && !Positioning.isEmpty(card)) {
        out.positioning = craftLensReport('positioning ' + headings + ' ' + JSON.stringify(card), doc, function () {
          var paragraphs = bodyParagraphs(doc);
          // A word the card lists as a rival's (issue #166, ML2, after Ries & Trout's Exclusivity).
          return Positioning.check(paragraphs, card).concat(PositioningLaws.check(paragraphs, Positioning.card(card)));
        });
      }
      return out;
    }

    /** A strong end (src/skim.js, CM6): the last paragraph's weak phrases, and the brief's call to action. */
    function endingFound(doc, callToAction) {
      return Skim.ending(plainBlocks(doc), callToAction);
    }

    /** The headings' ids, part of the name of a lens report that leaves headings out. */
    function headingKey(doc) {
      return doc.blocks.filter(isHeading).map(function (b) { return b.id; }).join('|');
    }

    /**
     * The rhythm view (src/rhythm.js, writing help item 3) of the paragraphs less the headings, while
     * it is on: each sentence's length, the runs, the repeated openers, the longest and the average.
     */
    function rhythmReport(doc) {
      if (!state.craftCadence || !doc) return null;
      return craftLensReport('rhythm ' + headingKey(doc), doc, function () {
        return Rhythm.measure(bodyParagraphs(doc), { unquote: Quotes.withoutQuotes });
      });
    }

    /** The rhythm view's line in the Lab: the sentences, their average and the longest, while it is on. */
    function renderRhythmSummary() {
      var doc = activeDoc();
      var report = rhythmReport(doc);
      el('rhythmView').classList.toggle('wo-hidden', !report);
      if (!report) return;
      el('rhythmSummary').textContent = Rhythm.summary(report, Preflight.numbered(doc.blocks));
      el('rhythmLongestBtn').classList.toggle('wo-hidden', !report.longest);
    }

    function showLongestSentence() {
      var report = rhythmReport(activeDoc());
      if (report && report.longest) focusAndPulseBlock(report.longest.blockId);
    }

    /** The draft's shown, unghosted paragraphs as plain text, rules left out. */
    function plainParagraphs(doc) {
      return Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr' && b.type !== 'table'; }).map(function (b) {
        return { id: b.id, text: Core.stripMarkdownFormatting(b.text) };
      });
    }

    /**
     * The findings worth a look in the open draft, ranked, without those set aside: the Lab's own,
     * the consistency check's clashes, the likely slips and the phrase lists (always on: they only ask), and
     * those of the style guides and the Abstraction Thermometer when they're on. Echo Radar,
     * on by default, keeps its repeats in its own list (one card a paragraph swamped the list);
     * writing help item 6 ("Used often") revisits repeats.
     */
    function labWorthALook() {
      var doc = activeDoc();
      if (!doc || !state.labReport) return [];
      var style = refreshStyleReport(doc);
      var lenses = {
        lab: state.labReport.findings,
        style: style ? style.findings : [],
        consistency: craftLensReport('consistency', doc, function () { return consistencyClashes(doc); }),
        slips: craftLensReport('slips', doc, function () { return likelySlips(doc); }),
        phrases: craftLensReport('phrases ' + WatchList.optionsKey(state.settings), doc, function () { return listedPhrases(doc); })
      };
      if (state.craftAbstract && Guides.analyzeAbstraction) {
        lenses.abstract = craftLensReport('abstract', doc, function () { return Guides.analyzeAbstraction(doc); });
      }
      var rhythm = rhythmReport(doc);
      if (rhythm) lenses.rhythm = rhythm.openers;
      if (state.craftRepeats) {
        lenses.repeats = craftLensReport('repeats ' + headingKey(doc) + ' ' + WatchList.optionsKey(state.settings), doc, function () {
          return usedOftenFound(doc);
        });
      }
      if (Brief.checksOn(doc.meta)) {
        var backedKey = Claims.backed(doc.meta.backedClaims).join('|');
        lenses.claims = craftLensReport('claims ' + backedKey, doc, function () { return claimsFound(doc); });
        var headings = headingKey(doc);
        lenses.benefits = craftLensReport('benefits ' + headings, doc, function () { return benefitsFound(doc); });
        var jargonKey = Brief.forChecks(doc.meta).audience + ' ' + Jargon.glossaryKey(state.settings.jargonGlossary);
        lenses.jargon = craftLensReport('jargon ' + headings + ' ' + jargonKey, doc, function () { return jargonFound(doc); });
        lenses.compare = craftLensReport('compare ' + headings, doc, function () { return comparisonsFound(doc); });
        var brief = draftBrief(doc);
        lenses.point = craftLensReport('point ' + headings + ' ' + brief.oneThing, doc, function () { return pointFound(doc, brief.oneThing); });
        lenses.vague = craftLensReport('vague ' + headings, doc, function () { return vagueFound(doc); });
        lenses.end = craftLensReport('end ' + headings + ' ' + brief.callToAction, doc, function () { return endingFound(doc, brief.callToAction); });
        addSourcesLenses(lenses, doc, headings);
        lenses = kindLenses(lenses, doc, headings);
      }
      if (state.keptStumbles[doc.id]) lenses.stumbles = stumblesFound(doc);
      var ids = doc.blocks.map(function (b) { return b.id; });
      return LabView.worthALook(LabView.collect(lenses), ids, state.labIgnored, Preflight.numbered(doc.blocks));
    }

    /** The Lab button's tooltip: how many findings it counts, and its shortcut from the registry. */
    function labButtonTitle(count) {
      var cmd = Commands.COMMANDS.filter(function (c) { return c.id === 'view.lab'; })[0];
      return LabView.buttonTitle(count) + ' (' + shortcutLabel(cmd.keys) + ')';
    }

    function labButton(label, className, onClick) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wo-btn wo-btn-xs ' + className;
      btn.textContent = label;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        onClick();
      });
      return btn;
    }

    /**
     * A Lab card's button, quiet (the owner's decisions of 13 December, U11c): words in the card's
     * size with no box, and by touch a 44 px target that isn't drawn.
     */
    function cardButton(label, onClick) {
      return labButton(label, 'wo-btn-plain wo-btn-quiet', onClick);
    }

    /** A paragraph's ghosts on the page, in its order. */
    function ghostsOf(blockId) {
      var found = el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blockId + '"] .wo-ghost');
      return Array.prototype.slice.call(found);
    }

    function textOf(node) {
      return node.textContent;
    }

    /** Light the ghosts a paragraph did not have `before` for a few seconds (FW-12): the writer sees each cut. */
    function lightNewGhosts(blockId, before) {
      var ghosts = ghostsOf(blockId);
      var lit = LabView.addedAt(before, ghosts.map(textOf)).map(function (i) { return ghosts[i]; });
      lit.forEach(function (g) { g.classList.add('is-just-ghosted'); });
      setTimeout(function () {
        lit.forEach(function (g) { g.classList.remove('is-just-ghosted'); });
      }, ShowWords.LASTS);
    }

    /**
     * Filler, or a phrase a style guide would cut: ghost each one the finding names, where it is
     * filler (never the "kind of" of "every kind of weather"), in one undo step; then say how many
     * words went, with Undo, and light each ghost (the focused-writing review's FW-12).
     */
    function ghostLabFinding(f) {
      var blk = findBlock(activeDoc(), f.blockId);
      if (!blk) return;
      var before = ghostsOf(blk.id).map(textOf);
      var done = [];
      pushUndoSnapshot();
      f.matches.forEach(function (word) {
        var res = OfflineTakes.applyTrimToVariant(blk.variants[blk.activeVariant], {
          phrase: word, replacement: '', accept: function (value, at) { return Lab.fillerUse(value, at, word); }
        });
        if (!res.applied) return;
        blk.variants[blk.activeVariant] = res.text;
        done.push(word);
      });
      markSessionActivity(blk.id, 'ghosted');
      recordHistorySnapshot('Ghosted from the Lab');
      renderSingleBlock(blk.id);
      saveToStorage();
      refreshStatsAndLabIndicators();
      lightNewGhosts(blk.id, before);
      if (done.length) showToast(LabView.ghostedNote(done), { label: 'Undo', run: performUndo });
    }

    /**
     * A long sentence, passive voice or an adverb: make the words an alternative of themselves and
     * open it, so the writer can write the other take. Where the words can't be found as plain
     * text (formatting inside them), or a take can't hold them (Core.takeHolds), open the
     * paragraph's alternatives instead.
     */
    function alternativeForLabFinding(f) {
      var blk = findBlock(activeDoc(), f.blockId);
      if (!blk) return;
      var raw = blk.variants[blk.activeVariant];
      var tokens = LabView.withAlternative(Core.parseInlineTokens(raw), f.matches[0]);
      if (!tokens || !Core.newTakesHold(tokens)) {
        openBlockAltPopover(blk.id);
        // The writer asked for a take to write: the copy is made here, not by opening the tab (U11a).
        if (blk.variants.length < 2) {
          writeAnotherVersion();
          // A paragraph that had takes already keeps its list as it is: Cancel must never take them.
          if (f.remedy.copy) shorterTake.open();
        }
        return;
      }
      var priorAlts = Core.parseInlineTokens(raw.slice(0, raw.indexOf(f.matches[0]))).filter(function (t) {
        return t.kind === 'alt';
      }).length;
      pushUndoSnapshot();
      blk.variants[blk.activeVariant] = Core.serializeInlineTokens(tokens);
      renderSingleBlock(blk.id);
      saveToStorage();
      refreshStatsAndLabIndicators();
      var span = el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + blk.id + '"] .wo-alt')[priorAlts];
      if (!span) return;
      openInlineAltPopover(blk.id, span.getAttribute('data-alt-id'), span);
      // A shorter take's copy opens for rewriting under the sentence as written (the focused-writing
      // review's FW-11); any other take shows the words once, over the box for the take to write (ED-05).
      if (f.remedy.copy) shorterTake.open();
      else el('altNewInput').focus();
    }

    var LAB_REMEDIES = {
      ghost: ghostLabFinding,
      alternative: alternativeForLabFinding,
      suggestion: function (f) { applyStyleFindingAsAlt(f.blockId, f.matches[0], f.suggestion); },
      show: showLabFinding
    };

    function lensSwatch(lens) {
      var swatch = document.createElement('span');
      swatch.className = 'wo-lens-swatch ' + LabView.lensClass(lens);
      swatch.setAttribute('aria-hidden', 'true');
      return swatch;
    }

    /** The lenses whose cards offer "Never check" for their words (GOV.UK's buzzwords too, CM13). */
    var NEVER_CHECK_LENSES = ['phrases', 'repeats', 'buzzwords'];

    function labFindingCard(f) {
      var card = document.createElement('div');
      card.className = 'wo-card wo-finding-card';
      card.setAttribute('data-lens', f.lens);
      var placeEl = document.createElement('span');
      placeEl.className = 'wo-finding-place' + (f.severity === 'high' ? ' is-high' : '');
      placeEl.appendChild(lensSwatch(f.lens));
      placeEl.appendChild(document.createTextNode(f.paragraph ? '¶ ' + f.paragraph : '¶'));
      var msg = document.createElement('p');
      msg.className = 'wo-card-text';
      msg.textContent = f.description;
      card.setAttribute('data-key', f.key);
      var acts = document.createElement('div');
      acts.className = 'wo-card-actions';
      acts.appendChild(labRemedyButton(f));
      acts.appendChild(cardButton('Ignore', function () {
        state.labIgnored[f.key] = true;
        refreshStatsAndLabIndicators();
      }));
      if (NEVER_CHECK_LENSES.indexOf(f.lens) !== -1) appendNeverCheckButtons(acts, f.matches);
      if (f.lens === 'claims') appendBackedButtons(acts, f.matches);
      if (f.lens === 'jargon') appendGlossButtons(acts, f.matches);
      card.appendChild(placeEl);
      card.appendChild(msg);
      if (f.quote) card.appendChild(cardQuote(f.quote));
      if (f.note) card.appendChild(cardNote(f.note));
      if (LabView.untickNote(f.lens)) card.appendChild(cardNote(LabView.untickNote(f.lens)));
      card.appendChild(acts);
      if (shelfOffers()[f.lens]) card.appendChild(shelfOffers()[f.lens](f));
      card.addEventListener('click', function () { chooseFinding(f); });
      return card;
    }

    /** A long sentence's first words, so the card says which sentence it means (FW-10). */
    function cardQuote(words) {
      var quote = document.createElement('q');
      quote.className = 'wo-finding-quote';
      quote.textContent = words;
      return quote;
    }

    /**
     * Choose a finding (the focused-writing review's FW-10): a long sentence is lit alone, anything
     * else pulses its paragraph; on a phone the Lab folds to this one card, the page above it, and
     * the sentence stays lit until the next tap.
     */
    function chooseFinding(f) {
      var folded = labFold.fold(f);
      if (!lightSentence(f, folded)) focusAndPulseBlock(f.blockId);
    }

    /** Light a long sentence where it stands and bring it into view; false when it isn't one or isn't found as written. */
    function lightSentence(f, stays) {
      var sentence = ShowWords.sentenceFor(f);
      if (!sentence || !markShownWords(f, f.blockId, sentence)) return false;
      if (stays) {
        clearTimeout(state.shownWordsTimer);
        state.shownWordsTimer = null;
      }
      var lines = el('shownWords').querySelectorAll('.wo-shown-fill');
      var middle = lines[Math.floor(lines.length / 2)];
      if (typeof middle.scrollIntoView === 'function') middle.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return true;
    }

    /** A card's remedy: Show me reads Hide while its marks show (U11c). */
    function labRemedyButton(f) {
      if (f.remedy.id === 'show') return showMeButton('Show me', function () { showLabFinding(f); });
      return app.finishUi.changing(cardButton(f.remedy.label, function () { LAB_REMEDIES[f.remedy.id](f); }));
    }

    function cardNote(text) {
      var note = document.createElement('p');
      note.className = 'wo-card-note';
      note.textContent = text;
      return note;
    }

    /** On a claim card, a tick for each claim to mark it as backed in this draft (issue #42, CM2). */
    function appendBackedButtons(acts, matches) {
      matches.forEach(function (words) {
        var btn = cardButton('✓ Backed: “' + words + '”', function () {
          setBackedClaims(activeDoc(), Claims.withBacked(activeDoc().meta.backedClaims, words));
        });
        btn.title = 'I can show the evidence: stop asking about this claim in this draft';
        acts.appendChild(btn);
      });
    }

    /** Keep the draft's backed claims in its own record, only those ticked, and ask the Lab again. */
    function setBackedClaims(doc, list) {
      var meta = doc.meta;
      var kept = Claims.backed(list);
      if (kept.length) meta.backedClaims = kept;
      else delete meta.backedClaims;
      scheduleSave();
      refreshStatsAndLabIndicators();
    }

    /** The Lab's list of the claims ticked as backed in this draft, each to untick, while the checks are on. */
    function renderBackedClaims(meta, on) {
      var list = on ? Claims.backed(meta.backedClaims) : [];
      var holder = el('labBackedClaimsList');
      holder.innerHTML = '';
      list.forEach(function (words) {
        var item = document.createElement('li');
        var btn = labButton('✓ ' + words, 'wo-btn-plain wo-backed-claim', function () {
          setBackedClaims(activeDoc(), Claims.withoutBacked(activeDoc().meta.backedClaims, words));
        });
        btn.title = 'Untick: ask about this claim again';
        btn.setAttribute('aria-label', 'Untick “' + words + '”');
        item.appendChild(btn);
        holder.appendChild(item);
      });
      el('labBackedClaims').classList.toggle('wo-hidden', list.length === 0);
    }

    /**
     * The things to verify in the open draft (src/claims.js, writing help item 11): numbers, dates,
     * names, quotations and absolutes in its paragraphs less the headings, each ticked when the draft
     * keeps it with its backed claims. Found once per change of the draft; the ticks read each time.
     */
    function thingsToVerify(doc) {
      var items = craftLensReport('verify ' + headingKey(doc), doc, function () {
        return Claims.toVerify(bodyParagraphs(doc), {
          unquote: Quotes.withoutQuotes, quotedRanges: Quotes.quotedRanges, isWord: Spell.isKnownWord
        });
      });
      return Claims.verifyList(items, doc.meta.backedClaims);
    }

    /** Tick or untick a thing to verify: kept with the draft's backed claims, so its claim card goes too. */
    function setVerified(words, checked) {
      var doc = activeDoc();
      var list = doc.meta.backedClaims;
      setBackedClaims(doc, checked ? Claims.withBacked(list, words) : Claims.withoutBacked(list, words));
    }

    function verifyRow(thing) {
      var row = document.createElement('li');
      row.className = 'wo-verify-item' + (thing.checked ? ' is-checked' : '');
      row.setAttribute('data-verify-key', thing.key);
      var label = document.createElement('label');
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = thing.checked;
      box.addEventListener('change', function () { setVerified(thing.words, box.checked); });
      var kind = document.createElement('span');
      kind.className = 'wo-verify-kind';
      kind.textContent = Claims.VERIFY_KINDS[thing.kind];
      var words = document.createElement('span');
      words.className = 'wo-verify-words';
      words.textContent = thing.words + (thing.count > 1 ? ' (×' + thing.count + ')' : '');
      label.appendChild(box);
      label.appendChild(kind);
      label.appendChild(words);
      var show = showMeButton('Show me ' + Claims.VERIFY_KINDS[thing.kind].toLowerCase() + ' “' + thing.words + '”', function () { showLabFinding(thing); });
      row.appendChild(label);
      row.appendChild(show);
      return row;
    }

    /** The Lab's list of things to verify, its count, and the tick that had focus kept focused. */
    function renderThingsToVerify() {
      var list = thingsToVerify(activeDoc());
      var holder = el('labVerifyList');
      var focused = document.activeElement && holder.contains(document.activeElement) &&
        document.activeElement.closest('[data-verify-key]');
      var focusKey = focused ? focused.getAttribute('data-verify-key') : null;
      holder.innerHTML = '';
      list.items.forEach(function (thing) { holder.appendChild(verifyRow(thing)); });
      el('labVerifyCount').textContent = String(list.total - list.checked);
      el('labVerifySummary').textContent = Claims.verifySummary(list);
      Array.prototype.forEach.call(holder.children, function (row) {
        if (row.getAttribute('data-verify-key') === focusKey) row.querySelector('input').focus();
      });
    }

    return {
      markShownWords: markShownWords,
      showMeButton: showMeButton,
      escapeShownWords: escapeShownWords,
      bindShownWords: bindShownWords,
      bodyParagraphs: bodyParagraphs,
      pointFound: pointFound,
      draftKind: draftKind,
      draftBrief: draftBrief,
      endingFound: endingFound,
      rhythmReport: rhythmReport,
      renderRhythmSummary: renderRhythmSummary,
      showLongestSentence: showLongestSentence,
      plainParagraphs: plainParagraphs,
      labWorthALook: labWorthALook,
      labButtonTitle: labButtonTitle,
      labButton: labButton,
      cardButton: cardButton,
      lensSwatch: lensSwatch,
      labFindingCard: labFindingCard,
      chooseFinding: chooseFinding,
      renderBackedClaims: renderBackedClaims,
      renderThingsToVerify: renderThingsToVerify
    };
  }

  root.WriteOnLabFindingsUi = { install: install };
})(globalThis);
