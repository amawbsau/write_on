'use strict';

// Q1 of stream #259, in jsdom: the owner's answers of 25 December on the page. OQ-03 B: a launch
// into a stored Review opens the Lab, as choosing Review does (not in focus mode, and not on a
// phone, where the Lab would cover the page the writer came to). OQ-04 B: the "Showing Write" note
// stays until it is answered, has a close, and its Review opens the Lab. OQ-11 A: the palette's
// "Publish…" and a "Publish to your blog" that opens the blog tab. OQ-20 B: on a phone Esc in a
// section of Settings goes back to the list. OQ-01 A: a table says that the Down arrow leaves it.
// OQ-09 (a finished page is read-only) is tests/finished-read-only.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Core = require('../src/core.js');
var byId = appDom.byId;
var shown = appDom.shown;

var HARBOUR = '# Harbour\n\nThe boats came in late, and very slowly, in order to be seen.\n\n| Boat | Berth |\n| --- | --- |\n| Wren | 4 |\n\nAfter the table.\n';

function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

function phoneMedia(win) {
  win.matchMedia = function (q) {
    var max = /max-width:\s*(\d+)px/.exec(q);
    return { matches: Boolean(max) && 390 <= Number(max[1]), media: q, addEventListener: function () {}, addListener: function () {} };
  };
}

/** A return to Harbour with these settings stored; `o.phone` at 390 px; `o.meta` on the draft; `o.fast` runs the long timers at once. */
async function launch(settings, o) {
  var opts = o || {};
  var draft = Core.parseWorkingMarkdown(HARBOUR, { title: 'Harbour' });
  Object.assign(draft.meta, opts.meta || {});
  var ctx = appDom.open({
    firstRun: true,
    drafts: [draft],
    settings: settings,
    width: opts.phone ? 390 : 1400,
    beforeParse: function (win) {
      if (opts.phone) phoneMedia(win);
      if (opts.fast) {
        var real = win.setTimeout;
        // A note that left by itself after 7 or 12 seconds would leave at once.
        win.setTimeout = function (fn, ms) { return real.call(win, fn, ms >= 5000 && ms <= 15000 ? 0 : ms); };
      }
    }
  });
  await ctx.App.getState().recoveryReady;
  await settle();
  return ctx;
}

function mode(ctx) {
  return Array.prototype.filter.call(ctx.doc.documentElement.classList, function (c) { return /^wo-mode-/.test(c); }).join();
}

function note(ctx) {
  return ctx.doc.querySelector('#toastContainer .wo-write-note');
}

function key(ctx, target, name) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

// OQ-03 B ---------------------------------------------------------------------------------------

test('OQ-03: a launch into a stored Review opens the Lab beside the page, and its × leaves Review on', async function () {
  var ctx = await launch({ viewMode: 'review' });
  assert.equal(mode(ctx), 'wo-mode-review');
  assert.equal(shown(ctx, 'labDrawer'), true, 'as choosing Review by hand does');
  assert.equal(byId(ctx, 'labToggleBtn').getAttribute('aria-pressed'), 'true');
  assert.equal(ctx.doc.activeElement.closest('#labDrawer'), null, 'the caret is where the writer left off, not in the Lab');
  byId(ctx, 'closeLabBtn').click();
  assert.equal(shown(ctx, 'labDrawer'), false);
  assert.equal(mode(ctx), 'wo-mode-review', 'the marks stay');
});

test('OQ-03: a launch into Write or Edits opens nothing', async function () {
  var write = await launch({ viewMode: 'write' });
  assert.equal(shown(write, 'labDrawer'), false);
  var edits = await launch({ viewMode: 'edits' });
  assert.equal(shown(edits, 'labDrawer'), false);
});

test('OQ-03, OQ-08: a launch into Review in focus mode shows the marks and opens nothing', async function () {
  var ctx = await launch({ viewMode: 'review', chrome: 'minimal' });
  assert.equal(mode(ctx), 'wo-mode-review');
  assert.equal(shown(ctx, 'labDrawer'), false, 'focus mode is the page alone, whatever the view');
});

test('OQ-03: on a phone a launch into Review does not put the Lab over the page; choosing Review there still opens it', async function () {
  var ctx = await launch({ viewMode: 'review' }, { phone: true });
  assert.equal(mode(ctx), 'wo-mode-review');
  assert.equal(shown(ctx, 'labDrawer'), false, 'the page the writer came to is not covered');
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.modeWrite'; })[0]);
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.modeReview'; })[0]);
  assert.equal(shown(ctx, 'labDrawer'), true);
});

test('OQ-03: a launch onto a finished draft opens no Lab: its page is for reading', async function () {
  var ctx = await launch({ viewMode: 'review' }, { meta: { finished: true, finishedAt: 5 } });
  assert.equal(mode(ctx), 'wo-mode-write');
  assert.equal(shown(ctx, 'labDrawer'), false);
});

test('wherever Review is entered outside focus mode the Lab opens: coming back from Skim to Review too', async function () {
  var ctx = await launch({ viewMode: 'write', skimView: true });
  ctx.App.setViewMode('review', true);
  assert.equal(shown(ctx, 'labDrawer'), true, 'entered by the app, not only by the switch');
  ctx.App.setViewMode('skim', true);
  assert.equal(shown(ctx, 'labDrawer'), false);
  ctx.App.setViewMode('review', true);
  assert.equal(shown(ctx, 'labDrawer'), true);
  ctx.App.setViewMode('review', true);
  byId(ctx, 'closeLabBtn').click();
  ctx.App.setViewMode('review', true);
  assert.equal(shown(ctx, 'labDrawer'), false, 'Review chosen while already in Review opens nothing that was closed');
});

