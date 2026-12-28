/*
 * Write_On: "Restore from a backup…" at the Library's foot, beside "Back up all drafts", and the
 * same control in Settings › Library & backup (slice Q8: one behaviour, two ways in) (stream
 * #259, slice Q4; the owner's OQ-25: "the most likely use is someone recovering the whole draft and
 * associated notes in one go"; docs/adr/0069, decision 16). A UI part
 * (docs/adr/0037-a-ui-part-per-place.md): app.js calls install(app) once. The writer chooses a
 * backup's .zip, or a draft's .md with its .sources.json, or several of them: each .md comes back
 * as a new draft, in its folder, with its tags and with the cards of the .sources.json beside it;
 * a .sources.json chosen with no draft beside it adds its cards to the draft on the page. Nothing
 * here is replaced: a draft already here word for word is not made twice (its cards join it), and
 * the message's Undo takes back all the restore made. Every file is data from outside: the zip is
 * read by Bytes.readStoredZip, the cards by Cards.fromBackup, and what cannot be read is said.
 * What a backup's files are and the words said: src/drafts.js.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var Bytes = root.WriteOnBytes;
  var Drafts = root.WriteOnDrafts;
  var DraftLists = root.WriteOnDraftLists;
  var Folders = root.WriteOnFolders;
  var Tags = root.WriteOnTags;

  var MOST_BYTES = 200000000; // a file larger than any backup of drafts: not read at all
  var ZIP_FILE = /\.zip$/i;
  var TEXT_FILE = /\.(md|json)$/i;

  /** A chosen file's contents, as text or as bytes; null when it is too large or cannot be read. */
  function contents(file, how) {
    return new Promise(function (resolve) {
      if (file.size > MOST_BYTES) return resolve(null);
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { resolve(null); };
      reader[how](file);
    });
  }

  function install(app) {
    var state = app.state;
    var el = app.el;
    var Cards = root.WriteOnSourceCards; // loads after this part's own modules

    /** A zip's entries as { name, text }: text null for one another program compressed. Not a zip: nothing, and it is counted. */
    async function zipFiles(file, made) {
      var bytes = await contents(file, 'readAsArrayBuffer');
      var entries = bytes && Bytes.readStoredZip(bytes);
      if (!entries) {
        made.unread += 1;
        return [];
      }
      return entries.filter(function (entry) { return TEXT_FILE.test(entry.name); }).map(function (entry) {
        if (!entry.data) made.compressed = true;
        return { name: entry.name, text: entry.data ? Bytes.text(entry.data) : null };
      });
    }

    /** The chosen files, each zip among them opened. */
    async function filesOf(chosen, made) {
      var files = [];
      for (var i = 0; i < chosen.length; i += 1) {
        if (ZIP_FILE.test(chosen[i].name)) files = files.concat(await zipFiles(chosen[i], made));
        else files.push({ name: chosen[i].name, text: await contents(chosen[i], 'readAsText') });
      }
      return files;
    }

    /** A backup's .md as a draft of its own, as Open .md… reads one: its tags, and the folder it was in. `asBefore`: as 1.0.0 read it, only for comparing. */
    function draftFrom(item, asBefore) {
      var front = Tags.readFrontMatter(item.text);
      var doc = Core.parseWorkingMarkdown(front.text, { asBefore: asBefore });
      Tags.addTo(doc, front.tags.join(','));
      Folders.moveTo(doc, item.folder);
      return doc;
    }

    /** The drafts here (not the deleted ones), by their working text. */
    function textsHere() {
      var here = {};
      DraftLists.live(state.docs).forEach(function (doc) { here[Core.serializeWorkingMarkdown(doc)] = doc; });
      return here;
    }

    /** A .sources.json's cards into a draft: how many were added, or -1 (and counted) when it is not one. */
    function cardsInto(doc, text, made, undo) {
      var backup = Cards.fromBackup(text);
      if (!backup) {
        made.unread += 1;
        return -1;
      }
      undo.cards.push({ id: doc.id, was: JSON.stringify(doc.meta.sourceCards) });
      return Cards.restoreFrom(doc, backup, Date.now(), Core.nextId);
    }

    /** Cards added to a draft that was here already: said with its name; none new is "already here". */
    function joined(doc, added, made) {
      if (added > 0) made.joined.push({ title: DraftLists.title(doc.title), cards: added });
      if (added === 0) made.already += 1;
    }

    function restoreDraft(item, made, undo, here) {
      if (typeof item.text !== 'string') {
        made.unread += 1;
        return;
      }
      var doc = draftFrom(item);
      var text = Core.serializeWorkingMarkdown(doc);
      var same = here[text] || here[Core.serializeWorkingMarkdown(draftFrom(item, true))]; // a draft kept since 1.0.0 (ADR 0074)
      if (!same) {
        here[text] = doc;
        state.docs.unshift(doc);
        undo.docs.push(doc.id);
        made.drafts.push(DraftLists.title(doc.title));
      }
      var added = item.sources ? cardsInto(same || doc, item.sources, made, undo) : 0;
      if (!same) made.cards += Math.max(added, 0);
      else if (added > 0) joined(same, added, made);
      else made.already += 1;
    }

    function redraw() {
      app.renderPageBlocks();
      app.renderDraftsList();
      app.saveToStorage();
    }

    /** Undo: the cards as they were (in the drafts still here), the restored drafts gone, the page on the draft it showed. */
    function takeBack(undo) {
      undo.cards.forEach(function (kept) {
        var doc = app.draftById(kept.id); // found again: the page's Undo puts another object in a draft's place
        if (!doc) return;
        if (kept.was === undefined) delete doc.meta.sourceCards;
        else doc.meta.sourceCards = JSON.parse(kept.was);
      });
      undo.docs.forEach(app.deleteDraft);
      if (state.activeDocId !== undo.shown && app.draftById(undo.shown)) app.switchDraft(undo.shown);
      redraw();
    }

    /** The files chosen, read and brought back; one message says what was taken and made. */
    async function restore(chosen) {
      var made = { drafts: [], cards: 0, joined: [], already: 0, unread: 0, compressed: false };
      var plan = Drafts.restorePlan(await filesOf(chosen, made));
      app.settleTyping();
      var undo = { docs: [], cards: [], shown: state.activeDocId };
      var here = textsHere();
      plan.drafts.forEach(function (item) { restoreDraft(item, made, undo, here); });
      plan.cards.forEach(function (item) { joined(app.activeDoc(), cardsInto(app.activeDoc(), item.text, made, undo), made); });
      var changed = undo.docs.length + made.joined.length > 0;
      if (undo.docs.length === 1) app.switchDraft(undo.docs[0]); // one draft recovered: it is on the page
      if (changed) redraw();
      app.showToast(Drafts.restoredWords(made), changed ? { label: 'Undo', run: function () { takeBack(undo); } } : null);
    }

    function ask() { el('restoreBackupInput').click(); }

    /** Asked from Settings (slice Q8): once the restore is done Settings closes, so its message and the draft are seen. */
    function leaveSettings() {
      if (!el('settingsModal').classList.contains('wo-hidden')) app.modal.close('settingsModal');
    }

    // One control, two ways in: the Library's foot, and Settings › Library & backup. A picker
    // closed with nothing chosen changes nothing, so Settings stays as it was.
    el('restoreBackupBtn').addEventListener('click', ask);
    el('settingsRestoreBtn').addEventListener('click', ask);
    el('restoreBackupInput').addEventListener('change', function () {
      var chosen = Array.prototype.slice.call(el('restoreBackupInput').files || []);
      el('restoreBackupInput').value = '';
      if (chosen.length) restore(chosen).then(leaveSettings);
    });

    return { restore: restore };
  }

  root.WriteOnRestoreUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
