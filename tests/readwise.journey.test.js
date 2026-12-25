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
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;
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
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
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
    return document.documentElement.dataset.theme;
  }, id);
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

test('at 1440: a refused token, connecting, the counts, the token nowhere on the page, a reload, Disconnect', async function () {
  var s = await writer({ width: 1440, height: 900 }, false, rw.token);
  var page = s.page;
  try {
    await page.click('#settingsTab-connections');
    assert.equal(await page.isVisible('#readwiseToken'), true);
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

    await page.click('#readwiseDisconnectBtn');
    await page.waitForFunction(function () { return /^Disconnected\./.test(document.getElementById('readwiseStatus').textContent); });
    assert.equal(await page.isVisible('#readwiseToken'), true);
    assert.deepEqual(await page.evaluate(function () { return fetch('/api/readwise').then(function (r) { return r.json(); }); }), { readwise: { connected: false } });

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
    await page.tap('#readwiseDisconnectBtn');
    await page.waitForSelector('#readwiseToken:visible');
    assert.deepEqual([s.leaks, s.elsewhere, s.problems], [[], [], []]);
  } finally { await s.context.close(); }
});
