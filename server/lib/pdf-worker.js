'use strict';

// The compile worker (docs/adr/0006, amendment "PDF from LaTeX"): HTTP on a Unix socket that only
// its owner may open, in a container of its own with no network, no data and no keys
// (deploy/compose.yaml, the `pdf` service). The server's /api/pdf hands it a signed-in person's
// source; it compiles one at a time (latex.js's queue) inside latex-run.js's walls. Its log says
// how each compile went (outcome, time, size), never the source, the log or the error lines.
//
//   GET  /health                       -> 200 { status: 'ok' }
//   POST /compile (the source as text, or the page's zip export as application/zip)
//     -> 200 application/pdf
//     400 bad_tex | bad_zip { reason }, 413 too_large, 422 latex_failed { lines } | pdf_too_large,
//     503 busy | pdf_unavailable, 504 compile_timeout
var fs = require('node:fs');
var http = require('node:http');
var readZip = require('./zip.js').readZip;
var jobFromFiles = require('./latex.js').jobFromFiles;

// The page's exports are a few kilobytes of LaTeX; with pictures, a zip of a few megabytes.
var SOURCE_LIMIT = 24 * 1024 * 1024;
// A zip's limits, checked before anything is unpacked: each file below the compile's 32 MB cap.
var ZIP_LIMITS = { files: 100, fileBytes: 16 * 1024 * 1024, totalBytes: 64 * 1024 * 1024 };
var STATUS = { latex_failed: 422, pdf_too_large: 422, compile_timeout: 504 };

function sendJson(res, status, value) {
  var body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

/** The request body, or null when it is over the limit. */
async function readSource(req) {
  var chunks = [];
  var size = 0;
  for await (var chunk of req) {
    size += chunk.length;
    if (size > SOURCE_LIMIT) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** The job in a request body: { tex, images }, or { error, reason? } to answer 400 with. */
function jobOf(req, body) {
  if (!/^application\/zip/.test(req.headers['content-type'] || '')) {
    var tex = body.toString('utf8');
    return tex.trim() === '' ? { error: 'bad_tex' } : { tex: tex, images: [] };
  }
  try {
    return jobFromFiles(readZip(body, ZIP_LIMITS));
  } catch (err) {
    // zip.js and latex.jobFromFiles say why; anything else reading it is a broken zip too.
    return { error: 'bad_zip', reason: err.reason };
  }
}

function createWorker(options) {
  var compiler = options.compiler;
  var queue = options.queue;
  var log = options.log;

  /** Compiles; resolves to { status, pdf } or { status, json }, logging only the outcome. */
  async function compileAnswer(job) {
    var started = Date.now();
    try {
      var out = await queue.run(function () { return compiler.compile(job.tex, job.images); });
      var outcome = out.pdf ? 'pdf' : out.error;
      log.info('compile', { outcome: outcome, ms: Date.now() - started, bytes: out.pdf ? out.pdf.length : 0 });
      if (out.pdf) return { status: 200, pdf: out.pdf };
      return { status: STATUS[out.error], json: out };
    } catch (err) {
      if (err.code === 'busy') return { status: 503, json: { error: 'busy' } };
      log.error('compile failed', { error: err });
      return { status: 503, json: { error: 'pdf_unavailable' } };
    }
  }

  async function compileRoute(req, res) {
    var body = await readSource(req);
    if (body === null) return sendJson(res, 413, { error: 'too_large' });
    var job = jobOf(req, body);
    if (job.error) return sendJson(res, 400, job);
    var answer = await compileAnswer(job);
    if (!answer.pdf) return sendJson(res, answer.status, answer.json);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': answer.pdf.length });
    res.end(answer.pdf);
  }

  return function handle(req, res) {
    if (req.method === 'GET' && req.url === '/health') return sendJson(res, 200, { status: 'ok' });
    if (req.method === 'POST' && req.url === '/compile') return compileRoute(req, res);
    req.resume();
    sendJson(res, 404, { error: 'not_found' });
  };
}

/** Listens on a Unix socket only its owner may open, replacing one a stopped worker left. */
async function listen(handler, socketPath) {
  await fs.promises.rm(socketPath, { force: true });
  var server = http.createServer(handler);
  await new Promise(function (resolve) { server.listen(socketPath, resolve); });
  await fs.promises.chmod(socketPath, 0o600);
  return server;
}

module.exports = { createWorker: createWorker, listen: listen, SOURCE_LIMIT: SOURCE_LIMIT, ZIP_LIMITS: ZIP_LIMITS };
