'use strict';

// A writer's index, its RSS feed and its sitemap (issue #158, PP3; docs/adr/0025). The index at /@name
// lists their published pieces, newest first, each with its title, date and opening line, in the pages'
// own page (page-html.js: the same stylesheet, allowed by the same hash, and no script). The index, the
// feed and the sitemap leave out the pages hidden from search engines (the index too from PP5). Every title and line is written here as text:
// escaped for HTML on the index, for XML in the feed and the sitemap.
var pageHtml = require('./page-html.js');

var OPENING_MAX = 200;
var FEED_MAX = 50;
// The kept page is the allowlist's output (page-html.js): every tag is one it wrote, so no `>` is inside one.
var TOKEN = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g;
// What a paragraph holds that isn't its own text: its notes, their toggles, and TeX behind the maths.
var SKIP_CLASS = /\bclass="(?:sidenote|marginnote)"/;
var SKIP_ELEMENT = { label: true, annotation: true };
var NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
// XML 1.0 can't hold these at all, escaped or not; unpaired surrogates aren't characters.
// eslint-disable-next-line no-control-regex
var NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function decode(text) {
  return text.replace(/&(#[0-9]{1,7}|#x[0-9a-fA-F]{1,6}|[a-z]+);/g, function (all, ref) {
    if (ref[0] !== '#') return Object.prototype.hasOwnProperty.call(NAMED, ref) ? NAMED[ref] : all;
    var n = ref[1] === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

function shorten(text) {
  if (text.length <= OPENING_MAX) return text;
  var cut = text.slice(0, OPENING_MAX);
  var space = cut.lastIndexOf(' ');
  return (space > OPENING_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '') + '…';
}

/** A reader of a paragraph: its text, leaving out anything inside the elements it skips. */
function paragraphReader() {
  var text = '';
  var skipping = [];
  return {
    open: function (name, attrs) {
      if (skipping.length || SKIP_ELEMENT[name] || (name === 'span' && SKIP_CLASS.test(attrs))) skipping.push(name);
    },
    close: function (name) {
      if (skipping[skipping.length - 1] === name) skipping.pop();
    },
    text: function (s) {
      if (!skipping.length) text += s;
    },
    done: function () { return decode(text).replace(/\s+/g, ' ').trim(); }
  };
}

/** The first paragraph's text, without its notes, decoded, on one line, cut at a word: '' when there is none. */
function openingLine(html) {
  var reader = null;
  TOKEN.lastIndex = 0;
  for (var m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    if (m[2] === 'p') {
      var line = reader ? reader.done() : '';
      if (line) return shorten(line);
      reader = m[1] ? null : paragraphReader();
    } else if (!reader) continue;
    else if (m[4] !== undefined) reader.text(m[4]);
    else if (m[1]) reader.close(m[2]);
    else reader.open(m[2], m[3]);
  }
  return reader ? shorten(reader.done()) : '';
}

/** Whether the index asks search engines not to list it: when none of its pages may be listed. */
function indexHidden(pages) {
  return !pages.some(function (p) { return !p.hideFromSearch; });
}

function isoDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function listed(pages) {
  return pages.filter(function (p) { return !p.hideFromSearch; });
}

function item(home, p) {
  var esc = pageHtml.escapeText;
  var href = pageHtml.escapeAttr(home + '/' + p.slug);
  return '<li><a class="wo-index-title" href="' + href + '">' + esc(p.title) + '</a>' +
    '<time datetime="' + isoDay(p.publishedAt) + '">' + pageHtml.dateOf(p.publishedAt) + '</time>' +
    (p.opening ? '<p>' + esc(p.opening) + '</p>' : '') + '</li>';
}

/** What the index and its feed say they are. */
function about(o) {
  return 'Pieces by ' + pageHtml.writerOf(o) + ', published with drafti.ng.';
}

/** What a link preview of the index is made from, as a page's is (HE-03; fq-42, docs/adr/0054): every value escaped, nothing fetched. */
function previewMeta(o) {
  var meta = pageHtml.meta;
  var name = pageHtml.writerOf(o);
  return meta('name', 'description', about(o)) + meta('name', 'author', name) + pageHtml.canonicalOf(o.canonical) +
    meta('property', 'og:type', 'website') + meta('property', 'og:title', name) + meta('property', 'og:description', about(o)) +
    meta('property', 'og:url', o.canonical) + meta('name', 'twitter:card', 'summary');
}

/**
 * The index page: { handle, name, typeface, pages: [{ slug, title, publishedAt, hideFromSearch, opening }] }, newest
 * first. Pages hidden from search engines are left off it (the owner, PP5): they stay readable by their links.
 * canonical is its whole address. On a writer's subdomain (issue #175) home is ''; otherwise its links are under /@name.
 */
function indexPage(o) {
  var name = pageHtml.writerOf(o);
  var home = o.home === undefined ? '/@' + o.handle : o.home;
  var feedPath = pageHtml.escapeAttr(home + '/feed.xml');
  var shown = listed(o.pages);
  var list = shown.length ?
    '<ol>\n' + shown.map(function (p) { return item(home, p); }).join('\n') + '\n</ol>' :
    '<p>Nothing published yet.</p>';
  return pageHtml.shell({
    typeface: o.typeface,
    title: name,
    noindex: indexHidden(shown),
    head: previewMeta(o) + '<link rel="alternate" type="application/rss+xml" title="' + pageHtml.escapeAttr(name) + '" href="' + feedPath + '" />\n',
    byline: pageHtml.escapeText(name),
    body: '<main class="wo-index">\n<h1>' + pageHtml.escapeText(name) + '</h1>\n' + list + '\n</main>',
    foot: 'Published with drafti.ng. <a href="' + feedPath + '">RSS feed</a>'
  });
}

/** Text as XML 1.0 can hold it: what it can't hold dropped, the rest escaped. */
function xmlText(value) {
  return String(value).replace(NOT_XML, function (bad) { return bad.length === 2 ? bad[0] : ''; })
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function feedItem(base, p) {
  var link = xmlText(base + '/' + p.slug);
  return '<item>\n<title>' + xmlText(p.title) + '</title>\n<link>' + link + '</link>\n<guid isPermaLink="true">' + link + '</guid>\n' +
    '<pubDate>' + new Date(p.publishedAt).toUTCString() + '</pubDate>\n<description>' + xmlText(p.opening) + '</description>\n</item>\n';
}

/** A writer's site: their subdomain's address (issue #175) when given, else /@name on the origin. */
function siteOf(o) {
  return o.site || o.origin + '/@' + o.handle;
}

/** The RSS 2.0 feed of the index, titled with the writer's name (HE-02): { handle, name?, origin, site?, pages } newest first; the newest fifty listed. */
function feed(o) {
  var base = siteOf(o);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n' +
    '<title>' + xmlText(pageHtml.writerOf(o)) + '</title>\n<link>' + xmlText(base) + '</link>\n' +
    '<description>' + xmlText(about(o)) + '</description>\n' +
    '<atom:link href="' + xmlText(base + '/feed.xml') + '" rel="self" type="application/rss+xml" />\n' +
    listed(o.pages).slice(0, FEED_MAX).map(function (p) { return feedItem(base, p); }).join('') +
    '</channel>\n</rss>\n';
}

/** The index's sitemap: the pages under /@name/ that search engines may list, with when each changed. */
function sitemap(o) {
  var base = siteOf(o);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    listed(o.pages).map(function (p) {
      return '<url><loc>' + xmlText(base + '/' + p.slug) + '</loc><lastmod>' + isoDay(p.updatedAt) + '</lastmod></url>\n';
    }).join('') + '</urlset>\n';
}

module.exports = { openingLine: openingLine, indexHidden: indexHidden, indexPage: indexPage, feed: feed, sitemap: sitemap, xmlText: xmlText };
