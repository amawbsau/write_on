'use strict';

// A drawing on the theme's paper, in real Chromium (docs/adr/0071, stream #259 slice G5), measured
// by pixels and not by eye. A drawing stored as main stored it before this slice (the fixture: a
// white rectangle behind a red-edged blue box, a dark box and a red picture) is shown, unopened,
// on the sheet in each of the five themes; in the dark ones its ink is light, its hues are kept
// and its picture is not a negative; a change of theme is followed at once; printed, it is dark
// ink on white. The canvas opens on the sheet's colour; what Done stores is on white, as is the
// PNG an export takes; and a colour the writer gave the canvas is kept, the page showing it as
// the canvas does.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');

var app = kit.staticPage();
var FILE = pathToFileURL(path.resolve(__dirname, '..', 'write_on.html')).href;
var OLD = fs.readFileSync(path.join(__dirname, 'fixtures', 'drawing-as-main.svg'), 'utf8');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
var DARK = { dark: true, 'jason-midnight': true, 'gwilym-dark': true, 'tock-dark': true, 'fizzy-dark': true };
// Points of the fixture, in its own 260 by 170: nothing drawn, the dark box's edge, the blue
// fill, the red edge, the picture.
var AT = { ground: [125, 85], ink: [150, 40], fill: [60, 40], red: [10, 40], picture: [180, 130] };

async function openPage() {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  await page.goto(FILE);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, problems: problems };
}

/** A draft whose one figure is this stored drawing. */
async function draftWith(page, svg) {
  await page.evaluate(function (text) {
    var piece = window.WriteOnCore.parseWorkingMarkdown('# On paper\n\nA figure.\n\n![Figure 1](wo-img://d1)\n\nAnd after it.\n', { title: 'On paper' });
    piece.meta.images = { d1: { dataUri: window.WriteOnDrawings.dataUri(text), filename: 'drawing-1.svg', alt: 'Figure 1' } };
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, svg);
  await page.waitForSelector('#editorContainer .wo-inline-image[data-drawing] img');
}

function pickTheme(page, theme) {
  return page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme)
    .then(function () { return lookSettled(page); }); // measured once the change has crossed over
}

/** The colour of the screen at a point, [r, g, b]. */
async function pixel(page, x, y) {
  var shot = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return page.evaluate(function (uri) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = c.height = 1;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3));
      };
      img.src = uri;
    });
  }, 'data:image/png;base64,' + shot.toString('base64'));
}

/** The figure's pixels at the fixture's points, wherever and however large the page draws it. */
async function figurePixels(page) {
  var box = await page.evaluate(function () {
    var img = document.querySelector('#editorContainer .wo-inline-image[data-drawing] img');
    img.scrollIntoView({ block: 'center' });
    var r = img.getBoundingClientRect();
    return { x: r.left, y: r.top, scale: r.width / 260 };
  });
  var out = {};
  for (var name of Object.keys(AT)) {
    out[name] = await pixel(page, box.x + AT[name][0] * box.scale, box.y + AT[name][1] * box.scale);
  }
  return out;
}

/** The sheet's own colour: the first background that is not see-through, from the sheet outwards. */
function sheetColour(page) {
  return page.evaluate(function () {
    for (var el = document.querySelector('.wo-page-sheet'); el; el = el.parentElement) {
      var m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(getComputedStyle(el).backgroundColor);
      if (m && m[4] !== '0') return [Number(m[1]), Number(m[2]), Number(m[3])];
    }
    return null;
  });
}

function light(rgb) { return (rgb[0] + rgb[1] + rgb[2]) / 3; }
function near(a, b, by) { return a.every(function (v, i) { return Math.abs(v - b[i]) <= by; }); }
function reddest(rgb) { return rgb[0] > rgb[1] + 40 && rgb[0] > rgb[2] + 40; }

async function canvasReady(page) {
  await page.waitForSelector('#drawingHost canvas.interactive');
  await page.waitForFunction(function () { return document.querySelector('#drawingHost canvas.interactive').getAttribute('aria-label'); });
}

/** Done, and the figure's popover closed so the figure is as it sits in the text. */
async function done(page) {
  await page.click('#drawingHost [data-wo-drawing="done"]');
  await page.waitForSelector('#drawingView', { state: 'hidden' });
  await page.keyboard.press('Escape');
}

function storedSvg(page) {
  return page.evaluate(function () {
    var images = window.WriteOnApp.getDoc().meta.images;
    return window.WriteOnDrawings.svgOf(images[Object.keys(images).pop()].dataUri);
  });
}

/** The figure clicked, then "Edit drawing" in its popover. */
async function editDrawing(page) {
  await page.keyboard.press('Escape');
  await page.click('#editorContainer .wo-inline-image[data-drawing] img');
  await page.evaluate(function () { document.getElementById('imgEditDrawingBtn').click(); });
  await canvasReady(page);
}

