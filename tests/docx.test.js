'use strict';

// Stream #187, core-split: the Word (.docx) export is its own module, src/docx.js. These replace the
// omnibus export assertions with exact, hand-worked parts of the file; the file's validity as a whole
// is still checked in core.test.js and the export journeys.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Docx = require('../src/docx.js');

var PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

/** One stored entry of the zip, by name ('' when absent). */
function part(bytes, name) {
  var buf = Buffer.from(bytes);
  for (var i = 0; i + 30 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) !== 0x04034b50) continue;
    var size = buf.readUInt32LE(i + 18);
    var nameLen = buf.readUInt16LE(i + 26);
    var extraLen = buf.readUInt16LE(i + 28);
    if (buf.slice(i + 30, i + 30 + nameLen).toString() === name) {
      var from = i + 30 + nameLen + extraLen;
      return buf.slice(from, from + size).toString('latin1');
    }
  }
  return '';
}

function bodyOf(md, meta) {
  var doc = Core.parseWorkingMarkdown(md);
  if (meta) doc.meta = Object.assign(doc.meta || {}, meta);
  var xml = part(Docx.exportDocxBytes(doc), 'word/document.xml');
  return xml.slice(xml.indexOf('<w:body>') + 8, xml.indexOf('<w:sectPr>'));
}

function jpegHeader(width, height) {
  var b = Buffer.alloc(30);
  b[0] = 0xff; b[1] = 0xd8;
  b[2] = 0xff; b[3] = 0xe0; b[4] = 0; b[5] = 4; // a 4-byte APP0 segment first
  b[8] = 0xff; b[9] = 0xc0; b[10] = 0; b[11] = 11; b[12] = 8;
  b.writeUInt16BE(height, 13);
  b.writeUInt16BE(width, 15);
  return b;
}

test('a draft comes out as the six parts of a Word file, in order', function () {
  var bytes = Docx.exportDocxBytes(Core.parseWorkingMarkdown('# Hello\n\nWorld.'));
  var names = [];
  var buf = Buffer.from(bytes);
  for (var i = 0; i + 30 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) === 0x04034b50) names.push(buf.slice(i + 30, i + 30 + buf.readUInt16LE(i + 26)).toString());
  }
  assert.deepEqual(names, ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml', 'word/document.xml']);
});

