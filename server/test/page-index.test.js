'use strict';

// A writer's index, its feed and its sitemap (issue #158, PP3; docs/adr/0025): the opening line read
// from a kept page, the index page around the list, and the RSS feed and sitemap as XML. The
// "security:" tests feed them hostile titles and lines: nothing comes through as markup.
var test = require('node:test');
var assert = require('node:assert/strict');
var pageIndex = require('../lib/page-index.js');
var pageHtml = require('../lib/page-html.js');

var DAY = 24 * 3600 * 1000;
var T = Date.UTC(2026, 11, 15, 10, 30);

function piece(over) {
  return Object.assign({ slug: 'on-walking', title: 'On walking', publishedAt: T, updatedAt: T, hideFromSearch: false, opening: 'Steps and more.' }, over);
}

test('the opening line is the first paragraph\'s text, its notes left out', function () {
  var html = '<h1>On walking</h1>\n<p></p>\n<p>Steps<label for="sn-1" class="margin-toggle sidenote-number"></label>' +
    '<input type="checkbox" id="sn-1" class="margin-toggle"/><span class="sidenote">a <em>side</em> note</span> and <em>more</em>' +
    '<label for="mn-2" class="margin-toggle">&#8853;</label><input type="checkbox" id="mn-2" class="margin-toggle"/><span class="marginnote">aside</span>.</p>\n<p>Second.</p>';
  assert.equal(pageIndex.openingLine(html), 'Steps and more.');
});

test('the opening line decodes what the page escaped and closes up its spaces', function () {
  assert.equal(pageIndex.openingLine('<p>  A &amp; B &lt;c&gt; &quot;d&quot; &#39;e&#39; &#x2014;\n f&nbsp;g &copy;  </p>'), 'A & B <c> "d" \'e\' — f g &copy;');
  assert.equal(pageIndex.openingLine('<p>x <span class="katex"><math><semantics><mi>y</mi><annotation encoding="application/x-tex">y^2</annotation></semantics></math></span></p>'), 'x y');
});

test('a long opening line is cut at a word, with an ellipsis; no paragraph gives none', function () {
  var long = pageIndex.openingLine('<p>' + 'word '.repeat(100) + '</p>');
  assert.ok(long.length <= 201, long.length);
  assert.match(long, /^word( word)*…$/);
  assert.equal(pageIndex.openingLine('<p>' + 'x'.repeat(300) + '</p>').length, 201);
  assert.equal(pageIndex.openingLine('<h1>Only a title</h1><pre><code>x</code></pre>'), '');
  assert.equal(pageIndex.openingLine(''), '');
  assert.equal(pageIndex.openingLine('<p>Cut off in the mid'), 'Cut off in the mid', 'a page read only in part still gives its start');
});

test('the index: the writer\'s pieces newest first, each with its title, date and opening line, and the feed', function () {
  var html = pageIndex.indexPage({ handle: 'bo', pages: [piece(), piece({ slug: 'older', title: 'Older', publishedAt: T - 40 * DAY, opening: '' })] });
  assert.match(html, /<title>@bo<\/title>/);
  assert.match(html, /<link rel="alternate" type="application\/rss\+xml" title="@bo" href="\/@bo\/feed\.xml" \/>/);
  var first = html.indexOf('href="/@bo/on-walking"');
  var second = html.indexOf('href="/@bo/older"');
  assert.ok(first !== -1 && second > first, 'in the order given');
  assert.match(html, /<time datetime="2026-12-15">15 December 2026<\/time>/);
  assert.match(html, /<p>Steps and more\.<\/p>/);
  assert.doesNotMatch(html, /<p><\/p>/, 'no empty line for a piece without one');
  assert.match(html, /<a href="\/@bo\/feed\.xml">RSS feed<\/a>/);
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /wo-theme-dark/, 'light, dark or the reader\'s setting, as the pages');
  assert.ok(html.indexOf(pageHtml.STYLE) !== -1, 'the pages\' own stylesheet, so the policy\'s hash allows it');
});

test('the index of a writer with nothing published says so', function () {
  assert.match(pageIndex.indexPage({ handle: 'bo', pages: [] }), /Nothing published yet\./);
});

test('the index asks search engines not to list it when none of its pages may be', function () {
  assert.equal(pageIndex.indexHidden([]), true);
  assert.equal(pageIndex.indexHidden([piece({ hideFromSearch: true })]), true);
  assert.equal(pageIndex.indexHidden([piece({ hideFromSearch: true }), piece()]), false);
  assert.match(pageIndex.indexPage({ handle: 'bo', pages: [] }), /<meta name="robots" content="noindex" \/>/);
  assert.doesNotMatch(pageIndex.indexPage({ handle: 'bo', pages: [piece()] }), /noindex|nofollow/);
});

