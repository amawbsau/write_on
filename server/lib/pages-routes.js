'use strict';

// Publishing pages over HTTP (issue #158, PP1 to PP5; docs/adr/0023, 0024, 0025, 0028). The API needs a session
// and acts only on the signed-in person's own @name and pages (pages.js); changes have passed app.js's
// CSRF check and are limited per person. The public pages, images and indexes are a prefix route given
// only the pages store's three public reads and the faces' files: they read no session, set no cookie and
// answer under their own policies (no script).
//
//   GET    /api/pages                               -> { handle, index, typeface, pages }   handle null until claimed
//   PUT    /api/pages/handle  { handle }            -> { handle }   claims it, or changes it (old one redirects)
//   POST   /api/pages  { draftId, title, slug, html, images?, hideFromSearch? }
//                                                   -> 201 { page } new, 200 { page } published again
//   PUT    /api/pages/page?draftId=  { slug, hideFromSearch } -> { page }   409 slug_taken
//   DELETE /api/pages/page?draftId=                 -> { page }   state 'gone': the address answers 410
//   PUT    /api/pages/index  { on }                 -> { index }   the writer's index on or off; 409 no_handle
//   PUT    /api/pages/typeface  { typeface }        -> { typeface }   every page's and the index's; 409 no_handle
//   GET    /@handle                                 -> the index while on; 301 from an old @name; 404 while off
//   GET    /@handle/feed.xml, /@handle/sitemap.xml  -> its RSS feed and sitemap, likewise
//   GET    /@handle/slug                            -> the page; 301 from an old address; 410 once unpublished; 404
//   GET    /@/images/<sha256>.<ext>                 -> an image a published page shows; 404 otherwise
//   GET    /@/fonts/<name>.woff2                    -> a face's file, by its fixed name (page-fonts.js); 404 otherwise
var http = require('./http.js');
var pageHtml = require('./page-html.js');
var pageImages = require('./page-images.js');
var pageIndex = require('./page-index.js');
var pageFonts = require('./page-fonts.js');

var HttpError = http.HttpError;
var HANDLE_LIMIT = 1024;
var CHANGE_LIMIT = 1024;
var INDEX_LIMIT = 256;
var TYPEFACE_LIMIT = 256;
// A face's file never changes under its name (page-fonts.js names a changed one anew).
var FOREVER = 'public, max-age=31536000, immutable';
// The HTML (1.5 MiB with room) and the images as base64 (four bytes for every three).
var PAGE_LIMIT = 1536 * 1024 + Math.ceil(pageImages.PAGE_MAX / 3) * 4 + 64 * 1024;
var PUBLIC_PATH = /^\/@([a-z0-9-]+)\/([a-z0-9-]+)$/;
// A slug is only [a-z0-9-], so a name with a dot can never be a page's.
var INDEX_PATH = /^\/@([a-z0-9-]+)(\/feed\.xml|\/sitemap\.xml)?$/;
// An image, a feed or a sitemap answers only as itself, and never as a page of its own.
var FILE_CSP = "default-src 'none'; sandbox";
var INDEX_FILES = {
  '': function (index) { return { type: 'text/html; charset=utf-8', csp: pageHtml.cspFor(index.typeface), body: pageIndex.indexPage(index) }; },
  '/feed.xml': function (index, origin) { return { type: 'application/rss+xml; charset=utf-8', csp: FILE_CSP, body: pageIndex.feed(Object.assign({ origin: origin }, index)) }; },
  '/sitemap.xml': function (index, origin) { return { type: 'application/xml; charset=utf-8', csp: FILE_CSP, body: pageIndex.sitemap(Object.assign({ origin: origin }, index)) }; }
};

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

/** The public page at a path, answered in full: the page, 301 to where it moved, 410 Gone, or 404. */
function pageAt(req, res, path, published) {
  var m = PUBLIC_PATH.exec(path);
  var found = m ? published(m[1], m[2]) : null;
  if (!found) throw new HttpError(404, 'not_found');
  if (found.gone) throw new HttpError(410, 'gone');
  if (found.moved) {
    moved(res, found.moved);
    return;
  }
  res.setHeader('Content-Security-Policy', pageHtml.cspFor(found.typeface));
  noindex(res, found.hideFromSearch);
  send(req, res, { 'Content-Type': 'text/html; charset=utf-8' }, pageHtml.page(found));
}

