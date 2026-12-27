'use strict';

// PDF from LaTeX over HTTP, against a running server and a compile worker on a Unix socket
// (docs/adr/0006, amendment "PDF from LaTeX"). The worker's pdfTeX is the stand-in
// (helpers/fake-tex.js); latex-run.test.js runs the real one against the walls. The tests named
// "security:" hold the owner's rules: signed in only, from this app only, rate-limited per
// person, and nothing of the source, the log or the error lines kept or logged.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var http = require('node:http');
var h = require('./helpers/server.js');
var worker = require('../lib/pdf-worker.js');
var createCompiler = require('../lib/latex-run.js').createCompiler;
var latex = require('../lib/latex.js');
var routes = require('../lib/pdf-routes.js');
var makeZip = require('./helpers/zip.js').makeZip;

var call = h.call;
var PDF = '/api/pdf';
var FAKE = require('./helpers/tex-stand-in.js');

var standIn = function (timeoutMs) { return createCompiler(Object.assign({}, FAKE, { timeoutMs: timeoutMs })); };

async function withWorker(compiler) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pdf-route-'));
  var socket = path.join(dir, 'pdf.sock');
  var lines = [];
  var log = { info: function (m, f) { lines.push(JSON.stringify(Object.assign({ msg: m }, f))); }, error: function (m, f) { lines.push(JSON.stringify(Object.assign({ msg: m }, f))); } };
  var server = await worker.listen(worker.createWorker({ compiler: compiler || standIn(30000), queue: latex.createQueue({ waiting: 3 }), log: log }), socket);
  return { socket: socket, lines: lines, close: function () { return new Promise(function (r) { server.close(r); }); } };
}

/** A POST to /api/pdf whose answer may be a PDF: { status, headers, body (Buffer) }. */
function post(s, body, cookie) {
  var payload = JSON.stringify(body);
  var headers = { 'Content-Type': 'application/json', Origin: h.ORIGIN, 'X-Write-On': '1', 'Content-Length': Buffer.byteLength(payload) };
  if (cookie) headers.Cookie = cookie;
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + PDF, { method: 'POST', headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

test('signed out, /api/pdf answers 401 and compiles nothing', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var res = await call(s, 'POST', PDF, { tex: '%FAKE ok\n' });
    assert.equal(res.status, 401);
    assert.deepEqual(res.json, { error: 'not_signed_in' });
    assert.equal(w.lines.length, 0);
  } finally { await s.running.close(); await w.close(); }
});

test('a signed-in writer\'s LaTeX comes back as a PDF download, never cached; the listening line says PDF is on', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await post(s, { tex: '%FAKE ok\n% my private words\n' }, c);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.equal(res.headers['content-disposition'], 'attachment; filename="draft.pdf"');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.headers['content-security-policy'], 'the security headers too');
    assert.ok(res.body.subarray(0, 5).equals(Buffer.from('%PDF-')));
    assert.equal(JSON.parse(s.lines[0]).pdf, 'on');
  } finally { await s.running.close(); await w.close(); }
});

test('LaTeX\'s errors come back as 422 with their lines; a timeout is 504', async function () {
  var w = await withWorker(standIn(3000));
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var failed = await call(s, 'POST', PDF, { tex: '%FAKE fail\n' }, { cookie: c });
    assert.equal(failed.status, 422);
    assert.deepEqual(failed.json, { error: 'latex_failed', lines: [{ line: 3, message: 'Undefined control sequence.' }] });
    var slow = await call(s, 'POST', PDF, { tex: '%FAKE loop\n' }, { cookie: c });
    assert.equal(slow.status, 504);
    assert.deepEqual(slow.json, { error: 'compile_timeout' });
  } finally { await s.running.close(); await w.close(); }
});

test('a worker reply that is not JSON (a proxy\'s 502 page) is 503 pdf_unavailable, not a 500', async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pdf-odd-'));
  var socket = path.join(dir, 'pdf.sock');
  var odd = http.createServer(function (req, res) { res.statusCode = 502; res.end('<html>Bad Gateway</html>'); });
  await new Promise(function (r) { odd.listen(socket, r); });
  var s = await h.server({ pdfSocket: socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'POST', PDF, { tex: 'x' }, { cookie: c });
    assert.equal(res.status, 503);
    assert.deepEqual(res.json, { error: 'pdf_unavailable' });
  } finally { await s.running.close(); await new Promise(function (r) { odd.close(r); }); }
});

