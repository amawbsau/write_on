'use strict';

// Leaving the Drafts list (writing help WH17), in real Chromium with real storage: a draft marked
// finished and one deleted stay on their lists after a reload, a new draft's untitled title line
// shows its muted placeholder, and the sidebar's list entries fit a phone's width. The rules and the
// Undo are checked in jsdom (tests/draft-lists.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();




async function boot(page) {
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
}

function shelfText(page, shelf) {
  return page.textContent('#draftsLists [data-list="' + shelf + '"]');
}

test('Finished and Recently deleted survive a reload; a new draft shows its muted placeholder title', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  await page.click('#draftsMenuBtn');
  await page.click('#newDraftBtn');
  var heading = page.locator('#editorContainer .wo-block[data-type="h1"] .wo-editable').first();
  assert.equal(await heading.textContent(), '');
  var placeholder = await heading.evaluate(function (node) {
    var before = getComputedStyle(node, '::before');
    return { content: before.content, color: before.color, ink: getComputedStyle(node).color };
  });
  assert.equal(placeholder.content, '"Untitled draft"');
  assert.notEqual(placeholder.color, placeholder.ink, 'muted, not the ink of the text');
  await heading.click();
  await page.keyboard.type('Harbour lights');
  assert.equal(await page.inputValue('#docTitleInput'), 'Harbour lights', 'typed straight into an empty title');

  await page.click('#draftsMenuBtn'); // + New closed the Library (FW-03)
  await page.click('#newDraftBtn');
  await page.keyboard.type('Second piece'); // typed into the title, where a new draft's caret starts (stream #259, ED-04)
  await page.click('#draftsMenuBtn');
  await page.click('[aria-label="Mark as finished: Harbour lights"]');
  await page.click('[aria-label="Delete draft Second piece"]');
  assert.match(await page.textContent('#toastContainer'), /Draft deleted\s*Undo/);
  assert.equal(await shelfText(page, 'finished'), 'Finished (1)');
  assert.equal(await shelfText(page, 'deleted'), 'Recently deleted (1)');
  await page.waitForTimeout(400);

  await boot(page);
  await page.click('#draftsMenuBtn');
  assert.equal(await shelfText(page, 'finished'), 'Finished (1)', 'after a reload');
  assert.equal(await shelfText(page, 'deleted'), 'Recently deleted (1)');
  await page.click('#draftsLists [data-list="deleted"]');
  assert.match(await page.textContent('#draftsList'), /Gone for good in 30 days/);
  await page.click('#draftsLists [data-list="finished"]');
  assert.match(await page.textContent('#draftsList'), /Harbour lights/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('on a phone, the list entries and a row\'s buttons fit the sidebar, each a 44 px target', async function () {
  var context = await app.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  await boot(page);
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await page.click('#draftsMenuBtn');
  var sizes = await page.evaluate(function () {
    var side = document.getElementById('draftsSidebar').getBoundingClientRect();
    var nodes = Array.prototype.filter.call(document.querySelectorAll('#draftsLists [data-list], #draftsList .wo-draft-row button'), function (n) {
      return n.getClientRects().length > 0;
    });
    return { right: side.right, items: nodes.map(function (n) {
      // A control drawn small by touch keeps its 44 px target as its ::after (DR9).
      var r = n.getBoundingClientRect();
      var hit = getComputedStyle(n, '::after');
      var hitHeight = hit.content === 'none' ? 0 : parseFloat(hit.height) || 0;
      var hitWidth = hit.content === 'none' ? 0 : parseFloat(hit.width) || 0;
      return { label: n.getAttribute('aria-label') || n.textContent, right: r.right, height: Math.max(r.height, hitHeight), width: Math.max(r.width, hitWidth) };
    }) };
  });
  assert.ok(sizes.items.length >= 5, JSON.stringify(sizes));
  sizes.items.forEach(function (item) {
    assert.ok(item.right <= sizes.right + 0.5, item.label + ' fits: ' + JSON.stringify(item));
    assert.ok(item.height >= 44 && item.width >= 44, item.label + ' is a 44 px target: ' + JSON.stringify(item));
  });
  await context.close();
});

test('in Recently deleted, a row\'s title and when it goes take the row\'s width; Restore and Delete now sit under them', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  await boot(page);
  await page.click('#draftsMenuBtn');
  await page.click('#newDraftBtn');
  await page.locator('#editorContainer .wo-block[data-type="h1"] .wo-editable').first().click();
  await page.keyboard.type('Testing the shelf');
  await page.click('#draftsMenuBtn'); // + New closed the Library (FW-03)
  await page.click('#newDraftBtn');
  await page.click('#draftsMenuBtn');
  await page.click('[aria-label="Delete draft Testing the shelf"]');
  await page.click('#draftsLists [data-list="deleted"]');
  var box = await page.evaluate(function () {
    function rect(sel) { var r = document.querySelector('#draftsList ' + sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
    var meta = document.querySelector('#draftsList .wo-draft-gone .wo-draft-select-meta');
    return {
      row: rect('.wo-draft-row'), gone: rect('.wo-draft-gone'), title: rect('.wo-draft-gone .wo-draft-select-title'),
      meta: rect('.wo-draft-gone .wo-draft-select-meta'), metaLine: parseFloat(getComputedStyle(meta).lineHeight) || 16,
      restore: rect('[aria-label="Restore Testing the shelf"]'), remove: rect('[aria-label="Delete now Testing the shelf"]')
    };
  });
  var info = JSON.stringify(box);
  assert.ok(box.gone.width >= box.row.width - 8, 'the title and its line take the row\'s width: ' + info);
  assert.ok(box.title.height < 24, 'the title stays on one line: ' + info);
  assert.ok(box.meta.height < box.metaLine * 1.6, '"… · Gone for good in 30 days" stays on one line: ' + info);
  assert.ok(box.restore.top >= box.gone.bottom - 1 && box.remove.top >= box.gone.bottom - 1, 'the actions sit under it: ' + info);
  await context.close();
});
