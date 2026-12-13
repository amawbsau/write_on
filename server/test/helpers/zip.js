'use strict';

// A zip writer for the tests: stored or deflated entries, and the knobs an attacker turns (a
// name of their choosing, a symlink's mode, a lying size or checksum, the encrypted flag).
var zlib = require('node:zlib');

/** entries: [{ name, data, deflate?, symlink?, encrypted?, size?, crc? }] -> Buffer */
function makeZip(entries) {
  var locals = [];
  var centrals = [];
  var offset = 0;
  entries.forEach(function (e) {
    var data = Buffer.from(e.data || '');
    var body = e.deflate ? zlib.deflateRawSync(data) : data;
    var name = Buffer.from(e.name, 'utf8');
    var crc = e.crc === undefined ? zlib.crc32(data) : e.crc;
    var size = e.size === undefined ? data.length : e.size;
    var flags = e.encrypted ? 1 : 0;
    var method = e.deflate ? 8 : 0;
    var local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    var central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc >>> 0, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(((e.symlink ? 0o120777 : 0o100644) << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  });
  var cd = Buffer.concat(centrals);
  var end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat([cd, end]));
}

module.exports = { makeZip: makeZip };
