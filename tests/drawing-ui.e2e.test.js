'use strict';

// The drawing place (docs/adr/0048, stream #259 slice G2) in jsdom, with a canvas that stands in
// for the drawing bundle: Tools › Insert › Drawing… asks for the one script beside the page, the
// draft steps aside, Done puts the figure in the text as an image that carries its scene, "Edit
// drawing" opens it again, Cancel leaves the draft as it was, and a copy of the app without the
// bundle says where drawings are made. Word takes the figure as a PNG. The real canvas, layout
// and focus are checked in Chromium and Electron (tests/drawing-place.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Drawings = require('../src/drawings.js');
var byId = appDom.byId;
var shown = appDom.shown;

var MARK = '<!-- payload-type:application/vnd.excalidraw+json --><!-- payload-start -->e30=<!-- payload-end -->';
var PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
var PIECE = '# How takes work\n\nA take is a second way of saying the same thing.\n\nNothing is lost on the way.\n';

function svg(words) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">' + MARK + '<text>' + words + '</text></svg>';
}

/** A value from the page's window as this one's, so it can be compared whole. */
function here(value) {
  return JSON.parse(JSON.stringify(value));
}

function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

/** A canvas that stands in for the bundle's bridge: it records each open and is finished by the test. */
function fakeCanvas(win) {
  var canvas = { opens: [], pngs: [] };
  canvas.open = function (options) {
    canvas.opens.push(options);
    options.host.innerHTML = '<div class="wo-drawing"><div class="wo-drawing__bar"><button type="button" data-wo-drawing="cancel">Cancel</button>' +
      '<button type="button" data-wo-drawing="done">Done</button></div><div class="excalidraw" tabindex="0"></div></div>';
    return new Promise(function (resolve) {
      canvas.finish = function (result) { options.host.innerHTML = ''; resolve(result); };
      options.host.querySelector('[data-wo-drawing="cancel"]').addEventListener('click', function () { canvas.finish(null); });
    });
  };
  canvas.toPng = function (text, options) {
    canvas.pngs.push([text, options]);
    return Promise.resolve(new win.Blob([Buffer.from(PNG_1PX, 'base64')], { type: 'image/png' }));
  };
  return canvas;
}

async function open(options) {
  var ctx = appDom.open(Object.assign({
    beforeParse: function (win) {
      win.confirm = function () { return true; };
    }
  }, options));
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(PIECE, { title: 'How takes work' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await tick();
  ctx.canvas = fakeCanvas(ctx.win);
  return ctx;
}

function draft(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0];
}

function markdown(ctx) {
  return ctx.Core.serializeWorkingMarkdown(draft(ctx), { omitImagePayloads: true });
}

function bundleScript(ctx) {
  return ctx.doc.head.querySelector('script[src$="drawing/write-on-drawing.js"]');
}

/** The bundle arrives, as the script's load does in a browser. */
async function bundleLoads(ctx) {
  ctx.win.WriteOnDrawing = ctx.canvas;
  bundleScript(ctx).onload();
  await tick();
}

async function done(ctx, result) {
  ctx.canvas.finish(Object.assign({ width: 300, height: 200, shapes: 2 }, result));
  await tick();
}

/** A figure drawn and kept, from Tools › Insert › Drawing…; hands back its image id. */
async function drawFigure(ctx, words, whole) {
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  if (!ctx.win.WriteOnDrawing) await bundleLoads(ctx);
  await done(ctx, { svg: whole || svg(words) });
  return Object.keys(draft(ctx).meta.images).pop();
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.textContent; });
}

