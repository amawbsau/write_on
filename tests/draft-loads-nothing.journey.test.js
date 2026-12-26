'use strict';

// A draft loads nothing, in real Chromium (docs/adr/0083). A draft that names pictures kept elsewhere
// by every form of address, in every place a draft can hold one, with a drawing and a board that hold
// other pages, is opened, shown in every view, previewed, printed and exported; nothing but the app's
// own files is asked for, a server that waits to be asked hears nothing, and no policy refuses
// anything, because the page never asks. The page is opened as a file, served as the iPad app is, and
// served by the hosted app. Then the page's policy on its own: with the page made to ask, it refuses.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');
var elsewhere = require('./helpers/elsewhere-draft.js');
var inFrame = require('./helpers/preview-frame.js').inFrame;
var runInvite = require('../server/invite.js').run;

var hosted = kit.hostedApp();
var served = kit.staticPage();
var PAGE = path.resolve(__dirname, '..', 'write_on.html');
var FILE = pathToFileURL(PAGE).href;
var LEFT_OUT = /^This (drawing|board) held another page, or a picture that is not in the draft\./;
var ear;

test.before(async function () { ear = await elsewhere.listener(); });
test.after(function () { ear.close(); });

/** A page of the app at `url`, watched: everything it asks for that isn't data, and everything that went wrong. */
async function open(browser, url, options) {
  var context = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }, options));
  var page = await context.newPage();
  var seen = { requests: [], problems: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!/^(data|blob|about):/.test(req.url())) seen.requests.push(req.url()); });
  await page.goto(url);
  if (url !== 'about:blank') await page.waitForSelector('.wo-editable');
  return { context: context, page: page, seen: seen };
}

/** Every picture the page draws from anything but data, and how many it says are not loaded. */
function pictures(page) {
  return page.evaluate(function () {
    var srcs = Array.from(document.querySelectorAll('img, image, source, iframe')).map(function (n) { return n.currentSrc || n.src || n.getAttribute('href') || ''; });
    return { away: srcs.filter(function (s) { return !/^data:image\//.test(s); }), said: document.querySelectorAll('.wo-inline-image-missing').length };
  });
}

function click(page, id) { return page.evaluate(function (name) { document.getElementById(name).click(); }, id); }
function storedDrawing(page) { return page.evaluate(function () { return window.WriteOnApp.getDoc().meta.images.drawn.dataUri; }); }
function storedBoard(page) { return page.evaluate(function () { return JSON.stringify(window.WriteOnApp.getDoc().meta.board); }); }
function working(page) { return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()); }); }

/** The draft in every view, its takes, its cells, Overflow, on paper, and exported. Gives what was exported. */
async function goThrough(page) {
  for (var view of ['write', 'edits', 'review', 'skim']) {
    await page.evaluate(function (mode) { window.WriteOnApp.setViewMode(mode); }, view);
    var seen = await pictures(page);
    assert.deepEqual(seen.away, [], view);
    assert.ok(view === 'skim' || seen.said > 25, view + ' says where they are (' + seen.said + ')');
  }
  await page.evaluate(function () { window.WriteOnApp.setViewMode('review'); });
  await page.evaluate(function () { document.querySelector('.wo-alt').click(); });
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  await page.keyboard.press('Escape');
  await page.focus('.wo-cell[data-r="1"][data-c="0"]');
  await page.focus('.wo-cell[data-r="1"][data-c="1"]');
  await page.focus('.wo-editable');
  await click(page, 'overflowToggleBtn');
  await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
  await page.evaluate(function () { window.dispatchEvent(new Event('beforeprint')); });
  await page.emulateMedia({ media: 'print' });
  await page.pdf();
  await page.emulateMedia({ media: null });
  await page.evaluate(function () { window.dispatchEvent(new Event('afterprint')); });
  assert.deepEqual((await pictures(page)).away, []);
  var files = {};
  for (var id of ['fileSaveHtmlBtn', 'fileSaveDocxBtn', 'fileSaveTexBtn']) {
    var waiting = page.waitForEvent('download');
    await click(page, id);
    files[id] = fs.readFileSync(await (await waiting).path());
  }
  return files;
}

