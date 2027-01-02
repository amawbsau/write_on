'use strict';

// Runs the hosted Write_On (docs/adr/0006): `node server/main.js`, settings from the
// environment (server/README.md). The page is the committed build, read once at start; the
// database (accounts and drafts) is opened in the data directory.
var fs = require('node:fs');
var http = require('node:http');
var finished = require('node:stream').finished;
var loadConfig = require('./lib/config.js').loadConfig;
var createApp = require('./lib/app.js').createApp;
var createLogger = require('./lib/log.js').createLogger;
var db = require('./lib/db.js');
var createProvider = require('./lib/providers.js').createProvider;
var createAccounts = require('./lib/accounts.js').createAccounts;
var createSessions = require('./lib/sessions.js').createSessions;
var createRateLimiter = require('./lib/rate-limit.js').createRateLimiter;
var authRoutes = require('./lib/auth-routes.js').authRoutes;
var draftsRoutes = require('./lib/drafts-routes.js').draftsRoutes;
var healthRoutes = require('./lib/health-routes.js').healthRoutes;
var accountRoutes = require('./lib/account-routes.js').accountRoutes;
var aiKeysRoutes = require('./lib/ai-keys-routes.js').aiKeysRoutes;
var createAiKeys = require('./lib/ai-keys.js').createAiKeys;
var aiRelay = require('./lib/ai-relay.js');
var aiRelayRoutes = require('./lib/ai-relay-routes.js').aiRelayRoutes;
var readwiseLib = require('./lib/readwise.js');
var readwiseRoutes = require('./lib/readwise-routes.js').readwiseRoutes;
var pdfRoutes = require('./lib/pdf-routes.js').pdfRoutes;
var createAccount = require('./lib/account.js').createAccount;
var createDrafts = require('./lib/drafts.js').createDrafts;
var createShelves = require('./lib/shelves.js').createShelves;
var shelvesRoutes = require('./lib/shelves-routes.js').shelvesRoutes;
var createAiChoice = require('./lib/ai-choice.js').createAiChoice;
var aiChoiceRoutes = require('./lib/ai-choice-routes.js').aiChoiceRoutes;
var createGoals = require('./lib/goals.js').createGoals;
var goalsRoutes = require('./lib/goals-routes.js').goalsRoutes;
var createWritingLogs = require('./lib/writing-logs.js').createWritingLogs;
var writingLogsRoutes = require('./lib/writing-logs-routes.js').writingLogsRoutes;
var createKeptPages = require('./lib/kept-pages.js').createKeptPages;
var drawingFiles = require('./lib/drawing-files.js');
var encryption = require('./lib/encryption.js');
var staticFiles = require('./lib/static-files.js');
var version = require('./package.json').version;

// Every rate limit, one row each: how many uses in how long a window. Saves of drafts are a setting (config.js).
var LIMITS = {
  // Per client: ten sign-in or registration attempts a minute.
  signin: { max: 10, windowMs: 60000 },
  // Per client: five recovery codes a quarter hour.
  recover: { max: 5, windowMs: 15 * 60000 },
  // Checking an invitation on arrival (ADR 0050): per client, as sign-in is, on a count of its own.
  invitation: { max: 10, windowMs: 60000 },
  // Saving or deleting stored AI keys: limited like sign-in, ten a minute per client.
  aiKeys: { max: 10, windowMs: 60000 },
  // The AI relay, per person: thirty calls a minute, several times what a writer asks for.
  aiRelay: { max: 30, windowMs: 60000 },
  // Connecting and disconnecting Readwise (ADR 0070): limited like stored AI keys, ten a minute per client.
  readwiseConnect: { max: 10, windowMs: 60000 },
  // Reading through to Readwise (a search of the kept list, one source's highlights), per person: sixty a minute.
  readwise: { max: 60, windowMs: 60000 },
  // The AI provider and model kept with the account, per person: thirty changes a minute.
  aiChoice: { max: 30, windowMs: 60000 },
  // Goals & habits kept with the account, per person: thirty changes a minute.
  goals: { max: 30, windowMs: 60000 },
  // Each device's writing log kept with the account, per person: thirty saves a minute.
  writingLog: { max: 30, windowMs: 60000 },
  // PDF from LaTeX, per person: six compiles a minute; each may take a CPU for thirty seconds.
  pdf: { max: 6, windowMs: 60000 }
};

