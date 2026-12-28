/*
 * Write_On Sync
 * Syncing drafts and their meta with the hosted app (docs/adr/0006, decision 3; slice W4b). The
 * page's own storage stays the first copy: a pass sends the drafts that changed here, fetches those
 * changed on other devices and sends the deletions made here. A draft changed in both places is
 * kept twice, as two drafts, never lost. The book maps the page's draft ids to the server's
 * { id, head } and the sum of what was last sent or fetched, one book per person; it holds nothing
 * secret. Pure: the page passes in the API client (WriteOnAccount.client), so Node runs it all.
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);
  var Days = root.WriteOnDays || (typeof require === 'function' ? require('./days.js') : null);

  var STORAGE_KEY = 'writeon_sync_v1';
  var DRAFTS = '/api/drafts';
  var TITLE_LIMIT = 1000;
  // This device's Time-Lapse and session counts stay on it (the server keeps its own history), and
  // so does which words this device's file holds (fileMark, src/file-status.js, ADR 0043).
  var LOCAL_ONLY = ['historySnapshots', 'sessionStats', 'fileMark'];
  // How long a draft the account had no room for is left before it is tried again unasked: room may
  // have been made on another device.
  var HELD_MS = 10 * 60 * 1000;
  var WAIT_S = 60; // where a 429 doesn't say how long
  var WAIT_MAX_S = 3600;

  /** What a draft sends: its title, its working Markdown (`text`) and its meta, less what stays here. */
  function body(doc, text) {
    var meta = {};
    var own = doc.meta || {};
    Object.keys(own).forEach(function (key) {
      if (LOCAL_ONLY.indexOf(key) === -1) meta[key] = own[key];
    });
    return { title: String(doc.title || '').slice(0, TITLE_LIMIT), text: text, meta: meta };
  }

  /** A draft's meta as the server has it, with what stays on this device as `own`, the draft's meta here, has it. */
  function metaHere(meta, own) {
    var out = Object.assign({}, meta);
    LOCAL_ONLY.forEach(function (key) {
      if (own && key in own) out[key] = own[key];
    });
    return out;
  }

  function hash(text, seed, factor) {
    var h = seed;
    for (var i = 0; i < text.length; i += 1) {
      h = Math.imul(h ^ text.charCodeAt(i), factor) >>> 0;
    }
    return h.toString(36);
  }

  /** A short fingerprint of what a draft sends, to tell whether it changed since. */
  function sum(sent) {
    var text = JSON.stringify(sent);
    return text.length.toString(36) + '.' + hash(text, 2166136261, 16777619) + '.' + hash(text, 5381, 33);
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /** Every person's book, from storage; anything unreadable is an empty shelf. */
  function readBooks(raw) {
    try {
      var parsed = JSON.parse(raw);
      return isObject(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  /** One person's book ({ map, gone }), made when it's missing or damaged. */
  function book(books, userId) {
    var b = books[userId];
    if (!isObject(b) || !isObject(b.map) || !Array.isArray(b.gone)) {
      b = { map: {}, gone: [] };
      books[userId] = b;
    }
    return b;
  }

  /** A draft deleted for good here by `userId`: the copy in that account, if it has one, is to be deleted too. No other account's is (ADR 0086). */
  function forget(books, localId, userId) {
    var b = book(books, userId);
    var entry = b.map[localId];
    if (!entry) return false;
    delete b.map[localId];
    b.gone.push(entry.id);
    return true;
  }

  /** What another window forgot (`stored`, the books it left in storage) while this one's pass had its own in hand. */
  function takeForgotten(books, stored) {
    Object.keys(books).forEach(function (userId) {
      var b = book(books, userId);
      book(stored, userId).gone.forEach(function (serverId) {
        var localId = Object.keys(b.map).filter(function (id) { return b.map[id].id === serverId; })[0];
        if (!localId) return;
        delete b.map[localId];
        b.gone.push(serverId);
      });
    });
  }

  /** Is the server's draft known to this book, as a draft here or one on its way out? */
  function mapped(b, serverId) {
    if (b.gone.indexOf(serverId) !== -1) return true;
    return Object.keys(b.map).some(function (localId) { return b.map[localId].id === serverId; });
  }

  /** A call's answer that ends the pass: the server can't be reached, or the session has ended. */
  var halt = Account.halt;

  /** Run `step` on each item in turn, stopping at the first that resolves to a reason to stop. */
  function each(items, step) {
    return items.reduce(function (chain, item) {
      return chain.then(function (stop) { return stop || step(item); });
    }, Promise.resolve(null));
  }

  function draftRoute(id) {
    return DRAFTS + '/draft?id=' + encodeURIComponent(id);
  }

  /**
   * What the server's limits on a writer (ADR 0085) ask of the passes to come, kept in memory only:
   * `refused` holds the drafts the account had no room for ({ sum, at } by the page's id), `until`
   * when saves may be sent again.
   */
  function limits() {
    return { refused: {}, until: 0 };
  }

  /** Something was deleted on the server, so there may be room now. */
  function release(kept) {
    kept.refused = {};
  }

  function waitMs(retryAfter) {
    var seconds = /^\d+$/.test(String(retryAfter)) ? Number(retryAfter) : WAIT_S;
    return Math.min(Math.max(seconds, 1), WAIT_MAX_S) * 1000;
  }

  /**
   * Whether a draft may be saved now; where not, the run says why. None once a save in this pass found
   * no room, none before a 429's wait is over, and not the same words the account just had no room for.
   */
  function maySave(run, item) {
    if (run.limits.until > run.now) {
      run.busy = true;
      return false;
    }
    var held = run.limits.refused[item.id];
    if (!run.noRoom && !(held && held.sum === item.sum && run.now - held.at < HELD_MS)) return true;
    run.full += 1;
    return false;
  }

  /** A save the server didn't take: what the run says of it, and whether the pass ends. */
  function refused(run, item, r) {
    if (r.status === 429) {
      run.limits.until = run.now + waitMs(r.retryAfter);
      run.busy = true;
    } else if (r.status === 507) {
      run.limits.refused[item.id] = { sum: item.sum, at: run.now };
      run.noRoom = true;
      run.full += 1;
    } else if (!halt(r)) {
      run.failed += 1;
    }
    return halt(r);
  }

  function sendDeletion(api, b, run) {
    return function (id) {
      return api.del(draftRoute(id)).then(function (r) {
        if (r.status === 200 || r.status === 404) {
          b.gone.splice(b.gone.indexOf(id), 1);
          release(run.limits);
        }
        return halt(r);
      });
    };
  }

  function create(api, b, item, run) {
    if (!maySave(run, item)) return Promise.resolve(null);
    return api.post(DRAFTS, item.body).then(function (r) {
      if (r.status !== 201 || !r.json || !r.json.draft) return refused(run, item, r);
      b.map[item.id] = { id: r.json.draft.id, head: r.json.draft.head, sum: item.sum };
      run.saved += 1;
      return null;
    });
  }

  /** Fetch the server's draft and note what to do with it (`kind` of the draft). */
  function fetchDraft(api, serverId, run, kind) {
    return api.get(draftRoute(serverId)).then(function (r) {
      if (r.status === 200 && r.json && r.json.draft) {
        run.changes.push(kind(r.json.draft));
      } else if (!halt(r)) {
        run.failed += 1;
        run.unread = true;
      }
      return halt(r);
    });
  }

  function towards(item, sameAsSent) {
    return function (draft) {
      return { type: sameAsSent ? 'update' : 'conflict', localId: item.id, sum: item.sum, draft: draft };
    };
  }

  function save(api, b, item, entry, run) {
    if (!maySave(run, item)) return Promise.resolve(null);
    var request = Object.assign({ id: entry.id, base: entry.head }, item.body);
    return api.post(DRAFTS, request).then(function (r) {
      if (r.status === 200 && r.json && r.json.draft) {
        entry.head = r.json.draft.head;
        entry.sum = item.sum;
        run.saved += 1;
        return null;
      }
      if (r.status === 409) return fetchDraft(api, entry.id, run, towards(item, false));
      if (r.status === 404) {
        delete b.map[item.id];
        return create(api, b, item, run);
      }
      return refused(run, item, r);
    });
  }

  /** One draft here against the server's list (`heads`: server id to its current version). */
  function syncOne(api, b, heads, item, run) {
    var entry = b.map[item.id];
    if (!entry) return item.skip ? Promise.resolve(null) : create(api, b, item, run);
    if (!Object.prototype.hasOwnProperty.call(heads, entry.id)) {
      delete b.map[item.id];
      release(run.limits);
      // In Recently deleted here and gone for good on another device: it goes here too (WH17).
      if (item.body.meta.deletedAt) {
        run.changes.push({ type: 'drop', localId: item.id });
        return Promise.resolve(null);
      }
      // Deleted on another device: this copy is kept, as a new draft.
      return create(api, b, item, run);
    }
    if (heads[entry.id] !== entry.head) return fetchDraft(api, entry.id, run, towards(item, item.sum === entry.sum));
    if (item.sum === entry.sum) return Promise.resolve(null);
    return save(api, b, item, entry, run);
  }

  function added(draft) {
    return { type: 'add', draft: draft };
  }

  function syncDrafts(api, b, items, run) {
    return api.get(DRAFTS).then(function (list) {
      if (halt(list)) return halt(list);
      if (list.status !== 200 || !list.json || !Array.isArray(list.json.drafts)) return 'failed';
      var heads = {};
      list.json.drafts.forEach(function (d) { heads[d.id] = d.head; });
      var fresh = list.json.drafts.filter(function (d) { return !mapped(b, d.id); });
      return each(items, function (item) { return syncOne(api, b, heads, item, run); }).then(function (stop) {
        return stop || each(fresh, function (d) { return fetchDraft(api, d.id, run, added); });
      });
    });
  }

  /**
   * One pass. `items` are the drafts here: { id, body, sum, skip } (skip: an untouched Welcome,
   * not worth sending). Saves and deletions update the book as they land; what came from other
   * devices is in `changes`, for `apply`. Resolves to { status, changes, saved, failed, full, busy },
   * status 'ok', 'offline', 'signedOut' or 'failed'; `full` counts the drafts the account had no room
   * for, `busy` says saves are waiting out a 429, and `unread` that a draft of the account's couldn't be fetched. `kept` is `limits()`, the same one from pass to
   * pass, and `now` the time (ms).
   */
  function pass(api, b, items, kept, now) {
    var run = { status: 'ok', changes: [], saved: 0, failed: 0, full: 0, busy: false, limits: kept || limits(), now: now || 0 };
    return each(b.gone.slice(), sendDeletion(api, b, run))
      .then(function (stop) { return stop || syncDrafts(api, b, items, run); })
      .then(function (stop) {
        run.status = stop || 'ok';
        return run;
      });
  }

  function indexOfDoc(docs, id) {
    for (var i = 0; i < docs.length; i += 1) {
      if (docs[i].id === id) return i;
    }
    return -1;
  }

  function track(b, doc, draft, helpers) {
    b.map[doc.id] = { id: draft.id, head: draft.head, sum: helpers.sumOf(doc) };
  }

  /** Both kept: the server's version as a draft of its own beside this one, which is sent as new. */
  function keepBoth(b, out, change, helpers) {
    var at = indexOfDoc(out.docs, change.localId);
    var entry = b.map[change.localId];
    if (entry && entry.id === change.draft.id) delete b.map[change.localId];
    var copy = helpers.make(change.draft, null);
    out.docs.splice(at === -1 ? out.docs.length : at + 1, 0, copy);
    track(b, copy, change.draft, helpers);
    out.touched.push(copy.id);
    out.kept.push(copy.title);
  }

  function update(b, out, change, helpers) {
    var at = indexOfDoc(out.docs, change.localId);
    if (at === -1 || helpers.sumOf(out.docs[at]) !== change.sum) return keepBoth(b, out, change, helpers);
    var doc = helpers.make(change.draft, out.docs[at]);
    out.docs[at] = doc;
    track(b, doc, change.draft, helpers);
    out.touched.push(doc.id);
  }

  function add(b, out, change, helpers) {
    if (mapped(b, change.draft.id)) return;
    var doc = helpers.make(change.draft, null);
    out.docs.push(doc);
    track(b, doc, change.draft, helpers);
    out.touched.push(doc.id);
  }

  /** Gone for good on another device while in Recently deleted here (WH17). */
  function drop(b, out, change) {
    var at = indexOfDoc(out.docs, change.localId);
    if (at === -1) return;
    out.docs.splice(at, 1);
    out.dropped.push(change.localId);
  }

  var APPLY = { add: add, update: update, conflict: keepBoth, drop: drop };

  /**
   * What a pass fetched, applied to the drafts here (a new array; the page swaps it in).
   * `helpers.make(draft, old)` makes the page's draft from the server's (`old` itself, brought up
   * to date, where there is one); `helpers.sumOf(doc)` is the sum of what a draft would send.
   * A draft edited here since the pass began is never overwritten: both are kept. A draft deleted
   * here meanwhile is not brought back. Gives { docs, touched (ids), kept (titles kept twice),
   * dropped (ids gone for good elsewhere while in Recently deleted here) }.
   */
  function apply(b, docs, changes, helpers) {
    var out = { docs: docs.slice(), touched: [], kept: [], dropped: [] };
    changes.forEach(function (change) {
      if (change.draft && b.gone.indexOf(change.draft.id) !== -1) return;
      APPLY[change.type](b, out, change, helpers);
    });
    return out;
  }

  /** Is anything here still to reach the server: a draft never sent or changed since, or a deletion? */
  function waiting(b, items) {
    if (!b) return false;
    if (b.gone.length) return true;
    return items.some(function (item) {
      var entry = b.map[item.id];
      return !item.skip && (!entry || entry.sum !== item.sum);
    });
  }

  var MESSAGES = {
    offline: 'Offline. Changes are saved here and will sync when you’re back.',
    failed: 'Syncing didn’t work this time; your drafts are safe on this device and it will try again.',
    signedOut: 'You’ve been signed out, so your drafts stay on this device. Sign in again to sync them.',
    busy: 'The server is getting saves too quickly. Your writing is safe on this device and will be sent again by itself shortly.'
  };

  /**
   * When the drafts last synced, beside the person's name in the account (DR3): "synced at 09:05".
   * The clock alone, not "5 minutes ago": the line is written once, as the pass ends, and never
   * said again, so the time it names must not go stale (ADR 0042).
   */
  function syncedAt(at) {
    return 'synced at ' + Days.clock(at);
  }

  function fullWords(n) {
    var one = n === 1;
    return 'Your account on the server is full, so ' + n + (one ? ' draft' : ' drafts') + ' couldn’t be saved there. Nothing is lost: ' +
      (one ? 'it’s' : 'they’re') + ' on this device. Deleting drafts or old history in your account makes room.';
  }

  function failedWords(n) {
    return n + (n === 1 ? ' couldn’t be saved to the server; it stays on this device.' : ' couldn’t be saved to the server; they stay on this device.');
  }

  /** What the account says under the name after a pass: nothing when all went well. */
  function message(run) {
    if (run.status !== 'ok') return MESSAGES[run.status];
    var said = [];
    if (run.full > 0) said.push(fullWords(run.full));
    if (run.busy) said.push(MESSAGES.busy);
    if (run.failed > 0) said.push(failedWords(run.failed));
    return said.join(' ');
  }

  var WriteOnSync = {
    STORAGE_KEY: STORAGE_KEY,
    body: body,
    metaHere: metaHere,
    sum: sum,
    readBooks: readBooks,
    book: book,
    forget: forget,
    takeForgotten: takeForgotten,
    mapped: mapped,
    HELD_MS: HELD_MS,
    limits: limits,
    release: release,
    pass: pass,
    apply: apply,
    waiting: waiting,
    message: message,
    syncedAt: syncedAt
  };

  root.WriteOnSync = WriteOnSync;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSync;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
