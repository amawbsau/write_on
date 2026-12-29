'use strict';

// The desktop app's menu bar, described from the command registry (stream #259, slice D6: EL-11;
// ADR 0060): one name and one shortcut for each command, ticks for toggles, and nothing but data.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var JSDOM = require('jsdom').JSDOM;
var Commands = require('../src/commands.js');
var MenuBar = require('../src/menu-bar.js');

function menu(described, label) {
  return described.filter(function (m) { return m.label === label; })[0];
}

function flat(items) {
  return items.reduce(function (all, item) { return all.concat(item.items ? flat(item.items) : [item]); }, []);
}

function item(described, id) {
  return flat(described).filter(function (i) { return i.id === id; })[0];
}

test('the bar is File, Edit, View, Tools, Help, and every item is a registered command or one the desktop app owns', function () {
  var described = MenuBar.describe(Commands, {});
  assert.deepEqual(described.map(function (m) { return m.label; }), ['File', 'Edit', 'View', 'Tools', 'Help']);
  var ids = MenuBar.commandIds();
  assert.equal(new Set(ids).size, ids.length, 'no command is in the bar twice');
  ids.forEach(function (id) {
    assert.ok(Commands.COMMANDS.some(function (c) { return c.id === id; }), id + ' is registered');
  });
  assert.deepEqual(flat(described).filter(function (i) { return i.main; }).map(function (i) { return i.main; }),
    ['recent', 'quit', 'cut', 'copy', 'paste', 'pastePlain', 'selectAll', 'developer']);
});

test('each command has the registry\'s menu name and its one shortcut', function () {
  var described = MenuBar.describe(Commands, {});
  assert.deepEqual(item(described, 'file.open'), { id: 'file.open', label: 'Open .md…', keys: 'Mod+O' });
  assert.deepEqual(item(described, 'export.md'), { id: 'export.md', label: 'Markdown (.md)', keys: 'Mod+Shift+E' });
  assert.deepEqual(item(described, 'edit.redo'), { id: 'edit.redo', label: 'Redo', keys: 'Mod+Y' }, 'Ctrl+Y, as the page says');
  assert.deepEqual(item(described, 'tools.outline'), { id: 'tools.outline', label: 'Outline & reorder', keys: 'Mod+Shift+X', checked: false });
  assert.deepEqual(item(described, 'view.focus'), { id: 'view.focus', label: 'Focus mode', keys: 'Mod+Shift+M', checked: false });
  assert.deepEqual(item(described, 'drafts.new'), { id: 'drafts.new', label: 'New draft', keys: 'Mod+N' }, 'a key the desktop window alone answers');
  assert.deepEqual(item(described, 'settings.open'), { id: 'settings.open', label: 'Settings…', keys: 'Mod+,' });
  assert.deepEqual(item(described, 'view.zoomIn'), { id: 'view.zoomIn', label: 'Zoom in', keys: 'Mod+=' });
  assert.deepEqual(item(described, 'view.fullScreen'), { id: 'view.fullScreen', label: 'Full screen', keys: 'F11' });
  assert.deepEqual(item(described, 'insert.image'), { id: 'insert.image', label: 'Image…' });
  assert.deepEqual(item(described, 'block.menu'), { id: 'block.menu', label: 'Paragraph actions…', keys: 'Alt+Enter' }, 'the paragraph\'s menu, by its key (P5)');
});

test('what the review found missing is there: Help, Find, Replace, Print, Settings, the Library and the palette', function () {
  var described = MenuBar.describe(Commands, {});
  assert.deepEqual(menu(described, 'Help').items.map(function (i) { return i.label || '-'; }),
    ['Tour of the controls', 'Tutorial draft', 'Shortcuts', '-', 'About drafti.ng']);
  ['edit.find', 'edit.replace', 'file.print', 'settings.open', 'drafts.show', 'tools.palette', 'tools.readAloud'].forEach(function (id) {
    assert.ok(item(described, id), id + ' is in the bar');
  });
  assert.equal(item(described, 'tools.palette').keys, 'Mod+K');
});

test('a toggle that is on is ticked; the view modes are a radio group', function () {
  var described = MenuBar.describe(Commands, { lab: true, modeEdits: true, focus: 1 });
  assert.equal(item(described, 'view.lab').checked, true);
  assert.equal(item(described, 'view.overflow').checked, false);
  assert.equal(item(described, 'view.focus').checked, true);
  assert.deepEqual(item(described, 'view.modeEdits'), { id: 'view.modeEdits', label: 'Edits', checked: true, radio: true });
  assert.deepEqual(item(described, 'view.modeWrite'), { id: 'view.modeWrite', label: 'Write', checked: false, radio: true });
  assert.equal(item(MenuBar.describe(Commands), 'view.lab').checked, false, 'with no ticks told, none is on');
  assert.equal('checked' in item(described, 'file.save'), false, 'a command that is no toggle has no tick');
});

test('Sources is in View after Overflow, and each is ticked for its own tab of the shared panel', function () {
  var view = menu(MenuBar.describe(Commands, { sources: true }), 'View').items.map(function (i) { return i.id || '-'; });
  assert.equal(view[view.indexOf('view.overflow') + 1], 'view.sources');
  var described = MenuBar.describe(Commands, { sources: true });
  assert.deepEqual(item(described, 'view.sources'), { id: 'view.sources', label: 'Sources', checked: true });
  assert.equal(item(described, 'view.overflow').checked, false);
});

test('the desktop app\'s own items carry the browser key\'s name where there is one', function () {
  var edit = menu(MenuBar.describe(Commands, {}), 'Edit').items;
  assert.deepEqual(edit.filter(function (i) { return i.main; }), [
    { main: 'cut', label: 'Cut', keys: 'Mod+X' },
    { main: 'copy', label: 'Copy', keys: 'Mod+C' },
    { main: 'paste', label: 'Paste', keys: 'Mod+V' },
    { main: 'pastePlain', label: 'Paste as plain text', keys: 'Mod+Shift+V' },
    { main: 'selectAll', label: 'Select all', keys: 'Mod+A' }
  ]);
  assert.deepEqual(menu(MenuBar.describe(Commands, {}), 'File').items.filter(function (i) { return i.main; }), [{ main: 'recent' }, { main: 'quit' }]);
});

test('the description is data only: it survives JSON unchanged', function () {
  var described = MenuBar.describe(Commands, { lab: true });
  assert.deepEqual(JSON.parse(JSON.stringify(described)), described);
});

test('one name in both: a command the page\'s File or Tools menu shows reads the same there as in the menu bar', function () {
  var doc = new JSDOM(fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8')).window.document;
  var checked = 0;
  MenuBar.commandIds().forEach(function (id) {
    var c = Commands.COMMANDS.filter(function (x) { return x.id === id; })[0];
    var control = c.controls.length === 1 ? doc.getElementById(c.controls[0]) : null;
    if (!control || !control.closest('#fileMenu, #toolsMenu')) return;
    checked += 1;
    assert.equal(control.querySelector('span').textContent, Commands.menuLabel(c), id + ' has one name');
  });
  assert.ok(checked >= 25, 'the page\'s menus were compared (' + checked + ')');
});
