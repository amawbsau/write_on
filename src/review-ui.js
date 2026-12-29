/*
 * A reviewer's CriticMarkup brought into a draft (stream #259, slice K7: EN-05; docs/adr/0079). A UI
 * part (ADR 0037): app.js calls install(app) once. A .md opened or words pasted with a reviewer's
 * marks in them come in as takes, ghosted words and margin notes, and a notice says how many, with
 * Take all and Refuse all; one by one they are taken as any take or ghost is. What the marks become,
 * and the words, are src/critic-read.js; which of the draft's pieces are the reviewer's is held here,
 * in memory, and followed at every save (src/review-marks.js). It lasts as long as the page is open: closing the notice only hides it.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore;
  var CriticFile = root.WriteOnCriticFile;
  var CriticRead = root.WriteOnCriticRead;
  var FileStatus = root.WriteOnFileStatus;
  var ReviewMarks = root.WriteOnReviewMarks;
  var Guides = root.WriteOnGuides;

  var MOST_KNOWN = 100; // states of a draft remembered: more than Undo goes back

  function install(app) {
    var open = []; // the reviews of this session: { id: the draft's, held, known: what was held at each state of the draft, notice: null while it is hidden }

    /** A short mark of the draft's words as they are: equal when an Undo brings them back. */
    function stateOf(doc) {
      return FileStatus.fingerprint(JSON.stringify(doc.blocks.map(function (b) { return [b.id, b.type, b.variants]; })));
    }

    /** What is the reviewer's in the draft as it is now: as it was held when the draft was last so, an Undo's return, or followed from the last change. The notice says what is left. */
    function followOne(review, doc) {
      var state = stateOf(doc);
      holds(review, state, review.known.get(state) || ReviewMarks.follow(review.held, doc.blocks, Core));
      review.unsure = ReviewMarks.unsure(review.held);
      var words = review.notice ? wordsOf(review) : review.words;
      if (words === review.words) return; // an alert written again is read out again
      review.words = words;
      review.notice.say(words);
    }

    /** What the notice of a review says, as the draft now is. */
    function wordsOf(review) {
      return CriticRead.words(review.said, review.unsure, review.pasted, { changes: leftOf(review), comments: review.commentsLeft(review.held) });
    }

    /** What is held at this state of the draft, the last one known. */
    function holds(review, state, held) {
      review.held = held;
      review.known.delete(state);
      review.known.set(state, held);
      if (review.known.size > MOST_KNOWN) review.known.delete(review.known.keys().next().value);
    }

    /** The reviews of a draft with changes in them, each as the draft now is. */
    function reviewsOf(doc) {
      var its = open.filter(function (review) { return review.id === doc.id && review.read.changes; });
      its.forEach(function (review) { followOne(review, doc); });
      return its;
    }

    /** How many changes of a review are still to be chosen. */
    function leftOf(review) {
      return ReviewMarks.count(review.held) + review.unsure;
    }

    /** The draft was saved: each open review of it goes on with it. */
    function follow() {
      open.forEach(function (review) {
        var doc = app.draftById(review.id);
        if (doc && review.read.changes + review.read.comments) followOne(review, doc);
      });
    }

    /** Every change of `review` still open in the draft settled, as one undo step. False when the draft can't be changed: the notice then stays. */
    function settleAll(review, taken) {
      var doc = app.draftById(review.id);
      if (!doc || (doc.meta && doc.meta.deletedAt)) return void app.showToast('That draft is no longer in the Library');
      if (app.activeDoc() !== doc) app.switchDraft(review.id);
      if (app.state.sourceMode) app.toggleSourceMode(); // what was typed there first
      if (app.finishUi.refuses()) return false;
      doc = app.activeDoc();
      var its = reviewsOf(doc);
      var left = ReviewMarks.settleSafely(doc.blocks, review.held, taken, Core);
      if (!left.count) return void app.showToast(CriticRead.settledWords(0, taken, review.unsure, left.byHand, left.unlooked));
      app.pushUndoSnapshot();
      doc.blocks = left.blocks;
      // Before the save, which would take the writer's own marks for ones that were lost.
      its.forEach(function (each) { holds(each, stateOf(doc), ReviewMarks.heldAfter(each.held, left.stayed, doc.blocks, Core)); });
      app.renderPageBlocks();
      app.saveToStorage();
      app.showToast(CriticRead.settledWords(left.count, taken, review.unsure, left.byHand, left.unlooked));
    }

    /** The notice of a review, with the two that settle every change where there are any. Closed, it is only hidden. */
    function show(review) {
      function done(then) {
        return function () {
          if (then && then() === false) return;
          review.notice.close();
          review.notice = null;
          if (!then) hidden(review);
        };
      }
      var all = leftOf(review) ? [
        { label: 'Take all', run: done(function () { return settleAll(review, true); }) },
        { label: 'Refuse all', run: done(function () { return settleAll(review, false); }) }
      ] : [];
      review.words = wordsOf(review);
      review.notice = app.fileUi.notice(review.words, all.concat({ label: 'Close', run: done() }));
    }

    /** Said once the notice is hidden with changes still open: how to have it back. */
    function hidden(review) {
      var doc = app.draftById(review.id);
      if (!doc || !review.read.changes) return;
      followOne(review, doc);
      if (leftOf(review)) app.showToast(CriticRead.hiddenWords(leftOf(review)), { label: 'Show', run: showLeft });
    }

    /** The notices of this draft's reviews with changes left, brought back: by the command, or the toast. */
    function showLeft() {
      var left = reviewsOf(app.activeDoc()).filter(leftOf);
      if (!left.length) app.showToast('No marks of a reviewer’s are left to choose in this draft');
      left.forEach(function (review) {
        if (review.notice) return;
        review.said = Object.assign({}, review.read, { plain: 0, moved: 0, changed: false }); // of those left as typed it was said once
        show(review);
      });
    }

    /** Say what a reading brought into the draft `doc`, where `held` is the reviewer's; `marked` is what was read, its marks still in it. */
    function tell(doc, read, held, marked, pasted) {
      var review = {
        id: doc.id, held: held, known: new Map([[stateOf(doc), held]]), read: read, said: read, pasted: pasted,
        unsure: ReviewMarks.unsure(held), commentsLeft: ReviewMarks.commentsIn(marked, held, Core), notice: null
      };
      open.push(review);
      show(review);
    }

    /**
     * A paragraph's tokens with "a" and "an" matched to its takes (src/style-guides.js), but before a
     * change of the reviewer's: the article is the writer's there, whichever way that is chosen.
     */
    function matched(block, tokens) {
      var out = Guides.syncArticlesInTokens(tokens).tokens;
      reviewsOf(app.activeDoc()).forEach(function (review) {
        var entry = review.held.filter(function (e) { return e.id === block.id; })[0];
        if (!entry || block.type === 'code') return;
        ReviewMarks.theirs(entry, block.activeVariant, tokens).forEach(function (isTheirs, i) {
          if (isTheirs && i && tokens[i - 1].kind === 'text') out[i - 1].value = tokens[i - 1].value;
        });
      });
      return out;
    }

    function read(text) {
      return CriticFile.read(text, Core);
    }

    /** The outline's notes the export wrote as comments, on the paragraphs of the draft `doc` just read from it. */
    function noted(doc, review) {
      if (review.notes.length) doc.meta.paragraphNotes = review.notes.map(function (n) { return { blockId: doc.blocks[n.block].id, lead: '', note: n.note }; });
    }

    /** A file's text read (`review`) and shown as the draft `doc`: its marks said, when it has any. `marked` is the same draft with them still marked. */
    function opened(doc, review, marked) {
      if (CriticFile.found(review)) tell(doc, review, ReviewMarks.claim(doc.blocks, marked.blocks, Core), marked.blocks, false);
    }

    /**
     * Asked before a piece of a paragraph is kept or gone by hand, `text` what the wording that shows is
     * then to be. null when it can't be: a piece of the reviewer's that would make something else of the
     * draft once it is saved; it then says so. Else what to call after it: the paragraph goes too, or is
     * its note's, where all that made it was the reviewer's.
     */
    function choosing(blockId, text) {
      var doc = app.activeDoc();
      var at = doc.blocks.findIndex(function (b) { return b.id === blockId; });
      var about = at === -1 ? [] : reviewsOf(doc);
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
      var review = CriticFile.read(text, Core, true);
      if (CriticFile.found(review)) {
        var before = JSON.parse(JSON.stringify(app.activeDoc().blocks));
        setTimeout(function () {
          var doc = app.activeDoc();
          if (!doc || JSON.stringify(doc.blocks) === JSON.stringify(before)) return;
          var marked = Core.parseWorkingMarkdown(review.marked).blocks;
          tell(doc, review, ReviewMarks.claimPasted(before, doc.blocks, marked, Core), marked, true);
        }, 0);
      }
      return review.text;
    }

    return { read: read, noted: noted, opened: opened, found: CriticFile.found, choosing: choosing, matched: matched, showLeft: showLeft, pasted: pasted, follow: follow };
  }

  root.WriteOnReviewUi = { install: install };
})(typeof globalThis !== 'undefined' ? globalThis : this);
