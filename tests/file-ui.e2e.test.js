'use strict';

// The truth about the file, in jsdom (stream #259, slice D2: EL-02, EL-03; ADR 0043's amendment).
// The desktop bridge is stood in for by a small disk: a draft opened from report.md says "Saved to
// report.md" only while the file holds its words; after an edit the status says the file is not
// updated and the window title carries the mark; a file that can't be opened, saved or exported
// is said in an alert, and the status says it was not written.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var REPORT = '/home/ann/report.md';
var ON_DISK = '# Quarterly report\n\nAs it is on disk.\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

/** The app with a bridge over `disk` ({ files, opens, saves, exports, fail }). */
function open(disk, options) {
  disk.files = disk.files || {};
  disk.saves = [];
  disk.exports = [];
  var ctx = appDom.open(Object.assign({
    width: 1400,
    beforeParse: function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { disk.menu = cb; },
        openFile: function () {
          if (disk.fail) return disk.fail('open');
          return Promise.resolve(disk.opens ? { ok: true, canceled: false, filePath: disk.opens, content: disk.files[disk.opens] } : { canceled: true });
        },
        saveFile: function (payload) {
          disk.saves.push(payload);
          if (disk.fail) return disk.fail('save', payload);
          var target = payload.filePath || disk.chosen;
          if (!target) return Promise.resolve({ canceled: true });
          disk.files[target] = payload.content;
          return Promise.resolve({ ok: true, canceled: false, filePath: target, saved: true });
        },
        exportFile: function (payload) {
          disk.exports.push(payload);
          if (disk.fail) return disk.fail('export', payload);
          return Promise.resolve({ ok: true, canceled: false, filePath: '/home/ann/' + payload.defaultName, exported: true });
        }
      };
    }
  }, options));
  return ctx;
}

function status(ctx) { return ctx.doc.getElementById('saveStatus').textContent; }
function alertBox(ctx) { return ctx.doc.getElementById('fileAlert'); }
function alertShown(ctx) { return !alertBox(ctx).classList.contains('wo-hidden'); }
function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

/** Ask for a save of the draft as it is, as any change to it does. */
function saveAgain(ctx) {
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function typeMore(ctx, text) {
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  p.textContent = p.textContent + text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

async function openReport(disk, options) {
  disk.files = {};
  disk.files[REPORT] = ON_DISK;
  disk.opens = REPORT;
  var ctx = open(disk, options);
  await appDom.settle(ctx);
  disk.menu('open-md');
  await wait(60);
  return ctx;
}

test('opened from a file, the draft is saved to it; edited, the status and the window title say the file is behind; Save puts it right (EL-02)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  assert.equal(ctx.App.getDoc().filePath, REPORT);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — Write_On');

  typeMore(ctx, ' Twelve more words.');
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated');
  assert.equal(ctx.doc.title, '● Quarterly report — Write_On', 'the usual mark for unsaved changes');
  assert.equal(disk.files[REPORT], ON_DISK, 'the file is as it was: the status is true');

  // Typing on resets the title's words; the mark stays.
  typeMore(ctx, ' And more.');
  assert.equal(ctx.doc.title.indexOf('● '), 0);
  await wait(260);

  disk.menu('save-md');
  await wait(60);
  assert.match(disk.files[REPORT], /Twelve more words\. And more\./);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — Write_On');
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
  assert.equal(ctx.doc.title, 'Quarterly report — Write_On');

  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  await wait(260);
  assert.match(status(ctx), /^Saved to report\.md/, 'into Source and back, nothing changed');
  await appDom.closeApp(ctx.dom);
});

test('the mark is stored with the draft and never guessed: after a restart the status is still true', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var inStep = ctx.win.localStorage.getItem(appDom.KEYS.docs);
  assert.match(JSON.parse(inStep).docs[0].meta.fileMark, /^[0-9a-f]+$/);
  typeMore(ctx, ' Unsaved words.');
  await wait(260);
  var behind = ctx.win.localStorage.getItem(appDom.KEYS.docs);
  await appDom.closeApp(ctx.dom);

  var storage = {};
  storage[appDom.KEYS.docs] = inStep;
  var again = open({}, { storage: storage });
  await appDom.settle(again);
  saveAgain(again);
  await wait(260);
  assert.match(status(again), /^Saved to report\.md/);
  assert.equal(again.doc.title, 'Quarterly report — Write_On');
  await appDom.closeApp(again.dom);

  storage[appDom.KEYS.docs] = behind;
  var late = open({}, { storage: storage });
  await appDom.settle(late);
  saveAgain(late);
  await wait(260);
  assert.equal(status(late), 'Saved on this device · report.md not updated');
  assert.equal(late.doc.title, '● Quarterly report — Write_On');
  await appDom.closeApp(late.dom);
});

