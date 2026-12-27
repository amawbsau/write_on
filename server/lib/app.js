'use strict';

// The request handler (docs/adr/0006): the built page at /, /api/health, and the routes it is
// given (auth-routes.js), and routes by prefix for paths that carry names (`/@name/slug`,
// pages-routes.js), tried only when no route matches exactly. A request for a writer's subdomain (issue #175)
// goes to that route alone (`options.site`, from its Host), never to any other. Each route lists its methods; GET also answers HEAD. A request that
// changes anything must come from the app's own origin and carry X-Write-On: 1 (CSRF): another
// site can't add that header without a CORS preflight, which this server never grants. Every
// response carries the security headers, the page's with its own script by hash; each request is logged once, by path only.
var crypto = require('node:crypto');
var pagePolicy = require('./headers.js').pagePolicy;
var securityHeaders = require('./headers.js').securityHeaders;
var HttpError = require('./http.js').HttpError;

var SAFE = ['GET', 'HEAD'];
var JSON_TYPE = 'application/json; charset=utf-8';
var TEXT = { 400: 'Bad request', 403: 'Forbidden', 404: 'Not found', 405: 'Method not allowed', 410: 'Gone', 500: 'Server error' };

function send(res, status, type, body, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }, headers));
  res.end(body);
}

/** An error in the form its path expects: JSON under /api/, plain text elsewhere. */
function sendError(res, path, err) {
  if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter));
  if (path.startsWith('/api/')) send(res, err.status, JSON_TYPE, JSON.stringify({ error: err.code }), { 'Cache-Control': 'no-store' });
  else send(res, err.status, 'text/plain; charset=utf-8', TEXT[err.status] || err.code);
}

/** A route's JSON result: { status, json, cookie }. */
function sendResult(res, result) {
  var headers = { 'Cache-Control': 'no-store' };
  if (result.cookie) headers['Set-Cookie'] = result.cookie;
  send(res, result.status || 200, JSON_TYPE, JSON.stringify(result.json), headers);
}

/** The path of a request URL, or null when it isn't one (`//`, for instance). */
function pathOf(url) {
  return URL.canParse(url, 'http://x') ? new URL(url, 'http://x').pathname : null;
}

function allowed(route) {
  var methods = Object.keys(route);
  return route.GET ? methods.concat('HEAD') : methods;
}

function createApp(options) {
  var page = options.page;
  var origin = options.config.origin;
  var etag = '"' + crypto.createHash('sha256').update(page).digest('base64') + '"';
  var policy = pagePolicy(page);
  var health = JSON.stringify({ status: 'ok', version: options.version });
  var headers = securityHeaders(origin);
  var log = options.log;
  var clock = options.clock || Date.now;

  var routes = Object.assign({
    '/': {
      GET: function (req, res) {
        // On the 304 too: a browser puts its headers in place of those it kept with its copy.
        res.setHeader('Content-Security-Policy', policy);
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': page.length, ETag: etag, 'Cache-Control': 'no-cache' });
        res.end(req.method === 'HEAD' ? undefined : page);
      }
    },
    '/api/health': {
      GET: function (req, res) {
        send(res, 200, JSON_TYPE, req.method === 'HEAD' ? '' : health, { 'Cache-Control': 'no-store' });
      }
    }
  }, options.routes);
  var prefixes = options.prefixes || {};

  function fromThisApp(req) {
    return req.headers.origin === origin && req.headers['x-write-on'] === '1';
  }

  /** The route for a path: its own, else the first prefix it starts with, else null. */
  function routeFor(path) {
    if (Object.prototype.hasOwnProperty.call(routes, path)) return routes[path];
    var prefix = Object.keys(prefixes).filter(function (p) { return path.startsWith(p); })[0];
    return prefix ? prefixes[prefix] : null;
  }

  /** A writer's subdomain's route (issue #175), which answers GET and HEAD only, and nothing else. */
  function siteFor(req) {
    var route = options.site ? options.site(req.headers.host) : null;
    if (route && SAFE.indexOf(req.method) === -1) throw new HttpError(404, 'not_found');
    return route;
  }

  /** The handler for a request, or the HttpError that answers it instead. */
  function handlerFor(req, path) {
    if (path === null) throw new HttpError(400, 'bad_request');
    var route = siteFor(req) || routeFor(path);
    if (!route) throw new HttpError(404, 'not_found');
    var method = req.method === 'HEAD' ? 'GET' : req.method;
    var handler = Object.prototype.hasOwnProperty.call(route, method) ? route[method] : null;
    if (!handler) {
      throw Object.assign(new HttpError(405, 'method_not_allowed'), { allow: allowed(route) });
    }
    if (SAFE.indexOf(req.method) === -1 && !fromThisApp(req)) throw new HttpError(403, 'cross_site');
    return handler;
  }

  return function handle(req, res) {
    var started = clock();
    var path = pathOf(req.url);
    Object.keys(headers).forEach(function (name) { res.setHeader(name, headers[name]); });

    function logged() {
      log.info('request', { method: req.method, path: path === null ? '(not a URL)' : path, status: res.statusCode, ms: clock() - started });
    }
    function done(result) {
      if (result) sendResult(res, result);
      logged();
    }
    function failed(err) {
      if (err instanceof HttpError) {
        if (err.allow) res.setHeader('Allow', err.allow.join(', '));
        sendError(res, path || '', err);
        return logged();
      }
      log.error('request failed', { method: req.method, path: path, error: err });
      if (res.headersSent) res.destroy();
      else sendError(res, path || '', new HttpError(500, 'server_error'));
    }

    var result;
    try {
      result = handlerFor(req, path)(req, res);
    } catch (err) {
      return failed(err);
    }
    if (result && typeof result.then === 'function') return result.then(done).catch(failed);
    return done(result);
  };
}

module.exports = { createApp: createApp };
