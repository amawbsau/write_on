'use strict';

// src/bytes.js: text and bytes, base64, data URLs, CRC-32, the stored zip and HMAC-SHA-256,
// one place for each (stream #187, slice bytes).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
var nodeCrypto = require('node:crypto');
var Bytes = require('../src/bytes.js');

var BYTES_PATH = path.join(__dirname, '..', 'src', 'bytes.js');

function list(bytes) {
  return Array.from(bytes);
}

function hex(bytes) {
  return Buffer.from(bytes).toString('hex');
}

/**
 * bytes.js as a page with no crypto.subtle sees it: one that isn't a secure context, as the iPad
 * build served over the LAN (http://192.168.…, scripts/serve-ipad.js) or Scriptable's WebView.
 */
function withoutSubtle() {
  var ctx = { TextEncoder: TextEncoder, atob: atob, btoa: btoa, Uint8Array: Uint8Array, Uint32Array: Uint32Array, DataView: DataView, Promise: Promise };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(BYTES_PATH, 'utf8'), ctx, { filename: BYTES_PATH });
  return ctx.WriteOnBytes;
}

test('utf8 gives the UTF-8 bytes of text, and nothing for no text', function () {
  assert.deepEqual(list(Bytes.utf8('aé€')), [0x61, 0xc3, 0xa9, 0xe2, 0x82, 0xac]);
  assert.deepEqual(list(Bytes.utf8('😀')), [0xf0, 0x9f, 0x98, 0x80]);
  assert.deepEqual(list(Bytes.utf8(null)), []);
  assert.deepEqual(list(Bytes.utf8(undefined)), []);
  assert.deepEqual(list(Bytes.utf8(42)), [0x34, 0x32]);
});

test('toBase64 writes bytes, an ArrayBuffer, a plain array or text (as UTF-8) as padded base64', function () {
  assert.equal(Bytes.toBase64(new Uint8Array([1, 2, 3, 4])), 'AQIDBA==');
  assert.equal(Bytes.toBase64(new Uint8Array([1, 2, 3, 4, 5])), 'AQIDBAU=');
  assert.equal(Bytes.toBase64(new Uint8Array([1, 2, 3])), 'AQID');
  assert.equal(Bytes.toBase64(new Uint8Array([251, 255]).buffer), '+/8=');
  assert.equal(Bytes.toBase64([104, 105]), 'aGk=');
  assert.equal(Bytes.toBase64('hi?>'), 'aGk/Pg==');
  assert.equal(Bytes.toBase64(new Uint8Array(0)), '');
});

test('toBase64 writes a large image whole', function () {
  var big = new Uint8Array(200000);
  for (var i = 0; i < big.length; i += 1) big[i] = (i * 7) & 0xff;
  assert.equal(Bytes.toBase64(big), Buffer.from(big).toString('base64'));
});

test('fromBase64 reads base64, skipping spaces, line breaks, padding and any stray character', function () {
  assert.deepEqual(list(Bytes.fromBase64('YW Jj\nZA==')), [97, 98, 99, 100]);
  assert.deepEqual(list(Bytes.fromBase64('YWJjZA')), [97, 98, 99, 100], 'padding may be missing');
  assert.deepEqual(list(Bytes.fromBase64('YWJjZ')), [97, 98, 99], 'a lone last character holds no whole byte');
  assert.deepEqual(list(Bytes.fromBase64('YW*Jj')), [97, 98, 99]);
  assert.deepEqual(list(Bytes.fromBase64('')), []);
  assert.deepEqual(list(Bytes.fromBase64(null)), []);
});

test('base64 goes both ways, whatever the length (moved from tests/latex-bundle.test.js)', function () {
  ['', 'a', 'ab', 'abc', 'abcd', 'drafti.ng é'].forEach(function (s) {
    var bytes = Uint8Array.from(Buffer.from(s, 'utf8'));
    var b64 = Bytes.toBase64(bytes);
    assert.equal(b64, Buffer.from(s, 'utf8').toString('base64'));
    assert.deepEqual(Array.from(Bytes.fromBase64(b64)), Array.from(bytes));
  });
});

test('base64url both ways, without padding (moved from tests/account.test.js)', function () {
  var hi = new Uint8Array(Array.from('hi?>').map(function (c) { return c.charCodeAt(0); }));
  assert.equal(Bytes.toBase64Url(hi.buffer), 'aGk_Pg');
  assert.deepEqual(list(Bytes.fromBase64Url('aGk_Pg')), list(hi));
  assert.equal(Bytes.toBase64Url(new Uint8Array([251, 255]).buffer), '-_8');
});

