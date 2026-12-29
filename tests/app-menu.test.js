'use strict';

// The desktop app's menus as Electron templates (stream #259, slice D6: EL-10, EL-11, EL-13;
// ADR 0060): the page's description is checked as data, drawn with access keys, and a command
// chosen goes back to the page by its id. Main's own items never come from the page.
var test = require('node:test');
var assert = require('node:assert/strict');
var appMenu = require('../electron/app-menu.js');
var Commands = require('../src/commands.js');
var MenuBar = require('../src/menu-bar.js');

function own(extra) {
  var o = { sent: [], recent: [{ label: 'report.md' }], developer: false };
  o.send = function (id) { o.sent.push(id); };
  return Object.assign(o, extra);
}

function top(template, label) {
  return template.filter(function (m) { return m.label.replace(/&/g, '') === label; })[0];
}

function flat(items) {
  return items.reduce(function (all, i) { return all.concat(Array.isArray(i.submenu) && !i.role ? [i].concat(flat(i.submenu)) : [i]); }, []);
}

function row(template, plainLabel) {
  return flat(template).filter(function (i) { return i.label && i.label.replace(/&(.)/g, '$1') === plainLabel; })[0];
}

function fromRegistry(ticks, o) {
  var sent = JSON.parse(JSON.stringify(MenuBar.describe(Commands, ticks || {})));
  return appMenu.template(appMenu.clean(sent), o || own());
}

test('a shortcut becomes an accelerator; anything that is not one becomes nothing', function () {
  assert.equal(appMenu.accelerator('Mod+Shift+S'), 'CmdOrCtrl+Shift+S');
  assert.equal(appMenu.accelerator('Mod+='), 'CmdOrCtrl+=');
  assert.equal(appMenu.accelerator('Mod+,'), 'CmdOrCtrl+,');
  assert.equal(appMenu.accelerator("Mod+'"), "CmdOrCtrl+'");
  assert.equal(appMenu.accelerator('Alt+['), 'Alt+[');
  assert.equal(appMenu.accelerator('Mod+Enter'), 'CmdOrCtrl+Enter');
  assert.equal(appMenu.accelerator('F11'), 'F11');
  ['', undefined, 'S', 'Mod+', 'Mod+Mod+S', 'Ctrl+S', 'Mod+Shift', 'Mod+Tab', 'Mod+ab', 'F13', 'Mod+S+Q', { keys: 1 }].forEach(function (bad) {
    assert.equal(appMenu.accelerator(bad), '', JSON.stringify(bad));
  });
  Commands.COMMANDS.forEach(function (c) {
    Commands.allKeys(c).concat(c.desktopKeys || []).forEach(function (k) {
      assert.ok(appMenu.accelerator(k), c.id + ': ' + k + ' can be shown in the menu bar');
    });
  });
});

test('the registry\'s menu is drawn: File, Edit, View, Tools, Help, each with an access key, one name and one shortcut each', function () {
  var template = fromRegistry();
  assert.deepEqual(template.map(function (m) { return m.label; }), ['&File', '&Edit', '&View', '&Tools', '&Help']);
  var open = row(template, 'Open .md…');
  assert.equal(open.label, '&Open .md…');
  assert.equal(open.accelerator, 'CmdOrCtrl+O');
  assert.equal(open.registerAccelerator, false, 'the page answers Ctrl+O itself: the menu only shows it');
  assert.equal(row(template, 'Redo').accelerator, 'CmdOrCtrl+Y');
  assert.equal(row(template, 'Outline & reorder').label, 'Ou&tline && reorder', 'an ampersand in a name is shown, not taken for an access key (its letter moved on when Sources joined View)');
  var fullScreen = row(template, 'Full screen');
  assert.equal(fullScreen.accelerator, 'F11');
  assert.equal(fullScreen.registerAccelerator, true, 'a function key alone is the menu\'s to answer');
  assert.equal(row(template, 'Image…').accelerator, undefined);
  assert.deepEqual(top(template, 'Help').submenu.map(function (i) { return i.label || '-'; }),
    ['&Tour of the controls', 'Tutorial &draft', '&Shortcuts', '-', '&About drafti.ng']);
  assert.deepEqual(top(template, 'File').submenu.map(function (i) { return i.label || i.role || '-'; }), [
    '&New draft', '&Open .md…', 'Open &Recent', '&Save', 'Save &as…', '-', '&Export', '&Publish…', '-', 'Pr&int…', '-', 'Se&ttings…', '-', '&Quit'
  ]);
  top(template, 'File').submenu.concat(top(template, 'Edit').submenu, top(template, 'View').submenu).forEach(function (i) {
    if (i.label) assert.match(i.label.replace(/&&/g, ''), /&[A-Za-z0-9]/, i.label + ' has an access key');
  });
  [top(template, 'File'), top(template, 'Edit'), top(template, 'View'), top(template, 'Tools'), top(template, 'Help')].forEach(function (m) {
    var keys = m.submenu.filter(function (i) { return i.label; }).map(function (i) { return /&([A-Za-z0-9])/.exec(i.label.replace(/&&/g, ''))[1].toLowerCase(); });
    assert.equal(new Set(keys).size, keys.length, m.label + ': no access key twice (' + keys.join('') + ')');
  });
});

