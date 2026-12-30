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

test('every command is registered once, in a known group, with a control to click or an action to run', function () {
  var ids = Commands.COMMANDS.map(function (c) { return c.id; });
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  Commands.COMMANDS.forEach(function (c) {
    assert.ok(Commands.GROUPS.indexOf(c.group) !== -1, c.id + ' has a known group');
    assert.ok(c.label, c.id + ' has a label');
    assert.ok(Array.isArray(c.controls), c.id + ' lists its controls');
    assert.ok(c.controls.length > 0 || c.run, c.id + ' clicks a control or runs an action');
  });
  var keys = Commands.COMMANDS.reduce(function (all, c) { return all.concat(Commands.allKeys(c)); }, []);
  assert.equal(new Set(keys).size, keys.length, 'no two commands share a shortcut');
  assert.deepEqual(Commands.GROUPS, ['Actions', 'Library', 'Settings', 'Publish']);
});

test('a shortcut reads Ctrl+… on Windows and Linux, and as macOS symbols on a Mac', function () {
  assert.equal(Commands.keyLabel('Mod+Shift+S', false), 'Ctrl+Shift+S');
  assert.equal(Commands.keyLabel('Mod+O', false), 'Ctrl+O');
  assert.equal(Commands.keyLabel('Mod+Shift+S', true), '⇧⌘S');
  assert.equal(Commands.keyLabel('Mod+K', true), '⌘K');
  assert.equal(Commands.keyLabel('', false), '');
  assert.equal(Commands.keyLabel(undefined, true), '');
  assert.equal(Commands.keyLabel('Alt+]', false), 'Alt+]');
  assert.equal(Commands.keyLabel('Alt+[', true), '⌥[');
  assert.equal(Commands.keyLabel('Mod+Enter', false), 'Ctrl+Enter');
  // Return with U+FE0E, so iPadOS Safari draws it as text, not an emoji keycap (slice U11a, 4A).
  assert.equal(Commands.keyLabel('Mod+Enter', true), '⌘↩\uFE0E');
  assert.equal(Commands.keyLabel('Mod+Shift+/', true), '⇧⌘/');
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

test('the editing shortcuts are registered, each key once, with what they run', function () {
  var expected = {
    'Mod+Z': 'edit.undo', 'Mod+Y': 'edit.redo', 'Mod+Shift+Z': 'edit.redo',
    'Mod+/': 'alt.inline', 'Mod+Shift+/': 'alt.paragraph', 'Mod+Shift+G': 'edit.ghost',
    'Mod+Shift+O': 'edit.sweep', 'Mod+B': 'format.bold', 'Mod+I': 'format.italic', "Mod+'": 'format.quote',
    'Mod+Enter': 'alt.settle', 'Alt+[': 'alt.previous', 'Alt+]': 'alt.next'
  };
  Object.keys(expected).forEach(function (k) {
    var owner = Commands.COMMANDS.filter(function (c) { return Commands.allKeys(c).indexOf(k) !== -1; });
    assert.deepEqual(owner.map(function (c) { return c.id; }), [expected[k]], k + ' belongs to ' + expected[k]);
    assert.ok(owner[0].run, expected[k] + ' runs an action');
  });
});

test('a key press finds editing commands too: Alt with brackets, Enter, Shift+/ typed as ?', function () {
  var list = Commands.COMMANDS;
  var open = function () { return true; };
  assert.equal(Commands.forKey(list, key('z', { ctrl: true }), open).id, 'edit.undo');
  assert.equal(Commands.forKey(list, key('Z', { meta: true, shift: true }), open).id, 'edit.redo');
  assert.equal(Commands.forKey(list, key('y', { ctrl: true }), open).id, 'edit.redo');
  assert.equal(Commands.forKey(list, key('/', { ctrl: true }), open).id, 'alt.inline');
  assert.equal(Commands.forKey(list, key('/', { ctrl: true, shift: true }), open).id, 'alt.paragraph');
  assert.equal(Commands.forKey(list, key('?', { ctrl: true, shift: true }), open).id, 'alt.paragraph', 'Shift+/ arrives as ?');
  assert.equal(Commands.forKey(list, key('Enter', { ctrl: true }), open).id, 'alt.settle');
  assert.equal(Commands.forKey(list, key(']', { alt: true })).id, 'alt.next');
  assert.equal(Commands.forKey(list, { key: '\u2018', code: 'BracketRight', altKey: true }).id, 'alt.next', 'Option+] on a Mac');
  assert.equal(Commands.forKey(list, { key: '\u201c', code: 'BracketLeft', altKey: true }).id, 'alt.previous');
  assert.equal(Commands.forKey(list, key('x', { alt: true })), null, 'Alt with anything else is no command');
});

test('a command with a when runs only when the app says so', function () {
  var list = Commands.COMMANDS;
  var asked = [];
  var never = function (name) { asked.push(name); return false; };
  assert.equal(Commands.forKey(list, key('z', { ctrl: true }), never), null, 'nothing to undo, or in a form field');
  assert.deepEqual(asked, ['canUndo']);
  assert.equal(Commands.forKey(list, key('b', { ctrl: true }), never), null);
  assert.equal(Commands.forKey(list, key('Enter', { ctrl: true }), never), null);
  assert.equal(Commands.forKey(list, key('z', { ctrl: true })), null, 'with nobody to answer, a when is false');
  assert.equal(Commands.forKey(list, key('s', { ctrl: true }), never).id, 'file.save', 'a command without a when always runs');
});

test('the palette lists the editing commands that make sense without the keyboard', function () {
  var listed = Commands.COMMANDS.filter(Commands.inPalette).map(function (c) { return c.id; });
  ['edit.undo', 'edit.redo', 'edit.ghost', 'edit.sweep', 'alt.inline', 'file.save'].forEach(function (id) {
    assert.ok(listed.indexOf(id) !== -1, id + ' is in the palette');
  });
  ['alt.paragraph', 'format.bold', 'format.italic', 'format.quote', 'alt.settle', 'alt.next', 'alt.previous'].forEach(function (id) {
    assert.equal(listed.indexOf(id), -1, id + ' is keyboard only');
  });
  var undo = Commands.COMMANDS.filter(function (c) { return c.id === 'edit.undo'; })[0];
  assert.equal(undo.group, 'Actions');
});

test('a command that needs a setting is in the palette only while that setting is on (the starter, K6)', function () {
  var starter = Commands.COMMANDS.filter(function (c) { return c.id === 'tools.starter'; })[0];
  assert.deepEqual(starter.controls, ['menuStarter']);
  assert.equal(starter.needs, 'starter');
  var off = Commands.paletteCommands(Commands.COMMANDS, { starter: false }).map(function (c) { return c.id; });
  var on = Commands.paletteCommands(Commands.COMMANDS, { starter: true }).map(function (c) { return c.id; });
  assert.equal(off.indexOf('tools.starter'), -1);
  assert.ok(on.indexOf('tools.starter') !== -1);
  assert.equal(on.indexOf('format.bold'), -1, 'keyboard-only commands stay out');
  assert.equal(on.length, off.length + 1);
  assert.equal(Commands.paletteCommands(Commands.COMMANDS).indexOf(starter), -1, 'no settings, no starter');
});

test('the shortcuts list has every registered command with a key, and its keys', function () {
  var list = [
    { id: 'a', label: 'Save', keys: 'Mod+S', controls: ['x'] },
    { id: 'b', label: 'Image', controls: ['x'] },
    { id: 'c', label: 'Redo', keys: 'Mod+Y', moreKeys: ['Mod+Shift+Z'], controls: [], run: 'redo' }
  ];
  assert.deepEqual(Commands.shortcuts(list), [
    { id: 'a', label: 'Save', keys: ['Mod+S'] },
    { id: 'c', label: 'Redo', keys: ['Mod+Y', 'Mod+Shift+Z'] }
  ]);
  assert.deepEqual(Commands.allKeys({ id: 'b' }), []);
});

// fq-43: a browser keeps these keys for itself, so its list leaves them out; the desktop window answers them.
test('in the desktop app the shortcuts list has the keys only its window answers too', function () {
  function keysOf(desktop) {
    var found = {};
    Commands.shortcuts(Commands.COMMANDS, desktop).forEach(function (s) { found[s.id] = s.keys; });
    return found;
  }
  var there = keysOf(true);
  assert.deepEqual([there['drafts.new'], there['file.print'], there['settings.open'], there['view.fullScreen']], [['Mod+N'], ['Mod+P'], ['Mod+,'], ['F11']]);
  assert.deepEqual([there['view.zoomIn'], there['view.zoomOut'], there['view.zoomReset']], [['Mod+='], ['Mod+-'], ['Mod+0']], 'each once: Ctrl+Shift+= is the same key');
  var browser = keysOf(false);
  Object.keys(there).forEach(function (id) {
    var cmd = Commands.COMMANDS.filter(function (c) { return c.id === id; })[0];
    assert.equal(id in browser, Boolean(cmd.keys), id);
  });
  assert.deepEqual(there['file.save'], browser['file.save']);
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
    { id: 'draft:d1', group: 'Library', label: 'Harbour', hint: '', draftId: 'd1' },
    { id: 'draft:d2', group: 'Library', label: 'Untitled', hint: 'current', draftId: 'd2' }
  ]);
  assert.deepEqual(Commands.draftCommands(null, 'x'), []);
});

