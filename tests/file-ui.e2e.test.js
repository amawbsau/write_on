'use strict';

// The truth about the file, in jsdom (stream #259, slice D2: EL-02, EL-03; ADR 0043's amendment).
// The desktop bridge is stood in for by a small disk: a draft opened from report.md says "Saved to
// report.md" only while the file holds its words; after an edit the status says the file is not
// updated and the window title carries the mark; a file that can't be opened, saved or exported
// is said in an alert, and the status says it was not written.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var FileStatus = require('../src/file-status.js');

var REPORT = '/home/ann/report.md';
var ON_DISK = '# Quarterly report\n\nAs it is on disk.\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

/** The app with a bridge over `disk` ({ files, opens, saves, exports, fail }). */
function open(disk, options) {
  disk.files = disk.files || {};
  disk.saves = [];
  disk.exports = [];
  disk.known = {}; // the paths main read or wrote this session (ADR 0057)
  disk.shown = [];
  disk.loads = 0;
  var ctx = appDom.open(Object.assign({
    width: 1400,
    beforeParse: function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { disk.menu = cb; },
        openFile: function () {
          if (disk.fail) return disk.fail('open');
          if (disk.opens) disk.known[disk.opens] = true;
          return Promise.resolve(disk.opens ? { ok: true, canceled: false, filePath: disk.opens, content: disk.files[disk.opens] } : { canceled: true });
        },
        saveFile: function (payload) {
          disk.saves.push(payload);
          if (disk.fail) return disk.fail('save', payload);
          var target = payload.filePath || disk.chosen;
          if (!target) return Promise.resolve({ canceled: true });
          disk.files[target] = payload.content;
          disk.known[target] = true;
          return Promise.resolve({ ok: true, canceled: false, filePath: target, saved: true });
        },
        exportFile: function (payload) {
          disk.exports.push(payload);
          if (disk.fail) return disk.fail('export', payload);
          return Promise.resolve({ ok: true, canceled: false, filePath: '/home/ann/' + payload.defaultName, exported: true });
        }
      };
      if (disk.olderMain) return;
      // ADR 0057: the page says which file is shown; main shows it in its folder and says when it changed.
      Object.assign(win.electronAPI, {
        activeFile: function (filePath) {
          disk.active = disk.known[filePath] ? filePath : null;
          return Promise.resolve({ known: Boolean(disk.active) });
        },
        showInFolder: function () {
          disk.shown.push({ args: arguments.length, file: disk.active });
          return Promise.resolve(Boolean(disk.active));
        },
        loadChangedFile: function () {
          disk.loads += 1;
          if (disk.fail) return disk.fail('load');
          var changed = disk.changedFile;
          disk.changedFile = null;
          return Promise.resolve(changed ? { ok: true, canceled: false, filePath: changed, content: disk.files[changed] } : { canceled: true });
        },
        onFileChanged: function (cb) { disk.fileChanged = cb; }
      });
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
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');

  typeMore(ctx, ' Twelve more words.');
  await wait(260);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated');
  assert.equal(ctx.doc.title, '● Quarterly report — drafti.ng', 'the usual mark for unsaved changes');
  assert.equal(disk.files[REPORT], ON_DISK, 'the file is as it was: the status is true');

  // Typing on resets the title's words; the mark stays.
  typeMore(ctx, ' And more.');
  assert.equal(ctx.doc.title.indexOf('● '), 0);
  await wait(260);

  disk.menu('save-md');
  await wait(60);
  assert.match(disk.files[REPORT], /Twelve more words\. And more\./);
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
  assert.equal(again.doc.title, 'Quarterly report — drafti.ng');
  await appDom.closeApp(again.dom);

  storage[appDom.KEYS.docs] = behind;
  var late = open({}, { storage: storage });
  await appDom.settle(late);
  saveAgain(late);
  await wait(260);
  assert.equal(status(late), 'Saved on this device · report.md not updated');
  assert.equal(late.doc.title, '● Quarterly report — drafti.ng');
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

test('a draft with one card, saved by an app before the card had its marker, still says it is in its file (ADR 0074)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  ctx.App.getDoc().overflow = [{ id: 'ov-one', text: 'Cut.\n\nStill the same card.', createdAt: 1 }];
  disk.menu('save-md');
  await wait(260);
  assert.match(disk.files[REPORT], /<!-- overflow -->\n\n<!-- card -->\n\nCut\.\n\nStill the same card\.\n$/);
  var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs));
  await appDom.closeApp(ctx.dom);

  // What an older app stored for these words: the mark of its text, which had no marker.
  stored.docs[0].meta.fileMark = FileStatus.fingerprint(disk.files[REPORT].replace('<!-- card -->\n\n', ''));
  var storage = {};
  storage[appDom.KEYS.docs] = JSON.stringify(stored);
  var again = open({}, { storage: storage });
  await appDom.settle(again);
  saveAgain(again);
  await wait(260);
  assert.match(status(again), /^Saved to report\.md/);
  assert.equal(again.doc.title, 'Quarterly report — drafti.ng');
  await appDom.closeApp(again.dom);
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
    'Couldn\'t save report.md: it can\'t be written to there. Your draft is still safe in drafti.ng.');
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
    'Couldn\'t export quarterly-report.docx: it can\'t be written to there. Your draft is still safe in drafti.ng.');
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
    'Couldn\'t save report.md: the system refused. Your draft is still safe in drafti.ng.');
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
  assert.doesNotMatch(ctx.doc.getElementById('saveStatusTip').textContent, /report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  assert.equal(ctx.App.getDoc().meta.fileMark, undefined, 'nothing new is stored where there is no file');
  await appDom.closeApp(ctx.dom);
});

