'use strict';

// Require this before jsdom. nwsapi, which matches jsdom's selectors, keeps the 1000 it compiled last
// for each document. The page's stylesheet has over 1600, and getComputedStyle tries them all in
// order, so each had been dropped by the time it came round again: every call compiled the whole
// stylesheet afresh, at about 0.4 s a call. Here each document keeps every selector it has matched.
var path = require.resolve('nwsapi', { paths: [require.resolve('jsdom')] }); // the copy jsdom uses
var nwsapi = require(path);

function keepEverySelector(cache) {
  var kept = new Map();
  cache.get = function (selector) { return kept.get(selector); };
  cache.set = function (selector, resolver) { kept.set(selector, resolver); return resolver; };
  cache.clear = function () { kept.clear(); };
}

require.cache[path].exports = function (options) {
  var matcher = nwsapi(options);
  keepEverySelector(matcher.matchResolvers);
  return matcher;
};
