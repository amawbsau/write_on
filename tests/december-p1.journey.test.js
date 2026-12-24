'use strict';

// The December review's first page slice (stream #259, P1), in real Chromium: + Take on a take
// opens its list and wraps nothing (ED-01); a new draft starts in its title and Enter moves to the
// first paragraph (ED-04); an Overflow card's Delete sits at the right end of its row, shows
// "Card deleted · Undo", and the deleted card waits at the foot of Overflow across a reload
// (ED-02, ADR 0045). The rules are in jsdom: tests/alternatives.e2e.test.js,
// tests/draft-lists.e2e.test.js and tests/overflow-bin.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

async function boot(page) {
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
}

async function openPage() {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  return { context: context, page: page, errors: errors };
}

function seedDraft(page, markdown) {
  return page.evaluate(function (md) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Takes' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, markdown);
}

function source(page) {
  return page.evaluate(function () {
    var block = window.WriteOnApp.getDoc().blocks[1];
    return block.variants[block.activeVariant];
  });
}

test('click a take, Esc, Ctrl+/: its list opens ready for a new take, and nothing is wrapped (ED-01)', async function () {
  var t = await openPage();
  var page = t.page;
  await seedDraft(page, '# Notes\n\nThe {beans || >lovely} morning came.\n');
  await page.click('#editorContainer .wo-alt');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#altPopover.wo-hidden', { state: 'attached' });
  await page.keyboard.press('Control+/');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  assert.equal(await source(page), 'The {beans || >lovely} morning came.', 'the take is not wrapped in another');
  assert.equal((await page.textContent('#editorContainer')).indexOf('{'), -1, 'the page shows no braces');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'altNewInput');
  await page.keyboard.type('fine');
  await page.keyboard.press('Enter');
  assert.match(await source(page), /^The \{beans \|\| >?lovely \|\| >?fine\} morning came\.$/, 'a third take, typed straight in');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('+ New starts in the title: the first line typed names the draft, Enter moves to the first paragraph (ED-04)', async function () {
  var t = await openPage();
  var page = t.page;
  await page.click('#draftsMenuBtn');
  await page.click('#newDraftBtn');
  await page.keyboard.type('Harbour lights');
  assert.equal(await page.inputValue('#docTitleInput'), 'Harbour lights', 'the top bar has the title');
  // + New closed the Library (FW-03). Opened again, its row has the title; Esc puts the caret back in it.
  assert.equal(await page.isVisible('#draftsSidebar'), false);
  await page.click('#draftsMenuBtn');
  await page.waitForFunction(function () { return /Harbour lights/.test(document.getElementById('draftsList').textContent); });
  await page.click('#draftsSearchInput');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The boats came home.');
  var blocks = await page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[0]; });
  });
  assert.deepEqual(blocks, ['h1:Harbour lights', 'p:The boats came home.']);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('an Overflow card\'s Delete is apart from Copy, can be undone, and the deleted card waits across a reload (ED-02)', async function () {
  var t = await openPage();
  var page = t.page;
  await page.evaluate(function () {
    window.WriteOnApp.getDoc().overflow = [
      { id: 'ov_j_1', text: 'The tide was out.', createdAt: 1 },
      { id: 'ov_j_2', text: 'Gulls on the wall.', createdAt: 2 }
    ];
    window.WriteOnApp.toggleOverflowDrawer(true);
  });
  var row = await page.evaluate(function () {
    var actions = document.querySelector('#overflowList .wo-card .wo-card-actions');
    var buttons = actions.querySelectorAll('button');
    var copy = buttons[2].getBoundingClientRect();
    var del = buttons[3].getBoundingClientRect();
    var box = actions.getBoundingClientRect();
    return { copy: buttons[2].textContent, del: buttons[3].textContent, gap: del.left - copy.right, toEnd: box.right - del.right, sameLine: Math.abs(del.top - copy.top) < 4 };
  });
  assert.equal(row.copy + ' ' + row.del, 'Copy Delete');
  assert.ok(row.sameLine, 'on the row with the others');
  assert.ok(row.toEnd < 2, 'Delete is at the right end of the row: ' + row.toEnd);
  assert.ok(row.gap >= 24, 'well apart from Copy: ' + row.gap + ' px');

  await page.click('#overflowList .wo-card:first-child .wo-card-delete');
  assert.match(await page.textContent('#toastContainer'), /Card deleted\s*Undo/);
  await page.click('#toastContainer .wo-toast-act');
  assert.equal(await page.locator('#overflowList .wo-card').count(), 2, 'Undo puts it back');
  assert.equal(await page.textContent('#overflowList .wo-card:first-child .wo-card-text'), 'The tide was out.');

  await page.click('#overflowList .wo-card:first-child .wo-card-delete');
  assert.equal(await page.textContent('#overflowDeleted h3'), 'Recently deleted (1)');
  await page.waitForTimeout(400);
  await boot(page);
  await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
  assert.equal(await page.textContent('#overflowDeleted .wo-deleted-card-text'), 'The tide was out.', 'still waiting after a reload');
  assert.match(await page.textContent('#overflowDeleted'), /Gone for good in 30 days/);
  assert.equal(await page.textContent('#overflowBadge'), '1', 'and out of the count');
  await page.click('#overflowDeleted [aria-label="Restore card: The tide was out."]');
  assert.equal(await page.locator('#overflowList .wo-card').count(), 2);
  assert.equal(await page.locator('#overflowDeleted').count(), 0);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});
