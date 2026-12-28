'use strict';

var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var zlib = require('node:zlib');
var { chromium } = require('playwright');
var contextSampleFirst = require('./helpers/sample-first.js').contextSampleFirst;

var ROOT = path.resolve(__dirname, '..');
var HTML_URL = 'file://' + path.join(ROOT, 'write_on.html');
var ARTIFACT_DIR = path.join(ROOT, 'test-results', 'visual');
var USER_DEPS_DICT = path.join(os.homedir(), '.local', 'opt', 'browser-deps', 'Dictionaries', 'en-US-10-1.bdic');

function outShot(filename) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  return path.join(ARTIFACT_DIR, filename);
}

/**
 * Minimal PNG RGBA decoder (supports 8-bit RGB / RGBA non-interlaced PNGs from Chromium).
 */
function decodePngRgba(pngBuf) {
  assert.equal(pngBuf[0], 0x89);
  assert.equal(pngBuf[1], 0x50);
  var offset = 8;
  var width = 0;
  var height = 0;
  var bitDepth = 0;
  var colorType = 0;
  var idatChunks = [];

  while (offset < pngBuf.length) {
    var len = pngBuf.readUInt32BE(offset);
    var type = pngBuf.toString('ascii', offset + 4, offset + 8);
    var data = pngBuf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }

  assert.equal(bitDepth, 8, 'Expected 8-bit PNG');
  assert.ok(colorType === 6 || colorType === 2, 'Expected RGB or RGBA PNG, got colorType=' + colorType);
  var bpp = colorType === 6 ? 4 : 3;
  var raw = zlib.inflateSync(Buffer.concat(idatChunks));
  var stride = width * bpp + 1;
  var rgba = Buffer.alloc(width * height * 4);

  function paeth(a, b, c) {
    var p = a + b - c;
    var pa = Math.abs(p - a);
    var pb = Math.abs(p - b);
    var pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  for (var y = 0; y < height; y += 1) {
    var rowStart = y * stride;
    var filter = raw[rowStart];
    for (var x = 0; x < width * bpp; x += 1) {
      var val = raw[rowStart + 1 + x];
      var a = x >= bpp ? raw[rowStart + 1 + x - bpp] : 0;
      var b = y > 0 ? raw[rowStart - stride + 1 + x] : 0;
      var c = y > 0 && x >= bpp ? raw[rowStart - stride + 1 + x - bpp] : 0;
      var recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff;
      raw[rowStart + 1 + x] = recon;
    }
    for (var px = 0; px < width; px += 1) {
      var dst = (y * width + px) * 4;
      var src = rowStart + 1 + px * bpp;
      rgba[dst] = raw[src];
      rgba[dst + 1] = raw[src + 1];
      rgba[dst + 2] = raw[src + 2];
      rgba[dst + 3] = bpp === 4 ? raw[src + 3] : 255;
    }
  }
  return { width: width, height: height, rgba: rgba };
}

function scanRectPixels(pngDecoded, rect, bgRgb) {
  var x0 = Math.max(0, Math.floor(rect.x));
  var y0 = Math.max(0, Math.floor(rect.y));
  var x1 = Math.min(pngDecoded.width - 1, Math.ceil(rect.x + rect.width));
  var y1 = Math.min(pngDecoded.height - 1, Math.ceil(rect.y + rect.height));
  var harshRedCount = 0;
  var tintedUnderlineCount = 0;
  var distinctRows = {};

  for (var y = y0; y <= y1; y += 1) {
    for (var x = x0; x <= x1; x += 1) {
      var idx = (y * pngDecoded.width + x) * 4;
      var r = pngDecoded.rgba[idx];
      var g = pngDecoded.rgba[idx + 1];
      var b = pngDecoded.rgba[idx + 2];
      if (r > 235 && g < 35 && b < 35) {
        harshRedCount += 1;
      }
      var dr = r - bgRgb[0];
      var dg = g - bgRgb[1];
      var db = b - bgRgb[2];
      var dist = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
      // Warm coral/rose underline or dotted underline pigment against background
      if (dist >= 22 && r > b + 12) {
        tintedUnderlineCount += 1;
        distinctRows[y] = true;
      }
    }
  }
  return {
    harshRedCount: harshRedCount,
    tintedUnderlineCount: tintedUnderlineCount,
    rowCount: Object.keys(distinctRows).length
  };
}

function getPixel(pngDecoded, x, y) {
  var cx = Math.max(0, Math.min(pngDecoded.width - 1, Math.round(x)));
  var cy = Math.max(0, Math.min(pngDecoded.height - 1, Math.round(y)));
  var idx = (cy * pngDecoded.width + cx) * 4;
  return [pngDecoded.rgba[idx], pngDecoded.rgba[idx + 1], pngDecoded.rgba[idx + 2], pngDecoded.rgba[idx + 3]];
}

async function seedUserDataDir() {
  var dir = '/tmp/writeon-pw-profile-' + process.pid + '-' + Date.now();
  fs.mkdirSync(path.join(dir, 'Default'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Dictionaries'), { recursive: true });
  if (fs.existsSync(USER_DEPS_DICT)) {
    fs.copyFileSync(USER_DEPS_DICT, path.join(dir, 'Dictionaries', 'en-US-10-1.bdic'));
    try {
      var chromeDir = path.dirname(chromium.executablePath());
      var chromeDict = path.join(chromeDir, 'Dictionaries');
      if (!fs.existsSync(chromeDict)) {
        fs.symlinkSync(path.dirname(USER_DEPS_DICT), chromeDict);
      }
    } catch (_) {
      // ignore if already linked
    }
  }
  fs.writeFileSync(
    path.join(dir, 'Default', 'Preferences'),
    JSON.stringify({
      spellcheck: { dictionaries: ['en-US'], dictionary: '' },
      browser: { enable_spellchecking: true }
    }),
    'utf8'
  );
  return dir;
}

async function resetAppPage(page) {
  await page.goto(HTML_URL);
  await page.evaluate(function () {
    localStorage.clear();
  });
  await page.reload();
  await page.waitForSelector('.wo-editable');
}

test('Visual Verification Suite in Real Chromium (Scenarios 1-7 + Native Hunspell + Pixel Checks)', async function (t) {
  // Scenario 3's underline check needs Chromium's en-US Hunspell dictionary (npm run setup:visual
  // fetches it). Without it there is no underline to measure, so only that assertion waits for it.
  var hunspellReady = fs.existsSync(USER_DEPS_DICT);
  if (!hunspellReady) {
    t.diagnostic('en-US Hunspell dictionary not installed (' + USER_DEPS_DICT + '): spelling underline pixels not checked');
  }
  var userDataDir = await seedUserDataDir();
  var context = await chromium.launchPersistentContext(userDataDir, {
    channel: process.env.WRITE_ON_CHROMIUM ? undefined : 'chromium',
    executablePath: process.env.WRITE_ON_CHROMIUM || undefined,
    headless: true,
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
    args: ['--no-sandbox', '--enable-spellchecking']
  });
  await contextSampleFirst(context);

  try {
    var page = context.pages()[0] || (await context.newPage());

    // ------------------------------------------------------------------------
    // Scenario 1: Minimal Chrome HUD vs Lab & Overflow Sidebars
    // ------------------------------------------------------------------------
    await resetAppPage(page);
    await page.evaluate(function () {
      window.WriteOnApp.getState().settings.theme = 'jason-midnight';
      window.WriteOnApp.getState().activeStyleGuides = ['orwell', 'economist', 'strunk'];
      var d = window.WriteOnApp.getDoc();
      d.blocks.push(
        window.WriteOnCore.createBlock('p', [
          'Some text that was written in haste and has been ghosted by an editor.'
        ])
      );
      window.WriteOnApp.switchDraft(d.id);
      document.querySelector('#settingTheme input[value="jason-midnight"]').click();
    });
    await lookSettled(page); // the theme is set a frame late, and fades

    await page.click('#chromeToggleBtn');
    await page.keyboard.press('Control+Shift+L');
    await page.waitForSelector('#labDrawer:not(.wo-hidden)');

    // Scroll Lab drawer down so Orwell cards sit near the top-right HUD area
    await page.evaluate(function () {
      var ld = document.getElementById('labDrawer');
      var card = ld.querySelector('.wo-style-card');
      if (card) {
        ld.scrollTop = Math.max(0, card.offsetTop - 8);
      }
    });

    var layout1 = await page.evaluate(function () {
      var minTopRight = document.querySelector('.wo-min-top-right').getBoundingClientRect();
      var labRect = document.getElementById('labDrawer').getBoundingClientRect();
      var hitEl = document.elementFromPoint(labRect.left + 40, minTopRight.top + 10);
      return {
        openDrawers: document.documentElement.getAttribute('data-open-drawers'),
        minRight: minTopRight.right,
        labLeft: labRect.left,
        hitInsideLab: Boolean(hitEl && hitEl.closest('#labDrawer')),
        hitInsideHud: Boolean(hitEl && hitEl.closest('#minimalHud'))
      };
    });
    assert.equal(layout1.openDrawers, '1');
    assert.ok(layout1.minRight <= layout1.labLeft + 1, 'Expected minimal HUD top-right to sit strictly left of Lab sidebar: ' + JSON.stringify(layout1));
    assert.equal(layout1.hitInsideLab, true, 'Expected element over Lab card to belong to Lab drawer, not HUD');
    assert.equal(layout1.hitInsideHud, false);

    await page.screenshot({ path: outShot('visual_check_1_minimal_chrome_lab.png') });

    // Also test opening second drawer (Overflow) shifts HUD cleanly past both drawers
    await page.click('#minOverflowBtn');
    await page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    var layout2 = await page.evaluate(function () {
      var minTopRight = document.querySelector('.wo-min-top-right').getBoundingClientRect();
      var ovRect = document.getElementById('overflowDrawer').getBoundingClientRect();
      return {
        openDrawers: document.documentElement.getAttribute('data-open-drawers'),
        minRight: minTopRight.right,
        ovLeft: ovRect.left
      };
    });
    assert.equal(layout2.openDrawers, '2');
    assert.ok(layout2.minRight <= layout2.ovLeft + 1, 'Expected minimal HUD left of both drawers: ' + JSON.stringify(layout2));

    // ------------------------------------------------------------------------
    // Scenario 2: Right-Click Spellcheck & Real Blink caretRangeFromPoint
    // ------------------------------------------------------------------------
    await resetAppPage(page);
    await page.evaluate(function () {
      document.querySelector('#settingTheme input[value="jason-midnight"]').click();
      var Core = window.WriteOnCore;
      var App = window.WriteOnApp;
      var d = Core.createDocument({
        title: 'Right Click Check',
        blocks: [
          Core.createBlock('h1', ['Right Click Check']),
          Core.createBlock('p', ['I don\u2019t think I really need a label in the sidebar to say when some text has been ghosted.']),
          Core.createBlock('p', ['Forsooth, this paragraph should be passed absolutely antidisestablishentarianism'])
        ]
      });
      App.getState().docs = [d];
      App.switchDraft(d.id);
    });
    await lookSettled(page); // the theme is set a frame late, and fades

    // Click word inside paragraph 1 first so caret is resting in paragraph 1
    var para1Pt = await page.evaluate(function () {
      var r = document.querySelectorAll('.wo-block .wo-editable')[1].getBoundingClientRect();
      return { x: r.left + 80, y: r.top + r.height / 2 };
    });
    await page.mouse.click(para1Pt.x, para1Pt.y);

    // Measure exact coordinates of "antidisestablishentarianism" in paragraph 2 & real right-click
    var misWordPt = await page.evaluate(function () {
      var ed = document.querySelectorAll('.wo-block .wo-editable')[2];
      var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
      var tn = null;
      while ((tn = walker.nextNode())) {
        var idx = tn.nodeValue.indexOf('antidisestablishentarianism');
        if (idx !== -1) {
          var range = document.createRange();
          range.setStart(tn, idx + 4);
          range.setEnd(tn, idx + 12);
          var rect = range.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    });
    assert.ok(misWordPt, 'Could not find misspelled word coordinates');

    await page.mouse.click(misWordPt.x, misWordPt.y, { button: 'right' });
    await page.waitForSelector('#contextMenu:not(.wo-hidden)');
    await page.waitForSelector('#ctxSpellSection:not(.wo-hidden)');

    var ctxCheck = await page.evaluate(function () {
      var sug = document.querySelector('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion');
      return {
        suggestion: sug ? sug.textContent : ''
      };
    });
    assert.equal(ctxCheck.suggestion, 'antidisestablishmentarianism');

    await page.screenshot({ path: outShot('visual_check_2_right_click_spellcheck.png') });

    // Real mouse click on suggestion replaces the misspelled word
    await page.click('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion');
    var afterFixText = await page.evaluate(function () {
      return window.WriteOnApp.getDoc().blocks[2].variants[0];
    });
    assert.ok(afterFixText.includes('antidisestablishmentarianism'));
    assert.ok(!afterFixText.includes('antidisestablishentarianism'));

    // Also test Electron native dictionarySuggestions IPC bridging in real Chromium
    var ipcPage = await context.newPage();
    await ipcPage.addInitScript(function () {
      var spellCb = null;
      window.electronAPI = {
        showNativeContextMenu: function () {},
        addSpellWord: function () {},
        setSpellcheck: function () {},
        onSpellcheckContext: function (cb) { spellCb = cb; },
        windowAction: async function () { return {}; },
        __fireSpellContext: function (payload) { if (spellCb) spellCb(payload); }
      };
    });
    await ipcPage.goto(HTML_URL);
    await ipcPage.evaluate(function () {
      var Core = window.WriteOnCore;
      var App = window.WriteOnApp;
      var d = Core.createDocument({
        title: 'Electron IPC Spellcheck',
        blocks: [Core.createBlock('h1', ['IPC']), Core.createBlock('p', ['Test flurbish word'])]
      });
      App.getState().docs = [d];
      App.switchDraft(d.id);
    });
    var flurbPt = await ipcPage.evaluate(function () {
      var ed = document.querySelectorAll('.wo-block .wo-editable')[1];
      var tn = ed.firstChild;
      var idx = tn.nodeValue.indexOf('flurbish');
      var r = document.createRange();
      r.setStart(tn, idx + 2);
      r.setEnd(tn, idx + 6);
      var rect = r.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
    await ipcPage.mouse.click(flurbPt.x, flurbPt.y, { button: 'right' });
    await ipcPage.evaluate(function () {
      window.electronAPI.__fireSpellContext({
        misspelledWord: 'flurbish',
        suggestions: ['flourish', 'furbish']
      });
    });
    var ipcSugs = await ipcPage.evaluate(function () {
      return Array.from(document.querySelectorAll('#ctxSpellSuggestionsList .wo-ctx-spell-suggestion')).map(function (b) { return b.textContent; });
    });
    assert.ok(ipcSugs.includes('flourish') && ipcSugs.includes('furbish'), 'Expected Electron IPC suggestions merged: ' + JSON.stringify(ipcSugs));
    await ipcPage.close();

    // ------------------------------------------------------------------------
    // Scenario 3: Live Hunspell ::spelling-error Underlines Across 3 Themes
    // ------------------------------------------------------------------------
    await resetAppPage(page);
    await page.evaluate(function () {
      var Core = window.WriteOnCore;
      var App = window.WriteOnApp;
      var d = Core.createDocument({
        title: 'Spellcheck Style Check',
        blocks: [
          Core.createBlock('h1', ['Spellcheck Visual Check']),
          Core.createBlock('p', ['A {completely || utterly} draft'])
        ]
      });
      App.getState().docs = [d];
      App.switchDraft(d.id);
    });

    // Click end of paragraph 1 and type space + misspelled words + valid word to trigger live Blink Hunspell
    var edBox = await page.evaluate(function () {
      var ed = document.querySelectorAll('.wo-block .wo-editable')[1];
      var r = ed.getBoundingClientRect();
      return { x: r.right - 8, y: r.top + r.height / 2 };
    });
    await page.mouse.click(edBox.x, edBox.y);
    await page.keyboard.type(' has antidisestablishentarianism and speling beside valid', { delay: 14 });
    // Move caret back inside valid word or end + Enter then delete or wait for async Hunspell check
    await page.keyboard.type(' prose.', { delay: 14 });
    await new Promise(function (r) { setTimeout(r, 1500); });

    async function captureAndVerifyTheme(themeName, bgRgb) {
      await page.evaluate(function (th) {
        document.querySelector('#settingTheme input[value="' + th + '"]').click();
      }, themeName);
      await lookSettled(page);

      var rect = await page.evaluate(function () {
        var ed = document.querySelectorAll('.wo-block .wo-editable')[1];
        var edRect = ed.getBoundingClientRect();
        var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
        var tn = null;
        var antiRect = null;
        var validRect = null;
        while ((tn = walker.nextNode())) {
          var v = tn.nodeValue;
          var i1 = v.indexOf('antidisestablishentarianism');
          if (i1 !== -1) {
            var r1 = document.createRange();
            r1.setStart(tn, i1);
            r1.setEnd(tn, i1 + 'antidisestablishentarianism'.length);
            antiRect = r1.getBoundingClientRect();
          }
          var i2 = v.indexOf('valid');
          if (i2 !== -1) {
            var r2 = document.createRange();
            r2.setStart(tn, i2);
            r2.setEnd(tn, i2 + 5);
            validRect = r2.getBoundingClientRect();
          }
        }
        return {
          dpr: window.devicePixelRatio || 2,
          edRect: { x: edRect.left, y: edRect.top, width: edRect.width, height: edRect.height },
          antiUnder: {
            x: (antiRect.left - edRect.left) * 2,
            y: (antiRect.bottom - edRect.top - 7) * 2,
            width: antiRect.width * 2,
            height: 16
          },
          validUnder: {
            x: (validRect.left - edRect.left) * 2,
            y: (validRect.bottom - edRect.top - 7) * 2,
            width: validRect.width * 2,
            height: 16
          }
        };
      });

      var pngBuf = await page.locator('.wo-block').nth(1).locator('.wo-editable').screenshot();
      var decoded = decodePngRgba(pngBuf);
      var fullScan = scanRectPixels(decoded, { x: 0, y: 0, width: decoded.width, height: decoded.height }, bgRgb);
      assert.equal(fullScan.harshRedCount, 0, 'Theme ' + themeName + ' must NOT render harsh #ff0000 squiggles');
      var antiScan = scanRectPixels(decoded, rect.antiUnder, bgRgb);
      assert.ok(
        !hunspellReady || antiScan.tintedUnderlineCount >= 10,
        'Expected restyled ::spelling-error dotted underline under antidisestablishentarianism in ' + themeName + ', got ' + JSON.stringify(antiScan)
      );
      return pngBuf;
    }

    var midnightPng = await captureAndVerifyTheme('jason-midnight', [7, 10, 30]);
    var warmPng = await captureAndVerifyTheme('light', [255, 255, 255]);
    var gwilymPng = await captureAndVerifyTheme('gwilym-light', [255, 255, 248]);
    // Stream #309, T2: the cream theme's two rows, on their sheets.
    await captureAndVerifyTheme('tock-light', [255, 255, 255]);
    await captureAndVerifyTheme('tock-dark', [33, 30, 26]);
    // Stream #309, T8: the Fizzy look's two rows.
    await captureAndVerifyTheme('fizzy-light', [255, 255, 255]);
    await captureAndVerifyTheme('fizzy-dark', [17, 30, 39]);

    // Build clean labelled 3-theme visual comparison card screenshot
    var cmpPage = await context.newPage();
    await cmpPage.setViewportSize({ width: 920, height: 420 });
    await cmpPage.setContent(
      '<!doctype html><html><body style="margin:0;padding:20px;background:#101218;font-family:sans-serif;color:#e5e7eb;">' +
      '<div style="font-size:13px;font-weight:700;letter-spacing:0.04em;margin-bottom:12px;color:#cbd5e1;">RESTYLED NATIVE SPELLCHECK UNDERLINES (REAL BLINK HUNSPELL RENDERING)</div>' +
      '<div style="display:flex;flex-direction:column;gap:12px;">' +
      '<div style="background:#070a1e;border:1px solid #2a2c42;border-radius:10px;padding:12px 16px;"><div style="font-size:11px;color:#8a95b5;margin-bottom:6px;">Jason Midnight (#070a1e)</div><img style="max-width:100%;display:block;" src="data:image/png;base64,' + midnightPng.toString('base64') + '"/></div>' +
      '<div style="background:#ffffff;border:1px solid #cfc8bc;border-radius:10px;padding:12px 16px;"><div style="font-size:11px;color:#6e6a63;margin-bottom:6px;">Warm Paper (Light)</div><img style="max-width:100%;display:block;" src="data:image/png;base64,' + warmPng.toString('base64') + '"/></div>' +
      '<div style="background:#fffff8;border:1px solid #c8c5b4;border-radius:10px;padding:12px 16px;"><div style="font-size:11px;color:#5e5d55;margin-bottom:6px;">gwilym.blog Marginalia Ivory</div><img style="max-width:100%;display:block;" src="data:image/png;base64,' + gwilymPng.toString('base64') + '"/></div>' +
      '</div></body></html>'
    );
    await cmpPage.screenshot({ path: outShot('visual_check_3_spellcheck_underlines.png') });
    await cmpPage.close();

    // ------------------------------------------------------------------------
    // Scenario 4: Automatic Light & Dark Favicon Switching
    // ------------------------------------------------------------------------
    await resetAppPage(page);
    await page.emulateMedia({ colorScheme: 'light' });
    await new Promise(function (r) { setTimeout(r, 80); });
    var schemeLight = await page.evaluate(function () {
      return document.getElementById('woFavicon').getAttribute('data-active-scheme');
    });
    assert.equal(schemeLight, 'light');

    await page.emulateMedia({ colorScheme: 'dark' });
    await new Promise(function (r) { setTimeout(r, 120); });
    var schemeDark = await page.evaluate(function () {
      return document.getElementById('woFavicon').getAttribute('data-active-scheme');
    });
    assert.equal(schemeDark, 'dark', 'Expected matchMedia listener to switch favicon to dark automatically');

    await page.emulateMedia({ colorScheme: 'light' });
    await new Promise(function (r) { setTimeout(r, 80); });
    var schemeBackLight = await page.evaluate(function () {
      return document.getElementById('woFavicon').getAttribute('data-active-scheme');
    });
    assert.equal(schemeBackLight, 'light');

    // Render adaptive SVG directly in light vs dark Chromium media modes and inspect pixels
    var iconsMod = require('../scripts/generate-icons.js');
    var adaptiveSvgHtml = '<!doctype html><html><body style="margin:0;background:transparent;">' + iconsMod.getIconSvgString() + '</body></html>';

    var favLightPage = await context.newPage();
    await favLightPage.setViewportSize({ width: 160, height: 160 });
    await favLightPage.emulateMedia({ colorScheme: 'light' });
    await favLightPage.setContent(adaptiveSvgHtml.replace("width='512' height='512'", "width='160' height='160'"));
    var favLightPng = await favLightPage.locator('svg').screenshot();
    await favLightPage.close();

    var favDarkPage = await context.newPage();
    await favDarkPage.setViewportSize({ width: 160, height: 160 });
    await favDarkPage.emulateMedia({ colorScheme: 'dark' });
    await favDarkPage.setContent(adaptiveSvgHtml.replace("width='512' height='512'", "width='160' height='160'"));
    var favDarkPng = await favDarkPage.locator('svg').screenshot();
    await favDarkPage.close();

    var favLightDec = decodePngRgba(favLightPng);
    var favDarkDec = decodePngRgba(favDarkPng);
    var lBg = getPixel(favLightDec, 40, 40);
    var dBg = getPixel(favDarkDec, 40, 40);
    assert.ok(lBg[0] > 235 && lBg[1] > 235 && lBg[2] > 230, 'Light adaptive SVG squircle should be Warm Paper (#FAF8F5), got ' + lBg.join(','));
    assert.ok(dBg[0] < 40 && dBg[1] < 40 && dBg[2] < 40, 'Dark adaptive SVG squircle should be Dark Paper (#181715), got ' + dBg.join(','));

    var favCardPage = await context.newPage();
    await favCardPage.setViewportSize({ width: 620, height: 220 });
    await favCardPage.setContent(
      '<!doctype html><html><body style="margin:0;padding:24px;background:#111318;font-family:sans-serif;color:#f1f5f9;">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">' +
      '<div style="background:#f3f4f6;color:#111827;border-radius:12px;padding:16px;display:flex;align-items:center;gap:14px;"><img width="56" height="56" src="data:image/png;base64,' + favLightPng.toString('base64') + '"/><div><div style="font-weight:700;">OS Light Mode</div><div style="font-size:12px;color:#4b5563;">#FAF8F5 · #C86D1F</div></div></div>' +
      '<div style="background:#0f172a;color:#f8fafc;border-radius:12px;padding:16px;display:flex;align-items:center;gap:14px;border:1px solid #334155;"><img width="56" height="56" src="data:image/png;base64,' + favDarkPng.toString('base64') + '"/><div><div style="font-weight:700;">OS Dark Mode</div><div style="font-size:12px;color:#94a3b8;">#181715 · #E58E3C</div></div></div>' +
      '</div></body></html>'
    );
    await favCardPage.screenshot({ path: outShot('visual_check_4_adaptive_favicons.png') });
    await favCardPage.close();

    // ------------------------------------------------------------------------
    // Scenario 5 & 6: Blind Settle Word Spacing & Retaining Unselected Words
    // ------------------------------------------------------------------------
    await resetAppPage(page);
    await page.evaluate(function () {
      document.querySelector('#settingTheme input[value="jason-midnight"]').click();
      var Core = window.WriteOnCore;
      var App = window.WriteOnApp;
      var d = Core.createDocument({
        title: 'Blind Settle Visual Check',
        blocks: [
          Core.createBlock('h1', ['Blind Settle Check']),
          Core.createBlock('p', ['This is a test of {a completely || an utterly} fresh draft.']),
          Core.createBlock('p', ['This is a test of a {completely || utterly || thoroughly} fresh draft.'])
        ]
      });
      App.getState().docs = [d];
      App.switchDraft(d.id);
    });
    await lookSettled(page); // the theme is set a frame late, and fades

    // Midnight's takes sidebar has no Blind A/B (slice 15e): it's on the take's right-click menu.
    await page.click('.wo-block:nth-child(2) .wo-alt', { button: 'right' });
    await page.click('#ctxBlindAltBtn');
    await page.waitForSelector('#blindSettleModal:not(.wo-hidden)');

    var blindMetrics = await page.evaluate(function () {
      var lCard = document.getElementById('blindCardLeft');
      var rCard = document.getElementById('blindCardRight');
      return {
        leftText: lCard.textContent,
        rightText: rCard.textContent,
        leftSpotRect: lCard.querySelector('.wo-blind-spot').getBoundingClientRect().toJSON(),
        rightSpotRect: rCard.querySelector('.wo-blind-spot').getBoundingClientRect().toJSON()
      };
    });
    assert.deepEqual([blindMetrics.leftText, blindMetrics.rightText].sort(), [
      'This is a test of a completely fresh draft.',
      'This is a test of an utterly fresh draft.'
    ]);
    await page.screenshot({ path: outShot('visual_check_5_blind_settle_spacing.png') });

    // Close modal & popover, then run Blind A/B on Paragraph 2 preferring 'utterly'
    await page.click('#closeBlindSettleBtn');

    // Midnight's takes sidebar has no Blind A/B (slice 15e): it's on the take's right-click menu.
    await page.click('.wo-block:nth-child(3) .wo-alt', { button: 'right' });
    await page.click('#ctxBlindAltBtn');
    await page.waitForSelector('#blindSettleModal:not(.wo-hidden)');

    assert.equal(await page.isChecked('#blindStashLosersCheck'), false);
    while (await page.locator('#blindSettleModal:not(.wo-hidden)').count()) {
      var rText = await page.textContent('#blindCardRight');
      if (rText.includes('utterly')) {
        await page.click('#blindChooseRightBtn');
      } else {
        await page.click('#blindChooseLeftBtn');
      }
      await new Promise(function (r) { setTimeout(r, 40); });
    }

    var retainedState = await page.evaluate(function () {
      var popHidden = document.getElementById('altPopover').classList.contains('wo-hidden');
      var altSpan = document.querySelectorAll('.wo-block')[2].querySelector('.wo-alt');
      return {
        popHidden: popHidden,
        // The pager is gone (slice U11a): which take shows, of how many, from the span itself.
        indexLabel: altSpan ? (function (opts, shown) { return opts.indexOf(shown) + 1 + ' / ' + opts.length; })(
          JSON.parse(decodeURIComponent(altSpan.getAttribute('data-options'))), altSpan.querySelector('.wo-alt-label').textContent) : null,
        winnerLabel: altSpan ? altSpan.querySelector('.wo-alt-label').textContent : null,
        blockDisplayText: document.querySelectorAll('.wo-block')[2].querySelector('.wo-editable').textContent,
        optionsCount: altSpan ? JSON.parse(decodeURIComponent(altSpan.getAttribute('data-options'))).length : 0
      };
    });
    // Started from the take's right-click menu (slice 15e), Blind A/B opens no takes list.
    assert.equal(retainedState.popHidden, true, 'no takes list is opened by the right-click route');
    assert.equal(retainedState.winnerLabel, 'utterly');
    assert.equal(retainedState.optionsCount, 3, 'All 3 alternatives must be retained');
    assert.equal(retainedState.indexLabel, '2 / 3');
    assert.ok(retainedState.blockDisplayText.includes('of an utterly'), 'Expected phonetic article sync: ' + retainedState.blockDisplayText);

    await page.screenshot({ path: outShot('visual_check_6_blind_settle_retained.png') });

    // ------------------------------------------------------------------------
    // Scenario 7: Midnight blue in focus mode, a snapshot at the reference's 1548 x 976 (2x)
    // (slice 15b): the page colour, the count line at the top left, the column's edge, LAB;
    // (slice 15c) the icons.
    // ------------------------------------------------------------------------
    await page.setViewportSize({ width: 1548, height: 976 });
    await resetAppPage(page);
    await page.evaluate(function () {
      var Core = window.WriteOnCore;
      var App = window.WriteOnApp;
      var d = Core.createDocument({
        title: 'Notes on Keeping a Garden Log',
        blocks: [
          Core.createBlock('h1', ['Notes on Keeping a Garden Log']),
          Core.createBlock('p', ['Write down the plain facts first: the date, the weather, what went into the ground and where.'])
        ]
      });
      App.getState().docs = [d];
      App.switchDraft(d.id);
      document.querySelector('#settingTheme input[value="jason-midnight"]').click();
      App.setViewMode('write', true); // the kit starts in Review (tests/helpers/sample-first.js); a first launch starts here, in Write
      document.getElementById('chromeToggleBtn').click();
    });
    await lookSettled(page); // the theme is set a frame late, and fades
    await lookSettled(page);
    await page.evaluate(function () { return document.fonts.load('20px "IBM Plex Mono"').then(function () { return document.fonts.ready; }).then(function () { return true; }); });
    await page.waitForFunction(function () { return !document.querySelector('.wo-toast:not(.wo-hidden)'); }, null, { timeout: 6000 }).catch(function () {});
    var midnightShot = await page.screenshot({ path: outShot('visual_check_7_midnight_focus.png') });
    var mid = decodePngRgba(midnightShot);
    var near = function (px, rgb, tol) { return Math.abs(px[0] - rgb[0]) <= tol && Math.abs(px[1] - rgb[1]) <= tol && Math.abs(px[2] - rgb[2]) <= tol; };
    var count = function (x0, y0, x1, y1, test) {
      var n = 0;
      for (var y = y0 * 2; y < y1 * 2; y += 1) for (var x = x0 * 2; x < x1 * 2; x += 1) if (test(getPixel(mid, x, y))) n += 1;
      return n;
    };
    assert.deepEqual(getPixel(mid, 20, 300).slice(0, 3), [7, 10, 30], 'Midnight page colour');
    var faint = count(20, 24, 170, 40, function (px) { return near(px, [38, 41, 59], 4); });
    assert.ok(faint >= 40, 'Expected the count line in #26293b at the top left, got ' + faint + ' pixels');
    var ink = function (px) { return px[0] > 120; };
    assert.equal(count(370, 280, 383, 330, ink), 0, 'Nothing inked left of the column');
    assert.ok(count(384, 280, 398, 330, ink) > 0, 'The column starts at 384 px');
    var dashed = count(750, 936, 798, 964, function (px) { return near(px, [121, 112, 122], 30); });
    assert.ok(dashed >= 60, 'Expected the dashed LAB at the foot, got ' + dashed + ' pixels');
    // Slice 15c: save at the foot's left and the marks toggle at the top centre, in the accent.
    var accent = function (px) { return near(px, [127, 121, 207], 30); };
    var save = count(22, 935, 41, 954, accent);
    assert.ok(save >= 30, 'Expected the save icon in the accent at the foot left, got ' + save + ' pixels');
    var marks = count(740, 24, 766, 42, accent);
    assert.ok(marks >= 30, 'Expected the marks toggle in the accent at the top centre, got ' + marks + ' pixels');
    // Slice 16: the dots are the view modes; in Write, where every theme starts (FW-04), the left dot
    // (centre 744.5, 29.5) is filled, the middle one (753, 29.5) hollow at its centre.
    var dotFilled = function (cx) { return count(cx - 1, 28.5, cx + 1, 30.5, accent) >= 10; };
    assert.equal(dotFilled(744.5), true, 'the Write dot is filled');
    assert.equal(dotFilled(753), false, 'the Edits dot is hollow');
  } finally {
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});
