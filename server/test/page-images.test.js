'use strict';

// A published page's images (issue #158, PP2; docs/adr/0024): the page sends each one as a data URI
// under its id in the draft; the server reads its type from its bytes (never from the name or the
// data URI's label), caps each and all of them, and names it by its content's hash at a path of the
// same origin. The "security:" tests feed it what isn't an image.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var images = require('../lib/page-images.js');

var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
var JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20, 1)]);
var GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(20, 2)]);
var WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12, 3)]);

function uri(bytes, label) {
  return 'data:' + (label || 'image/png') + ';base64,' + bytes.toString('base64');
}

function hash(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

test('PNG, JPEG, GIF and WebP are read by their bytes and named by their hash', function () {
  var got = images.imagesOf({ a: uri(PNG), b: uri(JPEG), c: uri(GIF), d: uri(WEBP) });
  assert.deepEqual(got.map(function (i) { return [i.ref, i.type, i.path]; }), [
    ['wo-img://a', 'image/png', '/@/images/' + hash(PNG) + '.png'],
    ['wo-img://b', 'image/jpeg', '/@/images/' + hash(JPEG) + '.jpg'],
    ['wo-img://c', 'image/gif', '/@/images/' + hash(GIF) + '.gif'],
    ['wo-img://d', 'image/webp', '/@/images/' + hash(WEBP) + '.webp']
  ]);
  assert.deepEqual(got[0].data, PNG);
  assert.equal(got[0].hash, hash(PNG));
});

test('none sent is none kept', function () {
  assert.deepEqual(images.imagesOf(undefined), []);
  assert.deepEqual(images.imagesOf({}), []);
});

test('security: the type is the bytes\', whatever the data URI says', function () {
  assert.equal(images.imagesOf({ a: uri(PNG, 'image/gif') })[0].type, 'image/png');
  ['<svg xmlns="http://www.w3.org/2000/svg" onload="x()"/>', '<html><script>x()</script></html>', 'GIF8', 'RIFF1234WEBX', '\u0089PN']
    .forEach(function (text) {
      assert.throws(function () { images.imagesOf({ a: uri(Buffer.from(text), 'image/png') }); }, { status: 400, code: 'bad_image' }, text);
    });
});

test('security: only base64 image data URIs under plain ids are read', function () {
  var bad = [
    { a: 'https://example.com/a.png' }, { a: 'data:text/html;base64,' + PNG.toString('base64') },
    { a: 'data:image/png,' + PNG.toString('latin1') }, { a: uri(PNG) + '!' }, { a: 7 }, { a: null },
    { '../x': uri(PNG) }, { '': uri(PNG) }, { ['x'.repeat(101)]: uri(PNG) }
  ];
  bad.forEach(function (sent) {
    assert.throws(function () { images.imagesOf(sent); }, { status: 400, code: 'bad_image' }, JSON.stringify(sent).slice(0, 60));
  });
  [[], 'x', 7, null].forEach(function (sent) {
    assert.throws(function () { images.imagesOf(sent); }, { status: 400, code: 'bad_image' });
  });
});

test('security: each image, all of them and how many are capped', function () {
  var big = Buffer.concat([PNG, Buffer.alloc(images.IMAGE_MAX - PNG.length + 1)]);
  assert.throws(function () { images.imagesOf({ a: uri(big) }); }, { status: 413, code: 'image_too_large' });
  var near = Buffer.concat([PNG, Buffer.alloc(images.IMAGE_MAX - PNG.length)]);
  assert.equal(images.imagesOf({ a: uri(near) }).length, 1, 'the cap itself is allowed');
  var many = {};
  for (var i = 0; i < images.PAGE_MAX / images.IMAGE_MAX + 1; i += 1) {
    many['i' + i] = uri(Buffer.concat([near.subarray(0, near.length - 1), Buffer.from([i])]));
  }
  assert.throws(function () { images.imagesOf(many); }, { status: 413, code: 'images_too_large' });
  var count = {};
  for (var n = 0; n <= images.COUNT_MAX; n += 1) count['i' + n] = uri(PNG);
  assert.throws(function () { images.imagesOf(count); }, { status: 413, code: 'images_too_large' });
});

test('an image\'s path is read back to its hash and kind, and nothing else is', function () {
  var h = hash(PNG);
  assert.deepEqual(images.pathOf('/@/images/' + h + '.png'), { hash: h, ext: 'png' });
  // A drawing's SVG is kept beside the images (page-drawings.js, docs/adr/0077), though never read as one of them.
  assert.deepEqual(images.pathOf('/@/images/' + h + '.svg'), { hash: h, ext: 'svg' });
  assert.equal(images.extOf('image/svg+xml'), 'svg');
  assert.deepEqual(images.kept(PNG, images.SVG), { hash: h, type: 'image/svg+xml', ext: 'svg', path: '/@/images/' + h + '.svg', data: PNG });
  ['/@/images/' + h, '/@/images/' + h + '.html', '/@/images/' + h + '.svgz', '/@/images/' + h.toUpperCase() + '.png', '/@/images/' + h + '.png/x', '/@/images/../x.png']
    .forEach(function (p) { assert.equal(images.pathOf(p), null, p); });
  assert.equal(images.extOf('image/jpeg'), 'jpg');
});