test('Tools › Insert › Drawing… opens the place on the one script beside the page; Done puts the figure in the text', async function () {
  var ctx = await open();
  var before = markdown(ctx);
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(bundleScript(ctx), null, 'the page asks for nothing until a drawing is opened');

  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), true);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), true, 'the draft steps aside');
  assert.equal(byId(ctx, 'drawingTitle').textContent, 'Drawing · a new figure in “How takes work”');
  assert.equal(byId(ctx, 'drawingNote').textContent, 'Opening the canvas…');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'drawingTitle'));
  assert.equal(bundleScript(ctx).src, 'http://localhost/drawing/write-on-drawing.js');
  byId(ctx, 'insertDrawingBtn').click();
  assert.equal(ctx.doc.head.querySelectorAll('script[src$="write-on-drawing.js"]').length, 1, 'asked for once');

  await bundleLoads(ctx);
  assert.equal(ctx.canvas.opens.length, 1);
  var asked = ctx.canvas.opens[0];
  assert.equal(asked.host, byId(ctx, 'drawingHost'));
  assert.equal(asked.svg, null);
  assert.equal(asked.theme, 'light');
  assert.deepEqual(here(asked.labels), { done: 'Done', cancel: 'Cancel', name: 'Drawing', canvas: 'Drawing canvas' });
  assert.equal(asked.confirmCancel(), true, 'a changed drawing is cancelled only after asking');
  assert.equal(byId(ctx, 'drawingNote').textContent, '');
  assert.equal(markdown(ctx), before, 'nothing is stored while drawing');

  await done(ctx, { svg: svg('first draft') });
  assert.deepEqual(here(toasts(ctx)), ['Drawing added'], 'said as what it is, not as an inline image');
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), false);
  var images = draft(ctx).meta.images;
  var id = Object.keys(images)[0];
  assert.equal(images[id].filename, 'drawing-1.svg');
  assert.equal(Drawings.svgOf(images[id].dataUri), svg('first draft'), 'one SVG that carries its scene, stored as an image');
  assert.match(markdown(ctx), new RegExp('!\\[Figure 1\\]\\(wo-img://' + id + '\\)'));
  var figure = ctx.doc.querySelector('.wo-inline-image[data-img-id="' + id + '"]');
  assert.match(figure.querySelector('img').src, /^data:image\/svg\+xml;base64,/);
  assert.equal(figure.textContent.trim(), 'Figure 1', 'with a caption');

  assert.equal(shown(ctx, 'imagePopover'), true, 'the figure is selected');
  assert.equal(shown(ctx, 'imgEditDrawingBtn'), true);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'imgCaptionInput'), 'ready for its caption');
  assert.equal(byId(ctx, 'imgCaptionInput').value, 'Figure 1');
  await appDom.closeApp(ctx.dom);
});

test('"Edit drawing" opens the stored figure again; Done keeps the change, Cancel and an emptied canvas leave it', async function () {
  var ctx = await open({ settings: { colorScheme: 'dark' } });
  ctx.doc.documentElement.dataset.scheme = 'dark';
  var id = await drawFigure(ctx, 'first');
  var block = ctx.App.getState().activeBlockId;

  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), true);
  assert.equal(shown(ctx, 'imagePopover'), false);
  assert.equal(byId(ctx, 'drawingTitle').textContent, 'Drawing · a figure in “How takes work”');
  assert.equal(ctx.canvas.opens[1].svg, svg('first'), 'from the SVG alone');
  assert.equal(ctx.canvas.opens[1].theme, 'dark');
  await done(ctx, { svg: svg('second') });
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[id].dataUri), svg('second'));
  assert.equal(Object.keys(draft(ctx).meta.images).length, 1, 'the same figure, not another');
  assert.equal(ctx.App.getState().activeBlockId, block);
  assert.equal(shown(ctx, 'imagePopover'), true);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'imgEditDrawingBtn'), 'focus is back on the figure');

  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  var before = markdown(ctx);
  byId(ctx, 'drawingHost').querySelector('[data-wo-drawing="cancel"]').click();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[id].dataUri), svg('second'));
  assert.equal(markdown(ctx), before);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'imgEditDrawingBtn'));

  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  await done(ctx, { svg: svg(''), shapes: 0 });
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[id].dataUri), svg('second'));
  assert.deepEqual(toasts(ctx).slice(-1), ['The drawing was left empty, so the figure is as it was. Remove takes it out.']);

  // The figure's image is gone by the time Done comes (another device's change): it is kept as a new one.
  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  delete draft(ctx).meta.images[id];
  await done(ctx, { svg: svg('third') });
  assert.deepEqual(Object.keys(draft(ctx).meta.images).map(function (k) { return Drawings.svgOf(draft(ctx).meta.images[k].dataUri); }), [svg('third')]);
  await appDom.closeApp(ctx.dom);
});

