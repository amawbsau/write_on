'use strict';

// The truth about the file, in jsdom (stream #259, slice D2: EL-02, EL-03; ADR 0043's amendment),
// over a small disk of the browser's file handles (tests/helpers/disk-file.js): a draft opened from
// report.md says "Saved to report.md" only while the file holds its words; after an edit the status
// says the file is not updated and the window title carries the mark; a file that can't be opened or
// saved is said in an alert; and an older draft put back by Undo is judged against the file, not
// against what the draft was. Save, Load and Keep mine are in browser-save.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var onDisk = require('./helpers/disk-file.js');

var REPORT = 'report.md';
var ON_DISK = '# Quarterly report\n\nAs it is on disk.\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

/** The app in a browser whose open picker gives `disk.file`, and whose save picker gives `disk.chosen` (closed when there is none). */
async function open(disk, options) {
  var ctx = appDom.open(Object.assign({
    width: 1400,
    beforeParse: function (win) {
      win.showOpenFilePicker = function () { return Promise.resolve([disk.file.handle()]); };
      win.showSaveFilePicker = function () {
        return disk.chosen ? Promise.resolve(disk.chosen.handle()) : Promise.reject(onDisk.named('AbortError'));
      };
    }
  }, options));
  await appDom.settle(ctx);
  return ctx;
}

async function press(ctx, id, ms) {
  ctx.doc.getElementById(id).click();
  await wait(ms || 80);
}

function status(ctx) { return ctx.doc.getElementById('saveStatus').textContent; }
function alertBox(ctx) { return ctx.doc.getElementById('fileAlert'); }
function alertShown(ctx) { return !alertBox(ctx).classList.contains('wo-hidden'); }
function alertWords(ctx) { return alertBox(ctx).querySelector('.wo-file-alert-words').textContent; }
function alertButtons(ctx) {
  return Array.prototype.map.call(alertBox(ctx).querySelectorAll('button'), function (b) { return b.textContent; });
}
function pressAlert(ctx, label) {
  Array.prototype.filter.call(alertBox(ctx).querySelectorAll('button'), function (b) { return b.textContent === label; })[0].click();
}
function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

