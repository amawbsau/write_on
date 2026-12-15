'use strict';

// The command palette (slice 5 of docs/reviews/2026-12-11-ui-slices.md, mockup 3), in jsdom:
// Ctrl+K (Cmd+K on macOS) opens one input over the page; results come grouped as Actions,
// Drafts, Settings and Publish, each with its shortcut; ↑/↓ choose, Enter runs, Esc closes. The
// shortcuts themselves run from the same registry. Painting and focus are checked in Chromium.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function press(ctx, target, k, mods) {
  var m = mods || {};
  var ev = new ctx.win.KeyboardEvent('keydown', {
    key: k, ctrlKey: Boolean(m.ctrl), metaKey: Boolean(m.meta), shiftKey: Boolean(m.shift), bubbles: true, cancelable: true
  });
  (target || ctx.doc).dispatchEvent(ev);
  return ev;
}

function type(ctx, value) {
  var input = ctx.doc.getElementById('paletteInput');
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function groups(doc) {
  return Array.prototype.map.call(doc.querySelectorAll('#paletteList .wo-palette-group-label'), function (n) { return n.textContent; });
}

function options(doc) {
  return Array.prototype.slice.call(doc.querySelectorAll('#paletteList [role="option"]'));
}

function optionLabel(node) {
  return node.querySelector('.wo-palette-label').textContent;
}

function selected(doc) {
  return doc.querySelector('#paletteList [aria-selected="true"]');
}

test('Ctrl+K opens the palette over the page with its input focused, and Esc closes it', async function () {
  var ctx = open();
  assert.equal(shown(ctx.doc, 'commandPalette'), false);
  ctx.doc.getElementById('settingsBtn').focus();
  var ev = press(ctx, ctx.doc.activeElement, 'k', { ctrl: true });
  assert.equal(ev.defaultPrevented, true, 'the browser does not take Ctrl+K');
  assert.equal(shown(ctx.doc, 'commandPalette'), true, 'the palette opens');
  assert.equal(ctx.doc.activeElement.id, 'paletteInput', 'the input has the focus');
  assert.deepEqual(groups(ctx.doc), ['Actions', 'Library', 'Settings', 'Publish'], 'every group, in order');

  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(shown(ctx.doc, 'commandPalette'), false, 'Esc closes it');
  assert.equal(ctx.doc.activeElement.id, 'settingsBtn', 'the focus goes back where it was');

  press(ctx, ctx.doc.activeElement, 'K', { meta: true });
  assert.equal(shown(ctx.doc, 'commandPalette'), true, 'Cmd+K opens it too');
  press(ctx, ctx.doc.activeElement, 'k', { ctrl: true });
  assert.equal(shown(ctx.doc, 'commandPalette'), false, 'and the same keys close it');
  await appDom.closeApp(ctx.dom);
});

test('typing narrows the results, each shows its shortcut, and Enter runs the chosen one', async function () {
  var ctx = open();
  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'save as');
  assert.deepEqual(groups(ctx.doc), ['Actions']);
  var first = options(ctx.doc)[0];
  assert.equal(optionLabel(first), 'Save as…');
  assert.equal(first.querySelector('kbd').textContent, 'Ctrl+Shift+S', 'the shortcut is shown');
  assert.equal(selected(ctx.doc), first, 'the best match is chosen');
  assert.equal(ctx.doc.getElementById('paletteInput').getAttribute('aria-activedescendant'), first.id);

  type(ctx, 'export markdown');
  assert.equal(optionLabel(selected(ctx.doc)), 'Export Markdown (.md)');
  press(ctx, ctx.doc.getElementById('paletteInput'), 'Enter');
  assert.equal(shown(ctx.doc, 'commandPalette'), false, 'running a command closes the palette');
  // The Welcome draft has takes still open, so the check before export lists them first (writing help 9).
  ctx.doc.getElementById('preflightGoBtn').click();
  await new Promise(function (r) { setTimeout(r, 20); });
  assert.equal(ctx.App.getState().lastExport.kind, 'clean-md', 'the export ran');
  await appDom.closeApp(ctx.dom);
});

