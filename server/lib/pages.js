'use strict';

// Published pages (issue #158, PP1 to PP4; docs/adr/0023, 0024, 0025): a writer's @name, and each draft they
// publish as a public, read-only page at /@name/slug. Public by the writer's own act each time, so kept
// as ready-to-serve HTML, not sealed; the HTML is rebuilt from the allowlist (page-html.js) before it is
// kept, with the images it shows (page-images.js). One page per draft: publishing again replaces it and
// its images at the same address; unpublishing empties it, deletes its images and leaves the address
// answering 410 Gone. A first publish goes out at the address it asks for, or is refused (stream #259 H5,
// docs/adr/0061); at one of the writer's own old addresses only when the publish says so (Q5). Changing a page's address or the @name keeps the old ones leading to it, and no
// one else can take them: a writer keeps three old @names, and once their account is deleted every @name it had is
// no one's (docs/adr/0088). A writer may turn on an index of their published pages at /@name (PP3); it is
// off until they do. Their pages and index are set in the typeface they choose (PP5), the reader's own
// serif until then, and carry the name they give for them (stream #259 H3, docs/adr/0054), their @name until
// then. Deleted with the person (db.js, ON DELETE CASCADE).
var http = require('./http.js');
var pageHtml = require('./page-html.js');
var pageImages = require('./page-images.js');
var pageDrawings = require('./page-drawings.js');
var pageIndex = require('./page-index.js');
var pageFonts = require('./page-fonts.js');
var pagesHost = require('./pages-host.js');

var HANDLE = /^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/;
var SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var SLUG_MAX = 80;
var DRAFT_ID = /^[A-Za-z0-9_-]{1,100}$/;
var TITLE_MAX = 300;
var HTML_MAX = 1000000;
// The index reads only the start of each page: enough for its opening line, bounded however long the page.
var OPENING_READ = 8000;
// The name on a writer's pages: one line of at most this many characters.
var NAME_MAX = 60;
// Not in a name: control characters, and the marks that turn text's direction round or hide in it.
// eslint-disable-next-line no-control-regex
var NOT_IN_NAME = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/;
// A kept page's first image: the allowlist writes an <img> only so (page-html.js), at an address page-images.js made.
var FIRST_IMAGE = /<img src="(\/@\/images\/[0-9a-f]{64}\.[a-z]+)"/;
// Every image a kept page shows, a drawing's SVGs among them.
var IMAGES_USED = /="\/@\/images\/[0-9a-f]{64}\.[a-z]+"/g;
var HttpError = http.HttpError;
// How many old @names a writer keeps beside their own, and so how many new ones they may take in a week (docs/adr/0088).
var OLD_NAMES = 3;
var NEW_NAMES_MS = 7 * 86400000;
// A publish's fields and a change of a page's settings: these and nothing else.
var BODIES = {
  publish: { required: ['draftId', 'title', 'slug', 'html'], optional: ['images', 'drawings', 'hideFromSearch', 'takeOldSlug'] },
  change: { required: ['slug', 'hideFromSearch'] }
};

// Names that are, or may become, the site's own (an address, a route, a role) or that mislead.
var RESERVED = ['about', 'account', 'admin', 'administrator', 'api', 'app', 'assets', 'blog', 'contact', 'feed', 'help',
  'home', 'index', 'invite', 'login', 'logout', 'me', 'moderator', 'new', 'null', 'official', 'owner', 'page', 'pages',
  'privacy', 'root', 'rss', 'security', 'settings', 'signin', 'signout', 'signup', 'sitemap', 'static', 'staff',
  'support', 'system', 'terms', 'undefined', 'user', 'users', 'webmaster', 'write-on', 'writeon', 'www', 'drafti', 'drafting'];

var IN_USE = '(h.index_on = 1 OR EXISTS (SELECT 1 FROM pages p WHERE p.user_id = h.user_id))';

