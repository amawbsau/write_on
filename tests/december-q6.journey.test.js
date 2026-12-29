'use strict';

// Q6 of stream #259 (OQ-15 B; docs/adr/0077), in Chromium against the real server, measured by pixels and not by
// eye. A writer publishes a draft whose figure is a drawing (the fixture: on the canvas as it comes, a red-edged
// blue box, a dark box and a red picture). What is sent is its PNG, as before, and its SVG with nothing of its
// scene. A reader on light sees it on the page's paper with dark ink; a reader on dark sees it turned as the
// canvas's dark mode turns it, hues kept and the picture not a negative, with no rectangle of its own; the page's
// own switch does the same. A colour the writer gave the canvas is kept, and on dark turned with the ink. The
// preview before publishing shows the same in both. The link preview keeps the PNG. The SVG's own address, opened
// by itself, is under a policy that runs and fetches nothing, and nothing of the scene is served anywhere.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var previewFrame = require('./helpers/preview-frame.js');
var runInvite = require('../server/invite.js').run;

var app = hostedApp();
var SHOTS = process.env.WRITE_ON_SHOTS || '';
var DRAWN = fs.readFileSync(path.join(__dirname, 'fixtures', 'drawing-as-main.svg'), 'utf8');
var YELLOW = DRAWN.replace('height="170" fill="#ffffff"', 'height="170" fill="#ffec99"');
// Points of the fixture, in its own 260 by 170: nothing drawn, the dark box's edge, the blue fill, the red edge, the picture.
var AT = { ground: [125, 85], ink: [150, 40], fill: [60, 40], red: [10, 40], picture: [180, 130] };
var PAPER = { light: [255, 255, 248], dark: [24, 25, 27] };

function shot(target, name) {
  return SHOTS ? target.screenshot({ path: path.join(SHOTS, name) }) : target.screenshot();
}

function light(rgb) { return (rgb[0] + rgb[1] + rgb[2]) / 3; }
function reddest(rgb) { return rgb[0] > rgb[1] + 40 && rgb[0] > rgb[2] + 40; }

/** The one writer of this file: joined by an invitation with a passkey, their codes put away. */
async function join() {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
  var page = await context.newPage();
  var seen = { problems: [], requests: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('request', function (req) {
    if (!/^(data|blob|about):/.test(req.url())) seen.requests.push({ method: req.method(), url: req.url(), body: req.postData() });
  });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Hazel Marsh');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.keyboard.press('Escape');
  return { context: context, page: page, seen: seen, cdp: cdp };
}

function sent(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pageSent; });
}

/** A new draft whose one figure is this stored drawing, with Publish open on the drafti.ng page tab. */
async function draftAtPageTab(page, title, svg) {
  await page.evaluate(function (o) {
    var piece = window.WriteOnCore.parseWorkingMarkdown('# ' + o.title + '\n\nA figure.\n\n![Figure 1](wo-img://d1)\n\nAnd after it.\n', { title: o.title });
    piece.meta.images = { d1: { dataUri: window.WriteOnDrawings.dataUri(o.svg), filename: 'drawing-1.svg', alt: 'Figure 1' } };
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, { title: title, svg: svg });
  await page.waitForSelector('#editorContainer .wo-inline-image[data-drawing] img');
  await page.click('#publishModalBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await page.click('#pubTabPage');
}

/** The colour of a screen at a point, [r, g, b]: a one-pixel picture, read on the writer's page (a reader's page runs no script). */
async function pixel(target, decoder, x, y) {
  var taken = await target.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  return decoder.evaluate(function (uri) {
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
  }, 'data:image/png;base64,' + taken.toString('base64'));
}

/** Where an element of a document that runs no script is, through the browser's own tools: { x, y, width }, scrolled into view. */
async function boxOf(cdp, rootId, selector) {
  var node = await cdp.send('DOM.querySelector', { nodeId: rootId, selector: selector });
  assert.ok(node.nodeId, 'the page has ' + selector);
  await cdp.send('DOM.scrollIntoViewIfNeeded', { nodeId: node.nodeId });
  var quad = (await cdp.send('DOM.getBoxModel', { nodeId: node.nodeId })).model.content;
  return { x: quad[0], y: quad[1], width: quad[2] - quad[0] };
}

/** The drawing's pixels at the fixture's points, once it has been drawn (an image comes a moment after its page). */
async function pixelsAt(target, decoder, where) {
  var out = {};
  for (var tries = 0; tries < 50; tries += 1) {
    var box = await where();
    for (var name of Object.keys(AT)) out[name] = await pixel(target, decoder, box.x + AT[name][0] * box.width / 260, box.y + AT[name][1] * box.width / 260);
    if (reddest(out.red)) return out;
    await new Promise(function (resolve) { setTimeout(resolve, 100); });
  }
  return out;
}

/** A reader with no session, on light or dark: the page at `address`, what it asked for, and its drawing's pixels. */
async function reader(w, address, scheme) {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: scheme });
  var page = await context.newPage();
  var asked = [];
  page.on('request', function (req) { if (!/^data:/.test(req.url())) asked.push(req.url().replace(app.origin, '')); });
  var res = await page.goto(address);
  var cdp = await context.newCDPSession(page);
  var r = { context: context, page: page, asked: asked, status: res.status(), headers: res.headers(), html: await res.text() };
  r.pixels = function (selector) {
    return pixelsAt(page, w.page, async function () {
      return boxOf(cdp, (await cdp.send('DOM.getDocument', { depth: 0 })).root.nodeId, selector);
    });
  };
  /** The page's own switch, by the mouse: the page runs no script, so nothing is clicked for it. */
  r.choose = async function (theme) {
    var box = await boxOf(cdp, (await cdp.send('DOM.getDocument', { depth: 0 })).root.nodeId, 'label[for="wo-theme-' + theme + '"]');
    await page.mouse.click(box.x + 5, box.y + 5);
  };
  return r;
}

