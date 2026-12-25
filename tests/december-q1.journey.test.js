'use strict';

// Q1 of stream #259 (the owner's answers of 25 December on the page), in real Chromium with real
// storage, at 1440 and 390 px. A launch into a stored Review opens the Lab beside the page, and on
// a phone leaves the page uncovered (OQ-03 B). The "Showing Write" note stays, its Review and its
// close can be pressed and are named (OQ-04 B). A finished page refuses typing, paste, cut, drop,
// a formatting shortcut and Undo, says why once, and still selects, copies, finds, prints and
// exports; after a reload too; Move back to Drafts makes it a page to type in (OQ-09 B, ADR 0065).
// On a phone Esc in a section of Settings goes back to the list (OQ-20 B). The branches are in
// jsdom: tests/december-q1.e2e.test.js and tests/finished-read-only.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true }); // real launches: the note and the stored view are what is tested

var NOTICE = 'This piece is finished. Move back to Drafts to change it.';
var FIRST = 'Most mornings I walk to work the long way, along the canal.';
var SIZES = [{ name: 'a desk', width: 1440, height: 900, touch: false }, { name: 'a phone', width: 390, height: 844, touch: true }];

function walk(meta) {
  return {
    id: 'walk', title: 'The slow walk', updatedAt: 2, overflow: [], meta: meta || {},
    blocks: [
      { id: 'b0', type: 'h1', variants: ['The slow walk'], activeVariant: 0 },
      { id: 'b1', type: 'p', variants: [FIRST], activeVariant: 0 },
      { id: 'b2', type: 'p', variants: ['The short way is very quick and loud, and in order to take it you ask nothing.'], activeVariant: 0 }
    ]
  };
}

/** A return to "The slow walk" with these settings stored, at this size. */
async function open(size, settings, meta) {
  var context = await app.browser.newContext({
    viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch,
    acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']
  });
  await context.addInitScript(function (seed) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    localStorage.setItem('writeon_docs_v1', JSON.stringify({ activeDocId: 'walk', docs: [seed.draft] }));
    if (seed.settings) localStorage.setItem('writeon_settings_v1', JSON.stringify(seed.settings));
  }, { draft: walk(meta), settings: settings || null });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

function labShown(page) {
  return page.evaluate(function () { return document.getElementById('labDrawer').getClientRects().length > 0; });
}

function mode(page) {
  return page.evaluate(function () { return document.documentElement.className.match(/wo-mode-\w+/)[0]; });
}

function words(page) {
  return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()); });
}

function storedWords(page) {
  return page.evaluate(function () {
    var doc = JSON.parse(localStorage.getItem('writeon_docs_v1')).docs.filter(function (d) { return d.id === 'walk'; })[0];
    return window.WriteOnCore.serializeWorkingMarkdown(doc);
  });
}

function notices(page) {
  return page.evaluate(function (text) {
    return Array.prototype.filter.call(document.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.firstChild.textContent === text; }).length;
  }, NOTICE);
}

/** The caret at the end of the paragraph `index`, by the keyboard's own road: focus, then End. */
async function caretIn(page, index) {
  await page.evaluate(function (i) {
    var node = document.querySelectorAll('#editorContainer .wo-editable')[i];
    node.focus();
    var range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }, index);
}

// OQ-03 B ---------------------------------------------------------------------------------------

test('OQ-03: at 1440 px a launch into a stored Review opens the Lab beside the page, the caret still in the text', async function () {
  var s = await open(SIZES[0], { viewMode: 'review' });
  try {
    var page = s.page;
    assert.equal(await mode(page), 'wo-mode-review');
    assert.equal(await labShown(page), true);
    var seen = await page.evaluate(function () {
      var lab = document.getElementById('labDrawer').getBoundingClientRect();
      var sheet = document.getElementById('pageView').getBoundingClientRect();
      return { beside: lab.left >= sheet.right - 1, inWindow: lab.right <= innerWidth + 1, noSideScroll: document.documentElement.scrollWidth <= innerWidth, focusInLab: Boolean(document.activeElement.closest('#labDrawer')) };
    });
    assert.deepEqual(seen, { beside: true, inWindow: true, noSideScroll: true, focusInLab: false });
    await page.click('#closeLabBtn');
    assert.equal(await labShown(page), false);
    assert.equal(await mode(page), 'wo-mode-review', 'the × leaves Review on');
    assert.deepEqual(s.errors, []);
  } finally { await s.context.close(); }
});

