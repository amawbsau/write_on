'use strict';

// Stream #259, slice D6 (ADR 0060), the page's side in jsdom with the desktop bridge stood in for:
// the menu bar described from the registry and sent to the desktop app, with its ticks (EL-11);
// the menu's Undo and Redo running the app's own (EL-10); Reload and Inspect left out of the
// packaged app (EL-13); zoom by Ctrl+=, said in a toast, and in the palette (EL-16); and the day's
// goal as a fraction for the taskbar icon (EE-05).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Commands = require('../src/commands.js');

var DRAFT = '# Harbour\n\nThe boats came in late.\n\nGulls waited on the wall.\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

/** The app as the desktop app runs it: a bridge that records the menu sent and the window's actions. */
async function desktop(options) {
  var opts = options || {};
  var desk = { menus: [], actions: [], zoom: 100 };
  var ctx = appDom.open({
    width: 1400,
    settings: opts.settings,
    beforeParse: function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { desk.listeners = (desk.listeners || []).concat([cb]); },
        setMenu: function (menu) {
          desk.menus.push(JSON.parse(JSON.stringify(menu)));
          return Promise.resolve(true);
        },
        windowAction: function (action, payload) {
          desk.actions.push(payload === undefined ? action : [action, JSON.parse(JSON.stringify(payload))]);
          if (action === 'getWindowState') return Promise.resolve(opts.windowState || { developer: true });
          if (action === 'zoomIn') desk.zoom = 110;
          if (action === 'zoomOut') desk.zoom = 90;
          if (action === 'resetZoom') desk.zoom = 100;
          if (/zoom/i.test(action)) return Promise.resolve({ zoom: desk.zoom });
          return Promise.resolve(true);
        }
      };
      win.print = function () { desk.printed = true; };
    }
  });
  await ctx.App.getState().recoveryReady;
  var draft = ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  await wait(40);
  ctx.desk = desk;
  /** A command chosen in the menu bar: main tells every listener the page registered. */
  ctx.choose = function (id) { desk.listeners.forEach(function (cb) { cb(id); }); };
  return ctx;
}

function lastMenu(ctx) { return ctx.desk.menus[ctx.desk.menus.length - 1]; }

function flat(items) {
  return items.reduce(function (all, item) { return all.concat(item.items ? flat(item.items) : [item]); }, []);
}

function menuItem(ctx, id) {
  return flat(lastMenu(ctx)).filter(function (i) { return i.id === id; })[0];
}

function press(ctx, init) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init));
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  return ev;
}

function click(ctx, id) {
  ctx.doc.getElementById(id).dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }
function hidden(ctx, id) { return ctx.doc.getElementById(id).classList.contains('wo-hidden'); }
function windowActions(ctx, name) {
  return ctx.desk.actions.filter(function (a) { return (Array.isArray(a) ? a[0] : a) === name; });
}

function editable(ctx, words) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('.wo-block .wo-editable'), function (ed) {
    return ed.textContent.indexOf(words) !== -1;
  })[0];
}

