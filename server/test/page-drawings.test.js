'use strict';

// A published page's drawings as SVG (stream #259, Q6; docs/adr/0077). A drawing goes as its PNG, as before, and
// beside it as the SVG the page shows, so it can follow the reader's light or dark. The SVG is markup from outside:
// it is kept only if every element, attribute and value in it is one drafti.ng's own export writes, and it can name
// nothing outside itself. The "security:" tests feed it what must never be kept.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var drawings = require('../lib/page-drawings.js');

var NS = 'http://www.w3.org/2000/svg';
var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
var PLAIN = '<svg version="1.1" xmlns="' + NS + '" viewBox="0 0 20 10" width="40" height="20"><defs><style class="style-fonts">\n' +
  '@font-face { font-family: Virgil; src: url(data:font/woff2;base64,d09GMgAB); unicode-range: U+20-7e,U+a0; }</style></defs>' +
  '<g stroke-linecap="round" transform="translate(1 1) rotate(0 5 3)"><path d="M0 0 L10 0" stroke="#1e1e1e" stroke-width="4" fill="none"/></g>' +
  '<text x="1" y="9" font-family="Virgil, Segoe UI Emoji" font-size="20px" fill="#1e1e1e" text-anchor="start" style="white-space: pre;" direction="ltr" dominant-baseline="alphabetic">Tom &amp; Jerry &lt;3 &#169;</text></svg>';
// The fixture as the app sends it: no scene, no comment (src/drawings.js, pageSvg).
var REAL = fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'fixtures', 'drawing-as-main.svg'), 'utf8')
  .replace(/<metadata>[^]*?<\/metadata>/, '').replace(/<!--[^]*?-->/g, '');

