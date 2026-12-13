'use strict';

// Runs the compile worker (docs/adr/0006, amendment "PDF from LaTeX"; lib/pdf-worker.js):
// `node server/pdf-worker.js`, listening on the Unix socket WRITE_ON_PDF_SOCKET names. In the
// deploy it runs in the `pdf` container, which has no network, no data and no keys; the server
// reaches it through a volume both mount (deploy/compose.yaml).
var worker = require('./lib/pdf-worker.js');
var createCompiler = require('./lib/latex-run.js').createCompiler;
var createQueue = require('./lib/latex.js').createQueue;
var createLogger = require('./lib/log.js').createLogger;

// One compile at a time; three more may wait (about a minute and a half at worst), then busy.
var WAITING = 3;

async function start(env) {
  if (!env.WRITE_ON_PDF_SOCKET) throw new Error('WRITE_ON_PDF_SOCKET must name the socket to listen on, e.g. /run/write_on-pdf/pdf.sock');
  var log = createLogger();
  var handler = worker.createWorker({ compiler: createCompiler(), queue: createQueue({ waiting: WAITING }), log: log });
  var server = await worker.listen(handler, env.WRITE_ON_PDF_SOCKET);
  log.info('listening', { socket: env.WRITE_ON_PDF_SOCKET });
  return function close() { server.close(function () { log.info('stopped'); }); };
}

start(process.env).then(function (close) {
  ['SIGTERM', 'SIGINT'].forEach(function (signal) { process.once(signal, close); });
}, function (err) {
  process.stderr.write(err.message + '\n');
  process.exitCode = 1;
});
