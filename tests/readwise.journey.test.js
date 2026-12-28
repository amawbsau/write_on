'use strict';

// The Readwise connection in real Chromium against the running server (docs/adr/0070; stream #293,
// slice C3), with a stand-in for Readwise that the server's outbound fetch is pointed at, so
// nothing leaves the machine and no test reaches readwise.io. Signed in on the hosted app: Settings
// has Connections; a token Readwise refuses is said plainly; a good one connects and the section
// reads "Connected · N highlights in M sources"; the token is in no response to the page, no
// storage and no request to any origin but this one; it is still connected after a reload;
// Disconnect removes it. At 1440 and at a phone's 390 px by touch, in the light, dark and Midnight
// blue themes: the section fits, its words can be read and its buttons can be pressed. The console
// stays clean. Every token is a dummy made per run.
//
// Slice C3b, in the same two sign-ins: "From Readwise…" in the Sources tab, the picker by the
// keyboard at 1440 (search, the listbox, three ticks) and as two steps by touch at 390, in each
// theme; the cards added, grouped, each saying "Readwise"; the picker again with them dimmed; one
// added to the essay with its citation; Midnight blue's card at 280 px; Disconnect, and the cards stay.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var path = require('node:path');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;
var heldAtLargest = require('./helpers/text-size.js').heldAtLargest;
var fakeReadwise = require('../server/test/helpers/fake-readwise.js').fakeReadwise;

var rw = null;
var app = hostedApp({ start: { readwiseFetch: function (url, init) { return rw.fetch(url, init); } } });
// WRITE_ON_SHOTS=<folder> keeps pictures of the section, for a pull request's description.
var SHOTS = process.env.WRITE_ON_SHOTS || '';

test.before(async function () { rw = await fakeReadwise(); });
test.after(async function () { if (rw) await rw.close(); });

async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

/** A new writer, registered with a passkey and signed in: { context, page, problems, elsewhere, leaks }. */
async function writer(viewport, touch, token) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: SHOTS ? 2 : 1 });
  var page = await context.newPage();
  var seen = { context: context, page: page, problems: [], elsewhere: [], leaks: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(app.origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url()); });
  page.on('response', function (res) {
    if (!/\/api\//.test(res.url())) return;
    res.text().then(function (text) { if (text.indexOf(token) !== -1) seen.leaks.push(res.url()); }, function () {});
  });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Writer');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  return seen;
}

function line(page) {
  return page.textContent('#readwiseLine');
}

function waitForLine(page, pattern) {
  return page.waitForFunction(function (source) { return new RegExp(source).test(document.getElementById('readwiseLine').textContent); }, pattern.source);
}

function theme(page, id) {
  return page.evaluate(function (t) {
    document.querySelector('#settingTheme input[value="' + t + '"]').click();
  }, id).then(function () {
    return lookSettled(page); // read once the change has crossed over
  }).then(function () {
    return page.evaluate(function () { return document.documentElement.dataset.theme; });
  });
}