function uri(svg) {
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

function svgWith(inside, attrs) {
  return '<svg xmlns="' + NS + '" viewBox="0 0 10 10" width="10" height="10"' + (attrs || '') + '>' + inside + '</svg>';
}

test('what the canvas writes is safe: shapes, text, fonts held inside, a picture held inside, a mask, a clip and a link', function () {
  assert.equal(drawings.safe(PLAIN), true);
  assert.equal(drawings.safe(REAL), true, 'the fixture main stored');
  assert.equal(drawings.safe(REAL.replace('<use href="#image-f1"', '<use href="#image-f1" filter="invert(100%) hue-rotate(180deg) saturate(1.25)"')), true, 'its picture turned back for a dark page');
  assert.equal(drawings.safe(svgWith('<defs><symbol id="image-a"><image href="' + PNG + '" preserveAspectRatio="none" width="100%" height="100%"/></symbol></defs>' +
    '<mask id="mask-x"><rect x="0" y="0" fill="#fff" width="10" height="10"></rect></mask><clipPath id="c1"><rect width="4" height="4" rx="1" ry="1"/></clipPath>' +
    '<g mask="url(#mask-x)" clip-path="url(#c1)" fill-opacity="0.5" stroke-dasharray="8 10" opacity="1"><use href="#image-a" width="6" height="6"/></g>' +
    '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer"><rect x="0" y="0" width="2" height="2" fill="rgba(0, 0, 0, 0.5)"/></a>')), true);
});

test('security: an SVG that is not one, or is not whole, is not kept', function () {
  ['', 'hello', '<html><body>x</body></html>', '<svg><rect/></svg>', svgWith('').replace(NS, 'http://www.w3.org/1999/xhtml'),
    '<?xml version="1.0"?>' + svgWith(''), svgWith('') + '<svg xmlns="' + NS + '"/>', 'x' + svgWith(''), svgWith('<g>'), svgWith('</g>'), svgWith('<g></rect>'),
    svgWith('<rect x=1/>'), svgWith('<rect x=\'1\'/>'), svgWith('<rect x="1" x="2"/>'), svgWith('<rect'), svgWith('a < b'), '\u0089PNG\r\n\u001a\n'
  ].forEach(function (text) { assert.equal(drawings.safe(text), false, text.slice(0, 80)); });
  assert.equal(drawings.safe(7), false);
});

test('security: nothing that runs: script, event attributes, foreignObject, animation, anything unknown', function () {
  ['<script>alert(1)</script>', '<script href="data:text/javascript,alert(1)"/>', '<rect onload="alert(1)" width="1" height="1"/>',
    '<g onclick="alert(1)"/>', '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>', '<iframe src="https://example.com"/>',
    '<animate attributeName="href" to="javascript:alert(1)"/>', '<set attributeName="fill" to="red"/>', '<handler/>', '<svg/>'.replace('svg', 'svg:script'),
    '<a href="javascript:alert(1)"><rect/></a>', '<a href="&#106;avascript:alert(1)"><rect/></a>', '<a href=" javascript:alert(1)"><rect/></a>', '<a href="data:text/html,x"><rect/></a>',
    '<rect data-x="1"/>', '<rect xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#a"/>'
  ].forEach(function (inside) { assert.equal(drawings.safe(svgWith(inside)), false, inside); });
  assert.equal(drawings.safe(svgWith('', ' onload="alert(1)"')), false);
});

test('security: nothing from elsewhere: an image, a font, a use, a style or a paint that names an address', function () {
  ['<image href="https://example.com/a.png"/>', '<image href="//example.com/a.png"/>', '<image href="/@/images/x.png"/>', '<image href="data:image/svg+xml;base64,PHN2Zy8+"/>',
    '<image href="data:text/html;base64,PGI+"/>', ('<image href="' + PNG + '"/>').replace('base64,', 'base64,!'),
    '<use href="https://example.com/a.svg#x"/>', '<use href="other.svg#x"/>', '<use href="' + PNG + '"/>', '<rect href="#a"/>',
    '<rect fill="url(https://example.com/p.svg#a)"/>', '<rect fill="URL(https://example.com/p)"/>', '<rect filter="url(&#104;ttps://example.com/f.svg#a)"/>',
    '<rect style="background:url(https://example.com/a.png)"/>', '<rect style="background:\\75rl(https://example.com/a.png)"/>',
    '<rect style="background:image-set(&quot;https://example.com/a.png&quot; 1x)"/>', '<rect style="@import &quot;https://example.com/a.css&quot;"/>',
    '<rect mask="url( #a)" fill="u&#114;l(//example.com)"/>',
    '<style>@import url(https://example.com/a.css);</style>', '<style>@import "https://example.com/a.css";</style>',
    '<style>@font-face { font-family: X; src: url(https://example.com/x.woff2); }</style>', '<style>@font-face { font-family: X; src: url("//example.com/x.woff2"); }</style>',
    '<style>rect { background: image-set("https://example.com/a.png" 1x); }</style>', '<style>rect { fill: \\75rl(https://example.com/a) }</style>',
    '<style>@font-face { src: url(data:font/woff2;base64,AAAA) } &#64;import "x";</style>', '<style><script>alert(1)</script></style>', '<style>@media screen { rect { fill: red } }</style>'
  ].forEach(function (inside) { assert.equal(drawings.safe(svgWith(inside)), false, inside); });
});

test('security: no entities but XML\'s own, no doctype, no comment, no scene, no instruction, no CDATA', function () {
  ['<!DOCTYPE svg [<!ENTITY x "y">]>' + svgWith('<text>&x;</text>'), svgWith('<text>&x;</text>'), svgWith('<text>&nbsp;</text>'), svgWith('<text>a & b</text>'),
    svgWith('<text fill="&x;">a</text>'), svgWith('<!-- a comment -->'), svgWith('<metadata><!-- payload-type:application/vnd.excalidraw+json --></metadata>'),
    svgWith('<metadata>x</metadata>'), svgWith('<?xml-stylesheet href="https://example.com/a.css"?>'), svgWith('<![CDATA[<script>alert(1)</script>]]>')
  ].forEach(function (text) { assert.equal(drawings.safe(text), false, text.slice(0, 80)); });
});

test('a publish\'s drawings: each safe SVG named by its hash as an image is, the dark one too when sent', function () {
  var dark = REAL.replace('<use href="#image-f1"', '<use href="#image-f1" filter="invert(100%) hue-rotate(180deg) saturate(1.25)"');
  var got = drawings.drawingsOf({ d1: { svg: uri(PLAIN) }, d2: { svg: uri(REAL), dark: uri(dark) } });
  var hash = crypto.createHash('sha256').update(Buffer.from(PLAIN)).digest('hex');
  assert.deepEqual(got.map(function (d) { return [d.ref, d.svg.path, d.svg.type, Boolean(d.dark)]; }), [
    ['wo-img://d1', '/@/images/' + hash + '.svg', 'image/svg+xml', false], ['wo-img://d2', got[1].svg.path, 'image/svg+xml', true]
  ]);
  assert.deepEqual(got[0].svg.data, Buffer.from(PLAIN));
  assert.match(got[1].dark.path, /^\/@\/images\/[0-9a-f]{64}\.svg$/);
  assert.notEqual(got[1].dark.path, got[1].svg.path);
  assert.equal(drawings.bytesOf(got), Buffer.byteLength(PLAIN) + Buffer.byteLength(REAL) + Buffer.byteLength(dark));
  assert.deepEqual(drawings.drawingsOf(undefined), []);
  assert.deepEqual(drawings.drawingsOf({}), []);
});

test('security: a drawing that is not safe is left out, so its page carries its PNG alone; a dark one alone is left out', function () {
  var hostile = svgWith('<script>alert(1)</script>');
  assert.deepEqual(drawings.drawingsOf({ d1: { svg: uri(hostile) } }), []);
  assert.deepEqual(drawings.drawingsOf({ d1: { svg: uri(hostile), dark: uri(PLAIN) } }), [], 'no dark picture without the light one');
  var got = drawings.drawingsOf({ d1: { svg: uri(PLAIN), dark: uri(hostile) } });
  assert.equal(got.length, 1);
  assert.equal(got[0].dark, null);
  assert.deepEqual(drawings.drawingsOf({ d1: { svg: 'data:image/svg+xml;base64,' + Buffer.from([0xff, 0xfe, 0x3c]).toString('base64') } }), [], 'not text');
});

test('security: the field is refused whole when it is not drawings under plain ids, or holds too much', function () {
  [[], 'x', 7, null, { d1: uri(PLAIN) }, { d1: null }, { d1: {} }, { d1: { svg: 7 } }, { d1: { svg: 'https://example.com/a.svg' } },
    { d1: { svg: 'data:image/png;base64,' + Buffer.from(PLAIN).toString('base64') } }, { d1: { svg: uri(PLAIN) + '!' } },
    { d1: { svg: uri(PLAIN), dark: 7 } }, { d1: { svg: uri(PLAIN), more: 1 } }, { '../x': { svg: uri(PLAIN) } }, { ['x'.repeat(101)]: { svg: uri(PLAIN) } }
  ].forEach(function (sent) {
    assert.throws(function () { drawings.drawingsOf(sent); }, { status: 400, code: 'bad_image' }, JSON.stringify(sent).slice(0, 60));
  });
  var big = svgWith('<text>' + 'x'.repeat(drawings.SVG_MAX) + '</text>');
  assert.throws(function () { drawings.drawingsOf({ d1: { svg: uri(big) } }); }, { status: 413, code: 'image_too_large' });
  var many = {};
  for (var i = 0; i < 41; i += 1) many['d' + i] = { svg: uri(PLAIN) };
  assert.throws(function () { drawings.drawingsOf(many); }, { status: 413, code: 'images_too_large' });
});

test('security: a long hostile value is read in one pass', function () {
  var long = 'a'.repeat(2 * 1024 * 1024);
  var started = Date.now();
  assert.equal(drawings.safe(svgWith('<path d="' + long + '"/>')), true);
  assert.equal(drawings.safe(svgWith('<path d="' + long + '("/>')), false);
  assert.equal(drawings.safe(svgWith('<style>' + long + '</style>')), false);
  assert.equal(drawings.safe(svgWith('<text>' + '&'.repeat(100000) + '</text>')), false);
  assert.equal(drawings.safe(svgWith('<g' + ' '.repeat(200000) + 'x')), false);
  assert.ok(Date.now() - started < 2000, 'in ' + (Date.now() - started) + ' ms');
});