/** Route tables combined; a path in more than one gets the methods of each. */
function combine(tables) {
  return tables.reduce(function (all, table) {
    Object.keys(table).forEach(function (path) { all[path] = Object.assign({}, all[path], table[path]); });
    return all;
  }, {});
}

function routesFor(config, store, log, opts) {
  var limits = Object.assign({ saves: { max: config.savesPerMinute, windowMs: 60000 } }, LIMITS, opts.limits);
  var sessions = createSessions({ db: store });
  var draftKeys = encryption.keysFor(config);
  var drafts = createDrafts({ db: store, keys: draftKeys, storageMax: config.writerStorage });
  var shelves = createShelves({ db: store, keys: draftKeys });
  var aiChoice = createAiChoice({ db: store });
  var goals = createGoals({ db: store, keys: draftKeys });
  var writingLogs = createWritingLogs({ db: store, keys: draftKeys });
  var aiKeys = createAiKeys({ db: store, keys: encryption.aiKeysFor(config) });
  var relay = aiRelay.createRelay({ aiKeys: aiKeys, send: aiRelay.createSender({ fetch: opts.aiFetch }),
    trySend: aiRelay.createSender({ fetch: opts.aiFetch, timeoutMs: aiRelay.TRY_TIMEOUT_MS }), log: log });
  var readwise = readwiseLib.createReadwise({ db: store, keys: encryption.aiKeysFor(config), send: readwiseLib.createSender({ fetch: opts.readwiseFetch }), log: log });
  return combine([authRoutes({
    accounts: createAccounts({ db: store, provider: createProvider(config, store), origin: config.origin, log: log }),
    sessions: sessions,
    limits: { signin: createRateLimiter(limits.signin), recover: createRateLimiter(limits.recover), invitation: createRateLimiter(limits.invitation) },
    trustProxy: config.trustProxy
  }), draftsRoutes({ drafts: drafts, sessions: sessions, limit: createRateLimiter(limits.saves) }), healthRoutes({ dir: config.backupDir }),
  shelvesRoutes({ shelves: shelves, sessions: sessions }),
  accountRoutes({ account: createAccount({ db: store, drafts: drafts, shelves: shelves, aiChoice: aiChoice, goals: goals, writingLogs: writingLogs, pages: createKeptPages({ db: store }), log: log, forget: readwise.forget }), sessions: sessions }),
  aiChoiceRoutes({ aiChoice: aiChoice, sessions: sessions, limit: createRateLimiter(limits.aiChoice) }),
  goalsRoutes({ goals: goals, sessions: sessions, limit: createRateLimiter(limits.goals) }),
  writingLogsRoutes({ writingLogs: writingLogs, sessions: sessions, limit: createRateLimiter(limits.writingLog) }),
  aiKeysRoutes({ aiKeys: aiKeys, relay: relay, sessions: sessions, log: log,
    limit: createRateLimiter(limits.aiKeys), trustProxy: config.trustProxy }),
  readwiseRoutes({ readwise: readwise, sessions: sessions, trustProxy: config.trustProxy,
    limits: { connect: createRateLimiter(limits.readwiseConnect), read: createRateLimiter(limits.readwise) } }),
  aiRelayRoutes({ relay: relay, sessions: sessions, limit: createRateLimiter(limits.aiRelay) }),
  pdfRoutes({ socket: config.pdfSocket, sessions: sessions, limit: createRateLimiter(limits.pdf) }),
  drawingFiles.drawingRoutes(opts.drawing)]);
}

