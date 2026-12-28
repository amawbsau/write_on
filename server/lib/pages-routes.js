'use strict';

// Publishing pages over HTTP (issue #158, PP1 to PP5; docs/adr/0023, 0024, 0025, 0028). The API needs a session
// and acts only on the signed-in person's own @name and pages (pages.js); changes have passed app.js's
// CSRF check and are limited per person. The public pages, images and indexes are a prefix route given
// only the pages store's public reads and the faces' files: they read no session, set no cookie and
// answer under their own policies (no script).
//
//   GET    /api/pages                               -> { handle, name, index, typeface, pages, oldSlugs, site?, siteFor? }   handle null until claimed;
//                                                      site and each page's address with writers' subdomains on, and until an
//                                                      @name is claimed siteFor { before, after } it (ADR 0029); oldSlugs the addresses
//                                                      their pages had before, which a new page takes only by saying so (ADR 0061)
//   PUT    /api/pages/handle  { handle }            -> { handle, site? }   claims it, or changes it (old one redirects); 409 handle_taken,
//                                                      old_names_kept (three lead to their pages); 429 too_many_names (ADR 0088)
//   POST   /api/pages  { draftId, title, slug, html, images?, drawings?, hideFromSearch?, takeOldSlug? }
//                                                   -> 201 { page, plainDrawings? } new, at the slug asked for (400 bad_slug, 409 slug_taken: one a page of
//                                                      theirs has, or had unless takeOldSlug is true: the old address then leads to this
//                                                      page, no longer to the one that moved); 200 { page, plainDrawings? } published
//                                                      again, where it is; plainDrawings how many went as the PNG alone (ADR 0077)
//   PUT    /api/pages/page?draftId=  { slug, hideFromSearch } -> { page }   400 bad_slug, 409 slug_taken
//   DELETE /api/pages/page?draftId=                 -> { page }   state 'gone': the address answers 410
//   PUT    /api/pages/index  { on }                 -> { index }   the writer's index on or off; 409 no_handle
//   PUT    /api/pages/typeface  { typeface }        -> { typeface }   every page's and the index's; 409 no_handle
//   PUT    /api/pages/name  { name }                -> { name }   the name on every page and the index ('' for the @name); 409 no_handle
//   GET    /@handle                                 -> the index while on; 301 from an old @name; 404 while off
//   GET    /@handle/feed.xml, /@handle/sitemap.xml  -> its RSS feed and sitemap, likewise
//   GET    /@handle/slug                            -> the page; 301 from an old address; 410 once unpublished; 404
//                                                      410 and 404 for a page or an index are a small page of the pages' own (HO-14,
//                                                      ADR 0061), linking the writer's index while it is on; a file's 404 stays plain
//   GET    /@/images/<sha256>.<ext>                 -> an image a published page shows; 404 otherwise
//   GET    /@/fonts/<name>.woff2                    -> a face's file, by its fixed name (page-fonts.js); 404 otherwise
//
// With writers' subdomains on (issue #175, docs/adr/0029), name.<pages domain> serves @name's index (/), its feed and
// sitemap, its pages (/slug), images and faces, and nothing else; an old name there 301s to the current one, same
// path; and /@name/… on the main host 301s there. Traefik reads the hosts to route from GET /traefik on its own port.
var http = require('./http.js');
var pageHtml = require('./page-html.js');
var pageImages = require('./page-images.js');
var pageIndex = require('./page-index.js');
var pageFonts = require('./page-fonts.js');
var pagesHost = require('./pages-host.js');

