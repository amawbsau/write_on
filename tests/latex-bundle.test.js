'use strict';

// Images in the LaTeX exports, and the hosted app's PDF (writing help 14d, issue #22): which of a
// draft's images go into the zip and under what names, the zip's entries, base64 both ways, and
// the page's side of POST /api/pdf (what it sends, what a failure says).
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Bundle = require('../src/latex-bundle.js');

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
var JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
var GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

function draft(markdown, images) {
  var doc = Core.parseWorkingMarkdown(markdown, { title: 'Pictures' });
  doc.meta.images = images || {};
  return doc;
}

test('each image the draft shows goes into images/, named from its file name, in the order it appears', function () {
  var doc = draft('# Pictures\n\n![Second](wo-img://b) and ![First](wo-img://a)\n', {
    a: { id: 'a', filename: 'Harbour at dusk.final.PNG', dataUri: PNG },
    b: { id: 'b', filename: 'map.jpeg', dataUri: JPEG }
  });
  var found = Bundle.collect(doc, Core);
  assert.deepEqual(found.files.map(function (f) { return f.name; }), ['images/map.jpg', 'images/Harbour-at-dusk-final.png']);
  assert.deepEqual(found.paths, { 'wo-img://b': 'images/map.jpg', 'wo-img://a': 'images/Harbour-at-dusk-final.png' });
  assert.equal(found.files[1].data[0], 0x89, 'the PNG is decoded from its data URL');
  assert.equal(found.files[1].data[1], 0x50);
  assert.equal(found.files[0].data[0], 0xff, 'and the JPEG');
});

test('names that clash get a number, a name with nothing usable gets image-n, and an image used twice goes once', function () {
  var doc = draft('![x](wo-img://a) ![y](wo-img://b) ![z](wo-img://c) ![x again](wo-img://a)\n', {
    a: { id: 'a', filename: 'chart.png', dataUri: PNG },
    b: { id: 'b', filename: 'chart.png', dataUri: PNG },
    c: { id: 'c', filename: '★★.png', dataUri: PNG }
  });
  var names = Bundle.collect(doc, Core).files.map(function (f) { return f.name; });
  assert.deepEqual(names, ['images/chart.png', 'images/chart-2.png', 'images/image-3.png']);
});

test('an image without a file name, or pasted as a data URL in the text, is named by its place', function () {
  var doc = draft('![a](wo-img://a) ![b](' + PNG + ')\n', { a: { id: 'a', dataUri: JPEG } });
  var found = Bundle.collect(doc, Core);
  assert.deepEqual(found.files.map(function (f) { return f.name; }), ['images/image-1.jpg', 'images/image-2.png']);
  assert.equal(found.paths[PNG], 'images/image-2.png');
});

test('images pdfTeX cannot read (GIF, a web address, a missing one) stay out and keep their placeholder', function () {
  var doc = draft('![g](wo-img://g) ![w](https://example.com/x.png) ![m](wo-img://missing)\n', { g: { id: 'g', filename: 'g.gif', dataUri: GIF } });
  assert.deepEqual(Bundle.collect(doc, Core), { files: [], paths: {} });
});

test('images kept in the draft but no longer in its text stay out', function () {
  var doc = draft('Words only.\n', { a: { id: 'a', filename: 'chart.png', dataUri: PNG } });
  assert.deepEqual(Bundle.collect(doc, Core).files, []);
});

test('the image in a take that is not showing stays out; the one showing goes in', function () {
  var doc = draft('{![old](wo-img://a) || >![new](wo-img://b)}\n', {
    a: { id: 'a', filename: 'old.png', dataUri: PNG },
    b: { id: 'b', filename: 'new.png', dataUri: PNG }
  });
  assert.deepEqual(Bundle.collect(doc, Core).files.map(function (f) { return f.name; }), ['images/new.png']);
});