// The owner, 15 December 2026 (PP5): "Hidden pages should stay available to the user, but shouldn't be on the index."
test('a page hidden from search engines is left off the index, as off the feed and the sitemap', function () {
  var html = pageIndex.indexPage({ handle: 'bo', pages: [piece({ slug: 'quiet', title: 'Quiet', hideFromSearch: true }), piece()] });
  assert.doesNotMatch(html, /quiet|Quiet|nofollow/);
  assert.match(html, /href="\/@bo\/on-walking"/);
  var alone = pageIndex.indexPage({ handle: 'bo', pages: [piece({ hideFromSearch: true })] });
  assert.match(alone, /Nothing published yet\./);
  assert.match(alone, /<meta name="robots" content="noindex" \/>/);
});

test('the index is set in the writer\'s typeface, as their pages are (PP5)', function () {
  var html = pageIndex.indexPage({ handle: 'bo', typeface: 'ibm-plex-mono', pages: [piece()] });
  assert.ok(html.indexOf(pageHtml.styleFor('ibm-plex-mono')) !== -1);
  assert.ok(pageIndex.indexPage({ handle: 'bo', pages: [] }).indexOf(pageHtml.STYLE) !== -1, 'the default without one');
});

test('security: a hostile title or line is text on the index, never markup', function () {
  var html = pageIndex.indexPage({ handle: 'bo', pages: [piece({ title: '<script>alert(1)</script>"&', opening: '<img src=x onerror=alert(1)> & </p>' })] });
  assert.doesNotMatch(html, /<script>|<img/);
  assert.match(html, />&lt;script&gt;alert\(1\)&lt;\/script&gt;"&amp;<\/a>/);
  assert.match(html, /<p>&lt;img src=x onerror=alert\(1\)&gt; &amp; &lt;\/p&gt;<\/p>/);
});

test('the feed: RSS 2.0 with the writer\'s pieces as items, absolute addresses, leaving out pages hidden from search engines', function () {
  var xml = pageIndex.feed({ handle: 'bo', origin: 'https://write.example', pages: [piece(), piece({ slug: 'quiet', title: 'Quiet', hideFromSearch: true })] });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0" xmlns:atom="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.match(xml, /<channel>\n<title>@bo<\/title>\n<link>https:\/\/write\.example\/@bo<\/link>/);
  assert.match(xml, /<atom:link href="https:\/\/write\.example\/@bo\/feed\.xml" rel="self" type="application\/rss\+xml" \/>/);
  assert.match(xml, /<item>\n<title>On walking<\/title>\n<link>https:\/\/write\.example\/@bo\/on-walking<\/link>\n<guid isPermaLink="true">https:\/\/write\.example\/@bo\/on-walking<\/guid>\n<pubDate>Tue, 15 Dec 2026 10:30:00 GMT<\/pubDate>\n<description>Steps and more\.<\/description>\n<\/item>/);
  assert.doesNotMatch(xml, /quiet|Quiet/, 'hidden from search engines, so not in the feed');
  assert.match(xml, /<\/channel>\n<\/rss>\n$/);
});

test('the feed keeps the newest fifty', function () {
  var many = [];
  for (var i = 0; i < 60; i += 1) many.push(piece({ slug: 'p' + i, title: 'P' + i }));
  var xml = pageIndex.feed({ handle: 'bo', origin: 'https://w.example', pages: many });
  assert.equal(xml.split('<item>').length - 1, 50);
  assert.match(xml, /\/@bo\/p49</);
  assert.doesNotMatch(xml, /\/@bo\/p50</);
});

test('security: the feed escapes every title and line for XML and drops what XML can\'t hold', function () {
  var xml = pageIndex.feed({ handle: 'bo', origin: 'https://w.example', pages: [piece({ title: 'A <b> & "c" \'d\'\u0001\u0008￾\uD800', opening: ']]></description><script>x</script>' })] });
  assert.match(xml, /<title>A &lt;b&gt; &amp; &quot;c&quot; &apos;d&apos;<\/title>/);
  assert.match(xml, /<description>\]\]&gt;&lt;\/description&gt;&lt;script&gt;x&lt;\/script&gt;<\/description>/);
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(xml, /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDFFF]/);
  assert.equal(pageIndex.xmlText('a\tb\nc\r😀'), 'a\tb\nc\r😀', 'tabs, line ends and whole characters stay');
});

