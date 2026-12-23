'use strict';

// The December review's second page slice (stream #259, P2), in real Chromium: typing stays quick
// in a long draft and the counts are right once it stops (ED-03); Publish names the blog only from
// a valid address and says what is wrong under the field (ED-06); the Library says when the drafts
// were last backed up and the browser is asked to keep them (EN-01, ADR 0049); focus mode holds
// the line being written two-fifths down and can dim the rest (EN-06). The rules are in jsdom:
// tests/typing-pause.e2e.test.js, tests/publish-address.e2e.test.js, tests/backups.e2e.test.js
// and tests/typewriter.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

async function openPage(options) {
  var context = await app.browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, options));
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, errors: errors };
}

/** A draft of `paragraphs` paragraphs of 80 words each, opened. */
function seedLongDraft(page, paragraphs) {
  return page.evaluate(function (count) {
    var sentence = 'The harbour lights came on one by one as the boats turned for home and the gulls went quiet over the cold grey water. ';
    var para = new Array(5).join(sentence).trim(); // four sentences of 20 words
    var md = '# A long report\n\n' + new Array(count + 1).join(para + '\n\n');
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'A long report' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
    return window.WriteOnCore.computeDocumentStats(draft).activeWords;
  }, paragraphs);
}

function caretAtEndOfParagraph(page, index) {
  return page.evaluate(function (i) {
    var node = document.querySelectorAll('#editorContainer .wo-block .wo-editable')[i];
    node.scrollIntoView({ block: 'center' });
    node.focus();
    var range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }, index);
}

function shownWords(page) {
  return page.evaluate(function () { return Number(document.getElementById('statActiveWords').textContent); });
}

// A keystroke's synchronous work: from its keydown reaching the window to the end of the page's
// own `input` handlers. The bound is generous (the review measured 25 ms at 4,700 words and
// 75 to 135 ms at 17,200 before the pause; after it a keystroke is a few milliseconds whatever
// the length), and it is the median of 40 keystrokes, so a busy machine cannot fail it by chance.
var KEYSTROKE_BOUND_MS = 30;

test('a keystroke in a 10,000-word draft does a few milliseconds of work, and the count is right once typing stops (ED-03)', async function () {
  var t = await openPage();
  var page = t.page;
  var words = await seedLongDraft(page, 125);
  assert.ok(words >= 10000, 'a 10,000-word draft: ' + words);
  await caretAtEndOfParagraph(page, 60);
  await page.evaluate(function () {
    window.__keys = [];
    var began = 0;
    window.addEventListener('keydown', function () { began = performance.now(); }, true);
    document.addEventListener('input', function () { window.__keys.push(performance.now() - began); });
  });
  await page.keyboard.type(' and so the evening went on quietly', { delay: 25 });
  var times = await page.evaluate(function () { return window.__keys.slice().sort(function (a, b) { return a - b; }); });
  assert.ok(times.length >= 30, 'keystrokes measured: ' + times.length);
  var median = times[Math.floor(times.length / 2)];
  assert.ok(median < KEYSTROKE_BOUND_MS, 'median keystroke ' + median.toFixed(1) + ' ms, slowest ' + times[times.length - 1].toFixed(1) + ' ms');

  await page.waitForFunction(function (expected) {
    return Number(document.getElementById('statActiveWords').textContent) === expected;
  }, words + 7, { timeout: 5000 });
  assert.equal(await shownWords(page), words + 7, 'counted once typing stopped');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('the count waits while typing, and a press on the Lab button settles it before the Lab opens (ED-03)', async function () {
  var t = await openPage();
  var page = t.page;
  var words = await seedLongDraft(page, 20);
  await caretAtEndOfParagraph(page, 5);
  var during = await page.evaluate(function () {
    document.execCommand('insertText', false, ' It was very very late.');
    return Number(document.getElementById('statActiveWords').textContent);
  });
  assert.equal(during, words, 'the keystroke itself does not recount');
  await page.click('#labToggleBtn');
  assert.equal(await shownWords(page), words + 5);
  assert.match(await page.textContent('#labDrawer'), /very very/i, 'the Lab lists what was just typed');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});
