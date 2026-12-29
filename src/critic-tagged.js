/*
 * A tagged CriticMarkup file read, and proved (stream #259, slice K8; docs/adr/0092). The writer's own
 * pieces are put back (src/critic-own.js) and the rest is read for a reviewer's marks (src/critic-read.js). The
 * reading is used only where, with all of the reviewer's refused, it is the draft the file was made from: its
 * last tag says which that was. Anything else, a piece restored wrongly or not at all, words live twice or
 * gone, a table changed by hand, gives another draft, and then nothing of this reading is used. Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var Marks = root.WriteOnReviewMarks || require('./review-marks.js');
  var Own = root.WriteOnCriticOwn || require('./critic-own.js');
  var Read = root.WriteOnCriticRead || require('./critic-read.js');

  var NOTES = /\uE012[^\uE012]*\uE012/g; // a note made for the reviewer, with the marks round it

  /** How often a tag's own first letters are in a text, whole or not, as a comment or as typed: one more than the writer's draft has is a tag no one read. */
  function tagsIn(text) { return text.split('wo:').length; }

  /**
   * The working .md that Refuse all leaves of a reading, the notes made for the reviewer and the marks left as they were
   * typed out of it; null when a change would be left for the writer to do by hand.
   */
  function refused(review, Core) {
    var marked = Core.readBlocks(review.marked.replace(NOTES, ''));
    var blocks = Core.readBlocks(Marks.strip(review.marked.replace(NOTES, '')));
    var held = Marks.claim(blocks, marked, Core);
    if (Marks.count(held) !== review.changes) return null;
    var left = Marks.settleSafely(blocks, held, false, Core);
    if (left.count !== review.changes) return null;
    var text = Core.writeBlocks(left.blocks);
    return review.plain ? CriticMarks.refusedIn(text) : text;
  }

  /**
   * A tagged file read: { review, blocks, noted, count }, `count` how many tags were read, `blocks` the writer's draft as it is with everything of the reviewer's refused; or null
   * where that isn't the draft it was made from, to the letter. `review.notes` are those of the outline, { block, note }
   * each, `block` which of the draft's blocks it is on.
   */
  function read(given, Core) {
    var own = Own.restore(given, Core);
    if (!own) return null;
    var review = Read.read(own.text, Core);
    var writers = refused(review, Core);
    if (writers === null || tagsIn(review.text) !== tagsIn(writers) || Own.printOf(writers, own.notes, Core) !== own.print) return null;
    review.notes = Own.noted(Core.parseWorkingMarkdown(review.text).blocks, own.notes);
    var blocks = Core.readBlocks(writers);
    var noted = Own.noted(blocks, own.notes);
    blocks = Core.readBlocks(Own.tidy(writers));
    review.text = Own.tidy(review.text);
    review.marked = Own.tidy(review.marked);
    return { review: review, blocks: blocks, count: own.count, noted: noted.map(function (n) { return { blockId: blocks[n.block].id, note: n.note }; }) };
  }

  var WriteOnCriticTagged = { read: read };

  root.WriteOnCriticTagged = WriteOnCriticTagged;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticTagged;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
