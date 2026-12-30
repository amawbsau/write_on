'use strict';

// Save back to the same file in a browser that can write one (stream #259, slice K5: EN-02; ADR
// 0078), in jsdom over a small disk of handles (tests/helpers/disk-file.js). The real browser's
// handles are in browser-save.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var disk = require('./helpers/disk-file.js');

var ON_DISK = '# Quarterly report\n\nAs it is on disk.\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

/** The app in a browser whose pickers give `pick.file`'s handle, or throw the error `pick.error` names. */
async function open(pick, options) {
  function answer() { return pick.error ? Promise.reject(disk.named(pick.error)) : Promise.resolve(pick.file.handle()); }
  pick.downloads = [];
  var ctx = appDom.open(Object.assign({
    width: 1400,
    beforeParse: function (win) {
      win.showOpenFilePicker = function () { return answer().then(function (h) { return [h]; }); };
      win.showSaveFilePicker = function (o) { pick.suggested = o.suggestedName; return answer(); };
      win.URL.createObjectURL = function () { return 'blob:1'; };
      win.URL.revokeObjectURL = function () {};
      win.HTMLAnchorElement.prototype.click = function () { pick.downloads.push(this.download); };
    }
  }, options));
  await appDom.settle(ctx);
  return ctx;
}

async function press(ctx, id) {
  ctx.doc.getElementById(id).click();
  await wait(60);
}

async function opened(pick, options) {
  pick.file = pick.file || disk.fileOf('report.md', ON_DISK);
  var ctx = await open(pick, options);
  await press(ctx, 'menuOpenMd');
  return ctx;
}

async function type(ctx, text) {
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  p.textContent = p.textContent + text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await wait(260);
}

function status(ctx) { return ctx.doc.getElementById('saveStatus').textContent; }
function alertBox(ctx) { return ctx.doc.getElementById('fileAlert'); }
function alertShown(ctx) { return !alertBox(ctx).classList.contains('wo-hidden'); }
async function choose(ctx, label) {
  Array.from(alertBox(ctx).querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0].click();
  await wait(60);
}
async function comeBack(ctx) {
  ctx.win.dispatchEvent(new ctx.win.Event('focus'));
  await wait(60);
}

test('opened with the picker, a draft says when its file is behind, and Save writes back to it', async function () {
  var pick = {};
  var ctx = await opened(pick);
  assert.equal(ctx.App.getDoc().title, 'Quarterly report');
  assert.match(status(ctx), /^Saved to report\.md/);
  await type(ctx, ' More.');
  assert.match(status(ctx), /report\.md not updated/);
  assert.match(ctx.doc.title, /^● /);
  await press(ctx, 'menuSaveMd');
  assert.equal(pick.file.text, '# Quarterly report\n\nAs it is on disk. More.\n');
  assert.match(status(ctx), /^Saved to report\.md/);
  assert.equal(ctx.doc.title, 'Quarterly report — drafti.ng');
  assert.deepEqual(pick.downloads, [], 'nothing is downloaded');
  assert.equal(ctx.App.getDoc().meta.fileMark, undefined, 'nothing new is stored');
  await appDom.closeApp(ctx.dom);
});

test('a refused write is said, nothing is claimed, and Save as… keeps the draft in another file', async function () {
  var pick = {};
  var ctx = await opened(pick);
  await type(ctx, ' More.');
  pick.file.fail.permission = 'denied';
  await press(ctx, 'menuSaveMd');
  assert.equal(alertBox(ctx).getAttribute('role'), 'alert');
  assert.match(alertBox(ctx).textContent, /^Couldn't save report\.md: the browser wasn't given leave to write to it\. Your draft is still safe/);
  assert.match(status(ctx), /report\.md not written/);
  assert.equal(pick.file.text, ON_DISK);
  var first = pick.file;
  pick.file = disk.fileOf('copy.md', '');
  await choose(ctx, 'Save as…');
  assert.equal(pick.suggested, 'quarterly-report.md');
  assert.match(pick.file.text, /More\./);
  assert.match(status(ctx), /^Saved to copy\.md/);
  assert.equal(alertShown(ctx), false);
  await type(ctx, ' Again.');
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /Again\./);
  assert.equal(first.text, ON_DISK);
  await appDom.closeApp(ctx.dom);
});

