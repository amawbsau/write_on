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