test('OQ-03: at 390 px a launch into a stored Review leaves the page uncovered: the marks, and the Lab one tap away', async function () {
  var s = await open(SIZES[1], { viewMode: 'review' });
  try {
    var page = s.page;
    assert.equal(await mode(page), 'wo-mode-review');
    assert.equal(await labShown(page), false, 'the page the writer came to is not hidden');
    assert.equal(await page.evaluate(function () {
      var first = document.querySelector('#editorContainer .wo-editable').getBoundingClientRect();
      return document.elementFromPoint(first.left + 10, first.top + 5).closest('#editorContainer') !== null;
    }), true, 'the text can be touched');
    await page.tap('#mobileBarLabBtn');
    assert.equal(await labShown(page), true);
    assert.deepEqual(s.errors, []);
  } finally { await s.context.close(); }
});

// OQ-04 B ---------------------------------------------------------------------------------------

SIZES.forEach(function (size) {
  test('OQ-04: on ' + size.name + ' the "Showing Write" note is on one line, its close is named and pressable, and closing it chooses nothing', async function () {
    var s = await open(size, { theme: 'paper', fontSize: 23 });
    try {
      var page = s.page;
      var note = page.locator('.wo-write-note');
      await note.waitFor();
      await page.waitForTimeout(400);
      var seen = await page.evaluate(function () {
        var t = document.querySelector('.wo-write-note');
        var r = t.getBoundingClientRect();
        var buttons = Array.prototype.map.call(t.querySelectorAll('button'), function (b) {
          var br = b.getBoundingClientRect();
          return { text: b.textContent, name: b.getAttribute('aria-label') || b.textContent, pressable: document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) === b, level: Math.abs(br.top + br.height / 2 - (r.top + r.height / 2)) < 3 };
        });
        return { text: t.firstChild.nodeValue, buttons: buttons, inWindow: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, oneLine: r.height < 44 };
      });
      assert.deepEqual(seen, {
        text: 'Showing Write',
        buttons: [{ text: 'Review', name: 'Review', pressable: true, level: true }, { text: '×', name: 'Close this note', pressable: true, level: true }],
        inWindow: true, oneLine: true
      });
      var close = note.locator('.wo-toast-close');
      if (size.touch) await close.tap(); else await close.click();
      assert.equal(await note.count(), 0);
      assert.equal(await mode(page), 'wo-mode-write');
      await page.reload();
      await page.waitForSelector('html[data-booted="true"] .wo-editable');
      assert.equal(await page.locator('.wo-write-note').count(), 0, 'said once: not at the next launch');
      assert.deepEqual(s.errors, []);
    } finally { await s.context.close(); }
  });
});

test('OQ-04: the note is still there after fifteen seconds, and the first word typed takes it away', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(function (draft) {
      if (localStorage.getItem('writeon_docs_v1')) return;
      localStorage.setItem('writeon_docs_v1', JSON.stringify({ activeDocId: 'walk', docs: [draft] }));
    }, walk());
    var page = await context.newPage();
    await page.clock.install();
    await page.goto(app.baseUrl);
    await page.waitForSelector('html[data-booted="true"] .wo-editable');
    await page.locator('.wo-write-note').waitFor();
    await page.clock.fastForward(15000);
    assert.equal(await page.locator('.wo-write-note').count(), 1, 'it does not leave by itself');
    await caretIn(page, 1);
    await page.keyboard.type(' x');
    assert.equal(await page.locator('.wo-write-note').count(), 0);
  } finally { await context.close(); }
});

// OQ-09 B ---------------------------------------------------------------------------------------