test('a flat list of the results gives each its place for the arrow keys', function () {
  var groups = [{ group: 'Actions', items: [{ id: 'a' }, { id: 'b' }] }, { group: 'Library', items: [{ id: 'c' }] }];
  assert.deepEqual(Commands.flatten(groups).map(function (c) { return c.id; }), ['a', 'b', 'c']);
  assert.equal(Commands.step(0, 1, 3), 1);
  assert.equal(Commands.step(2, 1, 3), 0, 'Down from the last wraps to the first');
  assert.equal(Commands.step(0, -1, 3), 2, 'Up from the first wraps to the last');
  assert.equal(Commands.step(0, 1, 0), -1, 'nothing to choose');
});

test('the right-click and paragraph menus take their key labels from the registry', function () {
  var labels = Commands.keyLabels(Commands.COMMANDS);
  function keysFor(control) {
    return labels.filter(function (l) { return l.control === control; }).map(function (l) { return l.keys; });
  }
  assert.deepEqual(keysFor('ctxFlipAltBtn'), ['Alt+]'], 'a command it labels but does not click');
  assert.deepEqual(keysFor('blkFlipAltBtn'), ['Alt+]']);
  assert.deepEqual(keysFor('blkAddAltBtn'), ['Mod+Shift+/']);
  assert.deepEqual(keysFor('ctxSettleAltBtn'), ['Mod+Enter']);
  assert.deepEqual(keysFor('ctxGhostBtn'), ['Mod+Shift+G'], 'its main key only');
  assert.deepEqual(keysFor('ctxUndoBtn'), [], 'Undo has left the right-click menu (ED-16)');
  assert.deepEqual(keysFor('menuSaveMdAs'), ['Mod+Shift+S'], 'a control it clicks');
  assert.deepEqual(keysFor('ctxCopyBtn'), ['Mod+C'], "a key the browser answers itself");
  assert.deepEqual(keysFor('settingsBtn'), [], 'a command with no key labels nothing');
  var controls = labels.map(function (l) { return l.control; });
  assert.equal(new Set(controls).size, controls.length, 'each control is labelled once');
});

