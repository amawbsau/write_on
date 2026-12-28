'use strict';

// A published page's HTML (issue #158, PP1; docs/adr/0023): what the page's renderer makes is kept
// as it is; anything else is dropped or shown as text, so no script can come through. The "security:"
// tests feed it hostile input.
var test = require('node:test');
var assert = require('node:assert/strict');
var pageHtml = require('../lib/page-html.js');

var clean = pageHtml.sanitise;

test('the renderer\'s own output is kept as it is', function () {
  var made = [
    '<h1>A title</h1>',
    '<h2>Part</h2><h3>Sub</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>',
    '<p>Roses are red,<br/>violets blue.</p>',
    '<p>Plain, <em>em</em>, <strong>strong</strong>, <strong><em>both</em></strong>, <code>x</code>, <s>gone</s>.</p>',
    '<p>A side note<label for="sn-1" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-1" class="margin-toggle"/><span class="sidenote">its words</span> and a margin note<label for="mn-2" class="margin-toggle">&#8853;</label><input type="checkbox" id="mn-2" class="margin-toggle"/><span class="marginnote">aside</span>.</p>',
    '<p><span class="newthought">New thought</span> begins.</p>',
    '<div class="fullwidth">',
    '<p>Wide <span class="inline-note">(inline)</span></p>',
    '</div>',
    '<blockquote><p>Quoted</p></blockquote>',
    '<ul>\n<li>one</li>\n<li>two<ol start="3"><li>three</li></ol></li>\n</ul>',
    '<pre><code class="language-js">if (a &lt; b &amp;&amp; c) {}</code></pre>',
    '<hr />',
    '<p><a href="https://example.com/a?b=1&amp;c=2">a link</a>, <a href="mailto:me@example.com">mail</a>, <a href="#top">here</a>.</p>',
    '<p><span class="katex"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mfrac><mn>1</mn><mi>y</mi></mfrac></mrow><annotation encoding="application/x-tex">x^2+\\frac{1}{y}</annotation></semantics></math></span></p>',
    '<p>&ldquo;Quotes&rdquo; &amp; &#169; &#x2014; and café.</p>'
  ].join('\n');
  assert.equal(clean(made), made.replace('<hr />', '<hr/>'));
});

test('security: script, style and frames never come through: the tags go, their text stays as text', function () {
  var out = clean('<p>a</p><script>alert(1)</script><style>p{}</style><iframe src="x"></iframe><object data="x"></object><embed src="x"><svg onload="x()"><circle/></svg>');
  assert.doesNotMatch(out, /<script|<style|<iframe|<object|<embed|<svg|<circle/i);
  assert.match(out, /^<p>a<\/p>/);
  assert.equal(out.indexOf('<', 8), -1, 'no other tag at all');
});

test('security: event handlers, style and unknown attributes are dropped', function () {
  var out = clean('<p onclick="x()" style="color:red" data-x="1" class="a">t</p><a href="https://e.x" onmouseover="y()" target="_blank">l</a><span ONCLICK=z() class="sidenote">s</span>');
  assert.equal(out, '<p>t</p><a href="https://e.x">l</a><span class="sidenote">s</span>');
});