var HttpError = http.HttpError;
// The one field of each setting's body.
var BODIES = { handle: { required: ['handle'] }, index: { required: ['on'] }, typeface: { required: ['typeface'] }, name: { required: ['name'] } };
var HANDLE_LIMIT = 1024;
var CHANGE_LIMIT = 1024;
var INDEX_LIMIT = 256;
var TYPEFACE_LIMIT = 256;
var NAME_LIMIT = 1024;
// A face's file never changes under its name (page-fonts.js names a changed one anew).
var FOREVER = 'public, max-age=31536000, immutable';
// The HTML (1.5 MiB with room) and the images as base64 (four bytes for every three).
var PAGE_LIMIT = 1536 * 1024 + Math.ceil(pageImages.PAGE_MAX / 3) * 4 + 64 * 1024;
var PUBLIC_PATH = /^\/@([a-z0-9-]+)\/([a-z0-9-]+)$/;
// A slug is only [a-z0-9-], so a name with a dot can never be a page's.
var INDEX_PATH = /^\/@([a-z0-9-]+)(\/feed\.xml|\/sitemap\.xml)?$/;
// An image, a feed or a sitemap answers only as itself, and never as a page of its own.
var FILES = '/@/';
var FILE_CSP = "default-src 'none'; sandbox";
// A drawing's SVG (docs/adr/0077), should a reader open it by itself: still no script and nothing fetched; only its own
// styling and the pictures and faces held inside it, which is all the allowlist let it carry (page-drawings.js).
var SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox";
// Where it is served (`at`): on the main host, { origin } alone; on a writer's subdomain, its home (''), site and canonical address too.
var INDEX_FILES = {
  '': function (index, at) {
    return { type: 'text/html; charset=utf-8', csp: pageHtml.cspFor(index.typeface), body: pageIndex.indexPage(Object.assign({ home: at.home, canonical: at.site ? at.site + '/' : at.origin + '/@' + index.handle }, index)) };
  },
  '/feed.xml': function (index, at) { return { type: 'application/rss+xml; charset=utf-8', csp: FILE_CSP, body: pageIndex.feed(Object.assign({ origin: at.origin, site: at.site }, index)) }; },
  '/sitemap.xml': function (index, at) { return { type: 'application/xml; charset=utf-8', csp: FILE_CSP, body: pageIndex.sitemap(Object.assign({ origin: at.origin, site: at.site }, index)) }; }
};
// On a writer's subdomain (issue #175): its index, feed or sitemap, or a page by its slug.
var SITE_INDEX = /^\/(feed\.xml|sitemap\.xml)?$/;
var SITE_PAGE = /^\/([a-z0-9-]+)$/;

function noindex(res, hidden) {
  if (hidden) res.setHeader('X-Robots-Tag', 'noindex');
}

function moved(res, location) {
  res.writeHead(301, { Location: location, 'Content-Length': 0, 'Cache-Control': 'no-cache' });
  res.end();
}