test('a file changed meanwhile is not written over by Save: the writer is asked, Load opens it beside, Keep mine lets the next Save write', async function () {
  var pick = {};
  var ctx = await opened(pick);
  await type(ctx, ' Mine.');
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  await press(ctx, 'menuSaveMd');
  assert.equal(pick.file.text, '# Quarterly report\n\nTheirs.\n');
  assert.match(alertBox(ctx).textContent, /^report\.md changed outside drafti.ng, and this draft has changes/);
  var before = ctx.App.getState().docs.length;
  await choose(ctx, 'Load');
  assert.equal(ctx.App.getState().docs.length, before + 1);
  assert.match(ctx.doc.querySelector('#pageView').textContent, /Theirs\./);
  assert.match(status(ctx), /^Saved to report\.md/);

  await type(ctx, ' Mine too.');
  pick.file.outside('# Quarterly report\n\nTheirs again.\n');
  await comeBack(ctx);
  assert.equal(alertShown(ctx), true, 'noticed on coming back');
  await press(ctx, 'menuSaveMd');
  await press(ctx, 'menuSaveMd');
  assert.doesNotMatch(pick.file.text, /Mine too/, 'Save writes nothing while the question stands');
  assert.equal(alertShown(ctx), true);
  assert.match(status(ctx), /report\.md not updated/);
  await choose(ctx, 'Keep mine');
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /Mine too\./);
  await appDom.closeApp(ctx.dom);
});

test('a draft with no changes of its own is brought up to date in place; an unchanged file says nothing', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var id = ctx.App.getDoc().id;
  await comeBack(ctx);
  assert.equal(alertShown(ctx), false);
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  await comeBack(ctx);
  await choose(ctx, 'Load');
  assert.equal(ctx.App.getDoc().id, id);
  assert.match(ctx.doc.querySelector('#pageView').textContent, /Theirs\./);
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('the same file opened again is the draft it is; another of the same name is a draft of its own', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var n = ctx.App.getState().docs.length;
  await press(ctx, 'menuOpenMd');
  assert.equal(ctx.App.getState().docs.length, n);
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /report\.md is already open/);
  pick.file = disk.fileOf('report.md', '# Another\n\nElsewhere.\n');
  await press(ctx, 'menuOpenMd');
  assert.equal(ctx.App.getState().docs.length, n + 1);
  assert.equal(ctx.App.getDoc().title, 'Another');
  await comeBack(ctx);
  await appDom.closeApp(ctx.dom);
});

test('opened again after both moved on, Keep mine is asked once, and the next Save writes', async function () {
  var pick = {};
  var ctx = await opened(pick);
  await type(ctx, ' Mine.');
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  await press(ctx, 'menuOpenMd');
  assert.match(alertBox(ctx).textContent, /^report\.md is already this draft, and the draft has changes/);
  await choose(ctx, 'Keep mine');
  await press(ctx, 'menuSaveMd');
  assert.equal(alertShown(ctx), false);
  assert.match(pick.file.text, /Mine\./);
  await appDom.closeApp(ctx.dom);
});

test('opened again when only the file moved on, Load brings the draft up to date in place', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var id = ctx.App.getDoc().id;
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  await press(ctx, 'menuOpenMd');
  await choose(ctx, 'Load');
  assert.equal(ctx.App.getDoc().id, id);
  assert.match(ctx.doc.querySelector('#pageView').textContent, /Theirs\./);
  await appDom.closeApp(ctx.dom);
});

test('a draft of no file downloads as before; Save as… asks where; a picker closed changes nothing', async function () {
  var pick = { file: disk.fileOf('new.md', '') };
  var ctx = await open(pick);
  await comeBack(ctx);
  await press(ctx, 'menuSaveMd');
  assert.equal(pick.downloads.length, 1);
  pick.error = 'AbortError';
  var n = ctx.App.getState().docs.length;
  await press(ctx, 'menuOpenMd');
  await press(ctx, 'menuSaveMdAs');
  assert.equal(ctx.App.getState().docs.length, n);
  assert.equal(alertShown(ctx), false);
  pick.error = '';
  await press(ctx, 'menuSaveMdAs');
  assert.match(status(ctx), /^Saved to new\.md/);
  assert.equal(pick.downloads.length, 1);
  await appDom.closeApp(ctx.dom);
});