/** How the section looks: every shown part inside the dialog and the window, and each text's contrast with what is behind it. */
function look(page) {
  return page.evaluate(function () {
    function rgba(c) { return (c.match(/[\d.]+/g) || []).map(Number); }
    function lum(c) {
      return rgba(c).slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function behind(node) {
      for (var n = node; n; n = n.parentElement) {
        var bg = getComputedStyle(n).backgroundColor;
        var parts = rgba(bg);
        if (parts.length === 3 || parts[3] === 1) return bg;
      }
      return 'rgb(255, 255, 255)';
    }
    var panel = document.getElementById('settingsPanel-connections');
    var modal = document.querySelector('#settingsModal .wo-modal').getBoundingClientRect();
    var ids = ['readwiseToken', 'readwiseTokenLink', 'readwiseConnectBtn', 'readwiseLine', 'readwiseDisconnectBtn', 'readwiseStatus', 'readwiseKept'];
    var shown = ids.map(function (id) { return document.getElementById(id); }).filter(function (n) { return n.checkVisibility() && n.textContent.trim() !== '' || (n.id === 'readwiseToken' && n.checkVisibility()); });
    var texts = [panel.querySelector('h3'), panel.querySelector('.wo-setting-note'), panel.querySelector('label[for="readwiseToken"]')].concat(shown)
      .filter(function (n) { return n.checkVisibility() && n.id !== 'readwiseToken'; });
    return {
      outside: shown.filter(function (n) {
        var r = n.getBoundingClientRect();
        return !(r.width > 0 && r.left >= modal.left - 0.5 && r.right <= modal.right + 0.5 && r.right <= window.innerWidth);
      }).map(function (n) { return n.id; }),
      faint: texts.map(function (n) { return [n.id || n.tagName, Math.round(contrast(getComputedStyle(n).color, behind(n)) * 10) / 10]; }).filter(function (t) { return t[1] < 4.5; }),
      heights: shown.filter(function (n) { return n.tagName === 'BUTTON' || n.tagName === 'A'; }).map(function (n) { return Math.round(n.getBoundingClientRect().height); }),
      sideways: document.documentElement.scrollWidth - window.innerWidth
    };
  });
}

async function looksRight(page, name, touch) {
  for (var id of ['light', 'dark', 'jason-midnight']) {
    assert.equal(await theme(page, id), id);
    await page.waitForTimeout(350); // the theme's colours fade in
    var seen = await look(page);
    assert.deepEqual([seen.outside, seen.faint, seen.sideways], [[], [], 0], name + ' in ' + id);
    if (touch) assert.ok(seen.heights.every(function (h) { return h >= 44; }), name + ' in ' + id + ': 44 px targets, ' + seen.heights);
    await shot(page, 'c3-' + name + '-' + id);
  }
  await theme(page, 'light');
}

/** The picker as it looks: what is shown of it inside the dialog and the window, each text's contrast, its targets' sizes. */
function lookAtPicker(page) {
  return page.evaluate(function () {
    function rgba(c) { return (c.match(/[\d.]+/g) || []).map(Number); }
    function lum(c) {
      return rgba(c).slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function behind(node) {
      for (var n = node; n; n = n.parentElement) {
        var bg = getComputedStyle(n).backgroundColor;
        var parts = rgba(bg);
        if (parts.length === 3 || parts[3] === 1) return bg;
      }
      return 'rgb(255, 255, 255)';
    }
    var modal = document.querySelector('#readwisePickerModal .wo-modal');
    var box = modal.getBoundingClientRect();
    var texts = Array.prototype.filter.call(modal.querySelectorAll('h2, h3, p, label[for], button, .wo-rw-source > span, .wo-rw-highlight-says > span'), function (n) {
      return n.checkVisibility() && n.textContent.trim() !== '';
    });
    var targets = Array.prototype.filter.call(modal.querySelectorAll('button, input, .wo-rw-source, .wo-rw-highlight label'), function (n) { return n.checkVisibility() && n.type !== 'checkbox'; });
    function name(n) { return n.id || n.className + ':' + n.textContent.slice(0, 20); }
    return {
      outside: texts.concat(targets).filter(function (n) {
        var r = n.getBoundingClientRect();
        return !(r.width > 0 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.right <= window.innerWidth + 0.5);
      }).map(name),
      faint: texts.map(function (n) { return [name(n), Math.round(contrast(getComputedStyle(n).color, behind(n)) * 10) / 10]; }).filter(function (t) { return t[1] < 4.5; }),
      small: targets.filter(function (n) { return n.getBoundingClientRect().height < 43.5; }).map(name),
      sideways: document.documentElement.scrollWidth - window.innerWidth
    };
  });
}

async function pickerLooksRight(page, name, touch) {
  for (var id of ['light', 'dark', 'jason-midnight']) {
    assert.equal(await theme(page, id), id);
    await page.waitForTimeout(350); // the theme's colours fade in
    var seen = await lookAtPicker(page);
    assert.deepEqual([seen.outside, seen.faint, seen.sideways], [[], [], 0], name + ' in ' + id);
    if (touch) assert.deepEqual(seen.small, [], name + ' in ' + id + ': 44 px targets');
    await shot(page, 'c3b-' + name + '-' + id);
  }
  await theme(page, 'light');
}

function matchLine(page, pattern) {
  return page.waitForFunction(function (source) { return new RegExp(source).test(document.getElementById('readwiseMatchLine').textContent); }, pattern.source);
}

function highlightRows(page) {
  return page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#readwiseHighlightList > li'), function (row) {
      var box = row.querySelector('input');
      var meta = row.querySelector('.wo-rw-highlight-meta');
      return [box.checked, box.disabled, meta ? meta.textContent : ''];
    });
  });
}

function cardWords(page) {
  return page.locator('#sourceCardsList .wo-source-card-from').allInnerTexts();
}