test('Cancel on a new drawing, and Done on an empty one, leave the draft as it was, with the caret where it was', async function () {
  var ctx = await open();
  var before = markdown(ctx);
  var editable = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  editable.focus();
  var blockId = ctx.App.getState().activeBlockId;

  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  await bundleLoads(ctx);
  ctx.canvas.finish(null);
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(markdown(ctx), before);
  assert.deepEqual(here(draft(ctx).meta.images), {});
  assert.equal(ctx.App.getState().activeBlockId, blockId);
  assert.equal(shown(ctx, 'imagePopover'), false);

  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  await done(ctx, { svg: svg(''), shapes: 0 });
  assert.equal(markdown(ctx), before);
  assert.deepEqual(toasts(ctx).slice(-1), ['Nothing was drawn, so nothing was added.']);

  // With no paragraph to go back to, there is nothing to focus.
  ctx.App.getState().activeBlockId = null;
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  ctx.canvas.finish(null);
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  await appDom.closeApp(ctx.dom);
});

test('the figure goes after the paragraph the caret was in, from the bar or the phone\'s menu, and Source is left first', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  var first = draft(ctx).blocks[1];
  state.activeBlockId = first.id;
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  await bundleLoads(ctx);
  await done(ctx, { svg: svg('menu') });
  assert.match(markdown(ctx), /second way of saying the same thing\.\n\n!\[Figure 1\]\(wo-img:\/\/[^)]+\)\n\nNothing is lost/);

  ctx.App.toggleSourceMode();
  assert.equal(state.sourceMode, true);
  state.contextTarget = null;
  byId(ctx, 'mobileDrawingBtn').click();
  await tick();
  assert.equal(state.sourceMode, false, 'the place opens from the page, not from Source');
  assert.equal(shown(ctx, 'drawingView'), true);
  await done(ctx, { svg: svg('phone') });
  assert.match(markdown(ctx), /!\[Figure 2\]/);
  assert.equal(draft(ctx).meta.images[Object.keys(draft(ctx).meta.images)[1]].filename, 'drawing-2.svg');

  // With no draft open there is nothing to draw in.
  state.docs.length = 0;
  state.activeDocId = null;
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  ctx.dom.window.close();
});

test('a copy of the app without the bundle shows the figure and says where drawings are made', async function () {
  var ctx = await open();
  var uri = Drawings.dataUri(svg('made elsewhere'));
  var made = ctx.App.insertImageDataUri(uri, 'drawing-1.svg', 'Figure 1');
  var photo = ctx.App.insertImageDataUri('data:image/png;base64,' + PNG_1PX, 'photo.png', 'A photo');
  var figure = ctx.doc.querySelector('.wo-inline-image[data-img-id="' + made.id + '"]');
  assert.equal(figure.querySelector('img').src, uri, 'the figure is shown as the image it is');

  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), true);
  bundleScript(ctx).onerror();
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), false);
  assert.equal(bundleScript(ctx), null, 'the failed script is taken away, so another try asks again');
  assert.deepEqual(toasts(ctx).slice(-1), [Drawings.WHERE]);
  assert.match(Drawings.WHERE, /made and changed in the desktop app, the hosted app and the iPad home-screen app/);

  ctx.App.openImagePopover(made.blockId, figure);
  assert.equal(shown(ctx, 'imgEditDrawingBtn'), true, 'the page knows a drawing without the bundle');
  assert.equal(shown(ctx, 'imgDrawingNote'), false);
  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  bundleScript(ctx).onerror();
  await tick();
  assert.equal(shown(ctx, 'imagePopover'), true, 'back on the figure');
  assert.equal(shown(ctx, 'imgDrawingNote'), true);
  assert.equal(byId(ctx, 'imgDrawingNote').textContent, Drawings.WHERE);
  assert.equal(byId(ctx, 'imgDrawingNote').getAttribute('role'), 'status');
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[made.id].dataUri), svg('made elsewhere'));

  ctx.App.openImagePopover(photo.blockId, ctx.doc.querySelector('.wo-inline-image[data-img-id="' + photo.id + '"]'));
  assert.equal(shown(ctx, 'imgEditDrawingBtn'), false, 'a photograph has no drawing to edit');
  assert.equal(shown(ctx, 'imgDrawingNote'), false);
  await appDom.closeApp(ctx.dom);
});