var SQL = {
  handle: 'SELECT handle FROM handles WHERE user_id = ?',
  holder: 'SELECT user_id FROM handles WHERE handle = $name UNION ALL SELECT user_id FROM handle_redirects WHERE handle = $name ' +
    "UNION ALL SELECT '' FROM reserved_handles WHERE handle = $name",
  claim: 'INSERT INTO handles (user_id, handle, created_at) VALUES (?, ?, ?)',
  rename: 'UPDATE handles SET handle = ? WHERE user_id = ?',
  renamePages: 'UPDATE pages SET handle = ? WHERE user_id = ?',
  keepOldName: 'INSERT INTO handle_redirects (handle, user_id, created_at) VALUES (?, ?, ?)',
  dropOldName: 'DELETE FROM handle_redirects WHERE handle = ? AND user_id = ?',
  list: 'SELECT * FROM pages WHERE user_id = ? ORDER BY updated_at DESC, slug',
  ofDraft: 'SELECT * FROM pages WHERE user_id = ? AND draft_id = ?',
  slugHeld: 'SELECT 1 FROM pages WHERE user_id = ? AND slug = ?',
  slugOld: 'SELECT 1 FROM slug_redirects WHERE user_id = ? AND slug = ?',
  insert: 'INSERT INTO pages (user_id, handle, slug, draft_id, title, html, hide_from_search, published_at, updated_at, state) ' +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')",
  republish: "UPDATE pages SET title = ?, html = ?, hide_from_search = COALESCE(?, hide_from_search), published_at = COALESCE(published_at, ?), updated_at = ?, state = 'published' WHERE user_id = ? AND draft_id = ?",
  unpublish: "UPDATE pages SET title = '', html = '', updated_at = ?, state = 'gone' WHERE user_id = ? AND draft_id = ?",
  move: 'UPDATE pages SET slug = ?, hide_from_search = ? WHERE user_id = ? AND draft_id = ?',
  keepOldSlug: 'INSERT OR REPLACE INTO slug_redirects (user_id, slug, draft_id, created_at) VALUES (?, ?, ?, ?)',
  dropOldSlug: 'DELETE FROM slug_redirects WHERE user_id = ? AND slug = ?',
  dropImages: 'DELETE FROM page_images WHERE user_id = ? AND draft_id = ?',
  addImage: 'INSERT OR IGNORE INTO page_images (user_id, draft_id, hash, type, data) VALUES (?, ?, ?, ?, ?)',
  public: 'SELECT p.handle, p.title, p.html, p.hide_from_search, p.published_at, p.updated_at, p.state, h.index_on, h.typeface, h.display_name FROM pages p JOIN handles h ON h.user_id = p.user_id WHERE p.handle = ? AND p.slug = ?',
  indexOn: 'SELECT index_on FROM handles WHERE user_id = ?',
  setIndex: 'UPDATE handles SET index_on = ? WHERE user_id = ?',
  typeface: 'SELECT typeface FROM handles WHERE user_id = ?',
  setTypeface: 'UPDATE handles SET typeface = ? WHERE user_id = ?',
  name: 'SELECT display_name FROM handles WHERE user_id = ?',
  setName: 'UPDATE handles SET display_name = ? WHERE user_id = ?',
  // A writer by their @name or an old one, with their @name now, whether their index is on and their typeface.
  writer: 'SELECT h.user_id, h.handle, h.index_on, h.typeface, h.display_name FROM handles h WHERE h.handle = $name UNION ALL ' +
    'SELECT h.user_id, h.handle, h.index_on, h.typeface, h.display_name FROM handle_redirects r JOIN handles h ON h.user_id = r.user_id WHERE r.handle = $name LIMIT 1',
  pieces: "SELECT slug, title, substr(html, 1, " + OPENING_READ + ") AS start, hide_from_search, published_at, updated_at FROM pages WHERE user_id = ? AND state = 'published' ORDER BY published_at DESC, slug",
  // An old address: the page its writer's @name (or an old one) and its slug (or an old one) lead to now.
  moved: 'SELECT p.handle, p.slug FROM pages p WHERE p.user_id = (' +
    'SELECT user_id FROM handles WHERE handle = $name UNION ALL SELECT user_id FROM handle_redirects WHERE handle = $name LIMIT 1) ' +
    'AND (p.slug = $slug OR p.draft_id = (SELECT r.draft_id FROM slug_redirects r WHERE r.user_id = p.user_id AND r.slug = $slug)) ' +
    'ORDER BY p.slug = $slug DESC LIMIT 1',
  // An image is served while any published page shows it; hidden from search only if every one of them is.
  // The account export (PP4): the writer's old @names, each page's old addresses and its images.
  oldHandles: 'SELECT handle, created_at FROM handle_redirects WHERE user_id = ? ORDER BY created_at, handle',
  oldSlugs: 'SELECT slug FROM slug_redirects WHERE user_id = ? AND draft_id = ? ORDER BY created_at, slug',
  allOldSlugs: 'SELECT slug FROM slug_redirects WHERE user_id = ? ORDER BY slug',
  imagesOf: 'SELECT hash, type, data FROM page_images WHERE user_id = ? AND draft_id = ? ORDER BY hash',
  // Writers' subdomains (issue #175): a writer is in use, and so has a subdomain, with any page (published or
  // gone) or the index on; their old names too, so the old names' redirects have certificates.
  site: 'SELECT h.handle FROM handles h WHERE h.handle = $name AND ' + IN_USE + ' UNION ALL ' +
    'SELECT h.handle FROM handle_redirects r JOIN handles h ON h.user_id = r.user_id WHERE r.handle = $name AND ' + IN_USE + ' LIMIT 1',
  namesInUse: 'SELECT h.handle AS name FROM handles h WHERE ' + IN_USE + ' UNION ' +
    'SELECT r.handle FROM handle_redirects r JOIN handles h ON h.user_id = r.user_id WHERE ' + IN_USE + ' ORDER BY name',
  inUse: 'SELECT 1 FROM handles h WHERE h.user_id = ? AND ' + IN_USE,
  imageOf: "SELECT i.type, i.data, MIN(p.hide_from_search) AS hide FROM page_images i JOIN pages p ON p.user_id = i.user_id AND p.draft_id = i.draft_id WHERE i.hash = ? AND p.state = 'published' AND p.handle = ?",
  image: "SELECT i.type, i.data, MIN(p.hide_from_search) AS hide FROM page_images i JOIN pages p ON p.user_id = i.user_id AND p.draft_id = i.draft_id WHERE i.hash = ? AND p.state = 'published'"
};