test('a busy worker is 503 busy with Retry-After', async function () {
  var compiler = { compile: function () { return Promise.reject(Object.assign(new Error('busy'), { code: 'busy' })); } };
  var w = await withWorker(compiler);
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'POST', PDF, { tex: 'x' }, { cookie: c });
    assert.equal(res.status, 503);
    assert.deepEqual(res.json, { error: 'busy' });
    assert.equal(res.headers['retry-after'], '5');
  } finally { await s.running.close(); await w.close(); }
});

test('the page\'s zip export, as base64, comes back as a PDF made with its images', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var zip = makeZip([{ name: 'draft.tex', data: '%FAKE images\n' }, { name: 'images/a.png', data: 'PNG' }]);
    var res = await post(s, { zip: zip.toString('base64') }, c);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.match(res.body.toString(), /"a\.png","PNG"/);
  } finally { await s.running.close(); await w.close(); }
});

test('security: a zip-slip archive is refused with the worker\'s reason; a zip that isn\'t base64 is 400 bad_zip', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var slip = makeZip([{ name: 'draft.tex', data: '%FAKE ok\n' }, { name: '../../escape.png', data: 'x' }]);
    var res = await call(s, 'POST', PDF, { zip: slip.toString('base64') }, { cookie: c });
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'bad_zip');
    assert.match(res.json.reason, /not allowed/);
    assert.deepEqual((await call(s, 'POST', PDF, { zip: 'not base64!' }, { cookie: c })).json, { error: 'bad_zip' });
    assert.equal(w.lines.length, 0);
  } finally { await s.running.close(); await w.close(); }
});

test('a body without LaTeX is 400 bad_tex; one over 33 MiB is 413', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    assert.deepEqual((await call(s, 'POST', PDF, { text: 'x' }, { cookie: c })).json, { error: 'bad_tex' });
    assert.equal((await call(s, 'POST', PDF, { tex: 'x'.repeat(routes.BODY_LIMIT) }, { cookie: c })).status, 413);
  } finally { await s.running.close(); await w.close(); }
});

test('no worker configured, or none listening: 503 pdf_unavailable, and GET says it isn\'t available', async function () {
  var none = await h.server();
  var gone = await h.server({ pdfSocket: path.join(os.tmpdir(), 'write-on-no-such-worker.sock') });
  try {
    for (var s of [none, gone]) {
      var c = (await h.twoPeople(s)).bo;
      var res = await call(s, 'POST', PDF, { tex: '%FAKE ok\n' }, { cookie: c });
      assert.equal(res.status, 503);
      assert.deepEqual(res.json, { error: 'pdf_unavailable' });
      assert.deepEqual((await call(s, 'GET', PDF)).json, { available: false });
    }
  } finally { await none.running.close(); await gone.running.close(); }
});

test('GET /api/pdf says whether PDF is available, so the page knows whether to offer it', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var res = await call(s, 'GET', PDF);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { available: true });
  } finally { await s.running.close(); await w.close(); }
});

test('security: a request from another site is refused before anything is compiled', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'POST', PDF, { tex: '%FAKE ok\n' }, { cookie: c, crossSite: true });
    assert.equal(res.status, 403);
    assert.equal(w.lines.length, 0);
  } finally { await s.running.close(); await w.close(); }
});

test('security: compiles are limited per person; past the limit, 429 with Retry-After and nothing compiled', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket, limits: { pdf: { max: 2, windowMs: 60000 } } });
  try {
    var people = await h.twoPeople(s);
    assert.equal((await post(s, { tex: '%FAKE ok\n' }, people.bo)).status, 200);
    assert.equal((await post(s, { tex: '%FAKE ok\n' }, people.bo)).status, 200);
    var third = await call(s, 'POST', PDF, { tex: '%FAKE ok\n' }, { cookie: people.bo });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal(w.lines.length, 2, 'the third never reached the worker');
    assert.equal((await post(s, { tex: '%FAKE ok\n' }, people.ada)).status, 200, 'another person has their own limit');
  } finally { await s.running.close(); await w.close(); }
});

test('security: nothing of the source, the PDF or the error lines is logged, by the server or the worker', async function () {
  var w = await withWorker();
  var s = await h.server({ pdfSocket: w.socket });
  try {
    var c = (await h.twoPeople(s)).bo;
    await post(s, { tex: '%FAKE ok\n% my private words\n' }, c);
    await call(s, 'POST', PDF, { tex: '%FAKE fail\n% my private words\n' }, { cookie: c });
    var all = s.lines.concat(w.lines).join('\n');
    assert.ok(!all.includes('private'));
    assert.ok(!all.includes('FAKE'));
    assert.ok(!all.includes('Undefined'));
    assert.ok(!all.includes('%PDF'));
  } finally { await s.running.close(); await w.close(); }
});
