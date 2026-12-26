'use strict';

// The Content Security Policy the page carries in a meta tag (docs/adr/0084), so that the page
// opened as a file, the desktop app and the iPad builds are held to what CLAUDE.md says of it: it
// loads nothing. The hosted app sends a header of its own (server/lib/headers.js) and both apply.

var MARKER = '<!--__CSP__-->';
var META = /<!-- What this page may load[^>]*-->\n<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/;

/** The page's policy. `ownIcons`: it has icons beside it (the iPad home-screen app), which a browser may hold to img-src. */
function policy(ownIcons) {
  return [
    "default-src 'none'",
    // The page's one script, and the drawing bundle beside the page. Not the script's hash: two branches that
    // each changed src/ would merge into a page whose hash is neither's, and which would not start.
    "script-src 'self' 'unsafe-inline' file:",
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
function meta(ownIcons) {
  return '<!-- What this page may load (docs/adr/0084). -->\n' +
    '<meta http-equiv="Content-Security-Policy" content="' + policy(ownIcons) + '" />';
}

module.exports = { MARKER: MARKER, META: META, policy: policy, meta: meta };
