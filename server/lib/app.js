'use strict';

// The request handler (docs/adr/0006, W1): the built page at /, /api/health, and nothing else
// yet. Every response carries the security headers; each request is logged once, by path only.
var crypto = require('node:crypto');
var securityHeaders = require('./headers.js').securityHeaders;

var READ = ['GET', 'HEAD'];

function send(res, status, type, body, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }, headers));
  res.end(body);
}

/** An error in the form its path expects: JSON under /api/, plain text elsewhere. */
function sendError(res, path, status, code, text) {
  if (path.startsWith('/api/')) send(res, status, 'application/json; charset=utf-8', JSON.stringify({ error: code }));
  else send(res, status, 'text/plain; charset=utf-8', text);
}

/** The path of a request URL, or null when it isn't one (`//`, for instance). */
function pathOf(url) {
  return URL.canParse(url, 'http://x') ? new URL(url, 'http://x').pathname : null;
}

function createApp(options) {
  var page = options.page;
  var etag = '"' + crypto.createHash('sha256').update(page).digest('base64') + '"';
  var health = JSON.stringify({ status: 'ok', version: options.version });
  var headers = securityHeaders(options.config.origin);
  var log = options.log;
  var clock = options.clock || Date.now;

  var routes = {
    '/': function (req, res) {
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': page.length, ETag: etag, 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : page);
    },
    '/api/health': function (req, res) {
      send(res, 200, 'application/json; charset=utf-8', req.method === 'HEAD' ? '' : health, { 'Cache-Control': 'no-store' });
    }
  };

  function dispatch(req, res, path) {
    if (path === null) return sendError(res, '', 400, 'bad_request', 'Bad request');
    var route = Object.prototype.hasOwnProperty.call(routes, path) ? routes[path] : null;
    if (!route) return sendError(res, path, 404, 'not_found', 'Not found');
    if (READ.indexOf(req.method) === -1) {
      res.setHeader('Allow', READ.join(', '));
      return sendError(res, path, 405, 'method_not_allowed', 'Method not allowed');
    }
    return route(req, res);
  }

  return function handle(req, res) {
    var started = clock();
    var path = pathOf(req.url);
    Object.keys(headers).forEach(function (name) { res.setHeader(name, headers[name]); });
    try {
      dispatch(req, res, path);
    } catch (err) {
      log.error('request failed', { method: req.method, path: path, error: err });
      if (res.headersSent) res.destroy();
      else send(res, 500, 'text/plain; charset=utf-8', 'Server error');
      return;
    }
    log.info('request', { method: req.method, path: path === null ? '(not a URL)' : path, status: res.statusCode, ms: clock() - started });
  };
}

module.exports = { createApp: createApp };
