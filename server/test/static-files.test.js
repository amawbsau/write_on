'use strict';

// The public static files (the page and the drawing bundle) sent as Brotli to a browser that
// accepts it, else gzip, else as they are (docs/adr/0006, amended 2 January 2027). Each form is
// made once, and until it is ready the best one there is goes out.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var zlib = require('node:zlib');
var staticFiles = require('../lib/static-files.js');

// Words that compress well, and enough of them to take more than one slice.
var BODY = Buffer.from('<!doctype html><title>drafti.ng</title>' + 'words upon words, '.repeat(40000));
var TYPE = 'text/html; charset=utf-8';
var TAG = crypto.createHash('sha256').update(BODY).digest('base64');

function file() { return staticFiles.staticFile(TYPE, BODY); }

async function ready(body) {
  var made = staticFiles.staticFile(TYPE, body || BODY);
  assert.equal(await staticFiles.compress([made]).done, true);
  return made;
}

/** What `serve` answers a request with these headers. */
function answer(served, headers, method) {
  var res = {
    status: 0, headers: null, body: undefined,
    writeHead: function (status, sent) { this.status = status; this.headers = sent; },
    end: function (body) { this.body = body; }
  };
  staticFiles.serve(served, { method: method || 'GET', headers: headers || {} }, res);
  return res;
}

var DECODE = {
  br: function (body) { return zlib.brotliDecompressSync(body); },
  gzip: function (body) { return zlib.gunzipSync(body); },
  identity: function (body) { return body; }
};
var ACCEPT = { br: 'gzip, deflate, br, zstd', gzip: 'gzip, deflate', identity: undefined };
var ETAGS = { br: '"' + TAG + '.br"', gzip: '"' + TAG + '.gz"', identity: '"' + TAG + '"' };

test('each form decodes to the file byte for byte, with the length of what is sent and its own etag', async function () {
  var served = await ready();
  Object.keys(ACCEPT).forEach(function (form) {
    var res = answer(served, { 'accept-encoding': ACCEPT[form] });
    assert.equal(res.status, 200, form);
    assert.ok(DECODE[form](res.body).equals(BODY), form);
    assert.equal(res.headers['Content-Encoding'], form === 'identity' ? undefined : form);
    assert.equal(res.headers['Content-Length'], res.body.length, form);
    assert.equal(res.headers['Content-Type'], TYPE, form);
    assert.equal(res.headers['Cache-Control'], 'no-cache', form);
    assert.equal(res.headers.Vary, 'Accept-Encoding', form);
    assert.equal(res.headers.ETag, ETAGS[form], form);
  });
  assert.ok(answer(served, { 'accept-encoding': 'br' }).body.length < answer(served, { 'accept-encoding': 'gzip' }).body.length);
});

test('Accept-Encoding is read as it is written: weights, *, identity, and nothing at all', async function () {
  var served = await ready();
  [
    [undefined, undefined], ['', undefined], ['identity', undefined], ['deflate, zstd', undefined],
    ['br', 'br'], ['BR;Q=1.0', 'br'], ['gzip;q=0.5, br;q=0.1', 'br'], ['*', 'br'], ['x-gzip', 'gzip'],
    ['br;q=0, gzip', 'gzip'], ['br;q=0.000, gzip ; q=0.8', 'gzip'], ['br;q=0, *', 'gzip'],
    ['br;q=0, gzip;q=0', undefined], ['*;q=0', undefined], ['identity;q=0', undefined],
    ['br;q=nonsense, gzip', 'gzip'], ['gzip, *;q=0', 'gzip']
  ].forEach(function (pair) {
    var headers = pair[0] === undefined ? {} : { 'accept-encoding': pair[0] };
    assert.equal(answer(served, headers).headers['Content-Encoding'], pair[1], JSON.stringify(pair[0]));
  });
});

test('a cached copy of any form is answered 304 with its own etag and no body', async function () {
  var served = await ready();
  Object.keys(ACCEPT).forEach(function (form) {
    var res = answer(served, { 'accept-encoding': ACCEPT[form], 'if-none-match': ETAGS[form] });
    assert.equal(res.status, 304, form);
    assert.equal(res.body, undefined, form);
    assert.deepEqual(res.headers, { ETag: ETAGS[form], 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' }, form);
  });
  // The etag a browser kept from before the forms were made is the plain one still.
  var old = answer(served, { 'accept-encoding': ACCEPT.br, 'if-none-match': ETAGS.identity });
  assert.deepEqual([old.status, old.headers.ETag], [304, ETAGS.identity]);
  assert.equal(answer(served, { 'if-none-match': 'W/' + ETAGS.br }).status, 304, 'a proxy may weaken it');
  assert.equal(answer(served, { 'if-none-match': '"other", ' + ETAGS.gzip }).headers.ETag, ETAGS.gzip);
  var other = answer(served, { 'accept-encoding': 'br', 'if-none-match': '"something-else"' });
  assert.deepEqual([other.status, other.headers['Content-Encoding']], [200, 'br']);
});

test('before a form is ready the plain file goes, or gzip once that is; the etag is of what went', function () {
  var served = file();
  var res = answer(served, { 'accept-encoding': ACCEPT.br });
  assert.equal(res.headers['Content-Encoding'], undefined);
  assert.equal(res.headers.ETag, ETAGS.identity);
  assert.ok(res.body.equals(BODY));
  served.forms.gzip = zlib.gzipSync(BODY);
  var quicker = answer(served, { 'accept-encoding': ACCEPT.br });
  assert.deepEqual([quicker.headers['Content-Encoding'], quicker.headers.ETag], ['gzip', ETAGS.gzip]);
  // A copy kept from before a restart is still good while the server makes that form again.
  assert.equal(answer(served, { 'accept-encoding': ACCEPT.br, 'if-none-match': ETAGS.br }).status, 304);
});

test('HEAD gets the headers of the form it would be sent, and a Range the whole file', async function () {
  var served = await ready();
  var head = answer(served, { 'accept-encoding': 'br' }, 'HEAD');
  assert.equal(head.body, undefined);
  assert.equal(head.headers['Content-Length'], answer(served, { 'accept-encoding': 'br' }).body.length);
  assert.equal(head.headers['Content-Encoding'], 'br');
  var ranged = answer(served, { 'accept-encoding': 'br', range: 'bytes=0-9' });
  assert.equal(ranged.status, 200);
  assert.ok(DECODE.br(ranged.body).equals(BODY));
});

test('a file that compressing would not make smaller is sent as it is', async function () {
  var served = await ready(Buffer.from('<p>page</p>'));
  var res = answer(served, { 'accept-encoding': 'br, gzip' });
  assert.equal(res.headers['Content-Encoding'], undefined);
  assert.equal(String(res.body), '<p>page</p>');
});

test('every file has its gzip before any has its Brotli, which takes longer', async function () {
  var files = [file(), file()];
  var compression = staticFiles.compress(files);
  await new Promise(function (resolve) {
    (function look() {
      if (files[1].forms.gzip) resolve();
      else setImmediate(look);
    })();
  });
  assert.equal(files[0].forms.br, undefined);
  await compression.done;
  files.forEach(function (made) { assert.ok(made.forms.br && made.forms.gzip); });
});

test('stopped, it makes nothing more, and says it did not finish', async function () {
  var files = [file()];
  var compression = staticFiles.compress(files);
  compression.stop();
  assert.equal(await compression.done, false);
  assert.deepEqual(files[0].forms, {});
});
