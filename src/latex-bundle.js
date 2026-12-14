/*
 * Write_On's LaTeX exports with their images, and the hosted app's PDF (writing help 14d, issue #22;
 * the owner's decision "images in exports", 13 December 2026; docs/adr/0006, "PDF from LaTeX").
 * A LaTeX export of a draft that shows images becomes a zip: the .tex at its top and each image in
 * images/, decoded from the draft's data URLs and named from its file name, so running LaTeX in the
 * unzipped folder makes the PDF with its pictures. pdfTeX reads PNG and JPEG; any other image keeps
 * its placeholder in the text. On the hosted app the page sends the same export to POST /api/pdf
 * and gets the PDF back. Pure: the draft and Core in, names and bytes out; fetch is passed in.
 */
(function (root) {
  'use strict';

  var DATA_URL = /^data:image\/(png|jpe?g);base64,([\s\S]+)$/i;
  var LOCAL = 'wo-img://';
  var MAX_STEM = 60;
  var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  /* Base64, both ways ------------------------------------------------------------------------ */

  var CODES = (function () {
    var out = {};
    for (var i = 0; i < ALPHABET.length; i += 1) out[ALPHABET[i]] = i;
    return out;
  })();

  /** The bytes a base64 string holds; spaces, line breaks and padding are skipped. */
  function fromBase64(text) {
    var clean = String(text).replace(/[^A-Za-z0-9+/]/g, '');
    var out = new Uint8Array(Math.floor(clean.length * 3 / 4));
    var bits = 0;
    var value = 0;
    var at = 0;
    for (var i = 0; i < clean.length; i += 1) {
      value = (value << 6) | CODES[clean[i]];
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out[at] = (value >> bits) & 0xff;
        at += 1;
      }
    }
    return out;
  }

  function sextet(n, shift) {
    return ALPHABET[(n >> shift) & 63];
  }

  /** Bytes as base64, padded. */
  function toBase64(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var left = bytes.length - i;
      var n = (bytes[i] << 16) | ((left > 1 ? bytes[i + 1] : 0) << 8) | (left > 2 ? bytes[i + 2] : 0);
      out += sextet(n, 18) + sextet(n, 12) + (left > 1 ? sextet(n, 6) : '=') + (left > 2 ? sextet(n, 0) : '=');
    }
    return out;
  }

  /* Which images, under what names ------------------------------------------------------------ */

  /** The data URL and file name behind an image's address, or null when there is none. */
  function source(src, images) {
    if (src.indexOf(LOCAL) !== 0) return { dataUri: src, filename: '' };
    var info = images[src.slice(LOCAL.length)];
    return info && info.dataUri ? { dataUri: info.dataUri, filename: info.filename || '' } : null;
  }

  /** A file name pdfTeX and the server accept: letters, digits and hyphens, then .png or .jpg. */
  function fileName(filename, ext, place, taken) {
    var stem = String(filename).replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MAX_STEM).replace(/-+$/, '');
    if (!stem) stem = 'image-' + place;
    var name = 'images/' + stem + '.' + ext;
    for (var n = 2; taken[name]; n += 1) name = 'images/' + stem + '-' + n + '.' + ext;
    taken[name] = true;
    return name;
  }

  function imageSources(doc, Core) {
    var out = [];
    Core.resolveCleanBlocks(doc, { keepNotes: true }).forEach(function (b) {
      if (b.type === 'code' || b.type === 'hr') return;
      Core.parseInlineRuns(b.text).forEach(function (r) {
        if (r.image && r.src && out.indexOf(r.src) === -1) out.push(r.src);
      });
    });
    return out;
  }

  /**
   * The draft's images for a LaTeX export: { files: [{ name, data }], paths: { src: name } }, each
   * image the showing text uses once, in order, PNG and JPEG only.
   */
  function collect(doc, Core) {
    var images = (doc && doc.meta && doc.meta.images) || {};
    var found = { files: [], paths: {} };
    var taken = {};
    imageSources(doc, Core).forEach(function (src) {
      var from = source(src, images);
      var m = from && DATA_URL.exec(from.dataUri);
      if (!m) return;
      var name = fileName(from.filename, m[1].toLowerCase() === 'png' ? 'png' : 'jpg', found.files.length + 1, taken);
      found.files.push({ name: name, data: fromBase64(m[2]) });
      found.paths[src] = name;
    });
    return found;
  }

  /** The zip's entries: the .tex at the top, then the images. */
  function entries(texName, tex, files) {
    return [{ name: texName, data: tex }].concat(files);
  }

  /* The hosted app's PDF ---------------------------------------------------------------------- */

  var FAILURES = {
    401: 'Sign in again to make a PDF.',
    413: 'The draft and its images are too large for a PDF.',
    429: 'Too many PDFs in a minute. Wait a moment and try again.',
    504: 'The PDF took too long to make (over 30 seconds).'
  };
  var ERRORS = {
    busy: 'The PDF maker is busy. Try again in a few seconds.',
    pdf_too_large: 'The PDF would be too large.',
    pdf_unavailable: 'PDF isn’t available on this server just now.',
    bad_tex: 'The export could not be read.'
  };
  var OFFLINE = 'Write_On’s server can’t be reached. Check the connection and try again.';

  /** What POST /api/pdf is sent: the zip in base64 when there are images, else the LaTeX. */
  function pdfBody(made) {
    return made.zip ? { zip: toBase64(made.zip) } : { tex: made.tex };
  }

  function latexStop(json) {
    var first = (json.lines || [])[0];
    if (!first) return 'LaTeX stopped: the PDF could not be made.';
    return 'LaTeX stopped' + (first.line ? ' at line ' + first.line : '') + ': ' + first.message;
  }

  /** What a failed PDF request says to the person. */
  function pdfFailure(status, json) {
    var error = json && json.error;
    if (error === 'latex_failed') return latexStop(json);
    if (error === 'bad_zip') return 'The export could not be read: ' + json.reason + '.';
    return ERRORS[error] || FAILURES[status] || 'The PDF could not be made (' + status + '). Try again.';
  }

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  function settle(res) {
    if (res.status === 200) {
      return res.arrayBuffer().then(function (buf) { return { ok: true, pdf: new Uint8Array(buf) }; });
    }
    return res.text().then(function (text) {
      return { ok: false, status: res.status, message: pdfFailure(res.status, parseJson(text)) };
    });
  }

  /** POST /api/pdf through fetchImpl: { ok, pdf } or { ok: false, status, message }. */
  function requestPdf(fetchImpl, body) {
    var init = {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Write-On': '1' },
      body: JSON.stringify(body)
    };
    return Promise.resolve()
      .then(function () { return fetchImpl('/api/pdf', init); })
      .then(settle, function () { return { ok: false, status: 0, message: OFFLINE }; });
  }

  /** Whether the server has a compile worker answering (GET /api/pdf), through the account's API client. */
  function pdfAvailable(api) {
    return api.get('/api/pdf').then(function (r) {
      return r.status === 200 && Boolean(r.json && r.json.available);
    });
  }

  /** The PDF's file name from the export's: the article plain, the Tufte classes named. */
  function pdfName(texName, kind) {
    var stem = String(texName).replace(/\.tex$/, '');
    return stem + (kind === 'article' ? '' : '-tufte-' + kind) + '.pdf';
  }

  var api = {
    collect: collect,
    entries: entries,
    fromBase64: fromBase64,
    toBase64: toBase64,
    pdfBody: pdfBody,
    pdfFailure: pdfFailure,
    requestPdf: requestPdf,
    pdfAvailable: pdfAvailable,
    pdfName: pdfName
  };

  root.WriteOnLatexBundle = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
