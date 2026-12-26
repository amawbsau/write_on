/*
 * Write_On Publishing, Smart Typography & Offline KaTeX Adapter
 * - Typographic punctuation formatting (curly quotes, em/en dashes, ellipsis, symbols)
 * - Offline KaTeX LaTeX -> MathML renderer
 * - Ghost Admin API v5 JWT authentication, image upload, and HTML post publishing (the person's own blog)
 * - LinkedIn OAuth 2.0 + Posts API publishing, image attachment, and @mention formatting
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var Links = root.WriteOnLinks || require('./links.js');
  var Shown = root.WriteOnShownImages || require('./shown-images.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var Bytes = root.WriteOnBytes || require('./bytes.js');
  var Tables = root.WriteOnTables || require('./tables.js');
  var Transport = root.WriteOnTransport || require('./transport.js'); // the network: Ghost, LinkedIn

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
   * Binary & Multipart Helpers (bytes, base64 and data URLs are bytes.js's)
   * ------------------------------------------------------------------------*/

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
    var parsed = Bytes.parseDataUrl(dataUri);
    if (!parsed) return null;
    var mimeType = parsed.mimeType;
    var bytes = parsed.bytes;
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
        Bytes.utf8(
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
        Bytes.utf8(
          '--' + boundary + '\r\n' +
          'Content-Disposition: form-data; name="' + (filePart.fieldName || 'file') + '"; filename="' + safeName + '"\r\n' +
          'Content-Type: ' + mime + '\r\n\r\n'
        )
      );
      parts.push(filePart.bytes instanceof Uint8Array ? filePart.bytes : new Uint8Array(filePart.bytes));
      parts.push(Bytes.utf8('\r\n'));
    }
    parts.push(Bytes.utf8('--' + boundary + '--\r\n'));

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
   * Ghost Admin API v5 (a self-hosted Ghost blog, at the URL the person enters)
   * ------------------------------------------------------------------------*/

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
    var headerB64 = Bytes.toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: id }));
    var payloadB64 = Bytes.toBase64Url(JSON.stringify({ iat: iat, exp: iat + 300, aud: '/admin/' }));
    var signingInput = headerB64 + '.' + payloadB64;
    var sigBytes = await Bytes.hmacSha256(secretBytes, signingInput);
    return signingInput + '.' + Bytes.toBase64Url(sigBytes);
  }

  /** Asked for when no Ghost URL has been entered: nothing is sent without one (slice L2). */
  var NO_GHOST_URL = "Enter your blog's Ghost URL first (Blog address, above).";

  function normalizeGhostSiteUrl(siteUrl) {
    var u = String(siteUrl || '').trim().replace(/\/+$/, '');
    if (!u) throw new Error(NO_GHOST_URL);
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }

  /**
   * The host of a blog address that could be one (ED-06 A): http or https, taken as https when no
   * scheme is typed, and a host that is localhost or has a dot. Null for anything else.
   */
  function ghostHost(siteUrl) {
    var typed = String(siteUrl || '').trim();
    var address = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : 'https://' + typed;
    var m = /^https?:\/\/([^\s/?#@:]+)(:\d{1,5})?(?:[/?#]\S*)?$/i.exec(address);
    if (!m) return null;
    var named = m[1].toLowerCase() === 'localhost' || /^[^.]+(\.[^.]+)+$/.test(m[1]);
    return named ? m[1] + (m[2] || '') : null;
  }

  /** What the publishing text calls the blog: the host of a valid address, or "your blog" (L2, ED-06). */
  function ghostBlogName(siteUrl) {
    return ghostHost(siteUrl) || 'your blog';
  }

  var GHOST_URL_EXAMPLE = 'like https://blog.example.com.';

  function ghostUrlProblem(siteUrl) {
    if (!String(siteUrl || '').trim()) return "Enter your blog's Ghost URL, " + GHOST_URL_EXAMPLE;
    return ghostHost(siteUrl) ? '' : "This doesn't look like a web address. Enter your blog's Ghost URL, " + GHOST_URL_EXAMPLE;
  }

  function ghostKeyProblem(adminApiKey) {
    var key = String(adminApiKey || '').trim();
    if (!key) return 'Enter your Admin API key: in Ghost, Settings › Integrations, add a custom integration and copy its Admin API key.';
    var parts = key.split(':');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      return 'An Admin API key is two parts joined by a colon, id:secret. Copy it again from Ghost (Settings › Integrations).';
    }
    return hexToBytes(parts[1]) ? '' : 'The part of the key after the colon should be only the digits and the letters a to f. Copy it again from Ghost.';
  }

  /**
   * The first thing wrong with the Ghost connection as entered, the address before the key (ED-06
   * A): { field: 'siteUrl' | 'adminApiKey', message }, or null when it can be tried.
   */
  function ghostConnectionProblem(params) {
    var p = params || {};
    var url = ghostUrlProblem(p.siteUrl);
    if (url) return { field: 'siteUrl', message: url };
    var key = ghostKeyProblem(p.adminApiKey);
    return key ? { field: 'adminApiKey', message: key } : null;
  }

  async function testBlogConnection(params, transportFn) {
    var p = params || {};
    var base = normalizeGhostSiteUrl(p.siteUrl);
    var token = await createGhostAdminJwt(p.adminApiKey);
    var url = base + '/ghost/api/admin/site/';
    var res = await Transport.httpRequest(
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
    var authRes = await Transport.httpRequest(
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

  function imageTag(src, alt) {
    return '<img src="' + escapeHtml(src) + '" alt="' + alt + '" loading="lazy" />';
  }

  /** A picture on the app's own screen: drawn when the draft holds it, else where it is and its caption in words (docs/adr/0084). */
  function imageOnScreen(src, alt) {
    var shown = Shown.of(src);
    if (shown.uri) return imageTag(shown.uri, alt);
    return '<span class="wo-inline-image-missing">' + escapeHtml(shown.words) + (alt ? ' (' + alt + ')' : '') + '</span>';
  }

  /** The same HTML for the app's own screen, which draws only the pictures the draft holds; an export's keeps every address. */
  function renderScreenRuns(text, opts) {
    return renderHtmlRunsForGhost(text, Object.assign({}, opts, { onScreen: true }));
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
          return o.onScreen ? imageOnScreen(resolvedSrc, altEsc) : imageTag(resolvedSrc, altEsc);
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

  /** A table in a Ghost post (ADR 0053): an HTML card, which Ghost keeps as it is sent. */
  function ghostTable(b, imageUrlMap) {
    var table = Tables.html(Tables.parse(b.text), function (cell) {
      return renderHtmlRunsForGhost(cell, { imageUrlMap: imageUrlMap, parseInlineRuns: Core.parseInlineRuns }).html;
    });
    return '<!--kg-card-begin: html-->\n' + table + '\n<!--kg-card-end: html-->';
  }

  /** A table in a LinkedIn post, which has none (ADR 0053): a row a line, its cells parted by a bar. */
  function linkedinTable(b) {
    return Tables.text(Tables.parse(b.text), function (cell) {
      return Core.parseInlineRuns(cell).map(function (r) {
        if (r.image) return '';
        return r.link ? linkedinLinkText(Core.stripMarkdownFormatting(r.text), r.href) : r.text || '';
      }).join('').trim();
    });
  }

  /** The blocks a LinkedIn post takes whole, not as a line of words: (block) → text. */
  var LINKEDIN_WHOLE = {
    hr: function () { return '---'; },
    code: function (b) { return b.text; },
    table: linkedinTable
  };

  function buildGhostPostHtml(doc, opts) {
    var o = opts || {};
    var imageUrlMap = o.imageUrlMap || {};
    var imageMetaMap = (doc && doc.meta && doc.meta.images) || {};
    var cleanBlocks = Core.resolveCleanBlocks(doc, { citations: 'text' });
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

      if (b.type === 'table') {
        chunks.push(ghostTable(b, imageUrlMap));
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

  function collectActiveImageRefs(doc, extraRef) {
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
    var res = await Transport.httpRequest(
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

  async function publishToBlog(params, transportFn) {
    var p = params || {};
    var doc = p.doc;
    if (!doc) throw new Error('No document to publish.');
    var siteUrl = normalizeGhostSiteUrl(p.siteUrl);
    var token = await createGhostAdminJwt(p.adminApiKey);
    var imagesStore = (doc.meta && doc.meta.images) || {};

    var imageRefs = collectActiveImageRefs(doc, p.featureImageRef);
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

    var html = buildGhostPostHtml(doc, {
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

    var res = await Transport.httpRequest(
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
  function blogHelpPlaces(env) {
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

  function formatDraftForLinkedin(doc) {
    var cleanBlocks = Core.resolveCleanBlocks(doc, { citations: 'text' });
    var firstImageRef = '';
    var lines = [];

    var nums = Formats.numbers(cleanBlocks);
    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      if (Object.prototype.hasOwnProperty.call(LINKEDIN_WHOLE, b.type)) {
        lines.push({ text: LINKEDIN_WHOLE[b.type](b) });
        continue;
      }
      var runs = Core.parseInlineRuns(b.text);
      var textParts = [];
      runs.forEach(function (r) {
        if (r.image) {
          if (!firstImageRef && r.src) firstImageRef = r.src;
          textParts.push(''); // left out: the gap it leaves is closed
          return;
        }
        if (r.math) {
          textParts.push(r.text.trim());
          return;
        }
        textParts.push(r.link ? linkedinLinkText(Core.stripMarkdownFormatting(r.text), r.href) : r.text || '');
      });
      var cleanText = Core.joinPieces(textParts, function (a, b) { return a + b; }).trim();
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

  /** A sign-in's state: 32 random bytes as hex. LinkedIn hands it back with the code, so the return can be told to be this sign-in's. */
  function newLinkedinState() {
    return Array.from(root.crypto.getRandomValues(new Uint8Array(32)), function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  /**
   * The code in the address LinkedIn sent the browser to, once its state is the one this sign-in
   * was started with. Anything else is refused in words, a code on its own too.
   */
  function linkedinCodeFrom(address, state) {
    var pasted = String(address || '').trim();
    if (!pasted) throw new Error('Paste the address LinkedIn sent your browser to first.');
    var query = new URLSearchParams(pasted.slice(pasted.indexOf('?') + 1).replace(/#.*$/, ''));
    if (!query.get('state')) throw new Error('Paste the whole address, from http:// to its end, not only the code.');
    if (!state || query.get('state') !== state) throw new Error('That address isn’t from the sign-in you started here. Click Authorize LinkedIn and sign in again.');
    if (!query.get('code')) throw new Error('LinkedIn sent no code: ' + (query.get('error_description') || query.get('error') || 'sign in again') + '.');
    return query.get('code');
  }

  function buildLinkedinOAuthUrl(opts) {
    var o = opts || {};
    var clientId = String(o.clientId || '').trim();
    if (!clientId) throw new Error('Enter your LinkedIn Client ID first.');
    var redirectUri = o.redirectUri || 'http://127.0.0.1:43821/linkedin/callback';
    var state = o.state || newLinkedinState();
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

    var res = await Transport.httpRequest(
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
    var res = await Transport.httpRequest(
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
    var initRes = await Transport.httpRequest(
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

    var putRes = await Transport.httpRequest(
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

  async function publishToLinkedin(params, transportFn) {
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
        : (p.doc ? formatDraftForLinkedin(p.doc).text : '');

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

    var res = await Transport.httpRequest(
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
    createGhostAdminJwt: createGhostAdminJwt,
    testBlogConnection: testBlogConnection,
    buildGhostPostHtml: buildGhostPostHtml,
    renderHtmlRuns: renderHtmlRunsForGhost,
    renderScreenRuns: renderScreenRuns,
    publishToBlog: publishToBlog,
    getGhostCorsConfigSnippet: getGhostCorsConfigSnippet,
    blogHelpPlaces: blogHelpPlaces,
    ghostBlogName: ghostBlogName,
    ghostConnectionProblem: ghostConnectionProblem,
    escapeLinkedinCommentary: escapeLinkedinCommentary,
    stripLinkedinMentionsForClipboard: stripLinkedinMentionsForClipboard,
    formatDraftForLinkedin: formatDraftForLinkedin,
    newLinkedinState: newLinkedinState,
    linkedinCodeFrom: linkedinCodeFrom,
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
