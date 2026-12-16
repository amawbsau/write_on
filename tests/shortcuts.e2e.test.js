'use strict';

// Slice 5b of docs/reviews/2026-12-11-ui-slices.md, in jsdom: every shortcut, the editing ones
// included, is dispatched from the registry in src/commands.js; each keeps its condition; the
// palette lists the editing commands that make sense without the keyboard; Settings lists every
// registered key once; the menus' and the toolbar's key labels come from the registry.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DRAFT = [
  '# Harbour',
  '',
  'The boats came in {late || >early || at dusk}.',
  '',
  'Gulls waited on the wall.',
  '',
  ':::alt',
  'Take one of the ending.',
  '---',
  'Take two of the ending.',
  ':::',
  '',
  'Nets dried in the sun.'
].join('\n');

function open(platform) {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (platform) Object.defineProperty(win.navigator, 'platform', { value: platform, configurable: true });
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore, Commands: win.WriteOnCommands };
  return ctx;
}

function openDraft(ctx) {
  var state = ctx.App.getState();
  var draft = ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' });
  state.docs.push(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

/** The event a registry key ('Mod+Shift+S', 'Alt+]') is pressed as. */
function eventFor(keys) {
  var parts = keys.split('+');
  var k = parts[parts.length - 1];
  return {
    key: k.length === 1 ? k.toLowerCase() : k,
    ctrlKey: parts.indexOf('Mod') !== -1,
    shiftKey: parts.indexOf('Shift') !== -1,
    altKey: parts.indexOf('Alt') !== -1
  };
}

function press(ctx, init) {
  var opts = Object.assign({ bubbles: true, cancelable: true }, init);
  var ev = new ctx.win.KeyboardEvent('keydown', opts);
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  return ev;
}

function editables(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('.wo-block .wo-editable'));
}

function blockWith(ctx, text) {
  var i = editables(ctx).findIndex(function (ed) { return ed.textContent.indexOf(text) !== -1; });
  assert.ok(i !== -1, 'a block shows "' + text + '"');
  return i;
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
  var ed = editables(ctx)[blockWith(ctx, words)];
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focus'));
  ed.dispatchEvent(new ctx.win.FocusEvent('focusin', { bubbles: true }));
  var node = textNodeWith(ed, words);
  var at = node.nodeValue.indexOf(words);
  var r = ctx.doc.createRange();
  r.setStart(node, at);
  r.setEnd(node, select ? at + words.length : at);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  if (select) ctx.doc.dispatchEvent(new ctx.win.MouseEvent('mouseup', { bubbles: true }));
  return ed;
}

function blockOf(ctx, text) {
  return ctx.App.getDoc().blocks.filter(function (b) {
    return b.variants.some(function (v) { return v.indexOf(text) !== -1; });
  })[0];
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function escape(ctx) {
  press(ctx, { key: 'Escape' });
}

test('every shortcut that names a control clicks it, as the palette does', async function () {
  var ctx = open();
  var clicked = [];
  ctx.Commands.COMMANDS.forEach(function (cmd) {
    if (cmd.run || !cmd.keys) return;
    ctx.Commands.allKeys(cmd).forEach(function (k) {
      var first = ctx.doc.getElementById(cmd.controls[0]);
      var seen = false;
      var spy = function (ev) { seen = true; ev.stopImmediatePropagation(); ev.preventDefault(); };
      first.addEventListener('click', spy, true);
      ctx.doc.body.focus();
      var ev = press(ctx, eventFor(k));
      first.removeEventListener('click', spy, true);
      assert.equal(seen, true, k + ' clicks #' + cmd.controls[0]);
      assert.equal(ev.defaultPrevented, true, k + ' is not left to the browser');
      clicked.push(k);
    });
  });
  assert.ok(clicked.length >= 13, 'the toolbar, Tools and File shortcuts were all pressed');
  await appDom.closeApp(ctx.dom);
});

test('flip take, paragraph alternative and Settle run from the registry with their conditions', async function () {
  var ctx = open();
  openDraft(ctx);
  var state = ctx.App.getState();

  place(ctx, 'The boats came in');
  var ev = press(ctx, { key: ']', altKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.match(blockOf(ctx, 'The boats').variants[0], /\|\| >at dusk\}/, 'Alt+] flips the inline take forward');
  press(ctx, { key: '“', code: 'BracketLeft', altKey: true });
  assert.match(blockOf(ctx, 'The boats').variants[0], /\|\| >early \|\|/, 'Option+[ flips it back');

  place(ctx, 'Take one');
  var stack = blockOf(ctx, 'Take one');
  press(ctx, { key: ']', altKey: true });
  assert.equal(stack.activeVariant, 1, 'Alt+] flips a paragraph take');

  ev = press(ctx, { key: 'Enter', ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, 'Ctrl+Enter with no alternative open is left alone');

  place(ctx, 'Take two');
  ev = press(ctx, { key: '?', ctrlKey: true, shiftKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(state.altTarget && state.altTarget.mode, 'block', 'Ctrl+Shift+/ opens the paragraph alternatives');
  press(ctx, { key: 'Enter', ctrlKey: true });
  assert.equal(blockOf(ctx, 'Take two').variants.length, 1, 'Ctrl+Enter settles on the take showing');
  assert.equal(state.altTarget, null);
  await appDom.closeApp(ctx.dom);
});

test('Undo and Redo run from the registry, on every key, and leave form fields alone', async function () {
  var ctx = open();
  openDraft(ctx);
  var state = ctx.App.getState();
  place(ctx, 'Take one');
  press(ctx, { key: '/', ctrlKey: true, shiftKey: true });
  press(ctx, { key: 'Enter', ctrlKey: true });
  assert.equal(blockOf(ctx, 'Take one').variants.length, 1);

  ctx.doc.getElementById('docTitleInput').focus();
  var ev = press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, 'in the title, Ctrl+Z is the field\'s own');
  assert.equal(blockOf(ctx, 'Take one').variants.length, 1);

  ctx.doc.activeElement.blur();
  ev = press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(blockOf(ctx, 'Take one').variants.length, 2, 'Ctrl+Z undoes the settle');
  press(ctx, { key: 'y', ctrlKey: true });
  assert.equal(blockOf(ctx, 'Take one').variants.length, 1, 'Ctrl+Y redoes it');
  press(ctx, { key: 'z', metaKey: true });
  press(ctx, { key: 'Z', metaKey: true, shiftKey: true });
  assert.equal(blockOf(ctx, 'Take one').variants.length, 1, 'Cmd+Shift+Z redoes it too');

  state.redoStack.length = 0;
  ev = press(ctx, { key: 'y', ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, 'with nothing to redo the key is left alone');
  await appDom.closeApp(ctx.dom);
});

test('inline alternative, Ghost, Sweep, Bold and Italic run from the registry', async function () {
  var ctx = open();
  openDraft(ctx);
  var state = ctx.App.getState();

  place(ctx, 'waited', true);
  press(ctx, { key: 'b', ctrlKey: true });
  assert.match(blockOf(ctx, 'Gulls').variants[0], /\*\*waited\*\*/, 'Ctrl+B bolds the selection');
  place(ctx, 'wall', true);
  press(ctx, { key: 'i', ctrlKey: true });
  assert.match(blockOf(ctx, 'Gulls').variants[0], /\*wall\*/, 'Ctrl+I italicises it');

  ctx.doc.getElementById('docTitleInput').focus();
  var ev = press(ctx, { key: 'b', ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, 'Ctrl+B in the title is left alone');

  place(ctx, 'Nets', true);
  press(ctx, { key: '/', ctrlKey: true });
  assert.equal(state.altTarget && state.altTarget.mode, 'inline', 'Ctrl+/ makes an inline alternative');
  escape(ctx);

  place(ctx, 'Gulls');
  press(ctx, { key: 'G', ctrlKey: true, shiftKey: true });
  assert.equal(blockOf(ctx, 'Gulls').ghosted, true, 'Ctrl+Shift+G ghosts the paragraph');

  var before = ctx.App.getDoc().overflow.length;
  place(ctx, 'The boats');
  press(ctx, { key: 'O', ctrlKey: true, shiftKey: true });
  assert.equal(ctx.App.getDoc().overflow.length, before + 1, 'Ctrl+Shift+O sweeps it to Overflow');
  await appDom.closeApp(ctx.dom);
});

test('the palette lists Undo, Redo, Ghost, Sweep and Add a take, and runs them', async function () {
  var ctx = open();
  openDraft(ctx);
  place(ctx, 'Take one');
  press(ctx, { key: '/', ctrlKey: true, shiftKey: true });
  press(ctx, { key: 'Enter', ctrlKey: true });

  press(ctx, { key: 'k', ctrlKey: true });
  var labels = Array.prototype.map.call(ctx.doc.querySelectorAll('#paletteList .wo-palette-label'), function (n) { return n.textContent; });
  ['Undo', 'Redo', 'Ghost the selection or paragraph', 'Sweep to Overflow', 'Add a take'].forEach(function (label) {
    assert.ok(labels.indexOf(label) !== -1, label + ' is in the palette');
  });
  ['Bold', 'Italic', 'Flip to the next take'].forEach(function (label) {
    assert.equal(labels.indexOf(label), -1, label + ' is keyboard only');
  });
  var input = ctx.doc.getElementById('paletteInput');
  input.value = 'undo';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.doc.querySelector('#paletteList [aria-selected="true"] kbd').textContent, 'Ctrl+Z');
  press(ctx, { key: 'Enter' });
  assert.equal(shown(ctx.doc, 'commandPalette'), false);
  assert.equal(blockOf(ctx, 'Take one').variants.length, 2, 'Undo from the palette undoes the settle');
  await appDom.closeApp(ctx.dom);
});

test('Settings lists every registered shortcut, each key once', async function () {
  var ctx = open();
  ctx.doc.getElementById('settingsBtn').click();
  var list = ctx.doc.getElementById('shortcutsList');
  assert.ok(list, 'Settings has a Shortcuts list');
  assert.equal(list.closest('#settingsModal') !== null, true);
  var shownKeys = Array.prototype.map.call(list.querySelectorAll('kbd'), function (n) { return n.textContent; });
  var registered = ctx.Commands.COMMANDS.reduce(function (all, c) {
    return all.concat(ctx.Commands.allKeys(c).map(function (k) { return ctx.Commands.keyLabel(k, false); }));
  }, []);
  assert.deepEqual(shownKeys.slice().sort(), registered.slice().sort(), 'every key, once');
  assert.ok(registered.indexOf('Ctrl+Shift+Z') !== -1 && registered.indexOf('Alt+]') !== -1);
  assert.match(list.textContent, /Undo/);
  await appDom.closeApp(ctx.dom);
});

test('the key labels in Tools, File and the toolbar tooltips come from the registry', async function () {
  var pc = open('Win32');
  assert.equal(pc.doc.querySelector('#menuSaveMdAs kbd').textContent, 'Ctrl+Shift+S');
  assert.match(pc.doc.getElementById('labToggleBtn').title, /\(Ctrl\+Shift\+L\)$/);
  await appDom.closeApp(pc.dom);

  var mac = open('MacIntel');
  assert.equal(mac.doc.querySelector('#menuSaveMdAs kbd').textContent, '⇧⌘S', 'File on a Mac');
  assert.equal(mac.doc.querySelector('#spineViewBtn kbd').textContent, '⇧⌘X', 'Tools on a Mac');
  assert.equal(mac.doc.querySelector('#menuFind kbd').textContent, '⌘F');
  assert.match(mac.doc.getElementById('labToggleBtn').title, /^Lab: \d+ findings? worth a look \(⇧⌘L\)$/, 'a toolbar tooltip');
  assert.match(mac.doc.getElementById('publishModalBtn').title, /\(⇧⌘B\)$/);
  assert.doesNotMatch(mac.doc.getElementById('chromeToggleBtn').title, /Ctrl/);
  var shortcuts = mac.doc.getElementById('shortcutsList').textContent;
  assert.match(shortcuts, /⌥\]/, 'the Settings list on a Mac');
  await appDom.closeApp(mac.dom);
});

test('the right-click and paragraph menus write no key by hand: each comes from the registry', async function () {
  var fs = require('node:fs');
  var path = require('node:path');
  var template = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  var handWritten = template.match(/id="(ctx|blk)\w+"[^\n]*<kbd>[^<]+<\/kbd>/g) || [];
  assert.deepEqual(handWritten, [], 'no hand-written <kbd> in the menus');

  var mac = open('MacIntel');
  var d = mac.doc;
  assert.equal(d.querySelector('#ctxFlipAltBtn kbd').textContent, '⌥]');
  assert.equal(d.querySelector('#blkFlipAltBtn kbd').textContent, '⌥]');
  assert.equal(d.querySelector('#ctxSettleAltBtn kbd').textContent, '⌘↩\uFE0E');
  assert.equal(d.querySelector('#ctxAddAltBtn kbd').textContent, '⌘/');
  assert.equal(d.querySelector('#ctxParaAltBtn kbd').textContent, '⇧⌘/');
  assert.equal(d.querySelector('#blkAddAltBtn kbd').textContent, '⇧⌘/');
  assert.equal(d.querySelector('#ctxGhostBtn kbd').textContent, '⇧⌘G');
  assert.equal(d.querySelector('#ctxOverflowBtn kbd').textContent, '⇧⌘O');
  assert.equal(d.querySelector('#ctxUndoBtn kbd').textContent, '⌘Z');
  assert.equal(d.querySelector('#ctxRedoBtn kbd').textContent, '⌘Y');
  assert.equal(d.querySelector('#ctxCopyBtn kbd').textContent, '⌘C');
  assert.equal(d.querySelector('#ctxPastePlainBtn kbd').textContent, '⇧⌘V');
  assert.equal(d.querySelector('#ctxFullScreenBtn kbd').textContent, 'F11');
  var empty = Array.prototype.filter.call(d.querySelectorAll('[id^="ctx"] kbd, [id^="blk"] kbd'), function (k) {
    return !k.textContent;
  });
  assert.deepEqual(empty.map(function (k) { return k.parentNode.id; }), [], 'every menu <kbd> is filled in');
  assert.equal(d.getElementById('ctxBoldBtn').title, 'Bold (⌘B)');
  assert.equal(d.getElementById('ctxItalicBtn').title, 'Italic (⌘I)');
  assert.equal(d.getElementById('selBoldBtn').title, 'Bold (⌘B)', 'the selection toolbar too');
  assert.equal(d.getElementById('selItalicBtn').title, 'Italic (⌘I)');
  assert.equal(d.getElementById('ctxQuoteBtn').title, 'Quote (⌘\')', 'Quote beside Bold and Italic (U5)');
  assert.equal(d.getElementById('selQuoteBtn').title, 'Quote (⌘\')');
  assert.equal(d.getElementById('selQuoteBtn').previousElementSibling.id, 'selItalicBtn');
  assert.equal(d.getElementById('ctxQuoteBtn').previousElementSibling.id, 'ctxItalicBtn');
  await appDom.closeApp(mac.dom);

  var pc = open('Win32');
  assert.equal(pc.doc.querySelector('#ctxSettleAltBtn kbd').textContent, 'Ctrl+Enter');
  assert.equal(pc.doc.querySelector('#ctxCutBtn kbd').textContent, 'Ctrl+X');
  assert.equal(pc.doc.getElementById('ctxBoldBtn').title, 'Bold (Ctrl+B)');
  assert.equal(pc.doc.getElementById('selBoldBtn').title, 'Bold (Ctrl+B)');
  assert.equal(pc.doc.getElementById('selItalicBtn').title, 'Italic (Ctrl+I)');
  assert.equal(pc.doc.getElementById('ctxQuoteBtn').title, 'Quote (Ctrl+\')');
  assert.equal(pc.doc.getElementById('selQuoteBtn').title, 'Quote (Ctrl+\')');
  await appDom.closeApp(pc.dom);
});

// Slice U5: Quote turns the paragraphs under the caret or selection into quotes and back, by key,
// from the selection toolbar and from the right-click menu, each one undo step.
test('Quote toggles quote and paragraph by Ctrl+\', the selection toolbar and the right-click menu, with undo', async function () {
  var ctx = open();
  openDraft(ctx);
  var gulls = function () { return blockOf(ctx, 'Gulls').type; };

  place(ctx, 'waited');
  var ev = press(ctx, { key: "'", ctrlKey: true });
  assert.equal(ev.defaultPrevented, true, 'the app takes the key');
  assert.equal(gulls(), 'quote', "Ctrl+' makes the caret's paragraph a quote");
  assert.equal(ctx.doc.activeElement, editables(ctx)[blockWith(ctx, 'Gulls')], 'the caret stays in it');
  press(ctx, { key: "'", ctrlKey: true });
  assert.equal(gulls(), 'p', 'and back to a paragraph');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(gulls(), 'quote', 'Undo brings the quote back');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(gulls(), 'p', 'one step each');

  place(ctx, 'wall', true);
  ctx.doc.getElementById('selQuoteBtn').click();
  assert.equal(gulls(), 'quote', 'the selection toolbar\'s Quote');
  place(ctx, 'wall', true);
  ctx.doc.getElementById('selQuoteBtn').click();
  assert.equal(gulls(), 'p');

  place(ctx, 'Harbour');
  press(ctx, { key: "'", ctrlKey: true });
  assert.equal(blockOf(ctx, 'Harbour').type, 'quote', 'a heading becomes a quote');

  var nets = place(ctx, 'Nets');
  nets.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.equal(shown(ctx.doc, 'contextMenu'), true);
  ctx.doc.getElementById('ctxQuoteBtn').click();
  assert.equal(blockOf(ctx, 'Nets').type, 'quote', 'the right-click menu\'s Quote');
  assert.equal(shown(ctx.doc, 'contextMenu'), false, 'and the menu closes');

  ctx.doc.getElementById('docTitleInput').focus();
  ev = press(ctx, { key: "'", ctrlKey: true });
  assert.equal(ev.defaultPrevented, false, "Ctrl+' in the title is left alone");
  await appDom.closeApp(ctx.dom);
});

/** Select from the start of the paragraph showing `a` to the end of the word `b` in another. */
function selectAcross(ctx, a, b) {
  var eds = editables(ctx);
  var from = textNodeWith(eds[blockWith(ctx, a)], a);
  var to = textNodeWith(eds[blockWith(ctx, b)], b);
  eds[blockWith(ctx, a)].focus();
  var r = ctx.doc.createRange();
  r.setStart(from, 0);
  r.setEnd(to, to.nodeValue.indexOf(b) + b.length);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

test('Quote on a selection across paragraphs quotes them all, and a second press makes them paragraphs again', async function () {
  var ctx = open();
  openDraft(ctx);
  var types = function () { return ['Gulls', 'Take one', 'Nets'].map(function (t) { return blockOf(ctx, t).type; }); };
  selectAcross(ctx, 'Gulls', 'Nets');
  ctx.doc.getElementById('selQuoteBtn').click();
  assert.deepEqual(types(), ['quote', 'quote', 'quote']);
  assert.equal(blockOf(ctx, 'Harbour').type, 'h1', 'nothing outside the selection');
  assert.match(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), /^> Gulls waited on the wall\.$/m, 'Markdown still writes > ');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.deepEqual(types(), ['p', 'p', 'p'], 'one undo step for all three');

  blockOf(ctx, 'Gulls').type = 'quote';
  ctx.App.switchDraft(ctx.App.getDoc().id);
  selectAcross(ctx, 'Gulls', 'wall');
  press(ctx, { key: "'", ctrlKey: true });
  assert.equal(blockOf(ctx, 'Gulls').type, 'p', 'a quote alone becomes a paragraph');
  selectAcross(ctx, 'Gulls', 'Nets');
  press(ctx, { key: "'", ctrlKey: true });
  selectAcross(ctx, 'Gulls', 'Nets');
  press(ctx, { key: "'", ctrlKey: true });
  assert.deepEqual(types(), ['p', 'p', 'p'], 'all quotes become paragraphs');
  await appDom.closeApp(ctx.dom);
});

// Slice U20 (the owner, 15 December 2026): a quote that starts with its own opening mark shows
// only the red mark the page draws; the typed one stays in the text, so every export keeps it.
function quoteDraft(ctx, md) {
  var draft = ctx.Core.parseWorkingMarkdown(md, { title: 'Harbour' });
  ctx.App.getState().docs.push(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function typeInto(ctx, ed, node, at, text) {
  node.nodeValue = node.nodeValue.slice(0, at) + text + node.nodeValue.slice(at);
  var r = ctx.doc.createRange();
  r.setStart(node, at + text.length);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

test('U20: a quote\'s typed opening mark is hidden on the page and kept in the text, the Markdown and the post', async function () {
  var ctx = open();
  quoteDraft(ctx, '# Harbour\n\n> “Gulls waited on the wall.”\n\nNets dried.');
  var ed = editables(ctx)[blockWith(ctx, 'Gulls')];
  // U22 (16 December 2026) hides the typed closing mark too, so neither typed mark shows.
  assert.equal(ed.textContent, 'Gulls waited on the wall.', 'no typed mark on screen: only the pair the page draws');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited on the wall.”', 'the typed mark is in the text');
  assert.match(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), /^> “Gulls waited on the wall\.”$/m, 'and in the Markdown');
  assert.match(String(ctx.win.WriteOnPublish.buildGhostPostHtml(ctx.App.getDoc(), ctx.Core)), /“Gulls/, 'and in the post');

  typeInto(ctx, ed, textNodeWith(ed, 'Gulls'), 0, 'The ');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“The Gulls waited on the wall.”', 'typing at the start goes after the kept mark');
  assert.equal(ed.textContent, 'The Gulls waited on the wall.');

  place(ctx, 'wall', true);
  press(ctx, { key: 'b', ctrlKey: true });
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“The Gulls waited on the **wall**.”', 'formatting keeps the mark');

  place(ctx, 'The');
  var ev = press(ctx, { key: 'Backspace' });
  assert.equal(ev.defaultPrevented, true, 'Backspace at the start of what shows is at the start of the quote');
  assert.equal(blockOf(ctx, 'Gulls').type, 'p', 'it makes the quote a paragraph');
  assert.match(editables(ctx)[blockWith(ctx, 'Gulls')].textContent, /^“The Gulls/, 'and the typed mark shows again');
  await appDom.closeApp(ctx.dom);
});

test('U20: a mark typed at the start of a quote hides once words follow it, and comes back when they go', async function () {
  var ctx = open();
  quoteDraft(ctx, '# Harbour\n\n> Gulls waited.\n\nNets dried.');
  var ed = editables(ctx)[blockWith(ctx, 'Gulls')];
  typeInto(ctx, ed, textNodeWith(ed, 'Gulls'), 0, '“');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited.', 'the typed mark is in the text');
  assert.equal(ed.textContent, 'Gulls waited.', 'and hidden on the page');
  var sel = ctx.win.getSelection();
  var probe = ctx.doc.createRange();
  probe.selectNodeContents(ed);
  probe.setEnd(sel.focusNode, sel.focusOffset);
  assert.equal(probe.toString(), '', 'the caret stays just after the mark, before "Gulls"');

  quoteDraft(ctx, '# Harbour\n\n> “\n\nNets dried.');
  ed = editables(ctx)[1];
  assert.equal(ed.textContent, '“', 'a mark with nothing after it shows');
  quoteDraft(ctx, '# Harbour\n\n> “G\n\nNets dried.');
  ed = editables(ctx)[1];
  assert.equal(ed.textContent, 'G');
  var g = textNodeWith(ed, 'G');
  g.nodeValue = '';
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], '“', 'deleting the words keeps the mark');
  assert.equal(ed.textContent, '“', 'and shows it again');

  quoteDraft(ctx, '# Harbour\n\n“Gulls waited.\n\nNets dried.');
  place(ctx, 'Gulls');
  press(ctx, { key: "'", ctrlKey: true });
  assert.equal(blockOf(ctx, 'Gulls').type, 'quote', 'a paragraph made a quote');
  assert.equal(editables(ctx)[blockWith(ctx, 'Gulls')].textContent, 'Gulls waited.', 'hides its typed mark');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited.');
  await appDom.closeApp(ctx.dom);
});

// Slice U22 (the owner, 16 December 2026): the page draws a faint pair of marks round a quote, so
// its typed closing mark is hidden too, and kept in the text. Punctuation after the typed mark stays
// on screen; words typed at the end go inside the marks, as they show.
function endOf(ed) {
  var walker = ed.ownerDocument.createTreeWalker(ed, 4);
  var last = null;
  for (var n = walker.nextNode(); n; n = walker.nextNode()) last = n;
  return last;
}

test('U22: a quote\'s typed closing mark is hidden on the page and kept in the text, the Markdown and the post', async function () {
  var ctx = open();
  quoteDraft(ctx, '# Harbour\n\n> “Gulls waited on the wall”.\n\nNets dried.');
  var ed = editables(ctx)[blockWith(ctx, 'Gulls')];
  assert.equal(ed.textContent, 'Gulls waited on the wall.', 'neither typed mark on screen; the full stop after the closing one stays');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited on the wall”.', 'both typed marks are in the text');
  assert.match(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), /^> “Gulls waited on the wall”\.$/m, 'and in the Markdown');
  assert.match(String(ctx.win.WriteOnPublish.buildGhostPostHtml(ctx.App.getDoc(), ctx.Core)), /“Gulls waited on the wall”\./, 'and in the post');

  place(ctx, 'wall', true);
  press(ctx, { key: 'b', ctrlKey: true });
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited on the **wall**”.', 'formatting keeps both marks in their places');

  ed = editables(ctx)[blockWith(ctx, 'Gulls')];
  var last = endOf(ed);
  typeInto(ctx, ed, last, last.nodeValue.length, ' Nets');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited on the **wall**. Nets”', 'words typed at the end go inside the marks, as they show');
  assert.equal(ed.textContent, 'Gulls waited on the wall. Nets');
  last = endOf(ed);
  last.nodeValue = last.nodeValue.slice(0, -1);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited on the **wall**. Net”', 'Backspace at the end deletes a letter, not the kept mark');
  await appDom.closeApp(ctx.dom);
});

test('U22: a closing mark typed at the end of a quote hides, with the caret after it; a paragraph shows it again', async function () {
  var ctx = open();
  quoteDraft(ctx, '# Harbour\n\n> “Gulls waited\n\nNets dried.');
  var ed = editables(ctx)[blockWith(ctx, 'Gulls')];
  var node = textNodeWith(ed, 'Gulls');
  typeInto(ctx, ed, node, node.nodeValue.length, '”');
  assert.equal(blockOf(ctx, 'Gulls').variants[0], '“Gulls waited”', 'the typed mark is in the text');
  assert.equal(ed.textContent, 'Gulls waited', 'and hidden on the page');
  var sel = ctx.win.getSelection();
  var probe = ctx.doc.createRange();
  probe.selectNodeContents(ed);
  probe.setStart(sel.focusNode, sel.focusOffset);
  assert.equal(probe.toString(), '', 'the caret is at the end');

  press(ctx, { key: 'Enter' });
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], '“Gulls waited”', 'Enter at the end keeps both marks with the quote');
  assert.equal(ctx.App.getDoc().blocks[2].variants[0], '', 'and starts an empty paragraph');

  quoteDraft(ctx, '# Harbour\n\n> “Gulls waited.”\n\nNets dried.');
  place(ctx, 'Gulls');
  press(ctx, { key: 'Backspace' });
  assert.equal(blockOf(ctx, 'Gulls').type, 'p', 'Backspace at the start makes the quote a paragraph');
  assert.equal(editables(ctx)[blockWith(ctx, 'Gulls')].textContent, '“Gulls waited.”', 'and both typed marks show again');
  await appDom.closeApp(ctx.dom);
});
