'use strict';

// Read aloud that leaves a list (writing help, item 7, issue #22) in real Chromium: layout and
// focus, not speech. Chromium's own voice list may be empty in CI, so the page's speechSynthesis is
// given a list (one network voice, two on the device, one with a long name) and says nothing. At a
// desktop's and a phone's width: Read from here opens the Ear Pass bar on screen with its voice
// picker, which offers the device's voices only, keeps focus when a voice is chosen, and keeps the
// choice across a reload; a stumble marked is a Lab card on screen; Settings' picker fits Settings.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var PHONE = { width: 390, height: 844 };
var DESKTOP = { width: 1280, height: 860 };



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
  var context = await app.browser.newContext({ viewport: viewport });
  await context.addInitScript(quietVoices);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(app.baseUrl);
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

test('Esc on the bar’s own button stops the pass and leaves the focus in the page; a reload cancels the speech', async function () {
  var s = await openApp(DESKTOP);
  try {
    await s.page.evaluate(function () {
      window.speechSynthesis.cancel = function () { sessionStorage.setItem('cancels', String(Number(sessionStorage.getItem('cancels') || 0) + 1)); };
      window.WriteOnApp.startEarPass();
    });
    await s.page.focus('#editorContainer .wo-editable'); // the writer's caret
    await s.page.focus('#earPlayPauseBtn');
    await s.page.keyboard.press('Escape');
    var after = await s.page.evaluate(function () {
      return {
        active: window.WriteOnApp.getState().earState.active,
        bar: document.getElementById('earPassBar').checkVisibility(),
        inPage: Boolean(document.activeElement.closest('#editorContainer, #docTitleInput'))
      };
    });
    assert.deepEqual(after, { active: false, bar: false, inPage: true });

    await s.page.evaluate(function () {
      window.WriteOnApp.startEarPass();
      sessionStorage.setItem('cancels', '0');
    });
    await s.page.reload();
    await s.page.waitForSelector('.wo-editable');
    assert.equal(await s.page.evaluate(function () { return sessionStorage.getItem('cancels'); }), '1');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
