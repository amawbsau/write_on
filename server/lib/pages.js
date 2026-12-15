'use strict';

// Published pages (issue #158, PP1; docs/adr/0023): a writer's @name, and each draft they publish
// as a public, read-only page at /@name/slug. Public by the writer's own act each time, so kept as
// ready-to-serve HTML, not sealed; the HTML is rebuilt from the allowlist (page-html.js) before it is
// kept. One page per draft: publishing again replaces it at the same address; unpublishing empties it
// and leaves the address answering 410 Gone. Deleted with the person (db.js, ON DELETE CASCADE).
var HttpError = require('./http.js').HttpError;
var pageHtml = require('./page-html.js');

var HANDLE = /^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/;
var SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var SLUG_MAX = 80;
var DRAFT_ID = /^[A-Za-z0-9_-]{1,100}$/;
var TITLE_MAX = 300;
var HTML_MAX = 1000000;
var FIELDS = ['draftId', 'title', 'slug', 'html'];

// Names that are, or may become, the site's own (an address, a route, a role) or that mislead.
var RESERVED = ['about', 'account', 'admin', 'administrator', 'api', 'app', 'assets', 'blog', 'contact', 'feed', 'help',
  'home', 'index', 'invite', 'login', 'logout', 'me', 'moderator', 'new', 'null', 'official', 'owner', 'page', 'pages',
  'privacy', 'root', 'rss', 'security', 'settings', 'signin', 'signout', 'signup', 'sitemap', 'static', 'staff',
  'support', 'system', 'terms', 'undefined', 'user', 'users', 'webmaster', 'write-on', 'writeon', 'www'];

var SQL = {
  handle: 'SELECT handle FROM handles WHERE user_id = ?',
  owner: 'SELECT user_id FROM handles WHERE handle = ?',
  claim: 'INSERT INTO handles (user_id, handle, created_at) VALUES (?, ?, ?)',
  list: 'SELECT * FROM pages WHERE user_id = ? ORDER BY updated_at DESC, slug',
  ofDraft: 'SELECT * FROM pages WHERE user_id = ? AND draft_id = ?',
  slugTaken: 'SELECT 1 FROM pages WHERE handle = ? AND slug = ?',
  insert: 'INSERT INTO pages (user_id, handle, slug, draft_id, title, html, hide_from_search, published_at, updated_at, state) ' +
    "VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'published')",
  republish: "UPDATE pages SET title = ?, html = ?, published_at = COALESCE(published_at, ?), updated_at = ?, state = 'published' WHERE user_id = ? AND draft_id = ?",
  unpublish: "UPDATE pages SET title = '', html = '', updated_at = ?, state = 'gone' WHERE user_id = ? AND draft_id = ?",
  public: 'SELECT handle, title, html, published_at, updated_at, state FROM pages WHERE handle = ? AND slug = ?'
};

function bad(code) {
  return new HttpError(400, code);
}

/** A claimed @name as kept: trimmed, without its @, lower case; refused unless it is one. */
function handleOf(value) {
  if (typeof value !== 'string') throw bad('bad_handle');
  var handle = value.trim().replace(/^@/, '').toLowerCase();
  if (!HANDLE.test(handle)) throw bad('bad_handle');
  if (RESERVED.indexOf(handle) !== -1) throw bad('reserved_handle');
  return handle;
}

function isText(value, max) {
  return typeof value === 'string' && value.length <= max;
}

/** A publish's fields, checked: { draftId, title, slug, html }, nothing else. */
function publishOf(body) {
  var ok = Object.keys(body).every(function (k) { return FIELDS.indexOf(k) !== -1; }) &&
    isText(body.draftId, 100) && DRAFT_ID.test(body.draftId) &&
    isText(body.slug, SLUG_MAX) && SLUG.test(body.slug) &&
    isText(body.title, TITLE_MAX) && isText(body.html, HTML_MAX);
  if (!ok) throw bad('bad_page');
  return { draftId: body.draftId, slug: body.slug, title: body.title.trim() || 'Untitled', html: body.html };
}

function toPage(row) {
  return {
    draftId: row.draft_id, slug: row.slug, path: '/@' + row.handle + '/' + row.slug, title: row.title,
    state: row.state, publishedAt: row.published_at, updatedAt: row.updated_at
  };
}

function createPages(options) {
  var db = options.db;
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function handle(userId) {
    var row = q.handle.get(userId);
    return row ? row.handle : null;
  }

  /** The slug wanted, or the first of wanted-2, wanted-3… free under this @name. */
  function freeSlug(name, wanted) {
    var slug = wanted;
    for (var n = 2; q.slugTaken.get(name, slug); n += 1) slug = wanted.slice(0, SLUG_MAX - 6) + '-' + n;
    return slug;
  }

  function publish(userId, request) {
    var page = publishOf(request);
    var html = pageHtml.sanitise(page.html);
    var name = handle(userId);
    if (!name) throw new HttpError(409, 'no_handle');
    var now = clock();
    return db.transaction(function () {
      var existing = q.ofDraft.get(userId, page.draftId);
      if (existing) q.republish.run(page.title, html, now, now, userId, page.draftId);
      else q.insert.run(userId, name, freeSlug(name, page.slug), page.draftId, page.title, html, now, now);
      return { created: !existing, page: toPage(q.ofDraft.get(userId, page.draftId)) };
    });
  }

  return {
    /** The person's @name, or null before they claim one. */
    handle: handle,
    /** Claims an @name for a person who has none: the name as kept. */
    claim: function (userId, value) {
      var name = handleOf(value);
      return db.transaction(function () {
        if (handle(userId)) throw new HttpError(409, 'handle_set');
        if (q.owner.get(name)) throw new HttpError(409, 'handle_taken');
        q.claim.run(userId, name, clock());
        return name;
      });
    },
    /** The person's pages, the latest changed first. */
    list: function (userId) { return q.list.all(userId).map(toPage); },
    /** Publishes a draft, or publishes it again at its address: { created, page }. */
    publish: publish,
    /** Takes a draft's page down: its HTML deleted, its address answering 410. */
    unpublish: function (userId, draftId) {
      if (q.unpublish.run(clock(), userId, String(draftId)).changes !== 1) throw new HttpError(404, 'not_found');
      return toPage(q.ofDraft.get(userId, String(draftId)));
    },
    /** The public read, all a reader can reach: the page at /@handle/slug, { gone: true }, or null. */
    published: function (name, slug) {
      var row = q.public.get(name, slug);
      if (!row) return null;
      if (row.state !== 'published') return { gone: true };
      return { handle: row.handle, title: row.title, html: row.html, publishedAt: row.published_at, updatedAt: row.updated_at };
    }
  };
}

module.exports = { createPages: createPages, handleOf: handleOf, RESERVED: RESERVED };
