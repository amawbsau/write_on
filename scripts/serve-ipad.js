'use strict';

var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var os = require('os');
var dns = require('dns');
var net = require('net');

var DEFAULT_DIR = path.resolve(__dirname, '..', 'dist', 'Write_On-ipad-pwa');

// The page's script and styles are inline (its own policy allows the script by its hash, ADR 0084, and both apply); it may talk to any AI provider, blog or proxy the writer names,
// so what it connects to is left open. It is framed by nobody, and only this server's own worker may run.
var PAGE_CSP = "script-src 'self' 'unsafe-inline'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

// What a browser gets when it asks for a service worker's script anywhere but at sw.js: one that takes over
// from the worker it had, leaves, and loads its windows again from this server. It touches nothing stored.
// A fragment is left off, or the window would only move within the page it shows. The same script is in
// Start_Write_On_Browser.bat.
var LEAVING_WORKER = [
  'self.addEventListener("install", function () { self.skipWaiting(); });',
  'self.addEventListener("activate", function (event) {',
  '  event.waitUntil(self.registration.unregister().then(function () {',
  '    return self.clients.matchAll({ type: "window" });',
  '  }).then(function (windows) {',
  '    return Promise.all(windows.map(function (w) { return w.navigate(w.url.split("#")[0]).catch(function () {}); }));',
  '  }));',
  '});'
].join('\n');

var RELAY_TIMEOUT_MS = 45000;

var MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function getLanUrls(port) {
  var urls = ['http://localhost:' + port];
  var ifaces = os.networkInterfaces();
  Object.keys(ifaces).forEach(function (name) {
    (ifaces[name] || []).forEach(function (iface) {
      if (iface && iface.family === 'IPv4' && !iface.internal) {
        urls.push('http://' + iface.address + ':' + port);
      }
    });
  });
  return urls;
}

// What the relay never connects to: this computer, the home network, link-local and reserved addresses.
// A list's IPv4 rule also holds for the address written as ::ffff:a.b.c.d, and here as 64:ff9b::a.b.c.d (NAT64).
var NOT_PUBLIC = new net.BlockList();
[
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]
].forEach(function (range) {
  NOT_PUBLIC.addSubnet(range[0], range[1], 'ipv4');
  NOT_PUBLIC.addSubnet('64:ff9b::' + range[0], 96 + range[1], 'ipv6');
});
[['::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]].forEach(function (range) {
  NOT_PUBLIC.addSubnet(range[0], range[1], 'ipv6');
});

function isPrivateOrReservedIp(rawIp) {
  var ip = String(rawIp || '').split('%')[0];
  var family = net.isIP(ip);
  return !family || NOT_PUBLIC.check(ip, 'ipv' + family);
}

/** The names this server is reached by: this computer's, and its addresses on the network (the iPad's way in). */
function ownNames() {
  var name = os.hostname().toLowerCase();
  var names = ['localhost', '127.0.0.1', name, name.split('.')[0] + '.local'];
  Object.values(os.networkInterfaces()).forEach(function (addresses) {
    addresses.forEach(function (a) { names.push(a.address); });
  });
  return names;
}

/** Whether Host is one of this server's own names. */
function isOwnHost(req) {
  var port = req.socket.localPort;
  return ownNames().some(function (name) {
    return req.headers.host === name + ':' + port || (port === 80 && req.headers.host === name);
  });
}

/**
 * Whether drafti.ng's own page asked, with src/transport.js: with its header, to this server by its own
 * name, from this origin. The Sec-Fetch headers aren't sent over the network's plain http; sent, they must agree.
 */
function isFromWriteOn(req) {
  var h = req.headers;
  return h['x-writeon-relay'] === '1' &&
    isOwnHost(req) &&
    (h.origin === undefined || h.origin === 'http://' + h.host) &&
    (h['sec-fetch-site'] === undefined || h['sec-fetch-site'] === 'same-origin') &&
    (h['sec-fetch-dest'] === undefined || h['sec-fetch-dest'] === 'empty') &&
    h['service-worker'] === undefined;
}

