/*
 * Write_On: arriving by a link (slices T1 and T4 of stream #309; docs/adr/0072). Another page may
 * open Write_On at `#session=90&theme=tock&back=<its https address>` and may add `draft=<id>`: a
 * sprint of that length offered, that draft opened, a theme for this visit only and one link back.
 * They are in the fragment, written as a query is, so that none of them is in the request for the
 * page: no server sees a draft's id or where the writer came from. The address is data from
 * outside, so everything read from it is checked here: parse() gives back only members that
 * passed, and strip() takes ours out of the address once read, from the fragment and from a query
 * (where they are no longer read: a stale link is tidied and does nothing). The rest of a fragment
 * is not ours: an invitation's `invite=<token>` is left for src/account.js. Nothing is stored and
 * nothing is sent because of a link. Pure: the address and the place are passed in.
 */
(function (root) {
  'use strict';

  var Sprints = root.WriteOnSprints || (typeof require === 'function' ? require('./sprints.js') : null);

  var KEYS = ['session', 'draft', 'theme', 'back'];
  /**
   * The theme ids a link may ask for, for the visit only. A theme not named here is never shown by a link.
   * `tock` is the check-in's look and `fizzy` a Fizzy board's (ADR 0073): light or dark by the device, never stored.
   */
  var THEMES = ['tock', 'fizzy'];
  var MAX_FRAGMENT = 4096;
  var MAX_BACK = 2048;
  var WHOLE = /^[1-9]\d{0,2}$/;
  var DRAFT_ID = /^[A-Za-z0-9_-]{1,64}$/; // this device's ids (src/core.js) and the server's (server/lib/drafts.js)
  var HTTPS = /^https:\/\/[^\s\\]+$/i;

  var OFFER = { name: 'A sprint, ready to start', start: 'Start', close: 'Not now', back: 'Where you came from' };
  var LINK = {
    label: 'Copy link',
    account: 'Link copied: it opens this draft wherever you are signed in.',
    here: 'Link copied: it opens this draft in this browser only.',
    file: 'Link copied: it opens this draft from this file, in this browser only.'
  };

  var ABSENT = 'That link names a draft that isn’t in this browser.';
  /** What is said of a link whose draft is not opened, by why: `kind` is one of these. */
  var MISSING = {
    here: ABSENT,
    signedOut: ABSENT + ' Sign in to look for it in your account.',
    account: ABSENT + ' Your account has no draft by that link either.',
    offline: ABSENT + ' Your account could not be reached: follow the link again when you are online.',
    deleted: 'That link’s draft is in Recently deleted. Restore it there to open it.'
  };
  /** A draft the sync brought after the writer had started on another: offered, never opened over them. */
  var ARRIVED = { note: 'The draft your link names has arrived from your account.', open: 'Open it' };

  /**
   * Why a link's draft is not here: `deleted` says it is, in Recently deleted; `hosted` and `user`, this
   * page's account; `run`, what the sync just did (null where it did not run).
   */
  function missing(state) {
    if (state.deleted) return MISSING.deleted;
    if (!state.hosted) return MISSING.here;
    if (!state.user) return MISSING.signedOut;
    return state.run && state.run.status === 'ok' ? MISSING.account : MISSING.offline;
  }

  function decoded(text) {
    try {
      return decodeURIComponent(text.replace(/\+/g, ' '));
    } catch (_) {
      return null;
    }
  }

  /** A fragment's or a query's parameters as written: [{ raw, key, value }], key and value decoded once (null when they cannot be). */
  function pairs(part) {
    var text = typeof part === 'string' ? part.replace(/^[#?]/, '') : '';
    return text.split('&').filter(Boolean).map(function (raw) {
      var cut = raw.indexOf('=');
      return { raw: raw, key: decoded(cut === -1 ? raw : raw.slice(0, cut)), value: cut === -1 ? null : decoded(raw.slice(cut + 1)) };
    });
  }

  function ours(pair) {
    return KEYS.indexOf(pair.key) !== -1;
  }

  /** Each of our keys given exactly once, with its value; a key given twice is not believed. */
  function given(fragment) {
    var out = {};
    var seen = {};
    pairs(fragment).filter(ours).forEach(function (pair) {
      if (seen[pair.key]) delete out[pair.key];
      else if (typeof pair.value === 'string') out[pair.key] = pair.value;
      seen[pair.key] = true;
    });
    return out;
  }

  function sessionOf(value) {
    var n = WHOLE.test(value) ? Number(value) : 0;
    return Sprints.LENGTHS.indexOf(n) === -1 ? undefined : n;
  }

  function draftOf(value) {
    return DRAFT_ID.test(value) ? value : undefined;
  }

  function themeOf(value, themes) {
    return themes.indexOf(value) === -1 ? undefined : value;
  }

  function urlOf(text) {
    try {
      return new URL(text);
    } catch (_) {
      return null;
    }
  }

  /** An https address elsewhere, with no name or password in it: { href, host }, the host as it is sent. */
  function backOf(value, origin) {
    var url = value.length <= MAX_BACK && HTTPS.test(value) ? urlOf(value) : null;
    if (!url || url.protocol !== 'https:' || url.username || url.password) return undefined;
    return url.origin === origin ? undefined : { href: url.href, host: url.host };
  }

  /**
   * What a link's fragment asked for: { session, draft, theme, back }, each checked, or absent.
   * `here` is { origin, themes }: this page's origin (a way back to itself is none) and the themes
   * a link may ask for (THEMES unless given).
   */
  function parse(fragment, here) {
    var place = here || {};
    var out = {};
    if (typeof fragment !== 'string' || fragment.length > MAX_FRAGMENT) return out;
    var asked = given(fragment);
    var checks = {
      session: sessionOf,
      draft: draftOf,
      theme: function (value) { return themeOf(value, place.themes || THEMES); },
      back: function (value) { return backOf(value, place.origin); }
    };
    Object.keys(asked).forEach(function (key) {
      var value = checks[key](asked[key]);
      if (value !== undefined) out[key] = value;
    });
    return out;
  }

  /** Whether a fragment (or a query) holds any parameter of ours, believed or not. */
  function carries(part) {
    return pairs(part).some(ours);
  }

  /** A fragment or a query without ours, the rest as it was written and behind its own mark: '', '#invite=abc' or '?a=1&b=2'. */
  function strip(part) {
    var mark = /^#/.test(part) ? '#' : '?';
    var kept = pairs(part).filter(function (pair) { return !ours(pair); }).map(function (pair) { return pair.raw; });
    return kept.length ? mark + kept.join('&') : '';
  }

  /**
   * The address to show once a link is read: the path, and the query and the fragment each without
   * ours; null when neither held any of ours, and then the address is left alone.
   */
  function address(loc) {
    if (!carries(loc.search) && !carries(loc.hash)) return null;
    return loc.pathname + strip(loc.search) + strip(loc.hash);
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object';
  }

  /** In one person's sync book ({ map: { localId: { id } } }, src/sync.js): this device's id for the account's. */
  function localIdIn(book, id) {
    var map = isObject(book) && isObject(book.map) ? book.map : {};
    return Object.keys(map).filter(function (localId) { return isObject(map[localId]) && map[localId].id === id; })[0] || null;
  }

  /**
   * The draft among `docs` a link's id names: by this device's id, or by the id the account knows
   * it by (every sync book kept here). Its id here, or null.
   */
  function draftIn(docs, id, books) {
    var here = docs.map(function (d) { return d.id; });
    if (here.indexOf(id) !== -1) return id;
    var shelves = isObject(books) ? books : {};
    var found = Object.keys(shelves).map(function (user) { return localIdIn(shelves[user], id); })
      .filter(function (localId) { return localId !== null && here.indexOf(localId) !== -1; });
    return found[0] || null;
  }

  /** The id the account knows this device's draft by, from any sync book kept here; null before its first sync. */
  function syncedId(books, localId) {
    var shelves = isObject(books) ? books : {};
    var ids = Object.keys(shelves).map(function (user) {
      var map = isObject(shelves[user]) && isObject(shelves[user].map) ? shelves[user].map : {};
      return Object.prototype.hasOwnProperty.call(map, localId) && isObject(map[localId]) ? map[localId].id : null;
    }).filter(function (id) { return typeof id === 'string'; });
    return ids[0] || null;
  }

  var LINKS = {
    'https:': function (loc) { return loc.origin + loc.pathname; },
    'http:': function (loc) { return loc.origin + loc.pathname; },
    'file:': function (loc) { return 'file://' + loc.pathname; }
  };

  /**
   * A draft's link from this page ({ protocol, origin, pathname }) and what it is worth: { href,
   * note }. `draft` is { id, synced, desktop }: the id the account knows it by once synced, which
   * every device signed in can open; else this device's. null where a link would open nothing:
   * the desktop app, which has no address.
   */
  function linkTo(loc, draft) {
    var page = LINKS[loc.protocol];
    var id = draft.synced || draft.id;
    if (!page || draft.desktop || !DRAFT_ID.test(id)) return null;
    var note = loc.protocol === 'file:' ? LINK.file : draft.synced ? LINK.account : LINK.here;
    return { href: page(loc) + '#draft=' + id, note: note };
  }

  function offerLine(minutes) {
    return minutes + ' minutes';
  }

  function backLabel(back) {
    return 'Back to ' + back.host;
  }

  function themeNote(name) {
    return 'This visit is shown in “' + name + '”, as the link that opened it asked. Your own theme is the one chosen here; choosing a theme ends the visit’s.';
  }

  /** Under "Sprint timer" in Settings, while the visit has it on and the writer's own is off. */
  var SPRINTS_NOTE = 'On for this visit, as the link that opened it asked. Your own choice is this switch; using it ends the visit’s.';

  var WriteOnArrival = {
    KEYS: KEYS,
    THEMES: THEMES,
    MAX_FRAGMENT: MAX_FRAGMENT,
    MAX_BACK: MAX_BACK,
    OFFER: OFFER,
    LINK: LINK,
    parse: parse,
    carries: carries,
    strip: strip,
    address: address,
    draftIn: draftIn,
    syncedId: syncedId,
    linkTo: linkTo,
    MISSING: MISSING,
    ARRIVED: ARRIVED,
    missing: missing,
    offerLine: offerLine,
    backLabel: backLabel,
    themeNote: themeNote,
    SPRINTS_NOTE: SPRINTS_NOTE
  };

  root.WriteOnArrival = WriteOnArrival;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnArrival;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
