'use strict';

// Reads a zip archive into memory, refusing anything unsafe before a byte is written (docs/adr/
// 0006, amendment "PDF from LaTeX"): the page's LaTeX export as a zip, the .tex and its images.
// It runs in the compile worker, inside its walls. Names must be plain relative paths (no
// leading slash, drive, backslash, "." or ".." segment: no zip-slip); symlinks and encrypted
// entries are refused; only stored and deflated entries are read, each checked against its
// declared size and checksum, and inflating stops at the per-file limit, so a bomb can't grow.
// Folders are left out of the answer. Every refusal is an error with code `bad_zip` and a
// `reason` the author can act on.
var zlib = require('node:zlib');

var END = 0x06054b50;
var CENTRAL = 0x02014b50;
var LOCAL = 0x04034b50;
var MAX_COMMENT = 65535;
var FILE_TYPE = 0o170000;
var SYMLINK = 0o120000;

function fail(reason) {
  throw Object.assign(new Error('bad_zip: ' + reason), { code: 'bad_zip', reason: reason });
}

/** Where the end-of-central-directory record starts. */
function findEnd(buf) {
  var min = Math.max(0, buf.length - 22 - MAX_COMMENT);
  for (var i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === END) return i;
  }
  return fail('this is not a zip file');
}

function centralEntry(buf, p) {
  if (p + 46 > buf.length || buf.readUInt32LE(p) !== CENTRAL) fail('the zip is broken');
  var nameEnd = p + 46 + buf.readUInt16LE(p + 28);
  return {
    flags: buf.readUInt16LE(p + 8),
    method: buf.readUInt16LE(p + 10),
    crc: buf.readUInt32LE(p + 16),
    compressed: buf.readUInt32LE(p + 20),
    size: buf.readUInt32LE(p + 24),
    mode: buf.readUInt32LE(p + 38) >>> 16,
    local: buf.readUInt32LE(p + 42),
    name: buf.toString('utf8', p + 46, nameEnd),
    next: nameEnd + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
  };
}

/** True for a plain relative path: segments of something other than "." and "..". */
function safeName(name) {
  if (name === '' || /[\\:\0]/.test(name) || name[0] === '/') return false;
  var parts = name.replace(/\/$/, '').split('/');
  return parts.every(function (part) { return part !== '' && part !== '.' && part !== '..'; });
}

function checkEntry(e, limits) {
  if (!safeName(e.name)) fail('a file has a name that is not allowed: ' + JSON.stringify(e.name));
  if ((e.mode & FILE_TYPE) === SYMLINK) fail('the zip holds a link: ' + e.name);
  if (e.flags & 1) fail('the zip holds an encrypted file: ' + e.name);
  if (e.method !== 0 && e.method !== 8) fail('a file is compressed in a way this can\'t read: ' + e.name);
  if (e.size > limits.fileBytes) fail('a file is too large: ' + e.name);
}

/** The entry's bytes as stored, after its local header. */
function rawOf(buf, e) {
  if (e.local + 30 > buf.length || buf.readUInt32LE(e.local) !== LOCAL) fail('the zip is broken');
  var start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  if (start + e.compressed > buf.length) fail('the zip is broken');
  return buf.subarray(start, start + e.compressed);
}

function inflate(raw, e, limits) {
  if (e.method === 0) return raw;
  try {
    return zlib.inflateRawSync(raw, { maxOutputLength: limits.fileBytes });
  } catch (err) {
    return fail('a file is too large, or broken: ' + e.name);
  }
}

function dataOf(buf, e, limits) {
  var data = inflate(rawOf(buf, e), e, limits);
  if (data.length !== e.size) fail('a file is not the size the zip says: ' + e.name);
  if (zlib.crc32(data) !== e.crc) fail('a file fails its checksum: ' + e.name);
  return data;
}

/** The central directory's entries, checked, before anything is unpacked. */
function entriesOf(buf, limits) {
  var end = findEnd(buf);
  var count = buf.readUInt16LE(end + 10);
  if (count > limits.files) fail('the zip holds too many files');
  var entries = [];
  var seen = new Set();
  var total = 0;
  for (var i = 0, p = buf.readUInt32LE(end + 16); i < count; i += 1) {
    var e = centralEntry(buf, p);
    checkEntry(e, limits);
    if (seen.has(e.name)) fail('the zip holds ' + e.name + ' twice');
    seen.add(e.name);
    total += e.size;
    if (total > limits.totalBytes) fail('the zip is too large unpacked');
    entries.push(e);
    p = e.next;
  }
  return entries;
}

/** A zip's files: [{ name, data }], folders left out; throws `bad_zip` for anything unsafe. */
function readZip(buf, limits) {
  return entriesOf(buf, limits)
    .filter(function (e) { return !e.name.endsWith('/'); })
    .map(function (e) { return { name: e.name, data: dataOf(buf, e, limits) }; });
}

module.exports = { readZip: readZip };