/** An image a published page shows, under its own policy; readable by the page, whose origin the sandbox makes opaque. */
function imageAt(req, res, wanted, image) {
  var found = image(wanted.hash, wanted.ext);
  if (!found) throw new HttpError(404, 'not_found');
  var etag = '"' + wanted.hash + '"';
  res.setHeader('Content-Security-Policy', FILE_CSP);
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

/** A writer's index, its feed or its sitemap, answered in full: 301 from an old @name, 404 while off. */
function indexAt(req, res, m, reads) {
  var found = reads.index(m[1]);
  if (!found) throw new HttpError(404, 'not_found');
  var file = m[2] || '';
  if (found.moved) {
    moved(res, found.moved + file);
    return;
  }
  var made = INDEX_FILES[file](found, reads.origin);
  res.setHeader('Content-Security-Policy', made.csp);
  noindex(res, pageIndex.indexHidden(found.pages));
  send(req, res, { 'Content-Type': made.type }, made.body);
}

/** The public reads by path: a face's file, an image, an index (or its feed or sitemap), or a page. */
function publicRoute(reads) {
  return function (req, res) {
    var path = new URL(req.url, 'http://x').pathname;
    var font = pageFonts.pathOf(path);
    var wanted = pageImages.pathOf(path);
    var index = INDEX_PATH.exec(path);
    if (font) fontAt(req, res, font, reads.fonts);
    else if (wanted) imageAt(req, res, wanted, reads.image);
    else if (index) indexAt(req, res, index, reads);
    else pageAt(req, res, path, reads.published);
  };
}

function pagesRoutes(options) {
  var pages = options.pages;
  var sessions = options.sessions;

  function who(req) {
    var user = sessions.user(req);
    if (!user) throw new HttpError(401, 'not_signed_in');
    return user.id;
  }

  /** A change by a signed-in person, within their limit. */
  function changer(req) {
    var userId = who(req);
    var wait = options.limit.take(userId);
    if (wait) throw new HttpError(429, 'too_many_requests', wait);
    return userId;
  }

  return {
    routes: {
      '/api/pages': {
        GET: function (req) {
          var userId = who(req);
          return { json: { handle: pages.handle(userId), index: pages.indexOn(userId), typeface: pages.typeface(userId), pages: pages.list(userId) } };
        },
        POST: async function (req) {
          var userId = changer(req);
          var done = pages.publish(userId, await http.readJson(req, PAGE_LIMIT));
          return { status: done.created ? 201 : 200, json: { page: done.page } };
        }
      },
      '/api/pages/handle': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = await http.readJson(req, HANDLE_LIMIT);
          if (Object.keys(body).join() !== 'handle') throw new HttpError(400, 'bad_handle');
          return { json: { handle: pages.claim(userId, body.handle) } };
        }
      },
      '/api/pages/page': {
        PUT: async function (req) {
          var userId = changer(req);
          var draftId = new URL(req.url, 'http://x').searchParams.get('draftId');
          return { json: { page: pages.change(userId, draftId, await http.readJson(req, CHANGE_LIMIT)) } };
        },
        DELETE: function (req) {
          var userId = changer(req);
          return { json: { page: pages.unpublish(userId, new URL(req.url, 'http://x').searchParams.get('draftId')) } };
        }
      },
      '/api/pages/index': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = await http.readJson(req, INDEX_LIMIT);
          if (Object.keys(body).join() !== 'on') throw new HttpError(400, 'bad_index');
          return { json: { index: pages.setIndex(userId, body.on) } };
        }
      },
      '/api/pages/typeface': {
        PUT: async function (req) {
          var userId = changer(req);
          var body = await http.readJson(req, TYPEFACE_LIMIT);
          if (Object.keys(body).join() !== 'typeface') throw new HttpError(400, 'bad_typeface');
          return { json: { typeface: pages.setTypeface(userId, body.typeface) } };
        }
      }
    },
    // Only the public reads go in: nothing here can reach a session or another store.
    prefixes: { '/@': { GET: publicRoute({ published: pages.published, image: pages.image, index: pages.index, origin: options.origin, fonts: options.fonts || pageFonts.createFonts('') }) } }
  };
}

module.exports = { pagesRoutes: pagesRoutes };
