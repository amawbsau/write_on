/*
 * Write_On network transport (stream #187, core-split; ADR 0040): the one logic module that
 * touches the page's network. An AI provider's request goes through Electron's aiRequest bridge
 * when the desktop app gives one, else fetch. What is sent is the caller's: this module never adds,
 * logs or keeps a header, key or body.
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

  var WriteOnTransport = {
    aiRequest: aiRequest
  };

  root.WriteOnTransport = WriteOnTransport;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTransport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
