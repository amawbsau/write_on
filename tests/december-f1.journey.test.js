'use strict';

// F1 of stream #259 (the owner's choices on the focused writing review, FW-13, FW-14 and FW-15;
// ADR 0065), in real Chromium with real storage, at 1440 and 390 px. Publish… opens on "Copy or
// save a file" with the keyboard on its heading, and every way out is reached by Tab; a file saved
// from it closes the dialog, hands the keyboard back and leaves a message that stays; "Mark as
// finished" makes the page say when, how long and where it went, with the Lab, Overflow and the
// view switch out of the way, after a reload too; the line's Copy and Save a file… work, and Move
// back to Drafts brings the tools back. The LinkedIn tab shows the post without scrolling. The
// branches are in jsdom: tests/december-f1.e2e.test.js and tests/finish.e2e.test.js.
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

/** Tab until the keyboard is on `id`, a bounded number of times; the ids passed on the way. */
async function tabTo(page, id) {
  var passed = [];
  for (var i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    var at = await focused(page);
    if (at === id) return passed;
    passed.push(at);
  }
  throw new Error('Tab never reached #' + id + ': ' + passed.join(', '));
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
    await page.click('#publishModalBtn');
    assert.equal(await focused(page), 'publishHeading', 'the keyboard starts on the dialog\'s heading');
    assert.equal(await page.getAttribute('#pubTabFile', 'class'), 'wo-alt-tab is-active');
    assert.equal(await page.isVisible('#blogApiKeyInput'), false, 'no key is asked of a writer who wants a file');
    var passed = await tabTo(page, 'fileCopyTextBtn');
    assert.deepEqual(passed, ['publishBriefBtn', 'closePublishModalBtn', 'pubTabFile', 'pubTabBlog', 'pubTabLinkedin']);
    assert.deepEqual(await tabTo(page, 'fileSaveDocxBtn'), ['fileCopyMdBtn']);
    var rows = await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#pubPanelFile .wo-out-row'), function (row) {
        var btn = row.querySelector('button').getBoundingClientRect();
        var what = row.querySelector('.wo-out-for').getBoundingClientRect();
        return btn.width === 0 || (btn.right <= what.left && what.top < btn.bottom && what.bottom > btn.top);
      });
    });
    assert.equal(rows.every(Boolean), true, 'each line sits beside its button');
    assert.equal(await fits(page, '.wo-publish-modal'), true);

    var download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    assert.equal((await download).suggestedFilename(), 'the-case-for-the-slow-walk.docx');
    await page.waitForSelector('#wayOutMessage');
    assert.equal(await page.isVisible('#publishModal'), false, 'the dialog closes');
    assert.equal(await focused(page), 'publishModalBtn', 'and the keyboard goes back to Publish…');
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
    assert.deepEqual(await visible(page, ['#statsPillBtn', '#sourceToggleBtn', '#publishModalBtn', '#finishedCopyBtn', '#finishedSaveBtn', '#finishedMoveBackBtn']),
      ['#statsPillBtn', '#sourceToggleBtn', '#publishModalBtn', '#finishedCopyBtn', '#finishedSaveBtn', '#finishedMoveBackBtn']);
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
    assert.equal(await page.isVisible('#pubPanelFile'), true, 'Save a file… opens Publish on its first tab');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#publishModal'), false);
    assert.equal(await focused(page), 'finishedSaveBtn', 'Esc hands the keyboard back');

    await page.click('#finishedMoveBackBtn');
    assert.equal(await page.isVisible('#finishedNote'), false);
    assert.deepEqual(await visible(page, ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']), ['#viewModeSwitch', '#labToggleBtn', '#overflowToggleBtn']);
    assert.deepEqual(at.problems, []);
  } finally { await at.context.close(); }
});

test('1440 px: the LinkedIn tab shows the post without scrolling, its set-up folded; the dialog reopens there after a reload', async function () {
  var at = await open(1440, 900);
  var page = at.page;
  try {
    await page.click('#publishModalBtn');
    await page.click('#pubTabLinkedin');
    assert.equal(await fits(page, '#liCommentaryTextarea'), true, 'the post is in view');
    assert.equal(await fits(page, '#liCopyAndOpenBtn'), true);
    assert.match(await page.inputValue('#liCommentaryTextarea'), /^The case for the slow walk/);
    assert.equal(await page.isVisible('#liClientIdInput'), false, 'the developer set-up is folded');
    var buttons = await page.evaluate(function () {
      var copy = document.getElementById('liCopyAndOpenBtn');
      var post = document.getElementById('liPublishDirectBtn');
      return { accent: getComputedStyle(copy).backgroundColor !== getComputedStyle(post).backgroundColor, order: post.getBoundingClientRect().left < copy.getBoundingClientRect().left };
    });
    assert.deepEqual(buttons, { accent: true, order: true }, 'Copy & open is the main button, at the end');

    await page.click('#liPublishDirectBtn');
    assert.equal(await focused(page), 'liClientIdInput', 'no token: Post directly opens the set-up, with the keyboard in its first field');
    assert.equal(await page.isVisible('#liClientIdInput'), true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    await page.reload();
    await page.waitForSelector('.wo-editable');
    await page.click('#publishModalBtn');
    assert.equal(await page.isVisible('#pubPanelLinkedin'), true, 'the tab last used');
    assert.equal(await page.isVisible('#liClientIdInput'), false, 'folded again');
    assert.deepEqual(at.problems, []);
  } finally { await at.context.close(); }
});

test('390 px: the first tab stacks and fits, the message fits, and the finished page has its line with the Lab, Overflow and the view switch out of the bar and the More sheet', async function () {
  var at = await open(390, 844);
  var page = at.page;
  try {
    await page.click('#mobileMoreBtn');
    await page.click('#mobilePublishBtn'); // a phone's Publish is in More (slice phone-bar)
    assert.equal(await page.isVisible('#pubPanelFile'), true);
    var stacked = await page.evaluate(function () {
      var row = document.querySelector('#pubPanelFile .wo-out-row');
      var btn = row.querySelector('button').getBoundingClientRect();
      var what = row.querySelector('.wo-out-for').getBoundingClientRect();
      var box = document.querySelector('.wo-publish-modal').getBoundingClientRect();
      return { under: what.top >= btn.bottom, inside: box.left >= 0 && box.right <= window.innerWidth, still: document.documentElement.scrollWidth <= window.innerWidth };
    });
    assert.deepEqual(stacked, { under: true, inside: true, still: true }, 'each line under its button, nothing off the side');
    assert.ok(await smallest(page, '#pubPanelFile section > .wo-out-row > button') >= 24);

    var download = page.waitForEvent('download');
    await page.click('#fileSaveMdBtn');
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