/** From "From Readwise…" at 1440, by the keyboard: search, choose, tick three, add; then the cards, the picker again, the essay, Midnight blue. */
async function pickAtDesk(page) {
  await page.click('#sourcesToggleBtn');
  await page.click('#fromReadwiseBtn');
  await matchLine(page, /^3 sources in your Readwise library$/);
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'readwiseSearch');
  var before = rw.state.asked.length;
  await page.keyboard.type('walking');
  await matchLine(page, /^3 sources match “walking”$/);
  assert.equal(rw.state.asked.length, before, 'a search asks Readwise nothing more: the server searches the list it read');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('role') + ' ' + document.activeElement.firstChild.textContent; }), 'option Wanderlust: A History of Walking');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#readwiseHighlightList > li:nth-child(3)');
  // Q2 (OQ-06 A): the picker follows the text size, and holds at the largest.
  assert.deepEqual(await heldAtLargest(page, 'the Readwise picker', '#readwisePickerModal .wo-modal', false), []);
  assert.equal(await page.textContent('#readwiseSourceLine'), 'Rebecca Solnit · 3 highlights');
  assert.deepEqual(await highlightRows(page), [[false, false, 'p. 5'], [false, false, 'p. 14'], [false, false, '']], 'a page only where Readwise has one');
  for (var i = 0; i < 3; i += 1) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
  }
  assert.equal(await page.textContent('#readwiseChosen'), '3 highlights chosen');
  // The dialog holds the keyboard: Tab from its last button comes round to its first.
  await page.focus('#readwiseAddBtn');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'readwisePickerClose');
  await pickerLooksRight(page, 'picker-1440', false);

  await page.click('#readwiseAddBtn');
  assert.equal(await page.isVisible('#readwisePickerModal'), false);
  assert.equal(await page.locator('.wo-toast').last().innerText(), '3 cards addedUndo');
  assert.deepEqual(await page.locator('#sourceCardsList .wo-source-group-head').allInnerTexts(), ['SOLNIT, WANDERLUST: A HISTORY OF WALKING\n3']);
  assert.deepEqual(await cardWords(page), ['Readwise', 'Readwise', 'Readwise']);
  var link = page.locator('#sourceCardsList .wo-source-card').first().locator('.wo-source-card-menu a');
  assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('target'), await link.getAttribute('rel')], ['https://readwise.io/open/9001', '_blank', 'noopener noreferrer']);

  // Again: the three are cards now, dimmed by their words' colour, not to be ticked. Esc closes; the keyboard is back on the button.
  await page.click('#fromReadwiseBtn');
  await matchLine(page, /^3 sources in your Readwise library$/);
  await page.locator('#readwiseSourceList [role="option"]').first().click();
  await page.waitForSelector('#readwiseHighlightList > li:nth-child(3)');
  assert.deepEqual(await highlightRows(page), [[false, true, 'p. 5 · Already a card in this essay'], [false, true, 'p. 14 · Already a card in this essay'], [false, true, 'Already a card in this essay']]);
  assert.equal(await page.evaluate(function () { return getComputedStyle(document.querySelector('.wo-rw-highlight.is-card')).opacity; }), '1');
  await pickerLooksRight(page, 'picker-again-1440', false);
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#readwisePickerModal'), false);
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'fromReadwiseBtn');

  // One into the essay (C2), typed in first so the caret is in the page when the card's button is pressed.
  await page.locator('#editorContainer .wo-editable').last().click();
  await page.keyboard.type(' Most mornings I walk.');
  await page.locator('.wo-source-card-actions > button', { hasText: 'Add to essay' }).first().click();
  assert.equal(await page.locator('#editorContainer .wo-cite').last().innerText(), '(Solnit, n.d., p. 5)');
  await page.waitForFunction(function () { return document.querySelectorAll('.wo-source-card.is-used').length === 1; });

  // Midnight blue's panel is 280 px: the word sits at the line's end, inside the card, clear of the source.
  for (var id of ['light', 'dark', 'jason-midnight']) {
    await theme(page, id);
    await page.waitForTimeout(350);
    var word = await page.evaluate(function () {
      var line = document.querySelector('#sourceCardsList .wo-source-card-line');
      var from = line.querySelector('.wo-source-card-from');
      var ref = line.querySelector('.wo-source-card-ref').getBoundingClientRect();
      var at = from.getBoundingClientRect();
      var box = line.getBoundingClientRect();
      var style = getComputedStyle(from);
      return { atEnd: Math.abs(box.right - at.right) < 1, clear: ref.right <= at.left, inside: at.right <= line.closest('.wo-source-card').getBoundingClientRect().right,
        same: [style.color, style.fontSize].join() === [getComputedStyle(line).color, getComputedStyle(line).fontSize].join(), boxed: style.borderTopWidth + ' ' + style.backgroundColor,
        panel: Math.round(document.getElementById('overflowDrawer').getBoundingClientRect().width) };
    });
    assert.deepEqual([word.atEnd, word.clear, word.inside, word.same, word.boxed], [true, true, true, true, '0px rgba(0, 0, 0, 0)'], 'the card\'s "Readwise" in ' + id);
    if (id === 'jason-midnight') assert.equal(word.panel, 280);
    await shot(page, 'c3b-cards-1440-' + id);
  }
  await theme(page, 'light');
}

