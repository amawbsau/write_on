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

async function openPage(options, initScript) {
  var context = await app.browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, options));
  if (initScript) await context.addInitScript(initScript);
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

test('"not a url" names no blog, and Test connection says so under Blog URL, with the caret there (ED-06)', async function () {
  var t = await openPage();
  var page = t.page;
  await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
  await page.click('#pubTabBlog');
  await page.fill('#blogSiteUrlInput', 'not a url');
  assert.equal(await page.textContent('#pubTabBlog'), 'Your blog (Ghost)');
  assert.equal(await page.textContent('#sendBlogBtn'), 'Send to your blog');
  assert.equal(await page.textContent('#blogStatusSelect option[value="draft"]'), 'Draft on your blog');
  await page.fill('#blogApiKeyInput', 'wrong');
  await page.click('#testBlogBtn');
  await page.waitForSelector('#blogSiteUrlError:not(.wo-hidden)');
  assert.match(await page.textContent('#blogSiteUrlError'), /doesn't look like a web address/);
  assert.equal(await page.isVisible('#blogApiKeyError'), false, 'the address first');
  assert.equal(await page.textContent('#blogConnStatus'), '');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'blogSiteUrlInput');
  var url = await page.locator('#blogSiteUrlInput').boundingBox();
  var note = await page.locator('#blogSiteUrlError').boundingBox();
  var key = await page.locator('#blogApiKeyInput').boundingBox();
  assert.ok(note.y >= url.y + url.height - 1, 'the message is under its field');
  assert.ok(note.y + note.height <= key.y + 1, 'and above the next one');
  assert.ok(note.width > 200, 'with room to be read: ' + note.width);

  await page.fill('#blogSiteUrlInput', 'https://blog.example.com');
  assert.equal(await page.isVisible('#blogSiteUrlError'), false, 'typing clears it');
  assert.equal(await page.textContent('#pubTabBlog'), 'blog.example.com (Ghost)');
  assert.equal(await page.textContent('#sendBlogBtn'), 'Send to blog.example.com');
  await page.click('#testBlogBtn');
  await page.waitForSelector('#blogApiKeyError:not(.wo-hidden)');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'blogApiKeyInput');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('the Library says when the drafts were last backed up, across a reload, and the browser is asked once to keep them (EN-01)', async function () {
  // A new writer's first save is at the start, when the welcome draft is stored.
  var t = await openPage({ acceptDownloads: true }, function () {
    navigator.storage.persist = function () {
      sessionStorage.setItem('persist-asked', String(Number(sessionStorage.getItem('persist-asked') || 0) + 1));
      return Promise.resolve(true);
    };
  });
  var page = t.page;
  var asked = function () { return page.evaluate(function () { return Number(sessionStorage.getItem('persist-asked') || 0); }); };

  await page.click('#draftsMenuBtn');
  assert.equal(await page.textContent('#backupLastLine'), 'Never backed up');
  var button = await page.locator('#backupDraftsBtn').boundingBox();
  var line = await page.locator('#backupLastLine').boundingBox();
  assert.ok(line.y < button.y + button.height + 30 && line.y + line.height > button.y - 4, 'the line is beside the button');

  await page.click('#editorContainer .wo-block:nth-child(2) .wo-editable');
  await page.keyboard.type('The boats came home.');
  await page.waitForFunction(function () { return /Saved/.test(document.getElementById('saveStatus').textContent); });
  await page.waitForFunction(function () { return Number(sessionStorage.getItem('persist-asked') || 0) === 1; });
  assert.equal(await asked(), 1, 'asked at the first save');

  var download = page.waitForEvent('download');
  await page.click('#backupDraftsBtn');
  assert.match((await download).suggestedFilename(), /\.zip$/);
  assert.equal(await page.textContent('#backupLastLine'), 'Last backed up today');

  await page.reload();
  await page.waitForSelector('.wo-editable');
  await page.click('#draftsMenuBtn');
  assert.equal(await page.textContent('#backupLastLine'), 'Last backed up today', 'kept on this device');
  await page.click('#editorContainer .wo-block:nth-child(2) .wo-editable');
  await page.keyboard.type(' More.');
  await page.waitForFunction(function () { return /Saved/.test(document.getElementById('saveStatus').textContent); });
  assert.equal(await asked(), 1, 'the browser is not asked again');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

/** How far down the writing area the caret's line is, as a fraction; and the scroll position. */
function caretPlace(page) {
  return page.evaluate(function () {
    var range = window.getSelection().getRangeAt(0).cloneRange();
    range.collapse(false);
    var rects = range.getClientRects();
    var rect = rects.length ? rects[rects.length - 1] : range.startContainer.parentNode.getBoundingClientRect();
    return { at: ((rect.top + rect.bottom) / 2) / window.innerHeight, scrollTop: document.getElementById('pageContainer').scrollTop };
  });
}

async function settledPlace(page) {
  var last = await caretPlace(page);
  for (var i = 0; i < 40; i += 1) {
    await page.waitForTimeout(80);
    var now = await caretPlace(page);
    if (Math.abs(now.scrollTop - last.scrollTop) < 0.5) return now;
    last = now;
  }
  return last;
}

function setSetting(page, id, value) {
  return page.evaluate(function (a) {
    var node = document.getElementById(a.id);
    if (node.type === 'checkbox') node.checked = a.value;
    else node.value = a.value;
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, { id: id, value: value });
}

test('in focus mode the line being written is held two-fifths down, to the last line of the draft (EN-06)', async function () {
  var t = await openPage();
  var page = t.page;
  await seedLongDraft(page, 30);
  await page.evaluate(function () { window.WriteOnApp.toggleMinimalChrome(true); });
  await caretAtEndOfParagraph(page, 12);
  await page.keyboard.type(' The tide turned.');
  var mid = await settledPlace(page);
  assert.ok(Math.abs(mid.at - 0.4) < 0.04, 'two-fifths down in the middle of the draft: ' + mid.at.toFixed(3));

  await caretAtEndOfParagraph(page, 30);
  await page.keyboard.type(' And that was the end of it.');
  var end = await settledPlace(page);
  assert.ok(Math.abs(end.at - 0.4) < 0.04, 'and on the last line, not at the window\'s foot: ' + end.at.toFixed(3));

  await page.keyboard.press('Enter');
  await page.keyboard.type('A new paragraph begins here.');
  var fresh = await settledPlace(page);
  assert.ok(Math.abs(fresh.at - 0.4) < 0.04, 'a new paragraph is held there too: ' + fresh.at.toFixed(3));

  await setSetting(page, 'settingTypewriter', false);
  await caretAtEndOfParagraph(page, 5);
  var before = await caretPlace(page);
  await page.keyboard.type(' Still.');
  await page.waitForTimeout(300);
  assert.equal((await caretPlace(page)).scrollTop, before.scrollTop, 'switched off in Settings, the page scrolls as before');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('with reduced motion the page goes to the line at once, without smooth scrolling (EN-06)', async function () {
  var t = await openPage({ reducedMotion: 'reduce' });
  var page = t.page;
  await seedLongDraft(page, 30);
  await page.evaluate(function () {
    window.WriteOnApp.toggleMinimalChrome(true);
    var scroller = document.getElementById('pageContainer');
    var real = scroller.scrollTo.bind(scroller);
    window.__behaviors = [];
    scroller.scrollTo = function (to) { window.__behaviors.push(to.behavior); real(to); };
  });
  await caretAtEndOfParagraph(page, 12);
  var place = await page.evaluate(function () {
    document.execCommand('insertText', false, ' The tide turned.');
    var rect = window.getSelection().getRangeAt(0).getClientRects()[0];
    return ((rect.top + rect.bottom) / 2) / window.innerHeight;
  });
  assert.ok(Math.abs(place - 0.4) < 0.04, 'there in the same turn: ' + place.toFixed(3));
  var behaviors = await page.evaluate(function () { return window.__behaviors; });
  assert.ok(behaviors.length > 0);
  assert.deepEqual(behaviors.filter(function (b) { return b !== 'auto'; }), []);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('focus mode can dim all but the current paragraph, or all but the current sentence (EN-06)', async function () {
  var t = await openPage({ reducedMotion: 'reduce' });
  var page = t.page;
  await seedLongDraft(page, 6);
  await page.evaluate(function () { window.WriteOnApp.toggleMinimalChrome(true); });
  await caretAtEndOfParagraph(page, 3);
  function look() {
    return page.evaluate(function () {
      var blocks = document.querySelectorAll('#editorContainer .wo-block');
      var lit = window.CSS.highlights.get('wo-current-sentence');
      var range = lit ? Array.from(lit)[0] : null;
      return {
        current: getComputedStyle(blocks[3]).opacity,
        other: getComputedStyle(blocks[2]).opacity,
        ink: getComputedStyle(blocks[3].querySelector('.wo-editable')).color,
        plain: getComputedStyle(blocks[2].querySelector('.wo-editable')).color,
        sentence: range ? range.toString() : null
      };
    });
  }
  // "Dim all but" starts on the paragraph (FW-07 B, ADR 0068): it is there with nothing chosen.
  var first = await look();
  assert.equal(first.current, '1');
  assert.ok(Number(first.other) < 0.5, 'all but the paragraph, from the start: ' + first.other);
  await setSetting(page, 'settingFocusDim', 'off');
  var off = await look();
  assert.deepEqual([off.current, off.other, off.sentence], ['1', '1', null], 'nothing dims once Nothing is chosen');

  await setSetting(page, 'settingFocusDim', 'paragraph');
  var para = await look();
  assert.equal(para.current, '1');
  assert.ok(Number(para.other) < 0.5, 'the other paragraphs fade: ' + para.other);
  assert.equal(para.ink, para.plain, 'the current paragraph keeps its ink');
  assert.equal(para.sentence, null);

  await setSetting(page, 'settingFocusDim', 'sentence');
  await page.keyboard.type(' The tide turned at last.');
  var sent = await look();
  assert.ok(Number(sent.other) < 0.5);
  assert.notEqual(sent.ink, sent.plain, 'the rest of the current paragraph fades');
  assert.equal(sent.sentence, 'The tide turned at last.', 'and the sentence being written is marked to stay lit');

  await page.evaluate(function () { window.WriteOnApp.toggleMinimalChrome(false); });
  var left = await look();
  assert.deepEqual([left.current, left.other, left.sentence], ['1', '1', null], 'leaving focus mode brings the page back');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});