test("the browser's own keys are labelled but run nothing and are not in Settings' list", function () {
  Commands.BROWSER_KEYS.forEach(function (b) {
    assert.ok(b.keys && b.label, b.label + ' has a key');
  });
  // ED-16: the right-click menu keeps Cut, Copy and Paste; the others are only the desktop menu bar's.
  var labelled = Commands.BROWSER_KEYS.filter(function (b) { return b.labels; }).map(function (b) { return b.label; });
  assert.deepEqual(labelled, ['Cut', 'Copy', 'Paste']);
  var shortcuts = Commands.shortcuts(Commands.COMMANDS).map(function (s) { return s.label; });
  assert.equal(shortcuts.indexOf('Copy'), -1);
  assert.equal(Commands.forKey(Commands.COMMANDS, key('c', { ctrl: true })), null, 'Ctrl+C is left to the browser');
});

test('Quote has its own shortcut, Mod+\', free of the browser\'s keys, and labels its buttons (U5)', function () {
  var quote = Commands.COMMANDS.filter(function (c) { return c.id === 'format.quote'; })[0];
  assert.equal(quote.run, 'quote');
  assert.equal(quote.when, 'canQuote', 'in the page, not the source view or a form field');
  assert.equal(quote.keys, "Mod+'");
  assert.deepEqual(quote.labels, ['selQuoteBtn']);
  assert.equal(Commands.BROWSER_KEYS.filter(function (k) { return k.keys === quote.keys; }).length, 0);
  var open = function () { return true; };
  assert.equal(Commands.forKey(Commands.COMMANDS, key("'", { ctrl: true }), open).id, 'format.quote');
  assert.equal(Commands.forKey(Commands.COMMANDS, key("'", { meta: true }), open).id, 'format.quote');
  assert.equal(Commands.keyLabel("Mod+'", true), "\u2318'");
  assert.equal(Commands.keyLabel("Mod+'", false), "Ctrl+'");
  var listed = Commands.shortcuts(Commands.COMMANDS).filter(function (s) { return s.id === 'format.quote'; });
  assert.deepEqual(listed, [{ id: 'format.quote', label: 'Quote', keys: ["Mod+'"] }], 'shown in Settings\' Shortcuts');
  var labels = Commands.keyLabels(Commands.COMMANDS).filter(function (l) { return /QuoteBtn$/.test(l.control); });
  assert.deepEqual(labels, [{ control: 'selQuoteBtn', keys: "Mod+'" }]);
});

