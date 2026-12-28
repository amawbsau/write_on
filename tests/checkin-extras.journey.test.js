'use strict';

// Stream #259, slice K1, in real Chromium: the places of the check-in's last things that had not been
// looked at in the cream themes (the tour's card, the weekly recap, the starter's cards, the line at the
// foot), and "Copy link" by mouse on a Library row.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var core = require('../src/core.js');

var app = kit.staticPage();

var DOC = core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late and nobody waited on the quay.\n', { title: 'Harbour' });
var PHONE = { viewport: { width: 384, height: 685 }, hasTouch: true, isMobile: true };
var WIDE = { viewport: { width: 1280, height: 800 } };

function dayKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

/** A week of writing before this one, so a recap is due. */
function lastWeeks() {
  var days = {};
  for (var i = 7; i < 14; i += 1) {
    var d = new Date(Date.now() - i * 86400000);
    days[dayKey(d)] = { words: 300, drafts: {}, sprints: [] };
  }
  return { days: days, celebrated: '' };
}

async function open(size, theme, fragment) {
  var context = await app.browser.newContext(size);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (seed) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    localStorage.setItem('writeon_docs_v1', seed.docs);
    localStorage.setItem('writeon_settings_v1', seed.settings);
    localStorage.setItem('writeon_log_v1', seed.log);
  }, {
    docs: JSON.stringify({ activeDocId: DOC.id, docs: [DOC] }),
    settings: JSON.stringify({ theme: theme, font: 'sans', writeFirstTold: true, weeklyRecap: true, starter: true }),
    log: JSON.stringify(lastWeeks())
  });
  await page.goto(app.baseUrl + (fragment || ''));
  await page.waitForSelector('html[data-booted="true"]');
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  return { context: context, page: page, errors: errors };
}

function boxes(page, selectors) {
  return page.evaluate(function (list) {
    return list.map(function (sel) {
      var n = document.querySelector(sel);
      var r = n.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, shown: n.getClientRects().length > 0, background: getComputedStyle(n).backgroundColor };
    });
  }, selectors);
}

function apart(a, b) {
  return a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
}

['tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark', 'light'].forEach(function (theme) {
  test(theme + ' on a phone: the weekly recap covers neither the line at the foot nor the bar', async function () {
    var s = await open(PHONE, theme, '#session=15&back=' + encodeURIComponent('https://checkin.example/week'));
    try {
      await s.page.waitForSelector('#recapCard:not(.wo-hidden)');
      await s.page.waitForFunction(function () { return document.getAnimations().every(function (a) { return a.playState !== 'running'; }); });
      var b = await boxes(s.page, ['#recapCard', '#arrivalOffer', '.wo-mobile-bar']);
      assert.ok(apart(b[0], b[1]), 'the recap and the sprint\'s line: ' + JSON.stringify(b));
      assert.ok(apart(b[0], b[2]), 'the recap and the bar: ' + JSON.stringify(b));
      assert.ok(b[0].top >= 0, 'all of the recap on the screen');
      assert.deepEqual(s.errors, []);
    } finally { await s.context.close(); }
  });

  test(theme + ' on a phone: the starter\'s × stays beside its heading', async function () {
    var s = await open(PHONE, theme);
    try {
      await s.page.evaluate(function () { document.getElementById('menuStarter').click(); });
      await s.page.waitForSelector('#starterDeal:not(.wo-hidden)');
      var b = await boxes(s.page, ['#starterCloseBtn', '#starterHeading', '.wo-starter-hint']);
      assert.ok(b[0].top < b[1].bottom, 'on the heading\'s lines: ' + JSON.stringify(b));
      assert.ok(apart(b[0], b[1]) && apart(b[0], b[2]), 'over no words: ' + JSON.stringify(b));
      assert.ok(b[0].width >= 44 && b[0].height >= 44, 'a 44 px target');
    } finally { await s.context.close(); }
  });
});

['tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'].forEach(function (theme) {
  test(theme + ': the tour\'s Next is a pill, not a circle, and the recap is a card of the theme\'s sheet', async function () {
    var s = await open(PHONE, theme);
    try {
      var recap = (await boxes(s.page, ['#recapCard', '#editorContainer']))[0];
      var sheet = await s.page.evaluate(function () {
        var probe = document.body.appendChild(document.createElement('div'));
        probe.style.background = 'var(--wo-sheet)';
        var colour = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
      });
      assert.equal(recap.background, sheet);
      await s.page.evaluate(function () {
        document.getElementById('recapDismissBtn').click();
        document.getElementById('menuTour').click();
      });
      await s.page.waitForSelector('.wo-tour-card');
      var next = (await boxes(s.page, ['#tourNextBtn']))[0];
      assert.ok(next.width >= next.height + 16, 'Next is ' + next.width + ' × ' + next.height);
    } finally { await s.context.close(); }
  });
});

test('by mouse a right-click on a Library row offers "Copy link", inside the window; the File menu has it too', async function () {
  var s = await open(WIDE, 'tock-light');
  try {
    await s.page.click('#recapDismissBtn');
    await s.page.click('#draftsMenuBtn');
    await s.page.click('#draftsList .wo-draft-select', { button: 'right' });
    var menu = (await boxes(s.page, ['.wo-popup-menu']))[0];
    assert.ok(menu.left >= 0 && menu.right <= 1280 && menu.bottom <= 800, JSON.stringify(menu));
    await s.page.click('.wo-popup-menu .wo-menu-item:text-is("Copy link")');
    await s.page.waitForSelector('.wo-toast:has-text("Link copied")');
    assert.match(await s.page.evaluate(function () { return navigator.clipboard.readText(); }), /#draft=/);
    await s.page.click('#closeDraftsBtn');
    await s.page.click('#fileMenuBtn');
    var item = (await boxes(s.page, ['#menuCopyLink']))[0];
    assert.ok(item.shown && item.bottom <= 800, JSON.stringify(item));
    await s.page.click('#menuCopyLink');
    assert.equal(await s.page.isVisible('#fileMenu'), false, 'the menu closes');
    assert.deepEqual(s.errors, []);
  } finally { await s.context.close(); }
});