test('fromBase64 gives back every byte toBase64 wrote', function () {
  var all = new Uint8Array(256);
  for (var i = 0; i < 256; i += 1) all[i] = i;
  for (var n = 0; n <= 5; n += 1) {
    var part = all.slice(0, 250 + n);
    assert.deepEqual(list(Bytes.fromBase64(Bytes.toBase64(part))), list(part));
  }
});

test('toBase64Url is base64 for URLs and JWTs: - and _ for + and /, no padding', function () {
  assert.equal(Bytes.toBase64Url(new Uint8Array([251, 255]).buffer), '-_8');
  assert.equal(Bytes.toBase64Url('hi?>'), 'aGk_Pg');
  assert.equal(Bytes.toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: 'k' })), Buffer.from('{"alg":"HS256","typ":"JWT","kid":"k"}').toString('base64url'));
});

test('fromBase64Url reads it back', function () {
  assert.deepEqual(list(Bytes.fromBase64Url('aGk_Pg')), list(Bytes.utf8('hi?>')));
  assert.deepEqual(list(Bytes.fromBase64Url('-_8')), [251, 255]);
});

test('parseDataUrl gives a base64 data URL\'s type (lower case) and bytes', function () {
  var png = Bytes.parseDataUrl('data:IMAGE/PNG;base64,AQID');
  assert.equal(png.mimeType, 'image/png');
  assert.deepEqual(list(png.bytes), [1, 2, 3]);
  var jpeg = Bytes.parseDataUrl('data:image/jpeg;base64,AQ\nID');
  assert.equal(jpeg.mimeType, 'image/jpeg');
  assert.deepEqual(list(jpeg.bytes), [1, 2, 3]);
});

test('parseDataUrl is null for anything that is not a base64 data URL', function () {
  assert.equal(Bytes.parseDataUrl('https://example.com/a.png'), null);
  assert.equal(Bytes.parseDataUrl('wo-img://abc'), null);
  assert.equal(Bytes.parseDataUrl('data:image/png,AQID'), null);
  assert.equal(Bytes.parseDataUrl('data:image/png;charset=x;base64,AQID'), null);
  assert.equal(Bytes.parseDataUrl('data:image/png;base64,'), null);
  assert.equal(Bytes.parseDataUrl(''), null);
  assert.equal(Bytes.parseDataUrl(null), null);
});

test('crc32 is the zip and PNG checksum', function () {
  assert.equal(Bytes.crc32(Bytes.utf8('123456789')), 0xcbf43926);
  assert.equal(Bytes.crc32(new Uint8Array(0)), 0);
  assert.equal(Bytes.crc32(Bytes.utf8('The quick brown fox jumps over the lazy dog')), 0x414fa339);
});

test('buildStoredZip makes, byte for byte, the zip the exports made before it moved from core.js', function () {
  var zip = Bytes.buildStoredZip([
    { name: 'a.tex', data: 'Hello é€\n' },
    { name: 'images/ü.png', data: new Uint8Array([0, 1, 2, 255]) }
  ]);
  assert.equal(zip.length, 226);
  assert.equal(nodeCrypto.createHash('sha256').update(zip).digest('hex'), 'd7cc32d653255d3a4ec608415363cf930650ad23d887249420421387a4808b06');
  var view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50, 'starts with a local file header');
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50, 'ends with the end of the central directory');
  assert.equal(view.getUint16(zip.length - 22 + 10, true), 2, 'two entries');
});