test('a draft stored with a file before this, with no mark, is not said to be in its file', async function () {
  var ctx0 = appDom.open({});
  var old = ctx0.Core.parseWorkingMarkdown(ON_DISK, { filePath: REPORT });
  await appDom.closeApp(ctx0.dom);
  var ctx = open({}, { drafts: [old] });
  await appDom.settle(ctx);
  saveAgain(ctx);
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated');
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
  assert.equal(ctx.doc.title, '● Quarterly report — Write_On');
  await appDom.closeApp(ctx.dom);
});

test('a save that fails is said in an alert that stays, the status says not written, and Save as… is beside it (EL-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  typeMore(ctx, ' More.');
  await wait(260);
  disk.fail = function (what, payload) { return Promise.resolve({ ok: false, reason: 'EACCES', filePath: payload.filePath || '/home/ann/elsewhere.md' }); };
  disk.menu('save-md');
  await wait(60);
  var box = alertBox(ctx);
  assert.equal(box.getAttribute('role'), 'alert');
  assert.equal(alertShown(ctx), true);
  assert.equal(box.querySelector('.wo-file-alert-words').textContent,
    'Couldn\'t save report.md: it can\'t be written to there. Your draft is still safe in Write_On.');
  assert.equal(status(ctx), 'Saved on this device · report.md not written');
  assert.doesNotMatch(toasts(ctx), /Saved report\.md/, 'nothing says it was saved');
  assert.equal(disk.files[REPORT], ON_DISK);
  await wait(2600);
  assert.equal(alertShown(ctx), true, 'it stays until dismissed');

  // Save as… from the alert: the dialog, on another place, which works.
  disk.fail = null;
  disk.chosen = '/home/ann/copy.md';
  var buttons = Array.prototype.map.call(box.querySelectorAll('button'), function (b) { return b.textContent; });
  assert.deepEqual(buttons, ['Save as…', 'Dismiss']);
  box.querySelector('button').click();
  await wait(60);
  assert.equal(disk.saves[disk.saves.length - 1].filePath, null, 'Save as… asks where');
  assert.match(disk.files['/home/ann/copy.md'], /More\./);
  assert.equal(alertShown(ctx), false);
  assert.match(status(ctx), /^Saved to copy\.md/);
  assert.equal(ctx.App.getDoc().filePath, '/home/ann/copy.md');
  await appDom.closeApp(ctx.dom);
});