function typeMore(ctx, text) {
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  p.textContent = p.textContent + text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

async function openReport(disk) {
  disk.file = onDisk.fileOf(REPORT, ON_DISK);
  var ctx = await open(disk);
  await press(ctx, 'menuOpenMd');
  return ctx;
}

/** The file changes outside Write_On, and the writer comes back to the window. */
async function changeOutside(ctx, disk, text) {
  disk.file.outside(text);
  ctx.win.dispatchEvent(new ctx.win.Event('focus'));
  await wait(80);
}

test('opened from a file, the draft is saved to it; edited, the status and the window title say the file is behind; Save puts it right (EL-02)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  assert.equal(ctx.App.getDoc().filePath, REPORT);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');

  typeMore(ctx, ' Twelve more words.');
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated');
  assert.equal(ctx.doc.title, '● Quarterly report — drafti.ng', 'the usual mark for unsaved changes');
  assert.equal(disk.file.text, ON_DISK, 'the file is as it was: the status is true');

  // Typing on resets the title's words; the mark stays.
  typeMore(ctx, ' And more.');
  assert.equal(ctx.doc.title.indexOf('● '), 0);
  await wait(260);

  await press(ctx, 'menuSaveMd');
  assert.match(disk.file.text, /Twelve more words\. And more\./);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  assert.match(toasts(ctx), /Saved report\.md/);
  assert.equal(alertShown(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('taking the words back to what the file holds is in step again, and Source view keeps the mark', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  var was = p.textContent;
  typeMore(ctx, ' More.');
  await wait(260);
  assert.match(status(ctx), /not updated$/);
  p.textContent = was;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  await wait(260);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');

  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  await wait(260);
  assert.match(status(ctx), /^Saved to report\.md/, 'into Source and back, nothing changed');
  await appDom.closeApp(ctx.dom);
});

test('a draft the desktop app kept in a file is carried as it was: no file is claimed for it, and its path and mark stay', async function () {
  var made = appDom.open({});
  var old = made.Core.parseWorkingMarkdown(ON_DISK, { filePath: '/home/ann/report.md' });
  old.meta = Object.assign({}, old.meta, { fileMark: 'abc123' });
  await appDom.closeApp(made.dom);
  var ctx = await open({}, { drafts: [old] });
  typeMore(ctx, ' More.');
  await wait(260);
  assert.match(status(ctx), /^Saved on this device just now$/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0];
  assert.equal(stored.filePath, '/home/ann/report.md');
  assert.equal(stored.meta.fileMark, 'abc123');
  await appDom.closeApp(ctx.dom);
});

test('switching to a draft with no file takes the mark off the title, and back puts it on', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  typeMore(ctx, ' More.');
  await wait(260);
  var report = ctx.App.getDoc().id;
  var other = ctx.App.getState().docs.filter(function (d) { return d.id !== report; })[0];
  ctx.App.switchDraft(other.id);
  await wait(20);
  assert.equal(ctx.doc.title.indexOf('● '), -1);
  ctx.App.switchDraft(report);
  await wait(20);
  assert.equal(ctx.doc.title, '● Quarterly report — drafti.ng');
  await appDom.closeApp(ctx.dom);
});

test('Dismiss puts the alert away and gives the page the keys back; the status goes on saying not written until a write works', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  disk.file.fail.write = 'QuotaExceededError';
  await press(ctx, 'menuSaveMd');
  assert.match(alertBox(ctx).textContent, /the disk is full/);
  assert.equal(status(ctx), 'Saved on this device · report.md not written');
  assert.doesNotMatch(toasts(ctx), /Saved report\.md/, 'nothing says it was saved');
  await wait(2600);
  assert.equal(alertShown(ctx), true, 'it stays until dismissed');
  var dismiss = alertBox(ctx).querySelectorAll('button')[1];
  dismiss.focus();
  dismiss.click();
  assert.equal(alertShown(ctx), false);
  assert.equal(alertBox(ctx).textContent, '');
  assert.ok(ctx.doc.activeElement.classList.contains('wo-editable'), 'focus is back in the page, not lost with the button');
  typeMore(ctx, ' On.');
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not written');
  delete disk.file.fail.write;
  await press(ctx, 'menuSaveMd');
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('a file that can\'t be opened is said, and no draft is made (EL-03)', async function () {
  var disk = { file: onDisk.fileOf('gone.md', '') };
  disk.file.fail.getFile = 'NotFoundError';
  var ctx = await open(disk);
  var count = ctx.App.getState().docs.length;
  await press(ctx, 'menuOpenMd');
  assert.equal(alertWords(ctx), 'Couldn\'t open gone.md: it is no longer there.');
  assert.deepEqual(alertButtons(ctx), ['Dismiss']);
  assert.equal(ctx.App.getState().docs.length, count);
  // Dismissed from the keyboard, focus goes back to the paragraph it was in.
  var second = ctx.App.getDoc().blocks[1];
  ctx.App.getState().activeBlockId = second.id;
  alertBox(ctx).querySelector('button').focus();
  alertBox(ctx).querySelector('button').click();
  assert.equal(ctx.doc.activeElement.closest('.wo-block').getAttribute('data-block-id'), second.id);
  await appDom.closeApp(ctx.dom);
});

test('in a browser no file is written, so none is claimed: the draft is saved on this device, and the title is as it was (fq-09)', async function () {
  var ctx = appDom.open({ width: 1400 });
  await appDom.settle(ctx);
  var input = ctx.doc.getElementById('browserFileInput');
  var file = new ctx.win.File([ON_DISK], 'report.md', { type: 'text/markdown' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await wait(120);
  assert.equal(ctx.App.getDoc().title, 'Quarterly report');
  typeMore(ctx, ' More.');
  await wait(260);
  assert.match(status(ctx), /^Saved on this device just now$/);
  assert.doesNotMatch(ctx.doc.getElementById('saveStatusTip').textContent, /report\.md/, 'no path or name is shown');
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  assert.equal(ctx.App.getDoc().meta.fileMark, undefined, 'nothing new is stored where there is no file');
  await appDom.closeApp(ctx.dom);
});

test('a Load that can\'t read the file says so (EE-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  await changeOutside(ctx, disk, '# Quarterly report\n\nRewritten in another editor.\n');
  disk.file.fail.getFile = 'NotFoundError';
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(alertWords(ctx), 'Couldn\'t open report.md: it is no longer there.');
  assert.match(ctx.doc.querySelector('#pageView').textContent, /As it is on disk\./);
  await appDom.closeApp(ctx.dom);
});

test('words typed after the notice are changes of the draft\'s own: Load then opens a new draft and loses none of them', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc().id;
  var before = ctx.App.getState().docs.length;
  await changeOutside(ctx, disk, '# Quarterly report\n\nRewritten in another editor.\n');
  assert.match(alertWords(ctx), /Load brings this draft up to date/);
  typeMore(ctx, ' Typed while the notice was up.');
  await wait(260);
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before + 1);
  assert.notEqual(ctx.App.getDoc().id, mine);
  var kept = ctx.App.getState().docs.filter(function (d) { return d.id === mine; })[0];
  assert.match(JSON.stringify(kept.blocks), /Typed while the notice was up\./);
  await appDom.closeApp(ctx.dom);
});

test('a file whose only draft is in Recently deleted opens as a new draft (EL-05)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc();
  ctx.win.WriteOnDraftLists.markDeleted(mine, Date.now());
  var before = ctx.App.getState().docs.length;
  await press(ctx, 'menuOpenMd', 260);
  assert.equal(ctx.App.getState().docs.length, before + 1);
  assert.notEqual(ctx.App.getDoc().id, mine.id);
  assert.equal(alertShown(ctx), false);
  await appDom.closeApp(ctx.dom);
});

