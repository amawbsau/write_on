'use strict';

// A fixed-window rate limit per client, in memory (docs/adr/0006, decision 4): sign-in and
// recovery take one attempt each; past `max` in a window the client waits for the next.
var PRUNE_ABOVE = 10000;

function createRateLimiter(options) {
  var max = options.max;
  var windowMs = options.windowMs;
  var clock = options.clock || Date.now;
  var windows = new Map();

  function prune(now) {
    windows.forEach(function (entry, key) { if (now >= entry.reset) windows.delete(key); });
  }

  /** Counts an attempt by `key`: 0 when allowed, else the seconds until it may try again. */
  function take(key) {
    var now = clock();
    if (windows.size > PRUNE_ABOVE) prune(now);
    var entry = windows.get(key);
    if (!entry || now >= entry.reset) {
      entry = { count: 0, reset: now + windowMs };
      windows.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= max ? 0 : Math.ceil((entry.reset - now) / 1000);
  }

  return { take: take, size: function () { return windows.size; } };
}

module.exports = { createRateLimiter: createRateLimiter };