test('Save pressed twice on a changed file, no changes of the draft\'s own: Load still brings it up to date in place', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var id = ctx.App.getDoc().id;
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  ctx.doc.getElementById('menuSaveMd').click();
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /Theirs/);
  await choose(ctx, 'Load');
  assert.equal(ctx.App.getDoc().id, id);
  assert.match(status(ctx), /^Saved to report\.md/);
  await appDom.closeApp(ctx.dom);
});

test('after Load beside, the first draft\'s Save asks before it writes over the file', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var id = ctx.App.getDoc().id;
  await type(ctx, ' Mine.');
  pick.file.outside('# Quarterly report\n\nTheirs.\n');
  await comeBack(ctx);
  await choose(ctx, 'Load');
  assert.notEqual(ctx.App.getDoc().id, id);
  ctx.App.switchDraft(id);
  await press(ctx, 'menuSaveMd');
  assert.equal(pick.file.text, '# Quarterly report\n\nTheirs.\n');
  assert.match(alertBox(ctx).textContent, /report\.md changed outside drafti.ng/);
  await choose(ctx, 'Keep mine');
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /Mine\./, 'the writer has now chosen');
  await appDom.closeApp(ctx.dom);
});

test('a held file that came back reviewed is not written over from the draft it was, after Load either', async function () {
  var pick = {};
  var ctx = await opened(pick);
  var id = ctx.App.getDoc().id;
  var reviewed = '# Quarterly report\n\nAs it is {++now ++}on disk.\n';
  pick.file.outside(reviewed);
  await comeBack(ctx);
  await choose(ctx, 'Load');
  assert.notEqual(ctx.App.getDoc().id, id);
  ctx.App.switchDraft(id);
  await type(ctx, ' Mine.');
  await press(ctx, 'menuSaveMd');
  assert.equal(pick.file.text, reviewed);
  assert.match(alertBox(ctx).textContent, /report\.md changed outside drafti.ng/);
  await choose(ctx, 'Keep mine');
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /Mine\./, 'the writer has now chosen');
  await appDom.closeApp(ctx.dom);
});

test('Save as… where the browser won\'t show its picker downloads, and says so', async function () {
  var pick = { file: disk.fileOf('a.md', ''), error: 'SecurityError' };
  var ctx = await open(pick);
  await press(ctx, 'menuSaveMdAs');
  assert.equal(pick.downloads.length, 1);
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Downloaded .*\.md: this browser can’t ask where to save here/);
  await appDom.closeApp(ctx.dom);
});

test('where the browser won\'t show its picker, the file field opens a file as before', async function () {
  var pick = { file: disk.fileOf('a.md', ''), error: 'SecurityError' };
  var ctx = await open(pick);
  var asked = 0;
  ctx.doc.getElementById('browserFileInput').click = function () { asked += 1; };
  await press(ctx, 'menuOpenMd');
  assert.equal(asked, 1);
  await appDom.closeApp(ctx.dom);
});

test('a .md that begins with a byte-order mark opens without it: a first list is a list, nothing is asked on coming back, and Save writes no mark', async function () {
  var pick = { file: disk.fileOf('list.md', '\ufeff- item\n- two\n\nAfter the list.\n') };
  var ctx = await opened(pick);
  assert.deepEqual(Array.from(ctx.App.getDoc().blocks, function (b) { return b.type + ' ' + b.variants[0]; }), ['ul item', 'ul two', 'p After the list.']);
  await comeBack(ctx);
  pick.file.at += 1; // touched, so read again: the same words
  await comeBack(ctx);
  assert.equal(alertShown(ctx), false);
  await type(ctx, ' more');
  await press(ctx, 'menuSaveMd');
  assert.match(pick.file.text, /^- item\n/, 'written without the mark, as every file drafti.ng writes');
  await comeBack(ctx);
  assert.equal(alertShown(ctx), false, 'its own save');
  await appDom.closeApp(ctx.dom);
});
