'use strict';

// The rules of a figure drawn in a piece (docs/adr/0044, stream #259 slice G2): which stored
// image is a drawing, how large one may be, what it is called, where the canvas is asked for,
// and the copy of a draft an export that takes no SVG is given.
var test = require('node:test');
var assert = require('node:assert/strict');

require('../src/bytes.js');
var Drawings = require('../src/drawings.js');

var SCENE = '<!-- payload-type:application/vnd.excalidraw+json --><!-- payload-start -->abc<!-- payload-end -->';
var DRAWN = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30">' + SCENE + '<text>café</text></svg>';
var PLAIN = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><circle r="4"/></svg>';
var PNG = 'data:image/png;base64,iVBORw0KGgo=';

function draft(images) {
  return { id: 'd1', title: 'How takes work', blocks: [], meta: { images: images, tone: 'plain' } };
}

test('a drawing is an SVG that carries a scene, as text or as a stored image', function () {
  assert.equal(Drawings.isDrawingSvg(DRAWN), true);
  assert.equal(Drawings.isDrawingSvg(PLAIN), false);
  assert.equal(Drawings.isDrawingSvg(null), false);

  var uri = Drawings.dataUri(DRAWN);
  assert.match(uri, /^data:image\/svg\+xml;base64,/);
  assert.equal(Drawings.svgOf(uri), DRAWN, 'the words in it survive, accents and all');
  assert.equal(Drawings.svgOf(PNG), '', 'a photograph is not SVG');
  assert.equal(Drawings.svgOf('https://example.com/a.svg'), '');
  assert.equal(Drawings.svgOf(undefined), '');

  assert.equal(Drawings.isDrawing({ dataUri: uri }), true);
  assert.equal(Drawings.isDrawing({ dataUri: Drawings.dataUri(PLAIN) }), false, 'an SVG from elsewhere is a picture');
  assert.equal(Drawings.isDrawing({ dataUri: PNG }), false);
  assert.equal(Drawings.isDrawing(null), false);
});

test('a draft\'s drawings are found, numbered and named in the order they were made', function () {
  var doc = draft({
    'img-1': { id: 'img-1', filename: 'photo.png', dataUri: PNG },
    'img-2': { id: 'img-2', filename: 'drawing-1.svg', dataUri: Drawings.dataUri(DRAWN) },
    'img-3': { id: 'img-3', filename: 'drawing-4.svg', dataUri: Drawings.dataUri(DRAWN) }
  });
  assert.deepEqual(Drawings.idsIn(doc), ['img-2', 'img-3']);
  assert.deepEqual(Drawings.idsIn(null), []);
  assert.deepEqual(Drawings.idsIn({ meta: {} }), []);
  assert.equal(Drawings.fileName(doc), 'drawing-5.svg', 'one past the highest, so a name is never used twice');
  assert.equal(Drawings.fileName(draft({})), 'drawing-1.svg');
  assert.equal(Drawings.caption(doc), 'Figure 3');
  assert.equal(Drawings.caption(draft({})), 'Figure 1');
});

test('a drawing over 2 MiB is refused in words that say how large it is', function () {
  assert.equal(Drawings.MAX_BYTES, 2 * 1024 * 1024);
  assert.equal(Drawings.tooLarge(DRAWN), false);
  var big = DRAWN + new Array(Drawings.MAX_BYTES + 400000).join('x');
  assert.equal(Drawings.tooLarge(big), true);
  assert.equal(Drawings.sizeWords(big), 'This drawing is 2.4 MB, and a drawing can be up to 2 MB. Take a picture out of it or make it smaller, then choose Done; Cancel leaves the draft as it was.');
  assert.equal(Drawings.tooLarge('é'.repeat(Drawings.MAX_BYTES / 2 + 1)), true, 'it is the bytes that count');
});

test('the canvas is one script beside the page, in the page\'s theme, worded by the page', function () {
  assert.equal(Drawings.bundleUrl('file:///C:/apps/write_on.html'), 'file:///C:/apps/drawing/write-on-drawing.js');
  assert.equal(Drawings.bundleUrl('https://write.example/'), 'https://write.example/drawing/write-on-drawing.js');
  assert.equal(Drawings.theme('dark'), 'dark');
  assert.equal(Drawings.theme('light'), 'light');
  assert.equal(Drawings.theme(undefined), 'light');
  assert.equal(Drawings.placeTitle('How takes work', false), 'Drawing · a new figure in “How takes work”');
  assert.equal(Drawings.placeTitle('How takes work', true), 'Drawing · a figure in “How takes work”');
  assert.equal(Drawings.placeTitle('', true), 'Drawing · a figure in “Untitled”');
  assert.deepEqual(Drawings.labels(), { done: 'Done', cancel: 'Cancel', name: 'Drawing', canvas: 'Drawing canvas' });
  assert.match(Drawings.WHERE, /desktop app, the hosted app and the iPad home-screen app/);
});