/* An older draft put back (stream #188, `undo-saved`): the status is about the file, not the draft then ------ */

var IN_STEP = /^Saved to report\.md/;
var BEHIND = 'Saved on this device · report.md not updated';

/** The report with its paragraph ghosted, in one undo step. */
async function ghosted(disk) {
  var ctx = await openReport(disk);
  ctx.App.toggleGhostBlock(ctx.App.getDoc().blocks[1].id);
  await wait(260);
  return ctx;
}

async function saveFile(ctx) {
  await press(ctx, 'menuSaveMd');
  assert.match(status(ctx), IN_STEP);
}

async function step(ctx, name) {
  assert.equal(ctx.App[name](), true);
  await wait(60);
}

function says(ctx, words, why) {
  if (words === IN_STEP) assert.match(status(ctx), IN_STEP, why);
  else assert.equal(status(ctx), words, why);
  assert.equal(ctx.doc.title.indexOf('● ') === 0, words !== IN_STEP, 'the title\'s mark: ' + why);
}

test('changed, saved and undone, the status and the title say the file is behind; Redo is in step again', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  await saveFile(ctx);
  await step(ctx, 'performUndo');
  says(ctx, BEHIND, 'the file has the ghosted text');
  assert.notEqual(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), disk.file.text);
  await step(ctx, 'performRedo');
  says(ctx, IN_STEP, 'back to what the file holds');
  await step(ctx, 'performUndo');
  await saveFile(ctx);
  await step(ctx, 'performRedo');
  says(ctx, BEHIND, 'the file has the text from before');
  await appDom.closeApp(ctx.dom);
});

test('undone without a save, back to what the file holds, the draft is in its file', async function () {
  var ctx = await ghosted({});
  says(ctx, BEHIND, 'ghosted, not saved');
  await step(ctx, 'performUndo');
  says(ctx, IN_STEP, 'undone');
  await appDom.closeApp(ctx.dom);
});

