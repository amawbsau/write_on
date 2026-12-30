'use strict';

// Typing stays quick in a long draft (review of 23 December 2026, ED-03 A): a keystroke updates its
// own paragraph; the word count, the Lab's badge and the checks wait for a pause of about 300 ms,
// and anything that needs them sooner gets them at once. The pause itself is
// tests/typing-pause.test.js; the speed bound is tests/december-p2.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var PAUSE_MS = 300;

function openWith(markdown) {
  var ctx = appDom.open();
  var draft = ctx.Core.parseWorkingMarkdown(markdown, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return ctx;
}

function editable(ctx, index) {
  return ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[index];
}

function type(ctx, index, text) {
  var node = editable(ctx, index);
  node.textContent = text;
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function words(ctx) {
  return ctx.doc.getElementById('statActiveWords').textContent;
}

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

test('a keystroke updates its paragraph at once and the word count after a pause', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  assert.equal(words(ctx), '5');
  type(ctx, 1, 'The boats came home at dusk.');
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The boats came home at dusk.', 'the paragraph itself is current');
  assert.equal(words(ctx), '5', 'the count waits for the pause');
  await wait(PAUSE_MS + 80);
  assert.equal(words(ctx), '7');
  assert.equal(ctx.doc.getElementById('statsSummaryText').textContent.indexOf('7'), 0, 'the pill too');
  await appDom.closeApp(ctx.dom);
});

test('each keystroke puts the count off again', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  type(ctx, 1, 'The boats came home at');
  await wait(PAUSE_MS - 120);
  type(ctx, 1, 'The boats came home at dusk.');
  await wait(PAUSE_MS - 120);
  assert.equal(words(ctx), '5', 'still typing: no count yet');
  await wait(200);
  assert.equal(words(ctx), '7');
  await appDom.closeApp(ctx.dom);
});

test('the Lab opening, a view switch, an export and the Publish dialog count first', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  var needs = [
    function () { ctx.App.toggleLabDrawer(true); },
    function () { ctx.App.setViewMode('write'); },
    function () { ctx.App.exportCleanMarkdown(); },
    function () { ctx.App.openPublishModal(); } // it settles what was typed before it looks whether it may open
  ];
  needs.forEach(function (need, i) {
    type(ctx, 1, 'The boats came home ' + new Array(i + 2).join('late '));
    need();
    assert.equal(words(ctx), String(5 + i + 1), 'counted before step ' + i);
  });
  await appDom.closeApp(ctx.dom);
});

test('the Lab opened straight after typing lists what was just typed', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  var before = Number(ctx.doc.getElementById('labBadge').textContent);
  type(ctx, 1, 'In order to utilize the boats, it is very very important to note that that they came home.');
  assert.equal(Number(ctx.doc.getElementById('labBadge').textContent), before, 'the badge waits');
  ctx.doc.getElementById('labToggleBtn').click();
  assert.ok(Number(ctx.doc.getElementById('labBadge').textContent) > before, 'the click settles the badge');
  assert.match(ctx.doc.getElementById('labDrawer').textContent, /very very|in order to|utilize/i, 'and the Lab lists what was typed');
  await appDom.closeApp(ctx.dom);
});

test('a shortcut, Esc, a click and a right-click settle the count; plain keys do not', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  function key(init) {
    editable(ctx, 1).dispatchEvent(new ctx.win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)));
  }
  type(ctx, 1, 'The boats came home at dusk.');
  key({ key: 'a' });
  key({ key: 'ArrowLeft' });
  assert.equal(words(ctx), '5', 'typing and moving the caret leave the count waiting');
  key({ key: 's', ctrlKey: true });
  assert.equal(words(ctx), '7', 'Ctrl+S saves a counted draft');

  type(ctx, 1, 'The boats came home.');
  key({ key: 'Escape' });
  assert.equal(words(ctx), '5');

  type(ctx, 1, 'The boats came.');
  ctx.doc.body.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.equal(words(ctx), '4');

  type(ctx, 1, 'The boats.');
  ctx.doc.body.click();
  assert.equal(words(ctx), '3');
  await appDom.closeApp(ctx.dom);
});

// The work redraws the open panels. Done on the press, it would replace the button under the
// pointer and the click would be lost; so a press only puts it off, and the click does it first.
test('a press puts the count off and never redraws the Library; the click then counts, and still reaches its button', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  ctx.doc.getElementById('draftsMenuBtn').click();
  type(ctx, 0, 'Harbour lights');
  await wait(PAUSE_MS - 100);
  var row = ctx.doc.querySelector('#draftsList .wo-draft-row.is-current');
  var finish = row.querySelector('[aria-label^="Mark as finished"]');
  finish.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  await wait(200);
  assert.equal(ctx.doc.querySelector('#draftsList .wo-draft-row.is-current'), row, 'the row under the pointer is not redrawn mid-press');
  assert.doesNotMatch(ctx.doc.getElementById('draftsList').textContent, /Harbour lights/);
  finish.click();
  assert.match(ctx.doc.querySelector('#draftsLists [data-list="finished"]').textContent, /Finished \(1\)/, 'the click reached its button');
  ctx.doc.querySelector('#draftsLists [data-list="finished"]').click();
  assert.match(ctx.doc.getElementById('draftsList').textContent, /Harbour lights/, 'under the name just typed');
  await appDom.closeApp(ctx.dom);
});

test('work done for another reason is not done again when the pause ends', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  type(ctx, 1, 'The boats came home at dusk.');
  ctx.App.refreshStatsAndLabIndicators();
  assert.equal(words(ctx), '7');
  ctx.doc.getElementById('statActiveWords').textContent = 'kept';
  await wait(PAUSE_MS + 80);
  assert.equal(words(ctx), 'kept', 'nothing ran a second time');
  await appDom.closeApp(ctx.dom);
});

test('typing in a code block counts after the pause too', async function () {
  var ctx = openWith('# Harbour\n\n```\nlet a = 1;\n```\n');
  var before = words(ctx);
  var node = editable(ctx, 1);
  node.textContent = 'let a = 1; let b = 2;';
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(words(ctx), before);
  ctx.doc.body.click();
  assert.notEqual(words(ctx), before, 'counted on the click');
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'let a = 1; let b = 2;');
  await appDom.closeApp(ctx.dom);
});

test('the Library names a draft as its title is typed, once typing pauses (ED-04)', async function () {
  var ctx = openWith('# Harbour\n\nThe boats came home.');
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.match(ctx.doc.getElementById('draftsList').textContent, /Harbour/);
  type(ctx, 0, 'Harbour lights');
  assert.equal(ctx.App.getDoc().title, 'Harbour lights', 'the draft is renamed at once');
  assert.equal(ctx.doc.title.indexOf('Harbour lights'), 0, 'and so is the window');
  assert.doesNotMatch(ctx.doc.getElementById('draftsList').textContent, /Harbour lights/, 'the list waits');
  await wait(PAUSE_MS + 80);
  assert.match(ctx.doc.getElementById('draftsList').textContent, /Harbour lights/);
  await appDom.closeApp(ctx.dom);
});
