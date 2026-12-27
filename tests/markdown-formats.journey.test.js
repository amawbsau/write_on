'use strict';

// Slice M1 (issue #21) in real Chromium: Markdown formats made on a phone by touch, and the lists,
// pastes and links that need a real browser (the keyboard, the clipboard, a new tab, a reload).
// WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own build isn't installed.
//
// Selecting by touch: Playwright has no long-press, and Chromium doesn't select a word on a
// synthetic one, so these journeys tap into the paragraph (a real touch, which puts the caret
// there and focuses it) and then select the words with the Selection API, as the phone's own
// selection handles would. Format, the phone's button, selects the word at the caret itself.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var sampleFirst = require('./helpers/sample-first.js').sampleFirst;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
var DESKTOP = { viewport: { width: 1280, height: 860 } };
var DRAFT = '# Harbour\n\nThe boats came in late and the gulls waited on the wall.\n\nNets dried in the sun.';

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    if (req.url.indexOf('/elsewhere') === 0) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Elsewhere</title><p>A page a link points to.</p>');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = sampleFirst(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

async function openApp(options, md) {
  var context = await browser.newContext(options);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (text) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Harbour' });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, md || DRAFT);
  return { context: context, page: page, errors: errors };
}

function paragraph(page, words) {
  return page.locator('.wo-editable', { hasText: words });
}

/** Select the words in the paragraph that shows them (after a tap has put the caret there). */
function selectWords(page, words) {
  return page.evaluate(function (w) {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf(w) !== -1; })[0];
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node && node.nodeValue.indexOf(w) === -1) node = walker.nextNode();
    var at = node.nodeValue.indexOf(w);
    var r = document.createRange();
    r.setStart(node, at);
    r.setEnd(node, at + w.length);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }, words);
}

function blockText(page, words) {
  return page.evaluate(function (w) {
    var b = window.WriteOnApp.getDoc().blocks.filter(function (x) { return x.variants[x.activeVariant].indexOf(w) !== -1; })[0];
    return b ? { type: b.type, text: b.variants[b.activeVariant] } : null;
  }, words);
}

function selectedText(page) {
  return page.evaluate(function () { return getSelection().toString(); });
}

/** Where a node is, and whether each of its shown buttons is at least 44 x 44. */
function boxOf(page, selector) {
  return page.evaluate(function (sel) {
    var node = document.querySelector(sel);
    var r = node.getBoundingClientRect();
    var small = Array.prototype.filter.call(node.querySelectorAll('button'), function (b) {
      var q = b.getBoundingClientRect();
      return q.width > 0 && (q.width < 44 || q.height < 44);
    }).map(function (b) { return b.id; });
    var bar = document.getElementById('mobileBar');
    var barTop = bar && bar.getBoundingClientRect().height ? bar.getBoundingClientRect().top : window.innerHeight;
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, small: small, barTop: barTop, width: window.innerWidth, hidden: node.classList.contains('wo-hidden') };
  }, selector);
}

function assertOnScreen(box, what) {
  assert.equal(box.hidden, false, what + ' shows');
  assert.ok(box.left >= 0 && box.right <= box.width, what + ' is inside the screen across: ' + JSON.stringify(box));
  assert.ok(box.top >= 0 && box.bottom <= box.barTop, what + ' is above the phone bar and keyboard area: ' + JSON.stringify(box));
  assert.deepEqual(box.small, [], what + ': every button is a 44 px target');
}

