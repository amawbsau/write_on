'use strict';

// PDF from LaTeX over HTTP (docs/adr/0006, amendment "PDF from LaTeX"). A signed-in person sends
// the LaTeX the page exported; the server hands it to the compile worker (pdf-worker.js, in a
// container with no network, no data and no keys) over a Unix socket and sends the PDF back.
// Signed in only, CSRF like every change, rate-limited per person; the source and the answer
// pass through and are never kept or logged.
//
//   GET  /api/pdf            -> { available }   whether a worker answers (the page offers PDF only then)
//   POST /api/pdf  { tex } | { zip }  -> 200 application/pdf, attachment "draft.pdf"
//     `zip` is the page's LaTeX export as a zip (the .tex and images/), in base64; the worker
//     reads it inside its walls (zip.js).
//     400 bad_tex | bad_zip { reason? }, 401 not_signed_in, 413 too_large, 422 latex_failed { lines: [{ line, message }] }
//     | pdf_too_large, 429 too_many_requests, 503 busy (Retry-After) | pdf_unavailable, 504 compile_timeout
var http = require('node:http');
var httpLib = require('./http.js');
var checkJob = require('./latex.js').checkJob;

var HttpError = httpLib.HttpError;
// The worker takes 24 MiB; as base64 in JSON that is 32 MiB, and a little more for the rest.
var BODY_LIMIT = 33 * 1024 * 1024;
var TYPES = { tex: 'text/plain; charset=utf-8', zip: 'application/zip' };
// A compile takes at most 30 s and three may be waiting before it: wait for all of them.
var WAIT_MS = 150000;
var HEALTH_MS = 2000;
var BUSY_RETRY_S = 5;

/** One request to the worker: { status, body (Buffer) }; rejects when it doesn't answer. */
function ask(socketPath, method, route, body, timeoutMs, type) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ socketPath: socketPath, method: method, path: route, timeout: timeoutMs, headers: { 'Content-Type': type || TYPES.tex } }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, body: Buffer.concat(chunks) }); });
      res.on('error', reject);
    });
    req.on('timeout', function () { req.destroy(new Error('the compile worker took too long')); });
    req.on('error', reject);
    req.end(body);
  });
}

function sendPdf(res, pdf) {
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Length': pdf.length,
    'Content-Disposition': 'attachment; filename="draft.pdf"',
    'Cache-Control': 'no-store'
  });
  res.end(pdf);
}

function pdfRoutes(options) {
  var sessions = options.sessions;
  var socket = options.socket;

  async function available() {
    if (!socket) return false;
    try { return (await ask(socket, 'GET', '/health', '', HEALTH_MS)).status === 200; } catch (err) { return false; }
  }

  async function compile(job) {
    if (!socket) throw new HttpError(503, 'pdf_unavailable');
    try { return await ask(socket, 'POST', '/compile', job.data, WAIT_MS, TYPES[job.type]); } catch (err) { throw new HttpError(503, 'pdf_unavailable'); }
  }

  return {
    '/api/pdf': {
      GET: async function () {
        return { json: { available: await available() } };
      },
      POST: async function (req, res) {
        var user = sessions.user(req);
        if (!user) throw new HttpError(401, 'not_signed_in');
        var wait = options.limit.take(user.id);
        if (wait) throw new HttpError(429, 'too_many_requests', wait);
        var reply = await compile(checkJob(await httpLib.readJson(req, BODY_LIMIT)));
        if (reply.status === 200) return sendPdf(res, reply.body);
        var answer;
        try { answer = JSON.parse(reply.body.toString('utf8')); } catch (err) { throw new HttpError(503, 'pdf_unavailable'); }
        if (answer.error === 'busy') throw new HttpError(503, 'busy', BUSY_RETRY_S);
        return { status: reply.status, json: answer };
      }
    }
  };
}

module.exports = { pdfRoutes: pdfRoutes, BODY_LIMIT: BODY_LIMIT };
