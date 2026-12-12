'use strict';

// Sign-in and recovery are rate-limited per client (docs/adr/0006, decision 4).
var test = require('node:test');
var assert = require('node:assert/strict');
var createRateLimiter = require('../lib/rate-limit.js').createRateLimiter;

function limiter(max, windowMs) {
  var now = { t: 1000 };
  var limit = createRateLimiter({ max: max, windowMs: windowMs, clock: function () { return now.t; } });
  return { limit: limit, now: now };
}

test('allows `max` attempts in a window, then says how many seconds to wait', function () {
  var l = limiter(3, 60000);
  assert.equal(l.limit.take('a'), 0);
  assert.equal(l.limit.take('a'), 0);
  assert.equal(l.limit.take('a'), 0);
  assert.equal(l.limit.take('a'), 60);
  l.now.t += 30500;
  assert.equal(l.limit.take('a'), 30);
});

test('each client has its own count', function () {
  var l = limiter(1, 60000);
  assert.equal(l.limit.take('a'), 0);
  assert.equal(l.limit.take('b'), 0);
  assert.ok(l.limit.take('a') > 0);
});

test('a new window starts afresh', function () {
  var l = limiter(1, 1000);
  l.limit.take('a');
  assert.ok(l.limit.take('a') > 0);
  l.now.t += 1000;
  assert.equal(l.limit.take('a'), 0);
});

test('old windows are dropped once many clients are tracked, so memory stays bounded', function () {
  var l = limiter(1, 1000);
  for (var i = 0; i < 10001; i += 1) l.limit.take('client-' + i);
  assert.equal(l.limit.size(), 10001);
  l.now.t += 1000;
  l.limit.take('late');
  assert.equal(l.limit.size(), 1);
});

test('defaults to the real clock', function () {
  var limit = createRateLimiter({ max: 1, windowMs: 60000 });
  assert.equal(limit.take('a'), 0);
  assert.ok(limit.take('a') > 0);
});
