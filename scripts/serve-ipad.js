'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var os = require('os');

var DEFAULT_DIR = path.resolve(__dirname, '..', 'dist', 'Write_On-ipad-pwa');

// The page's script and styles are inline (its own policy allows the script by its hash, ADR 0084, and both apply); it may talk to any AI provider the writer names,
// so what it connects to is left open. It is framed by nobody, and only this server's own worker may run.
var PAGE_CSP = "script-src 'self' 'unsafe-inline'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

// What a browser gets when it asks for a service worker's script anywhere but at sw.js: one that takes over
// from the worker it had, leaves, and loads its windows again from this server. It touches nothing stored.
// A fragment is left off, or the window would only move within the page it shows. It stays for a browser
// that still holds a worker registered from the local relay this server once had (docs/CUT.md).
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

/** Answers a browser's request for a worker's script, asked by this server's own name. */
function sendLeavingWorker(req, res) {
  if (!isOwnHost(req)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end('Forbidden');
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
  // Every address of this computer, not only its own: the iPad opens it over the same network. The files
  // served are the app's own, with nobody's drafts in them.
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
