'use strict';

// Drafts and their history (docs/adr/0006, decisions 5 and 6). Every save is a version, sealed
// at rest (encryption.js) and bound to its owner, draft and version; a save names the version it
// was based on, and one based on anything but the current version is a conflict, which changes
// nothing and tells the page what the current version is (W4 keeps both copies). Everything is
// kept unless the person sets a retention in days; then older versions go, never a draft's
// current one. Ids are the server's own random tokens; an id that isn't the person's is simply
// not found, whoever owns it. A save may carry the draft's own data, `meta` (the page's doc.meta:
// clear-writing switch, backed claims, images, a brief from before it was cut), sealed with its title and text in the same
// version; absent, it is {}, so older pages and versions stored before it read back unchanged.
// Its large pictures are stored once per draft, beside the versions that show them (pictures.js).
// What one person's drafts and history may take is capped (`storageMax`): a save past it is refused
// whole, with 507 storage_full, and deleting a draft or its history makes room. Nothing is ever
// deleted to make room for a save.
var tokens = require('./tokens.js');
var http = require('./http.js');
var encryption = require('./encryption.js');
var createDraftsDb = require('./drafts-db.js').createDraftsDb;
var pictures = require('./pictures.js');

var DAY_MS = 86400000;
var TITLE_MAX = 1000;
var MiB = 1024 * 1024;
var TEXT_MAX = 8 * MiB;
var META_MAX = 24 * MiB;
var RETENTION_MAX_DAYS = 36500;
// Versions stored whole may hold their pictures: a reseal holds only this many at a time.
var RESEAL_BATCH = 25;
var ID = /^[A-Za-z0-9_-]{1,64}$/;
var HttpError = http.HttpError;
// A save's fields: a new draft's, or with `id` and `base` a new version's; nothing else.
var BODIES = { save: { required: ['text'], optional: ['id', 'base', 'title', 'meta'] } };

function newId() {
  return tokens.randomToken(16);
}

function notFound() {
  return new HttpError(404, 'not_found');
}

/** An id as given, or a 404 when it can't be one. */
function checkId(id) {
  if (typeof id !== 'string' || !ID.test(id)) throw notFound();
  return id;
}

function tooLarge(value, max) {
  return Buffer.byteLength(value, 'utf8') > max;
}

/** The title, text and meta of a save, checked: its fields alone, text up to 8 MiB, meta up to 24 MiB as JSON. */
function contentOf(request) {
  http.fields(request, BODIES.save, 'bad_draft');
  var title = request.title === undefined ? '' : request.title;
  var meta = request.meta === undefined ? {} : request.meta;
  if (typeof title !== 'string' || title.length > TITLE_MAX || typeof request.text !== 'string' || !http.isObject(meta)) {
    throw new HttpError(400, 'bad_draft');
  }
  if (tooLarge(request.text, TEXT_MAX) || tooLarge(JSON.stringify(meta), META_MAX)) throw new HttpError(413, 'too_large');
  return { title: title, text: request.text, meta: meta };
}

/** A stored version's meta: {} for one saved before drafts carried it. */
function metaOf(content) {
  return content.meta || {};
}

function checkRetention(days) {
  if (days === null) return null;
  if (!Number.isInteger(days) || days < 1 || days > RETENTION_MAX_DAYS) throw new HttpError(400, 'bad_retention');
  return days;
}

