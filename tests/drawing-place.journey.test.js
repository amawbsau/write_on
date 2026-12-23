'use strict';

// A figure drawn inside a piece, in real Chromium (docs/adr/0048, stream #259 slice G2; finding
// DR-02). Opened as a file with the network refused: Tools › Insert › Drawing… opens the drawing
// place on the bundle beside the page, Done puts the figure in the text with a caption, it is
// still there after the page is opened again, "Edit drawing" opens it from its SVG alone, and
// Cancel leaves the draft as it was. At a phone's width the place fits; the keyboard reaches Done
// and Cancel, and focus comes back to the figure. A copy of the page without the bundle shows the
// figure, says where drawings are made, and still gives Word a PNG. Served by the hosted app, it
// all works under the Content-Security-Policy as it stands.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');

var app = kit.hostedApp();
var PAGE = path.resolve(__dirname, '..', 'write_on.html');
var FILE = pathToFileURL(PAGE).href;
var BUNDLE = new URL('drawing/write-on-drawing.js', FILE).href;
var WHERE = /Drawings are made and changed in the desktop app, the hosted app and the iPad home-screen app\./;

/** The page at `url`, watched: every request that isn't data, everything that went wrong, every question asked. */
async function openPage(url, home, viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1280, height: 800 }, acceptDownloads: true });
  var page = await context.newPage();
  var seen = { requests: [], elsewhere: [], problems: [], asked: [], answer: true };
  // Nothing but the app's own files may answer: anything else is refused, as with no network.
  await context.route(function (target) { return !target.href.startsWith(home); }, function (route) { return route.abort(); });
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('dialog', function (dialog) {
    seen.asked.push(dialog.message());
    return seen.answer ? dialog.accept() : dialog.dismiss();
  });
  page.on('request', function (req) {
    var target = req.url();
    if (/^(data|blob|about):/.test(target)) return;
    seen.requests.push(target);
    if (!target.startsWith(home)) seen.elsewhere.push(target);
  });
  await page.goto(url);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, seen: seen };
}

async function canvasReady(page) {
  await page.waitForSelector('#drawingHost canvas.interactive');
  await page.waitForFunction(function () { return document.querySelector('#drawingHost canvas.interactive').getAttribute('aria-label'); });
}

/** Tools › Insert › Drawing…, and the canvas there. */
async function insertDrawing(page) {
  await page.click('#toolsMenuBtn');
  await page.click('#insertDrawingBtn');
  await canvasReady(page);
}

async function drawShape(page, key, from, to) {
  await page.keyboard.press(key);
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 5 });
  await page.mouse.up();
}

async function done(page) {
  await page.click('#drawingHost [data-wo-drawing="done"]');
  await page.waitForSelector('#drawingView', { state: 'hidden' });
}

function markdown(page) {
  return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc(), { omitImagePayloads: true }); });
}

/** The draft's figures as stored: [file name, is it a drawing the page can tell, its bytes]. */
function figures(page) {
  return page.evaluate(function () {
    var images = window.WriteOnApp.getDoc().meta.images;
    return Object.keys(images).map(function (id) {
      var svg = window.WriteOnDrawings.svgOf(images[id].dataUri);
      return { id: id, name: images[id].filename, drawing: window.WriteOnDrawings.isDrawing(images[id]), svg: svg };
    });
  });
}

/** The shapes a stored drawing carries, read back by the bundle: [type, text] in order. */
function shapesIn(page, svg) {
  return page.evaluate(function (text) {
    return window.WriteOnDrawing.sceneOf(text).then(function (scene) {
      return scene.elements.filter(function (el) { return !el.isDeleted; }).map(function (el) { return [el.type, el.text || '']; });
    });
  }, svg);
}

function focused(page) {
  return page.evaluate(function () {
    var a = document.activeElement;
    return a.id || a.getAttribute('data-wo-drawing') || a.className || a.tagName;
  });
}

/** The figure in the page: what its image is, how large it is drawn, and its caption. */
function figureShown(page) {
  return page.evaluate(function () {
    var figure = document.querySelector('#editorContainer .wo-inline-image');
    var img = figure.querySelector('img');
    return { kind: img.src.slice(0, 26), width: img.getBoundingClientRect().width, natural: img.naturalWidth, caption: figure.textContent.trim() };
  });
}