/**
 * The preview's drawing, read in its frame. A sandboxed frame may be in the page's process (its boxes are then the
 * page's own) or in one of its own (they are the frame's, which the tab draws smaller: a desk's width in the dialog).
 */
function previewPixels(w, selector) {
  return pixelsAt(w.page, w.page, async function () {
    await w.page.locator('#pagePreviewFrame').scrollIntoViewIfNeeded();
    var frame = await w.page.locator('#pagePreviewFrame').boundingBox();
    var by = frame.width / await w.page.locator('#pagePreviewFrame').evaluate(function (el) { return el.offsetWidth; });
    return previewFrame.inFrame(w, async function (cdp, root) {
      var box = await boxOf(cdp, root.nodeId, selector);
      return cdp === w.cdp ? box : { x: frame.x + box.x * by, y: frame.y + box.y * by, width: box.width * by };
    });
  });
}

function asLight(seen, paper, what) {
  assert.deepEqual(seen.ground, paper, what + ': where nothing is drawn the paper shows, ' + seen.ground);
  assert.ok(light(seen.ink) < 70, what + ': dark ink, ' + seen.ink);
  assert.ok(reddest(seen.red) && reddest(seen.picture) && seen.fill[2] > seen.fill[0], what + ': red, blue and the picture as drawn, ' + JSON.stringify(seen));
}

function asDark(seen, paper, what) {
  assert.deepEqual(seen.ground, paper, what + ': where nothing is drawn the dark paper shows, with no rectangle of the drawing\'s own, ' + seen.ground);
  assert.ok(light(seen.ink) > 180, what + ': light ink, ' + seen.ink);
  assert.ok(reddest(seen.red), what + ': the red edge is still red, ' + seen.red);
  assert.ok(seen.fill[2] > seen.fill[0], what + ': the fill is still blue, ' + seen.fill);
  assert.ok(reddest(seen.picture), what + ': the picture is not a negative, ' + seen.picture);
}

function svgSent(uri) {
  return Buffer.from(uri.split(',')[1], 'base64').toString('utf8');
}

