'use strict';

// The end of a piece (focused writing review FW-15 A; docs/adr/0065; src/finish-ui.js), in jsdom:
// after a save, a copy or a publish the message stays until it is answered and offers "Mark as
// finished" beside "Keep writing"; a finished draft's page says when, how long and where it went,
// can be copied, saved again and moved back, and the Lab, Overflow and the view switch step aside;
// a draft finished before there was a date says "Finished" and its length alone. The rules are
// tests/finish.test.js; focus and layout are tests/december-f1.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var WALK = '# The slow walk\n\nMost mornings I walk to work the long way.\n\n## What it hides\n\nThe short way is quick and loud.\n';
var WORDS = '22 words';

function settle(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms || 20); });
}

/** The app on "The slow walk", with downloads and the clipboard watched. `meta` is the draft's own. */
function open(meta, extra) {
  var downloads = [];
  var copied = [];
  var ctx = appDom.open({
    width: 1400,
    beforeParse: function (win) {
      win.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
      win.navigator.clipboard = { writeText: async function (text) { copied.push(text); } };
      if (extra) extra(win);
    }
  });
  var draft = ctx.Core.parseWorkingMarkdown(WALK, { title: 'The slow walk' });
  Object.assign(draft.meta, meta || {});
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.draft = draft;
  ctx.downloads = downloads;
  ctx.copied = copied;
  return ctx;
}

function message(ctx) {
  return byId(ctx, 'wayOutMessage');
}

function said(ctx) {
  var node = message(ctx);
  return node ? node.firstChild.textContent : null;
}

function answers(ctx) {
  return Array.prototype.map.call(message(ctx).querySelectorAll('button'), function (b) { return b.textContent; });
}

function answer(ctx, label) {
  Array.prototype.filter.call(message(ctx).querySelectorAll('button'), function (b) { return b.textContent === label; })[0].click();
}

function finishedLine(ctx) {
  var note = byId(ctx, 'finishedNote');
  return note.classList.contains('wo-hidden') ? null : note.querySelector('.wo-finished-said').textContent.replace(/\s+/g, ' ').trim();
}

function aside(ctx) {
  return ctx.doc.documentElement.classList.contains('wo-finished-page');
}

function stored(ctx) {
  var docs = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
  return docs.filter(function (d) { return d.id === ctx.draft.id; })[0].meta;
}

function today() {
  var now = new Date();
  var months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return now.getDate() + ' ' + months[now.getMonth()] + ' ' + now.getFullYear();
}

test('after a file is saved the message stays, names the file and its length, and offers the end beside Keep writing', async function () {
  var ctx = open();
  byId(ctx, 'menuExportDocx').click();
  await settle();
  assert.deepEqual(ctx.downloads, ['the-slow-walk.docx']);
  assert.equal(said(ctx), 'Saved the-slow-walk.docx · ' + WORDS);
  assert.deepEqual(answers(ctx), ['Mark as finished', 'Keep writing']);
  await settle(2600);
  assert.ok(message(ctx), 'still there after a toast would have gone (WCAG 2.2.1)');
  assert.equal(ctx.draft.meta.wayOut, 'docx', 'the way out is kept with the draft');
  assert.equal(ctx.draft.meta.finished, undefined, 'never finished by itself');

  answer(ctx, 'Keep writing');
  assert.equal(message(ctx), null);
  assert.equal(finishedLine(ctx), null);
  assert.equal(aside(ctx), false);
  await settle(300);
  assert.equal(stored(ctx).wayOut, 'docx');
  await appDom.closeApp(ctx.dom);
});

test('"Mark as finished" in the message finishes the draft: its page says when, how long and where it went, and the reviewing tools step aside', async function () {
  var ctx = open();
  ctx.App.setViewMode('review');
  byId(ctx, 'menuExportDocx').click();
  await settle();
  answer(ctx, 'Mark as finished');
  assert.equal(message(ctx), null);
  assert.equal(finishedLine(ctx), '✓ Finished ' + today() + ' · ' + WORDS + ' · saved as Word');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'finishedNote'), 'the line is where the keyboard and a screen reader are');
  assert.equal(aside(ctx), true, 'one class on the root: the stylesheet hides the Lab, Overflow and the view switch');
  assert.equal(ctx.doc.documentElement.classList.contains('wo-mode-write'), true, 'the page reads as Write does');
  assert.equal(ctx.App.getState().settings.viewMode, 'review', 'the writer\'s own view is kept for their drafts');
  assert.equal(typeof ctx.draft.meta.finishedAt, 'number');

  byId(ctx, 'finishedMoveBackBtn').click();
  assert.equal(finishedLine(ctx), null);
  assert.equal(aside(ctx), false);
  assert.equal(ctx.doc.documentElement.classList.contains('wo-mode-review'), true, 'back in Drafts, back in Review');
  assert.equal(ctx.draft.meta.finishedAt, undefined);
  assert.equal(ctx.draft.meta.wayOut, 'docx', 'where it last went is still true');
  await appDom.closeApp(ctx.dom);
});