test('choosing a command tells the page its id; Edit › Undo and Redo are the app\'s own, not the browser\'s (EL-10)', function () {
  var o = own();
  var template = fromRegistry({}, o);
  var undo = row(template, 'Undo');
  var redo = row(template, 'Redo');
  assert.equal(undo.role, undefined);
  assert.equal(redo.role, undefined);
  undo.click();
  redo.click();
  row(template, 'Markdown (.md)').click();
  row(template, 'About drafti.ng').click();
  assert.deepEqual(o.sent, ['edit.undo', 'edit.redo', 'export.md', 'help.about']);
});

test('toggles are checkboxes with their tick, and the view modes radios', function () {
  var template = fromRegistry({ lab: true, modeReview: true });
  assert.deepEqual([row(template, 'Lab').type, row(template, 'Lab').checked], ['checkbox', true]);
  assert.deepEqual([row(template, 'Overflow').type, row(template, 'Overflow').checked], ['checkbox', false]);
  assert.deepEqual([row(template, 'Review').type, row(template, 'Review').checked], ['radio', true]);
  assert.deepEqual([row(template, 'Write').type, row(template, 'Write').checked], ['radio', false]);
  assert.equal(row(template, 'Save').type, undefined);
});

test('main\'s own items are made here: Open Recent from its list, the clipboard\'s as roles, Quit', function () {
  var o = own();
  var template = fromRegistry({}, o);
  assert.equal(row(template, 'Open Recent').submenu, o.recent);
  assert.deepEqual(top(template, 'Edit').submenu.filter(function (i) { return i.role; }), [
    { role: 'cut', label: '&Cut' },
    { role: 'copy', label: 'C&opy' },
    { role: 'paste', label: '&Paste' },
    { role: 'pasteAndMatchStyle', label: 'Paste &as plain text' },
    { role: 'selectAll', label: '&Select all' }
  ]);
  assert.deepEqual(flat(template).filter(function (i) { return i.role === 'quit'; }), [{ role: 'quit', label: '&Quit' }]);
  var windows = fromRegistry({}, own({ quitLabel: 'Exit' }));
  assert.deepEqual(flat(windows).filter(function (i) { return i.role === 'quit'; }), [{ role: 'quit', label: 'E&xit' }], 'Exit on Windows');
});

test('Reload and Developer Tools are in View only outside the packaged app (EL-13)', function () {
  function devRoles(template) {
    return flat(template).map(function (i) { return i.role; }).filter(function (r) { return r === 'reload' || r === 'toggleDevTools'; });
  }
  assert.deepEqual(devRoles(fromRegistry({}, own({ developer: false }))), []);
  assert.deepEqual(devRoles(fromRegistry({}, own({ developer: true }))), ['reload', 'toggleDevTools']);
  assert.deepEqual(devRoles(appMenu.template(null, own({ developer: false }))), [], 'nor before the page has sent its menu');
  assert.equal(appMenu.developerTools(true, ['Write_On.exe']), false, 'the packaged app');
  assert.equal(appMenu.developerTools(true, ['Write_On.exe', '--dev']), true, 'started with --dev');
  assert.equal(appMenu.developerTools(false, ['electron', '.']), true, 'run from the checkout');
  assert.equal(appMenu.developerTools(true), false);
});

test('before the page has sent its menu there is a short one: Open Recent, Quit and the clipboard', function () {
  var o = own();
  var template = appMenu.template(null, o);
  assert.deepEqual(template.map(function (m) { return m.label; }), ['&File', '&Edit', '&View']);
  assert.equal(row(template, 'Open Recent').submenu, o.recent);
  assert.deepEqual(top(template, 'View').submenu, []);
});

