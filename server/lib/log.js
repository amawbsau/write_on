'use strict';

// One JSON line per event, on stdout. Fields named like secrets are redacted wherever they sit,
// so a key, token, cookie or password never reaches a log (CLAUDE.md, "Boundaries").
var SECRET_NAME = /key|token|secret|password|passphrase|cookie|authorization|credential|session/i;
var RESERVED = ['time', 'level', 'msg'];

/** A copy of a value with every secret-named field replaced; errors keep only name and message. */
function redact(value) {
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  var out = {};
  Object.keys(value).forEach(function (name) {
    out[name] = SECRET_NAME.test(name) ? '[redacted]' : redact(value[name]);
  });
  return out;
}

function createLogger(options) {
  var opts = options || {};
  var write = opts.write || function (line) { process.stdout.write(line); };
  var now = opts.now || function () { return new Date(); };

  function emit(level, msg, fields) {
    if (opts.silent) return;
    var entry = { time: now().toISOString(), level: level, msg: msg };
    var safe = redact(fields || {});
    Object.keys(safe).forEach(function (name) {
      if (RESERVED.indexOf(name) === -1) entry[name] = safe[name];
    });
    write(JSON.stringify(entry) + '\n');
  }

  return {
    info: function (msg, fields) { emit('info', msg, fields); },
    error: function (msg, fields) { emit('error', msg, fields); }
  };
}

module.exports = { createLogger: createLogger, redact: redact };
