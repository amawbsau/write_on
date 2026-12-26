'use strict';

// Sends the requests main makes for the page (an AI provider, Ollama, Ghost, LinkedIn), once
// ipc-guard.js has allowed the URL (ADR 0087). Node's own http and https rather than fetch, for two
// reasons: the address a name is looked up to is checked and is the very one connected to, and a
// redirect is never followed, only handed back as its 3xx reply.
var ipcGuard = require('./ipc-guard.js');

// Without a word for this long, the request ends. A local model can take minutes to start answering.
var IDLE_MS = 300000;
// What fetch sent for the page before: some hosts refuse a request that names no client.
var DEFAULT_HEADERS = { accept: '*/*', 'accept-encoding': 'identity', 'user-agent': 'node' };

/** A `lookup` for a request: it answers only with addresses that may be connected to, or fails if any may not. */
function guardedLookup(lookup, localOnly) {
  return function (hostname, options, callback) {
    lookup(hostname, Object.assign({}, options, { all: true }), function (err, found) {
      if (err) return callback(err);
      var bad = found.map(function (a) { return ipcGuard.checkAddress(a.address, localOnly); }).filter(function (c) { return !c.ok; })[0];
      if (bad) return callback(new Error(bad.reason));
      if (options.all) return callback(null, found);
      callback(null, found[0].address, found[0].family);
    });
  };
}

/** A reply's headers as lower-case names to strings. */
function plainHeaders(headers) {
  return Object.keys(headers).reduce(function (all, name) {
    all[name.toLowerCase()] = String(headers[name]);
    return all;
  }, {});
}

/** Lower-case names, so the page's header replaces the default of the same name. */
function requestHeaders(given) {
  return Object.assign({}, DEFAULT_HEADERS, plainHeaders(given || {}));
}

function failure(err, parsed) {
  return new Error('Could not reach ' + parsed.host + ': ' + (err.message || err.code || 'no connection'));
}

/**
 * Sends one request: { ok, status, text, headers }, or a rejection when there is no reply.
 * `edge` is { http, https, lookup } (Node's modules and dns.lookup), so tests can stand in for the network.
 */
function send(edge, url, options) {
  var parsed = new URL(url);
  var o = options || {};
  var local = parsed.protocol === 'http:';
  return new Promise(function (resolve, reject) {
    function fail(err) { reject(failure(err, parsed)); }
    var req = (local ? edge.http : edge.https).request(parsed, {
      method: o.method || 'GET',
      headers: requestHeaders(o.headers),
      agent: false, // a connection of its own, so each is made to an address checked for it
      lookup: guardedLookup(edge.lookup, local)
    }, function (res) {
      var chunks = [];
      res.on('data', function (chunk) { chunks.push(chunk); });
      res.on('error', fail);
      res.on('end', function () {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          text: new TextDecoder().decode(Buffer.concat(chunks)),
          headers: plainHeaders(res.headers)
        });
      });
    });
    req.setTimeout(edge.idleMs || IDLE_MS, function () { req.destroy(new Error('no answer in time')); });
    req.on('error', fail);
    req.end(o.body);
  });
}

module.exports = { guardedLookup: guardedLookup, send: send };