function bad(code) {
  return new HttpError(400, code);
}

/** A claimed @name as kept: trimmed, without its @, lower case; refused unless it is one. */
function handleOf(value) {
  if (typeof value !== 'string') throw bad('bad_handle');
  var handle = value.trim().replace(/^@/, '').toLowerCase();
  // A host name too (issue #175): no "--" in the third and fourth places, which IDNA keeps for xn--.
  if (!HANDLE.test(handle) || handle.slice(2, 4) === '--') throw bad('bad_handle');
  if (RESERVED.indexOf(handle) !== -1 || pagesHost.RESERVED_HOSTS.indexOf(handle) !== -1) throw bad('reserved_handle');
  return handle;
}

/** The name on a writer's pages as kept: one line, trimmed, its spaces closed up, '' for none; refused unless it can be one. */
function nameOf(value) {
  if (typeof value !== 'string' || NOT_IN_NAME.test(value)) throw bad('bad_name');
  var name = value.replace(/\s+/g, ' ').trim();
  if (name.length > NAME_MAX) throw bad('bad_name');
  return name;
}

/** The path of the first image a kept page shows, or null. */
function firstImage(html) {
  var m = FIRST_IMAGE.exec(html);
  return m ? m[1] : null;
}

function isText(value, max) {
  return typeof value === 'string' && value.length <= max;
}

