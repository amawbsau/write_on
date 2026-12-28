'use strict';

// The drawing bundle in real Chromium (docs/adr/0044). Beside the page opened as a file, with
// the network blocked, and served by the hosted app under its Content-Security-Policy, it loads
// as one script, asks for nothing else, and a drawing made in it comes back as one SVG that
// carries its scene: opened again, the same shapes are there. These journeys are of the bundle
// and its bridge alone, loaded as the page loads it (one script element); the drawing place the
// page builds on it has its own (tests/drawing-place.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var fs = require('node:fs');
var kit = require('./helpers/chromium.js');
var published = require('../server/lib/page-drawings.js');
require('../src/bytes.js');
var drawings = require('../src/drawings.js');

var app = kit.hostedApp();
var FILE = pathToFileURL(path.resolve(__dirname, '..', 'write_on.html')).href;

/** The page at `url`, watched: every request that isn't data, and everything that went wrong. */
async function openPage(url, home) {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
  var page = await context.newPage();
  var seen = { requests: [], elsewhere: [], problems: [] };
  // Nothing but the app's own files may answer: anything else is refused, as with no network.
  await context.route(function (target) { return !target.href.startsWith(home); }, function (route) { return route.abort(); });
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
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

/** What the page will do when a drawing is opened: ask for the one script beside it. */
function loadBundle(page) {
  return page.evaluate(function () {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = new URL('drawing/write-on-drawing.js', document.baseURI).href;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('the drawing bundle did not load')); };
      document.head.appendChild(script);
    });
  });
}

/** Opens a drawing (keeping its promise on the page), and waits for the canvas. */
async function openDrawing(page, options) {
  await page.evaluate(function (opts) {
    window.woDrawn = window.WriteOnDrawing.open(Object.assign({}, opts, opts.hostId ? { host: document.getElementById(opts.hostId) } : {}));
  }, options || {});
  await page.waitForSelector('.wo-drawing canvas.interactive');
  await page.waitForFunction(function () { return document.querySelector('.wo-drawing canvas.interactive').getAttribute('aria-label'); });
}

function finish(page, button) {
  return page.click('[data-wo-drawing="' + button + '"]').then(function () {
    return page.evaluate(function () { return window.woDrawn; });
  });
}