test('a drawing over 2 MiB is not kept: the canvas stays open on it with the reason, until it is smaller or cancelled', async function () {
  var ctx = await open();
  var before = markdown(ctx);
  var big = svg(new Array(Drawings.MAX_BYTES + 2).join('x'));
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  await bundleLoads(ctx);
  await done(ctx, { svg: big });
  assert.equal(shown(ctx, 'drawingView'), true, 'the place stays open');
  assert.equal(ctx.canvas.opens.length, 2);
  assert.equal(ctx.canvas.opens[1].svg, big, 'on the drawing as it was');
  assert.equal(byId(ctx, 'drawingNote').getAttribute('role'), 'alert');
  assert.match(byId(ctx, 'drawingNote').textContent, /^This drawing is 2\.0 MB, and a drawing can be up to 2 MB\./);
  assert.equal(markdown(ctx), before);

  await done(ctx, { svg: svg('smaller') });
  assert.equal(shown(ctx, 'drawingView'), false);
  assert.equal(byId(ctx, 'drawingNote').textContent, '');
  assert.match(markdown(ctx), /!\[Figure 1\]/);
  await appDom.closeApp(ctx.dom);
});

test('while the place is open Esc on its bar is Cancel, Esc on the canvas is the canvas\'s own, and the page\'s shortcuts are off', async function () {
  var ctx = await open();
  var win = ctx.win;
  function press(target, init) {
    target.dispatchEvent(new win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)));
  }
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  press(byId(ctx, 'drawingTitle'), { key: 'Escape' });
  assert.equal(shown(ctx, 'drawingView'), true, 'before the canvas is there, there is nothing to cancel');
  await bundleLoads(ctx);

  press(byId(ctx, 'drawingTitle'), { key: 'k', ctrlKey: true });
  assert.equal(shown(ctx, 'commandPalette'), false, 'Ctrl+K belongs to the canvas now');
  press(byId(ctx, 'drawingHost').querySelector('.excalidraw'), { key: 'Escape' });
  press(byId(ctx, 'drawingHost').querySelector('[data-wo-drawing="done"]'), { key: 'Enter' });
  await tick();
  assert.equal(shown(ctx, 'drawingView'), true);

  press(byId(ctx, 'drawingHost').querySelector('[data-wo-drawing="done"]'), { key: 'Escape' });
  await tick();
  assert.equal(shown(ctx, 'drawingView'), false);
  press(ctx.doc.body, { key: 'k', ctrlKey: true });
  assert.equal(shown(ctx, 'commandPalette'), true, 'and the page\'s again once it has closed');
  await appDom.closeApp(ctx.dom);
});

/** The Word file's own words: a stored zip, so its names and XML can be read as text. */
function wordText(bytes) {
  return Buffer.from(bytes).toString('latin1');
}

test('Word takes the figure as a PNG made from its scene, and HTML keeps the SVG; the draft keeps its SVG', async function () {
  var ctx = await open();
  var id = await drawFigure(ctx, 'for Word');
  var docx = wordText(await ctx.App.exportDocxFile());
  assert.match(docx, /word\/media\/[^\s]+\.png/, 'the figure is a picture in the Word file');
  assert.doesNotMatch(docx, /\[Image: Figure 1\]/);
  assert.deepEqual(here(ctx.canvas.pngs), [[svg('for Word'), { scale: 2 }]]);
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[id].dataUri), svg('for Word'));

  byId(ctx, 'menuExportHtml').click();
  await tick();
  assert.equal(ctx.canvas.pngs.length, 1, 'HTML asks for no PNG');
  await appDom.closeApp(ctx.dom);
});

