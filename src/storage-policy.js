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

  /** The drafts in a stored payload, each read once (Core.storedDraft), or null when it holds none. */
  function parseDocsPayload(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      return null;
    }
    if (!parsed || !Array.isArray(parsed.docs) || parsed.docs.length === 0) return null;
    return { activeDocId: parsed.activeDocId || parsed.docs[0].id, docs: parsed.docs.map(Core.storedDraft) };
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

  /**
   * Which stored copy to boot from: the local copy unless the recovery copy holds newer
   * edits, or is the only copy left. `source` is 'local', 'recovery' or 'none'.
   */
  function chooseDocsPayload(localRaw, recoveryRaw) {
    var local = parseDocsPayload(localRaw);
    var recovery = parseDocsPayload(recoveryRaw);
    if (recovery && (!local || newestEdit(recovery) > newestEdit(local))) {
      return { source: 'recovery', payload: recovery, raw: recoveryRaw };
    }
    if (local) return { source: 'local', payload: local, raw: localRaw };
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
   * keeps a file. `ways`: { untouched(doc), same(a, b), copyId() }. Gives { docs, kept (the ids kept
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
      out.docs.push(Object.assign({}, theirs, { id: ways.copyId(), filePath: null }));
      out.both.push(theirs.title || 'Untitled');
    });
    return out;
  }

  var WriteOnStoragePolicy = {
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
