/*
 * Write_On's Source view and draft actions (ADR 0037; stream #188, app-split step 6 part 23):
 * Source shown and closed, what was typed there taken into the draft, and a draft made, shown,
 * chosen, finished, deleted, restored and gone for good. What is read from a draft's text is
 * src/source-text.js, the lists src/draft-lists.js. What these store is pinned by
 * tests/draft-actions-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before any part that is
 * handed its functions. What the parts installed later give it is read from `app` when used.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var DraftLists = root.WriteOnDraftLists;
  var Finish = root.WriteOnFinish;
  var OverflowBin = root.WriteOnOverflowBin;
  var SourceText = root.WriteOnSourceText;
  var Starting = root.WriteOnStarting;

  function install(app) {
    var state = app.state;
    var el = app.el;
    var showToast = app.showToast;
    var activeDoc = app.activeDoc;
    var draftById = app.draftById;
    var saveToStorage = app.saveToStorage;
    var renderPageBlocks = app.renderPageBlocks;
    var afterShelfChange = app.afterShelfChange;
    var closePopovers = app.modal.closePopovers;

    var sourceShown = null; // what Source shows, and of which draft (SourceText.shown), while it is open

    /** A draft's words replaced by a text's (Source, or its file loaded): one undo step, and Time-Lapse has the draft from before. */
    function replaceDraftText(doc, before, parsed, label) {
      state.activeDocId = doc.id;
      app.pushUndoSnapshot();
      app.recordHistorySnapshot(label);
      SourceText.replace(doc, before, parsed);
    }

    /** What was typed in Source, into the draft it shows; into a new one if that has gone. False when nothing was. */
    function takeSource() {
      var text = el('sourceTextarea').value;
      if (text === sourceShown.text) return false;
      var parsed = Core.parseWorkingMarkdown(text);
      var doc = draftById(sourceShown.docId);
      if (doc) {
        replaceDraftText(doc, sourceShown, parsed, 'Before an edit in Source');
      } else {
        doc = parsed;
        state.docs.unshift(doc);
        state.activeDocId = doc.id;
      }
      sourceShown = SourceText.shown(doc, text);
      return true;
    }

    /**
     * Printing from Source prints what was just typed there (fq-35): taken into the draft and drawn as the page is
     * about to be laid out, Source staying open. Installed before the parts that draw the reference list and the
     * drawings at the same moment, so they have the words too.
     */
    function takeSourceForPrint() {
      if (!state.sourceMode || !takeSource()) return;
      renderPageBlocks();
      saveToStorage();
    }

    root.addEventListener('beforeprint', takeSourceForPrint);

    function toggleSourceMode() {
      var doc = activeDoc();
      if (!doc) return;
      var on = !state.sourceMode;
      var changed = !on && takeSource();
      state.sourceMode = on;
      closePopovers();
      el('pageView').classList.toggle('wo-hidden', on);
      el('sourceView').classList.toggle('wo-hidden', !on);
      el('sourceToggleBtn').classList.toggle('is-active', on);

      if (on) {
        el('sourceTextarea').value = SourceText.textOf(doc);
        sourceShown = SourceText.shown(doc, el('sourceTextarea').value); // as the text area has it: its own line breaks
        app.earPassUi.stopIfReading(); // the page it marks isn't shown (whatever opened Source)
        el('sourceTextarea').focus();
      } else {
        renderPageBlocks();
        if (changed) saveToStorage();
      }
    }

    /** An empty draft, made now. No title yet: "Untitled draft" is the title line's placeholder (WH17). */
    function blankDraft() {
      var doc = Starting.blankDraft();
      doc.createdAt = Date.now(); // Today's Ink: a draft created today is all today's ink
      return doc;
    }

    function createNewDraft() {
      if (state.sourceMode) toggleSourceMode();
      if (state.draftsOpen) app.toggleDraftsSidebar(false); // the page, whole and in sight, on every width (FW-03)
      var newDoc = blankDraft();
      state.draftsList = 'drafts';
      state.docs.unshift(newDoc);
      state.activeDocId = newDoc.id;
      state.trimProposals = [];
      // The caret starts in the title, so the first line typed names the draft (ED-04).
      state.activeBlockId = newDoc.blocks[0].id;
      renderPageBlocks();
      app.focusBlock(newDoc.blocks[0].id, false);
      saveToStorage();
    }

    function switchDraft(docId) {
      app.settleTyping();
      app.windowsUi.noteEdits(); // words not saved yet are dated before the draft is left
      app.closeTimelapse(); // Time-Lapse is of one draft
      if (state.sourceMode) toggleSourceMode();
      state.activeDocId = docId;
      state.trimProposals = [];
      closePopovers();
      renderPageBlocks();
      saveToStorage();
      return app.keepWriting.openWhereLeftOff();
    }

    /**
     * A draft the writer chose, in the Library or from the first launch's line: the Library closes on
     * every width, and the caret is where they left off in it, else at the start of its text (FW-03).
     */
    function chooseDraft(docId) {
      if (state.draftsOpen) app.toggleDraftsSidebar(false);
      if (!switchDraft(docId)) app.skipToPage();
    }

    /** Show another draft in place of one that left the page's lists. */
    function showDraftInstead(docId) {
      if (state.sourceMode) toggleSourceMode();
      state.activeDocId = docId;
      state.trimProposals = [];
    }

    /** The × (WH17): to Recently deleted at once, with "Draft deleted · Undo"; the last draft not deleted stays. */
    function removeDraft(docId) {
      var doc = draftById(docId);
      if (!doc || !DraftLists.canDelete(state.docs, docId)) return;
      var wasShown = state.activeDocId === docId;
      DraftLists.markDeleted(doc, Date.now());
      if (wasShown) showDraftInstead(DraftLists.fallback(state.docs, docId));
      afterShelfChange();
      showToast('Draft deleted', { label: 'Undo', run: function () { restoreDraft(docId, wasShown); } });
    }

    /** Undo or Restore: back to the list it left, whole; `show` opens it again. */
    function restoreDraft(docId, show) {
      var doc = draftById(docId);
      if (!doc) return;
      DraftLists.restore(doc);
      if (show) showDraftInstead(docId);
      afterShelfChange();
    }

    function markDraftFinished(docId) {
      var doc = draftById(docId);
      if (!doc) return;
      if (state.sourceMode && docId === state.activeDocId) takeSource(); // what was typed in Source is in the piece that is finished
      Finish.mark(doc, Date.now());
      afterShelfChange();
    }

    function moveDraftBack(docId) {
      var doc = draftById(docId);
      if (!doc) return;
      Finish.moveBack(doc);
      afterShelfChange();
    }

    /** Gone for good, with its snapshots, its place and, signed in, the account's copy: true. Signed out, one an account has waits for it (ADR 0086). */
    function forgetDraftForGood(docId) {
      if (!app.whoseUi.letGo(docId)) return false;
      app.forgetPlace(docId);
      app.forgetSnapshotArchive(docId);
      return true;
    }

    /** Always a draft to show: one not deleted, made afresh if every draft was deleted elsewhere. */
    function keepADraftShown() {
      if (!DraftLists.live(state.docs).length) {
        var fresh = Core.createDocument({ blocks: [Core.createBlock('h1', ['']), Core.createBlock('p', [''])] });
        fresh.title = '';
        state.docs.unshift(fresh);
      }
      state.activeDocId = DraftLists.fallback(state.docs, state.activeDocId);
    }

    /** Overflow cards deleted 30 days ago or more go for good, in every draft (ADR 0045). True if any went. */
    function purgeDeletedCards() {
      var now = Date.now();
      return state.docs.filter(function (d) { return OverflowBin.purge(d, now); }).length > 0;
    }

    /** Drafts deleted 30 days ago or more go for good, and so do deleted Overflow cards. True if any went. */
    function purgeDeletedDrafts() {
      if (app.recoveryUi.isUnread()) return false; // the unread copy may have one restored (ADR 0080)
      var cardsWent = purgeDeletedCards();
      var out = DraftLists.purge(state.docs, Date.now());
      if (!out.gone.length) return cardsWent;
      out.gone.forEach(forgetDraftForGood);
      state.docs = out.docs;
      keepADraftShown();
      return true;
    }

    /** At boot: the old "Untitled Draft" titles become placeholders, expired drafts go, and a draft not deleted is shown. */
    function tidyShelves() {
      state.docs.forEach(DraftLists.untitle);
      purgeDeletedDrafts();
      keepADraftShown();
    }

    /** Delete now, or 30 days on (WH17): gone for good. A draft not deleted yet goes only if another stays. */
    function deleteDraft(docId) {
      var doc = draftById(docId);
      if (!doc) return;
      if (DraftLists.listOf(doc) !== 'deleted' && !DraftLists.canDelete(state.docs, docId)) return;
      if (!forgetDraftForGood(docId)) showToast('Taken out of this list. It is still in the account it belongs to: sign in to delete it there.');
      state.docs = state.docs.filter(function (d) {
        return d.id !== docId;
      });
      keepADraftShown();
      renderPageBlocks();
      saveToStorage();
    }

    return {
      // What Source shows while it is open, for a draft whose id changes under it.
      sourceShown: function () { return sourceShown; },
      replaceDraftText: replaceDraftText,
      takeSource: takeSource,
      toggleSourceMode: toggleSourceMode,
      blankDraft: blankDraft,
      createNewDraft: createNewDraft,
      switchDraft: switchDraft,
      chooseDraft: chooseDraft,
      removeDraft: removeDraft,
      restoreDraft: restoreDraft,
      markDraftFinished: markDraftFinished,
      moveDraftBack: moveDraftBack,
      keepADraftShown: keepADraftShown,
      purgeDeletedDrafts: purgeDeletedDrafts,
      tidyShelves: tidyShelves,
      deleteDraft: deleteDraft
    };
  }

  root.WriteOnDraftActionsUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