async function drawBoxAndWords(page, words) {
  await page.keyboard.press('r');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(600, 420, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('t');
  await page.mouse.click(700, 350);
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
}

/** The shapes an SVG carries, as the bundle reads them back: [type, text] in order. */
function shapesIn(page, svg) {
  return page.evaluate(function (text) {
    return window.WriteOnDrawing.sceneOf(text).then(function (scene) {
      return scene.elements.filter(function (el) { return !el.isDeleted; }).map(function (el) { return [el.type, el.text || '']; });
    });
  }, svg);
}

/** Every address in an SVG that is not data or an XML namespace. */
function addressesIn(svg) {
  return (svg.replace(/<!--[\s\S]*?-->/g, '').match(/https?:\/\/[^\s"')]+/g) || []).filter(function (a) { return !/^http:\/\/www\.w3\.org\//.test(a); });
}

test('opened as a file with no network, the bundle loads as one script, and a drawing round-trips through its SVG', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    assert.equal(await s.page.evaluate(function () { return typeof window.WriteOnDrawing; }), 'undefined', 'the bare page boots without the bundle');
    await loadBundle(s.page);
    assert.deepEqual(await s.page.evaluate(function () { return [window.WriteOnDrawing.engine, window.WriteOnDrawing.engineVersion]; }),
      ['excalidraw', require('../package.json').devDependencies['@excalidraw/excalidraw']]);

    await openDrawing(s.page);
    assert.deepEqual(await s.page.evaluate(function () {
      return Array.from(document.querySelectorAll('.wo-drawing canvas')).map(function (c) { return c.getAttribute('aria-label'); });
    }), ['Drawing canvas', 'Drawing canvas'], 'the canvases are named for a screen reader');
    await drawBoxAndWords(s.page, 'Hello drawing');
    var first = await finish(s.page, 'done');

    assert.match(first.svg, /^<svg /);
    assert.ok(first.width > 100 && first.height > 50, 'the result says how large the figure is');
    assert.equal(await s.page.evaluate(function (svg) { return window.WriteOnDrawing.isDrawing(svg); }, first.svg), true);
    assert.deepEqual(await shapesIn(s.page, first.svg), [['rectangle', ''], ['text', 'Hello drawing']]);
    assert.match(first.svg, /@font-face\s*\{\s*font-family:\s*Excalifont;\s*src:\s*url\(data:font\/woff2;base64,/, 'the lettering travels inside the SVG');
    var sent = drawings.forPage({ dataUri: 'data:image/svg+xml;base64,' + Buffer.from(first.svg).toString('base64') });
    assert.equal(published.safe(Buffer.from(sent.svg.split(',')[1], 'base64').toString('utf8')), true, 'a published page takes the drawing as SVG, its faces and all (ADR 0077)');
    assert.deepEqual(addressesIn(first.svg), [], 'the SVG names no address on the network');
    assert.equal(await s.page.evaluate(function () { return document.querySelectorAll('.wo-drawing').length; }), 0, 'Done takes the drawing place away');

    // Opened again from the SVG alone, in the dark theme: the same shapes, and one more added.
    await openDrawing(s.page, { svg: first.svg, theme: 'dark' });
    assert.equal(await s.page.evaluate(function () { return document.querySelector('.wo-drawing .excalidraw').classList.contains('theme--dark'); }), true);
    await s.page.keyboard.press('o');
    await s.page.mouse.move(300, 500);
    await s.page.mouse.down();
    await s.page.mouse.move(380, 560, { steps: 5 });
    await s.page.mouse.up();
    var second = await finish(s.page, 'done');
    assert.deepEqual(await shapesIn(s.page, second.svg), [['rectangle', ''], ['text', 'Hello drawing'], ['ellipse', '']]);
    assert.doesNotMatch(second.svg, /filter="[^"]*invert/, 'the stored figure is drawn light whatever the theme it was edited in');

    // Word and LaTeX take PNG: the bundle makes one from the SVG's own scene.
    var png = await s.page.evaluate(function (svg) {
      return window.WriteOnDrawing.toPng(svg, { scale: 2 }).then(function (blob) {
        return blob.arrayBuffer().then(function (buf) { return { type: blob.type, magic: Array.from(new Uint8Array(buf).slice(0, 4)), size: blob.size }; });
      });
    }, second.svg);
    assert.deepEqual([png.type, png.magic], ['image/png', [0x89, 0x50, 0x4e, 0x47]]);
    assert.ok(png.size > 2000);

    assert.deepEqual(s.seen.requests, [FILE, new URL('drawing/write-on-drawing.js', FILE).href], 'two files in all: the page and the bundle');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('a drawing made in Virgil keeps its lettering when it is opened and saved again; words added to it are in Excalifont', async function () {
  var old = fs.readFileSync(path.join(__dirname, 'fixtures', 'drawing-virgil.svg'), 'utf8');
  var s = await openPage(FILE, 'file:');
  try {
    await loadBundle(s.page);
    await openDrawing(s.page, { svg: old });
    await s.page.keyboard.press('t');
    await s.page.mouse.click(300, 550);
    await s.page.keyboard.type('Added since');
    await s.page.keyboard.press('Escape');
    var saved = await finish(s.page, 'done');
    var faces = await s.page.evaluate(function (svg) {
      return Array.from(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('text')).map(function (t) {
        return [t.textContent, t.getAttribute('font-family').split(',')[0]];
      });
    }, saved.svg);
    assert.deepEqual(faces, [['Made in Virgil', 'Virgil'], ['Added since', 'Excalifont']]);
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('Cancel gives null and leaves nothing behind; a drawing can be opened inside a place the page gives it; only one at a time', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    await loadBundle(s.page);
    await s.page.evaluate(function () {
      var host = document.createElement('div');
      host.id = 'woDrawingPlace';
      host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px;z-index:99999';
      document.body.appendChild(host);
    });
    await openDrawing(s.page, { hostId: 'woDrawingPlace', labels: { done: 'Insert figure', cancel: 'Back to the draft', canvas: 'Figure' } });
    assert.equal(await s.page.evaluate(function () { return document.querySelector('#woDrawingPlace > .wo-drawing:not(.wo-drawing--overlay) canvas.interactive').getAttribute('aria-label'); }), 'Figure');
    assert.deepEqual(await s.page.evaluate(function () {
      return Array.from(document.querySelectorAll('[data-wo-drawing]')).map(function (b) { return b.textContent; });
    }), ['Back to the draft', 'Insert figure'], 'the page words the two buttons');
    assert.match(await s.page.evaluate(function () { return window.WriteOnDrawing.open({}).then(function () { return 'opened'; }, function (err) { return err.message; }); }), /already open/);
    await drawBoxAndWords(s.page, 'Thrown away');
    assert.equal(await finish(s.page, 'cancel'), null);
    assert.equal(await s.page.evaluate(function () { return document.getElementById('woDrawingPlace').children.length; }), 0);
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('at a phone\'s width Done and Cancel are whole and at least 36 px tall, in a bar of their own above the canvas', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    await s.page.setViewportSize({ width: 390, height: 844 });
    await loadBundle(s.page);
    await openDrawing(s.page, { theme: 'dark' });
    var seen = await s.page.evaluate(function () {
      var canvas = document.querySelector('.wo-drawing canvas.interactive').getBoundingClientRect();
      return {
        dark: document.querySelector('.wo-drawing').classList.contains('wo-drawing--dark'),
        canvasTop: canvas.top,
        buttons: Array.from(document.querySelectorAll('.wo-drawing__bar [data-wo-drawing]')).map(function (b) {
          var r = b.getBoundingClientRect();
          return { name: b.textContent, left: r.left, right: r.right, bottom: r.bottom, height: r.height };
        })
      };
    });
    assert.equal(seen.dark, true);
    assert.deepEqual(seen.buttons.map(function (b) { return b.name; }), ['Cancel', 'Done']);
    seen.buttons.forEach(function (b) {
      assert.ok(b.left >= 0 && b.right <= 390, b.name + ' is inside the window (' + b.left + ' to ' + b.right + ')');
      assert.ok(b.height >= 36, b.name + ' is ' + b.height + ' px tall');
      assert.ok(b.bottom <= seen.canvasTop, b.name + ' is above the canvas, not over it');
    });
    assert.equal(await finish(s.page, 'cancel'), null);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('the bare page shows a stored drawing and can make its PNG with no bundle at all', async function () {
  var made = await openPage(FILE, 'file:');
  var svg;
  try {
    await loadBundle(made.page);
    await openDrawing(made.page);
    await drawBoxAndWords(made.page, 'Seen anywhere');
    svg = (await finish(made.page, 'done')).svg;
  } finally {
    await made.context.close();
  }
  var bare = await openPage(FILE, 'file:');
  try {
    var shown = await bare.page.evaluate(async function (text) {
      var img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
      await img.decode();
      var canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth * 2;
      canvas.height = img.naturalHeight * 2;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      var data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      var inked = 0;
      for (var i = 0; i < data.length; i += 4) if (data[i] < 128) inked += 1;
      return { bundle: typeof window.WriteOnDrawing, width: img.naturalWidth, png: canvas.toDataURL('image/png').slice(0, 22), inked: inked };
    }, svg);
    assert.equal(shown.bundle, 'undefined');
    assert.ok(shown.width > 100);
    assert.equal(shown.png, 'data:image/png;base64,', 'an SVG with its fonts inside it does not taint the canvas');
    assert.ok(shown.inked > 500, 'the strokes are drawn (' + shown.inked + ' dark pixels)');
    assert.deepEqual(bare.seen.requests, [FILE]);
    assert.deepEqual(bare.seen.problems, []);
  } finally {
    await bare.context.close();
  }
});

test('served by the hosted app, the bundle comes from its own origin and draws and exports under the Content-Security-Policy as it stands', async function () {
  var s = await openPage(app.running.url + '/', app.running.url);
  try {
    await loadBundle(s.page);
    await openDrawing(s.page);
    await drawBoxAndWords(s.page, 'Hosted');
    var result = await finish(s.page, 'done');
    assert.deepEqual(await shapesIn(s.page, result.svg), [['rectangle', ''], ['text', 'Hosted']]);
    assert.match(result.svg, /@font-face/);
    assert.equal(await s.page.evaluate(function (svg) { return window.WriteOnDrawing.toPng(svg).then(function (blob) { return blob.type; }); }, result.svg), 'image/png');

    var served = await s.page.request.get(app.running.url + '/drawing/write-on-drawing.js');
    assert.equal(served.headers()['content-type'], 'text/javascript; charset=utf-8');
    assert.match(served.headers()['content-security-policy'], /script-src 'self' 'unsafe-inline'.*connect-src 'self'/, 'the policy is the one the page already had');
    assert.ok(s.seen.requests.indexOf(app.running.url + '/drawing/write-on-drawing.js') !== -1);
    assert.deepEqual(s.seen.requests.filter(function (r) { return /\/drawing\//.test(r); }), [app.running.url + '/drawing/write-on-drawing.js'], 'one request for the whole canvas');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, [], 'no Content-Security-Policy violation, no error');
  } finally {
    await s.context.close();
  }
});