function isSlug(value) {
  return isText(value, SLUG_MAX) && SLUG.test(value);
}

function isOptionalFlag(value) {
  return value === undefined || typeof value === 'boolean';
}

/** A publish's fields, checked: { draftId, title, slug, html, images?, drawings?, hideFromSearch?, takeOldSlug? }, nothing else. */
function publishOf(body) {
  http.fields(body, BODIES.publish, 'bad_page');
  if (!isSlug(body.slug)) throw bad('bad_slug');
  var ok = isText(body.draftId, 100) && DRAFT_ID.test(body.draftId) &&
    isText(body.title, TITLE_MAX) && typeof body.html === 'string' && isOptionalFlag(body.hideFromSearch) && isOptionalFlag(body.takeOldSlug);
  if (!ok) throw bad('bad_page');
  if (body.html.length > HTML_MAX) throw new HttpError(413, 'too_large');
  return { draftId: body.draftId, slug: body.slug, title: body.title.trim() || 'Untitled', html: body.html, hideFromSearch: body.hideFromSearch, takeOldSlug: body.takeOldSlug === true };
}

/** A change to a page's settings, checked: { slug, hideFromSearch }, both, nothing else. */
function changeOf(body) {
  http.fields(body, BODIES.change, 'bad_page');
  if (!isSlug(body.slug)) throw bad('bad_slug');
  if (typeof body.hideFromSearch !== 'boolean') throw bad('bad_page');
  return body;
}

function toPage(row) {
  return {
    draftId: row.draft_id, slug: row.slug, path: '/@' + row.handle + '/' + row.slug, title: row.title,
    state: row.state, hideFromSearch: row.hide_from_search === 1, publishedAt: row.published_at, updatedAt: row.updated_at
  };
}

/** A piece on the index: its address, title, dates, whether search engines may list it, and its opening line. */
function toPiece(row) {
  return {
    slug: row.slug, title: row.title, publishedAt: row.published_at, updatedAt: row.updated_at,
    hideFromSearch: row.hide_from_search === 1, opening: pageIndex.openingLine(row.start)
  };
}

/** A writer as a reader with no page to read is sent on to them (HO-14): only while their index is on, else null. */
function toListed(row) {
  if (!row || row.index_on !== 1) return null;
  return { handle: row.handle, name: row.display_name, typeface: pageFonts.faceOf(row.typeface) };
}

/** Each drawing's SVGs by the address of its PNG, for the allowlist to write: a drawing sent without its PNG is none. */
function picturesOf(drawings, srcs) {
  var pictures = {};
  drawings.forEach(function (d) {
    if (srcs[d.ref]) pictures[srcs[d.ref]] = { svg: d.svg.path, dark: d.dark && d.dark.path };
  });
  return pictures;
}

/** How many of the drawings sent the page shows as their PNG alone, their SVG not one the server keeps: the writer is told (docs/adr/0077). */
function plainOf(sent, drawings, srcs, html) {
  var kept = drawings.map(function (d) { return d.ref; });
  return Object.keys(sent || {}).filter(function (id) {
    var ref = 'wo-img://' + id;
    return kept.indexOf(ref) === -1 && srcs[ref] && html.indexOf('="' + srcs[ref] + '"') !== -1;
  }).length;
}

/**
 * The images a page shows: its fragment rebuilt with their addresses, and each one once. A drawing's SVG (and its
 * second, for a dark page) is kept beside its PNG as one more file, within the same 15 MiB (docs/adr/0077).
 */
