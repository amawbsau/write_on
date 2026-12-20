/*
 * Write_On Draft shelf
 * Leaving the Drafts list (writing help WH17, owner decisions of 14 December 2026). A draft is on
 * one of three shelves: Drafts, Finished or Recently deleted. Two fields in the draft's meta say
 * which, and travel with it (stored with the drafts, and synced with the account as meta):
 *   meta.finished:  true once marked as finished (absent otherwise)
 *   meta.deletedAt: when it was deleted, in ms since 1970 (absent otherwise); after 30 days it
 *                   is purged for good, with its snapshots and the account's copy
 * Deleted wins over finished, so a finished draft deleted and restored is finished again. Also the
 * placeholder title: an untitled draft stores an empty title and is called "Untitled draft".
 * Pure: src/app.js draws the shelves and does the storing.
 */
(function (root) {
  'use strict';

  var DAY = 24 * 60 * 60 * 1000;
  var KEEP_DAYS = 30;
  var UNTITLED = 'Untitled draft';
  var OLD_UNTITLED = 'Untitled Draft';
  var NO_TITLE = 'Untitled'; // what the working .md's parser calls a draft with no title (src/core.js)

  function metaOf(doc) {
    return (doc && doc.meta) || {};
  }

  function deletedAt(doc) {
    var at = metaOf(doc).deletedAt;
    return typeof at === 'number' && at > 0 ? at : 0;
  }

  /** 'drafts', 'finished' or 'deleted'. */
  function shelfOf(doc) {
    if (deletedAt(doc)) return 'deleted';
    return metaOf(doc).finished === true ? 'finished' : 'drafts';
  }

  /** The drafts on one shelf, in their order. */
  function on(docs, shelf) {
    return docs.filter(function (d) { return shelfOf(d) === shelf; });
  }

  /** Every draft not deleted (Drafts and Finished). */
  function live(docs) {
    return docs.filter(function (d) { return !deletedAt(d); });
  }

  function counts(docs) {
    var out = { drafts: 0, finished: 0, deleted: 0 };
    docs.forEach(function (d) { out[shelfOf(d)] += 1; });
    return out;
  }

  /** The last draft not deleted can't be deleted (the page always has one to show). */
  function canDelete(docs, id) {
    var mine = docs.filter(function (d) { return d.id === id; })[0];
    if (!mine || deletedAt(mine)) return false;
    return live(docs).length > 1;
  }

  function ownMeta(doc) {
    if (!doc.meta) doc.meta = {};
    return doc.meta;
  }

  function markDeleted(doc, now) {
    ownMeta(doc).deletedAt = now;
  }

  function restore(doc) {
    delete ownMeta(doc).deletedAt;
  }

  function markFinished(doc) {
    ownMeta(doc).finished = true;
  }

  function moveBack(doc) {
    delete ownMeta(doc).finished;
  }

  /** Deleted 30 days ago or more. */
  function expired(doc, now) {
    var at = deletedAt(doc);
    return Boolean(at) && now - at >= KEEP_DAYS * DAY;
  }

  /** { docs: those kept, gone: ids of those purged for good }. */
  function purge(docs, now) {
    var gone = [];
    var kept = docs.filter(function (d) {
      if (!expired(d, now)) return true;
      gone.push(d.id);
      return false;
    });
    return { docs: kept, gone: gone };
  }

  /** Whole days before a deleted draft goes for good, rounded up. */
  function daysLeft(doc, now) {
    var left = deletedAt(doc) + KEEP_DAYS * DAY - now;
    return left > 0 ? Math.ceil(left / DAY) : 0;
  }

  function goneIn(doc, now) {
    var n = daysLeft(doc, now);
    if (!n) return 'Gone for good today';
    return 'Gone for good in ' + n + (n === 1 ? ' day' : ' days');
  }

  /** The draft to show when `activeId` can't be: itself if not deleted, else the first on Drafts, else the first not deleted. */
  function fallback(docs, activeId) {
    var alive = live(docs);
    if (alive.some(function (d) { return d.id === activeId; })) return activeId;
    var first = on(docs, 'drafts')[0] || alive[0];
    return first ? first.id : null;
  }

  /** The two fields, as the draft keeps them (its metaFields: kept through Source, ADR 0035). */
  function metaFields(meta) {
    var m = meta || {};
    var out = {};
    if (m.finished === true) out.finished = true;
    if (typeof m.deletedAt === 'number') out.deletedAt = m.deletedAt;
    return out;
  }

  function isUntitled(title) {
    var t = String(title || '').trim();
    return !t || t === OLD_UNTITLED || t === NO_TITLE;
  }

  /** What the lists, the top bar and file names call a draft. */
  function title(t) {
    return isUntitled(t) ? UNTITLED : String(t).trim();
  }

  /** The tab's and the window's name: the draft's, then the app's (DR10, finding 10). */
  function windowTitle(t) {
    return title(t) + ' — Write_On';
  }

  /** A draft stored with the old literal title "Untitled Draft": an empty title (and heading) instead. True if changed. */
  function untitle(doc) {
    if (!doc || doc.title !== OLD_UNTITLED) return false;
    doc.title = '';
    var first = doc.blocks && doc.blocks[0];
    if (first && first.type === 'h1' && first.variants[first.activeVariant] === OLD_UNTITLED) {
      first.variants[first.activeVariant] = '';
    }
    return true;
  }

  var WriteOnDraftShelf = {
    KEEP_DAYS: KEEP_DAYS,
    UNTITLED: UNTITLED,
    shelfOf: shelfOf,
    on: on,
    live: live,
    counts: counts,
    canDelete: canDelete,
    markDeleted: markDeleted,
    restore: restore,
    markFinished: markFinished,
    moveBack: moveBack,
    expired: expired,
    purge: purge,
    daysLeft: daysLeft,
    goneIn: goneIn,
    fallback: fallback,
    metaFields: metaFields,
    isUntitled: isUntitled,
    title: title,
    windowTitle: windowTitle,
    untitle: untitle
  };

  root.WriteOnDraftShelf = WriteOnDraftShelf;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDraftShelf;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
