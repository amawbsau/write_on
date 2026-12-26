/*
 * Write_On Storage Policy
 * Pure decisions about stored drafts, kept apart from the browser storage itself so they
 * can be tested on their own. The app keeps two copies of the drafts: localStorage (the
 * primary copy) and IndexedDB (the recovery copy). At boot it starts from whichever copy
 * holds the newer edits (docs/adr/0002-boot-from-the-newer-stored-copy.md).
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function isWords(value) {
    return !value || typeof value === 'string';
  }

  /** Whether a stored draft can be opened: its paragraphs and Overflow cards are what the page takes them for. One that can't would stop the launch (ADR 0082). */
  function soundDraft(doc) {
    return isObject(doc) && isWords(doc.title) && Array.isArray(doc.blocks) &&
      doc.blocks.every(function (block) { return isObject(block) && Array.isArray(block.variants); }) &&
      (!doc.overflow || (Array.isArray(doc.overflow) && doc.overflow.every(isObject)));
  }

  /**
   * The drafts in a stored payload that can be opened, each read once (Core.storedDraft), or null when it
   * holds none. `lost` has those that can't: the value is set aside before it is written over (ADR 0082).
   */
  function parseDocsPayload(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      return null;
    }
    if (!parsed || !Array.isArray(parsed.docs)) return null;
    var docs = parsed.docs.filter(soundDraft);
    if (!docs.length) return null;
    return {
      activeDocId: parsed.activeDocId || docs[0].id,
      docs: docs.map(Core.storedDraft),
      lost: parsed.docs.filter(function (doc) { return !soundDraft(doc); })
    };
  }

  /** The time of the latest edit to any draft in a parsed payload (0 when none is dated). */
  function newestEdit(payload) {
    var newest = 0;
    var docs = payload && Array.isArray(payload.docs) ? payload.docs : [];
    docs.forEach(function (doc) {
      var at = doc ? Number(doc.updatedAt) : 0;
      if (at > newest) newest = at;
    });
    return newest;
  }

  /** Whether the recovery copy holds newer edits than the local one, or as new and every draft whole where that has lost one. */
  function isBetter(recovery, local) {
    var ahead = newestEdit(recovery) - newestEdit(local);
    return ahead > 0 || (ahead === 0 && local.lost.length > recovery.lost.length);
  }

  /** The recovery copy's drafts that the local copy has only damaged. */
  function heldBy(recovery, local) {
    return (recovery ? recovery.docs : []).filter(function (doc) {
      return local.lost.some(function (bad) { return isObject(bad) && bad.id === doc.id; });
    });
  }

  /**
   * Which stored copy to boot from: the local copy unless the recovery copy holds newer
   * edits, or is the only copy left. `source` is 'local', 'recovery' or 'none'; `back` has the
   * recovery copy's drafts that the local copy, though newer, holds only damaged.
   */
  function chooseDocsPayload(localRaw, recoveryRaw) {
    var local = parseDocsPayload(localRaw);
    var recovery = parseDocsPayload(recoveryRaw);
    if (recovery && (!local || isBetter(recovery, local))) {
      return { source: 'recovery', payload: recovery, raw: recoveryRaw };
    }
    if (local) return { source: 'local', payload: local, raw: localRaw, back: heldBy(recovery, local) };
    return { source: 'none', payload: null, raw: null };
  }

  /** Whether something is stored that isn't a payload of drafts: damaged, so not to be written over unasked. */
  function unreadable(raw) {
    if (raw === null || raw === undefined || raw === '') return false;
    try {
      return !Array.isArray(JSON.parse(raw).docs);
    } catch (_) {
      return true;
    }
  }

  /*
   * While the recovery copy can't be read (ADR 0080) the local copy is stored alone, each draft with
   * the updatedAt it had when the page opened, and a draft made since with none; editedAt moves on as
   * ever. So the next launch still finds the recovery copy the newer, and knows by a draft's
   * editedAt being after its updatedAt that it was written in meanwhile.
   */

  function dateOf(value) {
    var at = Number(value);
    return at > 0 ? at : 0;
  }

  /** When each draft was saved: { id: updatedAt }. */
  function savedDates(docs) {
    var dates = {};
    docs.forEach(function (doc) { dates[doc.id] = dateOf(doc.updatedAt); });
    return dates;
  }

  function holdDates(docs, dates) {
    docs.forEach(function (doc) {
      if (dates[doc.id]) doc.updatedAt = dates[doc.id];
      else delete doc.updatedAt;
    });
  }

  function writtenMeanwhile(doc) {
    return dateOf(doc.editedAt) > dateOf(doc.updatedAt);
  }

  /** Once the recovery copy is read, held drafts are dated by their last edit again. True if any was held. */
  function releaseDates(docs) {
    var held = docs.filter(writtenMeanwhile);
    held.forEach(function (doc) { doc.updatedAt = doc.editedAt; });
    return held.length > 0;
  }

  /**
   * The newer recovery copy's drafts (`stored`), with the drafts here (`docs`) that were written in
   * without having seen them. One in both stays under its id where it changed only here; where both
   * changed, the stored version follows it as a draft of its own, with no file, since one draft
   * keeps a file. `ways`: { untouched(doc), same(a, b), copyId(id) }. Gives { docs, kept (the ids kept
   * from here), both (the titles kept twice) }.
   */
  function joinDrafts(docs, stored, ways) {
    var written = docs.filter(function (doc) { return writtenMeanwhile(doc) && !ways.untouched(doc); });
    var out = { docs: [], kept: [], both: [] };
    function keep(doc) {
      out.docs.push(doc);
      out.kept.push(doc.id);
    }
    written.filter(function (doc) { return !stored.some(function (s) { return s.id === doc.id; }); }).forEach(keep);
    stored.forEach(function (theirs) {
      var ours = written.filter(function (doc) { return doc.id === theirs.id; })[0];
      if (!ours || ways.same(ours, theirs)) return void out.docs.push(theirs);
      keep(ours);
      if (dateOf(theirs.updatedAt) <= dateOf(ours.updatedAt)) return; // ours was written on from it
      out.docs.push(Object.assign({}, theirs, { id: ways.copyId(theirs.id), filePath: null }));
      out.both.push(theirs.title || 'Untitled');
    });
    return out;
  }

  var WriteOnStoragePolicy = {
    soundDraft: soundDraft,
    unreadable: unreadable,
    savedDates: savedDates,
    holdDates: holdDates,
    releaseDates: releaseDates,
    joinDrafts: joinDrafts,
    parseDocsPayload: parseDocsPayload,
    newestEdit: newestEdit,
    chooseDocsPayload: chooseDocsPayload
  };

  root.WriteOnStoragePolicy = WriteOnStoragePolicy;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStoragePolicy;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
