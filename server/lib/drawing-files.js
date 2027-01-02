'use strict';

// The drawing bundle on the app's own origin (docs/adr/0044): the three files of drawing/,
// read once at start like the page, and a route for each under /drawing/. The page loads the
// bundle only when a drawing is opened; `script-src 'self'` already allows it, so the security
// headers don't change. A server whose folder is absent serves none of it, and the page says
// where drawings can be edited instead.
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var staticFiles = require('./static-files.js');

var BUNDLE = 'write-on-drawing.js';
var TYPES = {
  'write-on-drawing.js': 'text/javascript; charset=utf-8',
  'THIRD-PARTY-LICENSES.txt': 'text/plain; charset=utf-8',
  'manifest.json': 'application/json; charset=utf-8'
};

/** The bundle's files by name (static-files.js), or null when the folder isn't there. */
function readDrawing(dir) {
  if (!fs.existsSync(dir)) return null;
  var files = {};
  Object.keys(TYPES).forEach(function (name) {
    var file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error('The drawing bundle is incomplete: ' + file + ' is missing');
    files[name] = staticFiles.staticFile(TYPES[name], fs.readFileSync(file));
  });
  if (JSON.parse(files['manifest.json'].body.toString('utf8')).sha256 !== crypto.createHash('sha256').update(files[BUNDLE].body).digest('hex')) {
    throw new Error('The drawing bundle is incomplete: ' + path.join(dir, BUNDLE) + ' is not the build its manifest names');
  }
  return files;
}

/** The routes for the bundle's files; none when there is no bundle. */
function drawingRoutes(files) {
  var routes = {};
  Object.keys(files || {}).forEach(function (name) {
    routes['/drawing/' + name] = { GET: function (req, res) { staticFiles.serve(files[name], req, res); } };
  });
  return routes;
}

module.exports = { readDrawing: readDrawing, drawingRoutes: drawingRoutes };
