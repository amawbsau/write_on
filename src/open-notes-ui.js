/*
 * Write_On's notes to develop and glossary in the Lab (ADR 0097, stream #420, T2): "To develop", each note with
 * where it is and Show me, and "Glossary", each term once; each list is there only when it has something in it.
 * What is in them is src/open-notes.js's, read from the draft each time the Lab is drawn: nothing is stored.
 * A UI part (ADR 0037): app.js builds the app context and calls install(app) once.
 */
(function (root) {
  'use strict';

  var OpenNotes = root.WriteOnOpenNotes;
  var Preflight = root.WriteOnPreflight;
  var ShowWords = root.WriteOnShowWords;

  function words(className, text) {
    var span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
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

    function row(text, place, label, show) {
      var li = document.createElement('li');
      li.className = 'wo-open-note';
      var said = words('wo-open-note-words', text);
      if (place) said.append(' ', words('wo-open-note-place', place));
      var btn = app.cardButton('Show me', function () {
        if (app.phoneWidth()) app.toggleLabDrawer(false); // the Lab fills a phone's screen: the page was behind it
        show();
      });
      btn.setAttribute('aria-label', label + ' “' + text + '”');
      li.append(said, btn);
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

    function drawNotes(doc, ids) {
      var notes = OpenNotes.notes(doc);
      var set = OpenNotes.inOverflow(doc);
      el('labDevelop').classList.toggle('wo-hidden', !notes.length && !set);
      el('labDevelopCount').textContent = String(notes.length);
      el('labDevelopOverflow').textContent = set ? (set === 1 ? '1 more is' : set + ' more are') + ' in Overflow.' : '';
      el('labDevelopList').replaceChildren.apply(el('labDevelopList'), notes.map(function (note) {
        return row(note.words, placeOf(note.blockId, note.where, ids), 'Show me the note', function () { showNote(notes, note); });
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

    /** Both lists as the draft is now; a Show me that had the focus keeps it. */
    function render() {
      var doc = app.activeDoc();
      var ids = Preflight.numbered(doc.blocks);
      var held = document.activeElement.closest('.wo-open-note');
      var list = held && held.parentElement;
      var at = held ? Array.from(list.children).indexOf(held) : -1;
      drawNotes(doc, ids);
      drawTerms(doc, ids);
      if (held && list.children[at]) list.children[at].querySelector('button').focus();
    }

    return { render: render };
  }

  root.WriteOnOpenNotesUi = { install: install };
})(globalThis);
