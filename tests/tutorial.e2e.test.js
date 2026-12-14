'use strict';

// The tutorial draft (slice T2 of issue #21's tutorial), in jsdom: every Help entry opens it (the
// palette, Tools › Help, More › Help, Settings and the tour's last step), a second open opens the
// same draft, a renamed one makes a new one, Write turns to Edits so the takes show, and the
// lessons work as written on the draft itself. By touch and in each theme: tests/tutorial.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TITLE = 'Learn Write_On by doing';

function open(options) {
  var dom = appDom.openApp(Object.assign({ beforeParse: appDom.stubBrowserServices }, options || {}));
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

async function booted(ctx) {
  await ctx.App.getState().recoveryReady;
  await tick();
  return ctx;
}

function tick() {
  return new Promise(function (r) { setTimeout(r, 5); });
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  var node = byId(ctx, id);
  return Boolean(node) && !node.closest('.wo-hidden');
}

function click(ctx, id) {
  byId(ctx, id).click();
}

function press(ctx, init) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init));
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  return ev;
}

function tutorials(ctx) {
  return ctx.App.getState().docs.filter(function (d) { return d.title === TITLE; });
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
}

function editables(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('.wo-block .wo-editable'));
}

function textNodeWith(root, needle) {
  var walker = root.ownerDocument.createTreeWalker(root, 4);
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue.indexOf(needle) !== -1) return n;
  }
  return null;
}

/** Put the caret (or, with select, a selection) on the words in the paragraph that shows them. */
function place(ctx, words, select) {
  var ed = editables(ctx).filter(function (e) { return textNodeWith(e, words); })[0];
  assert.ok(ed, 'a paragraph shows "' + words + '"');
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focusin', { bubbles: true }));
  var node = textNodeWith(ed, words);
  var at = node.nodeValue.indexOf(words);
  var r = ctx.doc.createRange();
  r.setStart(node, at);
  r.setEnd(node, select ? at + words.length : at);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  if (select) ctx.doc.dispatchEvent(new ctx.win.MouseEvent('mouseup', { bubbles: true }));
  return ed;
}

function blockOf(ctx, text) {
  return ctx.App.getDoc().blocks.filter(function (b) {
    return b.variants.some(function (v) { return v.indexOf(text) !== -1; });
  })[0];
}

function palette(ctx, words) {
  press(ctx, { key: 'k', ctrlKey: true });
  var input = byId(ctx, 'paletteInput');
  input.value = words;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  return input;
}

