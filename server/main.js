'use strict';

// Runs the hosted Write_On (docs/adr/0006): `node server/main.js`, settings from the
// environment (server/README.md). The page is the committed build, read once at start; the
// accounts database is opened in the data directory.
var fs = require('node:fs');
var http = require('node:http');
var loadConfig = require('./lib/config.js').loadConfig;
var createApp = require('./lib/app.js').createApp;
var createLogger = require('./lib/log.js').createLogger;
var db = require('./lib/db.js');
var createProvider = require('./lib/providers.js').createProvider;
var createAccounts = require('./lib/accounts.js').createAccounts;
var createSessions = require('./lib/sessions.js').createSessions;
var createRateLimiter = require('./lib/rate-limit.js').createRateLimiter;
var authRoutes = require('./lib/auth-routes.js').authRoutes;
var version = require('./package.json').version;

// Per client: ten sign-in or registration attempts a minute; five recovery codes a quarter hour.
var LIMITS = { signin: { max: 10, windowMs: 60000 }, recover: { max: 5, windowMs: 15 * 60000 } };

function routesFor(config, store, log, limits) {
  return authRoutes({
    accounts: createAccounts({ db: store, provider: createProvider(config, store), origin: config.origin, log: log }),
    sessions: createSessions({ db: store }),
    limits: { signin: createRateLimiter(limits.signin), recover: createRateLimiter(limits.recover) },
    trustProxy: config.trustProxy
  });
}

/** Starts the server; resolves to { server, url, close } once it listens. */
async function start(env, options) {
  var opts = options || {};
  var log = opts.log || createLogger();
  var config = loadConfig(env);
  var page = await fs.promises.readFile(config.page);
  var store = db.openDatabase(db.databaseFile(config));
  var routes = routesFor(config, store, log, opts.limits || LIMITS);
  var server = http.createServer(createApp({ config: config, page: page, version: version, log: log, routes: routes }));
  await new Promise(function (resolve) { server.listen(config.port, config.host, resolve); });
  var port = server.address().port;
  log.info('listening', { host: config.host, port: port, origin: config.origin, provider: config.authProvider, version: version });
  return {
    server: server,
    url: 'http://' + config.host + ':' + port,
    close: function () {
      return new Promise(function (resolve) {
        server.close(function () {
          store.close();
          log.info('stopped');
          resolve();
        });
        server.closeIdleConnections();
      });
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
