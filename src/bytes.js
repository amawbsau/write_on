/*
 * Write_On bytes
 * Text as bytes and bytes as text, one way each (stream #187, slice bytes): UTF-8, base64 and its
 * URL form, base64 data URLs, the CRC-32 checksum and the stored (uncompressed) zip the exports
 * make. On the platform where every place the app runs has it: TextEncoder, atob and btoa exist in
 * the offline page, Electron, the iPad builds, the hosted page and Node.
 * Pure: bytes and text in, bytes and text out.
 */
(function (root) {
  'use strict';

  /* UTF-8 ------------------------------------------------------------------------------------- */

  /** The UTF-8 bytes of text; nothing for null or undefined. */
  function utf8(text) {
    return new TextEncoder().encode(String(text == null ? '' : text));
  }

  /** Bytes from bytes, an ArrayBuffer or a plain array; text as its UTF-8. */
  function bytesOf(data) {
    return typeof data === 'string' ? utf8(data) : new Uint8Array(data);
  }

  /* Base64 ------------------------------------------------------------------------------------ */

  var CHUNK = 0x8000;

  /** Bytes (or text, as UTF-8) as base64, padded. */
  function toBase64(data) {
    var bytes = bytesOf(data);
    var binary = '';
    for (var i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary);
  }

  /**
   * The bytes base64 holds. Spaces, line breaks, padding and any other stray character are
   * skipped, and a lone last character, which holds no whole byte, is dropped.
   */
  function fromBase64(text) {
    var clean = String(text == null ? '' : text).replace(/[^A-Za-z0-9+/]/g, '');
    var binary = atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0)));
    var out = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  }

  /** Base64 for URLs and JWTs: - and _ for + and /, no padding. */
  function toBase64Url(data) {
    return toBase64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** The bytes URL-safe base64 holds. */
  function fromBase64Url(text) {
    return fromBase64(String(text).replace(/-/g, '+').replace(/_/g, '/'));
  }

  /* Data URLs --------------------------------------------------------------------------------- */

  var DATA_URL = /^data:([^;]+);base64,([\s\S]+)$/i;

  /** A base64 data URL's type (lower case) and bytes, or null for anything else. */
  function parseDataUrl(url) {
    var m = DATA_URL.exec(String(url == null ? '' : url));
    return m ? { mimeType: m[1].toLowerCase(), bytes: fromBase64(m[2]) } : null;
  }

  /* CRC-32 and the stored zip ----------------------------------------------------------------- */

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var c = n;
      for (var k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  /** The CRC-32 of bytes, as zip and PNG use it. */
  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  // Every entry's DOS date and time: 2026-12-09 12:00:00.
  var DOS_TIME = 0x6000;
  var DOS_DATE = 0x5d89;

  function zipEntry(file) {
    var dataBytes = typeof file.data === 'string' ? utf8(file.data) : file.data;
    return { nameBytes: utf8(file.name), dataBytes: dataBytes, crc: crc32(dataBytes), offset: 0 };
  }

  /** The fields a local file header and a central directory entry share, from "version needed". */
  function writeCommon(view, pos, e) {
    view.setUint16(pos, 20, true);
    view.setUint16(pos + 2, 0x0800, true); // the name is UTF-8
    view.setUint16(pos + 4, 0, true); // stored
    view.setUint16(pos + 6, DOS_TIME, true);
    view.setUint16(pos + 8, DOS_DATE, true);
    view.setUint32(pos + 10, e.crc, true);
    view.setUint32(pos + 14, e.dataBytes.length, true);
    view.setUint32(pos + 18, e.dataBytes.length, true);
    view.setUint16(pos + 22, e.nameBytes.length, true);
    view.setUint16(pos + 24, 0, true);
  }

  function writeLocalHeader(out, view, pos, e) {
    view.setUint32(pos, 0x04034b50, true);
    writeCommon(view, pos + 4, e);
    out.set(e.nameBytes, pos + 30);
    out.set(e.dataBytes, pos + 30 + e.nameBytes.length);
    return pos + 30 + e.nameBytes.length + e.dataBytes.length;
  }

  function writeCentralHeader(out, view, pos, e) {
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true); // made by
    writeCommon(view, pos + 6, e);
    view.setUint16(pos + 32, 0, true); // comment
    view.setUint16(pos + 34, 0, true); // disk
    view.setUint16(pos + 36, 0, true); // internal attributes
    view.setUint32(pos + 38, 0, true); // external attributes
    view.setUint32(pos + 42, e.offset, true);
    out.set(e.nameBytes, pos + 46);
    return pos + 46 + e.nameBytes.length;
  }

  function writeEnd(view, pos, count, cdSize, cdStart) {
    view.setUint32(pos, 0x06054b50, true);
    view.setUint16(pos + 4, 0, true);
    view.setUint16(pos + 6, 0, true);
    view.setUint16(pos + 8, count, true);
    view.setUint16(pos + 10, count, true);
    view.setUint32(pos + 12, cdSize, true);
    view.setUint32(pos + 16, cdStart, true);
    view.setUint16(pos + 20, 0, true);
  }

  /** A zip of { name, data } files (data as text or bytes), stored uncompressed, names in UTF-8. */
  function buildStoredZip(files) {
    var entries = files.map(zipEntry);
    var localTotal = 0;
    var cdTotal = 0;
    entries.forEach(function (e) {
      e.offset = localTotal;
      localTotal += 30 + e.nameBytes.length + e.dataBytes.length;
      cdTotal += 46 + e.nameBytes.length;
    });
    var out = new Uint8Array(localTotal + cdTotal + 22);
    var view = new DataView(out.buffer);
    var pos = entries.reduce(function (at, e) { return writeLocalHeader(out, view, at, e); }, 0);
    var cdStart = pos;
    pos = entries.reduce(function (at, e) { return writeCentralHeader(out, view, at, e); }, pos);
    writeEnd(view, pos, entries.length, cdTotal, cdStart);
    return out;
  }

  /* The stored zip read back ------------------------------------------------------------------ */

  /** Bytes as the text they spell in UTF-8. */
  function text(bytes) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  /** Where the end-of-directory record starts (a comment may follow it), or -1. */
  function endOfZip(view) {
    var from = view.byteLength - 22;
    for (var pos = from; pos >= 0 && pos >= from - 0xffff; pos -= 1) {
      if (view.getUint32(pos, true) === 0x06054b50) return pos;
    }
    return -1;
  }

  /** Where an entry's bytes start, from its local header, or -1 when that header is not in the file. */
  function dataStart(view, local) {
    if (local + 30 > view.byteLength || view.getUint32(local, true) !== 0x04034b50) return -1;
    return local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  }

  /**
   * The entry whose central header is at `cd`: { name, data, next }, data null when it is compressed
   * or encrypted; null when the header or what it points at is not inside the file.
   */
  function readEntry(bytes, view, cd) {
    if (cd + 46 > bytes.length || view.getUint32(cd, true) !== 0x02014b50) return null;
    var nameEnd = cd + 46 + view.getUint16(cd + 28, true);
    var next = nameEnd + view.getUint16(cd + 30, true) + view.getUint16(cd + 32, true);
    var start = dataStart(view, view.getUint32(cd + 42, true));
    var end = start + view.getUint32(cd + 20, true);
    if (next > bytes.length || start === -1 || end > bytes.length) return null;
    var plain = view.getUint16(cd + 10, true) === 0 && !(view.getUint16(cd + 8, true) & 1);
    return { name: text(bytes.subarray(cd + 46, nameEnd)), data: plain ? bytes.subarray(start, end) : null, next: next };
  }

  /**
   * The files of a zip, [{ name, data }], as buildStoredZip wrote them: a file from outside, so
   * every place read is checked to be inside it, and null is what is not a zip. Nothing is
   * inflated: an entry another program compressed (or locked) has data null. Directories are left out.
   */
  function readStoredZip(data) {
    var bytes = bytesOf(data);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var end = endOfZip(view);
    if (end === -1) return null;
    var files = [];
    var at = view.getUint32(end + 16, true);
    for (var left = view.getUint16(end + 10, true); left > 0; left -= 1) {
      var entry = readEntry(bytes, view, at);
      if (!entry) return null;
      at = entry.next;
      if (!/\/$/.test(entry.name)) files.push({ name: entry.name, data: entry.data });
    }
    return files;
  }

  var api = {
    utf8: utf8,
    toBase64: toBase64,
    fromBase64: fromBase64,
    toBase64Url: toBase64Url,
    fromBase64Url: fromBase64Url,
    parseDataUrl: parseDataUrl,
    crc32: crc32,
    buildStoredZip: buildStoredZip,
    readStoredZip: readStoredZip,
    text: text
  };

  root.WriteOnBytes = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