test('a Time-Lapse restore is behind the file saved since, and in step once it is the file\'s text', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  await saveFile(ctx);
  ctx.App.openTimelapse();
  await wait(60);
  var range = ctx.doc.getElementById('timelapseRange');
  range.value = '0';
  range.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  ctx.doc.getElementById('timelapseRestoreBtn').click();
  await wait(60);
  assert.equal(ctx.App.getDoc().blocks[1].ghosted, false, 'the text from before');
  says(ctx, BEHIND, 'restored');
  ctx.App.toggleGhostBlock(ctx.App.getDoc().blocks[1].id);
  await wait(260);
  says(ctx, IN_STEP, 'ghosted again');
  await appDom.closeApp(ctx.dom);
});

test('after Save as…, Undo keeps the draft in its new file: the next Save doesn\'t write the old one', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  disk.chosen = onDisk.fileOf('second.md', '');
  await ctx.App.saveWorkingMarkdown(true);
  await step(ctx, 'performUndo');
  assert.equal(ctx.App.getDoc().filePath, 'second.md');
  assert.equal(status(ctx), 'Saved on this device · second.md not updated');
  var writes = disk.chosen.writes;
  await press(ctx, 'menuSaveMd');
  assert.equal(disk.chosen.writes, writes + 1, 'the new file is written');
  assert.equal(disk.file.text, ON_DISK);
  await appDom.closeApp(ctx.dom);
});

test('a file changed outside stays changed through Undo and Redo, and Load reaches the draft put back', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  await saveFile(ctx);
  await step(ctx, 'performUndo');
  await step(ctx, 'performRedo');
  var id = ctx.App.getDoc().id;
  var count = ctx.App.getState().docs.length;
  await changeOutside(ctx, disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await step(ctx, 'performUndo');
  says(ctx, BEHIND, 'the file holds neither');
  await step(ctx, 'performRedo');
  says(ctx, BEHIND, 'nor these, which it held before it changed');
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, count, 'no changes of its own: brought up to date where it is');
  assert.equal(ctx.App.getDoc().id, id);
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /Rewritten in another editor\./);
  says(ctx, IN_STEP, 'loaded');
  await step(ctx, 'performUndo');
  says(ctx, BEHIND, 'the load undone');
  await appDom.closeApp(ctx.dom);
});

test('undone while the file is being written, the draft is marked with what was written, not with what it is now', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  var letGo;
  disk.file.held = new Promise(function (resolve) { letGo = resolve; });
  await press(ctx, 'menuSaveMd', 20);
  await step(ctx, 'performUndo');
  letGo();
  await wait(80);
  says(ctx, BEHIND, 'the file has the ghosted text');
  await step(ctx, 'performRedo');
  says(ctx, IN_STEP, 'and so has the draft again');
  await appDom.closeApp(ctx.dom);
});

test('Undo is for the words: what was sent, chosen or recorded since stays', async function () {
  var ctx = await ghosted({});
  var doc = ctx.App.getDoc();
  // Not `finished`: Undo is refused on a finished draft, which is read-only (OQ-09 B, tests/finished-read-only.e2e.test.js).
  var since = { ghostPost: { id: 'p1' }, pageMark: 'm1', wayOut: 'ghost', tags: ['sea'], folder: 'Clients', targetWords: 900 };
  Object.assign(doc.meta, JSON.parse(JSON.stringify(since)));
  ctx.App.recordHistorySnapshot('Kept', true);
  var snaps = doc.meta.historySnapshots.length;
  await step(ctx, 'performUndo');
  var now = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  assert.equal(now.blocks[1].ghosted, false);
  Object.keys(since).forEach(function (key) { assert.deepEqual(now.meta[key], since[key], key); });
  assert.equal(now.meta.historySnapshots.length, snaps);
  await appDom.closeApp(ctx.dom);
});