test('exports that take no SVG are told so, and given a copy of the draft with each drawing as its PNG', function () {
  ['export-docx', 'export-tex', 'export-tufte-book', 'export-tufte-handout', 'page', 'ghost', 'linkedin'].forEach(function (id) {
    assert.equal(Drawings.needsPng(id), true, id);
  });
  ['export-html', 'export-clean-md', 'export-critic-md'].forEach(function (id) {
    assert.equal(Drawings.needsPng(id), false, id);
  });

  var doc = draft({
    'img-1': { id: 'img-1', filename: 'photo.png', dataUri: PNG, alt: 'A photo' },
    'img-2': { id: 'img-2', filename: 'drawing-1.svg', dataUri: Drawings.dataUri(DRAWN), alt: 'Figure 1', cardWidth: 'wide' }
  });
  var out = Drawings.withPngs(doc, { 'img-2': 'data:image/png;base64,AAAA' });
  assert.notEqual(out, doc);
  assert.deepEqual(out.meta.images['img-2'], { id: 'img-2', filename: 'drawing-1.png', dataUri: 'data:image/png;base64,AAAA', alt: 'Figure 1', cardWidth: 'wide' });
  assert.equal(out.meta.images['img-1'], doc.meta.images['img-1']);
  assert.equal(out.meta.tone, 'plain');
  assert.equal(out.title, 'How takes work');
  assert.equal(Drawings.svgOf(doc.meta.images['img-2'].dataUri), DRAWN, 'the draft itself keeps its SVG');
  assert.equal(Drawings.pngName('sketch'), 'sketch.png');
  assert.equal(Drawings.pngName(''), 'drawing.png');
});

test('a PNG drawn from an SVG is twice its size, and never wider or taller than 4096 px', function () {
  assert.deepEqual(Drawings.rasterSize(300, 200), { width: 600, height: 400 });
  assert.deepEqual(Drawings.rasterSize(4096, 1024), { width: 4096, height: 1024 });
  assert.deepEqual(Drawings.rasterSize(1000, 4000), { width: 1024, height: 4096 });
  assert.deepEqual(Drawings.rasterSize(0, 0), { width: 2, height: 2 });
});

/* On the theme's paper (docs/adr/0071, slice G5) ------------------------------------------------ */

// As Excalidraw 0.18.1 writes a drawing: the picture's symbol in defs, then the canvas's
// background as one rectangle, then the shapes.
function drawn(ground, extra) {
  return '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 170" width="260" height="170"><!-- svg-source:excalidraw -->' +
    '<metadata>' + SCENE + '</metadata><defs><symbol id="image-f1"><image href="data:image/png;base64,iVBORw0KGgo=" width="100%" height="100%"/></symbol>' +
    '<symbol id="image-f2"><image href="data:image/svg+xml;base64,PHN2Zy8+" width="100%" height="100%"/></symbol><style class="style-fonts"></style></defs>' +
    ground + '<g><rect x="0" y="0" width="10" height="10" fill="#ffffff"/></g>' +
    '<g><use href="#image-f1" width="60" height="60" opacity="1"/></g><g><use href="#image-f2" width="60" height="60" opacity="1"/></g>' + (extra || '') + '</svg>';
}

function ground(fill) {
  return '<rect x="0" y="0" width="260" height="170" fill="' + fill + '"/>';
}

test('a drawing is on the paper unless its canvas was given a colour: white, none and transparent are the canvas as it comes', function () {
  ['#ffffff', '#FFF', 'white', 'transparent'].forEach(function (fill) {
    assert.equal(Drawings.ground(drawn(ground(fill))), 'paper', fill);
  });
  assert.equal(Drawings.ground(drawn('')), 'paper', 'no background at all');
  assert.equal(Drawings.ground(drawn(ground('#ffec99'))), 'own');
  assert.equal(Drawings.ground(drawn(ground('#ffffffaa'))), 'own', 'a white that lets the page through was chosen');
});

test('shown on a light page, a drawing on the paper loses its background and nothing else; one with a colour is as stored', function () {
  var shown = Drawings.shownSvg(drawn(ground('#ffffff')), false);
  assert.equal(shown, drawn(''), 'only the canvas\'s rectangle goes: a white shape of the writer\'s stays');
  assert.equal(Drawings.isDrawingSvg(shown), true);
  var own = drawn(ground('#ffec99'));
  assert.equal(Drawings.shownSvg(own, false), own);
  assert.equal(Drawings.shownSvg(PLAIN, false), PLAIN, 'an SVG from elsewhere is left alone');
});

test('shown on a dark page, a picture inside a drawing is turned back as Excalidraw\'s dark mode does, but not a picture that is an SVG', function () {
  var shown = Drawings.shownSvg(drawn(ground('#ffffff')), true);
  assert.match(shown, /<use href="#image-f1" filter="invert\(100%\) hue-rotate\(180deg\) saturate\(1\.25\)" width="60"/);
  assert.match(shown, /<use href="#image-f2" width="60"/, 'Excalidraw leaves an SVG picture to be inverted with the ink');
  assert.doesNotMatch(shown, /width="260" height="170" fill/, 'and the background is gone');
  var own = Drawings.shownSvg(drawn(ground('#ffec99')), true);
  assert.match(own, /fill="#ffec99"/, 'a chosen colour stays in the picture, to be shown as the dark canvas shows it');
  assert.match(own, /<use href="#image-f1" filter=/);
});