test('the zip holds the .tex at its top and the images after it', function () {
  var entries = Bundle.entries('pictures.tex', '\\documentclass{article}', [{ name: 'images/a.png', data: new Uint8Array([1]) }]);
  assert.deepEqual(entries.map(function (e) { return e.name; }), ['pictures.tex', 'images/a.png']);
  assert.equal(entries[0].data, '\\documentclass{article}');
});

test('base64 goes both ways, whatever the length', function () {
  ['', 'a', 'ab', 'abc', 'abcd', 'Write_On é'].forEach(function (s) {
    var bytes = Uint8Array.from(Buffer.from(s, 'utf8'));
    var b64 = Bundle.toBase64(bytes);
    assert.equal(b64, Buffer.from(s, 'utf8').toString('base64'));
    assert.deepEqual(Array.from(Bundle.fromBase64(b64)), Array.from(bytes));
  });
  assert.deepEqual(Array.from(Bundle.fromBase64('YW Jj\nZA==')), [97, 98, 99, 100], 'spaces and line breaks are ignored');
});

test('the PDF request sends the LaTeX alone, or the zip in base64 when there are images', function () {
  assert.deepEqual(Bundle.pdfBody({ tex: 'x' }), { tex: 'x' });
  assert.deepEqual(Bundle.pdfBody({ tex: 'x', zip: new Uint8Array([104, 105]) }), { zip: 'aGk=' });
});

function answer(status, body, type) {
  return {
    status: status,
    headers: { get: function () { return type || 'application/json'; } },
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); },
    arrayBuffer: function () { return Promise.resolve(Uint8Array.from(Buffer.from(String(body))).buffer); }
  };
}

test('asking for the PDF posts to /api/pdf with the CSRF header and gives back its bytes', async function () {
  var seen = null;
  var fetchImpl = function (route, init) { seen = { route: route, init: init }; return Promise.resolve(answer(200, '%PDF-1.5', 'application/pdf')); };
  var got = await Bundle.requestPdf(fetchImpl, { tex: 'x' });
  assert.equal(seen.route, '/api/pdf');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers['X-Write-On'], '1');
  assert.equal(seen.init.headers['Content-Type'], 'application/json');
  assert.equal(seen.init.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(seen.init.body), { tex: 'x' });
  assert.equal(got.ok, true);
  assert.equal(Buffer.from(got.pdf).toString(), '%PDF-1.5');
});

test('a failed compile says where LaTeX stopped; other failures say what happened in words', async function () {
  function failing(status, body) {
    return Bundle.requestPdf(function () { return Promise.resolve(answer(status, body)); }, { tex: 'x' });
  }
  var latex = await failing(422, { error: 'latex_failed', lines: [{ line: 12, message: 'Undefined control sequence.' }, { line: null, message: 'Later' }] });
  assert.deepEqual(latex, { ok: false, status: 422, message: 'LaTeX stopped at line 12: Undefined control sequence.' });
  var noLine = await failing(422, { error: 'latex_failed', lines: [{ line: null, message: 'No pages of output.' }] });
  assert.equal(noLine.message, 'LaTeX stopped: No pages of output.');
  assert.equal((await failing(422, { error: 'latex_failed' })).message, 'LaTeX stopped: the PDF could not be made.');
  assert.equal((await failing(401, { error: 'not_signed_in' })).message, 'Sign in again to make a PDF.');
  assert.equal((await failing(429, { error: 'too_many_requests' })).message, 'Too many PDFs in a minute. Wait a moment and try again.');
  assert.equal((await failing(503, { error: 'busy' })).message, 'The PDF maker is busy. Try again in a few seconds.');
  assert.equal((await failing(504, { error: 'compile_timeout' })).message, 'The PDF took too long to make (over 30 seconds).');
  assert.equal((await failing(413, { error: 'too_large' })).message, 'The draft and its images are too large for a PDF.');
  assert.equal((await failing(422, { error: 'pdf_too_large' })).message, 'The PDF would be too large.');
  assert.equal((await failing(400, { error: 'bad_zip', reason: 'the zip holds no .tex file at its top level' })).message, 'The export could not be read: the zip holds no .tex file at its top level.');
  assert.equal((await failing(400, { error: 'bad_tex' })).message, 'The export could not be read.');
  assert.equal((await failing(503, { error: 'pdf_unavailable' })).message, 'PDF isn’t available on this server just now.');
  assert.equal((await failing(500, 'not json')).message, 'The PDF could not be made (500). Try again.');
  var offline = await Bundle.requestPdf(function () { return Promise.reject(new Error('offline')); }, { tex: 'x' });
  assert.deepEqual(offline, { ok: false, status: 0, message: 'Write_On’s server can’t be reached. Check the connection and try again.' });
});