test('the arrow keys move through every result, across groups, and wrap', async function () {
  var ctx = open();
  press(ctx, null, 'k', { ctrl: true });
  var input = ctx.doc.getElementById('paletteInput');
  var all = options(ctx.doc);
  assert.ok(all.length > 10, 'with no query every command is listed');
  assert.equal(selected(ctx.doc), all[0]);
  press(ctx, input, 'ArrowDown');
  assert.equal(selected(ctx.doc), all[1]);
  press(ctx, input, 'ArrowUp');
  press(ctx, input, 'ArrowUp');
  assert.equal(selected(ctx.doc), all[all.length - 1], 'Up from the first goes to the last');
  assert.equal(ctx.doc.activeElement, input, 'the focus stays in the input');
  await appDom.closeApp(ctx.dom);
});

test('The Library lists every draft; choosing one opens it', async function () {
  var ctx = open();
  var state = ctx.App.getState();
  var current = state.activeDocId;
  state.docs.push(ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.', { title: 'Harbour' }));
  ctx.App.switchDraft(current);
  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'harbour');
  assert.deepEqual(groups(ctx.doc), ['Library']);
  options(ctx.doc)[0].click();
  assert.equal(ctx.App.getDoc().title, 'Harbour', 'clicking a draft opens it');
  assert.equal(shown(ctx.doc, 'commandPalette'), false);

  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'new draft');
  press(ctx, ctx.doc.getElementById('paletteInput'), 'Enter');
  assert.equal(ctx.App.getState().docs.length, 3, '+ New from the palette');
  await appDom.closeApp(ctx.dom);
});

test('Settings switches a setting, and Publish opens the studio on the right tab', async function () {
  var ctx = open();
  var before = ctx.App.getState().settings.spellcheck !== false;
  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'spellcheck');
  assert.deepEqual(groups(ctx.doc), ['Settings']);
  press(ctx, ctx.doc.getElementById('paletteInput'), 'Enter');
  assert.equal(ctx.App.getState().settings.spellcheck !== false, !before, 'the setting switched');

  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'linkedin');
  assert.deepEqual(groups(ctx.doc), ['Publish']);
  press(ctx, ctx.doc.getElementById('paletteInput'), 'Enter');
  assert.equal(shown(ctx.doc, 'publishModal'), true, 'Publish Studio opens');
  assert.equal(ctx.doc.getElementById('pubTabLinkedin').classList.contains('is-active'), true, 'on LinkedIn');
  await appDom.closeApp(ctx.dom);
});

test('a query that matches nothing says so', async function () {
  var ctx = open();
  press(ctx, null, 'k', { ctrl: true });
  type(ctx, 'zzqqxx');
  assert.equal(options(ctx.doc).length, 0);
  assert.match(ctx.doc.getElementById('paletteList').textContent, /No matching commands/);
  press(ctx, ctx.doc.getElementById('paletteInput'), 'Enter');
  assert.equal(shown(ctx.doc, 'commandPalette'), true, 'Enter with nothing chosen does nothing');
  await appDom.closeApp(ctx.dom);
});

test('the toolbar shortcuts run from the registry, as the palette does', async function () {
  var ctx = open();
  var ev = press(ctx, null, 'L', { ctrl: true, shift: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ctx.App.getState().labOpen, true, 'Ctrl+Shift+L opens the Lab');
  press(ctx, null, 'D', { meta: true, shift: true });
  assert.equal(ctx.App.getState().overflowOpen, true, 'Cmd+Shift+D opens Overflow');
  press(ctx, null, 'u', { ctrl: true });
  assert.equal(ctx.App.getState().sourceMode, true, 'Ctrl+U shows the source');
  await appDom.closeApp(ctx.dom);
});

test('the palette finds the tour of the controls by "tour" and by its other words', function () {
  var ctx = open();
  press(ctx, ctx.doc.body, 'k', { ctrl: true });
  ['tour', 'tutorial', 'walkthrough', 'learn'].forEach(function (word) {
    type(ctx, word);
    assert.ok(options(ctx.doc).map(optionLabel).indexOf('Help: tour of the controls') !== -1, word + ' finds it');
  });
});