test('the look of a stored image: null for a photo or an SVG from elsewhere; for a drawing its ground and the image to show', function () {
  assert.equal(Drawings.look({ dataUri: PNG }, false), null);
  assert.equal(Drawings.look({ dataUri: Drawings.dataUri(PLAIN) }, true), null);
  assert.equal(Drawings.look(null, false), null);
  var stored = { dataUri: Drawings.dataUri(drawn(ground('#ffffff'))) };
  var light = Drawings.look(stored, false);
  assert.equal(light.ground, 'paper');
  assert.equal(Drawings.svgOf(light.uri), drawn(''));
  assert.equal(stored.dataUri, Drawings.dataUri(drawn(ground('#ffffff'))), 'what is stored is untouched');
  var own = { dataUri: Drawings.dataUri(drawn(ground('#ffec99'))) };
  assert.deepEqual(Drawings.look(own, false), { ground: 'own', uri: own.dataUri });
  assert.equal(Drawings.look(own, true).ground, 'own');
  assert.notEqual(Drawings.look(own, true).uri, own.dataUri);
});

// Stream #259, slice Q6 (docs/adr/0077): what a published page is sent of a drawing, beside its PNG.
var FIXTURE = require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures', 'drawing-as-main.svg'), 'utf8');
var pageDrawings = require('../server/lib/page-drawings.js');

test('Q6: for a page a drawing is the picture only: no scene, no comment, at its PNG\'s size, on the page\'s paper', function () {
  var sent = Drawings.pageSvg(FIXTURE, false);
  assert.doesNotMatch(sent, /metadata|payload|<!--|excalidraw/i, 'nothing of the scene, nor that there was one');
  assert.match(sent, /^<svg version="1\.1" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 260 170" width="520" height="340"><defs>/, 'as large as the PNG beside it, so either lays the page out the same');
  assert.doesNotMatch(sent, /<rect x="0" y="0" width="260" height="170" fill="#ffffff"\/>/, 'the canvas as it comes is the page\'s paper');
  assert.match(sent, /stroke="#e03131"/);
  assert.match(sent, /<use href="#image-f1" width="60"/, 'on a light page its picture is as it is');
  assert.equal(pageDrawings.safe(sent), true, 'and the server keeps it');
  assert.equal(Drawings.isDrawingSvg(FIXTURE), true, 'what is stored is untouched');
});

test('Q6: a colour the writer gave the canvas goes with it; a drawing 3000 px wide is sized as its PNG is', function () {
  var own = Drawings.pageSvg(FIXTURE.replace('height="170" fill="#ffffff"', 'height="170" fill="#ffec99"'), false);
  assert.match(own, /<rect x="0" y="0" width="260" height="170" fill="#ffec99"\/>/);
  var wide = Drawings.pageSvg('<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 1500" width="3000" height="1500"><!-- svg-source:excalidraw --><defs></defs></svg>', false);
  assert.match(wide, /viewBox="0 0 3000 1500" width="4096" height="2048">/);
  assert.equal(Drawings.pageSvg('<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>', false), '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>', 'one with no size is left as it is');
});

test('Q6: a drawing that holds a picture has a second SVG for a dark page, the picture turned back; one that holds none has one', function () {
  var stored = { dataUri: Drawings.dataUri(FIXTURE) };
  var both = Drawings.forPage(stored);
  assert.deepEqual(Object.keys(both), ['svg', 'dark']);
  assert.equal(Drawings.svgOf(both.svg), Drawings.pageSvg(FIXTURE, false));
  assert.match(Drawings.svgOf(both.dark), /<use href="#image-f1" filter="invert\(100%\) hue-rotate\(180deg\) saturate\(1\.25\)" width="60"/);
  assert.doesNotMatch(Drawings.svgOf(both.dark), /metadata|payload|<!--/);
  assert.equal(pageDrawings.safe(Drawings.svgOf(both.dark)), true);
  var none = FIXTURE.replace(/<use href="#image-f1"[^>]*\/>/, '');
  assert.deepEqual(Object.keys(Drawings.forPage({ dataUri: Drawings.dataUri(none) })), ['svg']);
  assert.equal(Drawings.forPage({ dataUri: PNG }), null);
  assert.equal(Drawings.forPage({ dataUri: Drawings.dataUri(PLAIN) }), null, 'an SVG from elsewhere is a picture, not a drawing');
});

test('Q6: a draft\'s drawings for its page, by their ids', function () {
  var doc = draft({ a: { dataUri: PNG }, d1: { dataUri: Drawings.dataUri(FIXTURE) }, s: { dataUri: Drawings.dataUri(PLAIN) } });
  assert.deepEqual(Object.keys(Drawings.pagePictures(doc)), ['d1']);
  assert.deepEqual(Drawings.pagePictures(draft({})), {});
});