function send(req, res, headers, body) {
  res.writeHead(200, Object.assign({ 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-cache' }, headers));
  res.end(req.method === 'HEAD' ? undefined : body);
}

/**
 * A reader's answer where there is no page to read (HO-14): 410 for one taken down, else 404, as a small page of the
 * pages' own, under their policy, never listed; `writer` (pages.listed) is who it sends the reader on to, if anyone.
 */
function missing(req, res, status, writer, at) {
  var body = pageHtml.missing({ gone: status === 410, writer: writer, home: at.home });
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-cache',
    'Content-Security-Policy': pageHtml.cspFor(writer ? writer.typeface : undefined), 'X-Robots-Tag': 'noindex' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** A writer's page by @name and slug, answered in full: the page, 301 to where it moved, 410 Gone, or 404. */
function pageOf(req, res, name, slug, at) {
  var found = at.reads.published(name, slug);
  if (!found) return missing(req, res, 404, at.reads.listed(name), at);
  if (found.gone) return missing(req, res, 410, found.writer, at);
  if (found.moved) {
    moved(res, at.movedTo(found.moved));
    return;
  }
  res.setHeader('Content-Security-Policy', pageHtml.cspFor(found.typeface));
  noindex(res, found.hideFromSearch);
  // Its own address and its first image's, whole (HE-03): on the writer's subdomain, or under /@name here.
  var shown = Object.assign({}, found, { home: at.home, canonical: (at.site || at.origin + '/@' + found.handle) + '/' + slug,
    image: found.image && (at.site || at.origin) + found.image });
  send(req, res, { 'Content-Type': 'text/html; charset=utf-8' }, pageHtml.page(shown));
}

/** The public page at a path on the main host. */
function pageAt(req, res, path, at) {
  var m = PUBLIC_PATH.exec(path);
  // Under /@/ are the images and the faces: what isn't there is a file that isn't, not a page.
  if (!m && path.startsWith(FILES)) throw new HttpError(404, 'not_found');
  if (!m) return missing(req, res, 404, null, at);
  pageOf(req, res, m[1], m[2], at);
}

/** An image a published page shows, under its own policy; readable by the page, whose origin the sandbox makes opaque. */
function imageAt(req, res, wanted, image) {
  var found = image(wanted.hash, wanted.ext);
  if (!found) throw new HttpError(404, 'not_found');
  var etag = '"' + wanted.hash + '"';
  res.setHeader('Content-Security-Policy', wanted.ext === 'svg' ? SVG_CSP : FILE_CSP);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  noindex(res, found.hideFromSearch);
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
    res.end();
    return;
  }
  send(req, res, { 'Content-Type': found.type, ETag: etag }, found.data);
}

/**
 * A face's file, by the fixed name the path asks for, under its own policy. Fonts are fetched with CORS, and a
 * sandboxed page's origin is opaque, so any origin may read them: they are the app's own public faces.
 */
function fontAt(req, res, name, fonts) {
  var file = fonts.file(name);
  if (!file) throw new HttpError(404, 'not_found');
  res.setHeader('Content-Security-Policy', FILE_CSP);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  send(req, res, { 'Content-Type': 'font/woff2', 'Cache-Control': FOREVER }, file);
}

/** A writer's index, its feed or its sitemap ('', '/feed.xml', '/sitemap.xml'), answered in full: 301 from an old @name, 404 while off. */
function indexAt(req, res, name, file, at) {
  var found = at.reads.index(name);
  if (!found && !file) return missing(req, res, 404, null, at);
  if (!found) throw new HttpError(404, 'not_found');
  if (found.moved) {
    moved(res, found.moved + file);
    return;
  }
  var made = INDEX_FILES[file](found, at);
  res.setHeader('Content-Security-Policy', made.csp);
  noindex(res, pageIndex.indexHidden(found.pages));
  send(req, res, { 'Content-Type': made.type }, made.body);
}

/** A face's file or an image, if the path is one of theirs: whether it was answered. */
function fileAt(req, res, path, fonts, image) {
  var font = pageFonts.pathOf(path);
  var wanted = pageImages.pathOf(path);
  if (font) fontAt(req, res, font, fonts);
  else if (wanted) imageAt(req, res, wanted, image);
  return Boolean(font || wanted);
}

/**
 * Where a writer's path on the main host lives now, with writers' subdomains on (issue #175): their subdomain's
 * address, in one step from an old @name or slug; null to answer it here (off, no such writer in use, or an @name
 * that can't have a subdomain).
 */
function onSubdomain(path, reads) {
  var index = INDEX_PATH.exec(path);
  var m = index || PUBLIC_PATH.exec(path);
  var site = reads.pages && m ? reads.site(m[1]) : null;
  if (!site || !pagesHost.hasSubdomain(site.handle)) return null;
  var now = index ? '/@' + site.handle + (index[2] || '') : pathOfPage(site.handle, m[1], m[2], reads);
  return pagesHost.addressOf(now, reads.pages, reads.origin);
}

/** A page's path now, from an @name (or an old one) and a slug (or an old one): where it moved, else under the @name now. */
function pathOfPage(handle, name, slug, reads) {
  var found = reads.published(name, slug);
  return found && found.moved ? found.moved : '/@' + handle + '/' + slug;
}

/** The public reads by path on the main host: a face's file, an image, an index (or its feed or sitemap), or a page. */
function publicRoute(reads) {
  var at = { reads: reads, origin: reads.origin, movedTo: function (path) { return path; } };
  return function (req, res) {
    var path = new URL(req.url, 'http://x').pathname;
    if (fileAt(req, res, path, reads.fonts, reads.image)) return;
    var there = onSubdomain(path, reads);
    var index = INDEX_PATH.exec(path);
    if (there) moved(res, there);
    else if (index) indexAt(req, res, index[1], index[2] || '', at);
    else pageAt(req, res, path, at);
  };
}

/** A writer's own subdomain, named by its label: their faces, images, index, feed, sitemap and pages, nothing else. */
function siteAt(req, res, label, reads) {
  var path = new URL(req.url, 'http://x').pathname;
  var site = pagesHost.hasSubdomain(label) ? reads.site(label) : null;
  if (!site) return missing(req, res, 404, null, {});
  var address = function (p) { return pagesHost.addressOf(p, reads.pages, reads.origin); };
  if (site.handle !== label) {
    moved(res, address('/@' + site.handle + (path === '/' ? '' : path)));
    return;
  }
  var image = function (hash, ext) { return reads.image(hash, ext, label); };
  if (fileAt(req, res, path, reads.fonts, image)) return;
  var at = { reads: reads, origin: reads.origin, home: '', site: pagesHost.siteOf(label, reads.pages, reads.origin), movedTo: address };
  var index = SITE_INDEX.exec(path);
  var page = SITE_PAGE.exec(path);
  if (index) indexAt(req, res, label, index[1] ? '/' + index[1] : '', at);
  else if (page) pageOf(req, res, label, page[1], at);
  else missing(req, res, 404, reads.listed(label), at);
}

/** The route for a request's Host: a writer's subdomain's, or null for the main host's routes. */
function siteRoute(reads) {
  return function (host) {
    var label = pagesHost.labelOf(host, reads.pages, reads.origin);
    if (label === null) return null;
    return { GET: function (req, res) { siteAt(req, res, label, reads); } };
  };
}

/** Traefik's HTTP provider (pages-host.js): GET /traefik, on its own port only (main.js); nothing else. */
function providerRoute(reads) {
  return function (req, res) {
    var path = new URL(req.url, 'http://x').pathname;
    var status = path !== '/traefik' ? 404 : ['GET', 'HEAD'].indexOf(req.method) === -1 ? 405 : 200;
    var body = status === 200 ? JSON.stringify(pagesHost.providerConfig(reads.namesInUse(), reads.pages)) : '';
    res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' },
      status === 405 ? { Allow: 'GET, HEAD' } : {}));
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

function pagesRoutes(options) {
  var pages = options.pages;
  var sessions = options.sessions;
  var on = options.pagesDomain || null;
  // Only the public reads go in: nothing here can reach a session or another store.
  var reads = {
    published: pages.published, listed: pages.listed, image: pages.image, index: pages.index, site: pages.site, namesInUse: pages.namesInUse,
    origin: options.origin, pages: on, fonts: options.fonts || pageFonts.createFonts('')
  };

  /** A page as the app is given it: with its address on the writer's subdomain, when that is on. */
  function shown(page) {
    return on ? Object.assign({ address: pagesHost.addressOf(page.path, on, options.origin) }, page) : page;
  }

  /** A publish's answer: the page and, when there are any, how many of its drawings went as the plain PNG. */
  function published(done) {
    return Object.assign({ page: shown(done.page) }, done.plainDrawings ? { plainDrawings: done.plainDrawings } : {});
  }

  /** The person's pages, @name, the name on them, index and typeface; with their site's address, when writers' subdomains are on. */
  function mine(userId) {
    var handle = pages.handle(userId);
    var json = { handle: handle, name: pages.name(userId), index: pages.indexOn(userId), typeface: pages.typeface(userId), pages: pages.list(userId).map(shown), oldSlugs: pages.oldSlugs(userId) };
    if (on) json.site = handle ? pagesHost.siteOf(handle, on, options.origin) : null;
    if (on && !handle) json.siteFor = pagesHost.siteFor(on, options.origin);
    return json;
  }

  function who(req) {
    return http.signedIn(sessions, req).id;
  }

  /** A change by a signed-in person, within their limit. */
  function changer(req) {
    var userId = who(req);
    http.limited(options.limit, userId);
    return userId;
  }

  return {
    routes: {
      '/api/pages': {
        GET: function (req) {
          return { json: mine(who(req)) };
        },
        POST: async function (req) {
          var userId = changer(req);
          var done = pages.publish(userId, await http.readJson(req, PAGE_LIMIT));
          return { status: done.created ? 201 : 200, json: published(done) };
        }
      },
      '/api/pages/handle': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = http.fields(await http.readJson(req, HANDLE_LIMIT), BODIES.handle, 'bad_handle');
          var handle = pages.claim(userId, body.handle);
          return { json: on ? { handle: handle, site: pagesHost.siteOf(handle, on, options.origin) } : { handle: handle } };
        }
      },
      '/api/pages/page': {
        PUT: async function (req) {
          var userId = changer(req);
          var draftId = http.query(req, 'draftId');
          return { json: { page: shown(pages.change(userId, draftId, await http.readJson(req, CHANGE_LIMIT))) } };
        },
        DELETE: function (req) {
          var userId = changer(req);
          return { json: { page: shown(pages.unpublish(userId, http.query(req, 'draftId'))) } };
        }
      },
      '/api/pages/index': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = http.fields(await http.readJson(req, INDEX_LIMIT), BODIES.index, 'bad_index');
          return { json: { index: pages.setIndex(userId, body.on) } };
        }
      },
      '/api/pages/name': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = http.fields(await http.readJson(req, NAME_LIMIT), BODIES.name, 'bad_name');
          return { json: { name: pages.setName(userId, body.name) } };
        }
      },
      '/api/pages/typeface': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = http.fields(await http.readJson(req, TYPEFACE_LIMIT), BODIES.typeface, 'bad_typeface');
          return { json: { typeface: pages.setTypeface(userId, body.typeface) } };
        }
      }
    },
    prefixes: { '/@': { GET: publicRoute(reads) } },
    // Writers' subdomains (issue #175): the route for a writer's host, and Traefik's provider (its own port).
    site: on ? siteRoute(reads) : null,
    provider: on ? providerRoute(reads) : null
  };
}

module.exports = { pagesRoutes: pagesRoutes, BODIES: BODIES };
