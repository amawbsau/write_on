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

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);
  var Bytes = root.WriteOnBytes || require('./bytes.js');

  var IMAGE = /^image\/(png|jpe?g)$/;
  var LOCAL = 'wo-img://';
  var MAX_STEM = 60;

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
      var image = from && Bytes.parseDataUrl(from.dataUri);
      var m = image && IMAGE.exec(image.mimeType);
      if (!m) return;
      var name = fileName(from.filename, m[1] === 'png' ? 'png' : 'jpg', found.files.length + 1, taken);
      found.files.push({ name: name, data: image.bytes });
      found.paths[src] = name;
    });
    return found;
  }

  /**
   * The draft's references for a LaTeX export's zip (ADR 0055): references.bib, the BibTeX as the
   * draft holds it, when the draft cites a work it has; else null.
   */
  function bibFile(doc, Core) {
    var text = (doc && doc.meta && doc.meta.references) || '';
    return Core.citedKeys(doc).found.length ? { name: 'references.bib', data: text + '\n' } : null;
  }

  /** What a LaTeX export's zip holds beside the .tex, in words, for its label. */
  function contents(images, bib) {
    return [images ? 'images' : '', bib ? 'references' : ''].filter(Boolean).join(' and ');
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
  var OFFLINE = 'drafti.ng’s server can’t be reached. Check the connection and try again.';

  /** What POST /api/pdf is sent: the zip in base64 when there are images, else the LaTeX. */
  function pdfBody(made) {
    return made.zip ? { zip: Bytes.toBase64(made.zip) } : { tex: made.tex };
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

  /** POST /api/pdf through the account's client over fetchImpl: { ok, pdf } or { ok: false, status, message }. */
  function requestPdf(fetchImpl, body) {
    return Account.client(fetchImpl).postBinary('/api/pdf', body).then(function (r) {
      if (r.status === 200 && r.bytes) return { ok: true, pdf: r.bytes };
      if (r.status === 0) return { ok: false, status: 0, message: OFFLINE };
      return { ok: false, status: r.status, message: pdfFailure(r.status, r.json) };
    });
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
    bibFile: bibFile,
    contents: contents,
    entries: entries,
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