test('a drawing made before this slice is on the sheet in all five themes, its ink reading; a theme change is followed; print is dark on white', async function () {
  var s = await openPage();
  try {
    var page = s.page;
    await draftWith(page, OLD);
    for (var theme of THEMES) {
      await pickTheme(page, theme);
      var sheet = await sheetColour(page);
      var seen = await figurePixels(page);
      assert.deepEqual(seen.ground, sheet, theme + ': where nothing is drawn the sheet shows, with no rectangle of the drawing\'s own');
      assert.ok(reddest(seen.red), theme + ': the red edge is still red, ' + seen.red);
      assert.ok(reddest(seen.picture), theme + ': the picture is not a negative, ' + seen.picture);
      assert.ok(seen.fill[2] > seen.fill[0], theme + ': the fill is still blue, ' + seen.fill);
      if (DARK[theme]) assert.ok(light(seen.ink) > 180 && light(sheet) < 60, theme + ': dark paper, light ink, ' + seen.ink);
      else assert.ok(light(seen.ink) < 70 && light(sheet) > 230, theme + ': light paper, dark ink, ' + seen.ink);
    }
    assert.equal(await storedSvg(page), OLD, 'the stored drawing is untouched by being shown');

    // Printed from Midnight blue: dark ink on white, the picture as it is.
    await pickTheme(page, 'jason-midnight');
    await page.evaluate(function () { window.dispatchEvent(new Event('beforeprint')); });
    await page.emulateMedia({ media: 'print' });
    var printed = await figurePixels(page);
    assert.ok(light(printed.ground) > 250, 'print: white behind, ' + printed.ground);
    assert.ok(light(printed.ink) < 70, 'print: dark ink, ' + printed.ink);
    assert.ok(near(printed.picture, [255, 0, 0], 12), 'print: the picture as drawn, ' + printed.picture);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(function () { window.dispatchEvent(new Event('afterprint')); });
    assert.ok(light((await figurePixels(page)).ink) > 180, 'and back on the page it is as before');
    assert.deepEqual(s.problems, []);
  } finally {
    await s.context.close();
  }
});

test('the canvas opens on the sheet; Done stores the drawing on white and exports a PNG on white; a colour given to the canvas is kept, the page showing it as the canvas does', async function () {
  var s = await openPage();
  try {
    var page = s.page;
    await draftWith(page, OLD);

    // A light theme whose paper is not white: the canvas is on it.
    await pickTheme(page, 'gwilym-light');
    await editDrawing(page);
    assert.deepEqual(await pixel(page, 640, 700), await sheetColour(page), 'ivory: the canvas is the sheet\'s colour');
    await page.click('#drawingHost [data-wo-drawing="cancel"]');
    await page.waitForSelector('#drawingView', { state: 'hidden' });

    // Midnight blue: the canvas is navy, and the figure there is as on the page.
    await pickTheme(page, 'jason-midnight');
    var navy = await sheetColour(page);
    var onPage = await figurePixels(page);
    await editDrawing(page);
    assert.deepEqual(await pixel(page, 640, 700), navy, 'midnight: the canvas is the sheet\'s colour');
    await done(page);

    var stored = await storedSvg(page);
    assert.match(stored, /<\/defs><rect x="0" y="0" width="[\d.]+" height="[\d.]+" fill="#ffffff"\/>/, 'stored on white, as before: an older drafti.ng shows it as it always did');
    var after = await figurePixels(page);
    assert.deepEqual(after.ground, navy);
    assert.ok(near(after.ink, onPage.ink, 6), 'ink as it was');
    var png = await page.evaluate(function (svg) {
      return window.WriteOnDrawing.toPng(svg, { scale: 1 }).then(function (blob) { return createImageBitmap(blob); }).then(function (bitmap) {
        var c = document.createElement('canvas');
        c.width = bitmap.width;
        c.height = bitmap.height;
        var ctx = c.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        return { ground: Array.from(ctx.getImageData(125, 85, 1, 1).data), ink: Array.from(ctx.getImageData(150, 40, 1, 1).data) };
      });
    }, stored);
    assert.deepEqual(png.ground, [255, 255, 255, 255], 'the PNG for Word, LaTeX, Ghost and LinkedIn is on white');
    assert.ok(light(png.ink) < 70, 'with dark ink, from a dark theme too');

    // The writer gives the canvas a colour: it is kept, and the page shows what the canvas showed.
    await editDrawing(page);
    await page.click('#drawingHost [data-testid="main-menu-trigger"]');
    await page.click('[data-testid="color-top-pick-#fffce8"]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    var canvasGround = await pixel(page, 640, 700);
    assert.ok(!near(canvasGround, navy, 3), 'the canvas has the colour chosen, as its dark mode shows it');
    await done(page);
    assert.match(await storedSvg(page), /fill="#fffce8"/);
    var own = await figurePixels(page);
    assert.ok(near(own.ground, canvasGround, 6), 'the page shows it as the canvas did: ' + own.ground + ' and ' + canvasGround);
    await pickTheme(page, 'light');
    assert.deepEqual((await figurePixels(page)).ground, [255, 252, 232], 'and on a light page it is the colour chosen');
    assert.deepEqual(s.problems, []);
  } finally {
    await s.context.close();
  }
});