// Slice D4 (ADR 0057): where the file is (EE-02), and a file that changed outside drafti.ng (EE-03).

function tip(ctx) { return ctx.doc.getElementById('saveStatusTip'); }
function tipButton(ctx) { return tip(ctx).querySelector('button.wo-save-tip-action'); }
function alertButtons(ctx) {
  return Array.prototype.map.call(alertBox(ctx).querySelectorAll('button'), function (b) { return b.textContent; });
}
function pressAlert(ctx, label) {
  Array.prototype.filter.call(alertBox(ctx).querySelectorAll('button'), function (b) { return b.textContent === label; })[0].click();
}
/** The file changes outside drafti.ng and main says so, as it does when the window regains focus. */
function changeOutside(disk, text) {
  disk.files[REPORT] = text;
  disk.changedFile = REPORT;
  disk.fileChanged({ filePath: REPORT });
}

test('the status\'s popout says where the draft\'s file is, with Show in folder, which names no path to main (EE-02)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  assert.equal(tip(ctx).querySelector('.wo-save-tip-path').textContent, REPORT, 'the full path: two files can share a name');
  assert.ok(tip(ctx).querySelector('.wo-save-tip-foot'), 'the logo\'s line is still at the foot');
  assert.equal(tip(ctx).lastElementChild.className, 'wo-save-tip-foot');
  var btn = tipButton(ctx);
  assert.equal(btn.textContent, 'Show in folder');
  assert.equal(tip(ctx).classList.contains('has-action'), true, 'the popout takes a click and Tab');
  btn.click();
  await wait(20);
  assert.deepEqual(disk.shown, [{ args: 0, file: REPORT }], 'main shows the active file: the page handed it no path');
  await appDom.closeApp(ctx.dom);
});

test('Show in folder is reached by Tab from the nib and keeps the focus while the popout is drawn again at each save', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var nib = ctx.doc.getElementById('saveNib');
  nib.focus();
  nib.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  assert.equal(nib.parentNode.classList.contains('is-open'), true, 'held open as the focus crosses');
  tipButton(ctx).focus();
  saveAgain(ctx);
  await wait(260);
  assert.equal(ctx.doc.activeElement, tipButton(ctx), 'a new button, and the focus is on it');
  assert.equal(nib.parentNode.classList.contains('is-open'), true);
  tipButton(ctx).blur();
  await wait(20);
  assert.equal(nib.parentNode.classList.contains('is-open'), false, 'leaving the button lets the popout go');
  saveAgain(ctx);
  await wait(260);
  assert.notEqual(ctx.doc.activeElement, tipButton(ctx), 'and a redraw does not take the focus back');
  await appDom.closeApp(ctx.dom);
});

