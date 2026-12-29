/*
 * Write_On drawings
 * The rules of a figure drawn in a piece (docs/adr/0044, stream #259 slice G2). A drawing is one
 * SVG that carries its scene, stored as any image of the draft is (doc.meta.images, a data URL):
 * the page can tell one without the canvas, by the mark Excalidraw leaves in the SVG. Here: which
 * image is a drawing, how large one may be, what it is called and captioned, where the canvas is
 * asked for, and the copy of a draft given to an export that takes no SVG (Word, LaTeX and
 * published pages take the PNG), and how a drawing is shown on the page: on the theme's paper,
 * the stored SVG untouched (docs/adr/0071); and what a published page is sent of one beside its
 * PNG: the picture alone, for the page to turn on a dark page (docs/adr/0077). Pure: text and drafts
 * in, text and drafts out.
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
  var WHERE = 'Drawings are made and changed in the desktop app, the hosted app and the iPad home-screen app. This copy of drafti.ng shows them as they are.';
  // Said once when a drawing opens without something it held (docs/adr/0084).
  var LEFT_OUT = 'This drawing held another page, or a picture that is not in the draft. drafti.ng loads neither, so it is left out here. Cancel keeps the drawing as it was; Done keeps it as you see it.';
  var LEFT_OUT_MS = 12000;
  // The exports that take PNG and JPEG only, a published page (ADR 0024), and a post sent to Ghost or LinkedIn,
  // neither of which takes an SVG as an image (stream #259, H3).
  var PNG_ONLY = ['export-docx', 'export-tex', 'export-tufte-book', 'export-tufte-handout', 'page', 'ghost', 'linkedin'];
  var PNG_SCALE = 2;
  var PNG_SIDE = 4096;
  // The canvas's background as Excalidraw writes it: one rectangle straight after the defs. White
  // (the canvas as it comes), transparent or none is the paper; any other colour was chosen.
  var GROUND = /(<\/defs>)<rect x="0" y="0" width="[^"]*" height="[^"]*" fill="([^"]*)"\s*\/>/;
  var PAPER = ['#fff', '#ffffff', 'white', 'transparent'];
  // What Excalidraw's dark mode puts on a picture, so the page's inversion of the ink leaves it
  // as it was (its IMAGE_INVERT_FILTER); it leaves a picture that is itself an SVG to be inverted.
  var PICTURE_FILTER = 'invert(100%) hue-rotate(180deg) saturate(1.25)';
  var SVG_PICTURE = /<symbol id="(image-[^"]+)"><image href="data:image\/svg\+xml/g;
  var PICTURE_USE = /<use href="#(image-[^"]+)"/g;

  // The scene a drawing carries (ADR 0044) and every comment, the mark among them: the writer's working data.
  var SCENE = /<metadata>[\s\S]*?<\/metadata>|<!--[\s\S]*?-->/g;
  var ROOT_SIZE = /^(<svg\b[^>]*?) width="([0-9.]+)" height="([0-9.]+)"/;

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

  /** 'paper' for a drawing on the canvas as it comes (the page's paper shows through), 'own' for one given a colour. */
  function ground(svg) {
    var rect = GROUND.exec(svg);
    return !rect || PAPER.indexOf(rect[2].toLowerCase()) !== -1 ? 'paper' : 'own';
  }

  function picturesTurnedBack(svg) {
    var left = {};
    svg.replace(SVG_PICTURE, function (all, id) { left[id] = true; });
    return svg.replace(PICTURE_USE, function (all, id) {
      return left[id] ? all : all + ' filter="' + PICTURE_FILTER + '"';
    });
  }

  /**
   * A drawing as the page shows it (the stored SVG is not changed): without the canvas's own
   * background unless one was chosen, and on a dark page with its pictures turned back, since the
   * page inverts the whole figure there as Excalidraw's dark mode does (src/styles/figures.css).
   */
  function shownSvg(svg, dark) {
    if (!isDrawingSvg(svg)) return svg;
    var shown = ground(svg) === 'paper' ? svg.replace(GROUND, '$1') : svg;
    return dark ? picturesTurnedBack(shown) : shown;
  }

  /** How a stored image is shown if it is a drawing ({ ground, uri }); null for any other image. */
  function look(image, dark) {
    if (!image || String(image.dataUri).indexOf('data:' + SVG_TYPE) !== 0) return null;
    var svg = svgOf(image.dataUri);
    if (!isDrawingSvg(svg)) return null;
    var shown = shownSvg(svg, dark);
    return { ground: ground(svg), uri: shown === svg ? image.dataUri : dataUri(shown) };
  }

  /**
   * A drawing as a published page is sent it, beside its PNG (docs/adr/0077): the picture only, so
   * no scene and no comment; as large as the PNG, so the page is laid out the same whichever the
   * reader's browser shows; on the page's paper unless the canvas was given a colour; and, in the
   * one for a dark page, its pictures turned back, since the page inverts the whole figure there.
   */
  function pageSvg(svg, dark) {
    var picture = shownSvg(svg, dark).replace(SCENE, '');
    return picture.replace(ROOT_SIZE, function (all, start, width, height) {
      var size = rasterSize(Number(width), Number(height));
      return start + ' width="' + size.width + '" height="' + size.height + '"';
    });
  }

  /** What a page is sent of a stored image if it is a drawing: { svg, dark? } as data URLs (`dark` only when it holds a picture); else null. */
  function forPage(image) {
    if (!isDrawing(image)) return null;
    var stored = svgOf(image.dataUri);
    var light = pageSvg(stored, false);
    var dark = pageSvg(stored, true);
    return dark === light ? { svg: dataUri(light) } : { svg: dataUri(light), dark: dataUri(dark) };
  }

  /** Each of a draft's drawings as its page is sent it: { id: { svg, dark? } }. */
  function pagePictures(doc) {
    var images = imagesOf(doc);
    var pictures = {};
    idsIn(doc).forEach(function (id) { pictures[id] = forPage(images[id]); });
    return pictures;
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
    LEFT_OUT: LEFT_OUT,
    LEFT_OUT_MS: LEFT_OUT_MS,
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
    ground: ground,
    shownSvg: shownSvg,
    look: look,
    pageSvg: pageSvg,
    forPage: forPage,
    pagePictures: pagePictures,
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
