'use strict';

// Publishing pages over HTTP (issue #158, PP1 and PP2; docs/adr/0023, 0024). The API needs a session
// and acts only on the signed-in person's own @name and pages (pages.js); changes have passed app.js's
// CSRF check and are limited per person. The public pages and images are a prefix route given only the
// pages store's two public reads: they read no session, set no cookie and answer under their own
// policies (no script).
//
//   GET    /api/pages                               -> { handle, pages }   handle null until claimed
//   PUT    /api/pages/handle  { handle }            -> { handle }   claims it, or changes it (old one redirects)
//   POST   /api/pages  { draftId, title, slug, html, images?, hideFromSearch? }
//                                                   -> 201 { page } new, 200 { page } published again
//   PUT    /api/pages/page?draftId=  { slug, hideFromSearch } -> { page }   409 slug_taken
//   DELETE /api/pages/page?draftId=                 -> { page }   state 'gone': the address answers 410
//   GET    /@handle/slug                            -> the page; 301 from an old address; 410 once unpublished; 404
//   GET    /@/images/<sha256>.<ext>                 -> an image a published page shows; 404 otherwise
var http = require('./http.js');
var pageHtml = require('./page-html.js');
var pageImages = require('./page-images.js');

var HttpError = http.HttpError;
var HANDLE_LIMIT = 1024;
var CHANGE_LIMIT = 1024;
// The HTML (1.5 MiB with room) and the images as base64 (four bytes for every three).
var PAGE_LIMIT = 1536 * 1024 + Math.ceil(pageImages.PAGE_MAX / 3) * 4 + 64 * 1024;
var PUBLIC_PATH = /^\/@([a-z0-9-]+)\/([a-z0-9-]+)$/;
// An image answers only as an image, and never as a page of its own.
var IMAGE_CSP = "default-src 'none'; sandbox";

function noindex(res, hidden) {
  if (hidden) res.setHeader('X-Robots-Tag', 'noindex');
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
    res.writeHead(301, { Location: found.moved, 'Content-Length': 0, 'Cache-Control': 'no-cache' });
    res.end();
    return;
  }
  res.setHeader('Content-Security-Policy', pageHtml.CSP);
  noindex(res, found.hideFromSearch);
  send(req, res, { 'Content-Type': 'text/html; charset=utf-8' }, pageHtml.page(found));
}

/** An image a published page shows, under its own policy; readable by the page, whose origin the sandbox makes opaque. */
function imageAt(req, res, wanted, image) {
  var found = image(wanted.hash, wanted.ext);
  if (!found) throw new HttpError(404, 'not_found');
  var etag = '"' + wanted.hash + '"';
  res.setHeader('Content-Security-Policy', IMAGE_CSP);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  noindex(res, found.hideFromSearch);
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
    res.end();
    return;
  }
  send(req, res, { 'Content-Type': found.type, ETag: etag }, found.data);
}

/** The public reads by path: an image, or a page. */
function publicRoute(reads) {
  return function (req, res) {
    var path = new URL(req.url, 'http://x').pathname;
    var wanted = pageImages.pathOf(path);
    if (wanted) imageAt(req, res, wanted, reads.image);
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
          return { json: { handle: pages.handle(userId), pages: pages.list(userId) } };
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
      }
    },
    // Only the public reads go in: nothing here can reach a session or another store.
    prefixes: { '/@': { GET: publicRoute({ published: pages.published, image: pages.image }) } }
  };
}

module.exports = { pagesRoutes: pagesRoutes };