test('on a phone, a selection by touch gets Bold, Italic, Link, Quote and lists, on screen, and keeps the selection', async function () {
  var app = await openApp(PHONE);
  var page = app.page;
  await paragraph(page, 'gulls').tap();
  await selectWords(page, 'gulls');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  assertOnScreen(await boxOf(page, '#selectionToolbar'), 'the selection toolbar');
  for (var id of ['selBoldBtn', 'selItalicBtn', 'selQuoteBtn', 'selLinkBtn', 'selBulletBtn', 'selNumberBtn']) {
    assert.equal(await page.locator('#' + id).isVisible(), true, id + ' is in the toolbar');
  }

  await page.locator('#selBoldBtn').tap();
  assert.equal((await blockText(page, 'gulls')).text, 'The boats came in late and the **gulls** waited on the wall.');
  assert.equal(await selectedText(page), 'gulls', 'Bold keeps the selection (T1)');
  await page.locator('#selItalicBtn').tap();
  assert.equal((await blockText(page, 'gulls')).text, 'The boats came in late and the ***gulls*** waited on the wall.');
  assert.equal(await selectedText(page), 'gulls', 'and so does Italic');

  await page.locator('#selBulletBtn').tap();
  assert.equal((await blockText(page, 'gulls')).type, 'ul', 'Bulleted list');
  assert.equal(await page.locator('.wo-block[data-type="ul"] .wo-list-marker').textContent(), '•');
  await paragraph(page, 'gulls').tap();
  await selectWords(page, 'wall');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  await page.locator('#selNumberBtn').tap();
  assert.equal((await blockText(page, 'gulls')).type, 'ol', 'Numbered list');
  assert.equal(await page.locator('.wo-block[data-type="ol"] .wo-list-marker').textContent(), '1.');
  await paragraph(page, 'gulls').tap();
  await selectWords(page, 'wall');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  await page.locator('#selQuoteBtn').tap();
  assert.equal((await blockText(page, 'gulls')).type, 'quote', 'Quote');

  await paragraph(page, 'Nets').tap();
  await selectWords(page, 'Nets');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  await page.locator('#selLinkBtn').tap();
  await page.waitForSelector('#linkPopover:not(.wo-hidden)');
  assertOnScreen(await boxOf(page, '#linkPopover'), 'the link box');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'linkUrlInput', 'ready for the address');
  await page.keyboard.type('example.com/nets');
  await page.locator('#linkApplyBtn').tap();
  assert.equal((await blockText(page, 'Nets')).text, '[Nets](https://example.com/nets) dried in the sun.');
  assert.equal(await page.locator('a.wo-link').getAttribute('href'), 'https://example.com/nets');
  assert.equal(await page.evaluate(function () { return document.activeElement.classList.contains('wo-editable'); }), true, 'the caret is back in the paragraph');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('on a phone, Format selects the word at the caret, and its toolbar links it', async function () {
  var app = await openApp(PHONE);
  var page = app.page;
  await paragraph(page, 'gulls').tap();
  await page.evaluate(function () {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf('gulls') !== -1; })[0];
    var node = ed.firstChild;
    var r = document.createRange();
    r.setStart(node, node.nodeValue.indexOf('gulls') + 2);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  await page.locator('#mobileFormatBtn').tap();
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  assert.equal(await selectedText(page), 'gulls');
  assertOnScreen(await boxOf(page, '#selectionToolbar'), 'the toolbar Format opens');
  await page.locator('#selLinkBtn').tap();
  await page.locator('#linkUrlInput').fill('https://gulls.example');
  await page.locator('#linkApplyBtn').tap();
  assert.equal((await blockText(page, 'gulls')).text, 'The boats came in late and the [gulls](https://gulls.example) waited on the wall.');
  await app.context.close();
});

test('typed lists: "- " and "1. " start them, Enter continues, Enter on an empty item ends; they survive a reload', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nStart.');
  var page = app.page;
  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- nets');
  await page.keyboard.press('Enter');
  await page.keyboard.type('floats');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1. cast off');
  await page.keyboard.press('Enter');
  await page.keyboard.type('haul in');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Done.');
  var types = function () { return page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type; }); }); };
  assert.deepEqual(await types(), ['h1', 'p', 'ul', 'ul', 'ol', 'ol', 'p']);
  assert.deepEqual(await page.locator('.wo-list-marker').allTextContents(), ['•', '•', '1.', '2.']);
  var clean = await page.evaluate(function () { return window.WriteOnApp.exportCleanMarkdown(); });
  assert.equal(clean, '# Harbour\n\nStart.\n\n- nets\n- floats\n\n1. cast off\n2. haul in\n\nDone.\n');

  await page.waitForFunction(function () { return window.WriteOnApp.getState().docs.some(function (d) { return JSON.stringify(d).indexOf('haul in') !== -1; }); });
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () {
    var d = window.WriteOnApp.getState().docs.filter(function (x) { return JSON.stringify(x).indexOf('haul in') !== -1; })[0];
    window.WriteOnApp.switchDraft(d.id);
  });
  assert.deepEqual(await types(), ['h1', 'p', 'ul', 'ul', 'ol', 'ol', 'p'], 'the lists are still lists after a reload');
  assert.deepEqual(await page.locator('.wo-list-marker').allTextContents(), ['•', '•', '1.', '2.']);
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('pasting Markdown from the clipboard: lines become blocks, an address over a selection links it', async function () {
  var app = await openApp(DESKTOP);
  var page = app.page;
  await app.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl.replace(/\/$/, '') });
  await paragraph(page, 'Nets').click();
  await page.keyboard.press('End');
  await page.evaluate(function () { return navigator.clipboard.writeText(' Then:\n\n- ropes\n- floats\n\n1. haul\n2. stow'); });
  await page.keyboard.press('Control+V');
  var blocks = await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; }); });
  assert.deepEqual(blocks.slice(2), ['p:Nets dried in the sun. Then:', 'ul:ropes', 'ul:floats', 'ol:haul', 'ol:stow']);

  await paragraph(page, 'gulls').click();
  await selectWords(page, 'gulls');
  await page.evaluate(function () { return navigator.clipboard.writeText('https://example.com/gulls'); });
  await page.keyboard.press('Control+V');
  assert.equal((await blockText(page, 'gulls')).text, 'The boats came in late and the [gulls](https://example.com/gulls) waited on the wall.');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('a link: a click shows its box, Open and Ctrl+click open it in a new tab', async function () {
  var target = baseUrl + 'elsewhere';
  var app = await openApp(DESKTOP, 'See [the harbour](' + target + ') today.');
  var page = app.page;
  var link = page.locator('a.wo-link');
  assert.equal(await link.getAttribute('target'), '_blank');
  await link.click();
  await page.waitForSelector('#linkPopover:not(.wo-hidden)');
  assert.equal(await page.locator('#linkUrlInput').inputValue(), target);
  assert.equal(page.url(), baseUrl, 'the editor stays put');
  var opened = app.context.waitForEvent('page');
  await page.locator('#linkOpenBtn').click();
  var tab = await opened;
  await tab.waitForLoadState();
  assert.equal(tab.url(), target, 'Open opens the link in a new tab');
  await tab.close();

  opened = app.context.waitForEvent('page');
  await link.click({ modifiers: ['Control'] });
  tab = await opened;
  await tab.waitForLoadState();
  assert.equal(tab.url(), target, 'Ctrl+click opens it at once');
  assert.equal(page.url(), baseUrl);
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

// The owner's phone (13 December): a long-press on a word opened the whole right-click menu over
// the words, the selection handles and the keyboard. By touch it is now the compact toolbar,
// formats first, above the selection; ••• opens the full menu, its key hints left out.
// A long-press is a real tap (Chromium records a touch pointer) and then the contextmenu event
// Android sends; Playwright has no long-press of its own.
test('on a phone, a long-press on a word shows the compact toolbar above it, formats first, no Σ; ••• opens the full menu without key hints', async function () {
  var app = await openApp(PHONE);
  var page = app.page;
  await paragraph(page, 'gulls').tap();
  await selectWords(page, 'gulls');
  await page.evaluate(function () {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf('gulls') !== -1; })[0];
    var r = getSelection().getRangeAt(0).getBoundingClientRect();
    ed.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + 4 }));
  });
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#contextMenu').isVisible(), false, 'no full menu over the words');
  assertOnScreen(await boxOf(page, '#selectionToolbar'), 'the toolbar');
  var layout = await page.evaluate(function () {
    var shown = Array.prototype.filter.call(document.querySelectorAll('#selectionToolbar button'), function (b) { return b.getClientRects().length > 0; });
    shown.sort(function (a, b) {
      var ra = a.getBoundingClientRect();
      var rb = b.getBoundingClientRect();
      return Math.round(ra.top) - Math.round(rb.top) || ra.left - rb.left;
    });
    var bar = document.getElementById('selectionToolbar').getBoundingClientRect();
    var sel = getSelection().getRangeAt(0).getBoundingClientRect();
    return { order: shown.map(function (b) { return b.id; }), above: bar.bottom <= sel.top, selected: getSelection().toString(), kbd: Array.prototype.some.call(document.querySelectorAll('#selectionToolbar kbd'), function (k) { return k.getClientRects().length > 0; }) };
  });
  assert.deepEqual(layout.order.slice(0, 10), ['selBoldBtn', 'selItalicBtn', 'selQuoteBtn', 'selBulletBtn', 'selNumberBtn', 'selLinkBtn', 'selH1Btn', 'selH2Btn', 'selH3Btn', 'selAltBtn'], 'formats first');
  assert.equal(layout.order[layout.order.length - 1], 'selMoreBtn', '••• last');
  assert.equal(layout.order.indexOf('selMathBtn'), -1, 'no Σ by touch (owner, 13 December)');
  assert.equal(layout.above, true, 'above the selection, clear of the handles below it');
  assert.equal(layout.selected, 'gulls', 'the selection is kept');
  assert.equal(layout.kbd, false);

  await page.locator('#selH1Btn').tap();
  assert.equal((await blockText(page, 'gulls')).type, 'h1');
  await paragraph(page, 'gulls').tap();
  await selectWords(page, 'gulls');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  await page.locator('#selMoreBtn').tap();
  await page.waitForSelector('#contextMenu:not(.wo-hidden)');
  var menu = await page.evaluate(function () {
    var shownKbd = Array.prototype.filter.call(document.querySelectorAll('#contextMenu kbd'), function (k) { return k.getClientRects().length > 0 && k.textContent; });
    return { kbd: shownKbd.length, math: document.getElementById('ctxInsertMathBtn').getClientRects().length > 0, ghost: document.getElementById('ctxGhostBtn').getClientRects().length > 0 };
  });
  assert.deepEqual(menu, { kbd: 0, math: true, ghost: true }, 'the full menu: every action, ∑ included, no key hints');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('with a mouse, right-click still opens the full menu with its key hints', async function () {
  var app = await openApp(DESKTOP);
  var page = app.page;
  await paragraph(page, 'gulls').click({ button: 'right' });
  await page.waitForSelector('#contextMenu:not(.wo-hidden)');
  var kbd = await page.evaluate(function () {
    return Array.prototype.filter.call(document.querySelectorAll('#contextMenu kbd'), function (k) { return k.getClientRects().length > 0 && k.textContent; }).length;
  });
  assert.ok(kbd > 0, 'key hints shown');
  await app.context.close();
});

