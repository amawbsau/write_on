'use strict';

// The security headers on every response (docs/adr/0006, "What the page fetches"). The page
// talks only to its own origin. The app's page has a policy of its own, which runs only the
// script the page came with, by its hash (docs/adr/0084).
var crypto = require('node:crypto');

var ANY_INLINE = "script-src 'self' 'unsafe-inline'";
var CSP = [
  "default-src 'self'",
  ANY_INLINE,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function securityHeaders(origin) {
  var headers = {
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  };
  if (origin.startsWith('https:')) headers['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
  return headers;
}

/** The hash that allows an inline script: of its text as a browser reads it, every line ended by one \n. */
function hashOf(script) {
  return "'sha256-" + crypto.createHash('sha256').update(script.replace(/\r\n?/g, '\n'), 'utf8').digest('base64') + "'";
}

/**
 * The app's page's policy, from the very bytes served: every response's, with the page's own inline scripts in
 * place of any. It goes with the page and with its 304, so a page and its policy are always a pair.
 */
function pagePolicy(page) {
  var scripts = Array.from(page.toString('utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  return CSP.replace(ANY_INLINE, ["script-src 'self'"].concat(scripts.map(function (found) { return hashOf(found[1]); })).join(' '));
}

module.exports = { securityHeaders: securityHeaders, pagePolicy: pagePolicy };