function listen(server, port, host) {
  return new Promise(function (resolve) { server.listen(port, host, resolve); });
}

// How long a stop waits for requests under way: well inside the ten seconds Docker allows before it kills (deploy/).
var GRACE_MS = 5000;

/**
 * How to stop a server: called before it listens, it gives the function that does. Nothing new is taken; requests
 * under way may finish, for `graceMs` at most; then every connection left is closed. One that asked nothing (a
 * browser opens some to spare) is not waited for, and Node's closeIdleConnections() doesn't close it.
 */
function stopper(server, graceMs) {
  var underWay = 0;
  var stopping = false;
  function closeRest() { server.closeAllConnections(); }
  function over() {
    underWay -= 1;
    if (stopping && underWay === 0) closeRest();
  }
  server.on('request', function (req, res) {
    underWay += 1;
    res.once('close', function () {
      // Refused before all of its body came (413): the rest may still arrive, or its sender would never read why.
      if (req.complete) over();
      else finished(req, over);
    });
  });
  return function stop() {
    return new Promise(function (resolve) {
      var timer = setTimeout(closeRest, graceMs);
      timer.unref();
      stopping = true;
      server.close(function () { clearTimeout(timer); resolve(); });
      if (underWay === 0) closeRest();
    });
  };
}

/**
 * Makes the static files' compressed forms (lib/static-files.js), the page's first, and says in the log what the
 * page's came to. A failure is logged and the server goes on sending what it has.
 */
function compressFiles(files, log) {
  var started = Date.now();
  var compression = staticFiles.compress(files);
  var page = files[0];
  return {
    stop: compression.stop,
    done: compression.done.then(function (finished) {
      if (finished) log.info('compressed', { page: page.body.length, br: page.forms.br && page.forms.br.length, gzip: page.forms.gzip && page.forms.gzip.length, ms: Date.now() - started });
      return finished;
    }, function (err) {
      log.error('compressing failed', { error: err });
      return false;
    })
  };
}

function sealedWith(keys) {
  return keys ? 'sealed' : 'sealed with local keys (not for production)';
}

/**
 * Starts the server; resolves to { server, url, compressed, close } once it listens, `compressed` once the static
 * files' compressed forms are made. `options.graceMs` stands in for GRACE_MS.
 */
async function start(env, options) {
  var opts = options || {};
  var log = opts.log || createLogger();
  var config = loadConfig(env);
  var page = await fs.promises.readFile(config.page);
  var drawing = drawingFiles.readDrawing(config.drawing);
  var store = db.openDatabase(db.databaseFile(config));
  var routes = routesFor(config, store, log, Object.assign({}, opts, { drawing: drawing }));
  var app = createApp({ config: config, page: page, version: version, log: log, routes: routes });
  var server = http.createServer(app);
  var graceMs = opts.graceMs || GRACE_MS;
  var stop = stopper(server, graceMs);
  await listen(server, config.port, config.host);
  var port = server.address().port;
  log.info('listening', { host: config.host, port: port, origin: config.origin, provider: config.authProvider, drafts: sealedWith(config.draftKeys), ai: sealedWith(config.aiKeys), pdf: config.pdfSocket ? 'on' : 'off', drawing: drawing ? 'on' : 'off', version: version });
  var compression = compressFiles(app.files.concat(Object.values(drawing || {})), log);
  return {
    server: server,
    compressed: compression.done,
    url: 'http://' + config.host + ':' + port,
    close: async function () {
      compression.stop();
      await stop();
      store.close();
      log.info('stopped');
    }
  };
}

// Run as a program (server/test/main.test.js runs it in a child process).
if (require.main === module) {
  start(process.env).then(function (running) {
    ['SIGTERM', 'SIGINT'].forEach(function (signal) { process.once(signal, running.close); });
  }, function (err) {
    process.stderr.write(err.message + '\n');
    process.exitCode = 1;
  });
}

module.exports = { start: start, LIMITS: LIMITS };