test('a heading, a paragraph, a quote and a rule are each their own styled paragraph', function () {
  var body = bodyOf('# Hello\n\nWorld.\n\n> Said.\n\n---');
  assert.equal(body,
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">Hello</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr><w:r><w:t xml:space="preserve">World.</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr><w:r><w:t xml:space="preserve">Said.</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="8" w:color="D5CFC5"/></w:pBdr><w:spacing w:before="180" w:after="180"/></w:pPr></w:p>');
});

test('an empty draft is one empty Normal paragraph', function () {
  assert.equal(part(Docx.exportDocxBytes(Core.createDocument({ title: 'x', blocks: [] })), 'word/document.xml').indexOf('<w:body><w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr></w:p><w:sectPr>') > 0, true);
  assert.ok(part(Docx.exportDocxBytes(null), 'word/document.xml').length > 0, 'no draft at all still gives a file');
});

test('a code block keeps its lines with line breaks and escapes markup', function () {
  assert.equal(bodyOf('```\nx < 1;\ny();\n```'),
    '<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r><w:t xml:space="preserve">x &lt; 1;</w:t><w:br/><w:t xml:space="preserve">y();</w:t></w:r></w:p>');
});

test('a run is bold, italic, struck or code by its own properties, in that order', function () {
  var body = bodyOf('**a** *b* ~~c~~ `d`');
  assert.match(body, /<w:rPr><w:b\/><\/w:rPr><w:t xml:space="preserve">a<\/w:t>/);
  assert.match(body, /<w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">b<\/w:t>/);
  assert.match(body, /<w:rPr><w:strike\/><\/w:rPr><w:t xml:space="preserve">c<\/w:t>/);
  assert.match(body, /<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"\/><w:shd w:val="clear" w:color="auto" w:fill="F2EFE9"\/><\/w:rPr><w:t xml:space="preserve">d<\/w:t>/);
});

test('a hard break is a break run and a maths run is italic Cambria Math', function () {
  assert.match(bodyOf('one\\\ntwo'), /one<\/w:t><\/w:r><w:r><w:br\/><\/w:r><w:r><w:t xml:space="preserve">two/);
  assert.match(bodyOf('so $x^2$ here'), /<w:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"\/><w:i\/><\/w:rPr><w:t xml:space="preserve">x\^2<\/w:t><\/w:r>/);
});

test('a safe link is a hyperlink with its address in the relationships, an unsafe one is plain text', function () {
  var doc = Core.parseWorkingMarkdown('[Site](https://example.com/a?b=1&c=2) and [bad](javascript:alert(1))');
  var bytes = Docx.exportDocxBytes(doc);
  var body = part(bytes, 'word/document.xml');
  assert.match(body, /<w:hyperlink r:id="rIdLink1" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve">Site<\/w:t><\/w:r><\/w:hyperlink>/);
  assert.equal((body.match(/<w:hyperlink /g) || []).length, 1, 'only the safe link is a hyperlink');
  assert.ok(part(bytes, 'word/_rels/document.xml.rels').indexOf('Id="rIdLink1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/a?b=1&amp;c=2" TargetMode="External"') > 0);
});

test('each numbered list restarts from its own number, and a bullet list uses numbering 1', function () {
  var bytes = Docx.exportDocxBytes(Core.parseWorkingMarkdown('- a\n- b\n\nText.\n\n3. c\n4. d\n\nText.\n\n1. e'));
  var body = part(bytes, 'word/document.xml');
  assert.equal((body.match(/<w:numId w:val="1"\/>/g) || []).length, 2, 'two bullets');
  assert.equal((body.match(/<w:numId w:val="2"\/>/g) || []).length, 2, 'the list from 3 is numbering 2');
  assert.equal((body.match(/<w:numId w:val="3"\/>/g) || []).length, 1, 'the list from 1 is numbering 3');
  var numbering = part(bytes, 'word/numbering.xml');
  assert.match(numbering, /<w:num w:numId="2"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/>/);
  assert.match(numbering, /<w:num w:numId="3"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"\/>/);
  assert.match(numbering, /<w:lvl w:ilvl="2">.*<w:ind w:left="1260" w:hanging="270"\/>/, 'the third level is indented 540 + 2 x 360');
});

test('a draft with no numbered list still defines numbering 2, from 1', function () {
  assert.match(part(Docx.exportDocxBytes(Core.parseWorkingMarkdown('Plain.')), 'word/numbering.xml'), /<w:num w:numId="2"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"\/>/);
});

test('a PNG is embedded as media with its size from the file, 1 pixel = 9525 EMU, at least 1200000 wide', function () {
  var bytes = Docx.exportDocxBytes(Core.parseWorkingMarkdown('![A dot](' + PNG_1X1 + ')'));
  var body = part(bytes, 'word/document.xml');
  assert.match(body, /<wp:extent cx="1200000" cy="1200000"\/>/, '1 x 1 pixel is widened to the minimum, square');
  assert.match(body, /descr="A dot"/);
  assert.match(body, /<a:blip r:embed="rId3"\/>/);
  assert.ok(part(bytes, 'word/media/image1.png').length > 0, 'the image file is in the zip');
  assert.ok(part(bytes, '[Content_Types].xml').indexOf('<Default Extension="png" ContentType="image/png"/>') > 0);
  assert.ok(part(bytes, 'word/_rels/document.xml.rels').indexOf('Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"') > 0);
});

test('a stored image (wo-img://) takes its data and file name from the draft', function () {
  var body = bodyOf('![](wo-img://one)', { images: { one: { dataUri: PNG_1X1, filename: 'dot.png' } } });
  assert.match(body, /<wp:docPr id="1" name="dot.png" descr="dot.png"\/>/);
});

test('an image that is not a PNG or JPEG is an italic placeholder, with its alt text when it has any', function () {
  assert.match(bodyOf('![Map](data:image/gif;base64,R0lGOA==)'), /<w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">\[Image: Map\]<\/w:t><\/w:r>/);
  assert.match(bodyOf('![](https://example.com/x.png)'), /<w:t xml:space="preserve">\[Image\]<\/w:t>/);
});

test('image sizes are read from the PNG and JPEG headers, and a default stands in when they cannot be', function () {
  var png = Buffer.alloc(24);
  png[0] = 0x89; png[1] = 0x50;
  png.writeUInt32BE(300, 16);
  png.writeUInt32BE(200, 20);
  assert.deepEqual(Docx.readImagePixelSize('image/png', png), { width: 300, height: 200 });
  assert.deepEqual(Docx.readImagePixelSize('image/jpeg', jpegHeader(800, 600)), { width: 800, height: 600 });
  var dflt = { width: 640, height: 420 };
  assert.deepEqual(Docx.readImagePixelSize('image/png', null), dflt, 'no bytes');
  assert.deepEqual(Docx.readImagePixelSize('image/png', Buffer.alloc(30)), dflt, 'not a PNG');
  assert.deepEqual(Docx.readImagePixelSize('image/png', Object.assign(Buffer.from(png), {}).fill(0, 16)), dflt, 'a PNG with no size');
  assert.deepEqual(Docx.readImagePixelSize('image/jpeg', Buffer.alloc(30)), dflt, 'not a JPEG');
  assert.deepEqual(Docx.readImagePixelSize('image/gif', Buffer.alloc(30)), dflt, 'another kind');
  var empty = jpegHeader(0, 0);
  assert.deepEqual(Docx.readImagePixelSize('image/jpeg', empty), dflt, 'a JPEG frame with no size');
  var noFrame = Buffer.from(jpegHeader(5, 5));
  noFrame[9] = 0xe1;
  noFrame[10] = 0; noFrame[11] = 1; // a segment shorter than its own length bytes
  assert.deepEqual(Docx.readImagePixelSize('image/jpeg', noFrame), dflt, 'a bad segment length');
  var skip = Buffer.from(jpegHeader(5, 5));
  skip[9] = 0xe1; skip[11] = 2;
  assert.deepEqual(Docx.readImagePixelSize('image/jpeg', skip), dflt, 'no frame header before the end');
});

test('a wide image is held to 5300000 EMU, keeping its proportions', function () {
  var jpeg = Buffer.concat([jpegHeader(1000, 500), Buffer.alloc(10)]);
  var uri = 'data:image/jpeg;base64,' + jpeg.toString('base64');
  var body = bodyOf('![wide](' + uri + ')');
  assert.match(body, /<wp:extent cx="5300000" cy="2650000"\/>/);
});

test('escapeXml escapes the five XML characters and nothing else, and null is empty', function () {
  assert.equal(Docx.escapeXml('<a href="x">Tom & \'Jo\'</a>'), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &apos;Jo&apos;&lt;/a&gt;');
  assert.equal(Docx.escapeXml(null), '');
});

test('notes add a footnotes part, its relationship and its content type, and only then', function () {
  var plain = Docx.exportDocxBytes(Core.parseWorkingMarkdown('Words.'));
  assert.equal(part(plain, 'word/footnotes.xml'), '');
  var noted = Docx.exportDocxBytes(Core.parseWorkingMarkdown('Words^[A note.] here.'));
  assert.match(part(noted, 'word/footnotes.xml'), /A note\./);
  assert.match(part(noted, 'word/_rels/document.xml.rels'), /relationships\/footnotes" Target="footnotes.xml"/);
  assert.match(part(noted, '[Content_Types].xml'), /wordprocessingml\.footnotes\+xml/);
});

test('Core.exportDocxBytes still answers for app.js, with the same bytes', function () {
  var doc = Core.parseWorkingMarkdown('# Same\n\nBytes **here**.');
  assert.deepEqual(Buffer.from(Core.exportDocxBytes(doc)), Buffer.from(Docx.exportDocxBytes(doc)));
});
