'use strict';

// One word for one thing (ADR 0041, docs/GLOSSARY.md): the page's words for a take, a Time-Lapse
// snapshot, a channel copy and the Lab's ink don't borrow "version" or "margin note", which name
// a server copy and a Tufte note.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');

var ROOT = path.resolve(__dirname, '..');
var template = fs.readFileSync(path.join(ROOT, 'src/template.html'), 'utf8');
var app = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');

/** What a reader meets: the markup without its ids and classes. */
function words(html) { return html.replace(/\s(id|class|aria-controls|for)="[^"]*"/g, ''); }

/** The template's lines that name an id starting with one of the prefixes, comments left out. */
function linesFor(prefixes) {
  return template.split('\n').filter(function (line) {
    if (/^\s*<!--/.test(line)) return false;
    return prefixes.some(function (p) { return line.indexOf('id="' + p) !== -1; });
  });
}

test('a take is a take, never a version', function () {
  var start = template.indexOf(' id="altOneTake"');
  var block = template.slice(start, template.indexOf('</div>', start));
  assert.match(block, /One take so far/);
  assert.match(block, />Write another take</);
  assert.doesNotMatch(words(block), /version/i);
});

test('Time-Lapse keeps snapshots, never versions', function () {
  // timelapseServerBtn opens the server's copies, which keep "version" (the owner, 20 Dec).
  var lines = linesFor(['timelapse']).filter(function (line) { return line.indexOf('timelapseServerBtn') === -1; });
  assert.ok(lines.length > 3);
  lines.forEach(function (line) { assert.doesNotMatch(words(line), /version/i, line); });
  assert.match(template, />Restore this snapshot</);
});

test('the linked copies of a draft for other channels are channel copies', function () {
  var lines = linesFor(['channels']);
  assert.ok(lines.length > 3);
  lines.forEach(function (line) { assert.doesNotMatch(words(line), /version/i, line); });
  assert.doesNotMatch(app, /'[^'\n]*(linked version|other versions|these versions)[^'\n]*'/i);
});

test('the Lab\'s hand-drawn findings are its ink; a margin note is a Tufte note', function () {
  assert.match(template, /id="handInk"[^>]*aria-label="The Lab’s ink, by hand"/);
  assert.doesNotMatch(app, /'[^'\n]*the margin notes \(hidden/);
});

test('the hooks use the new words: lists, takes, the blog and the plain button', function () {
  var css = fs.readdirSync(path.join(ROOT, 'src/styles')).map(function (f) {
    var p = path.join(ROOT, 'src/styles', f);
    return fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8') : '';
  }).join('\n');
  var ui = fs.readdirSync(path.join(ROOT, 'src')).filter(function (f) { return /-ui\.js$/.test(f); })
    .map(function (f) { return fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'); }).join('\n');
  var all = template + '\n' + app + '\n' + ui + '\n' + css;
  assert.doesNotMatch(all, /data-shelf|wo-drafts-shelf|draftsShelves|OneVersion|one-version/);
  assert.doesNotMatch(all, /wo-btn-ghost/);
  // Publish Studio's elements and tab: the platform is the blog; "ghost" is the ghosted text.
  assert.doesNotMatch(all, /\b(pubTabGhost|pubPanelGhost|testGhostBtn|sendGhostBtn|copyGhost(Cors|Html)Btn)\b/);
  assert.doesNotMatch(all, /id="ghost(Title|Status|Tags|Slug|Excerpt|FeatureImage|UpdateExisting|SiteUrl|ApiKey|ProxyUrl|Conn|Cors|PublishResult)/);
  var publishing = fs.readFileSync(path.join(ROOT, 'src/publishing.js'), 'utf8');
  assert.doesNotMatch(publishing, /\b(publishToGhost|ghostHelpPlaces|testGhostConnection)\b/);
});