// ---------------------------------------------------------------------------------------------
// Slice M2 in real Chromium: code blocks, nested lists, start numbers, strikethrough and
// addresses linked as they're typed, by the keyboard, kept over a reload.

function blocksOf(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return { type: b.type, indent: b.indent || 0, text: b.variants[b.activeVariant] }; });
  });
}

async function reloadDraftWith(page, words) {
  await page.waitForFunction(function (w) {
    return window.WriteOnApp.getState().docs.some(function (d) { return JSON.stringify(d).indexOf(w) !== -1; });
  }, words);
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (w) {
    var d = window.WriteOnApp.getState().docs.filter(function (x) { return JSON.stringify(x).indexOf(w) !== -1; })[0];
    window.WriteOnApp.switchDraft(d.id);
  }, words);
}

test('M2: a code block typed with the keyboard: "```js", Enter, lines, an empty line kept, Enter twice to leave; in monospace; kept over a reload', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nStart.');
  var page = app.page;
  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```js');
  await page.keyboard.press('Enter');
  await page.keyboard.type('if (a || b) {');
  await page.keyboard.press('Enter');
  await page.keyboard.type('  go("now");');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('}');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('After the code.');
  var blocks = await blocksOf(page);
  assert.deepEqual(blocks.map(function (b) { return b.type; }), ['h1', 'p', 'code', 'p']);
  assert.equal(blocks[2].text, 'if (a || b) {\n  go("now");\n\n}', 'straight quotes, every line and the empty one kept');
  assert.equal(blocks[3].text, 'After the code.');
  var look = await page.locator('.wo-code').evaluate(function (ed) {
    var cs = getComputedStyle(ed);
    return { font: cs.fontFamily, lines: Math.round(ed.getBoundingClientRect().height / parseFloat(cs.lineHeight)) };
  });
  assert.match(look.font, /mono|Menlo|Consolas/i, 'monospace');
  assert.ok(look.lines >= 4, 'all four lines show, the empty one too: ' + JSON.stringify(look));

  await reloadDraftWith(page, 'After the code.');
  blocks = await blocksOf(page);
  assert.equal(blocks[2].type, 'code');
  assert.equal(blocks[2].text, 'if (a || b) {\n  go("now");\n\n}');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('M2: Tab and Shift+Tab nest list items a step in and out, and the page shows each level further in', async function () {
  var app = await openApp(DESKTOP, '- nets\n\n- floats\n\n- ropes\n\n1. one\n\n2. two');
  var page = app.page;
  var markerLeft = function (i) {
    return page.locator('.wo-list-marker').nth(i).evaluate(function (m) { return m.getBoundingClientRect().left; });
  };
  var top = await markerLeft(0);
  await paragraph(page, 'floats').click();
  await page.keyboard.press('Tab');
  await paragraph(page, 'ropes').click();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  assert.deepEqual((await blocksOf(page)).map(function (b) { return b.indent; }), [0, 1, 2, 0, 0]);
  assert.equal(await markerLeft(1) - top, 28, 'a level is 28 px in');
  assert.equal(await markerLeft(2) - top, 56);
  assert.equal(await page.evaluate(function () { return document.activeElement.textContent; }), 'ropes', 'the caret stays in the item');
  await page.keyboard.type(' too');
  await page.keyboard.press('Shift+Tab');
  assert.deepEqual((await blocksOf(page)).map(function (b) { return b.indent; }), [0, 1, 1, 0, 0]);
  assert.equal((await blocksOf(page))[2].text, 'ropes too');

  await paragraph(page, 'two').click();
  await page.keyboard.press('Tab');
  assert.deepEqual(await page.locator('.wo-list-marker').allTextContents(), ['•', '◦', '◦', '1.', '1.']);
  await reloadDraftWith(page, 'ropes too');
  assert.deepEqual((await blocksOf(page)).map(function (b) { return b.indent; }), [0, 1, 1, 0, 1], 'kept over a reload');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('M2: typing an address and a space links it; Ctrl+Z straight after unlinks it and the typing carries on', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nStart.');
  var page = app.page;
  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' See https://example.com/harbour ');
  assert.equal((await blocksOf(page))[1].text, 'Start. See [https://example.com/harbour](https://example.com/harbour) ');
  assert.equal(await page.locator('a.wo-link').getAttribute('href'), 'https://example.com/harbour');
  await page.keyboard.type('now.');
  assert.equal((await blocksOf(page))[1].text, 'Start. See [https://example.com/harbour](https://example.com/harbour) now.', 'typing goes on after the link, not in it');

  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Or www.example.org ');
  await page.keyboard.press('Control+z');
  assert.equal((await blocksOf(page))[1].text, 'Start. See [https://example.com/harbour](https://example.com/harbour) now. Or www.example.org ', 'Undo takes back only the new link');
  assert.equal(await page.locator('a.wo-link').count(), 1);
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('M2: Strikethrough is on the desktop toolbar, not the touch one; struck words keep full ink, ghosted ones are dimmed without a line', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nWas ~~late~~ and {~~gone~~} today.');
  var page = app.page;
  var looks = await page.evaluate(function () {
    function look(node) {
      var cs = getComputedStyle(node);
      return { line: cs.textDecorationLine, color: cs.color };
    }
    var ed = document.querySelectorAll('.wo-editable')[1];
    return { struck: look(ed.querySelector('s')), ghost: look(ed.querySelector('.wo-ghost')), plain: look(ed) };
  });
  assert.equal(looks.struck.line, 'line-through');
  assert.equal(looks.struck.color, looks.plain.color, 'struck words are in full ink');
  assert.notEqual(looks.ghost.line, 'line-through', 'ghosted words have no line through them');
  assert.notEqual(looks.ghost.color, looks.plain.color, 'and are dimmed');

  await paragraph(page, 'today').click();
  await selectWords(page, 'today');
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  assert.equal(await page.locator('#selStrikeBtn').isVisible(), true, 'the desktop toolbar has Strikethrough');
  await page.locator('#selStrikeBtn').click();
  assert.equal((await blocksOf(page))[1].text, 'Was ~~late~~ and {~~gone~~} ~~today~~.');
  await app.context.close();

  var phone = await openApp(PHONE);
  await paragraph(phone.page, 'gulls').tap();
  await selectWords(phone.page, 'gulls');
  await phone.page.locator('.wo-editable', { hasText: 'gulls' }).dispatchEvent('contextmenu');
  await phone.page.waitForSelector('#selectionToolbar.is-touch:not(.wo-hidden)');
  assert.equal(await phone.page.locator('#selStrikeBtn').isVisible(), false, 'the touch toolbar leaves it off (owner, 13 December)');
  assert.deepEqual(phone.errors, []);
  await phone.context.close();
});

// Slice U20 (the owner, 15 December 2026): a quote typed with its own opening mark shows one mark,
// the red one the page draws; the typed one stays in the text, and the start of the quote can
// still be reached and edited with the keyboard.
test('U20: a quote typed as “text” shows one opening mark, keeps the typed one, and its start can still be edited', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nStart.');
  var page = app.page;
  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> "Gulls waited."');
  var quote = page.locator('.wo-block[data-type="quote"] .wo-editable');
  var shown = await quote.evaluate(function (ed) {
    return { text: ed.innerText, mark: getComputedStyle(ed, '::before').content };
  });
  assert.match(shown.mark, /^"“"/, 'the red mark the page draws');
  // U22 (16 December 2026) hides the typed closing mark too, so neither typed mark shows.
  assert.equal(shown.text, 'Gulls waited.', 'and no second, typed mark: ' + JSON.stringify(shown));
  var blocks = await blocksOf(page);
  assert.equal(blocks[2].type, 'quote');
  assert.equal(blocks[2].text, '“Gulls waited.”', 'the typed mark is kept in the text');

  await page.keyboard.press('Home');
  await page.keyboard.type('The ');
  assert.equal((await blocksOf(page))[2].text, '“The Gulls waited.”', 'Home and typing edit the start, after the kept mark');
  await page.keyboard.press('Home');
  for (var i = 0; i < 4; i += 1) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.type('A ');
  assert.equal((await blocksOf(page))[2].text, '“A Gulls waited.”', 'the caret moves and selects at the start');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  blocks = await blocksOf(page);
  assert.equal(blocks[2].type, 'p', 'Backspace at the start makes the quote a paragraph');
  assert.equal(blocks[2].text, '“A Gulls waited.”');
  assert.equal(await page.locator('.wo-block .wo-editable').nth(2).evaluate(function (ed) { return ed.innerText; }), '“A Gulls waited.”', 'and its mark shows again');

  await reloadDraftWith(page, 'Gulls waited');
  assert.equal((await blocksOf(page))[2].text, '“A Gulls waited.”', 'kept over a reload');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

// Slice U22 (the owner, 16 December 2026): a faint pair of large marks, one at each end of a quote,
// level with each other and the same space from the words; the typed marks are hidden and kept.
// The drawn marks are pseudo-elements, which have no boxes to measure, so the measure stands real
// spans with the marks' computed styles in their places for a moment.
function quoteMarksLook(ed) {
  var styles = { open: getComputedStyle(ed, '::before'), close: getComputedStyle(ed, '::after') };
  var look = { text: ed.innerText, open: styles.open.content, close: styles.close.content, opacity: styles.open.opacity + ' ' + styles.close.opacity };
  var height = ed.getBoundingClientRect().height;
  var off = document.createElement('style');
  off.textContent = '.u22-probe::before, .u22-probe::after { content: none !important; }';
  document.head.appendChild(off);
  ed.classList.add('u22-probe');
  look.heightWithout = ed.getBoundingClientRect().height;
  look.height = height;
  function stand(style, glyph) {
    var span = document.createElement('span');
    span.textContent = glyph;
    ['fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'lineHeight', 'verticalAlign', 'marginLeft', 'marginRight'].forEach(function (p) { span.style[p] = style[p]; });
    return span;
  }
  var open = stand(styles.open, '“');
  var close = stand(styles.close, '”');
  ed.insertBefore(open, ed.firstChild);
  ed.appendChild(close);
  var words = document.createRange();
  words.setStartAfter(open);
  words.setEndBefore(close);
  var rects = words.getClientRects();
  var o = open.getBoundingClientRect();
  var c = close.getBoundingClientRect();
  look.tops = [o.top, c.top];
  look.gaps = [rects[0].left - o.right, c.left - rects[rects.length - 1].right];
  open.remove();
  close.remove();
  ed.classList.remove('u22-probe');
  off.remove();
  return look;
}

test('U22: a typed “quote”. shows the two drawn marks, neither typed one, level and evenly spaced; its start and end still edit', async function () {
  var app = await openApp(DESKTOP, '# Harbour\n\nStart.');
  var page = app.page;
  await paragraph(page, 'Start.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> “Gulls waited”.');
  var quote = page.locator('.wo-block[data-type="quote"] .wo-editable');
  var look = await quote.evaluate(quoteMarksLook);
  assert.match(look.open, /^"“"/, 'the drawn opening mark');
  assert.match(look.close, /^"”"/, 'the drawn closing mark');
  assert.equal(look.opacity, '0.35 0.35', 'both faint');
  assert.equal(look.text, 'Gulls waited.', 'neither typed mark shows; the full stop does: ' + JSON.stringify(look));
  assert.equal(look.height, look.heightWithout, 'the marks don\'t change the line\'s height');
  assert.ok(Math.abs(look.tops[0] - look.tops[1]) <= 1, 'the marks are level: ' + look.tops);
  assert.ok(look.gaps[0] > 0 && Math.abs(look.gaps[0] - look.gaps[1]) <= 1, 'and the same space from the words: ' + look.gaps);
  assert.equal((await blocksOf(page))[2].text, '“Gulls waited”.', 'both typed marks are kept in the text');

  await page.keyboard.press('End');
  await page.keyboard.type(' Nets');
  assert.equal((await blocksOf(page))[2].text, '“Gulls waited. Nets”', 'typing at the end goes inside the marks, as they show');
  await page.keyboard.press('Backspace');
  assert.equal((await blocksOf(page))[2].text, '“Gulls waited. Net”', 'Backspace at the end deletes a letter');
  await page.keyboard.press('Home');
  await page.keyboard.type('The ');
  assert.equal((await blocksOf(page))[2].text, '“The Gulls waited. Net”', 'Home and typing edit the start');
  assert.equal(await quote.evaluate(function (ed) { return ed.innerText; }), 'The Gulls waited. Net');

  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> “Terns” flew');
  assert.equal((await blocksOf(page))[3].text, '“Terns flew”', 'a space and words after a typed closing mark go inside it');
  assert.equal(await page.locator('.wo-block[data-type="quote"] .wo-editable').nth(1).evaluate(function (ed) { return ed.innerText; }), 'Terns flew');

  await reloadDraftWith(page, 'Gulls waited');
  assert.equal((await blocksOf(page))[2].text, '“The Gulls waited. Net”', 'kept over a reload');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('M4: Shift+Enter breaks the line in place: the caret and the typing go on the new line, kept over a reload', async function () {
  var s = await openApp(DESKTOP, 'Roses are red, violets blue.');
  var ed = paragraph(s.page, 'Roses');
  await ed.click();
  await s.page.evaluate(function () {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf('Roses') !== -1; })[0];
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node.nodeValue.indexOf(', violets') === -1) node = walker.nextNode();
    var r = document.createRange();
    r.setStart(node, node.nodeValue.indexOf(', violets') + 1);
    r.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  var before = await ed.boundingBox();
  await s.page.keyboard.press('Shift+Enter');
  await s.page.keyboard.press('Delete');
  await s.page.keyboard.type('and ');
  var text = await s.page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[0].variants[0]; });
  assert.equal(text, 'Roses are red,\\\nand violets blue.');
  var after = await ed.boundingBox();
  assert.ok(after.height > before.height * 1.6, 'the paragraph is a line taller: ' + before.height + ' to ' + after.height);
  var lines = await s.page.evaluate(function () {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf('Roses') !== -1; })[0];
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var tops = [];
    for (var n = walker.nextNode(); n; n = walker.nextNode()) {
      var r = document.createRange();
      r.selectNodeContents(n);
      tops.push([n.nodeValue, Math.round(r.getBoundingClientRect().top)]);
    }
    return tops;
  });
  assert.ok(lines[0][1] < lines[lines.length - 1][1], 'the words after the break are lower: ' + JSON.stringify(lines));

  await s.page.keyboard.press('End');
  await s.page.keyboard.press('Shift+Enter');
  await s.page.keyboard.type('Sugar is sweet.');
  await s.page.waitForFunction(function () {
    var st = document.getElementById('saveStatus').textContent;
    return window.WriteOnApp.getDoc().blocks[0].variants[0].indexOf('Sugar') !== -1 && st.indexOf('Saving') === -1;
  });
  await s.page.reload();
  await s.page.waitForSelector('.wo-editable');
  var kept = await s.page.evaluate(function () {
    var doc = window.WriteOnApp.getState().docs.filter(function (d) { return JSON.stringify(d.blocks).indexOf('Sugar') !== -1; })[0];
    return doc ? doc.blocks[0].variants[0] : null;
  });
  assert.equal(kept, 'Roses are red,\\\nand violets blue.\\\nSugar is sweet.');
  assert.deepEqual(s.errors, []);
  await s.context.close();
});


test('a word of a link double-clicked and made bold, then typed beside, stays in the one link; so with struck words', async function () {
  var s = await openApp(DESKTOP, 'See the [long blue link](https://example.com/a) now.\n\nCut ~~these struck words~~ here.');
  async function boldWord(paragraphWith, word) {
    var at = await s.page.evaluate(function (w) {
      var walker = document.createTreeWalker(document.getElementById('editorContainer'), NodeFilter.SHOW_TEXT);
      for (var n = walker.nextNode(); n; n = walker.nextNode()) {
        var i = n.nodeValue.indexOf(w);
        if (i === -1) continue;
        var r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + w.length);
        var box = r.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }
      return null;
    }, word);
    await s.page.mouse.dblclick(at.x, at.y);
    assert.equal((await selectedText(s.page)).trim(), word);
    await s.page.keyboard.press('ControlOrMeta+b');
    return (await blockText(s.page, paragraphWith)).text;
  }
  assert.equal(await boldWord('See the', 'blue'), 'See the [long **blue** link](https://example.com/a) now.');
  await s.page.keyboard.press('ControlOrMeta+b');
  assert.equal((await blockText(s.page, 'See the')).text, 'See the [long blue link](https://example.com/a) now.');
  await s.page.keyboard.press('ControlOrMeta+b');
  await s.page.keyboard.press('End');
  await s.page.keyboard.type(' Yes.');
  assert.equal((await blockText(s.page, 'See the')).text, 'See the [long **blue** link](https://example.com/a) now. Yes.');
  await s.page.keyboard.press('Escape'); // the link's box, which the double click opened, is over the next paragraph
  assert.equal(await boldWord('Cut', 'struck'), 'Cut ~~these **struck** words~~ here.');
  await s.page.keyboard.press('End');
  await s.page.keyboard.type(' Yes.');
  assert.equal((await blockText(s.page, 'Cut')).text, 'Cut ~~these **struck** words~~ here. Yes.');
  assert.deepEqual(s.errors, []);
  await s.context.close();
});