test('without the bundle the PNG is drawn from the SVG on a canvas; where that fails too, Word says there was an image', async function () {
  var ctx = await open();
  ctx.App.insertImageDataUri(Drawings.dataUri(svg('bare')), 'drawing-1.svg', 'Figure 1');
  var win = ctx.win;
  var drawn = [];
  win.Image = function () {
    var img = this;
    img.naturalWidth = 300;
    img.naturalHeight = 200;
    Object.defineProperty(img, 'src', { set: function (value) { drawn.push(value.slice(0, 26)); setTimeout(function () { img[win.woImageFails ? 'onerror' : 'onload'](); }, 0); } });
  };
  win.HTMLCanvasElement.prototype.getContext = function () {
    var canvas = this;
    return { drawImage: function (img, x, y, w, h) { drawn.push([canvas.width, canvas.height, w, h]); } };
  };
  win.HTMLCanvasElement.prototype.toDataURL = function (type) { return 'data:' + type + ';base64,' + PNG_1PX; };

  var exporting = ctx.App.exportDocxFile();
  await tick();
  bundleScript(ctx).onerror();
  assert.match(wordText(await exporting), /word\/media\/[^\s]+\.png/);
  assert.deepEqual(drawn, ['data:image/svg+xml;base64,', [600, 400, 600, 400]], 'at twice its size');

  // A canvas that cannot be read (tainted), then an SVG that will not draw: the export still comes.
  win.HTMLCanvasElement.prototype.toDataURL = function () { throw new Error('tainted'); };
  exporting = ctx.App.exportDocxFile();
  await tick();
  bundleScript(ctx).onerror();
  assert.match(wordText(await exporting), /\[Image: Figure 1\]/);
  win.woImageFails = true;
  exporting = ctx.App.exportDocxFile();
  await tick();
  bundleScript(ctx).onerror();
  assert.match(wordText(await exporting), /\[Image: Figure 1\]/);

  // The canvas is there but cannot make the PNG: the SVG is drawn instead.
  win.woImageFails = false;
  win.HTMLCanvasElement.prototype.toDataURL = function (type) { return 'data:' + type + ';base64,' + PNG_1PX; };
  win.WriteOnDrawing = { toPng: function () { return Promise.reject(new Error('no scene')); } };
  assert.match(wordText(await ctx.App.exportDocxFile()), /word\/media\/[^\s]+\.png/);
  await appDom.closeApp(ctx.dom);
});

test('Tab stays in the drawing place: from its last control to its first, and Shift+Tab from its title to its last (P5)', async function () {
  var ctx = await open();
  byId(ctx, 'insertDrawingBtn').click();
  await tick();
  await bundleLoads(ctx);
  // jsdom lays nothing out: say that the place's controls are on screen, as a browser would.
  ctx.win.Element.prototype.getClientRects = function () { return [{}]; };
  var view = byId(ctx, 'drawingView');
  var stops = ctx.win.WriteOnFocusLoop.stops(view);
  assert.ok(stops.length >= 2, 'Done and Cancel at least');
  function tab(target, shift) {
    target.focus();
    var ev = new ctx.win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: Boolean(shift), bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  assert.equal(tab(stops[stops.length - 1]), true);
  assert.equal(ctx.doc.activeElement, stops[0], 'Tab past the last control comes round to the first');
  assert.equal(tab(byId(ctx, 'drawingTitle'), true), true);
  assert.equal(ctx.doc.activeElement, stops[stops.length - 1], 'Shift+Tab from the title goes to the last, not to the page behind');
  assert.equal(shown(ctx, 'drawingView'), true);
  await appDom.closeApp(ctx.dom);
});

/* On the theme's paper (docs/adr/0071, slice G5) ------------------------------------------------ */

// A drawing as Excalidraw writes it: the picture's symbol, the canvas's background, the shapes.
function drawnSvg(fill) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" width="300" height="200"><metadata>' + MARK + '</metadata>' +
    '<defs><symbol id="image-f1"><image href="data:image/png;base64,' + PNG_1PX + '" width="100%" height="100%"/></symbol></defs>' +
    '<rect x="0" y="0" width="300" height="200" fill="' + fill + '"/><g><path d="M0 0 L10 10" stroke="#1e1e1e"/></g><g><use href="#image-f1" width="60" height="60"/></g></svg>';
}

function figureOf(ctx, imgId) {
  var span = ctx.doc.querySelector('#editorContainer .wo-inline-image[data-img-id="' + imgId + '"]');
  return { ground: span.getAttribute('data-drawing'), svg: Drawings.svgOf(span.querySelector('img').src) };
}

function pickTheme(ctx, theme) {
  ctx.doc.querySelector('#settingTheme input[value="' + theme + '"]').click();
  return tick();
}

