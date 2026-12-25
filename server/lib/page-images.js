'use strict';

// A published page's images (issue #158, PP2; docs/adr/0024). The page sends each image the article
// shows as a data URI under its id in the draft ({ id: 'data:image/…;base64,…' }); this reads its type
// from its first bytes, never from its name or the data URI's label, so only PNG, JPEG, GIF and WebP
// are kept, caps each one, all of them and how many, and names each by the SHA-256 of its bytes at
// /@/images/<hash>.<ext>: one address whatever the page's address or @name becomes.
var crypto = require('node:crypto');
var HttpError = require('./http.js').HttpError;

var IMAGE_MAX = 5 * 1024 * 1024;
var PAGE_MAX = 15 * 1024 * 1024;
var COUNT_MAX = 40;
var PREFIX = '/@/images/';
var ID = /^[A-Za-z0-9_-]{1,100}$/;
var DATA_URI = /^data:image\/[a-z0-9.+-]{1,30};base64,([A-Za-z0-9+/]*={0,2})$/;
var PATH = /^\/@\/images\/([0-9a-f]{64})\.(png|jpg|gif|webp|svg)$/;

function startsWith(bytes, at, text) {
  return bytes.length >= at + text.length && bytes.toString('latin1', at, at + text.length) === text;
}

// Each kind by its signature: the first bytes every file of it starts with.
var KINDS = [
  { type: 'image/png', ext: 'png', is: function (b) { return startsWith(b, 0, '\x89PNG\r\n\x1a\n'); } },
  { type: 'image/jpeg', ext: 'jpg', is: function (b) { return startsWith(b, 0, '\xff\xd8\xff'); } },
  { type: 'image/gif', ext: 'gif', is: function (b) { return startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a'); } },
  { type: 'image/webp', ext: 'webp', is: function (b) { return startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP'); } }
];
// A drawing's SVG (page-drawings.js, docs/adr/0077) is kept and served beside them, but never read as one of them:
// an image sent as an image is still only one of the four.
var SVG = { type: 'image/svg+xml', ext: 'svg' };

function bad() {
  return new HttpError(400, 'bad_image');
}

function tooLarge(code) {
  return new HttpError(413, code);
}

/** The kind an image's bytes are, or null when they are none of the four. */
function kindOf(bytes) {
  return KINDS.filter(function (k) { return k.is(bytes); })[0] || null;
}

/** Bytes as they are kept: named by their SHA-256, of a kind ({ type, ext }). */
function kept(data, kind) {
  var hash = crypto.createHash('sha256').update(data).digest('hex');
  return { hash: hash, type: kind.type, ext: kind.ext, path: PREFIX + hash + '.' + kind.ext, data: data };
}

/** One image, read and checked: { ref, hash, type, ext, path, data }. */
function imageOf(id, value) {
  var m = ID.test(id) && typeof value === 'string' ? DATA_URI.exec(value) : null;
  if (!m) throw bad();
  if (m[1].length > Math.ceil(IMAGE_MAX / 3) * 4) throw tooLarge('image_too_large');
  var data = Buffer.from(m[1], 'base64');
  if (data.length > IMAGE_MAX) throw tooLarge('image_too_large');
  var kind = kindOf(data);
  if (!kind) throw bad();
  return Object.assign({ ref: 'wo-img://' + id }, kept(data, kind));
}

/** A publish's images ({ id: data URI }, or none), each read and checked, within the page's caps. */
function imagesOf(sent) {
  if (sent === undefined) return [];
  if (!sent || typeof sent !== 'object' || Array.isArray(sent)) throw bad();
  var ids = Object.keys(sent);
  if (ids.length > COUNT_MAX) throw tooLarge('images_too_large');
  var total = 0;
  return ids.map(function (id) {
    var image = imageOf(id, sent[id]);
    total += image.data.length;
    if (total > PAGE_MAX) throw tooLarge('images_too_large');
    return image;
  });
}

/** An image's public path read back: { hash, ext }, or null when it isn't one. */
function pathOf(path) {
  var m = PATH.exec(path);
  return m ? { hash: m[1], ext: m[2] } : null;
}

/** The extension a kept type is served under. */
function extOf(type) {
  return KINDS.concat(SVG).filter(function (k) { return k.type === type; })[0].ext;
}

module.exports = { imagesOf: imagesOf, pathOf: pathOf, extOf: extOf, kept: kept, SVG: SVG, IMAGE_MAX: IMAGE_MAX, PAGE_MAX: PAGE_MAX, COUNT_MAX: COUNT_MAX };
