'use strict';

// Files in a browser (stream #259, slice K5; EN-02, ADR 0078), in real Chromium. The browser's own
// file handles, from its private file system (navigator.storage.getDirectory), stand behind the
// picker, which no test can press; everything after the picker is the browser's. The notice of a
// changed file is looked at on a desktop and on a phone by touch, in every theme and text size.
// The rules: browser-files.test.js and browser-save.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var lookSettled = require('./helpers/look-settled.js').lookSettled;
var LOW_TEXTS = require('./helpers/low-texts.js').LOW_TEXTS;

var app = staticPage();
var MARKED = '# Report\n\nThe plan is {quick || >fast} and {~~very~~} cheap^[Says who?].\n';
var THEMES = ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark'];

async function open(viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: Boolean(touch), isMobile: Boolean(touch), deviceScaleFactor: process.env.T8_SHOT ? 2 : 1 });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function () {
    async function handle(name) { return (await navigator.storage.getDirectory()).getFileHandle(name || window.pickName, { create: true }); }
    window.pickName = 'report.md';
    window.showOpenFilePicker = async function () { return [await handle()]; };
    window.showSaveFilePicker = function () { return handle(); };
    window.onDisk = async function (text, name) {
      var h = await handle(name);
      if (text === undefined) return (await h.getFile()).text();
      var out = await h.createWritable();
      await out.write(text);
      return out.close();
    };
  });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

