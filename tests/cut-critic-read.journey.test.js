'use strict';

// The cut, removal 15, in real Chromium: a .md with CriticMarkup in it, opened through the browser's
// own file handle, typed in and saved, keeps its marks in the file.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var MARKS = '# Report\n\nThe plan is {~~quick~>fast~~} and {~~a~>b~~}.\n\n{++added++} {--cut--} {>>note<<} {==highlight==}\n';

test('CriticMarkup shows as typed, and Save writes it back to its file', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  try {
    await page.addInitScript(function (marks) {
      async function handle() { return (await navigator.storage.getDirectory()).getFileHandle('report.md', { create: true }); }
      window.showOpenFilePicker = async function () {
        var h = await handle();
        var out = await h.createWritable();
        await out.write(marks);
        await out.close();
        return [h];
      };
      window.onDisk = async function () { return (await (await handle()).getFile()).text(); };
    }, MARKS);
    await page.goto(app.baseUrl);
    await page.waitForSelector('html[data-booted="true"] .wo-editable');
    await page.keyboard.press('Control+o');
    var line = page.locator('#pageView .wo-editable', { hasText: 'The plan is' });
    await line.waitFor();
    assert.equal(await line.innerText(), 'The plan is {~~quick~>fast~~} and {~~a~>b~~}.');
    assert.equal(await page.locator('#pageView .wo-ghost, #pageView s').count(), 0);
    await line.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Now.');
    await page.waitForFunction(function () { return document.getElementById('saveStatus').textContent.indexOf('report.md not updated') !== -1; });
    await page.keyboard.press('Control+s');
    await page.waitForFunction(function () { return document.getElementById('saveStatus').textContent.indexOf('Saved to report.md') !== -1; });
    assert.equal(await page.evaluate(function () { return window.onDisk(); }), MARKS.replace('~~}.', '~~}. Now.'));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
