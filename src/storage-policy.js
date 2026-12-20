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

  var WriteOnStoragePolicy = {
    parseDocsPayload: parseDocsPayload,
    newestEdit: newestEdit,
    chooseDocsPayload: chooseDocsPayload
  };

  root.WriteOnStoragePolicy = WriteOnStoragePolicy;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnStoragePolicy;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