function withImages(page) {
  var images = pageImages.imagesOf(page.images);
  var drawings = pageDrawings.drawingsOf(page.drawings);
  var size = images.reduce(function (sum, image) { return sum + image.data.length; }, pageDrawings.bytesOf(drawings));
  if (size > pageImages.PAGE_MAX) throw new HttpError(413, 'images_too_large');
  var srcs = {};
  images.forEach(function (image) { srcs[image.ref] = image.path; });
  var html = pageHtml.sanitise(page.html, srcs, picturesOf(drawings, srcs));
  // The addresses in the page, read in one pass (docs/adr/0083); each file is taken out as it is kept, so once.
  var used = new Set(html.match(IMAGES_USED));
  var shown = images.concat(pageDrawings.filesOf(drawings)).filter(function (image) { return used.delete('="' + image.path + '"'); });
  return { html: html, images: shown, plainDrawings: plainOf(page.drawings, drawings, srcs, html) };
}

/** An image as exported: its public path, its type, and its bytes as a data URI (the export is JSON). */
function exportedImage(row) {
  var ext = pageImages.extOf(row.type);
  return { path: '/@/images/' + row.hash + '.' + ext, type: row.type, data: 'data:' + row.type + ';base64,' + Buffer.from(row.data).toString('base64') };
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

  /**
   * An address for one of the person's pages, as asked (HO-13), or refused (409 slug_taken): never one a page of
   * theirs has. One a page of theirs had, whose readers are still sent on, only when it is taken knowingly
   * (`takeOld`: changing a page's address always is, ADR 0024; a first publish says so, `takeOldSlug`, ADR 0061 as
   * amended): the old address then stops leading to the page that moved, which keeps the address it has now.
   */
  function takeSlug(userId, wanted, takeOld) {
    if (q.slugHeld.get(userId, wanted)) throw new HttpError(409, 'slug_taken');
    if (!q.slugOld.get(userId, wanted)) return wanted;
    if (!takeOld) throw new HttpError(409, 'slug_taken');
    q.dropOldSlug.run(userId, wanted);
    return wanted;
  }

  /** An @name no one else holds, now or as an old name, or held before their account was deleted. */
  function freeFor(userId, name) {
    if (q.holder.all({ name: name }).some(function (row) { return row.user_id !== userId; })) throw new HttpError(409, 'handle_taken');
  }

  /**
   * Room among the writer's old @names for one more. While they have a page (published or gone) or their index is on,
   * each leads readers to them, so none is let go and the change is refused. Otherwise the oldest goes; but each name
   * they left in the last week counts as a new one taken, three at most (the names say when, so a restart doesn't forget).
   */
  function makeRoom(userId) {
    var old = q.oldHandles.all(userId);
    if (old.length < OLD_NAMES) return;
    if (q.inUse.get(userId)) throw new HttpError(409, 'old_names_kept');
    var since = clock() - NEW_NAMES_MS;
    if (old.filter(function (row) { return row.created_at > since; }).length >= OLD_NAMES) throw new HttpError(429, 'too_many_names');
    old.slice(0, old.length - OLD_NAMES + 1).forEach(function (row) { q.dropOldName.run(row.handle, userId); });
  }

  /** From one @name to another: one of the writer's own old ones, taken back, or a new one. */
  function rename(userId, from, to) {
    if (q.dropOldName.run(to, userId).changes === 0) makeRoom(userId);
    q.rename.run(to, userId);
    q.renamePages.run(to, userId);
    q.keepOldName.run(from, userId, clock());
  }

  /** Claims an @name, or changes it: the old one then leads to the new. The name as kept. */
  function claim(userId, value) {
    var name = handleOf(value);
    return db.transaction(function () {
      var had = handle(userId);
      if (had === name) return name;
      freeFor(userId, name);
      if (had) rename(userId, had, name);
      else q.claim.run(userId, name, clock());
      return name;
    });
  }

  function keepImages(userId, draftId, images) {
    q.dropImages.run(userId, draftId);
    images.forEach(function (image) { q.addImage.run(userId, draftId, image.hash, image.type, image.data); });
  }

  function publish(userId, request) {
    var page = publishOf(request);
    var built = withImages(Object.assign({}, page, { images: request.images, drawings: request.drawings }));
    var name = handle(userId);
    if (!name) throw new HttpError(409, 'no_handle');
    var now = clock();
    var hide = page.hideFromSearch === undefined ? null : Number(page.hideFromSearch);
    return db.transaction(function () {
      var existing = q.ofDraft.get(userId, page.draftId);
      if (existing) q.republish.run(page.title, built.html, hide, now, now, userId, page.draftId);
      else q.insert.run(userId, name, takeSlug(userId, page.slug, page.takeOldSlug), page.draftId, page.title, built.html, hide || 0, now, now);
      keepImages(userId, page.draftId, built.images);
      return { created: !existing, page: toPage(q.ofDraft.get(userId, page.draftId)), plainDrawings: built.plainDrawings };
    });
  }

  /** Changes a page's address (the old one then leads to the new) and whether search engines may list it. */
  function change(userId, draftId, body) {
    var wanted = changeOf(body);
    return db.transaction(function () {
      var row = q.ofDraft.get(userId, String(draftId));
      if (!row) throw new HttpError(404, 'not_found');
      if (wanted.slug !== row.slug) {
        takeSlug(userId, wanted.slug, true);
        q.keepOldSlug.run(userId, row.slug, row.draft_id, clock());
      }
      q.move.run(wanted.slug, Number(wanted.hideFromSearch), userId, row.draft_id);
      return toPage(q.ofDraft.get(userId, row.draft_id));
    });
  }

  /** The public read, all a reader can reach: the page, { gone: true, writer } (listed(), below), { moved: path }, or null. */
  function published(name, slug) {
    var row = q.public.get(name, slug);
    if (!row) {
      var moved = q.moved.get({ name: name, slug: slug });
      return moved ? { moved: '/@' + moved.handle + '/' + moved.slug } : null;
    }
    if (row.state !== 'published') return { gone: true, writer: toListed(row) };
    return {
      handle: row.handle, title: row.title, html: row.html, hideFromSearch: row.hide_from_search === 1, publishedAt: row.published_at,
      updatedAt: row.updated_at, index: row.index_on === 1, typeface: pageFonts.faceOf(row.typeface), name: row.display_name,
      // What a link preview is made from (HE-03): the opening line the index gives, and the first image.
      opening: pageIndex.openingLine(row.html.slice(0, OPENING_READ)), image: firstImage(row.html)
    };
  }

  /** The writer of an @name, or of an old one, for a reader to be sent on to: { handle, name, typeface } while their index is on, else null. */
  function listed(name) {
    return toListed(q.writer.get({ name: name }));
  }

  /** Turns the person's index on or off: whether it is now on. */
  function setIndex(userId, on) {
    if (!handle(userId)) throw new HttpError(409, 'no_handle');
    if (typeof on !== 'boolean') throw bad('bad_index');
    q.setIndex.run(Number(on), userId);
    return on;
  }

  /** The person's typeface for their pages and index: the default until they choose one, or before an @name. */
  function typeface(userId) {
    var row = q.typeface.get(userId);
    return pageFonts.faceOf(row && row.typeface);
  }

  /** Sets the person's typeface: every page and the index are set in it at once. The face now chosen. */
  function setTypeface(userId, face) {
    if (!handle(userId)) throw new HttpError(409, 'no_handle');
    if (!pageFonts.isFace(face)) throw bad('bad_typeface');
    q.setTypeface.run(face, userId);
    return face;
  }

  /** The name on the person's pages: '' until they give one, or before an @name. */
  function name(userId) {
    var row = q.name.get(userId);
    return row ? row.display_name : '';
  }

  /** Sets the name on the person's pages ('' takes it off): every page and the index say it at once. The name as kept. */
  function setName(userId, value) {
    if (!handle(userId)) throw new HttpError(409, 'no_handle');
    var kept = nameOf(value);
    q.setName.run(kept, userId);
    return kept;
  }

  /** The public index read: { handle, name, typeface, pages } newest first, { moved: '/@name' } from an old @name, or null while off. */
  function index(name) {
    var writer = q.writer.get({ name: name });
    if (!writer || writer.index_on !== 1) return null;
    if (writer.handle !== name) return { moved: '/@' + writer.handle };
    return { handle: writer.handle, name: writer.display_name, typeface: pageFonts.faceOf(writer.typeface), pages: q.pieces.all(writer.user_id).map(toPiece) };
  }

  /** An image a published page shows (of the writer named, if one is), by its hash and kind: { type, data, hideFromSearch }, or null. */
  function image(hash, ext, name) {
    var row = name === undefined ? q.image.get(hash) : q.imageOf.get(hash, name);
    if (!row || row.type === null || pageImages.extOf(row.type) !== ext) return null;
    return { type: row.type, data: Buffer.from(row.data), hideFromSearch: row.hide === 1 };
  }

  /** A page as exported: what the list gives, its old addresses, its HTML (null once gone) and its images. */
  function exportedPage(userId, row) {
    var gone = row.state !== 'published';
    return Object.assign(toPage(row), {
      handle: row.handle,
      oldSlugs: q.oldSlugs.all(userId, row.draft_id).map(function (r) { return r.slug; }),
      html: gone ? null : row.html,
      images: q.imagesOf.all(userId, row.draft_id).map(exportedImage)
    });
  }

  /** Each of the person's pages as exported, one at a time, the latest changed first: their images can be large. */
  function* exportedPages(userId) {
    var drafts = q.list.all(userId).map(function (row) { return row.draft_id; });
    for (var i = 0; i < drafts.length; i += 1) yield exportedPage(userId, q.ofDraft.get(userId, drafts[i]));
  }

  /** Everything of the person's pages, for the account export: { handle, name, oldHandles, index, typeface, pages }, pages read as they're taken. */
  function exported(userId) {
    return {
      handle: handle(userId),
      name: name(userId),
      oldHandles: q.oldHandles.all(userId).map(function (r) { return r.handle; }),
      index: Boolean((q.indexOn.get(userId) || {}).index_on),
      typeface: typeface(userId),
      pages: exportedPages(userId)
    };
  }

  return {
    /** The person's @name, or null before they claim one. */
    handle: handle,
    claim: claim,
    /** The person's pages, the latest changed first. */
    list: function (userId) { return q.list.all(userId).map(toPage); },
    /** Publishes a draft, or publishes it again at its address: { created, page, plainDrawings }. */
    publish: publish,
    change: change,
    /** Takes a draft's page down: its HTML and images deleted, its address answering 410. */
    unpublish: function (userId, draftId) {
      return db.transaction(function () {
        if (q.unpublish.run(clock(), userId, String(draftId)).changes !== 1) throw new HttpError(404, 'not_found');
        q.dropImages.run(userId, String(draftId));
        return toPage(q.ofDraft.get(userId, String(draftId)));
      });
    },
    /** Whether the person's index is on. */
    indexOn: function (userId) {
      var row = q.indexOn.get(userId);
      return Boolean(row && row.index_on === 1);
    },
    setIndex: setIndex,
    typeface: typeface,
    setTypeface: setTypeface,
    name: name,
    setName: setName,
    /** The person's old addresses, each still leading to one of their pages: a new page takes one only knowingly (HO-13). */
    oldSlugs: function (userId) { return q.allOldSlugs.all(userId).map(function (row) { return row.slug; }); },
    published: published,
    listed: listed,
    index: index,
    image: image,
    /** A writer's site by a name in use, theirs now or an old one: { handle } (their @name now), or null. */
    site: function (name) {
      var row = q.site.get({ name: name });
      return row ? { handle: row.handle } : null;
    },
    /** Every name in use, current and old, for the writers' hosts (pages-host.js). */
    namesInUse: function () { return q.namesInUse.all().map(function (row) { return row.name; }); },
    exported: exported
  };
}

module.exports = { createPages: createPages, handleOf: handleOf, RESERVED: RESERVED, BODIES: BODIES, NAME_MAX: NAME_MAX };
