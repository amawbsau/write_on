'use strict';

// Readwise for a signed-in writer (docs/adr/0070, amending 0006): their access token kept here, and
// the server's own reads of their library with it. The page talks only to this origin; the server
// makes every call, to readwise.io alone: the upstream is the constant below, and nothing in a
// request names a host, a path or a header. Reads only: three GETs, nothing is written to Readwise.
//
// The token is sealed at rest (encryption.js) under WRITE_ON_AI_KEYS, as stored AI keys are, bound
// to its owner; it is never returned to anyone, never logged, deleted by Disconnect and with the
// person (db.js, ON DELETE CASCADE), and left out of the account export. Beside it the row keeps two
// counts (sources, highlights) so the page can say "Connected · N highlights in M sources" without
// a call to Readwise.
//
// The list of a writer's sources (titles of what they read) is theirs: it is kept in memory only,
// never in the database, for LIST_KEPT_MS after it was read, and dropped on Disconnect, on a new
// Connect and when the account is deleted. Readwise has no search by words and allows its list
// 20 requests a minute, so the list is read once, a page at a time, and searched here.
// A 429 is honoured: no call is made for that writer until its Retry-After has passed, and nothing
// is ever retried by the server itself.
var http = require('./http.js');
var encryption = require('./encryption.js');

var HttpError = http.HttpError;

var UPSTREAM = 'https://readwise.io';
var PATHS = { auth: '/api/v2/auth/', books: '/api/v2/books/', highlights: '/api/v2/export/' };
var TIMEOUT_MS = 20000;
// Connect waits on this one: the writer has just pressed the button.
var AUTH_TIMEOUT_MS = 10000;
var REPLY_LIMIT = 8 * 1024 * 1024;
var LIST_KEPT_MS = 10 * 60000;
var PAGE_SIZE = 1000;
// The list's pages read at most (20,000 sources; Readwise allows the list 20 requests a minute).
var LIST_PAGES = 20;
// The pages of one source's highlights read at most.
var HIGHLIGHT_PAGES = 5;
var MATCHES_SENT = 50;
var QUERY_MAX = 200;
var RETRY_DEFAULT = 60;
var RETRY_MAX = 3600;
var TOKEN = /^[\x21-\x7e]{8,200}$/;
var SOURCE_ID = /^[1-9]\d{0,14}$/;
var CATEGORIES = ['books', 'articles', 'tweets', 'supplementals', 'podcasts'];
var LOCATION_TYPES = ['page', 'location', 'order', 'offset', 'time_offset', 'none'];
var LIMITS = { field: 300, text: 8000, note: 2000, url: 2000 };
// A connect's one field; anything else is 400 bad_token, the route's own code.
var BODIES = { connect: { required: ['token'] } };

var SQL = {
  save: 'INSERT INTO readwise_tokens (user_id, saved_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET saved_at = excluded.saved_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body, sources = NULL, highlights = NULL',
  one: 'SELECT user_id, scheme, key_id, body FROM readwise_tokens WHERE user_id = ?',
  status: 'SELECT saved_at, sources, highlights FROM readwise_tokens WHERE user_id = ?',
  counted: 'UPDATE readwise_tokens SET sources = ?, highlights = ? WHERE user_id = ?',
  remove: 'DELETE FROM readwise_tokens WHERE user_id = ?'
};

/** A reply's body as text, refused once it passes `limit` bytes. */
async function readLimited(body, limit) {
  if (!body) return '';
  var reader = body.getReader();
  var chunks = [];
  var size = 0;
  for (;;) {
    var part = await reader.read();
    if (part.done) return Buffer.concat(chunks).toString('utf8');
    size += part.value.length;
    if (size > limit) {
      reader.cancel().catch(function () {});
      throw new HttpError(502, 'readwise_failed');
    }
    chunks.push(part.value);
  }
}

/**
 * One GET to Readwise with a writer's token, by Node's fetch (or `options.fetch`): { status, text,
 * retryAfter }. The address is UPSTREAM and a path of PATHS with the query this module built; a
 * redirect is an error, never followed.
 */
function createSender(options) {
  var opts = options || {};
  var doFetch = opts.fetch || globalThis.fetch;
  var replyLimit = opts.replyLimit || REPLY_LIMIT;

  return async function send(pathAndQuery, token, timeoutMs) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
      var res = await doFetch(UPSTREAM + pathAndQuery, {
        method: 'GET', headers: { accept: 'application/json', authorization: 'Token ' + token }, redirect: 'error', signal: controller.signal
      });
      return { status: res.status, text: await readLimited(res.body, replyLimit), retryAfter: res.headers.get('retry-after') };
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw controller.signal.aborted ? new HttpError(504, 'readwise_timeout') : new HttpError(502, 'readwise_unreachable');
    } finally {
      clearTimeout(timer);
    }
  };
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** A web address Readwise gave, kept only when it is one (http or https). */
function webAddress(value) {
  var url = text(value, LIMITS.url);
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? url : '';
}

