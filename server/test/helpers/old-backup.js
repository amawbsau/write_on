'use strict';

// A backup as Write_On made them until December 2026 (format 1): the whole file sealed at once.
// Kept only so the tests can hold that today's server still opens and restores one.
var crypto = require('node:crypto');

/** `plain` sealed as format 1: MAGIC | key id length | key id | IV (12) | tag (16) | ciphertext. */
function sealOld(plain, keys) {
  var head = Buffer.concat([Buffer.from('WRITE_ON_BACKUP 1\n'), Buffer.from([keys.current.length]), Buffer.from(keys.current)]);
  var iv = crypto.randomBytes(12);
  var cipher = crypto.createCipheriv('aes-256-gcm', keys.byId[keys.current], iv);
  cipher.setAAD(head);
  var data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([head, iv, cipher.getAuthTag(), data]);
}

module.exports = { sealOld: sealOld };
