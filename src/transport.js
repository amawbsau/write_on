/*
 * Write_On network transport (stream #187, core-split; ADR 0040): the one logic module that
 * touches the page's network. An AI provider's request goes through Electron's aiRequest bridge
 * when the desktop app gives one, else fetch; a publishing request (unused since posting was cut, docs/CUT.md; it goes with the relay) through a
 * transport the caller passes, Electron's or Scriptable's httpRequest bridge, else fetch, with a
 * proxy URL the writer set or, served over http(s), the local relay at /__writeon_proxy.
 * What is sent is the caller's: this module never adds, logs or keeps a header, key or body.
 */
(function (root) {
  'use strict';

  var Bytes = root.WriteOnBytes || require('./bytes.js');

  /** An AI provider's request, answered as { ok, status, text }. */
  async function aiRequest(url, options) {
    if (
      typeof window !== 'undefined' &&
      window.electronAPI &&
      typeof window.electronAPI.aiRequest === 'function'
    ) {
      return window.electronAPI.aiRequest(url, options);
    }
    var res = await fetch(url, options);
    var text = await res.text();
    return { ok: res.ok, status: res.status, text: text };
  }

  /** Response headers, from a Headers object, a Map or a plain object, as lower-case names to strings. */
  function normalizeHeadersMap(rawHeaders) {
    var map = {};
    if (!rawHeaders) return map;
    if (typeof rawHeaders.forEach === 'function') {
      rawHeaders.forEach(function (val, key) {
        map[String(key).toLowerCase()] = String(val);
      });
      return map;
    }
    if (typeof rawHeaders === 'object') {
      Object.keys(rawHeaders).forEach(function (k) {
        map[String(k).toLowerCase()] = String(rawHeaders[k]);
      });
    }
    return map;
  }

  /** The URL through the writer's proxy: `{url}` replaced, appended after `?url=` or `=`, or as a path. */
  function applyProxyPrefix(url, proxyUrl) {
    var p = String(proxyUrl || '').trim();
    if (!p) return url;
    if (p.indexOf('{url}') !== -1) {
      return p.split('{url}').join(encodeURIComponent(url));
    }
    if (p.indexOf('?url=') !== -1 || p.slice(-1) === '=') {
      return p + encodeURIComponent(url);
    }
    return p.replace(/\/$/, '') + '/' + url;
  }

  /** A reply from a passed transport or a page bridge, read the same way. */
  function bridged(res) {
    return {
      ok: Boolean(res && res.ok),
      status: res ? res.status : 0,
      text: res && res.text != null ? String(res.text) : '',
      headers: normalizeHeadersMap(res && res.headers)
    };
  }

  /** The desktop app's (Electron) or the iPad's (Scriptable) HTTP bridge, if the page has one. */
  function pageBridge() {
    if (typeof window === 'undefined') return null;
    var found = [window.electronAPI, window.scriptableAPI].filter(function (api) {
      return api && typeof api.httpRequest === 'function';
    });
    return found[0] || null;
  }

  async function fetched(res) {
    var text = await res.text();
    return { ok: res.ok, status: res.status, text: text, headers: normalizeHeadersMap(res.headers) };
  }

  /** The local relay's answer, or null where there is no relay (it says so in X-WriteOn-Proxy). It answers only a request with our header. */
  async function viaRelay(url, fetchOpts) {
    try {
      var asked = Object.assign({}, fetchOpts, { headers: Object.assign({}, fetchOpts.headers, { 'X-WriteOn-Relay': '1' }) });
      var res = await fetch('/__writeon_proxy?url=' + encodeURIComponent(url), asked);
      var headers = normalizeHeadersMap(res.headers);
      if (headers['x-writeon-proxy'] !== '1') return null;
      var text = await res.text();
      return { ok: res.ok, status: res.status, text: text, headers: headers };
    } catch (_) {
      return null; // the CORS help below says what to do
    }
  }

  var THIS_COMPUTER = ['localhost', '127.0.0.1'];

  /** Whether a worker registration has a hold on the page and none of its workers is `own`. */
  function isOther(registration, own, pageUrl) {
    var scripts = [registration.installing, registration.waiting, registration.active].filter(Boolean)
      .map(function (worker) { return worker.scriptURL; });
    if (scripts.indexOf(own) !== -1) return false;
    return pageUrl.indexOf(registration.scope) === 0 ||
      scripts.some(function (url) { return new URL(url).pathname.toLowerCase() === '/__writeon_proxy'; });
  }

  /**
   * Served from this computer (localhost), remove any service worker over the page that isn't Write_On's own,
   * the home-screen app's sw.js beside it. `workers` is the browser's serviceWorker container, `page` the
   * page's location. Resolves to whether one was in charge of this page, which is then to be loaded again.
   */
  async function removeOtherWorkers(workers, page) {
    if (!workers || THIS_COMPUTER.indexOf(page.hostname) === -1) return false;
    var own = new URL('./sw.js', page.href).href;
    var others = (await workers.getRegistrations()).filter(function (r) { return isOther(r, own, page.href); });
    var gone = await Promise.all(others.map(function (r) { return r.unregister(); }));
    return gone.indexOf(true) !== -1 && Boolean(workers.controller) && workers.controller.scriptURL !== own;
  }

  function pageProtocol() {
    return typeof location !== 'undefined' && location.protocol ? location.protocol : '';
  }

  var FILE_HELP = ' — Opened as file:// (Origin: null), which Ghost blocks. Open write_on.html via http://localhost:8765 (double-click Start_Write_On_Browser.bat or run "python -m http.server 8765"), use Write_On.exe, or enable Origin: null on your blog (see “Ghost refuses this page? How to allow it” below).';
  var CORS_HELP = ' (Browsers block cross-origin requests unless CORS is enabled on the destination, served via Start_Write_On_Browser.bat / http://localhost:8765, or via Write_On.exe.)';

  function networkError(err, proto) {
    var errBase = err && err.message ? err.message : 'Network request blocked';
    var netErr = new Error(errBase + (proto === 'file:' ? FILE_HELP : CORS_HELP));
    netErr.isCorsLikely = true;
    return netErr;
  }

  // Whether Write_On's own server serves the page (docs/adr/0083): there is then no relay beside it to ask.
  var served = false;

  /** Said once account-ui.js knows (Account.detect). */
  function servedByWriteOn(yes) {
    served = Boolean(yes);
  }

  async function viaFetch(url, opts, request, hasBodyBytes) {
    var targetUrl = opts.proxyUrl ? applyProxyPrefix(url, opts.proxyUrl) : url;
    var fetchOpts = { method: request.method, headers: request.headers };
    if (hasBodyBytes) fetchOpts.body = opts.bodyBytes;
    else if (opts.body != null) fetchOpts.body = opts.body;
    try {
      return await fetched(await fetch(targetUrl, fetchOpts));
    } catch (err) {
      var proto = pageProtocol();
      var relayed = !served && !opts.proxyUrl && (proto === 'http:' || proto === 'https:') ? await viaRelay(url, fetchOpts) : null;
      if (relayed) return relayed;
      throw networkError(err, proto);
    }
  }

  /**
   * A publishing request ({ method, headers, body | bodyBytes, proxyUrl }), answered as
   * { ok, status, text, headers }. Bytes cross a page bridge as base64.
   */
  async function httpRequest(url, options, customTransport) {
    var opts = options || {};
    var request = { method: (opts.method || 'GET').toUpperCase(), headers: Object.assign({}, opts.headers || {}) };
    var hasBodyBytes = opts.bodyBytes && opts.bodyBytes.length > 0;

    if (typeof customTransport === 'function') {
      return bridged(await customTransport(url, {
        method: request.method,
        headers: request.headers,
        body: opts.body,
        bodyBytes: opts.bodyBytes
      }));
    }

    var bridge = pageBridge();
    if (bridge) {
      return bridged(await bridge.httpRequest(url, {
        method: request.method,
        headers: request.headers,
        body: opts.body,
        bodyBase64: hasBodyBytes ? Bytes.toBase64(opts.bodyBytes) : undefined
      }));
    }

    return viaFetch(url, opts, request, hasBodyBytes);
  }

  var WriteOnTransport = {
    aiRequest: aiRequest,
    httpRequest: httpRequest,
    removeOtherWorkers: removeOtherWorkers,
    normalizeHeadersMap: normalizeHeadersMap,
    applyProxyPrefix: applyProxyPrefix,
    servedByWriteOn: servedByWriteOn
  };

  root.WriteOnTransport = WriteOnTransport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTransport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