test('a file main has not read or written this session is named with no button; once saved it has one (EE-02)', async function () {
  var disk = {};
  var first = await openReport(disk);
  await wait(260);
  var stored = first.win.localStorage.getItem(appDom.KEYS.docs);
  await appDom.closeApp(first.dom);

  var storage = {};
  storage[appDom.KEYS.docs] = stored;
  var next = { files: {} };
  var ctx = open(next, { storage: storage });
  await appDom.settle(ctx);
  saveAgain(ctx);
  await wait(260);
  assert.equal(tip(ctx).querySelector('.wo-save-tip-path').textContent, REPORT, 'the path is the draft\'s own: it is said');
  assert.equal(tipButton(ctx), null, 'main was not given this file this session, so it offers nothing');
  assert.equal(tip(ctx).classList.contains('has-action'), false);

  next.menu('save-md');
  await wait(80);
  assert.equal(tipButton(ctx).textContent, 'Show in folder', 'Save\'s dialog gave main the file');
  await appDom.closeApp(ctx.dom);
});

test('a draft with no file, an older main and a browser show no path (EE-02)', async function () {
  var disk = {};
  var ctx = open(disk);
  await appDom.settle(ctx);
  saveAgain(ctx);
  await wait(260);
  assert.equal(tip(ctx).querySelector('.wo-save-tip-path'), null);
  assert.equal(tipButton(ctx), null);
  await appDom.closeApp(ctx.dom);

  var older = await openReport({ olderMain: true });
  await wait(260);
  assert.equal(tip(older).querySelector('.wo-save-tip-path').textContent, REPORT);
  assert.equal(tipButton(older), null, 'a main that can\'t show it is not asked to');

  var storage = {};
  storage[appDom.KEYS.docs] = older.win.localStorage.getItem(appDom.KEYS.docs);
  await appDom.closeApp(older.dom);
  var browser = appDom.open({ width: 1400, storage: storage });
  await appDom.settle(browser);
  browser.doc.getElementById('docTitleInput').dispatchEvent(new browser.win.Event('input', { bubbles: true }));
  await wait(260);
  assert.equal(browser.App.getDoc().filePath, REPORT);
  assert.equal(tip(browser).querySelector('.wo-save-tip-path'), null, 'a browser writes no file of its own');
  await appDom.closeApp(browser.dom);
});

