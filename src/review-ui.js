/*
 * A reviewer's CriticMarkup brought into a draft (stream #259, slice K5: EN-05; docs/adr/0079). A UI
 * part (ADR 0037): app.js calls install(app) once. A .md opened or words pasted with a reviewer's
 * marks in them come in as takes, ghosted words and margin notes, and a notice says how many, with
 * Take all and Refuse all; one by one they are taken as any take or ghost is. What the marks become,
 * and the words, are src/critic-read.js. The notice lasts until it is closed or the page is.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var CriticRead = root.WriteOnCriticRead;

  function install(app) {
    /** Every change of `review` still open in the draft settled, as one undo step. */
    function settleAll(id, review, taken) {
      app.fileUi.closeNotice();
      var doc = app.draftById(id);
      if (!doc || (doc.meta && doc.meta.deletedAt)) return void app.showToast('That draft is no longer in the Library');
      if (app.activeDoc() !== doc) app.switchDraft(id);
      if (app.state.sourceMode) app.toggleSourceMode(); // what was typed there first
      if (app.finishUi.refuses()) return;
      doc = app.activeDoc();
      var left = CriticRead.settle(doc.blocks, review.made, taken, Core);
      if (!left.count) return void app.showToast('No changes are left to choose');
      app.pushUndoSnapshot();
      doc.blocks = left.blocks;
      app.renderPageBlocks();
      app.saveToStorage();
      app.showToast(CriticRead.settledWords(left.count, taken));
    }

    /** Say what a reading brought into the draft `doc`, with the two that settle every change. */
    function tell(doc, review) {
      if (!CriticRead.found(review)) return;
      var all = review.made.length ? [
        { label: 'Take all', run: function () { settleAll(doc.id, review, true); } },
        { label: 'Refuse all', run: function () { settleAll(doc.id, review, false); } }
      ] : [];
      app.fileUi.notice(CriticRead.words(review), all.concat({ label: 'Close', run: app.fileUi.closeNotice }));
    }

    function read(text) {
      return CriticRead.read(text, Core);
    }

    /** Pasted text with its marks read, and said once the words are in the draft. */
    function pasted(text) {
      var review = read(text);
      if (CriticRead.found(review)) {
        var before = JSON.stringify(app.activeDoc().blocks);
        setTimeout(function () {
          var doc = app.activeDoc();
          if (doc && JSON.stringify(doc.blocks) !== before) tell(doc, review);
        }, 0);
      }
      return review.text;
    }

    return { read: read, tell: tell, found: CriticRead.found, pasted: pasted };
  }

  root.WriteOnReviewUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
