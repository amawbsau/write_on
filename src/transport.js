/*
 * Write_On network transport (stream #187, core-split; ADR 0040): the one logic module that
 * touches the page's network. An AI provider's request goes through Electron's aiRequest bridge
 * when the desktop app gives one, else fetch. What is sent is the caller's: this module never adds,
 * logs or keeps a header, key or body. It also clears a service worker left over the page on this
 * computer that isn't Write_On's own.
 */
(function (root) {
  'use strict';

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

  var WriteOnTransport = {
    aiRequest: aiRequest,
    removeOtherWorkers: removeOtherWorkers
  };

  root.WriteOnTransport = WriteOnTransport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTransport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
