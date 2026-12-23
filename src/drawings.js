/*
 * Write_On drawings
 * The rules of a figure drawn in a piece (docs/adr/0044, stream #259 slice G2). A drawing is one
 * SVG that carries its scene, stored as any image of the draft is (doc.meta.images, a data URL):
 * the page can tell one without the canvas, by the mark Excalidraw leaves in the SVG. Here: which
 * image is a drawing, how large one may be, what it is called and captioned, where the canvas is
 * asked for, and the copy of a draft given to an export that takes no SVG (Word, LaTeX and
 * published pages take the PNG). Pure: text and drafts in, text and drafts out.
 */
(function (root) {
  'use strict';

  var Bytes = root.WriteOnBytes;

  // What Excalidraw writes into an SVG that carries its scene (exportEmbedScene).
  var MARK = 'payload-type:application/vnd.excalidraw+json';
  var SVG_TYPE = 'image/svg+xml';
  // One drawing at most: the hosted app holds a draft's images, all together, to 24 MiB.
  var MAX_BYTES = 2 * 1024 * 1024;
  var BUNDLE = 'drawing/write-on-drawing.js';
  var WHERE = 'Drawings are made and changed in the desktop app, the hosted app and the iPad home-screen app. This copy of Write_On shows them as they are.';
  // The exports that take PNG and JPEG only, a published page (ADR 0024), and a post sent to Ghost or LinkedIn,
  // neither of which takes an SVG as an image (stream #259, H3).
  var PNG_ONLY = ['export-docx', 'export-tex', 'export-tufte-book', 'export-tufte-handout', 'page', 'ghost', 'linkedin'];
  var PNG_SCALE = 2;
  var PNG_SIDE = 4096;

  /** Whether an SVG carries a scene the canvas can open again. */
  function isDrawingSvg(svg) {
    return typeof svg === 'string' && svg.indexOf(MARK) !== -1;
  }

  /** An SVG as the data URL a draft stores. */
  function dataUri(svg) {
    return 'data:' + SVG_TYPE + ';base64,' + Bytes.toBase64(svg);
  }

  /** The SVG a stored data URL holds; '' for any other image. */
  function svgOf(uri) {
    var image = Bytes.parseDataUrl(uri);
    return image && image.mimeType === SVG_TYPE ? new TextDecoder().decode(image.bytes) : '';
  }

  /** Whether a stored image ({ dataUri }) is a drawing. */
  function isDrawing(image) {
    return Boolean(image) && isDrawingSvg(svgOf(image.dataUri));
  }

  function imagesOf(doc) {
    return (doc && doc.meta && doc.meta.images) || {};
  }

  /** The ids of a draft's drawings, in the order they were made. */
  function idsIn(doc) {
    var images = imagesOf(doc);
    return Object.keys(images).filter(function (id) { return isDrawing(images[id]); });
  }

  /** The next drawing's file name: one past the highest, so a name is never used twice. */
  function fileName(doc) {
    var images = imagesOf(doc);
    var highest = Object.keys(images).reduce(function (most, id) {
      var m = /^drawing-(\d+)\.svg$/.exec(images[id].filename || '');
      return m ? Math.max(most, Number(m[1])) : most;
    }, 0);
    return 'drawing-' + (highest + 1) + '.svg';
  }

  /** The caption a new figure starts with. */
  function caption(doc) {
    return 'Figure ' + (idsIn(doc).length + 1);
  }

  function byteLength(text) {
    return Bytes.utf8(text).length;
  }

  function tooLarge(svg) {
    return byteLength(svg) > MAX_BYTES;
  }

  /** Why a drawing was not kept, and what to do about it. */
  function sizeWords(svg) {
    var mb = (byteLength(svg) / (1024 * 1024)).toFixed(1);
    return 'This drawing is ' + mb + ' MB, and a drawing can be up to 2 MB. Take a picture out of it or make it smaller, then choose Done; Cancel leaves the draft as it was.';
  }

  /** The canvas's one file, beside the page wherever the page is. */
  function bundleUrl(base) {
    return new URL(BUNDLE, base).href;
  }

  function theme(scheme) {
    return scheme === 'dark' ? 'dark' : 'light';
  }

  function placeTitle(docTitle, editing) {
    return 'Drawing · ' + (editing ? 'a figure' : 'a new figure') + ' in “' + (docTitle || 'Untitled') + '”';
  }

  function labels() {
    return { done: 'Done', cancel: 'Cancel', name: 'Drawing', canvas: 'Drawing canvas' };
  }

  /** Whether this export (or 'page', a published page; 'ghost' or 'linkedin', a post) takes a drawing only as a PNG. */
  function needsPng(exportId) {
    return PNG_ONLY.indexOf(exportId) !== -1;
  }

  function pngName(filename) {
    return (String(filename || '').replace(/\.svg$/i, '') || 'drawing') + '.png';
  }

  /** A copy of the draft whose drawings are the PNGs given ({ id: data URL }); the draft is untouched. */
  function withPngs(doc, pngs) {
    var images = Object.assign({}, imagesOf(doc));
    Object.keys(pngs).forEach(function (id) {
      images[id] = Object.assign({}, images[id], { dataUri: pngs[id], filename: pngName(images[id].filename) });
    });
    return Object.assign({}, doc, { meta: Object.assign({}, doc.meta, { images: images }) });
  }

  /** The pixels of a PNG drawn from an SVG of this size: twice over, no side past 4096. */
  function rasterSize(width, height) {
    var w = Math.max(1, width) * PNG_SCALE;
    var h = Math.max(1, height) * PNG_SCALE;
    var fit = Math.min(1, PNG_SIDE / Math.max(w, h));
    return { width: Math.round(w * fit), height: Math.round(h * fit) };
  }

  var WriteOnDrawings = {
    MAX_BYTES: MAX_BYTES,
    PNG_SCALE: PNG_SCALE,
    WHERE: WHERE,
    isDrawingSvg: isDrawingSvg,
    dataUri: dataUri,
    svgOf: svgOf,
    isDrawing: isDrawing,
    idsIn: idsIn,
    fileName: fileName,
    caption: caption,
    tooLarge: tooLarge,
    sizeWords: sizeWords,
    bundleUrl: bundleUrl,
    theme: theme,
    placeTitle: placeTitle,
    labels: labels,
    needsPng: needsPng,
    pngName: pngName,
    withPngs: withPngs,
    rasterSize: rasterSize
  };

  root.WriteOnDrawings = WriteOnDrawings;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDrawings;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
