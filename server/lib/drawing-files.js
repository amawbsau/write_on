'use strict';

// The drawing bundle on the app's own origin (docs/adr/0044): the three files of drawing/,
// read once at start like the page, and a route for each under /drawing/. The page loads the
// bundle only when a drawing is opened; `script-src 'self'` already allows it, so the security
// headers don't change. A server whose folder is absent serves none of it, and the page says
// where drawings can be edited instead.
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');

var BUNDLE = 'write-on-drawing.js';
var TYPES = {
  'write-on-drawing.js': 'text/javascript; charset=utf-8',
  'THIRD-PARTY-LICENSES.txt': 'text/plain; charset=utf-8',
  'manifest.json': 'application/json; charset=utf-8'
};

function digest(body, encoding) {
  return crypto.createHash('sha256').update(body).digest(encoding);
}

/** The bundle's files by name ({ type, body, etag }), or null when the folder isn't there. */
function readDrawing(dir) {
  if (!fs.existsSync(dir)) return null;
  var files = {};
  Object.keys(TYPES).forEach(function (name) {
    var file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error('The drawing bundle is incomplete: ' + file + ' is missing');
    var body = fs.readFileSync(file);
    files[name] = { type: TYPES[name], body: body, etag: '"' + digest(body, 'base64') + '"' };
  });
  if (JSON.parse(files['manifest.json'].body.toString('utf8')).sha256 !== digest(files[BUNDLE].body, 'hex')) {
    throw new Error('The drawing bundle is incomplete: ' + path.join(dir, BUNDLE) + ' is not the build its manifest names');
  }
  return files;
}

function serve(file) {
  return function (req, res) {
    var headers = { ETag: file.etag, 'Cache-Control': 'no-cache' };
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    res.writeHead(200, Object.assign({ 'Content-Type': file.type, 'Content-Length': file.body.length }, headers));
    res.end(req.method === 'HEAD' ? undefined : file.body);
  };
}

/** The routes for the bundle's files; none when there is no bundle. */
function drawingRoutes(files) {
  var routes = {};
  Object.keys(files || {}).forEach(function (name) {
    routes['/drawing/' + name] = { GET: serve(files[name]) };
  });
  return routes;
}

module.exports = { readDrawing: readDrawing, drawingRoutes: drawingRoutes };
