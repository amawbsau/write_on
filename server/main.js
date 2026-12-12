'use strict';

// Runs the hosted Write_On (docs/adr/0006): `node server/main.js`, settings from the
// environment (server/README.md). The page is the committed build, read once at start.
var fs = require('node:fs');
var http = require('node:http');
var loadConfig = require('./lib/config.js').loadConfig;
var createApp = require('./lib/app.js').createApp;
var createLogger = require('./lib/log.js').createLogger;
var version = require('./package.json').version;

/** Starts the server; resolves to { server, url, close } once it listens. */
async function start(env, options) {
  var log = (options && options.log) || createLogger();
  var config = loadConfig(env);
  var page = await fs.promises.readFile(config.page);
  var server = http.createServer(createApp({ config: config, page: page, version: version, log: log }));
  await new Promise(function (resolve) { server.listen(config.port, config.host, resolve); });
  var port = server.address().port;
  log.info('listening', { host: config.host, port: port, origin: config.origin, version: version });
  return {
    server: server,
    url: 'http://' + config.host + ':' + port,
    close: function () {
      return new Promise(function (resolve) {
        server.close(function () { log.info('stopped'); resolve(); });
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

module.exports = { start: start };