function createDrafts(options) {
  var store = createDraftsDb(options.db);
  var sealer = encryption.createSealer(options.keys);
  var clock = options.clock || Date.now;
  var storageMax = options.storageMax || Infinity;
  var kept = pictures.createPictures(options);

  function context(userId, draftId, versionId) {
    return userId + '/' + draftId + '/' + versionId;
  }

  /** A version's title, text and meta, as they were saved. */
  function open(userId, draftId, versionId, sealed) {
    return JSON.parse(kept.unpack(userId, draftId, sealer.open(sealed, context(userId, draftId, versionId))));
  }

  function titleOf(userId, draft) {
    return JSON.parse(pictures.withoutPictures(sealer.open(draft.sealed, context(userId, draft.id, draft.head)))).title;
  }

  function ownDraft(userId, id) {
    var draft = store.draft(userId, checkId(id));
    if (!draft) throw notFound();
    return draft;
  }

  function addVersion(userId, draftId, id, parent, content, now) {
    var packed = kept.pack(userId, draftId, JSON.stringify(content));
    var sealed = sealer.seal(packed.stored, context(userId, draftId, id));
    store.insertVersion(userId, { id: id, draftId: draftId, parent: parent, now: now, chars: content.text.length, sealed: sealed });
    kept.link(id, packed.ids);
  }

  function prune(userId, now) {
    var days = store.retention(userId);
    return days === null ? 0 : store.prune(userId, now - days * DAY_MS);
  }

  function create(userId, content, now) {
    var draftId = newId();
    var head = newId();
    store.insertDraft(userId, { id: draftId, head: head, now: now });
    addVersion(userId, draftId, head, null, content, now);
    return { created: true, draft: store.draft(userId, draftId) };
  }

  function update(userId, request, content, now) {
    var draft = ownDraft(userId, request.id);
    if (typeof request.base !== 'string') throw new HttpError(400, 'base_required');
    if (request.base !== draft.head) return { conflict: true, draft: draft };
    var head = newId();
    addVersion(userId, draft.id, head, draft.head, content, now);
    store.setHead(userId, draft.id, head, now);
    return { created: false, draft: store.draft(userId, draft.id) };
  }

  /** Rewrites one stored version with its pictures kept once (`pack`), or whole: 1 when that changed it. */
  function repackVersion(v, pack) {
    var ctx = context(v.userId, v.draftId, v.id);
    var stored = sealer.open(v.sealed, ctx);
    if (pictures.isPacked(stored) === pack) return 0;
    var whole = kept.unpack(v.userId, v.draftId, stored);
    var next = pack ? kept.pack(v.userId, v.draftId, whole) : { stored: whole, ids: [] };
    if (next.stored === stored) return 0;
    store.reseal(v.id, sealer.seal(next.stored, ctx));
    kept.link(v.id, next.ids);
    return 1;
  }

  return {
    /** Saves a new draft ({ title, text, meta }) or a new version of one ({ id, base, title, text, meta }). */
    save: function (userId, request) {
      var content = contentOf(request);
      var now = clock();
      return store.transaction(function () {
        var result = request.id === undefined ? create(userId, content, now) : update(userId, request, content, now);
        prune(userId, now);
        // Thrown inside the transaction, so a save that doesn't fit leaves everything as it was.
        if (!result.conflict && store.used(userId) > storageMax) throw new HttpError(507, 'storage_full');
        return result;
      });
    },
    /** A person's drafts, newest first: id, title, current version and times, no text. */
    list: function (userId) {
      return store.heads(userId).map(function (d) {
        return { id: d.id, title: titleOf(userId, d), head: d.head, createdAt: d.createdAt, updatedAt: d.updatedAt };
      });
    },
    /** A draft with its current text and meta. */
    read: function (userId, id) {
      var draft = ownDraft(userId, id);
      var content = open(userId, draft.id, draft.head, store.version(userId, draft.id, draft.head).sealed);
      return { id: draft.id, title: content.title, text: content.text, meta: metaOf(content), head: draft.head, createdAt: draft.createdAt, updatedAt: draft.updatedAt };
    },
    /** A draft's versions, newest first, without their text. */
    versions: function (userId, id) {
      return store.versions(userId, ownDraft(userId, id).id);
    },
    /** One version with its text and meta. */
    version: function (userId, id, versionId) {
      var draft = ownDraft(userId, id);
      var version = store.version(userId, draft.id, checkId(versionId));
      if (!version) throw notFound();
      var content = open(userId, draft.id, version.id, version.sealed);
      return { id: version.id, draftId: draft.id, parent: version.parent, createdAt: version.createdAt, title: content.title, text: content.text, meta: metaOf(content) };
    },
    /** Deletes a draft and every version of it. */
    remove: function (userId, id) {
      store.deleteDraft(userId, ownDraft(userId, id).id);
      return { deleted: true };
    },
    /** Deletes one version; never the current one (restore another first). */
    removeVersion: function (userId, id, versionId) {
      var draft = ownDraft(userId, id);
      if (versionId === draft.head) throw new HttpError(409, 'current_version');
      if (!store.deleteVersion(userId, draft.id, checkId(versionId))) throw notFound();
      return { deleted: 1 };
    },
    /** Deletes every version of a draft but the current one. */
    clearHistory: function (userId, id) {
      return { deleted: store.clearHistory(userId, ownDraft(userId, id).id) };
    },
    retention: function (userId) {
      return { retentionDays: store.retention(userId) };
    },
    /** Sets how many days of history to keep (null: everything), pruning at once. */
    setRetention: function (userId, days) {
      var checked = checkRetention(days);
      store.transaction(function () {
        store.setRetention(userId, checked);
        prune(userId, clock());
      });
      return { retentionDays: checked };
    },
    /** How many bytes a person's drafts, their history and pictures take, as stored. */
    used: store.used,
    /** Maintenance (server/pictures.js): every version with its pictures kept once, or whole again; how many changed. */
    repack: function (pack) {
      var changed = 0;
      store.eachVersion(function (v) { changed += store.transaction(function () { return repackVersion(v, pack); }); });
      return changed;
    },
    /** Maintenance: the bytes `repack(false)` would add. */
    repeatedBytes: store.repeatedBytes,
    /** After a key rotation: reseals up to `limit` versions under the current key. */
    reseal: function (limit) {
      var rows = store.notUnder(sealer.current, limit || RESEAL_BATCH);
      store.transaction(function () {
        rows.forEach(function (v) {
          var ctx = context(v.userId, v.draftId, v.id);
          store.reseal(v.id, sealer.seal(sealer.open(v.sealed, ctx), ctx));
        });
      });
      return { resealed: rows.length, remaining: store.countNotUnder(sealer.current) };
    }
  };
}

module.exports = { createDrafts: createDrafts, BODIES: BODIES, RETENTION_MAX_DAYS: RETENTION_MAX_DAYS, BODY_MAX: TEXT_MAX + META_MAX + MiB };
