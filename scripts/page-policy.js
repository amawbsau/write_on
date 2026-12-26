'use strict';

// The Content Security Policy the page carries in a meta tag (docs/adr/0084), so that the page
// opened as a file, the desktop app and the iPad builds are held to what CLAUDE.md says of it: it
// loads nothing. The hosted app sends a header of its own (server/lib/headers.js) and both apply.
var crypto = require('crypto');

var MARKER = '<!--__CSP__-->';
var META = /<!-- What this page may load[^>]*-->\n<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/;

function hashOf(script) {
  return "'sha256-" + crypto.createHash('sha256').update(script, 'utf8').digest('base64') + "'";
}

/**
 * The policy for a page whose one inline script is `script`. `ownIcons`: the page has icons beside
 * it (the iPad home-screen app), which a browser may hold to img-src.
 */
function policy(script, ownIcons) {
  return [
    "default-src 'none'",
    // The build's own script, and the drawing bundle beside the page ('self' does not cover a page opened as a file).
    'script-src ' + hashOf(script) + " 'self' file:",
    "style-src 'unsafe-inline'",
    // blob: a picture put into a drawing is made smaller as one, in a worker.
    'img-src ' + (ownIcons ? "'self' " : '') + 'data: blob:',
    'font-src data:',
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    // The AI providers, Ghost, LinkedIn, Azure, and Ollama or a blog at any address the writer types.
    // Web addresses only: they cover the app's own server and its relay, and no file is asked for ('self' would allow one).
    'connect-src https: http:',
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ');
}

/** The policy's lines in the page. */
function meta(script, ownIcons) {
  return '<!-- What this page may load (docs/adr/0084). The script runs only as it was built: to run an edited copy, take out the next line. -->\n' +
    '<meta http-equiv="Content-Security-Policy" content="' + policy(script, ownIcons) + '" />';
}

module.exports = { MARKER: MARKER, META: META, policy: policy, meta: meta };
