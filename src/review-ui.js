/*
 * A reviewer's CriticMarkup brought into a draft (stream #259, slice K7: EN-05; docs/adr/0079). A UI
 * part (ADR 0037): app.js calls install(app) once. A .md opened or words pasted with a reviewer's
 * marks in them come in as takes, ghosted words and margin notes, and a notice says how many, with
 * Take all and Refuse all; one by one they are taken as any take or ghost is. What the marks become,
 * and the words, are src/critic-read.js; which of the draft's pieces are the reviewer's is held here,
 * in memory, and followed at every save (src/review-marks.js). It lasts until the notice is closed.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var CriticRead = root.WriteOnCriticRead;
  var FileStatus = root.WriteOnFileStatus;
  var ReviewMarks = root.WriteOnReviewMarks;

  function install(app) {
    var open = []; // the reviews whose notice stands: { id: the draft's, held, known: what was held at each state of the draft }

    /** A short mark of the draft's words as they are: equal when an Undo brings them back. */
    function stateOf(doc) {
      return FileStatus.fingerprint(JSON.stringify(doc.blocks.map(function (b) { return [b.id, b.type, b.variants]; })));
    }

    /** What is the reviewer's in the draft as it is now: as it was held when the draft was last so, an Undo's return, or followed from the last change. The notice counts what can't be told. */
    function followOne(review, doc) {
      var state = stateOf(doc);
      if (!review.known[state]) review.known[state] = ReviewMarks.follow(review.held, doc.blocks, Core);
      review.held = review.known[state];
      if (ReviewMarks.unsure(review.held) === review.unsure) return;
      review.unsure = ReviewMarks.unsure(review.held);
      review.notice.say(CriticRead.words(review.read, review.unsure, review.pasted));
    }

    /** The draft was saved: each open review of it goes on with it. */
    function follow() {
      open.forEach(function (review) {
        var doc = app.draftById(review.id);
        if (doc && review.read.changes) followOne(review, doc);
      });
    }

    /** A review is over: its marks are followed no more. */
    function end(review) {
      open = open.filter(function (r) { return r !== review; });
    }

    /** Every change of `review` still open in the draft settled, as one undo step. False when the draft can't be changed: the notice then stays. */
    function settleAll(review, taken) {
      var doc = app.draftById(review.id);
      if (!doc || (doc.meta && doc.meta.deletedAt)) return void app.showToast('That draft is no longer in the Library');
      if (app.activeDoc() !== doc) app.switchDraft(review.id);
      if (app.state.sourceMode) app.toggleSourceMode(); // what was typed there first
      if (app.finishUi.refuses()) return false;
      doc = app.activeDoc();
      followOne(review, doc);
      var left = ReviewMarks.settleSafely(doc.blocks, review.held, taken, Core);
      end(review); // before the save, which would take the writer's own marks for ones that were lost
      if (!left.count) return void app.showToast(CriticRead.settledWords(0, taken, review.unsure, left.byHand, left.unlooked));
      app.pushUndoSnapshot();
      doc.blocks = left.blocks;
      app.renderPageBlocks();
      app.saveToStorage();
      app.showToast(CriticRead.settledWords(left.count, taken, review.unsure, left.byHand, left.unlooked));
    }

    /** Say what a reading brought into the draft `doc`, where `held` is the reviewer's, with the two that settle every change. */
    function tell(doc, read, held, pasted) {
      var review = { id: doc.id, held: held, known: {}, read: read, pasted: pasted, unsure: ReviewMarks.unsure(held), notice: null };
      review.known[stateOf(doc)] = held;
      open.push(review);
      function done(then) {
        return function () {
          if (then && then() === false) return;
          end(review);
          review.notice.close();
        };
      }
      var all = ReviewMarks.count(held) + review.unsure ? [
        { label: 'Take all', run: done(function () { return settleAll(review, true); }) },
        { label: 'Refuse all', run: done(function () { return settleAll(review, false); }) }
      ] : [];
      review.notice = app.fileUi.notice(CriticRead.words(read, review.unsure, pasted), all.concat({ label: 'Close', run: done() }));
    }

    function read(text) {
      return CriticRead.read(text, Core);
    }

    /** A file's text read (`review`) and shown as the draft `doc`: its marks said, when it has any. `marked` is the same draft with them still marked. */
    function opened(doc, review, marked) {
      if (CriticRead.found(review)) tell(doc, review, review.changes ? ReviewMarks.claim(doc.blocks, marked.blocks, Core) : [], false);
    }

    /**
     * Asked before a piece of a paragraph is kept or gone by hand, `text` what the wording that shows is
     * then to be. null when it can't be: a piece of the reviewer's that would make something else of the
     * draft once it is saved; it then says so. Else what to call after it: the paragraph goes too, or is
     * its note's, where all that made it was the reviewer's; and so does the app's note that words were added.
     */
    function choosing(blockId, text) {
      var doc = app.activeDoc();
      var at = doc.blocks.findIndex(function (b) { return b.id === blockId; });
      var about = at === -1 ? [] : open.filter(function (review) { return review.id === doc.id && review.read.changes; });
      about.forEach(function (review) { followOne(review, doc); });
      var ways = about.map(function (review) { return ReviewMarks.chosen(doc.blocks, review.held, at, text, Core); });
      if (ways.indexOf(null) !== -1) {
        app.showToast('Left as it is: once saved, this would change the text round it. Change it by hand');
        return null;
      }
      var was = doc.blocks[at];
      var left = ways.filter(function (blocks) {
        return blocks.length < doc.blocks.length || blocks[at].type !== was.type || blocks[at].variants[was.activeVariant] !== text;
      })[0];
      return function () {
        if (!left) return;
        doc.blocks = left;
        app.renderPageBlocks();
        app.saveToStorage();
      };
    }

    /** Pasted text with its marks read, and said once the words are in the draft. */
    function pasted(text) {
      var review = read(text);
      if (CriticRead.found(review)) {
        var before = JSON.parse(JSON.stringify(app.activeDoc().blocks));
        setTimeout(function () {
          var doc = app.activeDoc();
          if (!doc || JSON.stringify(doc.blocks) === JSON.stringify(before)) return;
          tell(doc, review, review.changes ? ReviewMarks.claimPasted(before, doc.blocks, Core.parseWorkingMarkdown(review.marked).blocks, Core) : [], true);
        }, 0);
      }
      return review.text;
    }

    return { read: read, opened: opened, found: CriticRead.found, choosing: choosing, pasted: pasted, follow: follow };
  }

  root.WriteOnReviewUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
