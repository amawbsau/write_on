'use strict';

// The Content Security Policy the page carries in a meta tag (docs/adr/0084), so that the page
// opened as a file, the desktop app and the iPad builds are held to what CLAUDE.md says of it: it
// loads nothing. The hosted app sends a header of its own (server/lib/headers.js) and both apply.
//
// The builds people are given allow the page's script by its hash: byHash(), written as each is made.
// The committed page can't hold the hash: two branches that each changed src/ would merge into a page
// with the hash of neither, which would not start.
var crypto = require('crypto');
var fs = require('fs');

var MARKER = '<!--__CSP__-->';
var META = /<!-- What this page may load[^>]*-->\r?\n<meta http-equiv="Content-Security-Policy" content="([^"]*)" \/>/;

/** The page's policy. `ownIcons`: it has icons beside it (the iPad home-screen app), which a browser may hold to img-src. */
function policy(ownIcons) {
  return [
    "default-src 'none'",
    // The page's one script (by its hash in what ships, below), and the drawing bundle beside the page.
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

/** The hash that allows an inline script: of its text as a browser reads it, every line ended by one \n. */
function scriptHash(text) {
  return "'sha256-" + crypto.createHash('sha256').update(text.replace(/\r\n?/g, '\n'), 'utf8').digest('base64') + "'";
}

/** The page as it ships: its script allowed by hash, and no other script written into it. */
function byHash(html) {
  var scripts = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi));
  var found = META.exec(html);
  if (scripts.length !== 1 || !found || !found[1].includes("'unsafe-inline' file:")) {
    throw new Error('The page to ship must have one policy and one script, as the build writes them: run npm run build:html.');
  }
  var own = found[0].replace("'unsafe-inline' file:", scriptHash(scripts[0][1]) + ' file:')
    .replace('(docs/adr/0084).', "(docs/adr/0084). Its script runs only as it shipped: to change it by hand, put 'unsafe-inline' in place of 'sha256-…'.");
  return html.slice(0, found.index) + own + html.slice(found.index + found[0].length);
}

/** Writes the built page at `from` to `to` as it ships. */
function writeShipped(from, to) {
  fs.writeFileSync(to, byHash(fs.readFileSync(from, 'utf8')), 'utf8');
}

module.exports = { MARKER: MARKER, META: META, policy: policy, meta: meta, byHash: byHash, writeShipped: writeShipped };
