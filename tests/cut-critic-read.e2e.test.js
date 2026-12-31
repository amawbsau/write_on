'use strict';

// The cut, removal 15: nothing reads a reviewer's CriticMarkup back as takes, ghosts and notes. A .md
// with marks in it opens as any .md does, kept in its file, and pasted marks are pasted words. The
// export stays, in the plain form.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var MARKS = '# Report\n\nThe plan is {~~quick~>fast~~} and {~~a~>b~~}.\n\n{++added++} {--cut--} {>>note<<} {==highlight==}\n';
var WORDS = 'The plan is {~~quick~>fast~~} and {~~a~>b~~}.';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 40); }); }

async function open() {
  var ctx = appDom.open({ width: 1400 });
  await appDom.settle(ctx);
  return ctx;
}

async function openFile(ctx, text, name) {
  var input = ctx.doc.getElementById('browserFileInput');
  Object.defineProperty(input, 'files', { value: [new ctx.win.File([text], name || 'report.critic.md')], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await wait(100);
}

function editables(ctx) { return Array.from(ctx.doc.querySelectorAll('#pageView .wo-editable')); }
function variants(ctx) { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[0]; }); }

test('a .md with CriticMarkup in it opens as any .md: kept in its file, its marks as typed', async function () {
  var ctx = await open();
  await openFile(ctx, MARKS);
  var draft = ctx.App.getDoc();
  assert.equal(draft.filePath, 'report.critic.md');
  assert.deepEqual(variants(ctx), ['Report', WORDS, '{++added++} {--cut--} {>>note<<} {==highlight==}']);
  assert.deepEqual(editables(ctx).map(function (e) { return e.textContent; }), variants(ctx), 'every mark shows');
  assert.equal(ctx.doc.querySelectorAll('#pageView .wo-ghost, #pageView .wo-alt, #pageView .wo-note, #pageView s').length, 0);
  assert.ok(ctx.doc.getElementById('fileAlert').classList.contains('wo-hidden'), 'and no notice');

  await ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'file.save'; })[0]);
  await wait();
  assert.equal(ctx.App.getLastExport().data, ctx.Core.serializeWorkingMarkdown(draft));
  assert.ok(ctx.App.getLastExport().data.indexOf(MARKS) !== -1, 'the marks are saved as they were');
  await appDom.closeApp(ctx.dom);
});

test('typing in a paragraph with marks leaves them as they were', async function () {
  var ctx = await open();
  await openFile(ctx, MARKS);
  var editable = editables(ctx)[1];
  editable.appendChild(ctx.doc.createTextNode(' Now.'));
  editable.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await wait(300);
  assert.equal(variants(ctx)[1], WORDS + ' Now.');
  await appDom.closeApp(ctx.dom);
});

test('pasted marks are pasted words', async function () {
  var ctx = await open();
  await openFile(ctx, '# Report\n\nOne.\n', 'one.md');
  var editable = editables(ctx)[1];
  var r = ctx.doc.createRange();
  r.selectNodeContents(editable);
  r.collapse(false);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], files: [], getData: function (type) { return type === 'text/plain' ? ' ' + WORDS + ' {++new++}' : ''; } };
  editable.dispatchEvent(ev);
  await wait(100);
  assert.equal(variants(ctx)[1], 'One. ' + WORDS + ' {++new++}');
  await appDom.closeApp(ctx.dom);
});

test('nothing offers a reviewer’s marks, and the export is the plain form', async function () {
  var ctx = await open();
  assert.equal(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return /reviewer/i.test(c.label) || c.id === 'tools.reviewMarks'; }).length, 0);
  await openFile(ctx, 'It is {quick || >fast} and {~~very~~} cheap.\n', 'plain.md');
  await ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'export.critic'; })[0]);
  var go = ctx.doc.getElementById('preflightGoBtn');
  go.click();
  await wait(60);
  assert.equal(ctx.App.getLastExport().data, 'It is {~~quick~>fast~~} and {--very--} cheap.\n');
  await appDom.closeApp(ctx.dom);
});