test('a copy says what was copied; a second way out replaces the message and what is kept', async function () {
  var ctx = open();
  byId(ctx, 'menuCopyCleanMd').click();
  await settle();
  assert.equal(said(ctx), 'Copied as Markdown · ' + WORDS);
  assert.match(ctx.copied[0], /^# The slow walk\n\nMost mornings/);
  assert.equal(ctx.App.getLastExport().kind, 'clean-md-copy');

  byId(ctx, 'menuExportHtml').click();
  await settle();
  assert.equal(ctx.doc.querySelectorAll('.wo-toast-stay').length, 1, 'one message at a time');
  assert.equal(said(ctx), 'Saved the-slow-walk.html · ' + WORDS);
  assert.equal(ctx.draft.meta.wayOut, 'html');
  await appDom.closeApp(ctx.dom);
});

test('the desktop app names the file the save dialog chose; a cancelled dialog says nothing', async function () {
  var reply = { canceled: false, filePath: 'C:\\Users\\hazel\\Documents\\walk final.docx' };
  var ctx = open(null, function (win) {
    win.electronAPI = { exportFile: function () { return Promise.resolve(reply); } };
  });
  await ctx.App.exportDocxFile();
  assert.equal(said(ctx), 'Saved walk final.docx · ' + WORDS);
  answer(ctx, 'Keep writing');
  reply = { canceled: true };
  await ctx.App.exportDocxFile();
  assert.equal(message(ctx), null);
  reply = { canceled: false };
  await ctx.App.exportCleanMarkdown();
  assert.equal(said(ctx), 'Saved the-slow-walk.clean.md · ' + WORDS, 'an older main gives no path: the name offered');
  await appDom.closeApp(ctx.dom);
});

test('a file shared from the installed app says so; a share that was cancelled says nothing', async function () {
  var fail = false;
  var ctx = open(null, function (win) {
    win.navigator.canShare = function () { return true; };
    win.navigator.share = function () {
      var abort = new Error('no');
      abort.name = 'AbortError';
      return fail ? Promise.reject(abort) : Promise.resolve();
    };
  });
  await ctx.App.shareDocxFile();
  assert.equal(said(ctx), 'Shared the-slow-walk.docx · ' + WORDS);
  assert.equal(ctx.draft.meta.wayOut, 'share-docx');
  answer(ctx, 'Keep writing');
  fail = true;
  await ctx.App.shareCleanMarkdown();
  assert.equal(message(ctx), null);
  assert.equal(ctx.draft.meta.wayOut, 'share-docx');
  await appDom.closeApp(ctx.dom);
});

test('a finished draft is copied and saved again from its line, which then says the new way out; the message offers no second end', async function () {
  var ctx = open({ finished: true, finishedAt: new Date(2026, 11, 24, 9).getTime(), wayOut: 'docx' });
  assert.equal(finishedLine(ctx), '✓ Finished 24 December 2026 · ' + WORDS + ' · saved as Word');
  byId(ctx, 'finishedCopyBtn').click();
  await settle();
  assert.equal(ctx.copied[0], 'The slow walk\n\nMost mornings I walk to work the long way.\n\nWhat it hides\n\nThe short way is quick and loud.');
  assert.equal(said(ctx), 'Copied as text · ' + WORDS);
  assert.deepEqual(answers(ctx), ['Close']);
  assert.equal(finishedLine(ctx), '✓ Finished 24 December 2026 · ' + WORDS + ' · copied as text');
  answer(ctx, 'Close');
  assert.equal(message(ctx), null);

  byId(ctx, 'finishedSaveBtn').click();
  assert.equal(byId(ctx, 'publishModal').classList.contains('wo-hidden'), false, 'Save a file… opens Publish');
  assert.equal(byId(ctx, 'pubTabFile').classList.contains('is-active'), true, 'on its first tab');
  byId(ctx, 'fileSaveMdBtn').click();
  await settle();
  assert.equal(byId(ctx, 'publishModal').classList.contains('wo-hidden'), true);
  assert.deepEqual(ctx.downloads, ['the-slow-walk.clean.md']);
  assert.equal(finishedLine(ctx), '✓ Finished 24 December 2026 · ' + WORDS + ' · saved as Markdown');
  await appDom.closeApp(ctx.dom);
});

test('a draft finished before this says "Finished" and its length alone, and is not given a date by being opened', async function () {
  var ctx = open({ finished: true });
  assert.equal(finishedLine(ctx), '✓ Finished · ' + WORDS);
  assert.equal(aside(ctx), true);
  assert.deepEqual(Object.keys(ctx.draft.meta).filter(function (k) { return /finish|wayOut/.test(k); }), ['finished']);
  await appDom.closeApp(ctx.dom);
});

test('the finished page is still a draft: Find reads it, the Library lists it under Finished, and it can be edited', async function () {
  var ctx = open({ finished: true, finishedAt: new Date(2026, 11, 24, 9).getTime() });
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }));
  var find = byId(ctx, 'findInput');
  find.value = 'walk';
  find.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.match(byId(ctx, 'findCount').textContent, /2/, 'both "walk"s are found');
  byId(ctx, 'findCloseBtn').click();

  byId(ctx, 'draftsMenuBtn').click();
  assert.match(ctx.doc.querySelector('#draftsLists [data-list="finished"]').textContent, /Finished \(1\)/);
  ctx.doc.querySelector('#draftsLists [data-list="finished"]').click();
  assert.match(byId(ctx, 'draftsList').textContent, /The slow walk/);

  var para = ctx.doc.querySelectorAll('#editorContainer .wo-block[data-type="p"] .wo-editable')[0];
  assert.equal(para.isContentEditable || para.getAttribute('contenteditable') === 'true', true);
  await appDom.closeApp(ctx.dom);
});

