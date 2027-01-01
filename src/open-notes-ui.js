/*
 * Write_On's notes to develop and glossary in the Lab (ADR 0097, stream #420): "To develop", each note with
 * where it is, Show me and a tick that takes it out of the text, and "Glossary", each term once, with Insert
 * glossary; each list is there only when it has something in it. What is in them is src/open-notes.js's, read from
 * the draft each time the Lab is drawn: nothing is stored. The lines Insert glossary adds are src/glossary.js's.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Glossary = root.WriteOnGlossary;
  var OpenNotes = root.WriteOnOpenNotes;
  var Preflight = root.WriteOnPreflight;
  var ShowWords = root.WriteOnShowWords;

  function words(className, text) {
    var span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  var QUOTED = 60; // letters of a note its message says

  function quoted(text) { return '“' + (text.length > QUOTED ? text.slice(0, QUOTED).trimEnd() + '…' : text) + '”'; }

  /** What a note that is done was taken out of, for its message. */
  function fromWhere(note, copies) {
    if (note.where === 'take') return 'a take that isn’t showing';
    return 'the text' + (copies ? ' and of a take that isn’t showing' : '');
  }

  /** The place of the notes before this one, in its paragraph, that are typed the same. */
  function nthOf(notes, note) {
    return notes.slice(0, notes.indexOf(note)).filter(function (n) {
      return n.blockId === note.blockId && n.mark === note.mark && n.where !== 'take';
    }).length;
  }

  function install(app) {
    var el = app.el;

    /** Where a note or a term is, for its line: its paragraph's number, or that it is in a heading or a table, and what it is in when it doesn't show as text. */
    function placeOf(blockId, where, ids) {
      var at = ids.indexOf(blockId);
      var kind = at === -1 && app.findBlock(app.activeDoc(), blockId).type === 'table' ? 'in a table' : 'in a heading';
      return [at === -1 ? kind : '¶ ' + (at + 1), OpenNotes.whereLabel(where)].filter(Boolean).join(', ');
    }

    /** A line of a list: its words, where it is, and Show me, after the buttons given. */
    function row(text, place, label, show, buttons) {
      var li = document.createElement('li');
      li.className = 'wo-open-note';
      var said = words('wo-open-note-words', text);
      if (place) said.append(' ', words('wo-open-note-place', place));
      var btn = app.cardButton('Show me', function () {
        if (app.phoneWidth()) app.toggleLabDrawer(false); // the Lab fills a phone's screen: the page was behind it
        show();
      });
      btn.setAttribute('aria-label', label + ' “' + text + '”');
      var acts = document.createElement('span');
      acts.className = 'wo-open-note-acts';
      acts.append.apply(acts, (buttons || []).concat(btn));
      li.append(said, acts);
      return li;
    }

    /** The note on the page, or undefined when the page doesn't show it: it is in a take that isn't showing. */
    function onPage(notes, note) {
      var drawn = el('editorContainer').querySelectorAll('.wo-block[data-block-id="' + note.blockId + '"] .wo-develop');
      return note.where === 'take' ? undefined : Array.from(drawn).filter(function (span) { return span.textContent === note.mark; })[nthOf(notes, note)];
    }

    /** Bring a note into view and light it for a few seconds; its paragraph where the note itself isn't drawn. */
    function showNote(notes, note) {
      if (app.tuckedNotesUi.show(note.blockId)) return;
      var span = onPage(notes, note);
      if (!span) return void app.focusAndPulseBlock(note.blockId);
      if (span.scrollIntoView) span.scrollIntoView({ behavior: 'smooth', block: 'center' });
      span.classList.add('is-shown');
      setTimeout(function () { span.classList.remove('is-shown'); }, ShowWords.LASTS);
    }

    /* ---- The tick: a note that is done goes out of the text ---- */

    function isOpen(node) { return Boolean(node) && !node.closest('.wo-hidden'); }

    /** The keyboard on the tick of the row at a place, or the last row's; with no note left, on the next fold. */
    function focusTick(at) {
      var ticks = el('labDevelopList').querySelectorAll('.wo-note-done');
      var next = ticks[Math.min(at, ticks.length - 1)] ||
        Array.from(el('labDrawer').querySelectorAll('#labDevelop ~ details > summary')).find(isOpen);
      if (isOpen(next)) next.focus();
    }

    /** The draft on its page before it is changed: what was typed in Source is taken in, and Time-Lapse closed, or the change would be under them. */
    function onThePage() {
      if (app.state.sourceMode) app.toggleSourceMode();
      if (app.state.timelapse) app.closeTimelapse();
      return app.activeDoc();
    }

    /** The text changed from the Lab: drawn, one paragraph or the page, and kept as any change to it is. */
    function changed(label, blockId) {
      app.recordHistorySnapshot(label);
      if (blockId) app.renderSingleBlock(blockId);
      else app.renderPageBlocks();
      app.saveToStorage();
      app.refreshStatsAndLabIndicators();
    }

    /** Undo for one tick, from its message: the step while it is the last, else the note put back where its paragraph is as the tick left it. */
    function putBack(tick) {
      if (app.finishUi.refuses()) return;
      var doc = onThePage();
      var block = app.findBlock(doc, tick.blockId);
      if (tick.step === app.state.undoStack[app.state.undoStack.length - 1]) app.performUndo();
      else if (block && JSON.stringify(block.variants) === tick.after) {
        app.pushUndoSnapshot();
        block.variants = tick.before;
        changed('Put a note back', block.id);
      } else return void app.showToast('The text has changed since: Undo goes back a step at a time');
      focusTick(tick.at);
    }

    /** What a tick leaves of the draft: the block without the note, or no block when the note was all it was. */
    function takeOut(doc, block, left) {
      var at = doc.blocks.indexOf(block);
      if (!left.isGone) block.variants = left.variants;
      else if (doc.blocks.length > 1) doc.blocks.splice(at, 1);
      else doc.blocks[0] = Core.createBlock('p', ['']);
    }

    /** The tick of the row at a place. The list is read afresh: leaving Source reads the draft again, and its paragraphs with it. */
    function tick(at, mark) {
      var doc = onThePage();
      var notes = OpenNotes.notes(doc);
      var note = notes[at];
      if (!note || note.mark !== mark) return void app.showToast('The draft has changed: the list is up to date now, so press it again');
      var block = app.findBlock(doc, note.blockId);
      var left = OpenNotes.done(block, mark, note.where === 'take' ? 0 : nthOf(notes, note));
      var one = { blockId: block.id, before: block.variants, after: JSON.stringify(left.variants), at: at };
      app.pushUndoSnapshot();
      one.step = app.state.undoStack[app.state.undoStack.length - 1];
      takeOut(doc, block, left);
      changed('Took a note out', left.isGone ? '' : block.id);
      focusTick(one.at);
      app.showToast('Taken out of ' + fromWhere(note, left.copies) + ', as done: ' + quoted(note.words),
        { label: 'Undo', run: function () { putBack(one); } });
    }

    function tickFor(notes, note) {
      var btn = app.finishUi.changing(app.cardButton('✓ Take out', function () { tick(notes.indexOf(note), note.mark); }));
      btn.classList.add('wo-note-done');
      btn.title = 'Done: takes this note out of the text';
      btn.setAttribute('aria-label', 'Take out of the text, as done: “' + note.words + '”');
      return btn;
    }

    function drawNotes(doc, ids) {
      var notes = OpenNotes.notes(doc);
      var set = OpenNotes.inOverflow(doc);
      el('labDevelop').classList.toggle('wo-hidden', !notes.length && !set);
      el('labDevelopCount').textContent = String(notes.length);
      el('labDevelopOverflow').textContent = set ? (set === 1 ? '1 more is' : set + ' more are') + ' in Overflow.' : '';
      el('labDevelopList').replaceChildren.apply(el('labDevelopList'), notes.map(function (note) {
        return row(note.words, placeOf(note.blockId, note.where, ids), 'Show me the note', function () { showNote(notes, note); }, [tickFor(notes, note)]);
      }));
    }

    function drawTerms(doc, ids) {
      var terms = OpenNotes.terms(doc);
      el('labGlossary').classList.toggle('wo-hidden', !terms.length);
      el('labGlossaryCount').textContent = String(terms.length);
      el('labGlossaryList').replaceChildren.apply(el('labGlossaryList'), terms.map(function (term) {
        return row(term.words, term.where ? placeOf(term.blockIds[0], term.where, ids) : '', 'Show me the term', function () {
          app.showLabFinding({ kind: 'usedOften', key: 'term ' + term.key, matches: [term.words], blockIds: term.blockIds, blockId: term.blockIds[0] });
        });
      }));
    }

    /* ---- Insert glossary ---- */

    /** The glossary put at the end of the draft, or its missing lines in it; the page goes to the first line added, to be typed on. */
    function insertGlossary() {
      var doc = onThePage();
      var got = Glossary.insert(doc);
      if (!got.added) return void app.showToast(Glossary.said(got));
      app.pushUndoSnapshot();
      doc.blocks = got.blocks;
      changed('Inserted the glossary');
      if (app.phoneWidth()) app.toggleLabDrawer(false); // the Lab fills a phone's screen: the page is behind it
      app.focusBlock(got.first, true);
      app.focusAndPulseBlock(got.first);
      app.showToast(Glossary.said(got));
    }

    function bind() { el('labInsertGlossaryBtn').addEventListener('click', insertGlossary); }

    /** Both lists as the draft is now; a button that had the focus keeps it. */
    function render() {
      var doc = app.activeDoc();
      var ids = Preflight.numbered(doc.blocks);
      var held = document.activeElement.closest('.wo-open-note');
      var list = held && held.parentElement;
      var at = held ? Array.from(list.children).indexOf(held) : -1;
      var which = held ? Array.from(held.querySelectorAll('button')).indexOf(document.activeElement) : 0;
      drawNotes(doc, ids);
      drawTerms(doc, ids);
      if (held && list.children[at]) list.children[at].querySelectorAll('button')[which].focus();
    }

    return { bind: bind, render: render };
  }

  root.WriteOnOpenNotesUi = { install: install };
})(globalThis);
