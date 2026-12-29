'use strict';

// P7 of stream #259 (the owner's decisions of 24 December 2026), in real Chromium. Each finding is
// in docs/reviews/2026-12-23-full-review.md.
//   ED-13 B: the bar's words follow the page's text size, a step at a time.
//   ED-15 A: Publish's blog form says what each field is for under its label; the proxy under
//            "Advanced".
//   ED-16 A: the right-click menu shows only what fits where you clicked.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var SEED = '# Roads and the council\n\n' +
  'The {first || >opening || plainest} line of the piece, with {~~a hidden aside ~~}and a few plain words after it.\n\n' +
  'A second paragraph that was written by the council.\n';

/** The app at `viewport`, by touch or with a mouse, with the page's text at `size` px, on a draft with a take and ghosted words. */
async function open(viewport, touch, size) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript(function (s) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: 'light', viewMode: 'review', fontSize: s }));
  }, size || 19);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Roads and the council' });
    d.overflow = [{ id: 'c1', text: 'A card set aside.' }, { id: 'c2', text: 'Another card.' }];
    App.getState().docs.unshift(d);
    App.switchDraft(d.id);
    App.setViewMode('review');
  }, SEED);
  return { context: context, page: page, errors: errors };
}

// ED-13 ---------------------------------------------------------------------------------------

