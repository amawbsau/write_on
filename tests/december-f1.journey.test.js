'use strict';

// F1 of stream #259 (the owner's choices on the focused writing review, FW-13, FW-14 and FW-15;
// ADR 0065), in real Chromium with real storage, at 1440 and 390 px. A file saved from File leaves a
// message that stays; "Mark as finished" makes the page say when, how long and where it went, with the
// Lab, Overflow and the view switch out of the way, after a reload too; the line's Copy and Save a
// file… work, and Move back to Drafts brings the tools back. Publish's copy and LinkedIn tabs were cut
// (docs/CUT.md). The branches are in jsdom: tests/december-f1.e2e.test.js and tests/finish.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var WALK = '# The case for the slow walk\n\nMost mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk.\n\n## What the short way hides\n\nThe short way runs beside the ring road. It is quick and loud and it asks nothing of you.\n';
var WORDS = '54 words';
var ASIDE = ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn', '#mobileBarLabBtn', '#mobileBarOverflowBtn', '#mobileViewModeSwitch', '#mobileLabBtn', '#mobileOverflowBtn'];

async function open(width, height) {
  var context = await app.browser.newContext({ viewport: { width: width, height: height }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (md) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'The case for the slow walk' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, WALK);
  return { context: context, page: page, problems: problems };
}

function focused(page) {
  return page.evaluate(function () { return document.activeElement ? document.activeElement.id : ''; });
}

/** Those of `selectors` a writer can see. */
function visible(page, selectors) {
  return page.evaluate(function (list) {
    return list.filter(function (sel) {
      var node = document.querySelector(sel);
      return Boolean(node) && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    });
  }, selectors);
}

/** Whether a box is wholly inside the window, and nothing makes the page scroll sideways. */
function fits(page, selector) {
  return page.evaluate(function (sel) {
    var box = document.querySelector(sel).getBoundingClientRect();
    return box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight &&
      document.documentElement.scrollWidth <= window.innerWidth;
  }, selector);
}

function smallest(page, selector) {
  return page.evaluate(function (sel) {
    return Math.min.apply(null, Array.prototype.map.call(document.querySelectorAll(sel), function (node) {
      return Math.floor(node.getBoundingClientRect().height);
    }));
  }, selector);
}

function line(page) {
  return page.evaluate(function () { return document.querySelector('.wo-finished-said').textContent.replace(/\s+/g, ' ').trim(); });
}

function today() {
  var now = new Date();
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return now.getDate() + ' ' + months[now.getMonth()] + ' ' + now.getFullYear();
}

test('1440 px: Publish… opens on Copy or save a file; Word is saved by keyboard, the message stays, and the piece is ended, reloaded, copied, saved again and moved back', async function () {
  var at = await open(1440, 900);
  var page = at.page;
  try {
    var download = page.waitForEvent('download');
    await page.click('#fileMenuBtn');
    await page.focus('#menuExportDocx');
    await page.keyboard.press('Enter');
    assert.equal((await download).suggestedFilename(), 'the-case-for-the-slow-walk.docx');
    await page.waitForSelector('#wayOutMessage');
    assert.equal(await page.isVisible('#fileMenu'), false, 'the menu closes');
    assert.equal(await page.textContent('#wayOutMessage span'), 'Saved the-case-for-the-slow-walk.docx · ' + WORDS);
    await page.waitForTimeout(2700);
    assert.equal(await page.isVisible('#wayOutMessage'), true, 'it stays until it is answered');
    assert.equal(await fits(page, '#wayOutMessage'), true);
    assert.ok(await smallest(page, '#wayOutMessage button') >= 24, 'its answers are at least 24 px tall');
    assert.deepEqual(await visible(page, ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']), ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']);

    await page.click('#wayOutMessage button:has-text("Mark as finished")');
    assert.equal(await line(page), '✓ Finished ' + today() + ' · ' + WORDS + ' · saved as Word');
    assert.equal(await focused(page), 'finishedNote');
    assert.deepEqual(await visible(page, ASIDE), [], 'the Lab, Overflow and the view switch step aside');
    assert.deepEqual(await visible(page, ['#statsPillBtn', '#sourceToggleBtn', '#finishedCopyBtn', '#finishedSaveBtn', '#finishedMoveBackBtn']),
      ['#statsPillBtn', '#sourceToggleBtn', '#finishedCopyBtn', '#finishedSaveBtn', '#finishedMoveBackBtn']);
    assert.equal(await fits(page, '#finishedNote'), true);
    await page.waitForTimeout(400);

    await page.reload();
    await page.waitForSelector('.wo-editable');
    assert.equal(await line(page), '✓ Finished ' + today() + ' · ' + WORDS + ' · saved as Word', 'after a reload: stored with the draft');
    assert.deepEqual(await visible(page, ASIDE), []);

    await page.click('#finishedCopyBtn');
    await page.waitForSelector('#wayOutMessage');
    assert.match(await page.evaluate(function () { return navigator.clipboard.readText(); }), /^The case for the slow walk\n\nMost mornings I walk/);
    assert.deepEqual(await page.locator('#wayOutMessage button').allTextContents(), ['Close'], 'finished already: no second end is offered');
    assert.equal(await line(page), '✓ Finished ' + today() + ' · ' + WORDS + ' · copied as text');
    await page.click('#wayOutMessage button');

    await page.focus('#finishedSaveBtn');
    await page.keyboard.press('Enter');
    assert.equal(await page.isVisible('#fileMenu'), true, 'Save a file… opens File');
    assert.equal(await fits(page, '#fileMenu'), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#fileMenu'), false);

    await page.click('#finishedMoveBackBtn');
    assert.equal(await page.isVisible('#finishedNote'), false);
    assert.deepEqual(await visible(page, ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']), ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']);
    assert.deepEqual(at.problems, []);
  } finally { await at.context.close(); }
});

test('390 px: a file saved from More leaves a message that fits, and the finished page has its line with the Lab, Overflow and the view switch out of the bar and the More sheet', async function () {
  var at = await open(390, 844);
  var page = at.page;
  try {
    await page.click('#mobileMoreBtn');
    await page.click('#mobileFileBtn');
    var download = page.waitForEvent('download');
    await page.click('#menuExportCleanMd');
    assert.equal((await download).suggestedFilename(), 'the-case-for-the-slow-walk.clean.md');
    await page.waitForSelector('#wayOutMessage');
    assert.equal(await fits(page, '#wayOutMessage'), true);
    assert.ok(await smallest(page, '#wayOutMessage button') >= 24);
    assert.deepEqual(await visible(page, ['#mobileBarLabBtn', '#mobileBarOverflowBtn']), ['#mobileBarLabBtn', '#mobileBarOverflowBtn']);

    await page.click('#wayOutMessage button:has-text("Mark as finished")');
    assert.equal(await line(page), '✓ Finished ' + today() + ' · ' + WORDS + ' · saved as Markdown');
    assert.equal(await fits(page, '#finishedNote'), true);
    assert.ok(await smallest(page, '#finishedNote button') >= 24);
    assert.deepEqual(await visible(page, ASIDE), []);
    await page.click('#mobileMoreBtn');
    assert.deepEqual(await visible(page, ASIDE), [], 'nor in the More sheet');
    assert.deepEqual(await visible(page, ['#mobileSourceBtn', '#mobileStatsBtn']), ['#mobileSourceBtn', '#mobileStatsBtn']);
    assert.equal(await page.evaluate(function () {
      return Array.prototype.some.call(document.querySelectorAll('#mobileActions .wo-mobile-group-label'), function (label) {
        return label.textContent === 'View' && label.getClientRects().length > 0;
      });
    }), false, 'no "View" label left over an empty row');
    assert.deepEqual(at.problems, []);
  } finally { await at.context.close(); }
});