/** At 390 by touch: the picker fills the phone and is two steps; a tick is kept through Back; the card is added. */
async function pickOnPhone(page) {
  await page.tap('#closeSettingsBtn');
  await page.tap('#mobileBarOverflowBtn');
  await page.tap('#sourcesTab');
  await page.tap('#fromReadwiseBtn');
  await matchLine(page, /^3 sources in your Readwise library$/);
  var box = await page.locator('#readwisePickerModal .wo-modal').boundingBox();
  assert.deepEqual([box.x, box.width], [0, 390], 'the picker fills the phone\'s width');
  assert.deepEqual([await page.isVisible('#readwiseSourceList'), await page.isVisible('#readwiseHighlightList'), await page.isVisible('#readwiseBackBtn')], [true, false, false]);
  await pickerLooksRight(page, 'picker-sources-390', true);
  await page.locator('#readwiseSourceList [role="option"]', { hasText: 'A Philosophy of Walking' }).tap();
  await page.waitForSelector('#readwiseHighlightList > li:nth-child(2)');
  assert.deepEqual(await heldAtLargest(page, 'the Readwise picker at 390 px', '#readwisePickerModal .wo-modal', true), []); // Q2
  assert.deepEqual([await page.isVisible('#readwiseSourceList'), await page.isVisible('#readwiseSearch'), await page.isVisible('#readwiseBackBtn')], [false, false, true]);
  assert.deepEqual(await highlightRows(page), [[false, false, ''], [false, false, '']], 'Readwise has positions for these, not pages');
  await page.locator('#readwiseHighlightList label').first().tap();
  assert.equal(await page.textContent('#readwiseAddBtn'), 'Add 1 card');
  await pickerLooksRight(page, 'picker-highlights-390', true);
  await page.tap('#readwiseBackBtn');
  assert.equal(await page.isVisible('#readwiseSourceList'), true);
  assert.equal(await page.textContent('#readwiseChosen'), '1 highlight chosen');
  await page.tap('#readwiseAddBtn');
  assert.equal(await page.isVisible('#readwisePickerModal'), false);
  assert.deepEqual(await cardWords(page), ['Readwise']);
  assert.equal(await page.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; }), 0);
}

