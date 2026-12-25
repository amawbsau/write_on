'use strict';

// A published page's drawings as SVG (stream #259, Q6; docs/adr/0077). A drawing reaches a page as its PNG, an
// image like any other (page-images.js), and beside it as the SVG the reader's browser shows where it can, so the
// page's stylesheet can turn it for a dark page (page-shell.js). An SVG is markup from outside. It is only ever
// shown as an image or served as a file under a policy that runs and fetches nothing (pages-routes.js), and it is
// kept only if it is wholly what Write_On's own export writes: safe() reads every tag, attribute and value against
// the lists here and keeps nothing it does not know: no script, no event attribute, no foreignObject, no comment
// (so no scene, ADR 0048), no entity but XML's own, and no address but a fragment of the drawing itself, a picture
// or a font held inside it, or a link's. A drawing that fails is left out and its page carries the PNG alone.
var HttpError = require('./http.js').HttpError;
var pageImages = require('./page-images.js');

// A drawing is 2 MiB at most where it is made (src/drawings.js); the page's own size and width come on top.
var SVG_MAX = 2 * 1024 * 1024 + 1024;
var NS = 'http://www.w3.org/2000/svg';
var ID = /^[A-Za-z0-9_-]{1,100}$/;
var DATA_URI = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/]*={0,2})$/;
var TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[A-Za-z][A-Za-z0-9:-]*="[^"<]*")*)\s*(\/?)>/y;
var ATTR = /([A-Za-z][A-Za-z0-9:-]*)="([^"<]*)"/g;
var TEXT = /[^<]+/y;
var STYLE_END = '</style>';
// XML's own five and a character by its number: no doctype is kept, so no other entity can mean anything.
var STRAY_AMP = /&(?!(?:amp|lt|gt|quot|apos|#[0-9]{1,7}|#x[0-9A-Fa-f]{1,6});)/;
var NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
var ELEMENTS = ['svg', 'g', 'defs', 'symbol', 'path', 'rect', 'text', 'image', 'use', 'mask', 'clipPath', 'a', 'style'];
var ATTRIBUTES = ['id', 'class', 'version', 'viewBox', 'preserveAspectRatio', 'x', 'y', 'width', 'height', 'rx', 'ry', 'd', 'transform', 'opacity',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
  'stroke-dasharray', 'stroke-dashoffset', 'mask', 'clip-path', 'clip-rule', 'filter', 'style', 'font-family', 'font-size', 'text-anchor',
  'direction', 'dominant-baseline', 'target', 'rel'];
// An address is read only where one belongs, and only as one of these.
var HREFS = {
  image: /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]*={0,2}$/,
  use: /^#[A-Za-z0-9_-]{1,200}$/,
  a: /^(?:https?:\/\/|mailto:)[!-~]*$/i
};
// A value may point into the drawing itself, and call only what places, colours or filters a shape.
var OWN_REF = /url\(#[A-Za-z0-9_-]{1,200}\)/g;
var FUNCTIONS = ['translate', 'rotate', 'scale', 'matrix', 'skewX', 'skewY', 'rgb', 'rgba', 'hsl', 'hsla', 'invert', 'hue-rotate', 'saturate'];
var NAME_BEFORE = /[A-Za-z-]*$/;
var NAME_MAX = 16;
// The one stylesheet the canvas writes: the faces a drawing's text is set in, each held inside it.
var OWN_FONT = /url\("?data:font\/woff2;base64,[A-Za-z0-9+/]*={0,2}"?\)/g;
var FONT_FACES = /^(?:\s*@font-face\s*\{[^{}@\\&<]*\})*\s*$/;
var FONT_FUNCTIONS = ['format', 'local'];

function bad() {
  return new HttpError(400, 'bad_image');
}

function decode(value) {
  return value.replace(/&(#[0-9]+|#x[0-9A-Fa-f]+|amp|lt|gt|quot|apos);/g, function (all, ref) {
    if (ref[0] !== '#') return NAMED[ref];
    var n = ref[1] === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd';
  });
}

/** Whether every function a value calls is one of `allowed`: each `(` by the name before it (read in one pass, however long the value). */
function callsOnly(value, allowed) {
  for (var at = value.indexOf('('); at !== -1; at = value.indexOf('(', at + 1)) {
    var name = NAME_BEFORE.exec(value.slice(Math.max(0, at - NAME_MAX), at))[0];
    if (allowed.indexOf(name) === -1) return false;
  }
  return true;
}

/** A plain value: no escape, no at-rule, nothing called but FUNCTIONS, nothing named but a part of the drawing. */
function plainValue(value) {
  var rest = value.replace(OWN_REF, '');
  return !/[\\@]/.test(rest) && callsOnly(rest, FUNCTIONS);
}

function attributeOk(element, name, raw) {
  if (STRAY_AMP.test(raw)) return false;
  var value = decode(raw);
  if (name === 'href') return Object.prototype.hasOwnProperty.call(HREFS, element) && HREFS[element].test(value);
  if (name === 'xmlns') return element === 'svg' && value === NS;
  return ATTRIBUTES.indexOf(name) !== -1 && plainValue(value);
}

/** Whether a tag's attributes are all known, each once, each with a value that names nothing outside. */
function attributesOk(element, text) {
  var seen = {};
  ATTR.lastIndex = 0;
  for (var m = ATTR.exec(text); m; m = ATTR.exec(text)) {
    if (seen[m[1]] || !attributeOk(element, m[1], m[2])) return false;
    seen[m[1]] = true;
  }
  return true;
}

/** Whether a style element's text is only faces whose files are inside it. */
function styleOk(css) {
  var rest = css.replace(OWN_FONT, '');
  return FONT_FACES.test(rest) && callsOnly(rest, FONT_FUNCTIONS);
}

/** The reading's state: the elements open, and whether the one root has been closed. */
function opened(state, element, attrs, selfClosing) {
  var root = state.open.length === 0;
  if (state.closed || root !== (element === 'svg') || !attributesOk(element, attrs)) return false;
  if (root && attrs.indexOf(' xmlns="' + NS + '"') === -1) return false;
  if (!selfClosing) state.open.push(element);
  else if (root) state.closed = true;
  return true;
}

function closed(state, element) {
  if (state.open.pop() !== element) return false;
  state.closed = state.open.length === 0;
  return true;
}

/** A style element's text, read whole to its end: how far the reading now is, or -1. */
function styleRead(svg, from, state) {
  var end = svg.indexOf(STYLE_END, from);
  if (end === -1 || !styleOk(svg.slice(from, end))) return -1;
  state.open.pop();
  return end + STYLE_END.length;
}

/** One tag read at `i`: where the reading goes on, or -1 when the tag is not one kept. */
function tagRead(svg, i, state) {
  TAG.lastIndex = i;
  var m = TAG.exec(svg);
  if (!m || ELEMENTS.indexOf(m[2]) === -1) return -1;
  if (m[1]) return !m[3] && !m[4] && closed(state, m[2]) ? TAG.lastIndex : -1;
  if (!opened(state, m[2], m[3], m[4] === '/')) return -1;
  return m[2] === 'style' && m[4] !== '/' ? styleRead(svg, TAG.lastIndex, state) : TAG.lastIndex;
}

/** Text read at `i`: only inside the drawing (around it, only space), with no entity but XML's own. */
function textRead(svg, i, state) {
  TEXT.lastIndex = i;
  var text = TEXT.exec(svg)[0];
  var inside = state.open.length > 0 || !/\S/.test(text);
  return inside && !STRAY_AMP.test(text) ? TEXT.lastIndex : -1;
}

/** Whether an SVG is wholly what Write_On's export of a drawing writes, and names nothing outside itself. */
function safe(svg) {
  if (typeof svg !== 'string') return false;
  var state = { open: [], closed: false };
  var i = 0;
  while (i !== -1 && i < svg.length) i = svg[i] === '<' ? tagRead(svg, i, state) : textRead(svg, i, state);
  return i !== -1 && state.closed;
}

/** An SVG sent as a data URI: its bytes if it is safe to keep, null if not; refused when it is not one, or too large. */
function bytesOf(value) {
  var m = typeof value === 'string' ? DATA_URI.exec(value) : null;
  if (!m) throw bad();
  if (m[1].length > Math.ceil(SVG_MAX / 3) * 4) throw new HttpError(413, 'image_too_large');
  var data = Buffer.from(m[1], 'base64');
  var text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch (e) { return null; }
  return safe(text) ? data : null;
}

function keptOf(value) {
  var data = value === undefined ? null : bytesOf(value);
  return data && pageImages.kept(data, pageImages.SVG);
}

/** Whether a drawing was sent as one: under a plain id, { svg } and perhaps { dark }, nothing else. */
function isDrawing(id, value) {
  if (!ID.test(id) || !value || typeof value !== 'object') return false;
  return value.svg !== undefined && Object.keys(value).every(function (key) { return key === 'svg' || key === 'dark'; });
}

/** One drawing, read: { ref, svg, dark (or null) }, or null when its SVG is not kept. */
function drawingOf(id, value) {
  if (!isDrawing(id, value)) throw bad();
  var svg = keptOf(value.svg);
  var dark = keptOf(value.dark);
  return svg && { ref: 'wo-img://' + id, svg: svg, dark: dark };
}

/**
 * A publish's drawings ({ id: { svg, dark? } } as data URIs, or none): each one whose SVG is safe, with the one for a
 * dark page when it was sent and is safe too. `id` is the image's, whose PNG goes in `images`.
 */
function drawingsOf(sent) {
  if (sent === undefined) return [];
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) throw bad();
  var ids = Object.keys(sent);
  if (ids.length > pageImages.COUNT_MAX) throw new HttpError(413, 'images_too_large');
  return ids.map(function (id) { return drawingOf(id, sent[id]); }).filter(Boolean);
}

/** The files of the drawings kept, one after another. */
function filesOf(drawings) {
  return drawings.reduce(function (all, d) { return all.concat(d.dark ? [d.svg, d.dark] : [d.svg]); }, []);
}

/** How many bytes the drawings kept are, all together. */
function sizeOf(drawings) {
  return filesOf(drawings).reduce(function (sum, file) { return sum + file.data.length; }, 0);
}

module.exports = { safe: safe, drawingsOf: drawingsOf, filesOf: filesOf, bytesOf: sizeOf, SVG_MAX: SVG_MAX };