/** The bar as drawn: its height, each word's size by the control's id, and what P6's barLook measures. */
function barLook(page) {
  return page.evaluate(function () {
    var bar = document.querySelector('.wo-topbar');
    var box = bar.getBoundingClientRect();
    var shown = Array.prototype.filter.call(bar.querySelectorAll('button, input, [role="radio"]'), function (n) {
      return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && !n.closest('.wo-menu, .wo-popover');
    });
    var sizes = {};
    var boxes = shown.map(function (n) {
      var r = n.getBoundingClientRect();
      var id = n.id || n.getAttribute('data-mode') || n.className;
      if ((n.value || n.textContent || '').trim()) sizes[id] = parseFloat(getComputedStyle(n).fontSize);
      return { id: id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    });
    var overlaps = [];
    boxes.forEach(function (a, i) {
      boxes.slice(i + 1).forEach(function (b) {
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(a.id + ' over ' + b.id);
      });
    });
    return {
      height: box.height,
      sizes: sizes,
      outside: boxes.filter(function (c) { return c.left < box.left - 0.5 || c.right > innerWidth + 0.5 || c.top < box.top - 0.5 || c.bottom > box.bottom + 0.5; }).map(function (c) { return c.id; }),
      overlaps: overlaps,
      title: (boxes.filter(function (c) { return c.id === 'docTitleInput'; })[0] || { width: 0 }).width,
      scrolls: document.documentElement.scrollWidth > innerWidth || bar.scrollWidth > bar.clientWidth
    };
  });
}

var WIDE = { width: 1440, height: 900 };
var WORDS = ['draftsMenuBtn', 'docTitleInput', 'write', 'edits', 'review', 'viewBoardBtn', 'statsPillBtn', 'labToggleBtn', 'overflowToggleBtn', 'sourceToggleBtn', 'toolsMenuBtn', 'fileMenuBtn', 'publishModalBtn'];

test('ED-13: at the usual text size no word of the bar is under 12 px, and the bar is as tall as it was', async function () {
  var s = await open(WIDE, false, 19);
  try {
    var look = await barLook(s.page);
    WORDS.forEach(function (id) {
      assert.ok(look.sizes[id] >= 12, id + ' is ' + look.sizes[id] + ' px');
    });
    assert.equal(look.height, 52);
    assert.deepEqual(look.outside, []);
    assert.deepEqual(look.overlaps, []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('ED-13: a larger page text makes every word of the bar larger, step by step; a smaller one leaves it readable', async function () {
  var looks = {};
  for (var size of [15, 19, 21, 23]) {
    var s = await open(WIDE, false, size);
    try {
      looks[size] = await barLook(s.page);
      assert.equal(looks[size].height, 52, 'the bar keeps its height at ' + size);
      assert.deepEqual(looks[size].outside, [], 'nothing off the bar at ' + size);
      assert.deepEqual(looks[size].overlaps, [], 'nothing over anything else at ' + size);
      assert.equal(looks[size].scrolls, false, 'no sideways scroll at ' + size);
    } finally {
      await s.context.close();
    }
  }
  WORDS.forEach(function (id) {
    assert.equal(looks[15].sizes[id], looks[19].sizes[id], id + ' no smaller at 15: never under 12 px');
    assert.equal(looks[21].sizes[id], looks[19].sizes[id] + 1, id + ' a step larger at 21');
    assert.equal(looks[23].sizes[id], looks[19].sizes[id] + 2, id + ' two steps larger at 23');
  });
});

test('ED-13: moving Settings\' text size moves the bar\'s words at once, and it is kept', async function () {
  var s = await open(WIDE, false, 19);
  try {
    var page = s.page;
    var before = (await barLook(page)).sizes.labToggleBtn;
    await page.click('#settingsBtn');
    await page.waitForSelector('#settingsModal:not(.wo-hidden)');
    await page.evaluate(function () {
      var range = document.getElementById('settingFontSize');
      range.value = '23';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal((await barLook(page)).sizes.labToggleBtn, before + 2);
    assert.equal(await page.evaluate(function () { return getComputedStyle(document.documentElement).getPropertyValue('--wo-editor-size').trim(); }), '23px');
    await page.reload();
    await page.waitForSelector('.wo-editable');
    assert.equal((await barLook(page)).sizes.labToggleBtn, before + 2, 'after a reload');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[
  { viewport: { width: 641, height: 900 }, touch: true, title: 96 },
  { viewport: { width: 768, height: 1024 }, touch: true, title: 120 },
  { viewport: { width: 1100, height: 800 }, touch: false, title: 120 },
  { viewport: { width: 390, height: 844 }, touch: true, title: 120 }
].forEach(function (c) {
  test('ED-13: at ' + c.viewport.width + ' px with the largest text the bar still holds everything, the title giving way', async function () {
    var s = await open(c.viewport, c.touch, 23);
    try {
      var look = await barLook(s.page);
      assert.deepEqual(look.outside, [], 'nothing off the bar');
      assert.deepEqual(look.overlaps, [], 'nothing over anything else');
      assert.equal(look.scrolls, false, 'no sideways scroll');
      assert.ok(look.title >= c.title, 'the title keeps room (' + look.title + ' px)');
      if (c.viewport.width > 640) {
        assert.match(await s.page.textContent('#labToggleBtn'), /Lab\s*\d+/, 'the Lab keeps its word and its count');
        assert.match(await s.page.textContent('#overflowToggleBtn'), /Overflow\s*2/, 'Overflow keeps its word and its count');
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('ED-13: Focus mode\'s quiet line follows the text size too', async function () {
  var sizes = {};
  for (var size of [19, 23]) {
    var s = await open(WIDE, false, size);
    try {
      await s.page.click('#chromeToggleBtn');
      await s.page.waitForSelector('html[data-chrome="minimal"]');
      sizes[size] = await s.page.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('.wo-min-line')).fontSize); });
    } finally {
      await s.context.close();
    }
  }
  assert.ok(sizes[19] >= 12, 'at the usual size: ' + sizes[19]);
  assert.equal(sizes[23], sizes[19] + 2);
});

// ED-16 ---------------------------------------------------------------------------------------

/** The right-click menu as shown: its entries by id, its section labels, and its box. */
function menuLook(page) {
  return page.evaluate(function () {
    var menu = document.getElementById('contextMenu');
    function seen(n) { return n.getClientRects().length > 0; }
    var r = menu.getBoundingClientRect();
    return {
      open: !menu.classList.contains('wo-hidden'),
      entries: Array.prototype.filter.call(menu.querySelectorAll('button'), seen).map(function (b) { return b.id || b.textContent.trim(); }),
      labels: Array.prototype.filter.call(menu.querySelectorAll('.wo-menu-section-label'), seen).map(function (l) { return l.textContent.trim(); }),
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      barBottom: document.querySelector('.wo-topbar').getBoundingClientRect().bottom,
      scrolls: menu.scrollHeight > menu.clientHeight + 1
    };
  });
}

var CLIPBOARD = ['ctxCutBtn', 'ctxCopyBtn', 'ctxPasteBtn'];
var TAKE = ['ctxEditAltBtn', 'ctxFlipAltBtn', 'ctxSettleAltBtn', 'ctxBlindAltBtn', 'ctxStashUnusedBtn', 'ctxChordAltBtn', 'ctxClearBotBtn'];
var GHOSTED = ['ctxRestoreGhostBtn', 'ctxGhostToOverflowBtn', 'ctxDeleteGhostBtn'];
var TEXT = ['ctxAddAltBtn', 'ctxGhostBtn', 'ctxOverflowBtn', 'ctxSideNoteBtn', 'ctxMarginNoteBtn'];

/** `entries` without "?? Suggest phrasings", which is offered only where a suggestion can be made. */
function withoutSuggest(entries) {
  return entries.filter(function (id) { return id !== 'ctxSuggestBtn'; });
}

test('ED-16: a right-click on a take shows the take\'s actions, then Cut, Copy and Paste, and nothing else', async function () {
  var s = await open({ width: 1280, height: 800 }, false);
  try {
    await s.page.click('.wo-alt', { button: 'right' });
    var look = await menuLook(s.page);
    assert.equal(look.open, true);
    assert.deepEqual(look.entries, TAKE.concat(CLIPBOARD));
    assert.deepEqual(look.labels, ['Take']);
    assert.ok(look.top >= look.barBottom, 'under the bar (' + look.top + ')');
    assert.ok(look.height < 400, 'short: ' + look.height + ' px');
    assert.equal(look.scrolls, false);
    await s.page.click('#ctxFlipAltBtn');
    assert.equal(await s.page.textContent('.wo-alt .wo-alt-label'), 'plainest', 'Flip still flips');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('ED-16: a right-click on ghosted words shows what can be done with them, then Cut, Copy and Paste', async function () {
  var s = await open({ width: 1280, height: 800 }, false);
  try {
    await s.page.click('.wo-ghost', { button: 'right' });
    var look = await menuLook(s.page);
    assert.deepEqual(look.entries, GHOSTED.concat(CLIPBOARD));
    assert.deepEqual(look.labels, ['Ghosted text']);
    await s.page.click('#ctxRestoreGhostBtn');
    assert.equal(await s.page.locator('.wo-ghost').count(), 0, 'Restore still restores');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('ED-16: a right-click on plain text shows + Take, Ghost, Overflow and the notes, then Cut, Copy and Paste', async function () {
  var s = await open({ width: 1280, height: 800 }, false);
  try {
    var para = s.page.locator('.wo-editable', { hasText: 'A second paragraph' });
    await para.click({ button: 'right', position: { x: 60, y: 12 } });
    var look = await menuLook(s.page);
    assert.deepEqual(withoutSuggest(look.entries), TEXT.concat(CLIPBOARD));
    assert.deepEqual(look.labels, ['drafti.ng']);
    assert.ok(look.height < 400, 'short: ' + look.height + ' px');
    assert.equal(look.scrolls, false);
    assert.equal(await s.page.locator('#contextMenu .wo-type-chip').count(), 0, 'formatting is on the selection toolbar');
    assert.equal(await s.page.isDisabled('#ctxCopyBtn'), true, 'nothing selected, nothing to copy');
    await s.page.keyboard.press('Escape');

    // With words selected, the same entries act on the selection.
    await para.selectText();
    await para.click({ button: 'right', position: { x: 60, y: 12 } });
    look = await menuLook(s.page);
    assert.deepEqual(withoutSuggest(look.entries), TEXT.concat(CLIPBOARD));
    assert.equal(await s.page.isDisabled('#ctxCopyBtn'), false);
    assert.equal(await s.page.textContent('#ctxGhostLabel'), 'Ghost Selection');
    await s.page.click('#ctxGhostBtn');
    assert.equal(await s.page.locator('.wo-ghost').count(), 2, 'Ghost still ghosts');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('ED-16: what left the menu is still a key or a palette entry away', async function () {
  var s = await open({ width: 1280, height: 800 }, false);
  try {
    var page = s.page;
    var para = page.locator('.wo-editable', { hasText: 'A second paragraph' });
    await para.selectText();
    assert.deepEqual(await page.evaluate(function () {
      return ['selBoldBtn', 'selItalicBtn', 'selQuoteBtn', 'selLinkBtn', 'selStrikeBtn', 'selMathBtn'].filter(function (id) {
        return document.getElementById(id).getClientRects().length === 0;
      });
    }), [], 'the selection toolbar holds the formats');
    var names = await page.evaluate(function () {
      return window.WriteOnCommands.COMMANDS.map(function (c) { return c.label; });
    });
    ['Undo', 'Redo', 'Print…', 'Full screen', 'Spellcheck on or off', 'Insert image…', 'Insert drawing…', 'Insert equation'].forEach(function (name) {
      assert.ok(names.indexOf(name) >= 0, name + ' is a command');
    });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('ED-16: by touch, the selection toolbar\'s More opens the same short menu, with the two formats that toolbar leaves off', async function () {
  var s = await open({ width: 390, height: 844 }, true);
  try {
    var page = s.page;
    var para = page.locator('.wo-editable', { hasText: 'A second paragraph' });
    await para.tap();
    await para.selectText();
    await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
    assert.deepEqual([await page.isVisible('#selStrikeBtn'), await page.isVisible('#selMathBtn')], [false, false], 'the touch toolbar leaves these two off');
    await page.tap('#selMoreBtn');
    var look = await menuLook(page);
    assert.equal(look.open, true);
    assert.deepEqual(withoutSuggest(look.entries), TEXT.concat(['ctxStrikeBtn', 'ctxInsertMathBtn'], CLIPBOARD));
    assert.ok(look.bottom <= 844 && look.scrolls === false, 'it fits the phone');
    await page.tap('#ctxStrikeBtn');
    assert.equal(await page.locator('.wo-editable s').count(), 1, 'Strikethrough strikes the selection');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// ED-15 ---------------------------------------------------------------------------------------

/** Publish's blog form: each field's label, the help under it and whether the field names that help. */
function formLook(page) {
  return page.evaluate(function () {
    function seen(n) { return Boolean(n) && n.checkVisibility(); } // false inside a closed <details>
    var fields = {};
    Array.prototype.forEach.call(document.querySelectorAll('#pubPanelBlog input[type="text"], #pubPanelBlog input[type="password"]'), function (input) {
      var label = document.querySelector('label[for="' + input.id + '"]');
      var help = (input.getAttribute('aria-describedby') || '').split(' ').map(function (id) { return document.getElementById(id); })
        .filter(function (n) { return n && n.classList.contains('wo-field-help'); })[0];
      var lr = label.getBoundingClientRect();
      var hr = help ? help.getBoundingClientRect() : null;
      fields[input.id] = {
        seen: seen(input),
        label: label.textContent.trim(),
        help: help ? help.textContent.trim() : '',
        helpSeen: seen(help),
        under: Boolean(hr) && hr.top >= lr.bottom - 1 && Math.abs(hr.left - lr.left) < 2,
        helpSize: help ? parseFloat(getComputedStyle(help).fontSize) : 0,
        placeholder: input.getAttribute('placeholder') || ''
      };
    });
    var advanced = document.getElementById('blogAdvanced');
    return {
      fields: fields,
      advanced: { seen: seen(advanced), open: advanced.open, summary: advanced.querySelector('summary').textContent.trim() },
      scrollsSideways: document.querySelector('#pubPanelBlog').scrollWidth > document.querySelector('#pubPanelBlog').clientWidth + 1
    };
  });
}

var HELP = {
  blogTagsInput: ['Tags', 'Commas between them (optional).'],
  blogSlugInput: ['Web address', 'The end of the post’s link (optional).'],
  blogExcerptInput: ['Excerpt', 'A sentence or two for lists and previews (optional).'],
  blogSiteUrlInput: ['Blog address', 'Where your Ghost blog lives, such as https://your-blog.example'],
  blogApiKeyInput: ['Admin API key', 'From Ghost › Settings › Integrations. Kept for this session only.']
};

[{ width: 1280, height: 800, touch: false }, { width: 390, height: 844, touch: true }].forEach(function (c) {
  test('ED-15: at ' + c.width + ' px Publish\'s blog form says what each field is for under its label; the proxy is under Advanced', async function () {
    var s = await open({ width: c.width, height: c.height }, c.touch);
    try {
      var page = s.page;
      await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
      await (c.touch ? page.tap('#pubTabBlog') : page.click('#pubTabBlog'));
      await page.waitForSelector('#pubPanelBlog:not(.wo-hidden)');
      var look = await formLook(page);
      Object.keys(HELP).forEach(function (id) {
        var f = look.fields[id];
        assert.equal(f.label, HELP[id][0], id + '\'s label');
        assert.equal(f.help, HELP[id][1], id + '\'s help');
        assert.equal(f.helpSeen, true, id + '\'s help is on screen');
        assert.equal(f.under, true, id + '\'s help is under its label');
        assert.ok(f.helpSize >= 12, id + '\'s help is ' + f.helpSize + ' px');
      });
      Object.keys(look.fields).forEach(function (id) {
        assert.equal(look.fields[id].placeholder, '', id + ' has no placeholder standing in for help');
      });
      assert.equal(look.scrollsSideways, false);

      // The proxy: folded under Advanced, in a writer's words.
      assert.deepEqual(look.advanced, { seen: true, open: false, summary: 'Advanced' });
      assert.equal(look.fields.blogProxyUrlInput.seen, false, 'the proxy is folded away');
      await (c.touch ? page.tap('#blogAdvanced summary') : page.click('#blogAdvanced summary'));
      look = await formLook(page);
      var proxy = look.fields.blogProxyUrlInput;
      assert.equal(proxy.seen, true);
      assert.equal(proxy.label, 'Proxy address');
      assert.equal(proxy.help, 'Only needed if your browser blocks the connection.');
      assert.equal(proxy.under, true);
      assert.equal(look.scrollsSideways, false);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('ED-15: a proxy address already in use is not hidden: Advanced opens with it; the key is still kept nowhere', async function () {
  var s = await open({ width: 1280, height: 800 }, false);
  try {
    var page = s.page;
    await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
    await page.click('#pubTabBlog');
    await page.click('#blogAdvanced summary');
    await page.fill('#blogSiteUrlInput', 'https://blog.example');
    await page.fill('#blogApiKeyInput', 'abc123:00ff');
    await page.fill('#blogProxyUrlInput', 'https://relay.example/?url=');
    await page.click('#closePublishModalBtn');
    var stored = await page.evaluate(function () {
      return Object.keys(localStorage).map(function (k) { return localStorage.getItem(k); }).join('\n');
    });
    assert.doesNotMatch(stored, /abc123:00ff/, 'the key is not in this device\'s storage');
    await page.reload();
    await page.waitForSelector('.wo-editable');
    await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
    await page.click('#pubTabBlog');
    await page.waitForSelector('#pubPanelBlog:not(.wo-hidden)');
    var look = await formLook(page);
    assert.equal(look.advanced.open, true, 'Advanced is open on the proxy in use');
    assert.equal(await page.inputValue('#blogProxyUrlInput'), 'https://relay.example/?url=');
    assert.equal(await page.inputValue('#blogApiKeyInput'), '', 'the key did not come back');
  } finally {
    await s.context.close();
  }
});
