/*
 * Write_On's Undo and Redo (ADR 0037; stream #188, app-split step 6 part 25): taking a step,
 * one step for an edit of a take, keeping the steps right when a draft moves or comes from elsewhere,
 * and putting a step back. What a step puts back and what stays is src/drafts.js. What these keep is
 * pinned by tests/undo-stored.e2e.test.js.
 * A UI part: app.js builds the app context and calls install(app) once, before init and before every
 * part that is handed one of these.
 */
(function (root) {
  'use strict';

  var Drafts = root.WriteOnDrafts;
  var Cards = root.WriteOnSourceCards;

  function install(app) {
    var state = app.state;
    var activeDoc = app.activeDoc;
    var draftById = app.draftById;
    var showToast = app.showToast;
    var closeAllPopoversExcept = app.closeAllPopoversExcept;
    var renderPageBlocks = app.renderPageBlocks;
    var saveToStorage = app.saveToStorage;

    var clearedRedo = null; // { step, redo }: the Redo the last undo step cleared
    var editedTake = null; // the field of the take being edited, whose undo step is the last

    function pushUndoSnapshot() {
      var doc = activeDoc();
      if (!doc) return;
      if (app.finishUi.holds()) return; // a finished draft is read-only: no step, and its guard looks once the change is made (OQ-09, ADR 0065)
      finishTakeEdit();
      app.ensureStartOfDay();
      var snap = JSON.stringify(doc);
      var last = state.undoStack.length ? state.undoStack[state.undoStack.length - 1] : null;
      if (last && last.docId === doc.id && last.json === snap) {
        delete last.left; // the step of what comes now
        last.caret = app.caretUi.placeNow();
        return;
      }
      pushUndoStep(doc.id, snap);
    }

    /**
     * The draft's last Undo and Redo steps note how they left it, if they haven't. Called before the
     * writer's notes or Overflow cards change outside a step, so that no Undo takes them (ADR 0035).
     */
    function noteStepsLeft(doc, json) {
      [state.undoStack, state.redoStack].forEach(function (stack) {
        var step = stack.filter(function (s) { return s.docId === doc.id; }).pop();
        if (step && !step.left) step.left = json || JSON.stringify(doc);
      });
    }

    /**
     * A draft brought up to date from another device, `was` its JSON from before. Where its words came, its
     * Undo and Redo steps go: they would put this device's older words over them. Else they stay, and the
     * notes and cards that came stay through them (ADR 0035).
     */
    function stepsAfterSync(doc, was) {
      if (Drafts.sameToUndo(JSON.parse(was), doc)) return noteStepsLeft(doc, was);
      function ofOthers(step) { return step.docId !== doc.id; }
      state.undoStack = state.undoStack.filter(ofOthers);
      state.redoStack = state.redoStack.filter(ofOthers);
      clearedRedo = null;
      editedTake = null;
    }

    /**
     * What was here as `from` is now the draft `to`, as another window's version keeps the id (ADR 0081):
     * the page, Source, Time-Lapse and the Undo and Redo steps go on with it, and nothing on the page moves.
     */
    function draftMoved(from, to) {
      function renamed(json) {
        return json && JSON.stringify(Object.assign(JSON.parse(json), { id: to, filePath: null }));
      }
      state.undoStack.concat(state.redoStack, clearedRedo ? clearedRedo.redo : []).forEach(function (step) {
        if (step.docId !== from) return;
        step.docId = to;
        step.json = renamed(step.json);
        if (step.left) step.left = renamed(step.left);
      });
      if (state.activeDocId === from) state.activeDocId = to;
      [app.sourceShown(), state.timelapse, state.earState].forEach(function (place) {
        if (place && place.docId === from) place.docId = to;
      });
      state.seenDrafts[to] = state.seenDrafts[from];
      if (state.keptStumbles[from]) {
        state.keptStumbles[to] = state.keptStumbles[from];
        delete state.keptStumbles[from];
      }
    }

    function pushUndoStep(docId, json) {
      noteStepsLeft({ id: docId }, json);
      state.undoStack.push({ docId: docId, json: json, caret: app.caretUi.placeNow() });
      if (state.undoStack.length > 40) state.undoStack.shift();
      clearedRedo = { step: state.undoStack[state.undoStack.length - 1], redo: state.redoStack };
      state.redoStack = [];
    }

    /** A draft's JSON without what saving notes in it by itself. */
    function undoableJson(doc) {
      var noted = ['updatedAt', 'editedAt'];
      return JSON.stringify(doc, function (name, value) { return noted.indexOf(name) === -1 ? value : undefined; });
    }

    /**
     * The sources a step may put back the details of: those it names whose details are still as the
     * step left them (`step.after`). One changed since by another hand (a sync from another device,
     * an import) is newer than the step, and stays (ADR 0069, decision 20).
     */
    function sourcesOf(step, now) {
      return (step.sources || []).filter(function (id) {
        return !now || !step.after || Cards.detailsKey(now, id) === step.after[id];
      });
    }

    /**
     * The draft as a step puts it back over the draft `now`: undo is for the words (ADRs 0035, 0052, 0069).
     * A step taken for an edit to a source's details (`step.sources`) puts those back too.
     */
    function undone(step, now) {
      var older = JSON.parse(step.json);
      var doc = Drafts.keptThroughUndo(older, now, step.left && JSON.parse(step.left));
      return step.sources ? Cards.withDetailsOf(doc, older, sourcesOf(step, now)) : doc;
    }

    /** The details the sources `ids` have in `doc`, by id: how a step left them. */
    function detailsNow(doc, ids) {
      var after = {};
      ids.forEach(function (id) { after[id] = Cards.detailsKey(doc, id); });
      return after;
    }

    /**
     * An edit to the details of the source `sourceId`, made by `edit`, as one step: Undo puts the
     * details back with the reference made from them, and Redo makes the edit again (ADR 0069,
     * decision 14 as amended). An edit that changes nothing leaves no step. What `edit` returns.
     */
    function sourceStep(sourceId, edit) {
      if (!activeDoc() || app.finishUi.holds()) return edit();
      pushUndoSnapshot();
      var step = state.undoStack[state.undoStack.length - 1];
      step.sources = (step.sources || []).concat(sourceId);
      delete step.after;
      var result = edit();
      step.after = detailsNow(activeDoc(), step.sources);
      dropIdleUndoStep();
      return result;
    }

    /** The step that goes back the other way from `snap`, the draft `was` before and `restored` after: it names the same sources, as this one leaves them. */
    function stepBack(snap, was, json, restored) {
      var back = { docId: was.id, json: json, caret: app.caretUi.placeNow() };
      if (!snap.sources) return back;
      // Said only of a source that is still here: one removed since (its last card gone) has no details to keep.
      var here = snap.sources.filter(function (id) { return Cards.detailsKey(was, id) !== ''; });
      if (sourcesOf(snap, was).filter(function (id) { return here.indexOf(id) !== -1; }).length < here.length) showToast('A source changed since then keeps its details');
      return Object.assign(back, { sources: snap.sources, after: detailsNow(restored, snap.sources) });
    }

    /** Take away the last undo step when it would change nothing, and give back the Redo it cleared. Whether it did. */
    function dropIdleUndoStep() {
      var step = state.undoStack[state.undoStack.length - 1];
      if (!step || undoableJson(undone(step, activeDoc())) !== undoableJson(activeDoc())) return false;
      state.undoStack.pop();
      if (clearedRedo && clearedRedo.step === step && !state.redoStack.length) state.redoStack = clearedRedo.redo;
      return true;
    }

    /**
     * Take away an untouched copy (Alternatives.isUntouched) by running `takeAway`. One just made
     * leaves no undo step, as if it had never been made; any other comes back with one Undo.
     */
    function takeCopyAway(takeAway) {
      finishTakeEdit();
      app.ensureStartOfDay();
      var doc = activeDoc();
      var before = JSON.stringify(doc);
      takeAway();
      if (!dropIdleUndoStep()) pushUndoStep(doc.id, before);
    }

    /** The first change to a take's words, or a picture's caption, since the writer came to them: one undo step until they leave. */
    function beginTakeEdit(input) {
      if (editedTake === input) return;
      pushUndoSnapshot();
      editedTake = input;
    }

    /** The writer has left the take, or is about to do or undo something else. */
    function finishTakeEdit() {
      if (!editedTake) return;
      editedTake = null;
      dropIdleUndoStep();
    }

    function restoreSnapshot(snap, targetPushStack) {
      if (!snap) return false;
      var caret = app.caretUi.placeNow();
      var now = draftById(snap.docId); // not always the one shown
      var restored = undone(snap, now);
      if (now) {
        var json = JSON.stringify(now);
        noteStepsLeft(now, json);
        targetPushStack.push(stepBack(snap, now, json, restored));
        state.docs[state.docs.indexOf(now)] = restored;
      } else state.docs.unshift(restored);
      state.activeDocId = restored.id;
      closeAllPopoversExcept(null);
      renderPageBlocks();
      if (caret) app.caretUi.returnTo(snap.caret || caret); // the writer was in the words: so is the caret, where the step began
      saveToStorage();
      return true;
    }

    function performUndo() {
      if (app.finishUi.refuses()) return false;
      finishTakeEdit();
      if (state.undoStack.length === 0) return false;
      var snap = state.undoStack.pop();
      if (restoreSnapshot(snap, state.redoStack)) {
        showToast('Undid change');
        return true;
      }
      return false;
    }

    function performRedo() {
      if (app.finishUi.refuses()) return false;
      finishTakeEdit();
      if (state.redoStack.length === 0) return false;
      var snap = state.redoStack.pop();
      if (restoreSnapshot(snap, state.undoStack)) {
        showToast('Redid change');
        return true;
      }
      return false;
    }

    return {
      pushUndoSnapshot: pushUndoSnapshot,
      noteStepsLeft: noteStepsLeft,
      stepsAfterSync: stepsAfterSync,
      draftMoved: draftMoved,
      takeCopyAway: takeCopyAway,
      sourceStep: sourceStep,
      beginTakeEdit: beginTakeEdit,
      finishTakeEdit: finishTakeEdit,
      performUndo: performUndo,
      performRedo: performRedo
    };
  }

  root.WriteOnUndoUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