test('Dismiss puts the alert away and gives the page the keys back; the status goes on saying not written until a write works', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  disk.fail = function (what, payload) { return Promise.resolve({ ok: false, reason: 'ENOSPC', filePath: payload.filePath }); };
  disk.menu('save-md');
  await wait(60);
  assert.match(alertBox(ctx).textContent, /the disk is full/);
  var dismiss = alertBox(ctx).querySelectorAll('button')[1];
  dismiss.focus();
  dismiss.click();
  assert.equal(alertShown(ctx), false);
  assert.equal(alertBox(ctx).textContent, '');
  assert.ok(ctx.doc.activeElement.classList.contains('wo-editable'), 'focus is back in the page, not lost with the button');
  typeMore(ctx, ' On.');
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not written');
  disk.fail = null;
  disk.menu('save-md');
  await wait(60);
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('a file that can\'t be opened is said, and no draft is made (EL-03, a handed file too)', async function () {
  var disk = { fail: function () { return Promise.resolve({ ok: false, reason: 'ENOENT', filePath: '/home/ann/gone.md' }); } };
  var ctx = open(disk);
  await appDom.settle(ctx);
  var count = ctx.App.getState().docs.length;
  disk.menu('open-md');
  await wait(60);
  assert.equal(alertBox(ctx).querySelector('.wo-file-alert-words').textContent, 'Couldn\'t open gone.md: it is no longer there.');
  assert.deepEqual(Array.prototype.map.call(alertBox(ctx).querySelectorAll('button'), function (b) { return b.textContent; }), ['Dismiss']);
  assert.equal(ctx.App.getState().docs.length, count);
  // Dismissed from the keyboard, focus goes back to the paragraph it was in.
  var second = ctx.App.getDoc().blocks[1];
  ctx.App.getState().activeBlockId = second.id;
  alertBox(ctx).querySelector('button').focus();
  alertBox(ctx).querySelector('button').click();
  assert.equal(ctx.doc.activeElement.closest('.wo-block').getAttribute('data-block-id'), second.id);
  await appDom.closeApp(ctx.dom);
});

test('an export that fails is said, not toasted as done; so is a backup of all drafts (EL-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  disk.fail = function (what, payload) { return Promise.resolve({ ok: false, reason: 'EROFS', filePath: '/media/usb/' + payload.defaultName }); };
  disk.menu('export-docx');
  await wait(80);
  assert.equal(alertBox(ctx).querySelector('.wo-file-alert-words').textContent,
    'Couldn\'t export quarterly-report.docx: it can\'t be written to there. Your draft is still safe in Write_On.');
  assert.doesNotMatch(toasts(ctx), /Exported/);
  assert.match(status(ctx), /^Saved to report\.md/, 'an export is not the draft\'s file: the status is unchanged');

  ctx.doc.getElementById('settingsBackupBtn').click();
  await wait(80);
  assert.match(alertBox(ctx).textContent, /Couldn't export write-on-drafts-.*\.zip/);
  assert.doesNotMatch(toasts(ctx), /Backed up/);
  await appDom.closeApp(ctx.dom);
});

test('a bridge that throws (an older main, or a fault nobody named) is still said, never an unhandled rejection', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  var unhandled = [];
  ctx.win.addEventListener('unhandledrejection', function (ev) { unhandled.push(ev); });
  disk.fail = function () { return Promise.reject(new Error('Error invoking remote method \'writeon:saveFile\': ENOENT')); };
  disk.menu('save-md');
  await wait(60);
  assert.equal(alertBox(ctx).querySelector('.wo-file-alert-words').textContent,
    'Couldn\'t save report.md: the system refused. Your draft is still safe in Write_On.');
  assert.equal(status(ctx), 'Saved on this device · report.md not written');
  disk.menu('open-md');
  await wait(60);
  assert.match(alertBox(ctx).textContent, /Couldn't open the file: the system refused\./);
  disk.menu('export-clean-md');
  await wait(60);
  assert.match(alertBox(ctx).textContent, /Couldn't export quarterly-report\.clean\.md/);
  assert.deepEqual(unhandled, []);
  await appDom.closeApp(ctx.dom);
});

test('cancelling a dialog says nothing and changes nothing', async function () {
  var disk = {};
  var ctx = open(disk);
  await appDom.settle(ctx);
  disk.menu('save-md');
  await wait(60);
  assert.equal(alertShown(ctx), false);
  assert.equal(ctx.App.getDoc().filePath, null);
  assert.doesNotMatch(status(ctx), /not written|not updated/);
  disk.menu('open-md');
  await wait(60);
  assert.equal(alertShown(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('Save sends the draft\'s own path, so main can open the dialog on it after a restart (EL-04)', async function () {
  var storageCtx = await openReport({});
  await wait(260);
  var stored = storageCtx.win.localStorage.getItem(appDom.KEYS.docs);
  await appDom.closeApp(storageCtx.dom);
  var storage = {};
  storage[appDom.KEYS.docs] = stored;
  var disk = {};
  var ctx = open(disk, { storage: storage });
  await appDom.settle(ctx);
  disk.menu('save-md');
  await wait(60);
  assert.equal(disk.saves[0].filePath, REPORT);
  assert.equal(disk.saves[0].defaultName, 'quarterly-report.md');
  await appDom.closeApp(ctx.dom);
});

test('in a browser there is no file to be behind: the status and the title are as they were', async function () {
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
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — Write_On');
  assert.equal(ctx.App.getDoc().meta.fileMark, undefined, 'nothing new is stored where there is no file');
  await appDom.closeApp(ctx.dom);
});