/** The drawing and the board opened and left: each says what it left out, and is stored as it was. */
async function openPlaces(page) {
  var drawing = await storedDrawing(page);
  var board = await storedBoard(page);
  await page.evaluate(function () { document.querySelector('.wo-inline-image[data-img-id="drawn"]').click(); });
  await click(page, 'imgEditDrawingBtn');
  await page.waitForSelector('#drawingHost canvas.interactive');
  assert.match(await page.textContent('#drawingNote'), LEFT_OUT);
  assert.equal(await page.locator('iframe').count(), 0);
  await page.click('#drawingHost [data-wo-drawing="cancel"]');
  await page.waitForSelector('#drawingView', { state: 'hidden' });
  assert.equal(await storedDrawing(page), drawing, 'opening it wrote nothing');
  assert.deepEqual(await page.evaluate(function (svg) {
    return window.WriteOnDrawing.sceneOf(svg).then(function (scene) {
      return { kinds: scene.elements.map(function (e) { return e.type; }), inside: scene.elements[0].frameId, link: scene.elements[0].link, files: Object.keys(scene.files) };
    });
  }, elsewhere.drawing(ear.origin)), { kinds: ['rectangle', 'image'], inside: null, link: ear.origin + '/followed', files: [] }, 'the rest of the drawing is kept, its link too');

  await click(page, 'boardBtn');
  await page.waitForSelector('#boardHost .wo-drawing[data-wo-view]');
  await page.waitForFunction(function () { return /left out/.test(document.getElementById('boardNote').textContent); });
  assert.match(await page.textContent('#boardNote'), LEFT_OUT);
  assert.equal(await page.locator('iframe').count(), 0);
  await page.waitForTimeout(1800); // past the moment a changed board is stored
  await page.click('#boardCloseBtn');
  assert.equal(await storedBoard(page), board, 'opening it wrote nothing');
}