test('the palette finds it, opens it at its top, and a second open opens the same draft', async function () {
  var ctx = await booted(open());
  try {
    var before = ctx.App.getState().docs.length;
    var input = palette(ctx, 'tutorial');
    assert.equal(ctx.doc.querySelector('#paletteList [role="option"] .wo-palette-label').textContent, 'Help: open the tutorial draft');
    press(ctx, { key: 'Enter' });
    assert.equal(shown(ctx, 'commandPalette'), false, 'the palette closes');
    assert.equal(ctx.App.getDoc().title, TITLE);
    assert.equal(ctx.App.getState().docs[0].id, ctx.App.getDoc().id, 'at the top of Drafts');
    assert.equal(ctx.App.getState().docs.length, before + 1, 'the Welcome draft stays');
    assert.ok(ctx.App.getState().docs.some(function (d) { return d.title === 'Settling Into the Right Words'; }));
    assert.equal(byId(ctx, 'docTitleInput').value, TITLE);
    assert.ok(ctx.doc.activeElement.closest('.wo-block'), 'the caret on the page');
    assert.match(ctx.doc.activeElement.textContent, /yours to practise on/, 'at its top');
    await tick();
    var stored = JSON.parse(ctx.win.localStorage.getItem('writeon_docs_v1'));
    assert.ok(stored.docs.some(function (d) { return d.title === TITLE; }), 'saved like any draft');

    // Again: the same draft, not a second.
    ctx.App.switchDraft(ctx.App.getState().docs[1].id);
    input = palette(ctx, 'learn');
    assert.ok(Array.prototype.some.call(ctx.doc.querySelectorAll('#paletteList .wo-palette-label'), function (n) {
      return n.textContent === 'Help: open the tutorial draft';
    }), 'found by "learn"');
    click(ctx, 'menuTutorial');
    assert.equal(tutorials(ctx).length, 1, 'one draft, not two');
    assert.equal(ctx.App.getDoc().title, TITLE);
    assert.equal(input.isConnected, true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('Tools › Help, More › Help and Settings open it and close what they came from', async function () {
  var ctx = await booted(open());
  try {
    click(ctx, 'toolsMenuBtn');
    assert.equal(byId(ctx, 'menuTutorial').textContent, 'Tutorial draft');
    click(ctx, 'menuTutorial');
    assert.equal(shown(ctx, 'toolsMenu'), false, 'the menu closes');
    assert.equal(ctx.App.getDoc().title, TITLE);

    ctx.App.switchDraft(ctx.App.getState().docs[1].id);
    click(ctx, 'mobileMoreBtn');
    assert.equal(shown(ctx, 'mobileActions'), true);
    click(ctx, 'mobileTutorialBtn');
    assert.equal(shown(ctx, 'mobileActions'), false, 'the sheet closes');
    assert.equal(byId(ctx, 'mobileMoreBtn').getAttribute('aria-expanded'), 'false');
    assert.equal(ctx.App.getDoc().title, TITLE);

    ctx.App.switchDraft(ctx.App.getState().docs[1].id);
    click(ctx, 'settingsBtn');
    var row = byId(ctx, 'settingsTutorialBtn');
    assert.equal(row.closest('[role="tabpanel"]').id, 'settingsPanel-writing');
    assert.match(row.parentElement.textContent, /Learn Write_On/);
    assert.equal(row.textContent, 'Open the tutorial draft');
    click(ctx, 'settingsTutorialBtn');
    assert.equal(shown(ctx, 'settingsModal'), false, 'Settings closes');
    assert.equal(ctx.App.getDoc().title, TITLE);
    assert.equal(tutorials(ctx).length, 1, 'still one');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the tour\'s last step offers it; renamed, a new one is made; from Write it shows Edits and says so', async function () {
  var ctx = await booted(open({ firstRunTour: true }));
  try {
    assert.equal(shown(ctx, 'tourCard'), true);
    assert.equal(shown(ctx, 'tourTutorialBtn'), false, 'not before the last step');
    for (var i = 0; i < 7; i += 1) click(ctx, 'tourNextBtn');
    assert.equal(byId(ctx, 'tourNextBtn').textContent, 'Done');
    assert.equal(shown(ctx, 'tourTutorialBtn'), true);
    assert.equal(byId(ctx, 'tourTutorialBtn').textContent, 'Open the tutorial draft');
    ctx.App.setViewMode('write');
    byId(ctx, 'toastContainer').textContent = '';
    click(ctx, 'tourTutorialBtn');
    assert.equal(shown(ctx, 'tourCard'), false, 'the tour ends');
    assert.equal(ctx.App.getDoc().title, TITLE);
    assert.equal(ctx.App.getViewMode(), 'edits', 'Write turned to Edits');
    assert.ok(toasts(ctx).indexOf('Showing Edits, so you can see the takes') !== -1);
    assert.ok(toasts(ctx).every(function (t) { return t.indexOf('View:') !== 0; }), 'one toast, not two');

    // Renamed: a new one.
    ctx.App.getDoc().title = 'My practice';
    click(ctx, 'menuTutorial');
    assert.equal(tutorials(ctx).length, 1);
    assert.equal(ctx.App.getState().docs.length, 3, 'the Welcome draft, the renamed one and a new one');

    // Finished: a new one too (only the Drafts shelf is looked at).
    ctx.App.markDraftFinished(ctx.App.getDoc().id);
    click(ctx, 'menuTutorial');
    assert.equal(ctx.App.getState().docs.length, 4);
    assert.equal(ctx.App.getViewMode(), 'edits', 'Edits stays Edits');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the lessons work as written: flip, ghost, sweep and use, the Lab, Publish… and the export', async function () {
  var ctx = await booted(open());
  try {
    click(ctx, 'menuTutorial');

    // 1. Takes: Alt+] flips brisk.
    place(ctx, 'exit through the hedge');
    press(ctx, { key: ']', code: 'BracketRight', altKey: true });
    var fox = blockOf(ctx, 'The fox');
    assert.match(fox.variants[0], /\{quick \|\| brisk \|\| >hasty\}/, 'flipped to the next take');

    // 2. Ghosting: the phrase, and the count drops.
    var words = ctx.App.getStats().activeWords;
    place(ctx, 'on a Friday afternoon', true);
    press(ctx, { key: 'G', ctrlKey: true, shiftKey: true });
    assert.match(blockOf(ctx, 'The meeting').variants[0], /\{~~on a Friday afternoon~~\}/);
    assert.equal(ctx.App.getStats().activeWords, words - 4, 'the word count leaves it out');
    var ghosted = blockOf(ctx, 'This paragraph is ghosted');
    assert.equal(ghosted.ghosted, true, 'a ghosted paragraph to restore');
    ctx.App.toggleGhostBlock(ghosted.id);
    assert.equal(blockOf(ctx, 'This paragraph is ghosted').ghosted, false, 'restored');

    // 3. Overflow: sweep the spare paragraph out and use it back.
    assert.equal(byId(ctx, 'overflowBadge').textContent, '1', 'one card already waiting');
    place(ctx, 'This paragraph is spare');
    press(ctx, { key: 'O', ctrlKey: true, shiftKey: true });
    assert.equal(blockOf(ctx, 'This paragraph is spare'), undefined, 'swept off the page');
    assert.equal(byId(ctx, 'overflowBadge').textContent, '2', 'Overflow\'s badge rises');
    ctx.App.toggleOverflowDrawer(true);
    var use = Array.prototype.filter.call(ctx.doc.querySelectorAll('#overflowDrawer .wo-card-use'), function (b) {
      return b.closest('.wo-card').textContent.indexOf('This paragraph is spare') !== -1;
    })[0];
    assert.ok(use, 'its card has Use');
    use.click();
    assert.ok(blockOf(ctx, 'This paragraph is spare'), 'back on the page');
    assert.equal(byId(ctx, 'overflowBadge').textContent, '1');

    // 4. The Lab: Ctrl+Shift+L lists findings for the wordy paragraph.
    place(ctx, 'In order to');
    press(ctx, { key: 'L', ctrlKey: true, shiftKey: true });
    assert.equal(shown(ctx, 'labDrawer'), true, 'the Lab opens');
    assert.equal(ctx.App.getViewMode(), 'review', 'the page shows Review');
    var wordy = blockOf(ctx, 'In order to').id;
    var report = ctx.App.getState().labReport;
    assert.ok(report.findings.some(function (f) { return f.blockId === wordy; }), 'a finding for the wordy paragraph');
    assert.ok(byId(ctx, 'labFindingsList').textContent.trim().length > 0);

    // 5. Publishing: Publish… counts what's still open; File › Markdown exports the settled text.
    click(ctx, 'publishModalBtn');
    assert.match(byId(ctx, 'publishPreflightSummary').textContent, /^\d+ things still open$/);
    click(ctx, 'publishPreflightReviewBtn');
    assert.match(byId(ctx, 'publishPreflightList').textContent, /take/);
    press(ctx, { key: 'Escape' });
    click(ctx, 'menuExportCleanMd');
    assert.equal(shown(ctx, 'preflightModal'), true, 'the check asks first');
    click(ctx, 'preflightGoBtn');
    await tick();
    var out = ctx.App.getLastExport();
    assert.equal(out.kind, 'clean-md');
    assert.doesNotMatch(out.data, /\{|\|\||~~|:::|<!--/, 'no takes\' or ghosts\' syntax');
    assert.doesNotMatch(out.data, /though everyone said/, 'no ghosted words');
    assert.match(out.data, /The meeting ran long ?, and nobody minded\./, 'the ghosted phrase left out');
    assert.match(out.data, /The fox made a hasty exit/, 'the take showing');
    assert.doesNotMatch(out.data, /A card already waiting/, 'nor Overflow');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the CORS line is in the draft only where Publish… shows its help: from file://, not in the desktop app (slice T3)', async function () {
  function draftText(ctx) {
    click(ctx, 'menuTutorial');
    return ctx.App.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant || 0]; }).join('\n');
  }
  var page = await booted(open({ url: 'file:///home/writer/write_on.html' }));
  var desktop = await booted(open({
    url: 'file:///opt/Write_On/resources/app.asar/write_on.html',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.electronAPI = { saveFile: function () { return Promise.resolve(null); } };
    }
  }));
  try {
    assert.match(draftText(page), /Ghost refuses this page/, 'the file page names its one extra step');
    assert.doesNotMatch(draftText(desktop), /Ghost refuses this page/, 'the desktop app has no such step');
  } finally {
    await appDom.closeApp(page.dom);
    await appDom.closeApp(desktop.dom);
  }
});
