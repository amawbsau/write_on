'use strict';

// What the main process will do for the page (design review items 4 and 5). The page is the app's
// own, but a compromised renderer can ask main for anything, so main checks: a request goes only to
// an https address (http only to this computer, for Ollama), never to link-local or metadata
// addresses, never with credentials in the URL and never through a redirect nobody checked; a save
// goes without a dialog only to a Markdown path that an open or save dialog returned this session.

var path = require('path');

var LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
var METADATA_HOSTS = ['metadata.google.internal', 'metadata'];

function parse(url) {
  if (typeof url !== 'string') return null;
  try {
    return new URL(url);
  } catch (_) {
    return null;
  }
}

function isLinkLocal(host) {
  var h = host.toLowerCase();
  return /^169\.254\./.test(h) || /^\[(fe[89ab][0-9a-f]:|::ffff:(169\.254\.|a9fe:))/.test(h) || METADATA_HOSTS.indexOf(h) !== -1;
}

function refusal(reason) {
  return { ok: false, reason: reason };
}

function schemeAllows(parsed) {
  if (parsed.protocol === 'https:') return true;
  return parsed.protocol === 'http:' && LOCAL_HOSTS.indexOf(parsed.hostname === '::1' ? '[::1]' : parsed.hostname) !== -1;
}

/** { ok: true } for a URL main may fetch, or { ok: false, reason }. */
function checkFetchUrl(url) {
  var parsed = parse(url);
  if (!parsed) return refusal('Not a URL.');
  if (!schemeAllows(parsed)) return refusal('Only https is allowed (http only for this computer).');
  if (parsed.username || parsed.password) return refusal('A URL with a name or password in it is refused.');
  if (isLinkLocal(parsed.hostname === '::1' ? '[::1]' : parsed.host.replace(/:\d+$/, ''))) return refusal('Link-local and metadata addresses are refused.');
  return { ok: true };
}

/** fetch options with redirects handed back rather than followed. */
function guardedOptions(options) {
  return Object.assign({}, options || {}, { redirect: 'manual' });
}

function isMarkdownPath(p) {
  return typeof p === 'string' && p !== '' && path.extname(p).toLowerCase() === '.md';
}

/** The paths the open and save dialogs returned this session, and the saves they allow. */
function createApprovedPaths() {
  var approved = {};
  return {
    approve: function (p) {
      if (isMarkdownPath(p)) approved[path.resolve(p)] = true;
    },
    allows: function (p) {
      return isMarkdownPath(p) && approved[path.resolve(p)] === true;
    }
  };
}

module.exports = {
  checkFetchUrl: checkFetchUrl,
  guardedOptions: guardedOptions,
  createApprovedPaths: createApprovedPaths
};