test('sha256 matches the standard digest across block boundaries', function () {
  assert.equal(hex(Bytes.sha256(new Uint8Array(0))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(hex(Bytes.sha256(Bytes.utf8('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (var n = 50; n <= 130; n += 1) {
    var msg = new Uint8Array(n).map(function (_, i) { return (i * 31 + n) & 0xff; });
    assert.equal(hex(Bytes.sha256(msg)), nodeCrypto.createHash('sha256').update(msg).digest('hex'), n + ' bytes');
  }
});

// RFC 4231, test cases 1 and 6 (a key longer than a block is hashed first).
var RFC_4231 = [
  { key: new Uint8Array(20).fill(0x0b), message: 'Hi There', mac: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7' },
  { key: new Uint8Array(131).fill(0xaa), message: 'Test Using Larger Than Block-Size Key - Hash Key First', mac: '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54' }
];

test('hmacSha256 signs with crypto.subtle where the page has it (a secure context)', async function () {
  for (var i = 0; i < RFC_4231.length; i += 1) {
    var c = RFC_4231[i];
    assert.equal(hex(await Bytes.hmacSha256(c.key, c.message)), c.mac);
  }
});

test('hmacSha256 signs the same by hand where the page has no crypto.subtle (the iPad build over the LAN)', async function () {
  var Plain = withoutSubtle();
  for (var i = 0; i < RFC_4231.length; i += 1) {
    var c = RFC_4231[i];
    assert.equal(hex(await Plain.hmacSha256(c.key, c.message)), c.mac);
  }
  var key = nodeCrypto.randomBytes(32);
  var message = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIvYWRtaW4vIn0 — é€';
  assert.equal(hex(await Plain.hmacSha256(new Uint8Array(key), message)), nodeCrypto.createHmac('sha256', key).update(message, 'utf8').digest('hex'));
});

/* Reading the stored zip back (stream #259, slice Q4: "Restore from a backup…") ------------- */

test('readStoredZip reads back the files buildStoredZip wrote, names and bytes', function () {
  var zip = Bytes.buildStoredZip([
    { name: 'essay.md', data: '# Essay é€\n' },
    { name: 'Notes/ü.sources.json', data: '{"cards":[]}' },
    { name: 'empty.md', data: '' }
  ]);
  var files = Bytes.readStoredZip(zip);
  assert.deepEqual(files.map(function (f) { return f.name; }), ['essay.md', 'Notes/ü.sources.json', 'empty.md']);
  assert.deepEqual(files.map(function (f) { return Bytes.text(f.data); }), ['# Essay é€\n', '{"cards":[]}', '']);
  assert.deepEqual(Bytes.readStoredZip(zip.buffer).length, 3, 'an ArrayBuffer, as a file is read, does as well');
  assert.deepEqual(Bytes.readStoredZip(Bytes.buildStoredZip([])), []);
});

test('readStoredZip leaves out directories, and gives no bytes for an entry another program compressed or locked', function () {
  var zip = Bytes.buildStoredZip([{ name: 'Notes/', data: '' }, { name: 'a.md', data: 'aaaa' }, { name: 'b.md', data: 'bbbb' }]);
  var view = new DataView(zip.buffer);
  var cd = view.getUint32(zip.length - 22 + 16, true);
  var second = cd + 46 + 6;
  view.setUint16(second + 10, 8, true); // a.md says it is deflated
  var third = second + 46 + 4;
  view.setUint16(third + 8, 0x0801, true); // b.md says it is encrypted
  var files = Bytes.readStoredZip(zip);
  assert.deepEqual(files, [{ name: 'a.md', data: null }, { name: 'b.md', data: null }]);
});

test('readStoredZip refuses what is not a zip, or one whose entries point outside it', function () {
  assert.equal(Bytes.readStoredZip(Bytes.utf8('# Not a zip\n')), null);
  assert.equal(Bytes.readStoredZip(new Uint8Array(0)), null);
  var good = Bytes.buildStoredZip([{ name: 'a.md', data: 'aaaa' }]);
  var end = good.length - 22;
  var cd = new DataView(good.buffer).getUint32(end + 16, true);
  function broken(change) {
    var copy = good.slice();
    change(new DataView(copy.buffer));
    return Bytes.readStoredZip(copy);
  }
  assert.equal(broken(function (v) { v.setUint32(end + 16, good.length + 5, true); }), null, 'a directory past the end');
  assert.equal(broken(function (v) { v.setUint32(cd, 0, true); }), null, 'no central header where the end says');
  assert.equal(broken(function (v) { v.setUint16(cd + 28, 60000, true); }), null, 'a name longer than the file');
  assert.equal(broken(function (v) { v.setUint32(cd + 42, good.length, true); }), null, 'a local header past the end');
  assert.equal(broken(function (v) { v.setUint32(cd + 42, 2, true); }), null, 'no local header where the entry says');
  assert.equal(broken(function (v) { v.setUint32(cd + 20, 60000, true); }), null, 'more bytes than the file has');
  assert.equal(broken(function (v) { v.setUint16(end + 10, 2, true); }), null, 'more entries than the directory holds');
});
