'use strict';

// The server's settings, from the environment, checked once at start (docs/adr/0006). Every
// problem is reported together, so a deploy is fixed in one go.
var path = require('node:path');

var DEFAULT_PAGE = path.resolve(__dirname, '..', '..', 'write_on.html');
var LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function parsePort(raw, problems) {
  var text = raw === undefined ? '8080' : String(raw);
  var port = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  if (!(port >= 0 && port <= 65535)) {
    problems.push('PORT must be a whole number from 0 to 65535 (0: any free port), not "' + text + '"');
    return 8080;
  }
  return port;
}

/** A URL that is only an origin: http(s), no path, query, fragment or user. */
function isBareOrigin(url) {
  var extras = [url.search, url.hash, url.username, url.password].join('');
  return /^https?:$/.test(url.protocol) && url.pathname === '/' && extras === '';
}

/** The origin passkeys and cookies are bound to: scheme, host and port, nothing more. */
function parseOrigin(raw, port, production, problems) {
  if (raw === undefined) {
    if (production) problems.push('WRITE_ON_ORIGIN must be set in production, e.g. https://keepwriti.ng');
    return 'http://localhost:' + port;
  }
  var url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !isBareOrigin(url)) {
    problems.push('WRITE_ON_ORIGIN must be an origin such as https://keepwriti.ng, not "' + raw + '"');
    return raw;
  }
  if (url.protocol === 'http:' && LOCAL_HOSTS.indexOf(url.hostname) === -1) {
    problems.push('WRITE_ON_ORIGIN must use https (passkeys need it), except for localhost: "' + raw + '"');
  }
  return url.origin;
}

/** The settings from an environment (process.env, or a plain object in tests). */
function loadConfig(env) {
  var problems = [];
  var production = env.NODE_ENV === 'production';
  var port = parsePort(env.PORT, problems);
  var config = {
    port: port,
    host: env.HOST || '127.0.0.1',
    origin: parseOrigin(env.WRITE_ON_ORIGIN, port, production, problems),
    page: env.WRITE_ON_PAGE || DEFAULT_PAGE,
    production: production
  };
  if (problems.length) throw new Error('The server\'s settings need fixing:\n- ' + problems.join('\n- '));
  return config;
}

module.exports = { loadConfig: loadConfig };
