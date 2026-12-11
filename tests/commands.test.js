'use strict';

// The command registry behind the palette and the global shortcuts (slice 5 of
// docs/reviews/2026-12-11-ui-slices.md): one entry per action, its shortcut shown per platform,
// fuzzy matching and grouping for the palette, and which command a key press means.
var test = require('node:test');
var assert = require('node:assert/strict');
var Commands = require('../src/commands.js');

function key(k, mods) {
  var m = mods || {};
  return { key: k, ctrlKey: Boolean(m.ctrl), metaKey: Boolean(m.meta), shiftKey: Boolean(m.shift), altKey: Boolean(m.alt) };
}

test('every command is registered once, in a known group, with a control to run it', function () {
  var ids = Commands.COMMANDS.map(function (c) { return c.id; });
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  Commands.COMMANDS.forEach(function (c) {
    assert.ok(Commands.GROUPS.indexOf(c.group) !== -1, c.id + ' has a known group');
    assert.ok(c.label, c.id + ' has a label');
    assert.ok(Array.isArray(c.controls) && c.controls.length > 0, c.id + ' names the controls it clicks');
  });
  var keys = Commands.COMMANDS.filter(function (c) { return c.keys; }).map(function (c) { return c.keys; });
  assert.equal(new Set(keys).size, keys.length, 'no two commands share a shortcut');
  assert.deepEqual(Commands.GROUPS, ['Actions', 'Drafts', 'Settings', 'Publish']);
});

test('a shortcut reads Ctrl+… on Windows and Linux, and as macOS symbols on a Mac', function () {
  assert.equal(Commands.keyLabel('Mod+Shift+S', false), 'Ctrl+Shift+S');
  assert.equal(Commands.keyLabel('Mod+O', false), 'Ctrl+O');
  assert.equal(Commands.keyLabel('Mod+Shift+S', true), '⇧⌘S');
  assert.equal(Commands.keyLabel('Mod+K', true), '⌘K');
  assert.equal(Commands.keyLabel('', false), '');
  assert.equal(Commands.keyLabel(undefined, true), '');
});

test('Mac is told apart from the rest by the platform string', function () {
  assert.equal(Commands.isMac('MacIntel'), true);
  assert.equal(Commands.isMac('iPad'), true);
  assert.equal(Commands.isMac('Win32'), false);
  assert.equal(Commands.isMac(undefined), false);
});

test('a key press finds its command: Ctrl or Cmd, Shift exactly, never with Alt', function () {
  var list = Commands.COMMANDS;
  assert.equal(Commands.forKey(list, key('s', { ctrl: true })).id, 'file.save');
  assert.equal(Commands.forKey(list, key('S', { meta: true, shift: true })).id, 'file.saveAs');
  assert.equal(Commands.forKey(list, key('L', { ctrl: true, shift: true })).id, 'view.lab');
  assert.equal(Commands.forKey(list, key('s')), null, 'no modifier');
  assert.equal(Commands.forKey(list, key('s', { ctrl: true, alt: true })), null, 'Alt is something else');
  assert.equal(Commands.forKey(list, key('q', { ctrl: true })), null, 'nothing registered');
  assert.equal(Commands.forKey(list, { ctrlKey: true }), null, 'no key at all');
});

test('the palette opens on Ctrl+K or Cmd+K, and on nothing else', function () {
  assert.equal(Commands.isPaletteKey(key('k', { ctrl: true })), true);
  assert.equal(Commands.isPaletteKey(key('K', { meta: true })), true);
  assert.equal(Commands.isPaletteKey(key('k', { ctrl: true, shift: true })), false);
  assert.equal(Commands.isPaletteKey(key('k')), false);
  assert.equal(Commands.isPaletteKey(key('k', { ctrl: true, alt: true })), false);
});

test('fuzzy matching takes letters in order, and ranks word starts and runs higher', function () {
  assert.equal(Commands.score('', 'Save'), 0);
  assert.equal(Commands.score('xyz', 'Save'), null);
  assert.equal(Commands.score('vas', 'Save'), null, 'letters out of order');
  assert.ok(Commands.score('sa', 'Save as…') > Commands.score('sa', 'Close all'), 'a run at the start beats scattered letters');
  assert.ok(Commands.score('oo', 'Overflow open') > Commands.score('oo', 'Spoon'), 'word starts count');
  assert.ok(Commands.score('SAVE', 'save') !== null, 'case is ignored');
});

test('search groups the matches in a fixed order, best first, with each command\'s words', function () {
  var list = [
    { id: 'a', group: 'Publish', label: 'Post to LinkedIn', controls: ['x'] },
    { id: 'b', group: 'Actions', label: 'Save as…', keys: 'Mod+Shift+S', controls: ['x'] },
    { id: 'c', group: 'Actions', label: 'Save', keys: 'Mod+S', controls: ['x'] },
    { id: 'd', group: 'Settings', label: 'Spellcheck', words: 'spelling dictionary', controls: ['x'] }
  ];
  var all = Commands.search(list, '');
  assert.deepEqual(all.map(function (g) { return g.group; }), ['Actions', 'Settings', 'Publish'], 'empty groups are left out');
  assert.deepEqual(all[0].items.map(function (c) { return c.id; }), ['b', 'c'], 'no query keeps the registry order');

  var saves = Commands.search(list, 'save');
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].items.map(function (c) { return c.id; }), ['c', 'b'], 'the closer match first');

  assert.deepEqual(Commands.search(list, 'dictionary')[0].items.map(function (c) { return c.id; }), ['d'], 'extra words are searched');
  assert.deepEqual(Commands.search(list, 'qqq'), []);
});

test('each draft becomes a command in Drafts, the current one marked', function () {
  var drafts = Commands.draftCommands([{ id: 'd1', title: 'Harbour' }, { id: 'd2', title: '' }], 'd2');
  assert.deepEqual(drafts, [
    { id: 'draft:d1', group: 'Drafts', label: 'Harbour', hint: '', draftId: 'd1' },
    { id: 'draft:d2', group: 'Drafts', label: 'Untitled', hint: 'current', draftId: 'd2' }
  ]);
  assert.deepEqual(Commands.draftCommands(null, 'x'), []);
});

test('a flat list of the results gives each its place for the arrow keys', function () {
  var groups = [{ group: 'Actions', items: [{ id: 'a' }, { id: 'b' }] }, { group: 'Drafts', items: [{ id: 'c' }] }];
  assert.deepEqual(Commands.flatten(groups).map(function (c) { return c.id; }), ['a', 'b', 'c']);
  assert.equal(Commands.step(0, 1, 3), 1);
  assert.equal(Commands.step(2, 1, 3), 0, 'Down from the last wraps to the first');
  assert.equal(Commands.step(0, -1, 3), 2, 'Up from the first wraps to the last');
  assert.equal(Commands.step(0, 1, 0), -1, 'nothing to choose');
});
