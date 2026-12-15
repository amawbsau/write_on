'use strict';

// Publishing pages over HTTP (issue #158, PP1; docs/adr/0023). The API needs a session and acts
// only on the signed-in person's own @name and pages (pages.js); changes have passed app.js's CSRF
// check and are limited per person. The public page is a prefix route given only the pages store's
// public read: it reads no session, sets no cookie and answers under its own policy (no script).
//
//   GET    /api/pages                               -> { handle, pages }   handle null until claimed
//   PUT    /api/pages/handle  { handle }            -> { handle }   once; 409 handle_taken, handle_set
//   POST   /api/pages  { draftId, title, slug, html } -> 201 { page } new, 200 { page } published again
//   DELETE /api/pages/page?draftId=                 -> { page }   state 'gone': the address answers 410
//   GET    /@handle/slug                            -> the page; 410 once unpublished; 404 otherwise
var http = require('./http.js');
var pageHtml = require('./page-html.js');

var HttpError = http.HttpError;
var HANDLE_LIMIT = 1024;
var PAGE_LIMIT = 1536 * 1024;
var PUBLIC_PATH = /^\/@([a-z0-9-]+)\/([a-z0-9-]+)$/;

/** The public page at a path, answered in full: the page, 410 Gone, or 404. */
function publicPage(published) {
  return function (req, res) {
    var m = PUBLIC_PATH.exec(new URL(req.url, 'http://x').pathname);
    var found = m ? published(m[1], m[2]) : null;
    if (!found) throw new HttpError(404, 'not_found');
    if (found.gone) throw new HttpError(410, 'gone');
    var body = pageHtml.page(found);
    res.setHeader('Content-Security-Policy', pageHtml.CSP);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : body);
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
        DELETE: function (req) {
          var userId = changer(req);
          return { json: { page: pages.unpublish(userId, new URL(req.url, 'http://x').searchParams.get('draftId')) } };
        }
      }
    },
    // Only the public read goes in: nothing here can reach a session or another store.
    prefixes: { '/@': { GET: publicPage(pages.published) } }
  };
}

module.exports = { pagesRoutes: pagesRoutes };