test('the sitemap lists the pages search engines may list, with when each changed', function () {
  var xml = pageIndex.sitemap({ handle: 'bo', origin: 'https://w.example', pages: [piece({ updatedAt: T + DAY }), piece({ slug: 'quiet', hideFromSearch: true })] });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n/);
  assert.match(xml, /<url><loc>https:\/\/w\.example\/@bo\/on-walking<\/loc><lastmod>2026-12-16<\/lastmod><\/url>/);
  assert.doesNotMatch(xml, /quiet/);
  assert.match(xml, /<\/urlset>\n$/);
});

// Writers' subdomains (issue #175, SD1; docs/adr/0029).
test('on a writer\'s subdomain the index links from its root, and the feed and sitemap use its site', function () {
  var o = { handle: 'ada', pages: [piece({ slug: 'settling-in' })] };
  var index = pageIndex.indexPage(Object.assign({ home: '', canonical: 'https://ada.keepwriti.ng/' }, o));
  assert.match(index, /href="\/settling-in"/);
  assert.match(index, /href="\/feed\.xml"/);
  assert.match(index, /<link rel="canonical" href="https:\/\/ada\.keepwriti\.ng\/" \/>/);
  assert.doesNotMatch(index, /\/@ada/);
  var feed = pageIndex.feed(Object.assign({ origin: 'https://keepwriti.ng', site: 'https://ada.keepwriti.ng' }, o));
  assert.match(feed, /<link>https:\/\/ada\.keepwriti\.ng<\/link>/);
  assert.match(feed, /<guid isPermaLink="true">https:\/\/ada\.keepwriti\.ng\/settling-in<\/guid>/);
  assert.match(feed, /href="https:\/\/ada\.keepwriti\.ng\/feed\.xml"/);
  assert.doesNotMatch(feed, /\/@ada/);
  var map = pageIndex.sitemap(Object.assign({ origin: 'https://keepwriti.ng', site: 'https://ada.keepwriti.ng' }, o));
  assert.match(map, /<loc>https:\/\/ada\.keepwriti\.ng\/settling-in<\/loc>/);
});

// Stream #259, slice H3 (docs/adr/0054, HE-02): the writer's name for their pages.
test('HE-02: the index is headed by the writer\'s name, and its feed is titled with it; without one, the @name', function () {
  var o = { handle: 'hazel', name: 'Hazel <Marsh>', origin: 'https://write.example', pages: [piece()] };
  var html = pageIndex.indexPage(o);
  assert.match(html, /<title>Hazel &lt;Marsh&gt;<\/title>/);
  assert.match(html, /<h1>Hazel &lt;Marsh&gt;<\/h1>/);
  assert.match(html, /<header class="wo-page-head"><span>Hazel &lt;Marsh&gt;<\/span>/);
  assert.match(html, /title="Hazel &lt;Marsh&gt;" href="\/@hazel\/feed\.xml"/);
  var xml = pageIndex.feed(o);
  assert.match(xml, /<channel>\n<title>Hazel &lt;Marsh&gt;<\/title>/);
  assert.match(xml, /<description>Pieces by Hazel &lt;Marsh&gt;, published with drafti.ng\.<\/description>/);
  var plain = pageIndex.indexPage({ handle: 'hazel', name: '', pages: [] });
  assert.match(plain, /<h1>@hazel<\/h1>/);
  assert.match(pageIndex.feed({ handle: 'hazel', origin: 'https://write.example', pages: [] }), /<title>@hazel<\/title>/);
});

test('K3 (fq-42): a link to the index can be previewed: its writer, what it is and its whole address, each escaped', function () {
  var page = pageIndex.indexPage({ handle: 'bo', name: 'Bo "B" <Reed>', canonical: 'https://write.example/@bo', pages: [piece()] });
  var name = 'Bo &quot;B&quot; &lt;Reed&gt;';
  assert.match(page, /<link rel="canonical" href="https:\/\/write\.example\/@bo" \/>/);
  [['name', 'description', 'Pieces by ' + name + ', published with drafti.ng.'], ['name', 'author', name],
    ['property', 'og:type', 'website'], ['property', 'og:title', name], ['property', 'og:description', 'Pieces by ' + name + ', published with drafti.ng.'],
    ['property', 'og:url', 'https://write.example/@bo'], ['name', 'twitter:card', 'summary']].forEach(function (m) {
    assert.ok(page.indexOf('<meta ' + m[0] + '="' + m[1] + '" content="' + m[2] + '" />\n') !== -1, m[1]);
  });
  assert.doesNotMatch(page, /og:image/, 'an index shows no image');
  assert.doesNotMatch(pageIndex.indexPage({ handle: 'bo', pages: [] }), /og:url|canonical/, 'no address, none said');
});