test('on the page a drawing has no background of its own, in the theme chosen and the next one; what is stored is as the canvas gave it', async function () {
  var ctx = await open();
  var stored = drawnSvg('#ffffff');
  var id = await drawFigure(ctx, '', stored);
  var light = figureOf(ctx, id);
  assert.equal(light.ground, 'paper');
  assert.doesNotMatch(light.svg, /<rect x="0" y="0" width="300"/, 'the white rectangle is not shown');
  assert.doesNotMatch(light.svg, /filter=/);

  await pickTheme(ctx, 'jason-midnight');
  var dark = figureOf(ctx, id);
  assert.equal(dark.ground, 'paper');
  assert.match(dark.svg, /<use href="#image-f1" filter="invert\(100%\)/, 'at once, with no render asked for: its picture is turned back for the dark page');

  ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
  assert.doesNotMatch(figureOf(ctx, id).svg, /filter=/, 'printed, it is dark ink on white whatever the theme');
  ctx.win.dispatchEvent(new ctx.win.Event('afterprint'));
  assert.match(figureOf(ctx, id).svg, /filter=/);

  await pickTheme(ctx, 'gwilym-light');
  assert.doesNotMatch(figureOf(ctx, id).svg, /filter=/);
  assert.equal(Drawings.svgOf(draft(ctx).meta.images[id].dataUri), stored, 'the draft keeps the SVG whole');
});

test('a drawing whose canvas was given a colour keeps it on the page; a photo is not dressed at all', async function () {
  var ctx = await open();
  var piece = ctx.Core.parseWorkingMarkdown('# Two figures\n\nA drawing ![d](wo-img://d1) and a photo ![p](wo-img://p1).\n', { title: 'Two figures' });
  piece.meta.images = {
    d1: { dataUri: Drawings.dataUri(drawnSvg('#ffec99')), filename: 'drawing-1.svg' },
    p1: { dataUri: 'data:image/png;base64,' + PNG_1PX, filename: 'photo.png' }
  };
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await tick();
  assert.equal(figureOf(ctx, 'd1').ground, 'own');
  assert.match(figureOf(ctx, 'd1').svg, /fill="#ffec99"/);
  var photo = ctx.doc.querySelector('.wo-inline-image[data-img-id="p1"]');
  assert.equal(photo.hasAttribute('data-drawing'), false);
  await pickTheme(ctx, 'dark');
  assert.match(figureOf(ctx, 'd1').svg, /fill="#ffec99"/, 'still its own colour, for the page to show as the dark canvas does');
  assert.equal(photo.querySelector('img').src, piece.meta.images.p1.dataUri);
});

test('the canvas is told nothing new: it opens in the page\'s scheme and on the stored drawing', async function () {
  var ctx = await open();
  await pickTheme(ctx, 'dark');
  await drawFigure(ctx, '', drawnSvg('#ffffff'));
  assert.equal(ctx.canvas.opens[0].theme, 'dark');
  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  assert.equal(ctx.canvas.opens[1].svg, drawnSvg('#ffffff'), 'the stored SVG, not the one shown');
});

test('a drawing opened without something it held says so once, and a shape\'s link opens only where a draft\'s link may (ADR 0083)', async function () {
  var ctx = await open();
  var id = await drawFigure(ctx, 'held a page');
  ctx.doc.querySelector('.wo-inline-image[data-img-id="' + id + '"]').click();
  byId(ctx, 'imgEditDrawingBtn').click();
  await tick();
  var asked = ctx.canvas.opens.pop();
  assert.equal(byId(ctx, 'drawingNote').textContent, '');
  asked.onLeftOut();
  assert.equal(byId(ctx, 'drawingNote').textContent, Drawings.LEFT_OUT);
  assert.equal(byId(ctx, 'drawingNote').getAttribute('role'), 'status');
  var went = [];
  ctx.win.open = function (url) { went.push(url); };
  asked.openLink('https://example.com/a');
  asked.openLink('file:///home/me/a.txt');
  asked.openLink('');
  assert.deepEqual(went, ['https://example.com/a']);
  await done(ctx, { svg: svg('kept') });
  assert.equal(byId(ctx, 'drawingNote').textContent, '', 'gone with the drawing');
  await appDom.closeApp(ctx.dom);
});