test('going from a finished draft to one being written brings the tools back, and the Library\'s tick says when too', async function () {
  var ctx = open({ finished: true });
  var other = ctx.App.getState().docs.filter(function (d) { return d.id !== ctx.draft.id; })[0];
  assert.equal(aside(ctx), true);
  ctx.App.switchDraft(other.id);
  assert.equal(aside(ctx), false);
  assert.equal(finishedLine(ctx), null);

  byId(ctx, 'draftsMenuBtn').click();
  ctx.doc.querySelector('[aria-label^="Mark as finished: "]').click();
  assert.equal(typeof other.meta.finishedAt, 'number', 'the Library\'s ✓ dates it as the message does');
  assert.match(finishedLine(ctx), new RegExp('^✓ Finished ' + today() + ' · \\d+ words?$'), 'no way out yet: none said');
  await appDom.closeApp(ctx.dom);
});

test('publishing to Ghost offers the end once Publish is closed: until then its own line and toast say it; a Ghost draft is only a toast', async function () {
  var ctx = open();
  var status = 'published';
  ctx.win.WriteOnPublish.publishToBlog = function () {
    return Promise.resolve({ status: status, url: 'https://blog.example/walk', editorUrl: 'https://blog.example/ghost' });
  };
  ctx.App.openPublishModal('blog');
  byId(ctx, 'pubTabBlog').click();
  byId(ctx, 'sendBlogBtn').click();
  await settle();
  assert.equal(message(ctx), null, 'nothing outside the open dialog asks to be answered');
  assert.match(byId(ctx, 'toastContainer').textContent, /Published to your blog/);
  assert.equal(ctx.draft.meta.wayOut, 'ghost', 'the way out is kept at once');
  byId(ctx, 'closePublishModalBtn').click();
  await settle();
  assert.equal(said(ctx), 'Published to your blog · ' + WORDS);
  answer(ctx, 'Mark as finished');
  assert.equal(ctx.draft.meta.finished, true);

  ctx.App.moveDraftBack(ctx.draft.id);
  ctx.App.openPublishModal('blog');
  status = 'draft';
  byId(ctx, 'sendBlogBtn').click();
  await settle();
  byId(ctx, 'closePublishModalBtn').click();
  await settle();
  assert.equal(message(ctx), null, 'a draft on the blog is not out yet');
  assert.match(byId(ctx, 'toastContainer').textContent, /Saved Ghost draft/);
  await appDom.closeApp(ctx.dom);
});

test('a message waiting for Publish to close gives way to a later way out, and is not said twice', async function () {
  var ctx = open();
  ctx.win.open = function () {};
  ctx.App.openPublishModal('linkedin');
  byId(ctx, 'liCopyAndOpenBtn').click();
  await settle();
  assert.equal(message(ctx), null);
  byId(ctx, 'pubTabFile').click();
  byId(ctx, 'fileSaveHtmlBtn').click();
  await settle();
  assert.equal(said(ctx), 'Saved the-slow-walk.html · ' + WORDS, 'the file, not the copy before it');
  answer(ctx, 'Keep writing');
  ctx.App.openPublishModal('blog');
  byId(ctx, 'closePublishModalBtn').click();
  await settle();
  assert.equal(message(ctx), null, 'nothing was waiting');
  await appDom.closeApp(ctx.dom);
});

test('the blog is named once its address is known', async function () {
  var ctx = open();
  ctx.App.getState().settings.ghost.siteUrl = 'https://notes.example.org';
  ctx.win.WriteOnPublish.publishToBlog = function () { return Promise.resolve({ status: 'published', url: 'u', editorUrl: 'e' }); };
  ctx.App.openPublishModal('blog');
  byId(ctx, 'sendBlogBtn').click();
  await settle();
  byId(ctx, 'closePublishModalBtn').click();
  await settle();
  assert.equal(said(ctx), 'Published to notes.example.org · ' + WORDS);
  answer(ctx, 'Keep writing');
  await appDom.closeApp(ctx.dom);
});