/** The relay's every answer: text, never a page or a script, whatever the other end calls it. `passed` is what the page reads. */
function sendProxyResponse(res, status, body, passed) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-WriteOn-Proxy': '1',
    'Cache-Control': 'no-store'
  }, passed));
  res.end(body);
}

/**
 * The request made to one of `records`, the addresses already looked up and allowed: the name is not looked
 * up again. A redirect is handed back, not followed. Resolves to { status, headers, body }.
 */
function requestFrom(records, target, options, body) {
  return new Promise(function (resolve, reject) {
    var req = https.request({
      hostname: target.hostname.replace(/^\[|\]$/g, ''),
      port: target.port || 443,
      path: target.pathname + target.search,
      method: options.method,
      headers: options.headers,
      timeout: RELAY_TIMEOUT_MS,
      lookup: function (_name, wanted, done) {
        if (wanted.all) done(null, records);
        else done(null, records[0].address, records[0].family);
      }
    }, function (res) {
      var chunks = [];
      res.on('data', function (chunk) { chunks.push(chunk); });
      res.on('error', reject);
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('timeout', function () { req.destroy(new Error('no answer')); });
    req.on('error', reject);
    req.end(body);
  });
}

function readRequestBody(req) {
  return new Promise(function (resolve, reject) {
    if (!req || typeof req.on !== 'function') {
      resolve(Buffer.alloc(0));
      return;
    }
    var chunks = [];
    var total = 0;
    var maxBytes = 25 * 1024 * 1024;
    req.on('data', function (chunk) {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', function () {
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

async function handleProxyRequest(req, res) {
  if (!isFromWriteOn(req)) {
    sendProxyResponse(res, 403, 'The relay answers only drafti.ng');
    return;
  }
  var reqUrlStr = String((req && req.url) || '/');
  var parsedLocal;
  try {
    parsedLocal = new URL(reqUrlStr, 'http://localhost');
  } catch (_) {
    sendProxyResponse(res, 400, 'Invalid proxy URL');
    return;
  }

  var rawTarget = parsedLocal.searchParams.get('url') || '';
  var targetUrl;
  try {
    targetUrl = new URL(rawTarget);
  } catch (_) {
    sendProxyResponse(res, 400, 'Invalid target URL');
    return;
  }

  if (targetUrl.protocol !== 'https:' || targetUrl.username || targetUrl.password) {
    sendProxyResponse(res, 403, 'Proxy allows https:// targets only, with no name or password');
    return;
  }

  var cleanHost = targetUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !cleanHost ||
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.localhost') ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    (net.isIP(cleanHost) && isPrivateOrReservedIp(cleanHost))
  ) {
    sendProxyResponse(res, 403, 'Blocked private or local target');
    return;
  }

  var records = [{ address: cleanHost, family: net.isIP(cleanHost) }];
  if (!net.isIP(cleanHost)) {
    try {
      records = await dns.promises.lookup(cleanHost, { all: true });
    } catch (_) {
      sendProxyResponse(res, 502, 'DNS lookup failed for target host');
      return;
    }
    if (!Array.isArray(records) || records.length === 0 || records.some(function (rec) { return isPrivateOrReservedIp(rec.address); })) {
      sendProxyResponse(res, 403, 'Blocked resolved private or reserved IP');
      return;
    }
  }

  var method = String((req && req.method) || 'GET').toUpperCase();
  var allowedHeaders = ['authorization', 'content-type', 'accept', 'accept-version', 'linkedin-version', 'x-restli-protocol-version'];
  var outHeaders = { 'user-agent': 'node', accept: '*/*' };
  var inHeaders = (req && req.headers) || {};
  Object.keys(inHeaders).forEach(function (k) {
    var lk = k.toLowerCase();
    if (allowedHeaders.indexOf(lk) !== -1 && inHeaders[k] != null) {
      outHeaders[lk] = String(inHeaders[k]);
    }
  });

  var bodyBuf = method !== 'GET' && method !== 'HEAD' ? await readRequestBody(req) : Buffer.alloc(0);
  if (bodyBuf.length > 0) outHeaders['content-length'] = String(bodyBuf.length);

  try {
    var upstream = await requestFrom(records, targetUrl, { method: method, headers: outHeaders }, bodyBuf);
    // The page reads the text and, of LinkedIn's headers, the new post's id (src/publishing.js).
    var postId = upstream.headers['x-restli-id'];
    sendProxyResponse(res, upstream.status, upstream.body, postId ? { 'X-Restli-Id': postId } : {});
  } catch (err) {
    sendProxyResponse(res, 502, 'Upstream relay failed: ' + (err && err.message ? err.message : 'error'));
  }
}

/** Answers a browser's request for a worker's script, asked by this server's own name. */
function sendLeavingWorker(req, res) {
  if (!isOwnHost(req)) {
    sendProxyResponse(res, 403, 'The relay answers only drafti.ng');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME_TYPES['.js'], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(LEAVING_WORKER);
}

function handleIpadRequest(serveRoot, req, res) {
  var rootResolved = path.resolve(serveRoot || DEFAULT_DIR);
  var rootWithSep = rootResolved.endsWith(path.sep) ? rootResolved : rootResolved + path.sep;
  var reqUrl = String((req && req.url) || '/').split('?')[0];
  if (((req && req.headers) || {})['service-worker'] === 'script' && reqUrl !== '/sw.js') {
    sendLeavingWorker(req, res);
    return;
  }
  if (reqUrl === '/__writeon_proxy') {
    return handleProxyRequest(req, res).catch(function (err) {
      sendProxyResponse(res, 500, err && err.message ? err.message : 'Proxy error');
    });
  }
  var decoded = '/';
  try {
    decoded = decodeURIComponent(reqUrl);
  } catch (_) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  var relPath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  var targetPath = path.resolve(rootResolved, relPath);
  if (targetPath !== rootResolved && !targetPath.startsWith(rootWithSep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  var ext = path.extname(targetPath).toLowerCase();
  var headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' || path.basename(targetPath) === 'sw.js' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': PAGE_CSP
  };
  if (path.basename(targetPath) === 'sw.js') {
    headers['Service-Worker-Allowed'] = '/';
  }

  var data = fs.readFileSync(targetPath);
  res.writeHead(200, headers);
  res.end(data);
}

function createIpadServer(rootDir) {
  var serveRoot = rootDir || DEFAULT_DIR;
  return http.createServer(function (req, res) {
    handleIpadRequest(serveRoot, req, res);
  });
}

if (require.main === module) {
  if (!fs.existsSync(path.join(DEFAULT_DIR, 'index.html'))) {
    console.error('Missing ' + DEFAULT_DIR + '. Run `npm run build:ipad` first.');
    process.exit(1);
  }
  var port = Number(process.env.PORT) || 8080;
  var server = createIpadServer(DEFAULT_DIR);
  // Every address of this computer, not only its own: the iPad opens it over the same network. The relay
  // checks Host for that reason (isOwnHost); the files served are the app's own, with nobody's drafts in them.
  server.listen(port, '0.0.0.0', function () {
    console.log('\ndrafti.ng iPad Server running!\n');
    console.log('Open on your iPad in Safari (same Wi-Fi network):');
    getLanUrls(port).forEach(function (u) {
      console.log('  -> ' + u);
    });
    console.log('\nTip: On iPad Safari, tap Share -> Add to Home Screen for full-screen app mode.\n');
  });
}

module.exports = {
  DEFAULT_DIR: DEFAULT_DIR,
  LEAVING_WORKER: LEAVING_WORKER,
  createIpadServer: createIpadServer,
  handleIpadRequest: handleIpadRequest,
  getLanUrls: getLanUrls
};
