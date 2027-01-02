'use strict';

// The public static files, the page and the drawing bundle, sent compressed (docs/adr/0006,
// amended 2 January 2027): Brotli to a browser that accepts it, else gzip, else as they are.
// Each form is made once, in memory, after the server is listening; until it is ready the best
// one there is goes out. Only these files: nothing under /api is ever compressed, as compressing
// a writer's words or a token beside text someone else chose can leak them (BREACH).
var crypto = require('node:crypto');
var stream = require('node:stream');
var zlib = require('node:zlib');

// The coding as HTTP names it, best first, with the ending of its etag. Not `-gzip`: Caddy takes
// that ending off If-None-Match, and the copy a browser kept would never be found again.
var CODINGS = { br: '.br', gzip: '.gz' };
// Made in this order, every file in one before any in the next: gzip takes a moment, Brotli seconds.
var MAKE = ['gzip', 'br'];
// A file goes to the compressor in slices, so that stopping waits for one slice, not the file.
var SLICE = 64 * 1024;

var ENCODERS = {
  gzip: function () { return zlib.createGzip({ level: 9 }); },
  br: function (size) {
    var params = {};
    params[zlib.constants.BROTLI_PARAM_QUALITY] = zlib.constants.BROTLI_MAX_QUALITY;
    params[zlib.constants.BROTLI_PARAM_SIZE_HINT] = size;
    return zlib.createBrotliCompress({ params: params });
  }
};

/** A file to serve: its type, its bytes, the hash its etags are made of, and the compressed forms as they're made. */
function staticFile(type, body) {
  return { type: type, body: body, hash: crypto.createHash('sha256').update(body).digest('base64'), forms: {} };
}

function etagOf(file, coding) {
  return '"' + file.hash + (coding ? CODINGS[coding] : '') + '"';
}

/** Accept-Encoding as { coding: weight }. */
function weights(header) {
  var found = {};
  String(header || '').toLowerCase().split(',').forEach(function (part) {
    var fields = part.split(';').map(function (field) { return field.trim(); });
    var q = fields.slice(1).filter(function (field) { return field.startsWith('q='); })[0];
    found[fields[0] === 'x-gzip' ? 'gzip' : fields[0]] = q === undefined ? 1 : Number(q.slice(2)) || 0;
  });
  return found;
}

/** The best form there is that the request accepts, or null for the file as it is. */
function chosen(file, header) {
  var accepted = weights(header);
  var coding = Object.keys(CODINGS).filter(function (name) {
    var weight = name in accepted ? accepted[name] : accepted['*'];
    return file.forms[name] !== undefined && weight > 0;
  })[0];
  return coding || null;
}

/**
 * The etag in If-None-Match that names a form of this file, if any: also of one not made yet, and the
 * plain one a browser kept from before there were others. Any of them is the file as it is now.
 */
function held(file, header) {
  var ours = [null].concat(Object.keys(CODINGS)).map(function (coding) { return etagOf(file, coding); });
  return String(header || '').split(',')
    .map(function (tag) { return tag.trim().replace(/^W\//, ''); })
    .filter(function (tag) { return ours.indexOf(tag) !== -1; })[0];
}

/** Answers a GET or HEAD for the file: 304 for a copy that is still good, else 200 in the best form. */
function serve(file, req, res) {
  var kept = held(file, req.headers['if-none-match']);
  var coding = chosen(file, req.headers['accept-encoding']);
  var headers = { ETag: kept || etagOf(file, coding), 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (kept) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  var body = coding ? file.forms[coding] : file.body;
  headers['Content-Type'] = file.type;
  headers['Content-Length'] = body.length;
  if (coding) headers['Content-Encoding'] = coding;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function* slices(body) {
  for (var at = 0; at < body.length; at += SLICE) yield body.subarray(at, at + SLICE);
}

/** `body` in one coding, off the main thread. */
async function encoded(coding, body, signal) {
  var chunks = [];
  await stream.promises.pipeline(stream.Readable.from(slices(body)), ENCODERS[coding](body.length), async function (out) {
    for await (var chunk of out) chunks.push(chunk);
  }, { signal: signal });
  return Buffer.concat(chunks);
}

async function make(files, signal) {
  for (var coding of MAKE) {
    for (var file of files) {
      var out = await encoded(coding, file.body, signal);
      // A very small file comes out larger than it went in.
      if (out.length < file.body.length) file.forms[coding] = out;
    }
  }
}

/** Makes the files' compressed forms, one at a time: `done` resolves to true, or to false once `stop` is called. */
function compress(files) {
  var stopping = new AbortController();
  var done = make(files, stopping.signal).then(
    function () { return true; },
    function (err) {
      if (stopping.signal.aborted) return false;
      throw err;
    });
  return { done: done, stop: function () { stopping.abort(); } };
}

module.exports = { staticFile: staticFile, serve: serve, compress: compress };