function whole(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function oneOf(list, value, otherwise) {
  return list.indexOf(value) === -1 ? otherwise : value;
}

/** A source as the page is given it: nothing of Readwise's but these. */
function toSource(book, id) {
  return { id: id, title: text(book.title, LIMITS.field), author: text(book.author, LIMITS.field), category: oneOf(CATEGORIES, book.category, ''),
    highlights: whole(book.num_highlights), url: webAddress(book.source_url) };
}

/** A highlight as the page is given it; a location only when Readwise has a number for it. */
function toHighlight(h) {
  return { id: h.id, text: text(h.text, LIMITS.text), note: text(h.note, LIMITS.note), location: Number.isSafeInteger(h.location) ? h.location : null,
    locationType: oneOf(LOCATION_TYPES, h.location_type, 'none'), url: webAddress(h.readwise_url) };
}

function isHighlight(h) {
  return http.isObject(h) && Number.isSafeInteger(h.id) && h.is_deleted !== true && text(h.text, 1) !== '';
}

/** Letters as they are searched: lower case, accents off, so "frederic" finds Frédéric. */
function fold(words) {
  return String(words).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** The sources whose title and author hold every word of `query`, in Readwise's order: { sources, matched, total }. */
function search(sources, query) {
  var words = fold(text(query, QUERY_MAX)).split(/\s+/).filter(Boolean);
  var found = sources.filter(function (source) {
    var hay = fold(source.title + ' ' + source.author);
    return words.every(function (word) { return hay.indexOf(word) !== -1; });
  });
  return { sources: found.slice(0, MATCHES_SENT), matched: found.length, total: sources.length };
}

/** The seconds a 429 asks for, within reason; a minute when it doesn't say. */
function waitOf(retryAfter) {
  var seconds = /^\d{1,6}$/.test(String(retryAfter)) ? Number(retryAfter) : RETRY_DEFAULT;
  return Math.min(Math.max(seconds, 1), RETRY_MAX);
}

function parsed(reply) {
  var value;
  try { value = JSON.parse(reply.text); } catch (err) { value = null; }
  if (!http.isObject(value) || !Array.isArray(value.results)) throw new HttpError(502, 'readwise_failed');
  return value;
}

function createReadwise(options) {
  var db = options.db;
  var send = options.send;
  var log = options.log;
  var clock = options.clock || Date.now;
  var sealed = encryption.sealedTable({
    db: db, sealer: encryption.createSealer(options.keys), table: 'readwise_tokens', keyColumns: ['user_id'],
    context: function (row) { return 'readwise-token/' + row.user_id; }
  });
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });
  // Per writer, in memory only: the list kept for a while, a read of it under way, when Readwise
  // may be asked again after a 429, and a count that changes when the connection does.
  var lists = new Map();
  var reading = new Map();
  var busyUntil = new Map();
  var turns = new Map();

  function forget(userId) {
    lists.delete(userId);
    reading.delete(userId);
    busyUntil.delete(userId);
    turns.set(userId, (turns.get(userId) || 0) + 1);
  }

  function dropOldLists(now) {
    lists.forEach(function (kept, userId) { if (now - kept.at >= LIST_KEPT_MS) lists.delete(userId); });
  }

  function token(userId) {
    var row = q.one.get(userId);
    if (!row) throw new HttpError(409, 'not_connected');
    return sealed.open(row);
  }

  function refuseWhileBusy(userId) {
    var left = (busyUntil.get(userId) || 0) - clock();
    if (left > 0) throw new HttpError(503, 'readwise_busy', Math.ceil(left / 1000));
  }

  /** One call with a token, its outcome logged by name and status alone; anything but a 2xx is an error of ours. */
  async function ask(userId, call, pathAndQuery, withToken, timeoutMs, refusedStatus) {
    refuseWhileBusy(userId);
    var reply;
    try {
      reply = await send(pathAndQuery, withToken, timeoutMs);
    } catch (err) {
      log.info('readwise failed', { userId: userId, call: call, error: err.code });
      throw err;
    }
    log.info('readwise read', { userId: userId, call: call, status: reply.status });
    if (reply.status === 429) {
      var wait = waitOf(reply.retryAfter);
      busyUntil.set(userId, clock() + wait * 1000);
      throw new HttpError(503, 'readwise_busy', wait);
    }
    if (reply.status === 401 || reply.status === 403) throw new HttpError(refusedStatus, 'readwise_refused');
    if (reply.status < 200 || reply.status > 299) throw new HttpError(502, 'readwise_failed');
    return reply;
  }

  async function readList(userId) {
    var turn = turns.get(userId) || 0;
    var withToken = token(userId);
    var sources = [];
    for (var page = 1; page <= LIST_PAGES; page += 1) {
      var body = parsed(await ask(userId, 'sources', PATHS.books + '?page_size=' + PAGE_SIZE + '&page=' + page, withToken, TIMEOUT_MS, 409));
      body.results.forEach(function (book) {
        if (http.isObject(book) && Number.isSafeInteger(book.id) && whole(book.num_highlights) > 0) sources.push(toSource(book, book.id));
      });
      if (!body.next) break;
    }
    // A Disconnect (or another Connect) while this was being read: the list is not kept.
    if ((turns.get(userId) || 0) !== turn) throw new HttpError(409, 'not_connected');
    lists.set(userId, { at: clock(), sources: sources });
    q.counted.run(sources.length, sources.reduce(function (sum, s) { return sum + s.highlights; }, 0), userId);
    return sources;
  }

  /** The writer's sources: the kept list while it is fresh, else read now (one read at a time for each writer). */
  function list(userId) {
    dropOldLists(clock());
    var kept = lists.get(userId);
    if (kept) return Promise.resolve(kept.sources);
    if (reading.has(userId)) return reading.get(userId);
    var work = readList(userId).finally(function () { if (reading.get(userId) === work) reading.delete(userId); });
    reading.set(userId, work);
    return work;
  }

  function status(userId) {
    var row = q.status.get(userId);
    return row ? { connected: true, connectedAt: row.saved_at, sources: row.sources, highlights: row.highlights } : { connected: false };
  }

  async function readHighlights(userId, id) {
    var withToken = token(userId);
    var found = { source: null, highlights: [] };
    var cursor = '';
    for (var page = 0; page < HIGHLIGHT_PAGES; page += 1) {
      var body = parsed(await ask(userId, 'highlights', PATHS.highlights + '?ids=' + id + cursor, withToken, TIMEOUT_MS, 409));
      body.results.forEach(function (book) {
        if (!http.isObject(book) || book.user_book_id !== id) return;
        found.source = found.source || toSource(book, id);
        found.highlights = found.highlights.concat((Array.isArray(book.highlights) ? book.highlights : []).filter(isHighlight).map(toHighlight));
      });
      if (body.nextPageCursor === null || body.nextPageCursor === undefined) break;
      cursor = '&pageCursor=' + encodeURIComponent(String(body.nextPageCursor));
    }
    if (!found.source) throw new HttpError(404, 'not_found');
    found.source.highlights = found.highlights.length;
    return found;
  }

  return {
    /**
     * Checks a writer's token with Readwise and, only if Readwise takes it, keeps it (replacing any):
     * the status, never the token. 400 bad_token | readwise_refused. The list is read once for the
     * counts; a connection whose list can't be read just now is still a connection.
     */
    connect: async function (userId, request) {
      http.fields(request, BODIES.connect, 'bad_token');
      if (typeof request.token !== 'string' || !TOKEN.test(request.token)) throw new HttpError(400, 'bad_token');
      await ask(userId, 'auth', PATHS.auth, request.token, AUTH_TIMEOUT_MS, 400);
      forget(userId);
      var box = sealed.seal(request.token, { user_id: userId });
      q.save.run(userId, clock(), box.scheme, box.keyId, box.body);
      log.info('readwise connected', { userId: userId });
      await list(userId).catch(function () {});
      return status(userId);
    },
    /** Removes a writer's token and what was kept of their list; fine when there is none. */
    disconnect: function (userId) {
      forget(userId);
      if (q.remove.run(userId).changes) log.info('readwise disconnected', { userId: userId });
      return { connected: false };
    },
    /** { connected: false }, or { connected: true, connectedAt, sources, highlights } (counts null until the list was read). */
    status: status,
    /** The writer's sources matching `query` (all of them for none): { sources, matched, total }; 409 not_connected. */
    sources: async function (userId, query) {
      return search(await list(userId), query === null ? '' : query);
    },
    /** One source and its highlights: { source, highlights }; 400 bad_source, 404 when the writer has no such source. */
    highlights: function (userId, id) {
      if (typeof id !== 'string' || !SOURCE_ID.test(id)) throw new HttpError(400, 'bad_source');
      return readHighlights(userId, Number(id));
    },
    /** When an account is deleted: nothing of its list stays in memory (its token goes with its row). */
    forget: forget,
    /** After a key rotation: reseals up to `limit` tokens under the current key. */
    reseal: sealed.reseal
  };
}

module.exports = { createReadwise: createReadwise, createSender: createSender, search: search, BODIES: BODIES, UPSTREAM: UPSTREAM, PATHS: PATHS,
  LIST_KEPT_MS: LIST_KEPT_MS, TIMEOUT_MS: TIMEOUT_MS, MATCHES_SENT: MATCHES_SENT };