test('a drawing on a published page follows the reader\'s light or dark; its PNG still goes where an SVG cannot; nothing of its scene is served', async function () {
  var w = await join();
  var page = w.page;

  // The preview before publishing: as the page will be, in light and in dark, with nothing sent.
  await draftAtPageTab(page, 'On paper', DRAWN);
  await page.fill('#pageHandleInput', 'hazel');
  await page.waitForLoadState('networkidle');
  var before = w.seen.requests.length;
  await page.click('#pagePreviewBtn');
  await sent(page);
  await page.waitForSelector('#pagePreview:not(.wo-hidden)');
  asLight(await previewPixels(w, '.wo-drawing-light img'), PAPER.light, 'the preview on light');
  await shot(page.locator('#pagePreviewFrame'), 'q6-preview-light.png');
  await page.emulateMedia({ colorScheme: 'dark' });
  asDark(await previewPixels(w, '.wo-drawing-dark img'), PAPER.dark, 'the preview on dark');
  await shot(page.locator('#pagePreviewFrame'), 'q6-preview-dark.png');
  await page.emulateMedia({ colorScheme: 'light' });
  assert.deepEqual(w.seen.requests.slice(before).filter(function (r) { return !/\/drawing\//.test(r.url); }), [], 'the preview asks the server for nothing but the canvas\'s own file, for the PNG');
  await page.click('#pagePreviewCloseBtn');

  // Published: the PNG as before, and the SVG beside it, the picture alone.
  await page.click('#pagePublishBtn');
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var address = await page.textContent('#pageAddressLink');
  var body = JSON.parse(w.seen.requests.filter(function (r) { return r.method === 'POST' && r.url === app.origin + '/api/pages'; })[0].body);
  assert.match(body.images.d1, /^data:image\/png;base64,/);
  assert.deepEqual(Object.keys(body.drawings), ['d1']);
  assert.deepEqual(Object.keys(body.drawings.d1), ['svg', 'dark'], 'it holds a picture, so a second for a dark page');
  [svgSent(body.drawings.d1.svg), svgSent(body.drawings.d1.dark), body.html].forEach(function (text) {
    assert.doesNotMatch(text, /payload|metadata|excalidraw|<!--/i, 'nothing of the scene is sent for the page');
  });
  assert.equal(await page.evaluate(function () { return window.WriteOnDrawings.isDrawing(window.WriteOnApp.getDoc().meta.images.d1); }), true, 'the draft keeps its drawing, scene and all');

  // A reader on light: on the page's paper, dark ink. Only the page and its SVGs are asked for.
  var onLight = await reader(w, address, 'light');
  assert.equal(onLight.status, 200);
  var m = /<picture class="wo-drawing wo-drawing-light"><source type="image\/svg\+xml" srcset="(\/@\/images\/[0-9a-f]{64}\.svg)"\/><img src="(\/@\/images\/[0-9a-f]{64}\.png)" alt="Figure 1" loading="lazy"\/><\/picture><picture class="wo-drawing wo-drawing-dark"><source type="image\/svg\+xml" srcset="(\/@\/images\/[0-9a-f]{64}\.svg)"\/>/.exec(onLight.html);
  assert.ok(m, onLight.html);
  assert.doesNotMatch(onLight.html, /payload|metadata|excalidraw/i);
  assert.ok(onLight.html.includes('<meta property="og:image" content="' + app.origin + m[2] + '" />'), 'a link preview gets the PNG');
  asLight(await onLight.pixels('.wo-drawing-light img'), PAPER.light, 'a reader on light');
  await shot(onLight.page, 'q6-page-light.png');
  // Chromium also fetches the picture it does not show (the one for a dark page): both SVGs, never the PNG.
  assert.deepEqual(onLight.asked.slice().sort(), [address.replace(app.origin, ''), m[1], m[3]].sort(), 'the SVGs and not the PNG, and nothing else');
  // The page's own switch to Dark, then back.
  await onLight.choose('dark');
  asDark(await onLight.pixels('.wo-drawing-dark img'), PAPER.dark, 'switched to Dark');
  await onLight.choose('light');
  asLight(await onLight.pixels('.wo-drawing-light img'), PAPER.light, 'switched back to Light');
  await onLight.context.close();

  // A reader on dark.
  var onDark = await reader(w, address, 'dark');
  asDark(await onDark.pixels('.wo-drawing-dark img'), PAPER.dark, 'a reader on dark');
  await shot(onDark.page, 'q6-page-dark.png');
  assert.deepEqual(onDark.asked.slice().sort(), [address.replace(app.origin, ''), m[1], m[3]].sort(), 'the same files, and nothing else');
  await onDark.choose('light');
  asLight(await onDark.pixels('.wo-drawing-light img'), PAPER.light, 'a reader on dark who chooses Light');
  await onDark.context.close();

  // The SVG's own address, opened by itself: an image, under a policy that runs and fetches nothing; the PNG is still served.
  for (var file of [m[1], m[3]]) {
    var alone = await reader(w, app.origin + file, 'light');
    assert.equal(alone.status, 200);
    assert.equal(alone.headers['content-type'], 'image/svg+xml');
    assert.equal(alone.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox");
    assert.equal(alone.headers['x-content-type-options'], 'nosniff');
    assert.doesNotMatch(alone.html, /payload|metadata|excalidraw|<!--|<script|\son[a-z]+=/i, 'the picture only');
    assert.match(alone.html, /^<svg version="1\.1" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 260 170" width="520" height="340">/);
    assert.deepEqual(alone.asked, [file], 'it asks for nothing');
    await alone.context.close();
  }
  var png = await w.context.request.get(app.origin + m[2]);
  assert.deepEqual([png.status(), png.headers()['content-type']], [200, 'image/png']);
  await page.click('#closePublishModalBtn');

  // A colour the writer gave the canvas: kept on light; on dark turned with the ink, as the canvas shows it.
  await draftAtPageTab(page, 'On yellow', YELLOW);
  await page.click('#pagePublishBtn');
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var yellow = await page.textContent('#pageAddressLink');
  assert.notEqual(yellow, address);
  var yLight = await reader(w, yellow, 'light');
  var kept = await yLight.pixels('.wo-drawing-light img');
  assert.deepEqual(kept.ground, [255, 236, 153], 'the colour chosen, exactly');
  assert.ok(light(kept.ink) < 70);
  await yLight.context.close();
  var yDark = await reader(w, yellow, 'dark');
  var turned = await yDark.pixels('.wo-drawing-dark img');
  assert.ok(light(turned.ground) < 90 && JSON.stringify(turned.ground) !== JSON.stringify(PAPER.dark), 'turned with the ink: a dark ground of its own, ' + turned.ground);
  assert.ok(light(turned.ink) > 180 && reddest(turned.picture), 'light ink, the picture as it is: ' + JSON.stringify(turned));
  await shot(yDark.page, 'q6-page-yellow-dark.png');
  await yDark.context.close();

  assert.deepEqual(w.seen.problems, []);
  await w.context.close();
});