async function wholeDraft(browser, url, home) {
  var s = await open(browser, url);
  try {
    await elsewhere.seed(s.page, ear.origin);
    var before = await working(s.page);
    var files = await goThrough(s.page);
    var html = files.fileSaveHtmlBtn.toString('utf8');
    elsewhere.addresses(ear.origin).forEach(function (address) { assert.ok(html.includes('<img src="' + address + '"'), 'the HTML export keeps ' + address); });
    assert.ok(html.includes('<img src="' + ear.origin + '/stored.png"'), 'and a stored picture’s');
    await openPlaces(s.page);
    assert.equal(await working(s.page), before, 'the working file is the same to the byte');
    await s.page.reload();
    await s.page.waitForSelector('.wo-inline-image-missing');
    assert.deepEqual((await pictures(s.page)).away, []);
    assert.deepEqual(s.seen.requests.filter(function (r) { return r !== url && r !== home + 'drawing/write-on-drawing.js'; }).filter(function (r) { return !r.startsWith(home + 'api/'); }), []);
    assert.deepEqual(ear.asked, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
}

test('opened as a file: every form of address, in every place, asks for nothing', function () {
  return wholeDraft(hosted.browser, FILE, FILE.replace('write_on.html', ''));
});

test('served by the hosted app: the same', function () {
  return wholeDraft(hosted.browser, hosted.origin + '/', hosted.origin + '/');
});

test('the page preview draws only what the draft holds, and asks for nothing', async function () {
  var w = await open(hosted.browser, 'about:blank');
  try {
    w.cdp = await w.context.newCDPSession(w.page);
    await w.cdp.send('WebAuthn.enable');
    await w.cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
    });
    await w.page.goto(runInvite(hosted.env, [], function () {}).url);
    await w.page.waitForSelector('.wo-editable');
    await w.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
    await w.page.fill('#accountName', 'Writer');
    await w.page.click('#accountRegisterBtn');
    await w.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
    await w.page.click('#accountCodesDoneBtn');
    await w.page.keyboard.press('Escape');
    await elsewhere.seed(w.page, ear.origin);
    await w.page.click('#publishModalBtn');
    await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
    await w.page.click('#pubTabPage');
    await w.page.click('#pagePreviewBtn');
    var found = await inFrame(w, async function (cdp, root) {
      var out = { away: [], said: 0 };
      (function walk(node) {
        var src = (node.attributes || [])[(node.attributes || []).indexOf('src') + 1];
        if (node.nodeName === 'IMG' && !/^data:image\//.test(src)) out.away.push(src);
        if (node.nodeType === 3 && /not loaded here/.test(node.nodeValue)) out.said += 1;
        (node.children || []).forEach(walk);
      })(root);
      return out;
    });
    assert.deepEqual(found.away, []);
    assert.ok(found.said > 15, 'it says where they are (' + found.said + ')');
    assert.deepEqual(ear.asked, []);
    assert.deepEqual(w.seen.requests.filter(function (r) { return !r.startsWith(hosted.origin + '/'); }), []);
    assert.deepEqual(w.seen.problems, []);
  } finally {
    await w.context.close();
  }
});

test('a link on a shape opens as the draft’s own links do, and a picture put into a drawing still goes in', async function () {
  var s = await open(served.browser, FILE);
  try {
    await s.page.evaluate(function () { window.opened = []; window.open = function (url, target, how) { window.opened.push([url, target, how]); return null; }; });
    await elsewhere.seed(s.page, ear.origin);
    await s.page.evaluate(function () { document.querySelector('.wo-inline-image[data-img-id="drawn"]').click(); });
    await click(s.page, 'imgEditDrawingBtn');
    await s.page.waitForSelector('#drawingHost canvas.interactive');
    await s.page.waitForTimeout(400);
    await s.page.keyboard.press('Control+a');
    await s.page.keyboard.press('Escape');
    var box = await s.page.evaluate(function () {
      var canvas = document.querySelector('#drawingHost canvas.interactive').getBoundingClientRect();
      return { x: canvas.left, y: canvas.top, width: canvas.width, height: canvas.height };
    });
    // The box alone, found by selecting across the canvas's middle: its link's box opens on it.
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.page.keyboard.press('Tab');
    for (var y = 0.2; y < 0.8 && !(await s.page.locator('.excalidraw-hyperlinkContainer-link').count()); y += 0.04) {
      for (var x = 0.3; x < 0.7 && !(await s.page.locator('.excalidraw-hyperlinkContainer-link').count()); x += 0.04) await s.page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    }
    await s.page.locator('.excalidraw-hyperlinkContainer-link').click();
    await s.page.locator('.excalidraw-hyperlinkContainer-link').click({ button: 'middle' });
    assert.deepEqual(await s.page.evaluate(function () { return window.opened; }), [[ear.origin + '/followed', '_blank', 'noopener']]);
    assert.equal(s.context.pages().length, 1, 'a middle click opens nothing of its own');

    // A picture larger than a drawing keeps is made smaller, in a worker, on its way in.
    await s.page.evaluate(async function () {
      var canvas = document.createElement('canvas');
      canvas.width = 2000; canvas.height = 1500;
      canvas.getContext('2d').fillRect(0, 0, 1500, 900);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
      var data = new DataTransfer();
      data.items.add(new File([blob], 'large.png', { type: 'image/png' }));
      var host = document.querySelector('#drawingHost .excalidraw');
      host.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: 500, clientY: 400, dataTransfer: data }));
    });
    await s.page.waitForTimeout(1500);
    await s.page.click('#drawingHost [data-wo-drawing="done"]');
    await s.page.waitForSelector('#drawingView', { state: 'hidden' });
    var kept = await s.page.evaluate(function () {
      return window.WriteOnDrawing.sceneOf(window.WriteOnDrawings.svgOf(window.WriteOnApp.getDoc().meta.images.drawn.dataUri)).then(function (scene) {
        return Object.keys(scene.files).map(function (id) { return scene.files[id].dataURL.slice(0, 11); });
      });
    });
    assert.deepEqual(kept, ['data:image/']);
    assert.deepEqual(ear.asked, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

/** The page made to ask for each kind of thing: what the policy refused. */
function askForEverything(page, origin) {
  return page.evaluate(async function (home) {
    var refused = {};
    document.addEventListener('securitypolicyviolation', function (ev) { refused[ev.effectiveDirective] = true; });
    function add(tag, more) { document.body.appendChild(Object.assign(document.createElement(tag), more)); }
    add('img', { src: home + '/asked.png' });
    add('iframe', { src: home + '/asked' });
    add('video', { src: home + '/asked.mp4' });
    add('object', { data: home + '/asked.svg' });
    add('link', { rel: 'stylesheet', href: home + '/asked.css' });
    add('script', { src: home + '/asked.js' });
    add('script', { textContent: 'window.ranInline = true;' });
    add('style', { textContent: '@font-face{font-family:Asked;src:url(' + home + '/asked.woff2)} body{background-image:url(' + home + '/asked-bg.png)} *{font-family:Asked}' });
    document.body.insertAdjacentHTML('beforeend', '<button id="askedInline" onclick="window.ranInline = true">x</button>');
    document.getElementById('askedInline').click();
    await new Promise(function (resolve) { setTimeout(resolve, 800); });
    return { refused: Object.keys(refused).sort(), ran: Boolean(window.ranInline) };
  }, origin);
}

test('the page’s own policy refuses what a page could ask for, opened as a file and served', async function () {
  for (var url of [FILE, served.baseUrl, hosted.origin + '/']) {
    var s = await open(url === FILE ? hosted.browser : served.browser, url);
    try {
      var asked = await askForEverything(s.page, ear.origin);
      assert.deepEqual(asked, { refused: ['font-src', 'frame-src', 'img-src', 'media-src', 'object-src', 'script-src-attr', 'script-src-elem', 'style-src-elem'], ran: false }, url);
      assert.deepEqual(ear.asked, []);
    } finally {
      await s.context.close();
    }
  }
  kit.expectRefusals();
});

test('a copy in Scriptable, which adds its script at the head’s end, still runs it under the policy', async function () {
  var source = require('../scripts/build-ipad-scriptable.js').buildScriptableScriptSource();
  assert.match(source, /rawHtml\.replace\(headClose, injectedTag/);
  var context = await served.browser.newContext();
  var page = await context.newPage();
  await page.setContent(fs.readFileSync(PAGE, 'utf8').replace('</head>', '<script>window.fromScriptable = true;</script>\n</head>'));
  await page.waitForSelector('.wo-editable');
  assert.equal(await page.evaluate(function () { return window.fromScriptable; }), true);
  await context.close();
});