test('opened as a file with no network: a figure is drawn, kept in the text, still there after a reload, and edited again', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    var page = s.page;
    var before = await markdown(page);
    assert.deepEqual(s.seen.requests, [FILE], 'the page asks for nothing until a drawing is opened');

    await insertDrawing(page);
    assert.deepEqual(await page.evaluate(function () {
      var view = document.getElementById('drawingView').getBoundingClientRect();
      return {
        title: document.getElementById('drawingTitle').textContent.replace(/“.*”/, '“…”'),
        fills: [view.left, view.top, view.width, view.height],
        draft: getComputedStyle(document.getElementById('appRoot')).visibility,
        buttons: Array.from(document.querySelectorAll('#drawingHost [data-wo-drawing]')).map(function (b) { return b.textContent; }),
        library: Array.from(document.querySelectorAll('#drawingHost .default-sidebar-trigger')).filter(function (b) { return b.offsetParent; }).length
      };
    }), { title: 'Drawing · a new figure in “…”', fills: [0, 0, 1280, 800], draft: 'hidden', buttons: ['Cancel', 'Done'], library: 0 }, 'the draft steps aside and the canvas has the window');

    // Nothing in the canvas leads off the page: no Library, and a menu and a Help with no links out.
    await page.click('#drawingHost [data-testid="main-menu-trigger"]');
    await page.waitForSelector('.dropdown-menu-container');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+?');
    await page.waitForSelector('.HelpDialog');
    assert.deepEqual(await page.evaluate(function () {
      return Array.from(document.querySelectorAll('a[href]')).filter(function (a) { return /^https?:/.test(a.href) && a.offsetParent; }).map(function (a) { return a.href; });
    }), []);
    await page.waitForFunction(function () { return Boolean(document.activeElement.closest('.HelpDialog')); });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.HelpDialog', { state: 'detached' });

    await drawShape(page, 'r', [400, 300], [600, 420]);
    await page.keyboard.press('t');
    await page.mouse.click(700, 350);
    await page.keyboard.type('first draft');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#drawingView'), true, 'Esc on the canvas is the canvas\'s own key');
    await done(page);

    var kept = await figures(page);
    assert.deepEqual(kept.map(function (f) { return [f.name, f.drawing]; }), [['drawing-1.svg', true]]);
    assert.deepEqual(await shapesIn(page, kept[0].svg), [['rectangle', ''], ['text', 'first draft']]);
    assert.match(await markdown(page), new RegExp('!\\[Figure 1\\]\\(wo-img://' + kept[0].id + '\\)'));
    var shown = await figureShown(page);
    assert.equal(shown.kind, 'data:image/svg+xml;base64,');
    assert.equal(shown.caption, 'Figure 1');
    assert.ok(shown.natural > 100 && shown.width > 100, 'the figure is drawn in the page (' + shown.width + ' px)');
    assert.equal(await page.isVisible('#imagePopover'), true, 'the figure is selected');
    assert.equal(await focused(page), 'imgCaptionInput');
    await page.keyboard.type('A draft and its takes');
    await page.keyboard.press('Enter');
    assert.match(await markdown(page), /!\[A draft and its takes\]\(wo-img:/, 'typing at once names the figure');

    // Opened again, the page still has the figure, and tells a drawing without the bundle.
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('#editorContainer .wo-inline-image img');
    assert.equal(await page.evaluate(function () { return typeof window.WriteOnDrawing; }), 'undefined');
    await page.click('#editorContainer .wo-inline-image img');
    assert.equal(await page.isVisible('#imgEditDrawingBtn'), true);
    await page.click('#imgEditDrawingBtn');
    await canvasReady(page);
    assert.match(await page.textContent('#drawingTitle'), /^Drawing · a figure in “/);
    await drawShape(page, 'o', [300, 500], [380, 560]);
    await done(page);
    var again = await figures(page);
    assert.equal(again.length, 1, 'the same figure, not another');
    assert.deepEqual(await shapesIn(page, again[0].svg), [['rectangle', ''], ['text', 'first draft'], ['ellipse', '']]);
    assert.equal(await focused(page), 'imgEditDrawingBtn', 'focus is back on the figure');
    assert.notEqual(await markdown(page), before);

    assert.deepEqual(s.seen.requests, [FILE, BUNDLE, FILE, BUNDLE], 'the page and the one script, each time the page was opened');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('Cancel leaves the draft as it was: a changed drawing asks first, and "no" keeps the canvas open', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    var page = s.page;
    await page.click('.wo-editable >> nth=1');
    var before = await markdown(page);
    var blockId = await page.evaluate(function () { return window.WriteOnApp.getState().activeBlockId; });

    // Nothing drawn: Cancel asks nothing.
    await insertDrawing(page);
    await page.click('#drawingHost [data-wo-drawing="cancel"]');
    await page.waitForSelector('#drawingView', { state: 'hidden' });
    assert.deepEqual(s.seen.asked, []);
    assert.equal(await markdown(page), before);

    await insertDrawing(page);
    await drawShape(page, 'r', [400, 300], [600, 420]);
    s.seen.answer = false;
    await page.click('#drawingHost [data-wo-drawing="cancel"]');
    assert.deepEqual(s.seen.asked, ['Leave without keeping what you changed in this drawing?']);
    assert.equal(await page.isVisible('#drawingHost canvas.interactive'), true, 'the drawing is still there');
    s.seen.answer = true;
    await page.click('#drawingHost [data-wo-drawing="cancel"]');
    await page.waitForSelector('#drawingView', { state: 'hidden' });

    assert.equal(await markdown(page), before);
    assert.deepEqual(await figures(page), []);
    assert.equal(await page.evaluate(function () { return getComputedStyle(document.getElementById('appRoot')).visibility; }), 'visible');
    assert.equal(await page.evaluate(function () { var b = document.activeElement.closest('.wo-block'); return b && b.getAttribute('data-block-id'); }), blockId, 'the caret is back in its paragraph');

    // Done on an empty canvas adds nothing, and says so.
    await insertDrawing(page);
    await done(page);
    assert.equal(await markdown(page), before);
    assert.equal(await page.textContent('#toastContainer .wo-toast >> nth=-1'), 'Nothing was drawn, so nothing was added.');
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('at 390 px the place fits the window; the keyboard reaches Done and Cancel, and focus returns to the figure', async function () {
  var s = await openPage(FILE, 'file:', { width: 390, height: 844 });
  try {
    var page = s.page;
    await page.click('#mobileMoreBtn');
    await page.click('#mobileDrawingBtn');
    await canvasReady(page);
    var laid = await page.evaluate(function () {
      function box(node) { var r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height }; }
      return {
        scrolls: document.documentElement.scrollWidth,
        title: box(document.getElementById('drawingTitle')),
        cancel: box(document.querySelector('#drawingHost [data-wo-drawing="cancel"]')),
        done: box(document.querySelector('#drawingHost [data-wo-drawing="done"]')),
        canvas: box(document.querySelector('#drawingHost canvas.interactive'))
      };
    });
    assert.ok(laid.scrolls <= 390, 'nothing runs off the side (' + laid.scrolls + ' px)');
    assert.ok(laid.title.right <= laid.cancel.left, 'the title stops short of Cancel');
    assert.ok(laid.cancel.right <= laid.done.left && laid.done.right <= 390, 'Cancel and Done are whole');
    [laid.cancel, laid.done].forEach(function (b) {
      assert.ok(b.height >= 36, 'a button is ' + b.height + ' px tall');
      assert.ok(b.bottom <= laid.canvas.top, 'the buttons are above the canvas, not over it');
    });
    assert.ok(laid.canvas.bottom <= 844 && laid.canvas.height > 600, 'the canvas has the rest of the window');

    await page.mouse.move(120, 300);
    await page.mouse.down();
    await page.mouse.move(260, 420, { steps: 5 });
    await page.mouse.up();
    await drawShape(page, 'r', [120, 300], [260, 420]);

    // From the canvas, Shift+Tab reaches Done, then Cancel; Enter on Done keeps the figure.
    await page.focus('#drawingHost .excalidraw');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focused(page), 'done');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focused(page), 'cancel');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#drawingView', { state: 'hidden' });
    assert.equal((await figures(page)).length, 1);
    assert.equal(await focused(page), 'imgCaptionInput', 'focus is on the new figure, in its caption');
    var shown = await figureShown(page);
    assert.ok(shown.width > 40 && shown.width <= 390, 'the figure fits the phone (' + shown.width + ' px)');

    // Opened again from the keyboard; Esc on the bar is Cancel, and focus is back on the figure.
    await page.keyboard.press('Tab');
    while ((await focused(page)) !== 'imgEditDrawingBtn') await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await canvasReady(page);
    await page.focus('#drawingHost .excalidraw');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#drawingView', { state: 'hidden' });
    assert.equal(await focused(page), 'imgEditDrawingBtn');
    assert.deepEqual(s.seen.asked, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

/** The Word file the page makes: whether it holds a PNG, and whether it fell back to words. */
function wordExport(page) {
  return page.evaluate(async function () {
    var bytes = await window.WriteOnApp.exportDocxFile();
    var text = Array.from(new Uint8Array(bytes), function (b) { return String.fromCharCode(b); }).join('');
    return { png: /word\/media\/[^\s]+\.png/.test(text), words: /\[Image/.test(text) };
  });
}

test('a copy of the page without the bundle shows the figure, says where drawings are made, and gives Word a PNG', async function () {
  var made = await openPage(FILE, 'file:');
  var svg;
  try {
    await insertDrawing(made.page);
    await drawShape(made.page, 'r', [400, 300], [600, 420]);
    await done(made.page);
    svg = (await figures(made.page))[0].svg;
  } finally {
    await made.context.close();
  }

  // The bare write_on.html, as it is downloaded: alone in a folder.
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-bare-'));
  fs.copyFileSync(PAGE, path.join(dir, 'write_on.html'));
  var bare = pathToFileURL(path.join(dir, 'write_on.html')).href;
  var s = await openPage(bare, 'file:');
  try {
    var page = s.page;
    await page.evaluate(function (text) {
      window.WriteOnApp.insertImageDataUri(window.WriteOnDrawings.dataUri(text), 'drawing-1.svg', 'Figure 1');
    }, svg);
    var before = await markdown(page);
    var shown = await figureShown(page);
    assert.ok(shown.natural > 100, 'the figure is shown as the image it is');

    await page.click('#editorContainer .wo-inline-image img');
    assert.equal(await page.isVisible('#imgEditDrawingBtn'), true);
    await page.click('#imgEditDrawingBtn');
    await page.waitForSelector('#imgDrawingNote:not(.wo-hidden)');
    assert.match(await page.textContent('#imgDrawingNote'), WHERE);
    assert.equal(await page.isVisible('#drawingView'), false);
    assert.equal(await page.isVisible('#imagePopover'), true);
    assert.equal(await focused(page), 'imgEditDrawingBtn');

    await page.keyboard.press('Escape');
    await page.click('#toolsMenuBtn');
    await page.click('#insertDrawingBtn');
    await page.waitForSelector('#drawingView', { state: 'hidden' });
    assert.match(await page.textContent('#toastContainer .wo-toast >> nth=-1'), WHERE);
    assert.equal(await markdown(page), before);

    assert.deepEqual(await wordExport(page), { png: true, words: false }, 'drawn to a canvas from the SVG, with no bundle');
    assert.equal(await page.evaluate(function () { return typeof window.WriteOnDrawing; }), 'undefined');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems.filter(function (p) { return !/ERR_FILE_NOT_FOUND/.test(p); }), [], 'only the missing bundle is reported');
  } finally {
    await s.context.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('served by the hosted app under its Content-Security-Policy: a figure is drawn, kept, and exported to Word as a PNG', async function () {
  var s = await openPage(app.running.url + '/', app.running.url);
  try {
    var page = s.page;
    await insertDrawing(page);
    await drawShape(page, 'r', [400, 300], [600, 420]);
    await done(page);
    var kept = await figures(page);
    assert.deepEqual(kept.map(function (f) { return [f.name, f.drawing]; }), [['drawing-1.svg', true]]);
    assert.deepEqual(await shapesIn(page, kept[0].svg), [['rectangle', '']]);
    assert.equal((await figureShown(page)).kind, 'data:image/svg+xml;base64,');
    assert.deepEqual(await wordExport(page), { png: true, words: false });

    var html = await page.evaluate(function () { return window.WriteOnNotes.html(window.WriteOnApp.getDoc(), window.WriteOnCore, window.WriteOnPublish.renderHtmlRuns); });
    assert.match(html, /<img[^>]+src="data:image\/svg\+xml;base64,/, 'HTML keeps the SVG');

    assert.deepEqual(s.seen.requests.filter(function (r) { return /\/drawing\//.test(r); }), [app.running.url + '/drawing/write-on-drawing.js'], 'one request for the canvas');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, [], 'no Content-Security-Policy violation, no error');
  } finally {
    await s.context.close();
  }
});