function onDisk(page, text) { return page.evaluate(function (t) { return window.onDisk(t === null ? undefined : t); }, text === undefined ? null : text); }
function says(page, words) {
  return page.waitForFunction(function (w) { return document.getElementById('saveStatus').textContent.indexOf(w) !== -1; }, words);
}
test('Ctrl+O, a change and Ctrl+S write the browser\'s real file; one changed meanwhile is asked about, not written over', async function () {
  var s = await open({ width: 1280, height: 800 });
  var page = s.page;
  try {
    await onDisk(page, '# Report\n\nAs it is on disk.\n');
    await page.keyboard.press('Control+o');
    await page.locator('#pageView .wo-editable', { hasText: 'As it is on disk.' }).click();
    await says(page, 'Saved to report.md');
    await page.keyboard.press('End');
    await page.keyboard.type(' And more.');
    await says(page, 'report.md not updated');
    await page.keyboard.press('Control+s');
    await says(page, 'Saved to report.md');
    assert.equal(await onDisk(page), '# Report\n\nAs it is on disk. And more.\n');

    await page.keyboard.type(' Mine.');
    await onDisk(page, '# Report\n\nTheirs.\n');
    await page.keyboard.press('Control+s');
    await page.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.match(await page.locator('#fileAlert p').innerText(), /^report\.md changed outside drafti.ng/);
    assert.equal(await onDisk(page), '# Report\n\nTheirs.\n');
    await page.locator('#fileAlert button', { hasText: 'Keep mine' }).click();
    await page.keyboard.press('Control+s');
    await says(page, 'Saved to report.md');
    assert.match(await onDisk(page), /And more\. Mine\./);

    // The handle is the page's, not stored: after a reload there is none, and Save downloads.
    await page.waitForFunction(function () { return /Mine\./.test(localStorage.getItem('writeon_docs_v1') || ''); });
    await page.reload();
    await page.waitForSelector('html[data-booted="true"] .wo-editable');
    var download = page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    assert.match((await download).suggestedFilename(), /\.md$/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** What is wrong with the notice as drawn: outside the screen, a button too small or cut, one over another. */
function faults(page, least) {
  return page.evaluate(function (min) {
    var box = document.getElementById('fileAlert');
    var out = [];
    var all = [box].concat(Array.from(box.children)).map(function (n) { return n.getBoundingClientRect(); });
    all.forEach(function (r, i) {
      if (r.left < 0 || r.right > window.innerWidth || r.top < 0 || r.bottom > window.innerHeight) out.push('outside ' + i);
      if (i > 1 && (r.height < min || r.width < min)) out.push('small ' + i + ' ' + r.width + 'x' + r.height);
      if (i > 0 && (r.left < all[0].left || r.right > all[0].right)) out.push('out of its box ' + i);
      if (i > 1 && all[i - 1].right > r.left && all[i - 1].bottom > r.top) out.push('over ' + i);
    });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push('sideways');
    return out;
  }, least);
}

var SCREENS = [[{ width: 360, height: 640 }, true, 44], [{ width: 390, height: 844 }, true, 44], [{ width: 1280, height: 800 }, false, 24]];

/** The notice now shown, looked at in every theme and text size; `screen` is one of SCREENS. */
async function fitsInAll(page, screen) {
  for (var t = 0; t < THEMES.length; t += 1) {
    for (var step = 0; step <= 2; step += 1) {
      await page.evaluate(function (a) {
        document.documentElement.setAttribute('data-theme', a[0]);
        document.documentElement.style.setProperty('--wo-chrome-step', a[1] + 'px');
      }, [THEMES[t], step]);
      assert.deepEqual(await faults(page, screen[2]), [], THEMES[t] + ' ' + step + ' ' + screen[0].width);
    }
  }
}

test('the notice fits a phone by touch and a desktop, in every theme and text size', async function () {
  for (var i = 0; i < SCREENS.length; i += 1) {
    var s = await open(SCREENS[i][0], SCREENS[i][1]);
    try {
      await onDisk(s.page, '# Report\n\nAs it is on disk.\n');
      await s.page.evaluate(function () { document.getElementById('menuOpenMd').click(); });
      await says(s.page, 'Saved to report.md');
      await s.page.evaluate(function () {
        var p = document.querySelector('.wo-block[data-type="p"] .wo-editable');
        p.textContent += ' Mine.';
        p.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      });
      await says(s.page, 'report.md not updated');
      await onDisk(s.page, '# Report\n\nTheirs.\n');
      await s.page.evaluate(function () { document.getElementById('menuSaveMd').click(); });
      await s.page.waitForSelector('#fileAlert:not(.wo-hidden)');
      await fitsInAll(s.page, SCREENS[i]);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

// Stream #309, T8: the notice and the marks on the page read at AA in the check-in's look, but for two
// that fall short there, older than the cut: ghosted words, and the gutter's "⋮" on light paper.
var SHORT = { 'tock-light': /^(button\.wo-gutter-btn "⋮"|span\.wo-ghost ) ?/, 'tock-dark': /^span\.wo-ghost / };

test('in the check-in\'s look, a changed file\'s notice and the page\'s marks read at 4.5:1, at 360 px and on a desktop', async function () {
  for (var screen of [SCREENS[0], SCREENS[2]]) {
    var s = await open(screen[0], screen[1]);
    try {
      await onDisk(s.page, MARKED);
      await s.page.evaluate(function () { document.getElementById('menuOpenMd').click(); });
      await says(s.page, 'Saved to report.md');
      await onDisk(s.page, '# Report\n\nTheirs.\n');
      await s.page.evaluate(function () { document.getElementById('menuSaveMd').click(); });
      await s.page.waitForSelector('#fileAlert:not(.wo-hidden)');
      for (var theme of ['tock-light', 'tock-dark']) {
        await s.page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme);
        await lookSettled(s.page);
        var low = (await s.page.evaluate(LOW_TEXTS, { root: '#fileAlert', onlyIn: null }))
          .concat(await s.page.evaluate(LOW_TEXTS, { root: '#editorContainer', onlyIn: null }));
        assert.deepEqual(low.filter(function (l) { return !SHORT[theme].test(l); }), [], theme + ' ' + screen[0].width);
        if (process.env.T8_SHOT) await s.page.screenshot({ path: process.env.T8_SHOT + '/built-changed-' + theme.slice(5) + '-' + screen[0].width + '.png' });
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});