test('the page\'s menu is taken as data: only labels, shortcuts, ids and ticks are kept', function () {
  var cleaned = appMenu.clean([{
    label: ' File\n ',
    click: 'require("child_process")',
    items: [
      { id: 'file.open', label: 'Open', keys: 'Mod+O', click: 'x', role: 'quit', submenu: [], enabled: false },
      { id: 'file.save', label: 'Save', keys: 'Ctrl+Alt+Delete' },
      { id: 'view.lab', label: 'Lab', checked: true, radio: 'yes' },
      { id: 'view.modeWrite', label: 'Write', checked: false, radio: true },
      { id: 'view.x', label: 'No tick', checked: 'true', radio: true },
      { id: '../../etc', label: 'bad id' },
      { id: 'file.none' },
      { id: 'file.long', label: new Array(200).join('x') },
      { main: 'quit', role: 'reload' },
      { main: 'cut', label: 'Cut', keys: 'Mod+X' },
      { main: 'shell', label: 'Shell' },
      { role: 'toggleDevTools' },
      { separator: true },
      { label: 'Export', items: [{ id: 'export.md', label: 'Markdown' }, { label: 'Deeper', items: [{ id: 'a.b', label: 'c' }] }] },
      null, 'text', 7
    ]
  }, { label: 'Empty', items: [] }, { label: '', items: [{ id: 'a.b', label: 'c' }] }, { items: [] }, 'File', null]);
  assert.deepEqual(cleaned, [{
    label: 'File',
    items: [
      { id: 'file.open', label: 'Open', keys: 'Mod+O' },
      { id: 'file.save', label: 'Save' },
      { id: 'view.lab', label: 'Lab', checked: true },
      { id: 'view.modeWrite', label: 'Write', checked: false, radio: true },
      { id: 'view.x', label: 'No tick' },
      { id: 'file.long', label: new Array(61).join('x') },
      { main: 'quit' },
      { main: 'cut', label: 'Cut', keys: 'Mod+X' },
      { separator: true },
      { label: 'Export', items: [{ id: 'export.md', label: 'Markdown' }] }
    ]
  }]);
  [undefined, null, 'menu', {}, [], [{ label: 'File' }], [null]].forEach(function (bad) {
    assert.equal(appMenu.clean(bad), null, JSON.stringify(bad));
  });
  assert.equal(appMenu.clean(new Array(20).fill({ label: 'M', items: [{ separator: true }] })).length, 8, 'no more menus than a bar holds');
  var many = [];
  for (var n = 0; n < 100; n += 1) many.push({ separator: true });
  assert.equal(appMenu.clean([{ label: 'M', items: many }])[0].items.length, 40);
  var o = own();
  var drawn = appMenu.template(cleaned, o);
  assert.equal(JSON.stringify(drawn).indexOf('child_process'), -1);
  assert.deepEqual(flat(drawn).map(function (i) { return i.role; }).filter(Boolean), ['quit', 'cut'], 'no role but main\'s own');
  assert.equal(row(drawn, 'Save').accelerator, undefined, 'a shortcut that is not one is not shown');
});

test('a menu with more items than letters leaves the last without an access key', function () {
  var items = ['a', 'a', 'A', '…'].map(function (label, n) { return { id: 'x.y', label: label + (n === 3 ? '' : '') }; });
  var drawn = appMenu.template(appMenu.clean([{ label: 'M', items: items }]), own())[0].submenu;
  assert.deepEqual(drawn.map(function (i) { return i.label; }), ['&a', 'a', 'A', '…']);
});

test('the native right-click menu: Undo and Redo are the app\'s own; Reload and Inspect only outside the packaged app', function () {
  var o = own({ replaced: [], added: [], inspected: [] });
  o.replaceMisspelling = function (s) { o.replaced.push(s); };
  o.addWord = function (w) { o.added.push(w); };
  o.inspect = function (x, y) { o.inspected.push([x, y]); };
  var shipped = appMenu.contextTemplate({ x: 10.4, y: 20.6 }, o);
  assert.deepEqual(shipped.map(function (i) { return i.label || i.role || '-'; }),
    ['Undo', 'Redo', '-', 'cut', 'copy', 'paste', 'pasteAndMatchStyle', 'delete', 'selectAll', '-', 'togglefullscreen']);
  shipped[0].click();
  shipped[1].click();
  assert.deepEqual(o.sent, ['edit.undo', 'edit.redo']);

  var dev = appMenu.contextTemplate({ x: 10.4, y: 20.6 }, Object.assign(o, { developer: true }));
  assert.deepEqual(dev.slice(-3).map(function (i) { return i.label || i.role || '-'; }), ['-', 'reload', 'Inspect Element']);
  dev[dev.length - 1].click();
  assert.deepEqual(o.inspected, [[10, 21]]);
  appMenu.contextTemplate(undefined, o).slice(-1)[0].click();
  assert.deepEqual(o.inspected[1], [0, 0]);

  var spelt = appMenu.contextTemplate({ dictionarySuggestions: ['one', 'two', 'three', 'four', 'five', 'six'], misspelledWord: 'wun' }, o);
  assert.deepEqual(spelt.slice(0, 7).map(function (i) { return i.label || '-'; }), ['one', 'two', 'three', 'four', 'five', 'Add "wun" to Dictionary', '-']);
  spelt[1].click();
  spelt[5].click();
  assert.deepEqual([o.replaced, o.added], [['two'], ['wun']]);
  var noWord = appMenu.contextTemplate({ dictionarySuggestions: ['one'] }, o);
  assert.deepEqual(noWord.slice(0, 2).map(function (i) { return i.label || '-'; }), ['one', '-']);
  assert.equal(appMenu.contextTemplate({ dictionarySuggestions: [] }, o)[0].label, 'Undo');
});
