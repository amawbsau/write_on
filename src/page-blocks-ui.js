/*
 * Write_On's page of blocks (ADR 0037; stream #188, app-split step 6 part 28): the whole page drawn,
 * one block drawn again, the gutter with its takes' dots, the rail beside a paragraph, and moving a block.
 * A block's words are drawn by src/inline-render-ui.js, a table by src/table-ui.js. Many parts keep
 * renderPageBlocks and renderSingleBlock as they are installed, so this one is installed before them all
 * and asks the app context for what it uses when it draws.
 * A UI part: app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Audio = root.WriteOnAudio;
  var DraftLists = root.WriteOnDraftLists;
  var Formats = root.WriteOnFormats;
  var Guides = root.WriteOnGuides;
  var Rhythm = root.WriteOnRhythm;

  var BULLETS = ['\u2022', '\u25e6', '\u25aa'];

  /** What each mark on a rhythm bar means: its flag in src/rhythm.js, its class and its words. */
  var RHYTHM_MARKS = [
    { flag: 'shortRun', className: 'is-short-run', text: 'one of a run of short sentences' },
    { flag: 'evenRun', className: 'is-even', text: 'one of a run of sentences much the same length' },
    { flag: 'opener', className: 'is-opener', text: 'opens like the sentence next to it' },
    { flag: 'longest', className: 'is-longest', text: 'the longest in the draft' }
  ];

  function make(tag, className) {
    var node = document.createElement(tag);
    node.className = className;
    return node;
  }

  /** A button that submits nothing. */
  function makeButton(className) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    return btn;
  }

  function remove(node) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  /** One sentence's bar on the rhythm rail: a pixel a word, its marks as classes and in its title. */
  function rhythmBar(s, idx) {
    var marks = RHYTHM_MARKS.filter(function (m) { return s[m.flag]; });
    var row = make('div', 'wo-cadence-bar-row');
    row.title = ['Sentence ' + (idx + 1) + ': ' + s.words + (s.words === 1 ? ' word' : ' words')].concat(
      marks.map(function (m) { return m.text; })).join(', ');
    var bar = make('div', ['wo-cadence-bar'].concat(marks.map(function (m) { return m.className; })).join(' '));
    bar.style.width = Rhythm.barWidth(s.words) + 'px';
    var len = make('span', 'wo-cadence-len');
    len.textContent = s.words + 'w';
    row.appendChild(bar);
    row.appendChild(len);
    return row;
  }

  /** The gutter's handle: the take shown of how many, or the menu's dots. */
  function labelGutterButton(btn, block) {
    btn.classList.remove('has-badge', 'has-alts', 'is-ghost-badge');
    if (block.variants.length > 1) {
      btn.classList.add('has-badge', 'has-alts');
      btn.textContent = block.activeVariant + 1 + '/' + block.variants.length;
    } else {
      btn.textContent = '⋮';
    }
  }

  function markBlock(blockEl, block) {
    blockEl.className = 'wo-block' + (block.ghosted ? ' is-ghosted' : '') + (block.fullwidth ? ' is-fullwidth' : '');
  }

  function spineButton(title, arrow) {
    var btn = makeButton('wo-spine-move');
    btn.textContent = arrow;
    btn.title = title;
    return btn;
  }

  function install(app) {
    var state = app.state;
    var el = app.el;

    /* The rail beside a paragraph ------------------------------------------- */

    function abstractRow(blockId) {
      if (!state.craftAbstract || !Array.isArray(state.abstractReport)) return null;
      return state.abstractReport.find(function (a) {
        return a.blockId === blockId;
      });
    }

    function addRhythmBars(rail, blockId) {
      var row = Rhythm.forBlock(app.rhythmReport(app.activeDoc()), blockId);
      if (!row) return;
      rail.setAttribute('aria-label', 'Sentence lengths');
      row.sentences.forEach(function (s, idx) { rail.appendChild(rhythmBar(s, idx)); });
    }

    /**
     * The rail beside a paragraph: the rhythm view's bar per sentence (writing help item 3, built on
     * the Cadence & Breath Map's rail, which it replaces) and the Abstraction Thermometer's pill.
     * While the rhythm view is on every paragraph but a rule has a rail, a heading's empty, so the
     * text lines up.
     */
    function renderBlockCadenceRail(blockEl, block) {
      remove(blockEl.querySelector('.wo-cadence-rail'));
      if (block.type === 'hr') return;
      var rhythmOn = Boolean(state.craftCadence);
      var absRow = abstractRow(block.id);
      if (!rhythmOn && !absRow) return;

      var rail = make('div', 'wo-cadence-rail');
      if (rhythmOn) addRhythmBars(rail, block.id);
      if (absRow) {
        var pill = make('span', 'wo-abstract-pill' + (absRow.isAbstractHeavy ? ' is-cool' : ''));
        pill.textContent = absRow.label;
        rail.appendChild(pill);
      }

      // Before a list item's marker, so the indent moves the text but not the rail: every block's
      // rail stays in one column (the owner's decision of 14 December 2026, slice U11a).
      var before = blockEl.querySelector('.wo-list-marker') || blockEl.querySelector('.wo-editable');
      if (before) before.parentNode.insertBefore(rail, before);
      else blockEl.appendChild(rail);
    }

    /* The gutter ------------------------------------------------------------- */

    /** The popover over the take that was shown: a paragraph's follows the new take, a word's closes. */
    function followAltPopover(blockId) {
      if (!state.altTarget || state.altTarget.blockId !== blockId) return;
      if (state.altTarget.mode === 'block') return app.renderAltPopoverContent();
      el('altPopover').classList.add('wo-hidden');
      state.altTarget = null;
    }

    function chooseTake(blockId, takeIdx) {
      var blk = app.findBlock(app.activeDoc(), blockId);
      if (!blk) return;
      blk.activeVariant = takeIdx;
      renderSingleBlock(blockId);
      followAltPopover(blockId);
      if (Audio) Audio.playTick(takeIdx);
      app.scheduleSave();
    }

    function takeDot(block, takeIdx) {
      var dot = make('span', 'wo-para-rail-dot' + (takeIdx === block.activeVariant ? ' is-active' : ''));
      dot.title = 'Switch to paragraph take ' + (takeIdx + 1);
      dot.addEventListener('click', function (ev) {
        ev.stopPropagation();
        chooseTake(block.id, takeIdx);
      });
      return dot;
    }

    function takesRail(block) {
      var rail = make('div', 'wo-para-rail');
      rail.title = 'Paragraph variation track';
      var dots = make('div', 'wo-para-rail-dots');
      for (var d = 0; d < block.variants.length; d += 1) dots.appendChild(takeDot(block, d));
      rail.appendChild(dots);
      rail.appendChild(make('div', 'wo-para-rail-bar'));
      return rail;
    }

    function renderBlockGutterDecorations(gutter, block) {
      remove(gutter.querySelector('.wo-para-rail'));
      app.earPassUi.renderStumbleBadge(gutter, block.id);
      if (block.variants.length > 1) gutter.insertBefore(takesRail(block), gutter.firstChild);
    }

    function gutterButton(block) {
      var btn = makeButton('wo-gutter-btn');
      btn.title = 'Block actions & paragraph takes';
      labelGutterButton(btn, block);
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var blk = app.findBlock(app.activeDoc(), block.id);
        if (blk && blk.variants.length > 1 && !ev.shiftKey) {
          app.openBlockAltPopover(block.id, btn);
        } else {
          app.openBlockMenu(block.id, btn);
        }
      });
      return btn;
    }

    function gutterFor(block) {
      var gutter = make('div', 'wo-block-gutter');
      gutter.appendChild(gutterButton(block));
      renderBlockGutterDecorations(gutter, block);
      return gutter;
    }

    /* A block ---------------------------------------------------------------- */

    function moveBlock(blockId, delta) {
      var doc = app.activeDoc();
      var idx = app.findBlockIndex(doc, blockId);
      if (idx === -1) return false;
      var nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= doc.blocks.length) return false;
      app.pushUndoSnapshot();
      var item = doc.blocks.splice(idx, 1)[0];
      doc.blocks.splice(nextIdx, 0, item);
      renderPageBlocks();
      app.saveToStorage();
      app.showToast(delta < 0 ? 'Moved paragraph up' : 'Moved paragraph down');
      return true;
    }

    /** An Overflow card dragged straight onto a paragraph goes in there. */
    function takeOverflowDrops(blockId, node) {
      node.addEventListener('dragover', function (ev) {
        if (!state.draggedOverflowId) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      });
      node.addEventListener('drop', function (ev) {
        var ovId = state.draggedOverflowId;
        if (!ovId && ev.dataTransfer) ovId = ev.dataTransfer.getData('text/wo-overflow-id');
        if (!ovId) return;
        ev.preventDefault();
        state.draggedOverflowId = null;
        state.activeBlockId = blockId;
        app.insertOverflowCard(ovId);
      });
    }

    /** The Spine view's arrows. */
    function spineControls(blockId) {
      var ctrl = make('div', 'wo-spine-controls');
      var up = spineButton('Move paragraph up', '↑');
      var down = spineButton('Move paragraph down', '↓');
      up.addEventListener('click', function () { moveBlock(blockId, -1); });
      down.addEventListener('click', function () { moveBlock(blockId, 1); });
      ctrl.appendChild(up);
      ctrl.appendChild(down);
      return ctrl;
    }

    function listMarker(block, number) {
      var marker = make('span', 'wo-list-marker');
      marker.textContent = block.type === 'ol' ? number + '.' : BULLETS[Formats.levelOf(block)];
      return marker;
    }

    /** A block's words: a rule's line, a table, or a place to write. */
    function appendBody(blockEl, block) {
      if (block.type === 'hr') {
        blockEl.appendChild(make('div', 'wo-hr-line'));
      } else if (block.type === 'table') {
        blockEl.appendChild(app.tableUi.build(block));
      } else {
        var editable = app.createEditableContent(block);
        app.wireEditableEvents(editable, block.id);
        blockEl.appendChild(editable);
        if (block.type !== 'code') app.applyDecorativeOverlaysToBlock(editable, block);
      }
    }

    function buildBlock(block, number) {
      var blockEl = make('div', '');
      markBlock(blockEl, block);
      if (state.sessionTouchedBlocks[block.id]) blockEl.classList.add('is-session-touched');
      blockEl.setAttribute('data-block-id', block.id);
      blockEl.setAttribute('data-type', block.type);
      if (Formats.levelOf(block) > 0) blockEl.setAttribute('data-indent', String(Formats.levelOf(block)));
      takeOverflowDrops(block.id, blockEl);
      app.bindParagraphHover(block.id, blockEl);
      blockEl.appendChild(gutterFor(block));
      blockEl.appendChild(spineControls(block.id));
      if (Formats.isItem(block)) blockEl.appendChild(listMarker(block, number));
      appendBody(blockEl, block);
      renderBlockCadenceRail(blockEl, block);
      return blockEl;
    }

    /* The page --------------------------------------------------------------- */

    /** What the page draws: the draft, or, while Time-Lapse shows one of its snapshots, that snapshot. */
    function pageDraft(doc) {
      var shown = state.timelapse && state.timelapse.docId === doc.id ? state.timelapse.shown : null;
      return shown ? Object.assign({}, doc, { blocks: shown }) : doc;
    }

    function lensesOn() {
      return Boolean(state.activeLabLenses && state.activeLabLenses.length > 0 && Guides.analyzeLabGuideLenses);
    }

    function abstractOn() {
      return Boolean(state.craftAbstract && Guides.analyzeAbstraction);
    }

    /** The reports the page marks, read afresh for the whole draft. */
    function readReports(doc) {
      state.abstractReport = abstractOn() ? Guides.analyzeAbstraction(doc) : [];
      state.labLensReport = lensesOn() ? Guides.analyzeLabGuideLenses(doc, state.activeLabLenses) : null;
      app.refreshStyleReport(doc);
    }

    /** What stands round the blocks: the title, the window's, the finished line and the tags. */
    function renderHead(doc) {
      el('docTitleInput').value = DraftLists.isUntitled(doc.title) ? '' : doc.title;
      document.title = DraftLists.windowTitle(doc.title);
      app.finishUi.render(doc);
      app.renderPageTags();
    }

    /** What follows the blocks: the counts, what marks them, the keyboard's stops and the lists beside. */
    function afterPage() {
      app.refreshStatsAndLabIndicators();
      app.refreshMultiBlockSelectionClasses();
      if (state.altTarget && state.altTarget.mode === 'inline') {
        app.syncAltTargetDomIdsForBlock(state.altTarget.blockId);
      }
      app.markCaretBlock(state.activeBlockId);
      app.pageKeysUi.afterRender();
      app.tuckedNotesUi.follow();
      app.renderDraftsList();
      app.refreshSkimIfShown();
    }

    function renderPageBlocks() {
      var live = app.activeDoc();
      if (!live) return;
      app.earPassUi.keepToPage();
      var doc = pageDraft(live);
      readReports(doc);
      renderHead(doc);
      var container = el('editorContainer');
      container.innerHTML = '';
      // A snapshot on show is a picture of the past, not a place to type (the draft is not touched).
      container.toggleAttribute('inert', doc !== live);
      var listNumbers = Formats.numbers(doc.blocks);
      for (var i = 0; i < doc.blocks.length; i += 1) container.appendChild(buildBlock(doc.blocks[i], listNumbers[i]));
      afterPage();
    }

    /* One block again --------------------------------------------------------- */

    /** The reports read again; unlike a whole draw's, one that is off is left as it was. */
    function refreshReports(doc) {
      if (abstractOn()) state.abstractReport = Guides.analyzeAbstraction(doc);
      if (lensesOn()) state.labLensReport = Guides.analyzeLabGuideLenses(doc, state.activeLabLenses);
      app.refreshStyleReport(doc);
    }

    function redrawBody(blockEl, block) {
      var editable = blockEl.querySelector('.wo-editable');
      if (block.type === 'table') app.tableUi.redraw(blockEl, block);
      if (!editable) return;
      if (block.type === 'code') {
        app.renderCodeInto(editable, block.variants[block.activeVariant] || '');
      } else if (block.type !== 'hr') {
        app.renderBlockText(editable, block);
        app.applyDecorativeOverlaysToBlock(editable, block);
      }
    }

    function redrawGutter(blockEl, block) {
      var gutter = blockEl.querySelector('.wo-block-gutter');
      var gutterBtn = blockEl.querySelector('.wo-gutter-btn');
      if (gutterBtn) labelGutterButton(gutterBtn, block);
      if (gutter) renderBlockGutterDecorations(gutter, block);
    }

    function redrawMarks(blockEl, block) {
      blockEl.classList.toggle('is-ghosted', Boolean(block.ghosted));
      blockEl.classList.toggle('is-fullwidth', Boolean(block.fullwidth));
      blockEl.classList.toggle('is-session-touched', Boolean(state.sessionTouchedBlocks[block.id]));
      blockEl.setAttribute('data-type', block.type);
    }

    function renderSingleBlock(blockId) {
      var doc = app.activeDoc();
      var block = app.findBlock(doc, blockId);
      if (!block) return;
      var blockEl = el('editorContainer').querySelector('.wo-block[data-block-id="' + blockId + '"]');
      if (!blockEl) {
        renderPageBlocks();
        return;
      }
      refreshReports(doc);
      redrawBody(blockEl, block);
      redrawGutter(blockEl, block);
      renderBlockCadenceRail(blockEl, block);
      redrawMarks(blockEl, block);
      app.pageKeysUi.afterBlock(blockEl);
      app.tuckedNotesUi.afterBlock(blockEl);
      app.refreshStatsAndLabIndicators();
      app.syncAltTargetDomIdsForBlock(blockId);
    }

    return {
      moveBlock: moveBlock,
      renderPageBlocks: renderPageBlocks,
      renderSingleBlock: renderSingleBlock
    };
  }

  root.WriteOnPageBlocksUi = { install: install };
})(globalThis);
