'use strict';

// Citations on the page (review of 23 December 2026, EN-04 C; ADR 0055), in real Chromium: one
// typed with real keys becomes (Author, year) and the caret steps over it; Tools › Insert ›
// Citation… by keyboard; the popover sits by its citation and inside the window, Escape closes it;
// what a screen reader is told; and a page that never scrolls sideways at 320 px. The rules are in
// jsdom: tests/citations.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var BIB = '@article{smith2020, author = {Smith, Jane and Jones, Bob}, title = {The Big Question}, journal = {Journal of Things}, year = 2020}\n\n' +
  '@book{doe2019, author = {Doe, John}, title = {A Book}, publisher = {Press}, year = 2019}';
var SECTION = '\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n';

async function openPage(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, errors: errors };
}

function seed(page, md) {
  return page.evaluate(function (text) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Study' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, md);
}

function body(page) {
  return page.evaluate(function () {
    return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()).split('\n\n<!-- overflow-notes -->')[0];
  });
}

function paragraph(page, n) {
  return page.locator('#editorContainer .wo-block .wo-editable').nth(n);
}

test('a citation typed with real keys becomes (Author, year) when the caret moves on, and the caret steps over it', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Study\n\nIt is settled.\n' + SECTION);
  await paragraph(page, 1).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' See [@doe2019, p. 4] too');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Next.');
  assert.equal(await paragraph(page, 1).locator('.wo-cite').textContent(), '(Doe, 2019, p. 4)');
  assert.equal(await body(page), '# Study\n\nIt is settled. See [@doe2019, p. 4] too\n\nNext.');

  // Back into the paragraph: from its end, four lefts pass " too"; the fifth steps over the citation whole.
  await paragraph(page, 1).click({ position: { x: 5, y: 10 } }); // its first word: the middle may be the citation, which opens
  await page.keyboard.press('End');
  for (var i = 0; i < 5; i += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('X');
  assert.equal(await body(page), '# Study\n\nIt is settled. See X[@doe2019, p. 4] too\n\nNext.');
  assert.deepEqual(session.errors, []);
  await session.context.close();
});

test('Tools › Insert › Citation… by keyboard: search, Enter, a locator, Enter', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Study\n\nIt is settled.\n' + SECTION);
  await paragraph(page, 1).click();
  await page.keyboard.press('End');
  await page.locator('#toolsMenuBtn').click();
  await page.locator('#insertCitationBtn').click();
  await page.waitForSelector('#citePopover:not(.wo-hidden)');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'citeSearch');
  await page.keyboard.type('jones');
  assert.equal(await page.locator('#citeResults button').count(), 1);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'citeLocator');
  await page.keyboard.type('p. 3');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#citePopover').isHidden(), true);
  assert.equal(await body(page), '# Study\n\nIt is settled. [@smith2020, p. 3]');
  assert.equal(await paragraph(page, 1).locator('.wo-cite').textContent(), '(Smith & Jones, 2020, p. 3)');
  assert.deepEqual(session.errors, []);
  await session.context.close();
});

test('clicking a citation opens its popover beside it, inside the window; its boxes are named; Escape closes it', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Study\n\nIt is settled [@smith2020, p. 12] and more words follow here.\n' + SECTION);
  var chip = paragraph(page, 1).locator('.wo-cite');
  await chip.click();
  await page.waitForSelector('#citePopover:not(.wo-hidden)');
  var box = await page.locator('#citePopover').boundingBox();
  var at = await chip.boundingBox();
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 860, JSON.stringify(box));
  assert.ok(Math.abs(box.y - (at.y + at.height)) < 40 || Math.abs(box.y + box.height - at.y) < 40, 'just below or above its citation');
  assert.equal(await page.getByRole('dialog', { name: 'Citation' }).count(), 1);
  assert.equal(await page.getByRole('textbox', { name: 'Key' }).inputValue(), 'smith2020');
  assert.equal(await page.getByRole('textbox', { name: 'Page or part (optional)' }).inputValue(), 'p. 12');
  assert.equal(await page.getByRole('searchbox', { name: 'Find a reference' }).count(), 1);
  assert.match(await page.locator('#citeReference').textContent(), /^Smith, J\., & Jones, B\. \(2020\)/);
  var ring = await page.evaluate(function () {
    var s = getComputedStyle(document.activeElement);
    return document.activeElement.id + ':' + (s.outlineStyle !== 'none' || s.boxShadow !== 'none');
  });
  assert.equal(ring, 'citeKey:true', 'the key box has the caret and a visible focus ring');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#citePopover').isHidden(), true);
  assert.deepEqual(session.errors, []);
  await session.context.close();
});

test('at 320 px the page does not scroll sideways, and the popover and References fit the window', async function () {
  var session = await openPage({ width: 320, height: 640 });
  var page = session.page;
  await seed(page, '# Study\n\nIt is settled [see @smith2020, pp. 112-119; @doe2019, chapter 4; @averyveryverylongkeythatdoesnotexist2020].\n' + SECTION);
  var sideways = function () { return page.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; }); };
  assert.ok(await sideways() <= 0, 'the page');
  await paragraph(page, 1).locator('.wo-cite-item').first().click();
  await page.waitForSelector('#citePopover:not(.wo-hidden)');
  var box = await page.locator('#citePopover').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 320, JSON.stringify(box));
  assert.ok(await sideways() <= 0, 'with the popover open');
  var small = await page.evaluate(function () {
    return Array.prototype.filter.call(document.querySelectorAll('#citePopover button, #citePopover input'), function (n) {
      var r = n.getBoundingClientRect();
      return r.width > 0 && r.height < 24;
    }).map(function (n) { return n.id || n.textContent; });
  });
  assert.deepEqual(small, [], 'every control at least 24 px tall');
  await page.locator('#citeReferencesBtn').click();
  await page.waitForSelector('#referencesModal:not(.wo-hidden)');
  var modal = await page.locator('#referencesModal .wo-modal').boundingBox();
  assert.ok(modal.x >= 0 && modal.x + modal.width <= 320, JSON.stringify(modal));
  assert.match(await page.locator('#referencesStatus').textContent(), /^2 references\. 1 citation has no reference: averyvery/);
  assert.ok(await sideways() <= 0, 'with References open');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#referencesModal').isHidden(), true);
  assert.deepEqual(session.errors, []);
  await session.context.close();
});
