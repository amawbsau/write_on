'use strict';

// Logging is one JSON line per event, and never carries a secret (CLAUDE.md, "Boundaries").
var test = require('node:test');
var assert = require('node:assert/strict');
var log = require('../lib/log.js');

function capture() {
  var lines = [];
  var logger = log.createLogger({
    write: function (line) { lines.push(line); },
    now: function () { return new Date('2026-12-12T22:00:00.000Z'); }
  });
  return { logger: logger, lines: lines, parsed: function () { return lines.map(function (l) { return JSON.parse(l); }); } };
}

test('writes one JSON line per event, with the time and level', function () {
  var c = capture();
  c.logger.info('listening', { port: 8080 });
  c.logger.error('failed', { reason: 'disk' });
  assert.deepEqual(c.parsed(), [
    { time: '2026-12-12T22:00:00.000Z', level: 'info', msg: 'listening', port: 8080 },
    { time: '2026-12-12T22:00:00.000Z', level: 'error', msg: 'failed', reason: 'disk' }
  ]);
  c.lines.forEach(function (line) { assert.ok(line.endsWith('\n')); });
});

test('fields named like secrets are redacted, however deep', function () {
  var c = capture();
  c.logger.info('event', {
    apiKey: 'sk-123',
    nested: { Authorization: 'Bearer x', cookie: 'sid=1', ok: 'kept' },
    list: [{ password: 'p' }, 'plain'],
    adminToken: 't', recovery_secret: 's', credential: 'c', session: 'id'
  });
  var entry = c.parsed()[0];
  assert.equal(entry.apiKey, '[redacted]');
  assert.deepEqual(entry.nested, { Authorization: '[redacted]', cookie: '[redacted]', ok: 'kept' });
  assert.deepEqual(entry.list, [{ password: '[redacted]' }, 'plain']);
  assert.equal(entry.adminToken, '[redacted]');
  assert.equal(entry.recovery_secret, '[redacted]');
  assert.equal(entry.credential, '[redacted]');
  assert.equal(entry.session, '[redacted]');
});

test('a field cannot overwrite the time, level or message', function () {
  var c = capture();
  c.logger.info('real', { msg: 'fake', level: 'debug', time: 'then' });
  var entry = c.parsed()[0];
  assert.equal(entry.msg, 'real');
  assert.equal(entry.level, 'info');
  assert.equal(entry.time, '2026-12-12T22:00:00.000Z');
});

test('an error logs its message and name, not its properties', function () {
  var c = capture();
  var err = new TypeError('bad thing');
  err.token = 'leak';
  c.logger.error('failed', { error: err });
  assert.deepEqual(c.parsed()[0].error, { name: 'TypeError', message: 'bad thing' });
});

test('a silent logger writes nothing', function () {
  var lines = [];
  var logger = log.createLogger({ write: function (l) { lines.push(l); }, silent: true });
  logger.info('x');
  logger.error('y');
  assert.deepEqual(lines, []);
});

test('by default it writes to stdout at the current time', function () {
  var logger = log.createLogger();
  var written = [];
  var original = process.stdout.write;
  process.stdout.write = function (chunk) { written.push(String(chunk)); return true; };
  try { logger.info('to stdout'); } finally { process.stdout.write = original; }
  var entry = JSON.parse(written[0]);
  assert.equal(entry.msg, 'to stdout');
  assert.ok(Math.abs(Date.parse(entry.time) - Date.now()) < 5000);
});

test('redact leaves plain values alone', function () {
  assert.equal(log.redact('text'), 'text');
  assert.equal(log.redact(null), null);
  assert.deepEqual(log.redact({ a: 1 }), { a: 1 });
});