test('security: only http, https, mailto and fragment links keep their address', function () {
  var bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java&#115;cript:alert(1)', 'javascript&#58;alert(1)', '&#106;avascript:x', ' javascript:x', 'data:text/html,<script>', 'vbscript:x', '//evil.example/x', 'file:///etc/passwd', 'jav\tascript:x'];
  bad.forEach(function (href) {
    var out = clean('<a href="' + href.replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">x</a>');
    assert.equal(out, '<a>x</a>', href);
  });
  assert.equal(clean('<a href="HTTPS://e.x/p">x</a>'), '<a href="HTTPS://e.x/p">x</a>');
});

test('security: an image is kept only with an address the server gave it, its alt text escaped', function () {
  var srcs = { 'wo-img://a': '/@/images/' + 'f'.repeat(64) + '.png' };
  assert.equal(pageHtml.sanitise('<p>a<img src="wo-img://a" alt="A &quot;cat&quot; <b>" loading="lazy" onerror="y()" />b</p>', srcs),
    '<p>a<img src="/@/images/' + 'f'.repeat(64) + '.png" alt="A &quot;cat&quot; &lt;b&gt;" loading="lazy"/>b</p>');
  ['data:image/png;base64,AAAA', 'https://e.x/i.png', 'wo-img://b', '/@/images/' + 'f'.repeat(64) + '.png', 'javascript:x'].forEach(function (src) {
    assert.equal(pageHtml.sanitise('<p>a<img src="' + src + '" alt="x" />b</p>', srcs), '<p>ab</p>', src);
  });
  assert.equal(clean('<p>a<img src="wo-img://a" />b</p>'), '<p>ab</p>', 'no addresses given, no image kept');
  assert.equal(clean('<figure><img src="https://e.x/i.png"><figcaption>c</figcaption></figure>'), 'c');
  assert.equal(pageHtml.sanitise('<img src="wo-img://a" loading="eager">', srcs), '<img src="/@/images/' + 'f'.repeat(64) + '.png"/>');
});

test('security: the given addresses don\'t leak into anything but an image\'s src', function () {
  var srcs = { 'javascript:x': 'javascript:x', 'wo-img://a': '/@/images/x.png' };
  assert.equal(pageHtml.sanitise('<a href="wo-img://a">l</a><span class="wo-img://a">s</span>', srcs), '<a>l</a><span>s</span>');
  assert.equal(pageHtml.sanitise('<img src="toString">', srcs), '', 'only its own keys');
});

test('security: attribute values are checked and re-escaped', function () {
  assert.equal(clean('<span class="sidenote&quot; onclick=&quot;x()">s</span>'), '<span>s</span>');
  assert.equal(clean('<input type="text" id="sn-1" class="margin-toggle"/>'), '');
  assert.equal(clean('<input type="checkbox" id="x y" class="margin-toggle" checked/>'), '<input type="checkbox" class="margin-toggle"/>');
  assert.equal(clean('<label for="sn-1&quot;&gt;">x</label>'), '<label>x</label>');
  assert.equal(clean('<ol start="3x"><li>a</li></ol>'), '<ol><li>a</li></ol>');
  assert.equal(clean('<a href="https://e.x/&quot;onclick=&quot;x">l</a>'), '<a href="https://e.x/&quot;onclick=&quot;x">l</a>');
  assert.equal(clean('<math xmlns="http://evil.example" display="inline"><mi mathvariant="bold" href="javascript:x">x</mi></math>'), '<math display="inline"><mi mathvariant="bold">x</mi></math>');
});

test('security: stray markup is shown as text, never as a tag', function () {
  assert.equal(clean('a < b > c'), 'a &lt; b &gt; c');
  assert.equal(clean('<!-- hidden --><p>x</p>'), '&lt;!-- hidden --&gt;<p>x</p>');
  assert.equal(clean('<p>x</p><![CDATA[<script>]]>'), '<p>x</p>&lt;![CDATA[]]&gt;');
  assert.equal(clean('<p/onclick=x()>t</p>'), '&lt;p/onclick=x()&gt;t');
  assert.equal(clean('<p\nonclick="x">t</p>'), '<p>t</p>');
  assert.equal(clean('<scr<script>ipt>'), '&lt;scr' + 'ipt&gt;');
  assert.equal(clean('&bogus; &amp &#xZZ; &#0;'), '&bogus; &amp;amp &amp;#xZZ; &#0;');
});

test('unclosed elements are closed and stray closing tags dropped', function () {
  assert.equal(clean('<div class="fullwidth"><p>open'), '<div class="fullwidth"><p>open</p></div>');
  assert.equal(clean('</div></article></body><p>x</p></p>'), '<p>x</p>');
  assert.equal(clean('<p><em>a</p>b'), '<p><em>a</em></p>b');
  assert.equal(clean('<em>a<p>b</em>c'), '<em>a<p>b</p></em>c');
  assert.equal(clean('<div><p><div>x'), '<div><p><div>x</div></p></div>');
});

test('the page around a fragment: title escaped, theme switch, no script, the stylesheet\'s hash in the policy', function () {
  var page = pageHtml.page({ title: 'Tom & <Jerry>', html: '<p>Body</p>', handle: 'ada', publishedAt: Date.UTC(2026, 11, 15), updatedAt: Date.UTC(2026, 11, 15) });
  assert.match(page, /^<!DOCTYPE html>/);
  assert.match(page, /<title>Tom &amp; &lt;Jerry&gt;<\/title>/);
  assert.match(page, /<article>\n<p>Body<\/p>\n<\/article>/);
  assert.match(page, /@ada/);
  assert.match(page, /15 December 2026/);
  assert.match(page, /name="wo-theme"[^>]*value="system"[^>]*checked/);
  assert.match(page, /value="light"/);
  assert.match(page, /value="dark"/);
  assert.doesNotMatch(page, /<script|https?:\/\//);
  assert.deepEqual(page.match(/<link[^>]*>/g), ['<link rel="icon" href="data:," />'], 'only its own empty icon: no favicon is asked for');
  var css = /<style>([\s\S]*?)<\/style>/.exec(page)[1];
  var hash = require('node:crypto').createHash('sha256').update(css).digest('base64');
  assert.match(pageHtml.CSP, new RegExp("style-src 'sha256-" + hash.replace(/[+/]/g, '\\$&') + "'"));
  assert.match(css, /prefers-color-scheme: ?dark/);
  assert.match(css, /\.sidenote/);
  assert.doesNotMatch(css, /@import|url\(/);
});

test('a page hidden from search engines asks them not to list it; one that isn\'t says nothing', function () {
  var at = Date.UTC(2026, 11, 15);
  var hidden = pageHtml.page({ title: 'T', html: '', handle: 'ada', publishedAt: at, updatedAt: at, hideFromSearch: true });
  assert.match(hidden, /<meta name="robots" content="noindex" \/>/);
  var shown = pageHtml.page({ title: 'T', html: '', handle: 'ada', publishedAt: at, updatedAt: at, hideFromSearch: false });
  assert.doesNotMatch(shown, /robots/);
});

test('images fit the text\'s width', function () {
  var css = /<style>([\s\S]*?)<\/style>/.exec(pageHtml.page({ title: 'T', html: '', handle: 'a', publishedAt: 0, updatedAt: 0 }))[1];
  assert.match(css, /article img\{max-width:100%;height:auto\}/);
});

test('a page republished later says when it was updated', function () {
  var page = pageHtml.page({ title: 'T', html: '', handle: 'ada', publishedAt: Date.UTC(2026, 11, 1), updatedAt: Date.UTC(2026, 11, 15) });
  assert.match(page, /1 December 2026/);
  assert.match(page, /updated 15 December 2026/);
});

test('the policy allows no script, no connection and no framing', function () {
  var csp = pageHtml.CSP;
  assert.match(csp, /^default-src 'none'/);
  assert.doesNotMatch(csp, /script-src|connect-src|unsafe/);
  ["img-src 'self'", "font-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'", 'sandbox'].forEach(function (part) {
    assert.ok(csp.indexOf(part) !== -1, part);
  });
});

test('a page\'s @name leads to its writer\'s index only while the index is on (PP3)', function () {
  var p = { title: 'T', html: '<p>x</p>', handle: 'bo', publishedAt: 0, updatedAt: 0 };
  assert.match(pageHtml.page(p), /<span>@bo · 1 January 1970<\/span>/);
  assert.match(pageHtml.page(Object.assign({ index: true }, p)), /<span><a href="\/@bo">@bo<\/a> · 1 January 1970<\/span>/);
});

// PP5 (docs/adr/0028): the writer's typeface, the same on every page and the index.
function styleOf(html) {
  return /<style>([\s\S]*?)<\/style>/.exec(html)[1];
}

function hashOf(text) {
  return require('node:crypto').createHash('sha256').update(text).digest('base64');
}

test('each typeface has its own stylesheet, and the page\'s policy allows exactly that one', function () {
  var base = { title: 'T', html: '<p>x</p>', handle: 'a', publishedAt: 0, updatedAt: 0 };
  var seen = {};
  ['serif', 'alegreya-sans', 'ibm-plex-mono'].forEach(function (face) {
    var style = styleOf(pageHtml.page(Object.assign({ typeface: face }, base)));
    var csp = pageHtml.cspFor(face);
    assert.equal(/style-src 'sha256-([^']+)'/.exec(csp)[1], hashOf(style), face);
    assert.equal(style, pageHtml.styleFor(face));
    assert.ok(csp.indexOf("font-src 'self'") !== -1, face);
    assert.equal(seen[hashOf(style)], undefined, 'a hash of its own');
    seen[hashOf(style)] = face;
  });
  assert.equal(pageHtml.cspFor('serif'), pageHtml.CSP, 'the reader\'s own serif is today\'s page');
  assert.equal(pageHtml.styleFor('serif'), pageHtml.STYLE);
  assert.equal(pageHtml.cspFor('nonsense'), pageHtml.CSP, 'an unknown face is the default');
  assert.equal(styleOf(pageHtml.page(base)), pageHtml.STYLE, 'no face given: the default');
});

test('an embedded face\'s page loads its files from this origin and sets the text in it', function () {
  var style = styleOf(pageHtml.page({ title: 'T', html: '', handle: 'a', publishedAt: 0, updatedAt: 0, typeface: 'alegreya-sans' }));
  assert.match(style, /src:url\(\/@\/fonts\/alegreya-sans-400\.woff2\) format\("woff2"\)/);
  assert.match(style, /body\{font-family:"Alegreya Sans"/);
  assert.ok(style.indexOf('body{font-family:"Alegreya Sans"') > style.indexOf('body{margin:0'), 'after the default, so it wins');
});

// Writers' subdomains (issue #175, SD1; docs/adr/0029).
test('on a writer\'s subdomain the byline links to its root, and the page names its canonical address', function () {
  var at = Date.UTC(2026, 11, 15);
  var page = pageHtml.page({ title: 'T', html: '', handle: 'ada', publishedAt: at, updatedAt: at, index: true, home: '', canonical: 'https://ada.keepwriti.ng/t?"<' });
  assert.match(page, /<a href="\/">@ada<\/a>/);
  assert.match(page, /<link rel="canonical" href="https:\/\/ada\.keepwriti\.ng\/t\?&quot;&lt;" \/>/);
  var path = pageHtml.page({ title: 'T', html: '', handle: 'ada', publishedAt: at, updatedAt: at, index: true });
  assert.match(path, /<a href="\/@ada">@ada<\/a>/);
  assert.doesNotMatch(path, /canonical/, 'off: as before');
});

test('HO-04: each note\'s toggle has a name: a side note by its number, in order; a margin note as one', function () {
  var side = function (n) { return '<label for="sn-' + n + '" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-' + n + '" class="margin-toggle"/><span class="sidenote">words</span>'; };
  var margin = '<label for="mn-2" class="margin-toggle">&#8853;</label><input type="checkbox" id="mn-2" class="margin-toggle"/><span class="marginnote">aside</span>';
  var html = clean('<p>One' + side(1) + ' two' + margin + ' three' + side(3) + '.</p><p><input type="checkbox" aria-label="Mine" class="other"/></p>');
  var made = pageHtml.page({ title: 'T', html: html, handle: 'walker', publishedAt: 0, updatedAt: 0 });
  assert.ok(made.includes('<input type="checkbox" id="sn-1" class="margin-toggle" aria-label="Note 1"/>'), made);
  assert.ok(made.includes('<input type="checkbox" id="mn-2" class="margin-toggle" aria-label="Margin note"/>'));
  assert.ok(made.includes('<input type="checkbox" id="sn-3" class="margin-toggle" aria-label="Note 2"/>'), 'the second numbered note is Note 2, as its number reads');
  assert.ok(made.includes('<input type="checkbox" class="other"/>'), 'only a note\'s toggle is named, and only by the server');
});

test('HO-04: below 760 px a note\'s checkbox is hidden from sight, not from the keyboard, and its number is a 24 px target that shows focus', function () {
  var narrow = pageHtml.STYLE.slice(pageHtml.STYLE.indexOf('@media (max-width:760px)'));
  assert.match(narrow, /input\.margin-toggle\{display:inline;position:absolute;opacity:0/);
  assert.match(narrow, /label\.margin-toggle[^{]*\{display:inline-block;min-width:24px;min-height:24px/);
  assert.match(narrow, /label\.margin-toggle:has\(\+input\.margin-toggle:focus-visible\)\{outline:2px solid/);
});

test('a table (ADR 0053) is kept as the renderer makes it: its six elements and a cell\'s alignment', function () {
  var made = '<div class="table-scroll">\n<table>\n<thead>\n<tr><th>Name</th><th align="right">Start</th></tr>\n</thead>\n<tbody>\n' +
    '<tr><td><em>Ada</em></td><td align="right">1843</td></tr>\n</tbody>\n</table>\n</div>';
  assert.equal(clean(made), made);
});

test('security: a table keeps no attribute but a cell\'s align, and that only as left, center or right', function () {
  assert.equal(clean('<table style="x" onclick="x()" border="1"><tr align="right"><td align="justify" colspan="2" style="x">a</td><th align="center" scope="col">b</th></tr></table>'),
    '<table><tr><td>a</td><th align="center">b</th></tr></table>');
  assert.equal(clean('<table><caption>c</caption><colgroup><col></colgroup><tfoot><tr><td>a</td></tr></tfoot></table>'),
    '<table>c<tr><td>a</td></tr></table>');
});

test('a wide table scrolls inside its own container, and its alignment shows', function () {
  var style = pageHtml.styleFor('');
  assert.match(style, /\.table-scroll\{overflow-x:auto\}/);
  assert.match(style, /td\[align=right\]\{text-align:right\}/);
});

// Stream #259, slice H3 (docs/adr/0054): a name on the pages, link-preview metadata, and the page's frame for a preview.
function h3Page(more) {
  var at = Date.UTC(2026, 11, 23, 9, 30);
  return pageHtml.page(Object.assign({ title: 'On walking', html: '<p>Steps.</p>', handle: 'hazel', publishedAt: at, updatedAt: at }, more));
}

test('HE-02: the byline is the writer\'s name for their pages, escaped; without one, the @name as before', function () {
  assert.match(h3Page({ name: 'Hazel <Marsh> & co' }), /<header class="wo-page-head"><span>Hazel &lt;Marsh&gt; &amp; co · 23 December 2026<\/span>/);
  assert.match(h3Page({ name: 'Hazel Marsh', index: true }), /<a href="\/@hazel">Hazel Marsh<\/a> · 23 December 2026/);
  assert.match(h3Page({ name: '' }), /<span>@hazel · 23 December 2026<\/span>/);
  assert.match(h3Page({}), /<span>@hazel · 23 December 2026<\/span>/);
});

test('HE-02: the page names its author: the name, else the @name', function () {
  assert.match(h3Page({ name: 'Hazel "H" Marsh' }), /<meta name="author" content="Hazel &quot;H&quot; Marsh" \/>/);
  assert.match(h3Page({}), /<meta name="author" content="@hazel" \/>/);
});

test('HE-03: a page says what a link preview needs: description, title, kind, address and dates', function () {
  var page = h3Page({ opening: 'Steps & "more".', canonical: 'https://write.example/@hazel/on-walking' });
  assert.match(page, /<meta name="description" content="Steps &amp; &quot;more&quot;\." \/>/);
  assert.match(page, /<meta property="og:type" content="article" \/>/);
  assert.match(page, /<meta property="og:title" content="On walking" \/>/);
  assert.match(page, /<meta property="og:description" content="Steps &amp; &quot;more&quot;\." \/>/);
  assert.match(page, /<link rel="canonical" href="https:\/\/write\.example\/@hazel\/on-walking" \/>/);
  assert.match(page, /<meta property="og:url" content="https:\/\/write\.example\/@hazel\/on-walking" \/>/);
  assert.match(page, /<meta property="article:published_time" content="2026-12-23T09:30:00\.000Z" \/>/);
  assert.match(page, /<meta property="article:modified_time" content="2026-12-23T09:30:00\.000Z" \/>/);
  assert.match(page, /<meta name="twitter:card" content="summary" \/>/);
  assert.doesNotMatch(page, /og:image/);
  assert.doesNotMatch(page, /<script/i);
  assert.ok(page.indexOf('og:title') < page.indexOf('<style>'), 'in the head');
});

test('HE-03: a page with no opening line or address leaves those out, and says nothing empty', function () {
  var page = h3Page({ opening: '' });
  assert.doesNotMatch(page, /description|og:url|canonical/);
  assert.doesNotMatch(page, /content=""/);
});

test('HE-03: the preview image is the page\'s first image, by its whole address', function () {
  var page = h3Page({ image: 'https://write.example/@/images/' + 'a'.repeat(64) + '.png' });
  assert.match(page, new RegExp('<meta property="og:image" content="https://write\\.example/@/images/a{64}\\.png" />'));
  assert.match(page, /<meta name="twitter:card" content="summary_large_image" \/>/);
});

test('HE-03: a page links its writer\'s feed only while their index is on', function () {
  assert.match(h3Page({ index: true, name: 'Hazel Marsh' }), /<link rel="alternate" type="application\/rss\+xml" title="Hazel Marsh" href="\/@hazel\/feed\.xml" \/>/);
  assert.match(h3Page({ index: true, home: '' }), /<link rel="alternate" type="application\/rss\+xml" title="@hazel" href="\/feed\.xml" \/>/);
  assert.doesNotMatch(h3Page({ index: false }), /rel="alternate"/);
});

test('security: hostile words in the title, name and opening line are text in the head, never markup', function () {
  var page = h3Page({ title: '"><script>alert(1)</script>', name: '"><script>alert(2)</script>', opening: '"><script>alert(3)</script>', index: true });
  assert.doesNotMatch(page, /<script/i);
  assert.doesNotMatch(page, /content=""/);
});

test('HE-04: the page\'s frame is the page itself, in two parts around where the article goes', function () {
  var at = Date.UTC(2026, 11, 23);
  var o = { handle: 'hazel', name: 'Hazel Marsh', publishedAt: at, updatedAt: at, typeface: 'alegreya-sans' };
  var frame = pageHtml.frame(o);
  assert.deepEqual(Object.keys(frame).sort(), ['after', 'before']);
  var whole = pageHtml.page(Object.assign({ title: 'Preview', html: '<p>Mine</p>', hideFromSearch: true }, o));
  assert.equal(frame.before + '<p>Mine</p>' + frame.after, whole);
  assert.ok(frame.before.indexOf(pageHtml.styleFor('alegreya-sans')) !== -1, 'the pages\' own stylesheet, in the writer\'s typeface');
  assert.match(frame.before, /Hazel Marsh · 23 December 2026/);
  assert.match(frame.before, /<article>\n$/);
  assert.match(frame.after, /^\n<\/article>/);
});

test('HE-04: before an @name the frame\'s byline is the date alone', function () {
  var at = Date.UTC(2026, 11, 23);
  assert.match(pageHtml.frame({ handle: null, publishedAt: at, updatedAt: at }).before, /<span>23 December 2026<\/span>/);
});

test('HO-14: the small page where there is none: a title, a heading, the sentence, and a way on only when given a writer', function () {
  var gone = pageHtml.missing({ gone: true, writer: null });
  assert.match(gone, /^<!DOCTYPE html>\n<html lang="en">/);
  assert.match(gone, /<title>Page taken down<\/title>/);
  assert.match(gone, /<main class="wo-index">\n<h1>Page taken down<\/h1>\n<p>This page has been taken down by its writer\.<\/p>\n<\/main>/);
  assert.match(gone, /<meta name="robots" content="noindex" \/>/);
  assert.ok(gone.indexOf('<style>' + pageHtml.STYLE + '</style>') !== -1, 'the pages\' own stylesheet, so their policy allows it');
  assert.doesNotMatch(gone, /<a |<script/);
  var none = pageHtml.missing({ gone: false, writer: { handle: 'ada', name: '', typeface: 'ibm-plex-mono' } });
  assert.match(none, /<title>Page not found<\/title>/);
  assert.match(none, /<p>There’s no page at this address\.<\/p>\n<p><a href="\/@ada">More from @ada<\/a><\/p>/);
  assert.ok(none.indexOf('<style>' + pageHtml.styleFor('ibm-plex-mono') + '</style>') !== -1, 'in the writer\'s typeface');
  var home = pageHtml.missing({ gone: false, writer: { handle: 'ada', name: 'A & <b>', typeface: 'serif' }, home: '' });
  assert.match(home, /<a href="\/">More from A &amp; &lt;b&gt;<\/a>/, 'on their subdomain the index is its root; the name is text');
});

// Q6 (docs/adr/0077): a drawing's image becomes a picture the server writes; the article can't ask for one.
test('Q6: an image the server kept an SVG for is written as a drawing; any other image as before', function () {
  var png = '/@/images/' + 'f'.repeat(64) + '.png';
  var other = '/@/images/' + 'e'.repeat(64) + '.png';
  var svg = '/@/images/' + 'a'.repeat(64) + '.svg';
  var dark = '/@/images/' + 'b'.repeat(64) + '.svg';
  var srcs = { 'wo-img://d': png, 'wo-img://p': other };
  var html = '<p><img src="wo-img://d" alt="Figure 1" loading="lazy" /></p><p><img src="wo-img://p" alt="A cat" /></p>';
  var img = '<img src="' + png + '" alt="Figure 1" loading="lazy"/>';
  var pictures = {};
  pictures[png] = { svg: svg, dark: null };
  assert.equal(pageHtml.sanitise(html, srcs, pictures),
    '<p><picture class="wo-drawing"><source type="image/svg+xml" srcset="' + svg + '"/>' + img + '</picture></p><p><img src="' + other + '" alt="A cat"/></p>');
  pictures[png].dark = dark;
  assert.match(pageHtml.sanitise(html, srcs, pictures), new RegExp('wo-drawing-light"><source type="image/svg\\+xml" srcset="' + svg + '"/>.*wo-drawing-dark"><source type="image/svg\\+xml" srcset="' + dark + '"/>'));
  assert.equal(pageHtml.sanitise(html, srcs).indexOf('<picture'), -1, 'none kept, none written');
});

test('security: Q6: an article can\'t write a picture, a source or an SVG of its own', function () {
  var srcs = { 'wo-img://d': '/@/images/' + 'f'.repeat(64) + '.png' };
  assert.equal(pageHtml.sanitise('<picture class="wo-drawing"><source type="image/svg+xml" srcset="https://e.x/a.svg"/><img src="wo-img://d"/></picture>', srcs, {}),
    '<img src="/@/images/' + 'f'.repeat(64) + '.png"/>');
  assert.equal(clean('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>x()</script><rect/></svg>'), 'x()');
  var pictures = { constructor: { svg: 'x' }, toString: { svg: 'y' } };
  assert.equal(pageHtml.sanitise('<img src="wo-img://d"/>', srcs, pictures), '<img src="/@/images/' + 'f'.repeat(64) + '.png"/>');
});

// Bounded work (docs/adr/0083): the reading is one pass whatever a body's shape, so one at the size limit is quick.
// What is measured is the processor's time, not the clock's: a busy machine keeps the reading waiting, and its clock
// runs on. One can slow the processor a little too, so a shape has five tries: one that isn't read in one pass is
// slow at each of them.
var LIMIT = 1000000;

function filled(piece) {
  return piece.repeat(Math.floor(LIMIT / piece.length));
}

/** The processor's time, in ms, a body takes to be read: the first try under the limit, or the least of five (one, when it is far past it). */
function quickest(body) {
  var least = Infinity;
  for (var tries = 0; tries < 5 && least >= 900 && !(tries && least > 9000); tries += 1) {
    var before = process.cpuUsage();
    clean(body);
    var spent = process.cpuUsage(before);
    least = Math.min(least, (spent.user + spent.system) / 1000);
  }
  return least;
}

test('a body at the size limit is read well under a second, whatever its shape', function () {
  var half = LIMIT / 10;
  var shapes = {
    'closing tags with nothing of theirs open': '<p>'.repeat(half) + '</h1>'.repeat(half),
    'elements opened and never closed': filled('<div>'),
    'closing tags alone': filled('</em>'),
    'pairs across one another': filled('<em><p></em></p>'),
    'attributes': '<span' + ' class="a"'.repeat(LIMIT / 10 - 1) + '>',
    'quotes in and out of tags': filled('<a b="\' c=\'<i d="'),
    'spaces in a tag': '<p' + ' '.repeat(LIMIT - 2),
    'stray signs': filled('<&>')
  };
  Object.keys(shapes).forEach(function (name) {
    var ms = quickest(shapes[name]);
    assert.ok(ms < 900, name + ' took ' + ms + ' ms of the processor, at its quickest');
  });
});

test('elements nest five hundred deep at most: past that a tag is left out, its text and its closing tag\'s place kept', function () {
  var deep = '<div>'.repeat(499) + '<p>in</p>' + '<p><em><s>on</s></em>ly</p>' + '</div>'.repeat(499);
  assert.equal(clean(deep), '<div>'.repeat(499) + '<p>in</p><p>only</p>' + '</div>'.repeat(499));
  assert.equal(clean('<div>'.repeat(5000) + 'x').match(/<div>/g).length, 500);
  assert.equal(clean('<div>'.repeat(5000) + 'x' + '</div>'.repeat(5000) + '<p>after</p>'), '<div>'.repeat(500) + 'x' + '</div>'.repeat(500) + '<p>after</p>');
});