test('a file changed outside drafti.ng is said, with Load and Keep mine; Keep mine leaves the draft and the status says the file is behind (EE-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  assert.match(status(ctx), /^Saved to report\.md/);
  var before = ctx.App.getState().docs.length;

  changeOutside(disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await wait(260);
  assert.equal(alertShown(ctx), true);
  assert.equal(alertBox(ctx).getAttribute('role'), 'alert');
  assert.equal(alertBox(ctx).classList.contains('is-notice'), true, 'a notice, not a failure');
  assert.equal(alertBox(ctx).querySelector('.wo-file-alert-words').textContent,
    'report.md changed outside drafti.ng. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
  assert.deepEqual(alertButtons(ctx), ['Load', 'Keep mine']);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated', 'the file no longer holds this draft\'s words');
  assert.equal(ctx.doc.title, '● Quarterly report — drafti.ng');
  assert.equal(disk.loads, 0, 'the file\'s new words are not asked for until Load');

  alertBox(ctx).querySelector('button:last-of-type').focus();
  pressAlert(ctx, 'Keep mine');
  await wait(60);
  assert.equal(alertShown(ctx), false);
  assert.equal(disk.loads, 0);
  assert.equal(ctx.App.getState().docs.length, before);
  assert.match(ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').textContent, /As it is on disk\./);
  assert.ok(ctx.doc.activeElement.closest('.wo-editable'), 'the keys are back in the page');

  // Mine goes over it with Save, and the two are in step again.
  disk.menu('save-md');
  await wait(80);
  assert.match(disk.files[REPORT], /As it is on disk\./);
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('Load opens what the file holds now as a new draft, and the draft that was there stays in the library (EE-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  typeMore(ctx, ' Mine, not yet in the file.');
  await wait(260);
  var mine = ctx.App.getDoc().id;
  var before = ctx.App.getState().docs.length;

  changeOutside(disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await wait(60);
  assert.match(alertBox(ctx).querySelector('.wo-file-alert-words').textContent,
    /^report\.md changed outside drafti.ng, and this draft has changes it doesn't hold\. Load opens/);
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(disk.loads, 1);
  assert.equal(alertShown(ctx), false);
  var state = ctx.App.getState();
  assert.equal(state.docs.length, before + 1);
  assert.notEqual(ctx.App.getDoc().id, mine);
  assert.equal(ctx.App.getDoc().filePath, REPORT);
  assert.match(ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').textContent, /Rewritten in another editor\./);
  assert.match(status(ctx), /^Saved to report\.md/, 'the new draft is what the file holds');
  var kept = state.docs.filter(function (d) { return d.id === mine; })[0];
  assert.match(JSON.stringify(kept.blocks), /Mine, not yet in the file\./, 'nothing of mine is lost');
  await appDom.closeApp(ctx.dom);
});

test('a Load that can\'t read the file says so; a change to a file no draft is kept in is passed over (EE-03)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  disk.fileChanged({ filePath: '/home/ann/another.md' });
  disk.fileChanged(null);
  await wait(60);
  assert.equal(alertShown(ctx), false);

  changeOutside(disk, 'x');
  await wait(60);
  disk.fail = function () { return Promise.resolve({ ok: false, reason: 'ENOENT', filePath: REPORT }); };
  var before = ctx.App.getState().docs.length;
  pressAlert(ctx, 'Load');
  await wait(60);
  assert.equal(alertBox(ctx).querySelector('.wo-file-alert-words').textContent, 'Couldn\'t open report.md: it is no longer there.');
  assert.equal(alertBox(ctx).classList.contains('is-notice'), false);
  assert.equal(ctx.App.getState().docs.length, before);
  await appDom.closeApp(ctx.dom);
});

// D5 (ADR 0058): Load replaces the draft in place when it had no changes of its own, which settles
// D4's open question; and a file opened again goes to the draft that has it (EL-05).
function paragraph(ctx) { return ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').textContent; }
function draftsOf(ctx, file) { return ctx.App.getState().docs.filter(function (d) { return d.filePath === file; }); }
function alertWords(ctx) { return alertBox(ctx).querySelector('.wo-file-alert-words').textContent; }

test('Load, when the draft had no changes of its own, brings that draft up to date in place: one draft of the file, and what the file does not hold is kept (EE-03, D4\'s question)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc().id;
  ctx.App.getDoc().meta.wordBudget = 900; // kept with the draft, not in the file
  var before = ctx.App.getState().docs.length;

  changeOutside(disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await wait(60);
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(disk.loads, 1);
  assert.equal(ctx.App.getState().docs.length, before, 'no second draft of the same file');
  assert.equal(ctx.App.getDoc().id, mine, 'the same draft');
  assert.equal(ctx.App.getState().docs.indexOf(ctx.App.getDoc()), 0, 'where it was in the library');
  assert.match(paragraph(ctx), /Rewritten in another editor\./);
  assert.equal(ctx.App.getDoc().meta.wordBudget, 900);
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  assert.equal(alertShown(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('words typed after the notice are changes of the draft\'s own: Load then opens a new draft and loses none of them', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc().id;
  var before = ctx.App.getState().docs.length;
  changeOutside(disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await wait(60);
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

test('opening a file that is already a draft goes to that draft: no second draft, and it says so (EL-05)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc().id;
  ctx.doc.getElementById('newDraftBtn').click();
  await wait(260);
  assert.notEqual(ctx.App.getDoc().id, mine);
  var before = ctx.App.getState().docs.length;

  disk.menu('open-md');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before, 'no second draft');
  assert.equal(draftsOf(ctx, REPORT).length, 1);
  assert.equal(ctx.App.getDoc().id, mine, 'the draft that has the file is shown');
  assert.match(paragraph(ctx), /As it is on disk\./);
  assert.equal(alertShown(ctx), false, 'the same words: nothing to ask');
  assert.match(toasts(ctx), /report\.md is already open/);
  assert.match(status(ctx), /^Saved to report\.md/);

  // Opened again while it is the draft shown: still one.
  disk.menu('open-md');
  await wait(260);
  assert.equal(draftsOf(ctx, REPORT).length, 1);
  assert.equal(ctx.App.getDoc().id, mine);
  await appDom.closeApp(ctx.dom);
});

test('a file and its draft as 1.0.0 left them, with ## alone or a quotation\'s line break in a take, are the same words still (ADR 0074)', async function () {
  var left = [
    [{ type: 'p', variants: ['##'] }, '##'],
    [{ type: 'p', variants: ['##'] }, '## '], // an emptied heading, opened by 1.0.0
    [{ type: 'p', variants: ['-', 'two'] }, ':::alt\n- \n---\n- two\n:::'],
    [{ type: 'quote', variants: ['one\\\n> two', 'three'] }, ':::alt\n> one\\\n> two\n---\n> three\n:::']
  ];
  for (var i = 0; i < left.length; i += 1) {
    var made = await openReport({});
    await wait(260);
    var stored = JSON.parse(made.win.localStorage.getItem(appDom.KEYS.docs));
    await appDom.closeApp(made.dom);
    var doc = stored.docs.filter(function (d) { return d.filePath === REPORT; })[0];
    doc.blocks.push(Object.assign({ id: 'blk-old', ghosted: false, activeVariant: 0 }, left[i][0]));
    var storage = {};
    storage[appDom.KEYS.docs] = JSON.stringify(stored);
    var disk = { files: {}, opens: REPORT };
    disk.files[REPORT] = ON_DISK + '\n' + left[i][1] + '\n';
    var ctx = open(disk, { storage: storage });
    await appDom.settle(ctx);
    disk.menu('open-md');
    await wait(260);
    assert.equal(alertShown(ctx), false, left[i][1] + ': nothing to ask');
    assert.match(toasts(ctx), /report\.md is already open/);
    assert.equal(draftsOf(ctx, REPORT).length, 1);
    assert.equal(ctx.App.getDoc().blocks.slice(-1)[0].variants[0], left[i][0].variants[0], 'and the draft is as it was');
    await appDom.closeApp(ctx.dom);
  }
});

test('opened again after the file changed on disk, the draft is shown and asked about; Load brings it up to date in place (EL-05)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc().id;
  disk.files[REPORT] = '# Quarterly report\n\nRewritten in another editor.\n';

  disk.menu('open-md');
  await wait(260);
  assert.equal(draftsOf(ctx, REPORT).length, 1);
  assert.match(paragraph(ctx), /As it is on disk\./, 'the draft is as it was until the writer chooses');
  assert.equal(alertShown(ctx), true);
  assert.equal(alertBox(ctx).classList.contains('is-notice'), true);
  assert.equal(alertWords(ctx), 'report.md is already this draft, and it has changed on disk since. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
  assert.deepEqual(alertButtons(ctx), ['Load', 'Keep mine']);
  assert.equal(status(ctx), 'Saved on this device · report.md not updated');

  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(disk.loads, 0, 'the words came with the open: nothing is read again');
  assert.equal(draftsOf(ctx, REPORT).length, 1);
  assert.equal(ctx.App.getDoc().id, mine);
  assert.match(paragraph(ctx), /Rewritten in another editor\./);
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('opened again with changes of the draft\'s own, Keep mine leaves one draft and Load opens the file beside it (EL-05)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  typeMore(ctx, ' Mine, not yet in the file.');
  await wait(260);
  var mine = ctx.App.getDoc().id;
  var before = ctx.App.getState().docs.length;

  disk.menu('open-md');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before);
  assert.equal(alertWords(ctx), 'report.md is already this draft, and the draft has changes the file doesn\'t hold. Load opens the file as a new draft; this draft stays in your library.');
  pressAlert(ctx, 'Keep mine');
  await wait(60);
  assert.equal(alertShown(ctx), false);
  assert.equal(ctx.App.getState().docs.length, before);
  assert.match(paragraph(ctx), /Mine, not yet in the file\./);

  disk.menu('open-md');
  await wait(260);
  pressAlert(ctx, 'Load');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before + 1);
  assert.notEqual(ctx.App.getDoc().id, mine);
  assert.match(paragraph(ctx), /^As it is on disk\.$/);
  var kept = ctx.App.getState().docs.filter(function (d) { return d.id === mine; })[0];
  assert.match(JSON.stringify(kept.blocks), /Mine, not yet in the file\./);
  await appDom.closeApp(ctx.dom);
});

test('a file whose only draft is in Recently deleted opens as a new draft (EL-05)', async function () {
  var disk = {};
  var ctx = await openReport(disk);
  await wait(260);
  var mine = ctx.App.getDoc();
  ctx.win.WriteOnDraftLists.markDeleted(mine, Date.now());
  var before = ctx.App.getState().docs.length;
  disk.menu('open-md');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before + 1);
  assert.notEqual(ctx.App.getDoc().id, mine.id);
  assert.equal(alertShown(ctx), false);
  await appDom.closeApp(ctx.dom);
});

test('after a restart, opening the draft\'s file again goes to the draft, and main then knows the file: Show in folder is offered (EL-05, EE-02)', async function () {
  var disk = {};
  var first = await openReport(disk);
  await wait(260);
  var stored = first.win.localStorage.getItem(appDom.KEYS.docs);
  await appDom.closeApp(first.dom);

  var storage = {};
  storage[appDom.KEYS.docs] = stored;
  var next = { files: {} };
  var ctx = open(next, { storage: storage });
  next.files[REPORT] = ON_DISK;
  next.opens = REPORT;
  await appDom.settle(ctx);
  saveAgain(ctx);
  await wait(260);
  assert.equal(tipButton(ctx), null);
  var before = ctx.App.getState().docs.length;

  next.menu('open-md');
  await wait(260);
  assert.equal(ctx.App.getState().docs.length, before, 'no second draft');
  assert.equal(tipButton(ctx).textContent, 'Show in folder', 'main read the file for the open');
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

async function saveFile(ctx, disk) {
  disk.menu('save-md');
  await wait(80);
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
  await saveFile(ctx, disk);
  await step(ctx, 'performUndo');
  says(ctx, BEHIND, 'the file has the ghosted text');
  assert.notEqual(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), disk.files[REPORT]);
  await step(ctx, 'performRedo');
  says(ctx, IN_STEP, 'back to what the file holds');
  await step(ctx, 'performUndo');
  await saveFile(ctx, disk);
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
  await saveFile(ctx, disk);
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
  disk.chosen = '/home/ann/second.md';
  await ctx.App.saveWorkingMarkdown(true);
  await step(ctx, 'performUndo');
  assert.equal(ctx.App.getDoc().filePath, '/home/ann/second.md');
  assert.equal(status(ctx), 'Saved on this device · second.md not updated');
  disk.menu('save-md');
  await wait(80);
  assert.equal(disk.saves[disk.saves.length - 1].filePath, '/home/ann/second.md');
  assert.equal(disk.files[REPORT], ON_DISK);
  await appDom.closeApp(ctx.dom);
});

test('a file changed outside stays changed through Undo and Redo, and Load reaches the draft put back', async function () {
  var disk = {};
  var ctx = await ghosted(disk);
  await saveFile(ctx, disk);
  await step(ctx, 'performUndo');
  await step(ctx, 'performRedo');
  var id = ctx.App.getDoc().id;
  var count = ctx.App.getState().docs.length;
  changeOutside(disk, '# Quarterly report\n\nRewritten in another editor.\n');
  await wait(60);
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
  var write = ctx.win.electronAPI.saveFile;
  var letGo;
  ctx.win.electronAPI.saveFile = function (payload) {
    return new Promise(function (resolve) { letGo = resolve; }).then(function () { return write(payload); });
  };
  disk.menu('save-md');
  await wait(20);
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
