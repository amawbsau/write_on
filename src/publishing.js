/*
 * Write_On Publishing, Smart Typography & Offline KaTeX Adapter
 * - Typographic punctuation formatting (curly quotes, em/en dashes, ellipsis, symbols)
 * - Offline KaTeX LaTeX -> MathML renderer
 * - Ghost Admin API v5 JWT authentication, image upload, and HTML post publishing (the person's own blog)
 * - LinkedIn OAuth 2.0 + Posts API publishing, image attachment, and @mention formatting
 */
(function (root) {
  'use strict';

  var Links = root.WriteOnLinks || require('./links.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* --------------------------------------------------------------------------
   * Smart Typography (Curly Quotes, Dashes, Ellipsis & Editorial Symbols)
   * ------------------------------------------------------------------------*/

  function findInlineMathSpanEnd(str, startIdx) {
    // Assumes str[startIdx] === '$' and NOT '$$'
    var next = str[startIdx + 1];
    if (!next || /\s/.test(next)) return -1;
    for (var j = startIdx + 1; j < str.length; j += 1) {
      var ch = str[j];
      if (ch === '\n') return -1;
      if (ch === '\\') {
        j += 1;
        continue;
      }
      if (ch === '$') {
        if (str[j + 1] === '$') return -1;
        var prev = str[j - 1];
        if (!prev || /\s/.test(prev) || prev === '\\') return -1;
        var after = str[j + 1];
        if (after && /\d/.test(after)) return -1;
        return j + 1;
      }
    }
    return -1;
  }

  function splitProtectedTypographySegments(input) {
    var str = String(input == null ? '' : input);
    var segs = [];
    var buf = '';
    var i = 0;

    function flushProse() {
      if (buf) {
        segs.push({ protected: false, text: buf });
        buf = '';
      }
    }

    while (i < str.length) {
      // 1. HTML comments <!-- ... -->
      if (str.slice(i, i + 4) === '<!--') {
        var cEnd = str.indexOf('-->', i + 4);
        if (cEnd !== -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, cEnd + 3) });
          i = cEnd + 3;
          continue;
        }
      }

      // 2. Inline code `...`
      if (str[i] === '`') {
        var tickEnd = str.indexOf('`', i + 1);
        if (tickEnd !== -1 && str.slice(i + 1, tickEnd).indexOf('\n') === -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, tickEnd + 1) });
          i = tickEnd + 1;
          continue;
        }
      }

      // 3. Display math $$...$$
      if (str[i] === '$' && str[i + 1] === '$' && str[i - 1] !== '\\') {
        var dmEnd = str.indexOf('$$', i + 2);
        if (dmEnd !== -1 && dmEnd > i + 2) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, dmEnd + 2) });
          i = dmEnd + 2;
          continue;
        }
      }

      // 4. Inline Pandoc math $...$
      if (str[i] === '$' && str[i + 1] !== '$' && str[i - 1] !== '\\') {
        var imEnd = findInlineMathSpanEnd(str, i);
        if (imEnd !== -1) {
          flushProse();
          segs.push({ protected: true, text: str.slice(i, imEnd) });
          i = imEnd;
          continue;
        }
      }

      // 5. Markdown images ![alt](url) or links [label](url)
      if ((str[i] === '!' && str[i + 1] === '[') || str[i] === '[') {
        var mdMatch = str.slice(i).match(/^!?\[[^\]\n]*\]\([^)\n]+\)/);
        if (mdMatch) {
          flushProse();
          segs.push({ protected: true, text: mdMatch[0] });
          i += mdMatch[0].length;
          continue;
        }
      }

      // 6. Bare URLs http://, https://, wo-img://
      if (/^(?:https?:\/\/|wo-img:\/\/)/i.test(str.slice(i))) {
        var urlMatch = str.slice(i).match(/^(?:https?:\/\/|wo-img:\/\/)\S+/i);
        if (urlMatch) {
          flushProse();
          segs.push({ protected: true, text: urlMatch[0] });
          i += urlMatch[0].length;
          continue;
        }
      }

      // 7. Write_On inline markup boundaries: {~~, ~~}, {#chord:, {, }, ||, || >
      if (str.slice(i, i + 3) === '{~~' || str.slice(i, i + 3) === '~~}') {
        flushProse();
        segs.push({ protected: true, text: str.slice(i, i + 3) });
        i += 3;
        continue;
      }
      if (str[i] === '{') {
        var chMatch = str.slice(i).match(/^\{#[A-Za-z0-9_-]+:/);
        flushProse();
        if (chMatch) {
          segs.push({ protected: true, text: chMatch[0] });
          i += chMatch[0].length;
        } else {
          segs.push({ protected: true, text: '{' });
          i += 1;
        }
        continue;
      }
      if (str[i] === '}') {
        flushProse();
        segs.push({ protected: true, text: '}' });
        i += 1;
        continue;
      }
      if (str.slice(i, i + 2) === '||') {
        var pipeMatch = str.slice(i).match(/^\|\|\s*>?\s*/);
        flushProse();
        segs.push({ protected: true, text: pipeMatch ? pipeMatch[0] : '||' });
        i += pipeMatch ? pipeMatch[0].length : 2;
        continue;
      }

      buf += str[i];
      i += 1;
    }

    flushProse();
    return segs;
  }

  function isOpeningBoundaryChar(ch) {
    if (!ch) return true;
    return /[\s([{\u2014\u2013\u201c\u2018/>]/.test(ch);
  }

  function convertProseTypographySegment(prose, prevGlobalChar) {
    var s = String(prose || '')
      .replace(/---/g, '\u2014')
      .replace(/\u2013-/g, '\u2014')
      .replace(/--/g, '\u2013')
      .replace(/\.\.\./g, '\u2026')
      .replace(/\((c)\)/gi, '\u00a9')
      .replace(/\((r)\)/gi, '\u00ae')
      .replace(/\(tm\)/gi, '\u2122')
      .replace(/(\s)->(\s)/g, '$1\u2192$2')
      .replace(/(\s)<-(\s)/g, '$1\u2190$2')
      .replace(/(^|\s)\+-(\d|\s)/g, '$1\u00b1$2');

    var out = '';
    var letterRe = /[A-Za-z\u00C0-\u024F]/;
    for (var i = 0; i < s.length; i += 1) {
      var ch = s[i];
      var prev = i === 0 ? prevGlobalChar : s[i - 1];
      var next = s[i + 1] || '';

      if (ch === '"') {
        if (isOpeningBoundaryChar(prev) && (!next || /\S/.test(next))) {
          out += '\u201c';
        } else {
          out += '\u201d';
        }
        continue;
      }

      if (ch === "'") {
        // 1. Mid-word contraction / possessive (don't, writer's)
        if (prev && letterRe.test(prev) && next && letterRe.test(next)) {
          out += '\u2019';
          continue;
        }
        // 2. Leading decade/word elision ('90s, 'tis, 'twas, 'em, 'cause, 'neath, 'round, 'til)
        if (isOpeningBoundaryChar(prev)) {
          var tail = s.slice(i + 1);
          if (/^(?:\d{2}s\b|(?:tis|twas|cause|em|neath|round|til)\b)/i.test(tail)) {
            out += '\u2019';
          } else {
            out += '\u2018';
          }
          continue;
        }
        out += '\u2019';
        continue;
      }

      out += ch;
    }

    return out;
  }

  function applySmartTypography(input) {
    if (input == null) return '';
    var str = String(input);
    if (!str) return '';
    var segs = splitProtectedTypographySegments(str);
    var out = '';
    for (var i = 0; i < segs.length; i += 1) {
      var seg = segs[i];
      if (seg.protected) {
        out += seg.text;
      } else {
        var prevChar = out.length > 0 ? out[out.length - 1] : '';
        out += convertProseTypographySegment(seg.text, prevChar);
      }
    }
    return out;
  }

  /* --------------------------------------------------------------------------
   * Offline KaTeX Renderer (MathML output — works offline without CDN fonts)
   * ------------------------------------------------------------------------*/

  function getKatexInstance() {
    if (root && root.katex && typeof root.katex.renderToString === 'function') return root.katex;
    if (typeof globalThis !== 'undefined' && globalThis.katex && typeof globalThis.katex.renderToString === 'function') {
      return globalThis.katex;
    }
    if (typeof require === 'function') {
      try {
        var loaded = require('katex');
        if (loaded && typeof loaded.renderToString === 'function') return loaded;
      } catch (_) {
        // fallback below
      }
    }
    return null;
  }

  function renderLatex(tex, displayMode) {
    var cleanTex = String(tex == null ? '' : tex).trim();
    if (!cleanTex) return '';
    var katexLib = getKatexInstance();
    if (katexLib) {
      try {
        return katexLib.renderToString(cleanTex, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          output: 'mathml',
          strict: false
        });
      } catch (_) {
        // fall through to escaped fallback
      }
    }
    return '<code class="wo-math-fallback">' + escapeHtml(cleanTex) + '</code>';
  }

  /* --------------------------------------------------------------------------
   * Base64 / UTF-8 / Binary & Multipart Helpers (Browser + Electron + Node)
   * ------------------------------------------------------------------------*/

  function utf8ToBytes(str) {
    var text = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text);
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(text, 'utf8'));
    }
    var bytes = [];
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return new Uint8Array(bytes);
  }

  function bytesToBase64(uint8) {
    var arr = uint8 instanceof Uint8Array ? uint8 : new Uint8Array(uint8);
    if (typeof Buffer !== 'undefined' && typeof window === 'undefined') {
      return Buffer.from(arr).toString('base64');
    }
    var bin = '';
    for (var i = 0; i < arr.length; i += 1) {
      bin += String.fromCharCode(arr[i]);
    }
    if (typeof btoa === 'function') return btoa(bin);
    return Buffer.from(arr).toString('base64');
  }

  function base64ToBytes(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
      return new Uint8Array(Buffer.from(clean, 'base64'));
    }
    var bin = atob(clean);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function toBase64Url(uint8OrStr) {
    var bytes = typeof uint8OrStr === 'string' ? utf8ToBytes(uint8OrStr) : uint8OrStr;
    return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function hexToBytes(hexStr) {
    var clean = String(hexStr || '').trim();
    if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
      return null;
    }
    var out = new Uint8Array(clean.length / 2);
    for (var i = 0; i < out.length; i += 1) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function dataUriToBinary(dataUri) {
    var match = String(dataUri || '').match(/^data:([^;]+);base64,([\s\S]+)$/i);
    if (!match) return null;
    var mimeType = match[1].toLowerCase();
    var bytes = base64ToBytes(match[2]);
    var ext = mimeType.indexOf('png') !== -1
      ? 'png'
      : (mimeType.indexOf('webp') !== -1 ? 'webp' : (mimeType.indexOf('gif') !== -1 ? 'gif' : 'jpg'));
    return {
      mimeType: mimeType,
      bytes: bytes,
      ext: ext
    };
  }

  function buildMultipartFormData(fields, filePart) {
    var boundary = '----WriteOnBoundary' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    var parts = [];
    var fObj = fields || {};
    Object.keys(fObj).forEach(function (k) {
      if (fObj[k] == null || fObj[k] === '') return;
      parts.push(
        utf8ToBytes(
          '--' + boundary + '\r\n' +
          'Content-Disposition: form-data; name="' + String(k).replace(/"/g, '') + '"\r\n\r\n' +
          String(fObj[k]) + '\r\n'
        )
      );
    });
    if (filePart && filePart.bytes) {
      var safeName = String(filePart.filename || 'image.png').replace(/["\r\n]/g, '_');
      var mime = filePart.mimeType || 'image/png';
      parts.push(
        utf8ToBytes(
          '--' + boundary + '\r\n' +
          'Content-Disposition: form-data; name="' + (filePart.fieldName || 'file') + '"; filename="' + safeName + '"\r\n' +
          'Content-Type: ' + mime + '\r\n\r\n'
        )
      );
      parts.push(filePart.bytes instanceof Uint8Array ? filePart.bytes : new Uint8Array(filePart.bytes));
      parts.push(utf8ToBytes('\r\n'));
    }
    parts.push(utf8ToBytes('--' + boundary + '--\r\n'));

    var totalLen = parts.reduce(function (acc, p) { return acc + p.length; }, 0);
    var combined = new Uint8Array(totalLen);
    var pos = 0;
    parts.forEach(function (p) {
      combined.set(p, pos);
      pos += p.length;
    });

    return {
      bytes: combined,
      contentType: 'multipart/form-data; boundary=' + boundary
    };
  }

  /* --------------------------------------------------------------------------
   * Unified Binary-Capable HTTP Transport
   * ------------------------------------------------------------------------*/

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

  async function executeHttpRequest(url, options, customTransport) {
    var opts = options || {};
    var method = (opts.method || 'GET').toUpperCase();
    var headers = Object.assign({}, opts.headers || {});
    var hasBodyBytes = opts.bodyBytes && opts.bodyBytes.length > 0;

    if (typeof customTransport === 'function') {
      var cRes = await customTransport(url, {
        method: method,
        headers: headers,
        body: opts.body,
        bodyBytes: opts.bodyBytes
      });
      return {
        ok: Boolean(cRes && cRes.ok),
        status: cRes ? cRes.status : 0,
        text: cRes && cRes.text != null ? String(cRes.text) : '',
        headers: normalizeHeadersMap(cRes && cRes.headers)
      };
    }

    if (
      typeof window !== 'undefined' &&
      window.electronAPI &&
      typeof window.electronAPI.httpRequest === 'function'
    ) {
      var ePayload = {
        method: method,
        headers: headers,
        body: opts.body,
        bodyBase64: hasBodyBytes ? bytesToBase64(opts.bodyBytes) : undefined
      };
      var eRes = await window.electronAPI.httpRequest(url, ePayload);
      return {
        ok: Boolean(eRes && eRes.ok),
        status: eRes ? eRes.status : 0,
        text: eRes && eRes.text != null ? String(eRes.text) : '',
        headers: normalizeHeadersMap(eRes && eRes.headers)
      };
    }

    if (
      typeof window !== 'undefined' &&
      window.scriptableAPI &&
      typeof window.scriptableAPI.httpRequest === 'function'
    ) {
      var sPayload = {
        method: method,
        headers: headers,
        body: opts.body,
        bodyBase64: hasBodyBytes ? bytesToBase64(opts.bodyBytes) : undefined
      };
      var sRes = await window.scriptableAPI.httpRequest(url, sPayload);
      return {
        ok: Boolean(sRes && sRes.ok),
        status: sRes ? sRes.status : 0,
        text: sRes && sRes.text != null ? String(sRes.text) : '',
        headers: normalizeHeadersMap(sRes && sRes.headers)
      };
    }

    var targetUrl = opts.proxyUrl ? applyProxyPrefix(url, opts.proxyUrl) : url;
    var fetchOpts = {
      method: method,
      headers: headers
    };
    if (hasBodyBytes) fetchOpts.body = opts.bodyBytes;
    else if (opts.body != null) fetchOpts.body = opts.body;

    try {
      var fRes = await fetch(targetUrl, fetchOpts);
      var fText = await fRes.text();
      return {
        ok: fRes.ok,
        status: fRes.status,
        text: fText,
        headers: normalizeHeadersMap(fRes.headers)
      };
    } catch (err) {
      var proto = typeof location !== 'undefined' && location.protocol ? location.protocol : '';
      if (!opts.proxyUrl && (proto === 'http:' || proto === 'https:')) {
        try {
          var relayRes = await fetch('/__writeon_proxy?url=' + encodeURIComponent(url), fetchOpts);
          var relayHeaders = normalizeHeadersMap(relayRes.headers);
          if (relayHeaders['x-writeon-proxy'] === '1') {
            var relayText = await relayRes.text();
            return {
              ok: relayRes.ok,
              status: relayRes.status,
              text: relayText,
              headers: relayHeaders
            };
          }
        } catch (_) {
          // Fall through to helpful CORS / origin error below
        }
      }
      var errBase = err && err.message ? err.message : 'Network request blocked';
      var netMsg =
        proto === 'file:'
          ? errBase +
            ' — Opened as file:// (Origin: null), which Ghost blocks. Open write_on.html via http://localhost:8765 (double-click Start_Write_On_Browser.bat or run "python -m http.server 8765"), use Write_On.exe, or enable Origin: null on your blog (see “Ghost refuses this page? How to allow it” below).'
          : errBase +
            ' (Browsers block cross-origin requests unless CORS is enabled on the destination, served via Start_Write_On_Browser.bat / http://localhost:8765, or via Write_On.exe.)';
      var netErr = new Error(netMsg);
      netErr.isCorsLikely = true;
      throw netErr;
    }
  }

  /* --------------------------------------------------------------------------
   * Ghost Admin API v5 (a self-hosted Ghost blog, at the URL the person enters)
   * ------------------------------------------------------------------------*/

  function sha256Bytes(msgBytes) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = msgBytes.length;
    var totalLen = ((len + 9 + 63) >> 6) << 6;
    var padded = new Uint8Array(totalLen);
    padded.set(msgBytes, 0);
    padded[len] = 0x80;
    var bitLenHi = Math.floor((len * 8) / 0x100000000);
    var bitLenLo = (len * 8) >>> 0;
    padded[totalLen - 8] = (bitLenHi >>> 24) & 0xff;
    padded[totalLen - 7] = (bitLenHi >>> 16) & 0xff;
    padded[totalLen - 6] = (bitLenHi >>> 8) & 0xff;
    padded[totalLen - 5] = bitLenHi & 0xff;
    padded[totalLen - 4] = (bitLenLo >>> 24) & 0xff;
    padded[totalLen - 3] = (bitLenLo >>> 16) & 0xff;
    padded[totalLen - 2] = (bitLenLo >>> 8) & 0xff;
    padded[totalLen - 1] = bitLenLo & 0xff;

    function rotr(x, n) {
      return (x >>> n) | (x << (32 - n));
    }

    var W = new Array(64);
    for (var offset = 0; offset < totalLen; offset += 64) {
      for (var t = 0; t < 16; t += 1) {
        var o = offset + t * 4;
        W[t] = ((padded[o] << 24) | (padded[o + 1] << 16) | (padded[o + 2] << 8) | padded[o + 3]) >>> 0;
      }
      for (t = 16; t < 64; t += 1) {
        var s0 = (rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3)) >>> 0;
        var s1 = (rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10)) >>> 0;
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t += 1) {
        var S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
        var ch = ((e & f) ^ ((~e) & g)) >>> 0;
        var temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        var S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
        var maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }

    var digest = new Uint8Array(32);
    for (var i = 0; i < 8; i += 1) {
      digest[i * 4] = (H[i] >>> 24) & 0xff;
      digest[i * 4 + 1] = (H[i] >>> 16) & 0xff;
      digest[i * 4 + 2] = (H[i] >>> 8) & 0xff;
      digest[i * 4 + 3] = H[i] & 0xff;
    }
    return digest;
  }

  function hmacSha256PureJs(keyBytes, msgBytes) {
    var key = keyBytes.length > 64 ? sha256Bytes(keyBytes) : keyBytes;
    var iPad = new Uint8Array(64 + msgBytes.length);
    var oPad = new Uint8Array(64 + 32);
    for (var i = 0; i < 64; i += 1) {
      var kb = i < key.length ? key[i] : 0;
      iPad[i] = kb ^ 0x36;
      oPad[i] = kb ^ 0x5c;
    }
    iPad.set(msgBytes, 64);
    var innerDigest = sha256Bytes(iPad);
    oPad.set(innerDigest, 64);
    return sha256Bytes(oPad);
  }

  async function hmacSha256(secretBytes, messageStr) {
    var msgBytes = utf8ToBytes(messageStr);
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof globalThis.crypto.subtle.importKey === 'function'
    ) {
      var key = await globalThis.crypto.subtle.importKey(
        'raw',
        secretBytes,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      var sig = await globalThis.crypto.subtle.sign('HMAC', key, msgBytes);
      return new Uint8Array(sig);
    }
    if (typeof require === 'function') {
      var nodeCrypto = require('crypto');
      var hmac = nodeCrypto.createHmac('sha256', Buffer.from(secretBytes));
      hmac.update(Buffer.from(msgBytes));
      return new Uint8Array(hmac.digest());
    }
    return hmacSha256PureJs(secretBytes, msgBytes);
  }

  async function createGhostAdminJwt(adminApiKey, nowSec) {
    var rawKey = String(adminApiKey || '').trim();
    var parts = rawKey.split(':');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      throw new Error('Ghost Admin API Key must be in "id:secret" format from Ghost Settings -> Integrations.');
    }
    var id = parts[0].trim();
    var secretBytes = hexToBytes(parts[1].trim());
    if (!secretBytes) {
      throw new Error('Ghost Admin API Key secret must be valid hexadecimal.');
    }

    var iat = typeof nowSec === 'number' && !isNaN(nowSec) ? Math.floor(nowSec) : Math.floor(Date.now() / 1000);
    var headerB64 = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: id }));
    var payloadB64 = toBase64Url(JSON.stringify({ iat: iat, exp: iat + 300, aud: '/admin/' }));
    var signingInput = headerB64 + '.' + payloadB64;
    var sigBytes = await hmacSha256(secretBytes, signingInput);
    return signingInput + '.' + toBase64Url(sigBytes);
  }

  /** Asked for when no Ghost URL has been entered: nothing is sent without one (slice L2). */
  var NO_GHOST_URL = "Enter your blog's Ghost URL first (Blog URL, above).";

  function normalizeGhostSiteUrl(siteUrl) {
    var u = String(siteUrl || '').trim().replace(/\/+$/, '');
    if (!u) throw new Error(NO_GHOST_URL);
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }

  /** What the publishing text calls the blog: its host as entered, or "your blog" before one is. */
  function ghostBlogName(siteUrl) {
    var host = String(siteUrl || '').trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
    return host || 'your blog';
  }

  async function testGhostConnection(params, transportFn) {
    var p = params || {};
    var base = normalizeGhostSiteUrl(p.siteUrl);
    var token = await createGhostAdminJwt(p.adminApiKey);
    var url = base + '/ghost/api/admin/site/';
    var res = await executeHttpRequest(
      url,
      {
        method: 'GET',
        headers: {
          Authorization: 'Ghost ' + token,
          'Accept-Version': 'v5.0'
        },
        proxyUrl: p.proxyUrl
      },
      transportFn
    );
    if (!res.ok) {
      throw new Error('Ghost API error (' + res.status + '): ' + res.text.slice(0, 220));
    }
    var parsed = {};
    try {
      parsed = JSON.parse(res.text || '{}');
    } catch (_) {
      parsed = {};
    }
    var authRes = await executeHttpRequest(
      base + '/ghost/api/admin/posts/?limit=1',
      {
        method: 'GET',
        headers: {
          Authorization: 'Ghost ' + token,
          'Accept-Version': 'v5.0'
        },
        proxyUrl: p.proxyUrl
      },
      transportFn
    );
    if (!authRes.ok) {
      throw new Error('Ghost Admin API Key rejected (' + authRes.status + '): ' + authRes.text.slice(0, 220));
    }
    return {
      ok: true,
      siteTitle: (parsed.site && parsed.site.title) || base,
      url: (parsed.site && parsed.site.url) || base
    };
  }

  /** A link run as an anchor to its address when that is safe, else its words alone. */
  function htmlLink(r, opts) {
    var words = renderHtmlRunsForGhost(r.text, opts).html;
    var href = Links.safeHref(r.href);
    return href ? '<a href="' + escapeHtml(href) + '">' + words + '</a>' : words;
  }

  /** A link in a LinkedIn post, which takes no markup: its words then its address, or the address alone. */
  function linkedinLinkText(words, href) {
    var safe = Links.safeHref(href);
    if (!safe || words === safe) return safe || words;
    return words + ' (' + safe + ')';
  }

  /** A run's HTML in its style: code, bold, italic or both. */
  function htmlStyled(r, content) {
    if (r.code) return '<code>' + content + '</code>';
    if (r.bold && r.italic) return '<strong><em>' + content + '</em></strong>';
    if (r.bold) return '<strong>' + content + '</strong>';
    if (r.italic) return '<em>' + content + '</em>';
    return content;
  }

  function renderHtmlRunsForGhost(text, opts) {
    var o = opts || {};
    var imageUrlMap = o.imageUrlMap || {};
    var parseRuns = o.parseInlineRuns;
    var runs = parseRuns ? parseRuns(text) : [{ text: String(text || '') }];
    var containsMath = false;

    var html = runs
      .map(function (r) {
        if (r.image) {
          var resolvedSrc = imageUrlMap[r.src] || r.src || '';
          var altEsc = escapeHtml(r.alt || '');
          return '<img src="' + escapeHtml(resolvedSrc) + '" alt="' + altEsc + '" loading="lazy" />';
        }
        if (r.math) {
          containsMath = true;
          return renderLatex(r.text, Boolean(r.display));
        }
        if (r.hardBreak) return '<br />';
        var content = r.link ? htmlLink(r, o) : escapeHtml(r.text);
        return r.strike ? '<s>' + htmlStyled(r, content) + '</s>' : htmlStyled(r, content);
      })
      .join('');

    return { html: html, containsMath: containsMath };
  }

  function buildGhostPostHtml(doc, Core, opts) {
    var o = opts || {};
    var imageUrlMap = o.imageUrlMap || {};
    var imageMetaMap = (doc && doc.meta && doc.meta.images) || {};
    var cleanBlocks = Core.resolveCleanBlocks(doc);
    var postTitle = String(o.title || (doc && doc.title) || '').trim();
    var startIdx = 0;
    if (
      cleanBlocks.length > 0 &&
      cleanBlocks[0].type === 'h1' &&
      postTitle &&
      Core.stripMarkdownFormatting(cleanBlocks[0].text).trim() === postTitle
    ) {
      startIdx = 1;
    }

    var chunks = [];
    var i = startIdx;
    while (i < cleanBlocks.length) {
      var b = cleanBlocks[i];

      if (b.type === 'ul' || b.type === 'ol') {
        var listHasMath = false;
        var list = Formats.htmlList(cleanBlocks, i, function (text) {
          var itemRendered = renderHtmlRunsForGhost(text, { imageUrlMap: imageUrlMap, parseInlineRuns: Core.parseInlineRuns });
          if (itemRendered.containsMath) listHasMath = true;
          return itemRendered.html;
        });
        var listHtml = list.text;
        i = list.next;
        chunks.push(
          listHasMath
            ? '<!--kg-card-begin: html-->\n' + listHtml + '\n<!--kg-card-end: html-->'
            : listHtml
        );
        continue;
      }

      if (b.type === 'hr' || b.type === 'code') {
        chunks.push(b.type === 'hr' ? '<hr />' : Formats.htmlCode(b));
        i += 1;
        continue;
      }

      // Check standalone image block -> Koenig figure card
      var standaloneImg = String(b.text || '').trim().match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/);
      if (standaloneImg) {
        var imgAlt = standaloneImg[1] || '';
        var rawSrc = standaloneImg[2].trim();
        var mappedSrc = imageUrlMap[rawSrc] || rawSrc;
        var imgId = rawSrc.indexOf('wo-img://') === 0 ? rawSrc.slice('wo-img://'.length) : '';
        var imgInfo = imgId ? imageMetaMap[imgId] : null;
        var widthCls =
          imgInfo && imgInfo.cardWidth === 'wide'
            ? ' kg-width-wide'
            : (imgInfo && imgInfo.cardWidth === 'full' ? ' kg-width-full' : '');
        var hasCaption = Boolean(imgAlt.trim());
        chunks.push(
          '<figure class="kg-card kg-image-card' +
            widthCls +
            (hasCaption ? ' kg-card-hascaption' : '') +
            '">' +
            '<img src="' +
            escapeHtml(mappedSrc) +
            '" class="kg-image" alt="' +
            escapeHtml(imgAlt) +
            '" loading="lazy" />' +
            (hasCaption ? '<figcaption>' + escapeHtml(imgAlt) + '</figcaption>' : '') +
            '</figure>'
        );
        i += 1;
        continue;
      }

      // Check standalone display math block $$...$$
      var trimmedRaw = String(b.text || '').trim();
      var displayMathMatch = trimmedRaw.match(/^\$\$([\s\S]+?)\$\$$/);
      if (displayMathMatch) {
        chunks.push(
          '<!--kg-card-begin: html-->\n<div class="wo-ghost-math">' +
            renderLatex(displayMathMatch[1], true) +
            '</div>\n<!--kg-card-end: html-->'
        );
        i += 1;
        continue;
      }

      var blockRendered = renderHtmlRunsForGhost(b.text, {
        imageUrlMap: imageUrlMap,
        parseInlineRuns: Core.parseInlineRuns
      });
      var wrappedHtml;
      if (b.type === 'h1') wrappedHtml = '<h1>' + blockRendered.html + '</h1>';
      else if (b.type === 'h2') wrappedHtml = '<h2>' + blockRendered.html + '</h2>';
      else if (/^h[3-6]$/.test(b.type)) wrappedHtml = '<' + b.type + '>' + blockRendered.html + '</' + b.type + '>';
      else if (b.type === 'quote') wrappedHtml = '<blockquote>' + blockRendered.html + '</blockquote>';
      else wrappedHtml = '<p>' + blockRendered.html + '</p>';

      chunks.push(
        blockRendered.containsMath
          ? '<!--kg-card-begin: html-->\n' + wrappedHtml + '\n<!--kg-card-end: html-->'
          : wrappedHtml
      );
      i += 1;
    }

    return chunks.join('\n');
  }

  function collectActiveImageRefs(doc, Core, extraRef) {
    var cleanBlocks = Core.resolveCleanBlocks(doc);
    var seen = {};
    var refs = [];
    function pushRef(src) {
      var s = String(src || '').trim();
      if (!s || seen[s]) return;
      if (s.indexOf('wo-img://') === 0 || s.indexOf('data:image/') === 0) {
        seen[s] = true;
        refs.push(s);
      }
    }
    cleanBlocks.forEach(function (b) {
      var runs = Core.parseInlineRuns(b.text);
      runs.forEach(function (r) {
        if (r.image && r.src) pushRef(r.src);
      });
    });
    if (extraRef) pushRef(extraRef);
    return refs;
  }

  async function uploadGhostImage(siteUrl, token, proxyUrl, dataUri, filename, transportFn) {
    var bin = dataUriToBinary(dataUri);
    if (!bin) {
      throw new Error('Could not decode inline image binary for upload.');
    }
    var fname = filename || 'write-on-image.' + bin.ext;
    var mp = buildMultipartFormData(
      { purpose: 'image', ref: fname },
      { fieldName: 'file', filename: fname, mimeType: bin.mimeType, bytes: bin.bytes }
    );

    var uploadUrl = siteUrl + '/ghost/api/admin/images/upload/';
    var res = await executeHttpRequest(
      uploadUrl,
      {
        method: 'POST',
        headers: {
          Authorization: 'Ghost ' + token,
          'Accept-Version': 'v5.0',
          'Content-Type': mp.contentType
        },
        bodyBytes: mp.bytes,
        proxyUrl: proxyUrl
      },
      transportFn
    );
    if (!res.ok) {
      throw new Error('Ghost image upload failed (' + res.status + '): ' + res.text.slice(0, 220));
    }
    var json = JSON.parse(res.text || '{}');
    var uploadedUrl = json.images && json.images[0] && json.images[0].url;
    if (!uploadedUrl) {
      throw new Error('Ghost image upload returned no URL.');
    }
    return uploadedUrl;
  }

  async function publishToGhost(params, Core, transportFn) {
    var p = params || {};
    var doc = p.doc;
    if (!doc) throw new Error('No document to publish.');
    var siteUrl = normalizeGhostSiteUrl(p.siteUrl);
    var token = await createGhostAdminJwt(p.adminApiKey);
    var imagesStore = (doc.meta && doc.meta.images) || {};

    var imageRefs = collectActiveImageRefs(doc, Core, p.featureImageRef);
    var imageUrlMap = {};
    var uploadedCount = 0;

    for (var r = 0; r < imageRefs.length; r += 1) {
      var ref = imageRefs[r];
      var dataUri = ref;
      var filename = 'image-' + (r + 1) + '.png';
      if (ref.indexOf('wo-img://') === 0) {
        var imgId = ref.slice('wo-img://'.length);
        var entry = imagesStore[imgId];
        if (!entry || !entry.dataUri) continue;
        dataUri = entry.dataUri;
        filename = entry.filename || imgId + '.png';
      }
      var hosted = await uploadGhostImage(siteUrl, token, p.proxyUrl, dataUri, filename, transportFn);
      imageUrlMap[ref] = hosted;
      uploadedCount += 1;
    }

    var cleanBlocks = Core.resolveCleanBlocks(doc);
    var resolvedTitle = String(p.title || doc.title || '').trim();
    if (!resolvedTitle || resolvedTitle === 'Untitled') {
      if (cleanBlocks.length > 0 && cleanBlocks[0].type === 'h1') {
        resolvedTitle = Core.stripMarkdownFormatting(cleanBlocks[0].text).trim();
      }
    }
    if (!resolvedTitle) resolvedTitle = 'Untitled Post';

    var html = buildGhostPostHtml(doc, Core, {
      title: resolvedTitle,
      imageUrlMap: imageUrlMap
    });

    var tags = String(p.tagsCsv || '')
      .split(',')
      .map(function (t) { return t.trim(); })
      .filter(Boolean)
      .map(function (name) { return { name: name }; });

    var postObj = {
      title: resolvedTitle,
      html: html,
      status: p.status === 'published' ? 'published' : 'draft'
    };
    if (tags.length > 0) postObj.tags = tags;
    if (p.slug && String(p.slug).trim()) postObj.slug = String(p.slug).trim();
    if (p.excerpt && String(p.excerpt).trim()) postObj.custom_excerpt = String(p.excerpt).trim();
    if (p.featureImageRef) {
      postObj.feature_image = imageUrlMap[p.featureImageRef] || p.featureImageRef;
    }

    var isUpdate = Boolean(p.existingPostId && p.updatedAt);
    var endpoint = isUpdate
      ? siteUrl + '/ghost/api/admin/posts/' + encodeURIComponent(p.existingPostId) + '/?source=html'
      : siteUrl + '/ghost/api/admin/posts/?source=html';
    if (isUpdate) {
      postObj.updated_at = p.updatedAt;
    }

    var res = await executeHttpRequest(
      endpoint,
      {
        method: isUpdate ? 'PUT' : 'POST',
        headers: {
          Authorization: 'Ghost ' + token,
          'Accept-Version': 'v5.0',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ posts: [postObj] }),
        proxyUrl: p.proxyUrl
      },
      transportFn
    );

    if (!res.ok) {
      throw new Error('Ghost publish error (' + res.status + '): ' + res.text.slice(0, 260));
    }

    var parsed = JSON.parse(res.text || '{}');
    var post = (parsed.posts && parsed.posts[0]) || {};
    return {
      post: post,
      id: post.id,
      updatedAt: post.updated_at,
      status: post.status || postObj.status,
      url: post.url || (post.slug ? siteUrl + '/' + post.slug + '/' : siteUrl),
      editorUrl: post.id ? siteUrl + '/ghost/#/editor/post/' + post.id : siteUrl + '/ghost/',
      uploadedImages: uploadedCount
    };
  }

  /**
   * Where the Ghost help applies (DR5b). The CORS help only on file://, where the browser sends
   * Origin: null. The proxy URL only where the page fetches Ghost itself: the desktop app and the
   * Scriptable build send through their own transport, and the hosted app's connect-src 'self'
   * refuses any other origin, so there it would do nothing.
   */
  function ghostHelpPlaces(env) {
    var e = env || {};
    var pageFetches = !e.electron && !e.scriptable && !e.hosted;
    return { corsHelp: pageFetches && e.protocol === 'file:', proxyUrl: pageFetches };
  }

  function getGhostCorsConfigSnippet(origin) {
    var note =
      '# Note: your Ghost blog may already allow http://localhost and http://127.0.0.1 out of the box.\n' +
      '# Use Start_Write_On_Browser.bat (or python -m http.server 8765) for zero server edits,\n' +
      '# OR add ONLY Origin: null (file://) rules below without duplicating localhost CORS.';
    return [
      note,
      '',
      '# --- Option 1: Caddyfile (inside your blog\'s site block { ... }) ---',
      '@writeon_file_preflight {',
      '  path /ghost/api/admin/*',
      '  method OPTIONS',
      '  header Origin null',
      '}',
      'handle @writeon_file_preflight {',
      '  header Access-Control-Allow-Origin "null"',
      '  header Access-Control-Allow-Methods "GET, POST, PUT, DELETE, OPTIONS"',
      '  header Access-Control-Allow-Headers "Authorization, Content-Type, Accept-Version"',
      '  header Access-Control-Max-Age "86400"',
      '  respond "" 204',
      '}',
      '@writeon_file_api {',
      '  path /ghost/api/admin/*',
      '  header Origin null',
      '}',
      'header @writeon_file_api Access-Control-Allow-Origin "null"',
      '',
      '# --- Option 2: Nginx ---',
      '# Outside server {} block:',
      'map $http_origin $wo_null_cors {',
      '  default "";',
      '  "null"  "null";',
      '}',
      '# Inside the server {} block for your blog:',
      'location ^~ /ghost/api/admin/ {',
      "  add_header 'Access-Control-Allow-Origin' $wo_null_cors always;",
      '  set $wo_null_opt "${http_origin}:${request_method}";',
      '  if ($wo_null_opt = "null:OPTIONS") {',
      "    add_header 'Access-Control-Allow-Origin' 'null' always;",
      "    add_header 'Access-Control-Allow-Methods' 'GET, POST, PUT, DELETE, OPTIONS' always;",
      "    add_header 'Access-Control-Allow-Headers' 'Authorization, Content-Type, Accept-Version' always;",
      '    return 204;',
      '  }',
      '  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
      '  proxy_set_header X-Forwarded-Proto $scheme;',
      '  proxy_set_header Host $http_host;',
      '  proxy_pass http://127.0.0.1:2368;',
      '}'
    ].join('\n');
  }

  /* --------------------------------------------------------------------------
   * LinkedIn Posts API, Guided OAuth & @Mention Formatting
   * ------------------------------------------------------------------------*/

  function escapeLinkedinLittleTextSegment(str) {
    return String(str || '').replace(/([\\|{}@[\]()<>#*_~])/g, '\\$1');
  }

  function escapeLinkedinCommentary(text) {
    var raw = String(text == null ? '' : text);
    var mentionRe = /@\[([^\]]+)\]\((urn:li:(?:person|organization):[A-Za-z0-9_-]+)\)/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = mentionRe.exec(raw)) !== null) {
      if (m.index > last) {
        out += escapeLinkedinLittleTextSegment(raw.slice(last, m.index));
      }
      out += '@[' + m[1].trim() + '](' + m[2].trim() + ')';
      last = mentionRe.lastIndex;
    }
    if (last < raw.length) {
      out += escapeLinkedinLittleTextSegment(raw.slice(last));
    }
    return out;
  }

  function stripLinkedinMentionsForClipboard(text) {
    return String(text == null ? '' : text).replace(
      /@\[([^\]]+)\]\(urn:li:(?:person|organization):[A-Za-z0-9_-]+\)/g,
      '@$1'
    );
  }

  /** A block's line in a LinkedIn post: a list item bulleted or numbered, three spaces a level in; a quote in quotation marks. */
  function linkedinLine(b, cleanText, number) {
    if (Formats.isItem(b)) {
      var marker = b.type === 'ol' ? number + '. ' : '\u2022 ';
      return { text: new Array(Formats.levelOf(b) + 1).join('   ') + marker + cleanText, item: true };
    }
    if (b.type === 'quote') return { text: '\u201c' + cleanText.replace(/^["\u201c]|["\u201d]$/g, '') + '\u201d' };
    return { text: cleanText };
  }

  function formatDraftForLinkedin(doc, Core) {
    var cleanBlocks = Core.resolveCleanBlocks(doc);
    var firstImageRef = '';
    var lines = [];

    var nums = Formats.numbers(cleanBlocks);
    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      if (b.type === 'hr' || b.type === 'code') {
        lines.push({ text: b.type === 'hr' ? '---' : b.text });
        continue;
      }
      var runs = Core.parseInlineRuns(b.text);
      var textParts = [];
      runs.forEach(function (r) {
        if (r.image) {
          if (!firstImageRef && r.src) firstImageRef = r.src;
          return;
        }
        if (r.math) {
          textParts.push(r.text.trim());
          return;
        }
        textParts.push(r.link ? linkedinLinkText(Core.stripMarkdownFormatting(r.text), r.href) : r.text || '');
      });
      var cleanText = textParts.join('').replace(/\s{2,}/g, ' ').trim();
      if (!cleanText) continue;

      lines.push(linkedinLine(b, cleanText, nums[i]));
    }

    // Group adjacent list lines tightly, double-newline between paragraphs
    var formatted = '';
    for (var j = 0; j < lines.length; j += 1) {
      var cur = lines[j];
      if (j === 0) {
        formatted = cur.text;
      } else {
        formatted += (lines[j - 1].item && cur.item ? '\n' : '\n\n') + cur.text;
      }
    }

    return {
      text: formatted,
      firstImageRef: firstImageRef
    };
  }

  function buildLinkedinOAuthUrl(opts) {
    var o = opts || {};
    var clientId = String(o.clientId || '').trim();
    if (!clientId) throw new Error('Enter your LinkedIn Client ID first.');
    var redirectUri = o.redirectUri || 'http://127.0.0.1:43821/linkedin/callback';
    var state = o.state || 'wo_' + Math.random().toString(36).slice(2, 10);
    var scope = o.scope || 'openid profile w_member_social';
    var params = [
      'response_type=code',
      'client_id=' + encodeURIComponent(clientId),
      'redirect_uri=' + encodeURIComponent(redirectUri),
      'state=' + encodeURIComponent(state),
      'scope=' + encodeURIComponent(scope)
    ];
    return 'https://www.linkedin.com/oauth/v2/authorization?' + params.join('&');
  }

  async function exchangeLinkedinAuthCode(params, transportFn) {
    var p = params || {};
    var form = [
      'grant_type=authorization_code',
      'code=' + encodeURIComponent(String(p.code || '').trim()),
      'redirect_uri=' + encodeURIComponent(p.redirectUri || 'http://127.0.0.1:43821/linkedin/callback'),
      'client_id=' + encodeURIComponent(String(p.clientId || '').trim()),
      'client_secret=' + encodeURIComponent(String(p.clientSecret || '').trim())
    ].join('&');

    var res = await executeHttpRequest(
      'https://www.linkedin.com/oauth/v2/accessToken',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
        proxyUrl: p.proxyUrl
      },
      transportFn
    );
    if (!res.ok) {
      throw new Error('LinkedIn token exchange failed (' + res.status + '): ' + res.text.slice(0, 240));
    }
    var json = JSON.parse(res.text || '{}');
    if (!json.access_token) throw new Error('LinkedIn did not return an access_token.');
    return {
      accessToken: json.access_token,
      expiresIn: json.expires_in || 5184000
    };
  }

  async function fetchLinkedinMemberProfile(params, transportFn) {
    var p = params || {};
    var token = String(p.accessToken || '').trim();
    if (!token) throw new Error('LinkedIn Access Token is required.');
    var res = await executeHttpRequest(
      'https://api.linkedin.com/v2/userinfo',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        proxyUrl: p.proxyUrl
      },
      transportFn
    );
    if (!res.ok) {
      throw new Error('LinkedIn profile lookup failed (' + res.status + '): ' + res.text.slice(0, 220));
    }
    var data = JSON.parse(res.text || '{}');
    if (!data.sub) {
      throw new Error('LinkedIn /v2/userinfo did not return a member "sub" ID. Check that "openid" and "profile" scopes are enabled.');
    }
    return {
      sub: String(data.sub),
      authorUrn: 'urn:li:person:' + String(data.sub),
      name: data.name || ((data.given_name || '') + ' ' + (data.family_name || '')).trim() || 'LinkedIn Member'
    };
  }

  async function uploadLinkedinImage(token, authorUrn, imageBinary, proxyUrl, transportFn) {
    var initRes = await executeHttpRequest(
      'https://api.linkedin.com/rest/images?action=initializeUpload',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          'LinkedIn-Version': '202503',
          'X-Restli-Protocol-Version': '2.0.0'
        },
        body: JSON.stringify({
          initializeUploadRequest: {
            owner: authorUrn
          }
        }),
        proxyUrl: proxyUrl
      },
      transportFn
    );
    if (!initRes.ok) {
      throw new Error('LinkedIn image upload init failed (' + initRes.status + '): ' + initRes.text.slice(0, 220));
    }
    var initJson = JSON.parse(initRes.text || '{}');
    var value = initJson.value || initJson;
    var uploadUrl = value.uploadUrl;
    var imageUrn = value.image;
    if (!uploadUrl || !imageUrn) {
      throw new Error('LinkedIn initializeUpload did not return uploadUrl and image URN.');
    }

    var putRes = await executeHttpRequest(
      uploadUrl,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': imageBinary.mimeType || 'image/png'
        },
        bodyBytes: imageBinary.bytes,
        proxyUrl: proxyUrl
      },
      transportFn
    );
    if (!putRes.ok) {
      throw new Error('LinkedIn image binary PUT failed (' + putRes.status + '): ' + putRes.text.slice(0, 220));
    }
    return imageUrn;
  }

  async function publishToLinkedin(params, Core, transportFn) {
    var p = params || {};
    var token = String(p.accessToken || '').trim();
    if (!token) throw new Error('Enter or connect a LinkedIn Access Token first.');

    var authorUrn = String(p.authorUrn || '').trim();
    if (!authorUrn) {
      var profile = await fetchLinkedinMemberProfile({ accessToken: token, proxyUrl: p.proxyUrl }, transportFn);
      authorUrn = profile.authorUrn;
    }

    var commentarySource =
      p.commentary != null && String(p.commentary).trim()
        ? String(p.commentary).trim()
        : (p.doc && Core ? formatDraftForLinkedin(p.doc, Core).text : '');

    if (!commentarySource) {
      throw new Error('Post text cannot be empty.');
    }

    var escapedCommentary = escapeLinkedinCommentary(commentarySource);
    var imageBinary = p.imageBinary;
    var imageAlt = p.imageAlt || '';
    if ((!imageBinary || !imageBinary.bytes || imageBinary.bytes.length === 0) && p.imageRef) {
      var refStr = String(p.imageRef).trim();
      var resolvedDataUri = '';
      if (refStr.indexOf('data:image/') === 0) {
        resolvedDataUri = refStr;
      } else if (refStr.indexOf('wo-img://') === 0) {
        var imgId = refStr.slice('wo-img://'.length);
        var entry = p.doc && p.doc.meta && p.doc.meta.images && p.doc.meta.images[imgId];
        if (entry && entry.dataUri) {
          resolvedDataUri = entry.dataUri;
          if (!imageAlt) imageAlt = entry.alt || entry.filename || '';
        }
      }
      if (resolvedDataUri) {
        imageBinary = dataUriToBinary(resolvedDataUri);
      }
    }
    var imageUrn = '';
    if (imageBinary && imageBinary.bytes && imageBinary.bytes.length > 0) {
      imageUrn = await uploadLinkedinImage(token, authorUrn, imageBinary, p.proxyUrl, transportFn);
    }

    var payload = {
      author: authorUrn,
      commentary: escapedCommentary,
      visibility: p.visibility === 'CONNECTIONS' ? 'CONNECTIONS' : 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: []
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false
    };
    if (imageUrn) {
      payload.content = {
        media: {
          id: imageUrn,
          title: imageAlt || 'Image'
        }
      };
    }

    var res = await executeHttpRequest(
      'https://api.linkedin.com/rest/posts',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          'LinkedIn-Version': '202503',
          'X-Restli-Protocol-Version': '2.0.0'
        },
        body: JSON.stringify(payload),
        proxyUrl: p.proxyUrl
      },
      transportFn
    );
    if (!res.ok) {
      throw new Error('LinkedIn post error (' + res.status + '): ' + res.text.slice(0, 260));
    }

    var bodyJson = {};
    try {
      bodyJson = res.text ? JSON.parse(res.text) : {};
    } catch (_) {
      bodyJson = {};
    }
    var postUrn = (res.headers && res.headers['x-restli-id']) || bodyJson.id || '';
    return {
      ok: true,
      authorUrn: authorUrn,
      postUrn: postUrn,
      imageUrn: imageUrn,
      postUrl: postUrn ? 'https://www.linkedin.com/feed/update/' + encodeURIComponent(postUrn) : 'https://www.linkedin.com/feed/'
    };
  }

  var WriteOnPublish = {
    applySmartTypography: applySmartTypography,
    renderLatex: renderLatex,
    dataUriToBinary: dataUriToBinary,
    buildMultipartFormData: buildMultipartFormData,
    executeHttpRequest: executeHttpRequest,
    createGhostAdminJwt: createGhostAdminJwt,
    testGhostConnection: testGhostConnection,
    buildGhostPostHtml: buildGhostPostHtml,
    renderHtmlRuns: renderHtmlRunsForGhost,
    publishToGhost: publishToGhost,
    getGhostCorsConfigSnippet: getGhostCorsConfigSnippet,
    ghostHelpPlaces: ghostHelpPlaces,
    ghostBlogName: ghostBlogName,
    escapeLinkedinCommentary: escapeLinkedinCommentary,
    stripLinkedinMentionsForClipboard: stripLinkedinMentionsForClipboard,
    formatDraftForLinkedin: formatDraftForLinkedin,
    buildLinkedinOAuthUrl: buildLinkedinOAuthUrl,
    exchangeLinkedinAuthCode: exchangeLinkedinAuthCode,
    fetchLinkedinMemberProfile: fetchLinkedinMemberProfile,
    publishToLinkedin: publishToLinkedin
  };

  root.WriteOnPublish = WriteOnPublish;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPublish;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
