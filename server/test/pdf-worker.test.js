'use strict';

// The compile worker (docs/adr/0006, amendment "PDF from LaTeX"; pdf-worker.js): HTTP on a Unix
// socket, one compile at a time with a short queue, and a log line that says how it went and
// never what was in it. The compiler here is the stand-in for pdfTeX (helpers/fake-tex.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var http = require('node:http');
var spawn = require('node:child_process').spawn;
var worker = require('../lib/pdf-worker.js');
var createCompiler = require('../lib/latex-run.js').createCompiler;
var latex = require('../lib/latex.js');

var FAKE = [process.execPath, path.join(__dirname, 'helpers', 'fake-tex.js')];
var PROGRAM = path.resolve(__dirname, '..', 'pdf-worker.js');

function socketPath() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pdf-sock-')), 'pdf.sock');
}

function ask(socket, method, route, body) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ socketPath: socket, method: method, path: route, headers: { 'Content-Type': 'text/plain' } }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function running(opts) {
  var o = opts || {};
  var lines = [];
  var log = { info: function (msg, f) { lines.push(JSON.stringify(Object.assign({ msg: msg }, f))); }, error: function (msg, f) { lines.push(JSON.stringify(Object.assign({ msg: msg }, f))); } };
  var socket = socketPath();
  var compiler = o.compiler || createCompiler({ command: FAKE, timeoutMs: o.timeoutMs || 30000 });
  var server = await worker.listen(worker.createWorker({ compiler: compiler, queue: latex.createQueue({ waiting: o.waiting === undefined ? 3 : o.waiting }), log: log }), socket);
  return { socket: socket, lines: lines, close: function () { return new Promise(function (r) { server.close(r); }); } };
}

test('health answers ok; the socket is for its owner only', async function () {
  var w = await running();
  try {
    var res = await ask(w.socket, 'GET', '/health');
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(res.body), { status: 'ok' });
    assert.equal(fs.statSync(w.socket).mode & 0o777, 0o600);
  } finally { await w.close(); }
});

test('a source compiles to a PDF; the log says how it went and nothing of what was in it', async function () {
  var w = await running();
  try {
    var res = await ask(w.socket, 'POST', '/compile', '%FAKE ok\n% my private words\n');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.ok(res.body.subarray(0, 5).equals(Buffer.from('%PDF-')));
    var line = JSON.parse(w.lines[0]);
    assert.equal(line.msg, 'compile');
    assert.equal(line.outcome, 'pdf');
    assert.equal(line.bytes, res.body.length);
    assert.equal(typeof line.ms, 'number');
    assert.ok(!w.lines.join('\n').includes('private'));
  } finally { await w.close(); }
});

test('errors come back as JSON with their status: latex_failed 422 with its lines, timeout 504', async function () {
  var w = await running({ timeoutMs: 300 });
  try {
    var failed = await ask(w.socket, 'POST', '/compile', '%FAKE fail\n');
    assert.equal(failed.status, 422);
    assert.deepEqual(JSON.parse(failed.body), { error: 'latex_failed', lines: [{ line: 3, message: 'Undefined control sequence.' }] });
    var slow = await ask(w.socket, 'POST', '/compile', '%FAKE loop\n');
    assert.equal(slow.status, 504);
    assert.deepEqual(JSON.parse(slow.body), { error: 'compile_timeout' });
    assert.ok(!w.lines.join('\n').includes('Undefined'), 'not even the error lines are logged');
  } finally { await w.close(); }
});

test('an output past the limit is 422 pdf_too_large', async function () {
  var w = await running({ compiler: createCompiler({ command: FAKE, maxBytes: 128 * 1024 }) });
  try {
    var res = await ask(w.socket, 'POST', '/compile', '%FAKE huge\n');
    assert.equal(res.status, 422);
    assert.deepEqual(JSON.parse(res.body), { error: 'pdf_too_large' });
  } finally { await w.close(); }
});

test('one compile at a time: past the queue, 503 busy at once', async function () {
  var release;
  var held = new Promise(function (r) { release = r; });
  var compiler = { compile: function () { return held.then(function () { return { pdf: Buffer.from('%PDF-1.5 x') }; }); } };
  var w = await running({ compiler: compiler, waiting: 1 });
  try {
    var first = ask(w.socket, 'POST', '/compile', 'a');
    var second = ask(w.socket, 'POST', '/compile', 'b');
    await new Promise(function (r) { setTimeout(r, 100); });
    var third = await ask(w.socket, 'POST', '/compile', 'c');
    assert.equal(third.status, 503);
    assert.deepEqual(JSON.parse(third.body), { error: 'busy' });
    release();
    assert.equal((await first).status, 200);
    assert.equal((await second).status, 200);
  } finally { await w.close(); }
});

test('pdfTeX missing: 503 pdf_unavailable, and the log says so', async function () {
  var w = await running({ compiler: createCompiler({ command: FAKE, prlimit: '/nonexistent/prlimit' }) });
  try {
    var res = await ask(w.socket, 'POST', '/compile', '%FAKE ok\n');
    assert.equal(res.status, 503);
    assert.deepEqual(JSON.parse(res.body), { error: 'pdf_unavailable' });
    assert.match(w.lines.join('\n'), /"msg":"compile failed"/);
  } finally { await w.close(); }
});

test('an empty source is 400 bad_tex; one over the limit is 413; other paths 404', async function () {
  var w = await running();
  try {
    assert.equal((await ask(w.socket, 'POST', '/compile', '  ')).status, 400);
    assert.equal((await ask(w.socket, 'POST', '/compile', Buffer.alloc(worker.SOURCE_LIMIT + 1, 97))).status, 413);
    assert.equal((await ask(w.socket, 'GET', '/compile')).status, 404);
    assert.equal((await ask(w.socket, 'POST', '/elsewhere', 'x')).status, 404);
  } finally { await w.close(); }
});

test('listen replaces a socket left behind by a worker that stopped', async function () {
  var socket = socketPath();
  fs.writeFileSync(socket, '');
  var server = await worker.listen(function (req, res) { res.end('ok'); }, socket);
  try {
    assert.equal((await ask(socket, 'GET', '/')).body.toString(), 'ok');
  } finally { await new Promise(function (r) { server.close(r); }); }
});

function runProgram(env) {
  // The whole environment, so coverage follows the child; the socket only as given.
  return spawn(process.execPath, [PROGRAM], { env: Object.assign({}, process.env, { WRITE_ON_PDF_SOCKET: '' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
}

test('as a program: listens on WRITE_ON_PDF_SOCKET, says so, and stops cleanly on SIGTERM', async function () {
  var socket = socketPath();
  var child = runProgram({ WRITE_ON_PDF_SOCKET: socket });
  var out = '';
  await new Promise(function (resolve) {
    child.stdout.on('data', function (d) { out += d; if (/"msg":"listening"/.test(out)) resolve(); });
  });
  assert.equal((await ask(socket, 'GET', '/health')).status, 200);
  var exited = new Promise(function (r) { child.on('exit', function (code) { r(code); }); });
  child.kill('SIGTERM');
  assert.equal(await exited, 0);
});

test('as a program: without WRITE_ON_PDF_SOCKET it refuses to start', async function () {
  var child = runProgram({});
  var err = '';
  child.stderr.on('data', function (d) { err += d; });
  var code = await new Promise(function (r) { child.on('exit', r); });
  assert.equal(code, 1);
  assert.match(err, /WRITE_ON_PDF_SOCKET/);
});