// Slice D6 (stream #259, ADR 0060): one name for a command in every menu, and the keys only the
// desktop window answers.
test('a command\'s name in a menu is its menu name where it has one, and the shortcut shown is its own or the desktop\'s first', function () {
  function cmd(id) { return Commands.COMMANDS.filter(function (c) { return c.id === id; })[0]; }
  assert.equal(Commands.menuLabel(cmd('export.md')), 'Markdown (.md)');
  assert.equal(Commands.menuLabel(cmd('file.save')), 'Save');
  assert.equal(Commands.shownKeys(cmd('file.save')), 'Mod+S');
  assert.equal(Commands.shownKeys(cmd('view.zoomIn')), 'Mod+=');
  assert.equal(Commands.shownKeys(cmd('insert.image')), '');
  assert.equal(Commands.shownKeys(cmd('tools.palette')), 'Mod+K', 'the palette\'s key is answered ahead of the registry; the menu still shows it');
  assert.equal(Commands.isPaletteKey(key('k', { ctrl: true })), true);
  assert.deepEqual(Commands.allKeys(cmd('tools.palette')), []);
  assert.equal(Commands.shownKeys({ id: 'x', desktopKeys: [] }), '');
});

test('the desktop window\'s keys find their commands: Ctrl+=, with Shift or the number pad\'s plus, Ctrl+N, Ctrl+comma, F11', function () {
  var list = Commands.COMMANDS;
  assert.equal(Commands.forDesktopKey(list, key('=', { ctrl: true })).id, 'view.zoomIn');
  assert.equal(Commands.forDesktopKey(list, key('+', { ctrl: true, shift: true })).id, 'view.zoomIn');
  assert.equal(Commands.forDesktopKey(list, key('+', { ctrl: true })).id, 'view.zoomIn', 'the number pad\'s plus');
  assert.equal(Commands.forDesktopKey(list, key('-', { ctrl: true })).id, 'view.zoomOut');
  assert.equal(Commands.forDesktopKey(list, key('0', { meta: true })).id, 'view.zoomReset');
  assert.equal(Commands.forDesktopKey(list, key('n', { ctrl: true })).id, 'drafts.new');
  assert.equal(Commands.forDesktopKey(list, key(',', { ctrl: true })).id, 'settings.open');
  assert.equal(Commands.forDesktopKey(list, key('p', { ctrl: true })).id, 'file.print');
  assert.equal(Commands.forDesktopKey(list, key('F11')).id, 'view.fullScreen');
  assert.equal(Commands.forDesktopKey(list, key('F11', { shift: true })), null);
  assert.equal(Commands.forDesktopKey(list, key('F5')), null);
  assert.equal(Commands.forDesktopKey(list, key('n')), null, 'a letter alone is typing');
  assert.equal(Commands.forDesktopKey(list, key('s', { ctrl: true })), null, 'Ctrl+S is every window\'s, not only the desktop\'s');
  assert.equal(Commands.forDesktopKey(list, {}), null);
  assert.equal(Commands.forKey(list, key('n', { ctrl: true })), null, 'in a browser Ctrl+N is not drafti.ng\'s');
  assert.equal(Commands.forKey(list, key('F11')), null);
  var desktop = list.reduce(function (all, c) { return all.concat(c.desktopKeys || []); }, []);
  var every = list.reduce(function (all, c) { return all.concat(Commands.allKeys(c)); }, desktop);
  assert.equal(new Set(every).size, every.length, 'no desktop key is another command\'s shortcut');
});

