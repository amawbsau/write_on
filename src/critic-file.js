/*
 * A file, or pasted words, with CriticMarkup in it (stream #259, slices K7 and K8; docs/adr/0079, 0092).
 * An export with the writer's own pieces tagged is read by those where that is proved to give the writer's draft
 * (src/critic-tagged.js). Any other is read as a file with no tags is: every mark in it a reviewer's
 * (src/critic-read.js), the tags out of it where the file is then what it was before there were any.
 * And no change is passed over: the draft is written out again and compared with the file, letter for letter. Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var Own = root.WriteOnCriticOwn || require('./critic-own.js');
  var Read = root.WriteOnCriticRead || require('./critic-read.js');
  var Tagged = root.WriteOnCriticTagged || require('./critic-tagged.js');
  var Critic = root.WriteOnCritic || require('./critic-markup.js');

  var SHOWN = 30; // letters of the file shown where it first differs

  function plainly(text) {
    return text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  }

  /** The words of a file from a little before where it is first other than `was`; '' where only blank ones are there. */
  function firstChange(file, was) {
    var at = 0;
    while (file[at] === was[at]) at += 1;
    return file.slice(Math.max(0, at - SHOWN / 2), at + SHOWN / 2).replace(/\s+/g, ' ').trim();
  }

  /** Whether blocks can be pasted among a paragraph's words: the first and the last join those, and a ghosted one, or one with takes, can't. */
  function canJoin(blocks) {
    return [blocks[0], blocks[blocks.length - 1]].every(function (b) { return !b.ghosted && b.variants.length === 1; });
  }

  /**
   * A tagged file read by its tags, or null where that can't be shown to be right: the draft it gives must have as many
   * tags when exported as were read in it, or one was passed over. Pasted, it must be an export no one has touched.
   */
  function byTags(text, Core, pasted) {
    var writers = Tagged.read(text, Core);
    if (!writers) return null;
    var was = Critic.markdown({ blocks: writers.blocks }, Core, { paragraphNotes: writers.noted });
    var again = Own.restore(was, Core);
    if (!again || again.count !== writers.count) return null;
    var changed = plainly(text) !== plainly(was);
    if (pasted && (changed || writers.noted.length || !canJoin(writers.blocks))) return null;
    return Object.assign(writers.review, { own: 'told', changed: changed, first: changed ? firstChange(plainly(text), plainly(was)) : '' });
  }

  /**
   * A text with a reviewer's marks as the working .md has them, as src/critic-read.js gives it, and { own, changed, first, notes }: `own` is
   * 'told' where the writer's own takes and ghosts are the writer's again and no change, 'untold' where the file has tags but those are
   * among the changes, '' in a file with no tags; `changed`, whether a file read by its tags is other than it was exported,
   * and `first` the words where it first is; `notes`, the outline's, { block, note } each.
   */
  function read(text, Core, pasted) {
    var raw = String(text == null ? '' : text);
    if (!Own.isTagged(raw)) return Object.assign(Read.read(raw, Core), { own: '', changed: false, first: '', notes: [] });
    return byTags(raw, Core, pasted) || Object.assign(Read.read(Own.strip(raw, Core), Core, Own.isTag), { own: 'untold', changed: false, first: '', notes: [] });
  }

  /** Whether there is something to say of a reading: marks of a reviewer's, or any other change to a file of the writer's. */
  function found(review) {
    return Read.found(review) || review.own === 'untold' || review.changed === true;
  }

  var WriteOnCriticFile = { read: read, found: found };

  root.WriteOnCriticFile = WriteOnCriticFile;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticFile;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
