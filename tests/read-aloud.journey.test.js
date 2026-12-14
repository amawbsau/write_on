'use strict';

// Read aloud that leaves a list (writing help, item 7, issue #22) in real Chromium: layout and
// focus, not speech. Chromium's own voice list may be empty in CI, so the page's speechSynthesis is
// given a list (one network voice, two on the device, one with a long name) and says nothing. At a
// desktop's and a phone's width: Read from here opens the Ear Pass bar on screen with its voice
// picker, which offers the device's voices only, keeps focus when a voice is chosen, and keeps the
// choice across a reload; a stumble marked is a Lab card on screen; Settings' picker fits Settings.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var PHONE = { width: 390, height: 844 };
var DESKTOP = { width: 1280, height: 860 };

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The page's voices, given before it loads; speaking does nothing. */
function quietVoices() {
  var voices = [
    { name: 'Google UK English Female', lang: 'en-GB', localService: false, default: false, voiceURI: 'google-uk' },
    { name: 'Daniel', lang: 'en-GB', localService: true, default: true, voiceURI: 'daniel' },
    { name: 'Samantha (Enhanced, very long on-device voice name)', lang: 'en-US', localService: true, default: false, voiceURI: 'samantha' }
  ];
  if (window.speechSynthesis) {
    window.speechSynthesis.getVoices = function () { return voices; };
    window.speechSynthesis.speak = function () {};
  }
}

async function openApp(viewport) {
  var context = await browser.newContext({ viewport: viewport });
  await context.addInitScript(quietVoices);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, errors: errors };
}

/** A node's box and whether it is on screen, painted and not clipped by the page's width. */
function placed(page, id) {
  return page.evaluate(function (i) {
    var n = document.getElementById(i);
    var r = n.getBoundingClientRect();
    return {
      shown: !n.closest('.wo-hidden') && n.checkVisibility() && r.width > 0,
      inside: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
      pageScrolls: document.documentElement.scrollWidth > window.innerWidth + 1
    };
  }, id);
}

[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px Read from here opens the bar on screen; its voice picker keeps focus and the choice', async function () {
    var s = await openApp(viewport);
    try {
      var start = await s.page.evaluate(function () {
        var doc = window.WriteOnApp.getDoc();
        var para = doc.blocks.filter(function (b) { return b.type === 'p'; })[1] || doc.blocks[doc.blocks.length - 1];
        window.WriteOnApp.getState().activeBlockId = para.id;
        window.WriteOnApp.readFromHere();
        return para.id;
      });
      assert.ok(start);
      assert.deepEqual(await placed(s.page, 'earPassBar'), { shown: true, inside: true, pageScrolls: false });
      assert.deepEqual(await placed(s.page, 'earVoiceSelect'), { shown: true, inside: true, pageScrolls: false });
      var offered = await s.page.evaluate(function () {
        return Array.prototype.map.call(document.getElementById('earVoiceSelect').options, function (o) { return o.value; });
      });
      assert.deepEqual(offered, ['', 'daniel', 'samantha'], 'automatic, then the device’s own voices only');

      await s.page.focus('#earVoiceSelect');
      await s.page.selectOption('#earVoiceSelect', 'samantha');
      var after = await s.page.evaluate(function () {
        return { focused: document.activeElement.id, kept: window.WriteOnApp.getState().settings.readAloudVoice };
      });
      assert.deepEqual(after, { focused: 'earVoiceSelect', kept: 'samantha' });
      await s.page.keyboard.press('Space');
      assert.equal(await s.page.evaluate(function () { return window.WriteOnApp.getState().earState.stumbles.length; }), 0,
        'Space in the picker is the picker’s, not a stumble');

      await s.page.click('#earStumbleBtn');
      await s.page.click('#earStopBtn');
      await s.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      var card = await s.page.evaluate(function () {
        var c = document.querySelector('#labFindingsList [data-lens="stumbles"]');
        if (!c) return null;
        var r = c.getBoundingClientRect();
        var drawer = document.getElementById('labDrawer');
        return { width: r.width > 0, right: r.right <= window.innerWidth, scrolls: drawer.scrollWidth > drawer.clientWidth + 1 };
      });
      assert.deepEqual(card, { width: true, right: true, scrolls: false }, 'the stumble is a Lab card that fits');

      await s.page.waitForTimeout(300);
      await s.page.reload();
      await s.page.waitForSelector('.wo-editable');
      await s.page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
      await s.page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await s.page.click('#settingsTab-writing');
      var setting = await s.page.evaluate(function () {
        var select = document.getElementById('settingReadAloudVoice');
        var modal = document.querySelector('#settingsModal .wo-modal').getBoundingClientRect();
        var r = select.getBoundingClientRect();
        return { value: select.value, fits: r.width > 0 && r.left >= modal.left && r.right <= modal.right && r.right <= window.innerWidth };
      });
      assert.deepEqual(setting, { value: 'samantha', fits: true }, 'kept across a reload, and inside Settings');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