test('zoom is in the palette only in the desktop window; the palette command and About are registered', function () {
  var off = Commands.paletteCommands(Commands.COMMANDS, {}).map(function (c) { return c.id; });
  var on = Commands.paletteCommands(Commands.COMMANDS, { desktop: true }).map(function (c) { return c.id; });
  ['view.zoomIn', 'view.zoomOut', 'view.zoomReset'].forEach(function (id) {
    assert.equal(off.indexOf(id), -1);
    assert.ok(on.indexOf(id) !== -1, id);
  });
  ['help.about', 'help.shortcuts', 'file.print'].forEach(function (id) { assert.ok(off.indexOf(id) !== -1, id); });
  assert.equal(off.indexOf('tools.palette'), -1, 'the palette does not list itself');
});

test('"copy link" still finds the draft\'s link ahead of Copy for LinkedIn', function () {
  var found = Commands.flatten(Commands.search(Commands.COMMANDS, 'copy link')).map(function (c) { return c.id; });
  assert.ok(found.indexOf('draft.copyLink') < found.indexOf('export.linkedin'), found.join());
});

test('"Publish…" keeps its shortcut and is listed only where a draft can be published', function () {
  var publish = Commands.COMMANDS.filter(function (c) { return c.id === 'publish.page'; })[0];
  assert.equal(publish.label, 'Publish…');
  assert.equal(publish.keys, 'Mod+Shift+B');
  assert.equal(publish.when, 'canPublish');
  assert.deepEqual(publish.controls, ['publishModalBtn']);
  assert.ok(Commands.paletteCommands(Commands.COMMANDS, { publishable: true }).indexOf(publish) !== -1);
  assert.equal(Commands.paletteCommands(Commands.COMMANDS, { publishable: false }).indexOf(publish), -1);
  assert.equal(Commands.offered(Commands.COMMANDS, { publishable: false }).indexOf(publish), -1);
  assert.ok(Commands.offered(Commands.COMMANDS, {}).indexOf(publish) !== -1, 'a setting nobody named takes nothing away');
});

test('the commands that change the text are known, with their controls: a finished draft refuses them (OQ-09 B)', function () {
  var changing = Commands.COMMANDS.filter(Commands.changesText).map(function (c) { return c.id; });
  ['insert.image', 'insert.drawing', 'insert.table', 'insert.citation', 'insert.equation', 'notes.side', 'notes.margin', 'notes.fullwidth',
    'alt.inline', 'alt.paragraph', 'alt.settle', 'alt.previous', 'alt.next', 'format.bold', 'format.italic', 'format.quote', 'format.link',
    'block.menu', 'edit.replace', 'edit.undo', 'edit.redo', 'edit.ghost', 'edit.sweep', 'tools.typography'].forEach(function (id) {
    assert.ok(changing.indexOf(id) !== -1, id);
  });
  ['edit.find', 'file.print', 'file.save', 'export.md', 'export.copy', 'tools.readAloud', 'view.source', 'publish.page', 'drafts.new', 'tools.timelapse'].forEach(function (id) {
    assert.equal(changing.indexOf(id), -1, id + ' reads, or leaves the text as it is');
  });
  var controls = Commands.changingControls();
  ['insertTableBtn', 'insertImageBtn', 'menuReplace', 'ctxAddAltBtn', 'blkAddAltBtn'].forEach(function (id) {
    assert.ok(controls.indexOf(id) !== -1, id);
  });
  assert.equal(controls.indexOf('menuFind'), -1);
  assert.deepEqual(Commands.changingControls([{ id: 'format.x', controls: ['a'], labels: ['b'] }, { id: 'view.x', controls: ['c'] }]), ['a', 'b']);
});

test('what acts on the page\'s paragraphs is refused in Source, by its command and by its button, and nothing Source has of its own', function () {
  var ids = Commands.COMMANDS.filter(Commands.actsOnPage).map(function (c) { return c.id; });
  ['insert.image', 'insert.drawing', 'insert.table', 'insert.citation', 'insert.equation', 'tools.typography', 'notes.side', 'notes.margin', 'notes.fullwidth',
    'alt.inline', 'alt.paragraph', 'edit.ghost', 'edit.sweep', 'block.menu', 'alt.settle', 'alt.previous', 'alt.next'].forEach(function (id) {
    assert.ok(ids.indexOf(id) !== -1, id);
  });
  ['edit.undo', 'edit.find', 'edit.replace', 'format.bold', 'format.italic', 'view.source', 'tools.references'].forEach(function (id) {
    assert.equal(ids.indexOf(id), -1, id);
  });
  var controls = Commands.pageControls();
  ['insertImageBtn', 'insertTableBtn', 'menuFormatTypography'].forEach(function (id) { assert.ok(controls.indexOf(id) !== -1, id); });
  assert.equal(controls.indexOf('sourceToggleBtn'), -1);
});