SIZES.forEach(function (size) {
  test('OQ-09: on ' + size.name + ' a finished page refuses each kind of change and says why once; it still selects, copies, finds, prints and exports; moved back, it is typed in', async function () {
    var s = await open(size, { viewMode: 'write' }, { finished: true, finishedAt: Date.UTC(2026, 11, 25) });
    try {
      var page = s.page;
      var before = await words(page);
      var para = page.locator('#editorContainer .wo-editable').nth(1);
      assert.equal(await para.getAttribute('aria-readonly'), 'true');
      assert.equal(await para.getAttribute('inputmode'), 'none');

      // Typing, deleting and a new paragraph.
      await caretIn(page, 1);
      await page.keyboard.type('added');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Delete');
      assert.equal(await notices(page), 1, 'said once');
      var said = await page.evaluate(function (text) {
        var t = Array.prototype.filter.call(document.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.firstChild.textContent === text; })[0];
        var b = t.querySelector('button');
        var r = t.getBoundingClientRect();
        var br = b.getBoundingClientRect();
        return { action: b.textContent, inWindow: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, pressable: document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) === b };
      }, NOTICE);
      assert.deepEqual(said, { action: 'Move back to Drafts', inWindow: true, pressable: true });

      // The caret still reads: the arrows move it, and Shift selects.
      await caretIn(page, 1);
      await page.keyboard.down('Shift');
      for (var i = 0; i < 6; i += 1) await page.keyboard.press('ArrowLeft');
      await page.keyboard.up('Shift');
      assert.equal(await page.evaluate(function () { return String(window.getSelection()); }), 'canal.', 'the keyboard selects');

      // Copy still copies; cut takes nothing away; paste and a formatting shortcut put nothing in.
      await page.keyboard.press('ControlOrMeta+c');
      assert.equal(await page.evaluate(function () { return navigator.clipboard.readText(); }), 'canal.');
      await page.keyboard.press('ControlOrMeta+x');
      await page.keyboard.press('ControlOrMeta+v');
      await page.keyboard.press('ControlOrMeta+b');
      await page.keyboard.press('ControlOrMeta+z');

      // A drop of text onto the page.
      await page.evaluate(function () {
        var node = document.querySelectorAll('#editorContainer .wo-editable')[1];
        var data = new DataTransfer();
        data.setData('text/plain', 'dropped');
        node.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
      });
      await page.waitForTimeout(350);
      assert.equal(await words(page), before, 'nothing changed');
      assert.equal(await storedWords(page), before, 'nothing was written');
      assert.equal(await para.textContent(), FIRST, 'and the page shows it as it is kept');
      assert.equal(await notices(page), 1, 'still said once');

      // Find finds.
      await page.keyboard.press('ControlOrMeta+f');
      await page.fill('#findInput', 'canal');
      assert.match(await page.textContent('#findCount'), /1/);
      await page.keyboard.press('Escape');

      // Print is asked for; an export saves a file.
      await page.evaluate(function () {
        window.printed = 0;
        window.print = function () { window.printed += 1; };
        window.WriteOnApp.runCommand(window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'file.print'; })[0]);
      });
      await page.waitForFunction(function () { return window.printed === 1; });
      var download = page.waitForEvent('download');
      await page.evaluate(function () {
        window.WriteOnApp.runCommand(window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'export.md'; })[0]);
      });
      assert.match((await download).suggestedFilename(), /\.md$/);

      // After a reload it is read-only still.
      await page.waitForTimeout(300);
      await page.reload();
      await page.waitForSelector('html[data-booted="true"] .wo-editable');
      await caretIn(page, 1);
      await page.keyboard.type('again');
      assert.equal(await words(page), before);
      assert.equal(await notices(page), 1);

      // The notice's own action moves it back, and it is a page to type in.
      var back = page.locator('#toastContainer .wo-toast-act', { hasText: 'Move back to Drafts' });
      if (size.touch) await back.tap(); else await back.click();
      assert.equal(await page.locator('#finishedNote').isVisible(), false);
      await caretIn(page, 1);
      await page.keyboard.type(' Typed again.');
      assert.match(await words(page), /along the canal\. Typed again\./);
      assert.deepEqual(s.errors, []);
    } finally { await s.context.close(); }
  });
});

// OQ-20 B ---------------------------------------------------------------------------------------

test('OQ-20: at 390 px Esc in a section of Settings shows the list again with the focus on its row; Esc again closes Settings', async function () {
  var s = await open({ name: 'a phone with keys', width: 390, height: 844, touch: false }, { viewMode: 'write' });
  try {
    var page = s.page;
    await page.click('#mobileMoreBtn');
    await page.click('#mobileSettingsBtn');
    await page.click('#settingsTab-writing');
    assert.equal(await page.locator('#settingsPanel-writing').isVisible(), true);
    assert.equal(await page.locator('#settingsSections').isVisible(), false, 'the section has the room');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#settingsModal').isVisible(), true);
    assert.equal(await page.locator('#settingsSections').isVisible(), true, 'the list of sections again');
    assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'settingsTab-writing');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#settingsModal').isVisible(), false);
    assert.deepEqual(s.errors, []);
  } finally { await s.context.close(); }
});

test('OQ-20: at 1440 px Esc closes Settings from a section, as before', async function () {
  var s = await open(SIZES[0], { viewMode: 'write' });
  try {
    var page = s.page;
    await page.click('#settingsBtn');
    await page.click('#settingsTab-writing');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#settingsModal').isVisible(), false);
    assert.deepEqual(s.errors, []);
  } finally { await s.context.close(); }
});