/** Put the caret in the paragraph that shows `words`. */
function place(ctx, words) {
  var ed = editable(ctx, words);
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focusin', { bubbles: true }));
  var r = ctx.doc.createRange();
  r.setStart(ed.firstChild, 0);
  r.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function block(ctx, words) {
  return ctx.App.getDoc().blocks.filter(function (b) { return b.variants.some(function (v) { return v.indexOf(words) !== -1; }); })[0];
}

test('the desktop app is sent the menu bar the registry describes, and again when a tick changes (EL-11)', async function () {
  var ctx = await desktop();
  assert.ok(ctx.desk.menus.length >= 1, 'the menu was sent at the start');
  assert.deepEqual(lastMenu(ctx).map(function (m) { return m.label; }), ['File', 'Edit', 'View', 'Tools', 'Help']);
  assert.deepEqual(menuItem(ctx, 'file.save'), { id: 'file.save', label: 'Save', keys: 'Mod+S' });
  assert.equal(menuItem(ctx, 'view.lab').checked, false);
  assert.equal(menuItem(ctx, 'view.modeReview').checked, true, 'the view mode showing is ticked');
  assert.equal(menuItem(ctx, 'view.modeWrite').checked, false);

  var sent = ctx.desk.menus.length;
  click(ctx, 'labToggleBtn');
  await wait();
  assert.equal(ctx.desk.menus.length, sent + 1, 'opening the Lab sends the menu again');
  assert.equal(menuItem(ctx, 'view.lab').checked, true);

  press(ctx, { key: 'u', ctrlKey: true });
  await wait();
  assert.equal(menuItem(ctx, 'view.source').checked, true, 'a key that toggles ticks too');
  press(ctx, { key: 'u', ctrlKey: true });
  await wait();
  assert.equal(menuItem(ctx, 'view.source').checked, false);

  // Overflow and Sources share one panel: each is ticked on its own tab only (stream #293, C1b).
  ctx.choose('view.sources');
  await wait();
  assert.equal(ctx.doc.getElementById('sourcesTab').getAttribute('aria-selected'), 'true', 'View › Sources opens the panel at Sources');
  assert.deepEqual([menuItem(ctx, 'view.sources').checked, menuItem(ctx, 'view.overflow').checked], [true, false]);
  ctx.choose('view.overflow');
  await wait();
  assert.equal(hidden(ctx, 'overflowDrawer'), false, 'the other moves the panel to its tab');
  assert.deepEqual([menuItem(ctx, 'view.sources').checked, menuItem(ctx, 'view.overflow').checked], [false, true]);
  click(ctx, 'sourcesTab');
  await wait();
  assert.deepEqual([menuItem(ctx, 'view.sources').checked, menuItem(ctx, 'view.overflow').checked], [true, false], 'and so does the tab');
  ctx.choose('view.sources');
  await wait();
  assert.equal(hidden(ctx, 'overflowDrawer'), true, 'chosen again, it closes');
  assert.deepEqual([menuItem(ctx, 'view.sources').checked, menuItem(ctx, 'view.overflow').checked], [false, false]);

  ctx.choose('view.modeWrite');
  await wait();
  assert.equal(ctx.App.getViewMode(), 'write');
  assert.equal(menuItem(ctx, 'view.modeWrite').checked, true, 'and a command chosen in the menu bar');
  assert.equal(menuItem(ctx, 'view.modeReview').checked, false);

  ctx.choose('view.focus');
  await wait();
  assert.equal(menuItem(ctx, 'view.focus').checked, true);
  ctx.choose('view.focus');
  await wait();

  sent = ctx.desk.menus.length;
  click(ctx, 'docTitleInput');
  press(ctx, { key: 'ArrowLeft' });
  await wait();
  assert.equal(ctx.desk.menus.length, sent, 'nothing is sent while nothing in the menu has changed');
  await appDom.closeApp(ctx.dom);
});

test('Edit › Undo and Redo from the menu bar run the app\'s own undo and redo (EL-10)', async function () {
  var ctx = await desktop();
  place(ctx, 'Gulls');
  press(ctx, { key: 'G', ctrlKey: true, shiftKey: true });
  assert.equal(block(ctx, 'Gulls').ghosted, true, 'a paragraph ghosted');

  ctx.choose('edit.undo');
  assert.equal(block(ctx, 'Gulls').ghosted, false, 'Edit › Undo brings it back, as Ctrl+Z does');
  ctx.choose('edit.redo');
  assert.equal(block(ctx, 'Gulls').ghosted, true, 'and Edit › Redo ghosts it again');
  ctx.choose('edit.undo');

  // In a text box the app's undo is not what is wanted: the box's own is asked for.
  var asked = [];
  ctx.doc.execCommand = function (name) { asked.push(name); return true; };
  ctx.doc.getElementById('docTitleInput').focus();
  ctx.choose('edit.undo');
  ctx.choose('edit.redo');
  assert.deepEqual(asked, ['undo', 'redo']);
  assert.equal(block(ctx, 'Gulls').ghosted, false, 'the draft is left as it was');

  // Any other command whose condition does not hold does nothing (Bold with no words selected in the title).
  ctx.choose('format.bold');
  assert.deepEqual(asked, ['undo', 'redo']);
  await appDom.closeApp(ctx.dom);
});

test('a command chosen in the menu bar runs as it does from the palette: Help, Settings, Print, New draft', async function () {
  var ctx = await desktop();
  ctx.choose('help.about');
  assert.equal(hidden(ctx, 'aboutModal'), false, 'Help › About drafti.ng');
  click(ctx, 'aboutDoneBtn');

  ctx.choose('help.shortcuts');
  assert.equal(hidden(ctx, 'settingsModal'), false, 'Help › Shortcuts opens Settings');
  assert.equal(ctx.doc.getElementById('settingsTab-shortcuts').getAttribute('aria-selected'), 'true', 'on its Shortcuts tab');
  click(ctx, 'closeSettingsBtn');

  ctx.choose('help.tour');
  await wait();
  assert.equal(hidden(ctx, 'tourCard'), false, 'Help › Tour of the controls');
  press(ctx, { key: 'Escape' });

  ctx.choose('file.print');
  assert.deepEqual(windowActions(ctx, 'print'), ['print'], 'File › Print asks the window to print');

  var drafts = ctx.App.getState().docs.length;
  ctx.choose('drafts.new');
  assert.equal(ctx.App.getState().docs.length, drafts + 1, 'File › New draft');

  ctx.choose('tools.palette');
  assert.equal(hidden(ctx, 'commandPalette'), false, 'Tools › Command palette…');
  press(ctx, { key: 'Escape' });

  ctx.choose('no.suchCommand');
  ctx.choose('open-md-never');
  await appDom.closeApp(ctx.dom);
});

test('Ctrl+= zooms in, as Ctrl+Shift+= does; each change says the level; the palette has the three (EL-16)', async function () {
  var ctx = await desktop();
  var ev = press(ctx, { key: '=', ctrlKey: true });
  assert.equal(ev.defaultPrevented, true);
  await wait();
  assert.deepEqual(windowActions(ctx, 'zoomIn'), ['zoomIn'], 'Ctrl+= zooms in');
  assert.match(toasts(ctx), /Zoom 110 %/);

  press(ctx, { key: '+', ctrlKey: true, shiftKey: true });
  await wait();
  assert.equal(windowActions(ctx, 'zoomIn').length, 2, 'and so does Ctrl+Shift+=');

  press(ctx, { key: '-', ctrlKey: true });
  await wait();
  assert.deepEqual(windowActions(ctx, 'zoomOut'), ['zoomOut']);
  assert.match(toasts(ctx), /Zoom 90 %/);

  press(ctx, { key: '0', ctrlKey: true });
  await wait();
  assert.deepEqual(windowActions(ctx, 'resetZoom'), ['resetZoom']);
  assert.match(toasts(ctx), /Zoom 100 %/);

  ctx.choose('view.zoomIn');
  await wait();
  assert.equal(windowActions(ctx, 'zoomIn').length, 3, 'View › Zoom in');

  press(ctx, { key: 'k', ctrlKey: true });
  var input = ctx.doc.getElementById('paletteInput');
  input.value = 'zoom';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var listed = Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList [role="option"]'), function (o) { return o.textContent; });
  ['Zoom in', 'Zoom out', 'Actual size'].forEach(function (label) {
    assert.ok(listed.some(function (t) { return t.indexOf(label) !== -1; }), label + ' is in the palette: ' + listed.join(' | '));
  });
  await appDom.closeApp(ctx.dom);
});

test('the keys only the desktop window answers: Ctrl+N, Ctrl+comma, Ctrl+P and F11; a browser keeps them', async function () {
  var ctx = await desktop();
  var drafts = ctx.App.getState().docs.length;
  assert.equal(press(ctx, { key: 'n', ctrlKey: true }).defaultPrevented, true);
  assert.equal(ctx.App.getState().docs.length, drafts + 1, 'Ctrl+N starts a draft');
  press(ctx, { key: ',', ctrlKey: true });
  assert.equal(hidden(ctx, 'settingsModal'), false, 'Ctrl+, opens Settings');
  click(ctx, 'closeSettingsBtn');
  press(ctx, { key: 'p', ctrlKey: true });
  assert.deepEqual(windowActions(ctx, 'print'), ['print'], 'Ctrl+P prints');
  press(ctx, { key: 'F11' });
  assert.deepEqual(windowActions(ctx, 'toggleFullScreen'), ['toggleFullScreen'], 'F11 is full screen');
  await appDom.closeApp(ctx.dom);

  var page = appDom.open({ width: 1400 });
  await page.App.getState().recoveryReady;
  var before = page.App.getState().docs.length;
  assert.equal(press(page, { key: 'n', ctrlKey: true }).defaultPrevented, false, 'in a browser Ctrl+N is the browser\'s');
  assert.equal(press(page, { key: '=', ctrlKey: true }).defaultPrevented, false, 'and so is its zoom');
  assert.equal(page.App.getState().docs.length, before);
  press(page, { key: 'k', ctrlKey: true });
  var input = page.doc.getElementById('paletteInput');
  input.value = 'zoom in';
  input.dispatchEvent(new page.win.Event('input', { bubbles: true }));
  var listed = Array.prototype.map.call(page.doc.querySelectorAll('#paletteList [role="option"]'), function (o) { return o.textContent; });
  assert.ok(!listed.some(function (t) { return /^Zoom in/.test(t); }), 'the palette offers no zoom where the browser has its own');
  press(page, { key: 'Escape' });
  var printed = false;
  page.win.print = function () { printed = true; };
  page.App.runCommand(Commands.COMMANDS.filter(function (c) { return c.id === 'file.print'; })[0]);
  assert.equal(printed, true, 'Print from the palette is the browser\'s print there');
  await appDom.closeApp(page.dom);
});

test('the day\'s goal goes to the taskbar icon as a fraction while the goal bar is on, and is cleared when met or off (EE-05)', async function () {
  var ctx = await desktop();
  assert.deepEqual(windowActions(ctx, 'goalProgress'), [], 'no goal bar, nothing said');

  function setGoal(value) {
    var input = ctx.doc.getElementById('settingDailyGoal');
    input.value = String(value);
    input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  }
  function setBar(on) {
    var input = ctx.doc.getElementById('settingGoalBar');
    input.checked = on;
    input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  }
  async function type(text) {
    var p = editable(ctx, 'The boats');
    p.textContent = text;
    p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await wait(350);
  }
  function last() { return windowActions(ctx, 'goalProgress').slice(-1)[0]; }

  ctx.doc.getElementById('settingsBtn').click();
  setGoal(8);
  await wait();
  assert.deepEqual(windowActions(ctx, 'goalProgress'), [], 'a goal alone shows no bar, here or on the icon');
  setBar(true);
  await wait();
  assert.deepEqual(last(), ['goalProgress', { fraction: 0 }]);

  await type('The boats came in late at dusk.');
  assert.deepEqual(last(), ['goalProgress', { fraction: 0.25 }], '2 of 8 words');
  var said = windowActions(ctx, 'goalProgress').length;
  ctx.win.dispatchEvent(new ctx.win.Event('focus'));
  await wait();
  assert.equal(windowActions(ctx, 'goalProgress').length, said, 'the same fraction is not said twice');

  await type('The boats came in late at dusk, and the gulls followed them home.');
  assert.deepEqual(last(), ['goalProgress', { fraction: -1 }], 'the goal met: the icon is cleared');

  setGoal(40);
  await wait();
  assert.deepEqual(last(), ['goalProgress', { fraction: 0.2 }], 'a larger goal is under way again');
  setBar(false);
  await wait();
  assert.deepEqual(last(), ['goalProgress', { fraction: -1 }], 'the goal bar off: cleared');
  Object.keys(last()[1]).forEach(function (k) { assert.equal(k, 'fraction', 'the fraction is all that crosses'); });
  await appDom.closeApp(ctx.dom);
});

test('the page\'s right-click menu has no Reload or Inspect, packaged or from a checkout (EL-13, ED-16)', async function () {
  for (var developer of [false, true]) {
    var ctx = await desktop({ windowState: { developer: developer } });
    assert.equal(ctx.doc.getElementById('ctxReloadBtn'), null);
    assert.equal(ctx.doc.getElementById('ctxInspectBtn'), null);
    assert.doesNotMatch(ctx.doc.getElementById('contextMenu').textContent, /Reload|Inspect/);
    await appDom.closeApp(ctx.dom);
  }
});
