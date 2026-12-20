/*
 * Write_On Today's Ink
 * Which paragraphs were changed today, whenever and in whichever session (slice U3 of the UI
 * slices, issue #21). The start of today is taken from Time-Lapse's snapshots
 * (doc.meta.historySnapshots): today's "Start of day" snapshot, which the page records before the
 * first change of a new day, or else the last snapshot before local midnight. A paragraph that is
 * new since then, or whose shown text differs, is today's ink; a draft created today is all
 * today's ink; with no start of today, the paragraphs touched in this session stand in. Pure: the
 * time is passed in.
 */
(function (root) {
  'use strict';

  var START_LABEL = 'Start of day';
  var parsed = { json: null, blocks: null };

  /** Local midnight at the start of the day `now` falls in. */
  function dayStart(now) {
    var d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function isTodaysStart(s, start) {
    return s.label === START_LABEL && s.timestamp >= start;
  }

  /** The snapshot that holds the draft as it stood at `start`, or null. */
  function baseline(snapshots, start) {
    var list = snapshots || [];
    var found = null;
    for (var i = 0; i < list.length; i += 1) {
      if (isTodaysStart(list[i], start)) return list[i];
      if (list[i].timestamp < start) found = list[i];
    }
    return found;
  }

  /** True until today has a Start of day snapshot. */
  function needsStartOfDay(snapshots, start) {
    return !(snapshots || []).some(function (s) {
      return isTodaysStart(s, start);
    });
  }

  function shownText(block) {
    var variants = block.variants || [];
    return String(variants[block.activeVariant || 0] || '');
  }

  /** { [blockId]: true } for each block that is not in `before` or whose shown text differs. */
  function changedBlocks(blocks, before) {
    var was = {};
    before.forEach(function (b) {
      was[b.id] = shownText(b);
    });
    var out = {};
    blocks.forEach(function (b) {
      if (was[b.id] !== shownText(b)) out[b.id] = true;
    });
    return out;
  }

  /** Snapshots' reader, found when first needed: this module loads before snapshots.js in the page. */
  function snapshots() {
    return root.WriteOnSnapshots || require('./snapshots.js');
  }

  /** The snapshot's blocks (Snapshots.blocksOf), or null when they can't be read. The last one read is kept. */
  function blocksOf(snapshot) {
    if (parsed.json !== snapshot.blocksJson) {
      parsed = { json: snapshot.blocksJson, blocks: snapshots().blocksOf(snapshot) };
    }
    return parsed.blocks;
  }

  function allBlocks(blocks) {
    var out = {};
    blocks.forEach(function (b) {
      out[b.id] = true;
    });
    return out;
  }

  /**
   * Today's ink as { [blockId]: true }, given { blocks, createdAt, snapshots, sessionTouched, now }.
   */
  function todaysInk(input) {
    var start = dayStart(input.now);
    if (input.createdAt >= start) return allBlocks(input.blocks);
    var base = baseline(input.snapshots, start);
    var before = base && blocksOf(base);
    if (!before) return Object.assign({}, input.sessionTouched);
    return changedBlocks(input.blocks, before);
  }

  /** For each flag, null, or where it sits in its run of neighbours: { start, mid, end }. */
  function runs(flags) {
    return flags.map(function (on, i) {
      if (!on) return null;
      var prev = i > 0 && flags[i - 1];
      var next = i + 1 < flags.length && flags[i + 1];
      return { start: !prev, mid: prev && next, end: !next };
    });
  }

  var WriteOnTodaysInk = {
    START_LABEL: START_LABEL,
    dayStart: dayStart,
    baseline: baseline,
    needsStartOfDay: needsStartOfDay,
    changedBlocks: changedBlocks,
    todaysInk: todaysInk,
    runs: runs
  };

  root.WriteOnTodaysInk = WriteOnTodaysInk;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTodaysInk;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
