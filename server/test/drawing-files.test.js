'use strict';

// The drawing bundle, served from the app's own origin (docs/adr/0044): its three files, read
// once at start from the folder beside the page, at /drawing/…, revalidated by ETag. A server
// without the folder starts and serves no drawing routes: the page then says where drawings
// can be edited.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var drawing = require('../lib/drawing-files.js');

var CODE = Buffer.from('window.WriteOnDrawing={};');

function folder(files) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-drawing-'));
  Object.keys(files).forEach(function (name) { fs.writeFileSync(path.join(dir, name), files[name]); });
  return dir;
}

function manifestFor(code) {
  return JSON.stringify({ bundle: 'write-on-drawing.js', sha256: crypto.createHash('sha256').update(code).digest('hex') });
}

function whole() {
  return folder({ 'write-on-drawing.js': CODE, 'THIRD-PARTY-LICENSES.txt': 'MIT…', 'manifest.json': manifestFor(CODE) });
}

function reply() {
  return {
    status: 0, headers: null, body: null,
    writeHead: function (status, headers) { this.status = status; this.headers = headers; },
    end: function (body) { this.body = body; }
  };
}

test('the bundle\'s files are read from its folder, each with its type', function () {
  var files = drawing.readDrawing(whole());
  assert.deepEqual(Object.keys(files).sort(), ['THIRD-PARTY-LICENSES.txt', 'manifest.json', 'write-on-drawing.js']);
  assert.equal(files['write-on-drawing.js'].type, 'text/javascript; charset=utf-8');
  assert.equal(files['THIRD-PARTY-LICENSES.txt'].type, 'text/plain; charset=utf-8');
  assert.equal(files['manifest.json'].type, 'application/json; charset=utf-8');
  assert.ok(files['write-on-drawing.js'].body.equals(CODE));
});

test('a server with no drawing folder has no drawing files', function () {
  assert.equal(drawing.readDrawing(path.join(os.tmpdir(), 'write-on-no-such-folder')), null);
  assert.deepEqual(drawing.drawingRoutes(null), {});
});

test('a folder missing one of its files, or whose bundle is not the one its manifest names, stops the start', function () {
  assert.throws(function () { drawing.readDrawing(folder({ 'manifest.json': manifestFor(CODE) })); }, /drawing bundle is incomplete: .*write-on-drawing\.js is missing/);
  var other = folder({ 'write-on-drawing.js': 'changed', 'THIRD-PARTY-LICENSES.txt': '', 'manifest.json': manifestFor(CODE) });
  assert.throws(function () { drawing.readDrawing(other); }, /write-on-drawing\.js is not the build its manifest names/);
});

test('each file has a route under /drawing/ that serves it, revalidated on each use', function () {
  var routes = drawing.drawingRoutes(drawing.readDrawing(whole()));
  assert.deepEqual(Object.keys(routes).sort(), ['/drawing/THIRD-PARTY-LICENSES.txt', '/drawing/manifest.json', '/drawing/write-on-drawing.js']);
  var res = reply();
  routes['/drawing/write-on-drawing.js'].GET({ method: 'GET', headers: {} }, res);
  assert.equal(res.status, 200);
  assert.equal(res.headers['Content-Type'], 'text/javascript; charset=utf-8');
  assert.equal(res.headers['Content-Length'], CODE.length);
  assert.equal(res.headers['Cache-Control'], 'no-cache');
  assert.match(res.headers.ETag, /^"[A-Za-z0-9+/=]+"$/);
  assert.ok(res.body.equals(CODE));
  assert.deepEqual(Object.keys(routes['/drawing/write-on-drawing.js']), ['GET'], 'nothing but GET (and HEAD, which the app answers from GET)');
});

test('HEAD gets the headers alone, and an unchanged file a 304', function () {
  var routes = drawing.drawingRoutes(drawing.readDrawing(whole()));
  var head = reply();
  routes['/drawing/write-on-drawing.js'].GET({ method: 'HEAD', headers: {} }, head);
  assert.equal(head.status, 200);
  assert.equal(head.body, undefined);
  var again = reply();
  routes['/drawing/write-on-drawing.js'].GET({ method: 'GET', headers: { 'if-none-match': head.headers.ETag } }, again);
  assert.equal(again.status, 304);
  assert.equal(again.body, undefined);
});
