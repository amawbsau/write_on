'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var os = require('os');
var dns = require('dns');
var net = require('net');

var DEFAULT_DIR = path.resolve(__dirname, '..', 'dist', 'Write_On-ipad-pwa');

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

function isBlockedIpv4(ip) {
  var parts = String(ip || '').split('.');
  if (parts.length !== 4) return true;
  var octs = parts.map(function (n) { return parseInt(n, 10); });
  if (octs.some(function (n) { return isNaN(n) || n < 0 || n > 255; })) return true;
  var a = octs[0];
  var b = octs[1];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIp(rawIp) {
  var ip = String(rawIp || '').split('%')[0].trim().toLowerCase();
  if (!ip) return true;
  if (net.isIPv4(ip)) return isBlockedIpv4(ip);
  if (!net.isIPv6(ip)) return true;
  if (ip === '::' || ip === '::1') return true;
  if (ip.indexOf('::ffff:') === 0) {
    var mapped = ip.slice(7);
    if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
    var hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      var hi = parseInt(hexParts[0], 16);
      var lo = parseInt(hexParts[1], 16);
      if (!isNaN(hi) && !isNaN(lo)) {
        return isBlockedIpv4([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.'));
      }
    }
    return true;
  }
  if (ip.indexOf('fc') === 0 || ip.indexOf('fd') === 0) return true;
  if (/^fe[89ab]/i.test(ip)) return true;
  if (ip.indexOf('ff') === 0) return true;
  return false;
}

function sendProxyResponse(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': contentType || 'text/plain; charset=utf-8',
    'X-WriteOn-Proxy': '1',
    'Cache-Control': 'no-store'
  });
  res.end(body);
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
  var reqUrlStr = String((req && req.url) || '/');
  var parsedLocal;
  try {
    parsedLocal = new URL(reqUrlStr, 'http://localhost');
  } catch (_) {
    sendProxyResponse(res, 400, 'text/plain; charset=utf-8', 'Invalid proxy URL');
    return;
  }

  var rawTarget = parsedLocal.searchParams.get('url') || '';
  var targetUrl;
  try {
    targetUrl = new URL(rawTarget);
  } catch (_) {
    sendProxyResponse(res, 400, 'text/plain; charset=utf-8', 'Invalid target URL');
    return;
  }

  if (targetUrl.protocol !== 'https:') {
    sendProxyResponse(res, 403, 'text/plain; charset=utf-8', 'Proxy allows https:// targets only');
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
    sendProxyResponse(res, 403, 'text/plain; charset=utf-8', 'Blocked private or local target');
    return;
  }

  if (!net.isIP(cleanHost)) {
    var records;
    try {
      records = await dns.promises.lookup(cleanHost, { all: true });
    } catch (_) {
      sendProxyResponse(res, 502, 'text/plain; charset=utf-8', 'DNS lookup failed for target host');
      return;
    }
    if (!Array.isArray(records) || records.length === 0 || records.some(function (rec) { return isPrivateOrReservedIp(rec.address); })) {
      sendProxyResponse(res, 403, 'text/plain; charset=utf-8', 'Blocked resolved private or reserved IP');
      return;
    }
  }

  var method = String((req && req.method) || 'GET').toUpperCase();
  var allowedHeaders = ['authorization', 'content-type', 'accept', 'accept-version', 'linkedin-version', 'x-restli-protocol-version'];
  var outHeaders = {};
  var inHeaders = (req && req.headers) || {};
  Object.keys(inHeaders).forEach(function (k) {
    var lk = k.toLowerCase();
    if (allowedHeaders.indexOf(lk) !== -1 && inHeaders[k] != null) {
      outHeaders[lk] = String(inHeaders[k]);
    }
  });

  var bodyBuf = method !== 'GET' && method !== 'HEAD' ? await readRequestBody(req) : Buffer.alloc(0);
  var fetchOpts = {
    method: method,
    headers: outHeaders,
    redirect: 'manual'
  };
  if (method !== 'GET' && method !== 'HEAD' && bodyBuf.length > 0) {
    fetchOpts.body = bodyBuf;
  }

  try {
    var upstream = await fetch(targetUrl.toString(), fetchOpts);
    var respBuf = Buffer.from(await upstream.arrayBuffer());
    sendProxyResponse(
      res,
      upstream.status,
      upstream.headers.get('content-type') || 'application/octet-stream',
      respBuf
    );
  } catch (err) {
    sendProxyResponse(res, 502, 'text/plain; charset=utf-8', 'Upstream relay failed: ' + (err && err.message ? err.message : 'error'));
  }
}

function handleIpadRequest(serveRoot, req, res) {
  var rootResolved = path.resolve(serveRoot || DEFAULT_DIR);
  var rootWithSep = rootResolved.endsWith(path.sep) ? rootResolved : rootResolved + path.sep;
  var reqUrl = String((req && req.url) || '/').split('?')[0];
  if (reqUrl === '/__writeon_proxy') {
    return handleProxyRequest(req, res).catch(function (err) {
      sendProxyResponse(res, 500, 'text/plain; charset=utf-8', err && err.message ? err.message : 'Proxy error');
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
    'Cache-Control': ext === '.html' || path.basename(targetPath) === 'sw.js' ? 'no-cache' : 'public, max-age=3600'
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
  server.listen(port, '0.0.0.0', function () {
    console.log('\nWrite_On iPad Server running!\n');
    console.log('Open on your iPad in Safari (same Wi-Fi network):');
    getLanUrls(port).forEach(function (u) {
      console.log('  -> ' + u);
    });
    console.log('\nTip: On iPad Safari, tap Share -> Add to Home Screen for full-screen app mode.\n');
  });
}

module.exports = {
  DEFAULT_DIR: DEFAULT_DIR,
  createIpadServer: createIpadServer,
  handleIpadRequest: handleIpadRequest,
  getLanUrls: getLanUrls
};