test('at 1440: a refused token, connecting, the counts, the token nowhere on the page, a reload, Disconnect', async function () {
  var s = await writer({ width: 1440, height: 900 }, false, rw.token);
  var page = s.page;
  try {
    await page.click('#settingsTab-connections');
    assert.equal(await page.isVisible('#readwiseToken'), true);
    assert.deepEqual(await heldAtLargest(page, 'Settings › Connections', '#settingsModal .wo-modal', false), []); // Q2
    assert.equal(await page.getAttribute('#readwiseTokenLink', 'href'), 'https://readwise.io/access_token');

    // A token Readwise does not know: said plainly, nothing kept, the box still there with the focus.
    await page.fill('#readwiseToken', rw.newToken());
    await page.click('#readwiseConnectBtn');
    await page.waitForFunction(function () { return /^Readwise refused this token\./.test(document.getElementById('readwiseStatus').textContent); });
    assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'readwiseToken');
    assert.deepEqual(await page.evaluate(function () { return fetch('/api/readwise').then(function (r) { return r.json(); }); }), { readwise: { connected: false } });
    await looksRight(page, 'connect-1440', false);

    // The writer's own token, by the keyboard: Enter in the box.
    await page.fill('#readwiseToken', rw.token);
    await page.press('#readwiseToken', 'Enter');
    await waitForLine(page, /^Connected/);
    assert.equal(await line(page), 'Connected · 7 highlights in 3 sources');
    assert.equal(await page.isVisible('#readwiseToken'), false);
    assert.equal(await page.inputValue('#readwiseToken'), '');
    assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'readwiseDisconnectBtn');
    assert.match(await page.textContent('#readwiseKept'), /the cards in your essays stay\.$/);
    await looksRight(page, 'connected-1440', false);

    var kept = await page.evaluate(function () {
      var out = [document.documentElement.outerHTML];
      for (var i = 0; i < localStorage.length; i += 1) out.push(localStorage.getItem(localStorage.key(i)));
      for (var j = 0; j < sessionStorage.length; j += 1) out.push(sessionStorage.getItem(sessionStorage.key(j)));
      return out.join('\n');
    });
    assert.equal(kept.indexOf(rw.token), -1, 'the token is nowhere in the page or its storage');
    assert.ok(rw.state.asked.every(function (a) { return a.authorization.indexOf('Token ') === 0; }), 'the server asked Readwise, with the Token header');

    // Another visit: still connected, said without asking Readwise again.
    var asked = rw.state.asked.length;
    await page.reload();
    await page.waitForSelector('.wo-editable');
    await page.evaluate(function () { return window.WriteOnApp.getState().accountReady.then(function () { return window.WriteOnApp.getState().readwiseReady; }); });
    await page.click('#settingsBtn');
    await page.click('#settingsTab-connections');
    assert.equal(await line(page), 'Connected · 7 highlights in 3 sources');
    assert.equal(rw.state.asked.length, asked);

    await page.click('#closeSettingsBtn');
    await pickAtDesk(page);
    await page.click('#settingsBtn');
    await page.click('#settingsTab-connections');

    await page.click('#readwiseDisconnectBtn');
    await page.waitForFunction(function () { return /^Disconnected\./.test(document.getElementById('readwiseStatus').textContent); });
    assert.equal(await page.isVisible('#readwiseToken'), true);
    assert.deepEqual(await page.evaluate(function () { return fetch('/api/readwise').then(function (r) { return r.json(); }); }), { readwise: { connected: false } });
    // The cards are copies: they stay, and "From Readwise…" now leads back to Connections.
    await page.click('#closeSettingsBtn');
    assert.deepEqual(await cardWords(page), ['Readwise', 'Readwise', 'Readwise']);
    await page.click('#fromReadwiseBtn');
    assert.equal(await page.isVisible('#readwisePickerModal'), false);
    assert.equal(await page.getAttribute('#settingsTab-connections', 'aria-selected'), 'true');
    assert.equal(await page.isVisible('#readwiseToken'), true);

    assert.deepEqual(s.leaks, [], 'no response to the page carried the token');
    assert.deepEqual(s.elsewhere, [], 'the page asked nothing of any other origin');
    assert.deepEqual(s.problems.filter(function (p) { return !/400 \(Bad Request\)/.test(p); }), []);
  } finally { await s.context.close(); }
});

test('at 390 by touch: Connections from the list of sections, connecting, 44 px targets, nothing off the side', async function () {
  var s = await writer({ width: 390, height: 844 }, true, rw.token);
  var page = s.page;
  try {
    await page.tap('#settingsBackBtn');
    await page.tap('#settingsTab-connections');
    assert.equal(await page.textContent('#settingsSectionName'), 'Connections');
    await looksRight(page, 'connect-390', true);
    await page.fill('#readwiseToken', rw.token);
    await page.tap('#readwiseConnectBtn');
    await waitForLine(page, /^Connected/);
    assert.equal(await line(page), 'Connected · 7 highlights in 3 sources');
    await looksRight(page, 'connected-390', true);
    await pickOnPhone(page);
    // Not connected any more (as after a Disconnect on another device): the button leads to Connections, where Disconnect was.
    await page.tap('#fromReadwiseBtn');
    await matchLine(page, /library$/);
    await page.tap('#readwisePickerCancel');
    await page.evaluate(function () { return fetch('/api/readwise', { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-Write-On': '1' }, body: '{}' }); });
    await page.tap('#fromReadwiseBtn');
    await page.waitForFunction(function () { return /isn’t connected/.test(document.getElementById('readwiseSourcesSaid').textContent); });
    assert.equal(await page.textContent('#readwiseSourcesAct'), 'Open Connections');
    await page.tap('#readwiseSourcesAct');
    assert.equal(await page.textContent('#settingsSectionName'), 'Connections');
    await page.tap('#readwiseDisconnectBtn');
    await page.waitForSelector('#readwiseToken:visible');
    assert.deepEqual(await cardWords(page), ['Readwise'], 'the card stays');
    // The one refused read (409, not connected) is the browser's own console line.
    assert.deepEqual([s.leaks, s.elsewhere, s.problems.filter(function (p) { return !/409 \(Conflict\)/.test(p); })], [[], [], []]);
  } finally { await s.context.close(); }
});