// OQ-04 B ---------------------------------------------------------------------------------------

test('OQ-04: the "Showing Write" note stays until it is answered, and offers Review and a close with a name', async function () {
  var ctx = await launch({ theme: 'paper' }, { fast: true });
  await settle(60);
  var said = note(ctx);
  assert.ok(said, 'still there after the time a toast stays');
  assert.equal(said.firstChild.nodeValue, 'Showing Write');
  var buttons = said.querySelectorAll('button');
  assert.deepEqual(Array.prototype.map.call(buttons, function (b) { return b.textContent; }), ['Review', '×']);
  assert.equal(buttons[1].getAttribute('aria-label'), 'Close this note');
  assert.equal(buttons[1].title, 'Close this note');
  buttons[1].click();
  assert.equal(note(ctx), null);
  assert.equal(mode(ctx), 'wo-mode-write', 'closing it is not choosing');
  assert.equal(storedSettings(ctx).viewMode, undefined);
});

test('OQ-04: its Review goes to Review as choosing it does: the marks, and the Lab beside the page', async function () {
  var ctx = await launch({ theme: 'paper' });
  note(ctx).querySelector('button').click();
  assert.equal(note(ctx), null);
  assert.equal(mode(ctx), 'wo-mode-review');
  assert.equal(shown(ctx, 'labDrawer'), true);
  assert.equal(storedSettings(ctx).viewMode, 'review');
});

test('OQ-04: the first word typed takes the note away; typing in a field that is not the page does not', async function () {
  var ctx = await launch({ theme: 'paper' });
  byId(ctx, 'paletteInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.ok(note(ctx), 'a search is not the page');
  var para = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  para.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(note(ctx), null);
  assert.equal(mode(ctx), 'wo-mode-write');
});

// OQ-11 A ---------------------------------------------------------------------------------------

function paletteFor(ctx, query) {
  key(ctx, ctx.doc, 'k'); // not the palette's key: opened by its command below
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.palette'; })[0]);
  var input = byId(ctx, 'paletteInput');
  input.value = query;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList [role="option"]'), function (o) { return o; });
}

function publishTab(ctx) {
  var on = ctx.doc.querySelector('#publishModal .wo-alt-tab.is-active');
  return on ? on.id : null;
}

test('OQ-11: the palette has "Publish…", which opens the dialog as its button does, and "Publish to your blog", which opens the blog tab', async function () {
  var ctx = await launch({ viewMode: 'write' });
  var found = paletteFor(ctx, 'publish');
  var labels = found.map(function (o) { return o.textContent; });
  assert.ok(labels.some(function (l) { return /^Publish…/.test(l); }), labels.join(' | '));
  assert.ok(labels.some(function (l) { return /^Publish to your blog/.test(l); }), labels.join(' | '));

  found.filter(function (o) { return /^Publish…/.test(o.textContent); })[0].click();
  assert.equal(shown(ctx, 'publishModal'), true);
  assert.equal(publishTab(ctx), 'pubTabFile', 'its usual tab: for a writer who has used none, "Copy or save a file"');
  byId(ctx, 'closePublishModalBtn').click();

  found = paletteFor(ctx, 'publish to your blog');
  found.filter(function (o) { return /^Publish to your blog/.test(o.textContent); })[0].click();
  assert.equal(shown(ctx, 'publishModal'), true);
  assert.equal(publishTab(ctx), 'pubTabBlog', 'the way out asked for by name');
  assert.equal(storedSettings(ctx).publishTab || '', '', 'a command opening a tab is not the writer choosing it (ADR 0065, decision 11)');
});

// OQ-20 B ---------------------------------------------------------------------------------------

function face(ctx) {
  return byId(ctx, 'settingsModal').getAttribute('data-face');
}

test('OQ-20: on a phone Esc in a section of Settings goes back to the list, with the focus on its row; Esc on the list closes Settings', async function () {
  var ctx = await launch({ viewMode: 'write' }, { phone: true });
  byId(ctx, 'mobileMoreBtn').click();
  byId(ctx, 'mobileSettingsBtn').click();
  assert.equal(face(ctx), 'list');
  var writing = byId(ctx, 'settingsTab-writing');
  writing.click();
  assert.equal(face(ctx), 'section');
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(shown(ctx, 'settingsModal'), true, 'Settings stays open');
  assert.equal(face(ctx), 'list');
  assert.equal(ctx.doc.activeElement, writing, 'the focus is on the row it came from, as Back leaves it');
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(shown(ctx, 'settingsModal'), false, 'the second Esc closes it');
});

test('OQ-20: wider than a phone Esc closes Settings from a section, as before', async function () {
  var ctx = await launch({ viewMode: 'write' });
  byId(ctx, 'settingsBtn').click();
  byId(ctx, 'settingsTab-writing').click();
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(shown(ctx, 'settingsModal'), false);
});

// OQ-01 A ---------------------------------------------------------------------------------------

test('OQ-01: a table says how its keys work where a keyboard user meets it: the Down arrow leaves the table', async function () {
  var ctx = await launch({ viewMode: 'write' });
  var table = ctx.doc.querySelector('#editorContainer table');
  var help = byId(ctx, table.getAttribute('aria-describedby'));
  assert.ok(help, 'the table is described');
  assert.match(help.textContent, /Tab moves to the next cell, and in the last cell adds a row\./);
  assert.match(help.textContent, /The Down arrow in the last row leaves the table\./);
  assert.ok(byId(ctx, 'blkTableTools').contains(help), 'and the same line is in the table\'s part of the paragraph menu');
  assert.match(byId(ctx, 'insertTableBtn').title, /the down arrow leaves it$/, 'Insert › Table says it before there is one');
});