test('PDF is offered only when the server says a compile worker answers', async function () {
  var api = function (json) { return { get: function (route) { assert.equal(route, '/api/pdf'); return Promise.resolve(json); } }; };
  assert.equal(await Bundle.pdfAvailable(api({ status: 200, json: { available: true } })), true);
  assert.equal(await Bundle.pdfAvailable(api({ status: 200, json: { available: false } })), false);
  assert.equal(await Bundle.pdfAvailable(api({ status: 404, json: null })), false);
  assert.equal(await Bundle.pdfAvailable(api({ status: 0, json: null })), false);
});

test('the PDF file is named like the export', function () {
  assert.equal(Bundle.pdfName('pictures.tex', 'article'), 'pictures.pdf');
  assert.equal(Bundle.pdfName('pictures.tex', 'book'), 'pictures-tufte-book.pdf');
  assert.equal(Bundle.pdfName('pictures.tex', 'handout'), 'pictures-tufte-handout.pdf');
});

/* The LaTeX that points at them ---------------------------------------------------------------- */

var Notes = require('../src/notes.js');
var GRAPHIC = '\\includegraphics[width=\\linewidth,height=0.75\\textheight,keepaspectratio]{images/chart.png}';

test('an image with a file in the zip becomes \\includegraphics; one without keeps its placeholder', function () {
  var paths = { 'wo-img://a': 'images/chart.png' };
  assert.equal(Core.formatLatexRuns('See ![Chart](wo-img://a).', paths), 'See ' + GRAPHIC + '.');
  assert.equal(Core.formatLatexRuns('See ![Other](wo-img://b).', paths), 'See \\emph{[Image: Other]}.');
  assert.equal(Core.formatLatexRuns('See ![Chart](wo-img://a).'), 'See \\emph{[Image: Chart]}.', 'without paths, as before');
});

test('the article, the Tufte book and the handout load graphicx and point at images/ when given paths', function () {
  var doc = draft('# Pictures\n\n![Chart](wo-img://a) with words^[and a note].\n', { a: { id: 'a', filename: 'chart.png', dataUri: PNG } });
  var paths = Bundle.collect(doc, Core).paths;
  var article = Core.exportLatex(doc, { images: paths });
  assert.match(article, /\\usepackage\{graphicx\}/);
  assert.ok(article.indexOf(GRAPHIC + ' with words\\footnote{and a note}.') !== -1, article);
  ['book', 'handout'].forEach(function (kind) {
    var tex = Notes.tufteLatex(doc, Core, kind, { images: paths });
    assert.match(tex, /\\usepackage\{graphicx\}/, kind);
    assert.ok(tex.indexOf(GRAPHIC + ' with words\\sidenote{and a note}.') !== -1, tex);
  });
});

test('without images the LaTeX is exactly as before: no graphicx', function () {
  var doc = draft('# Pictures\n\nWords.\n');
  assert.doesNotMatch(Core.exportLatex(doc, { images: {} }), /graphicx/);
  assert.equal(Core.exportLatex(doc, { images: {} }), Core.exportLatex(doc));
  assert.equal(Notes.tufteLatex(doc, Core, 'handout', { images: {} }), Notes.tufteLatex(doc, Core, 'handout'));
});
