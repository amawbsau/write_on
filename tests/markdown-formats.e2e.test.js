'use strict';

// Slice M1 (issue #21), in jsdom: every Markdown format made each way the app offers (typing its
// Markdown, a control, a shortcut, a paste, opening a .md), checked in the page, in what is
// stored and in the .md export. Links and lists especially.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DRAFT = '# Harbour\n\nThe boats came in late and the gulls waited.\n\nNets dried in the sun.';

function open() {
  var opened = [];
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.open = function (url, name, features) { opened.push({ url: url, name: name, features: features }); return null; };
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore, opened: opened };
  return ctx;
}

function openDraft(ctx, md) {
  var draft = ctx.Core.parseWorkingMarkdown(md || DRAFT, { title: 'Harbour' });
  ctx.App.getState().docs.push(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function editables(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('.wo-block .wo-editable'));
}

function editableWith(ctx, text) {
  var ed = editables(ctx).filter(function (e) { return e.textContent.indexOf(text) !== -1; })[0];
  assert.ok(ed, 'a block shows "' + text + '"');
  return ed;
}

function textNodeWith(root, needle) {
  var walker = root.ownerDocument.createTreeWalker(root, 4);
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue.indexOf(needle) !== -1) return n;
  }
  return null;
}

function selectRange(ctx, r) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

/** The caret on (or, with select, a selection of) the words, in the paragraph that shows them. */
function place(ctx, words, select) {
  var ed = editableWith(ctx, words);
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focus'));
  var node = textNodeWith(ed, words);
  var at = node.nodeValue.indexOf(words);
  var r = ctx.doc.createRange();
  r.setStart(node, at);
  r.setEnd(node, select ? at + words.length : at);
  selectRange(ctx, r);
  return ed;
}

function caretAtEnd(ctx, ed) {
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focus'));
  var r = ctx.doc.createRange();
  r.selectNodeContents(ed);
  r.collapse(false);
  selectRange(ctx, r);
}

/** Type into the paragraph as the browser would: its text changes, then input fires. */
function typeInto(ctx, ed, text) {
  ed.textContent = text;
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

function press(ctx, init) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init));
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  return ev;
}

function paste(ctx, ed, text) {
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], getData: function (type) { return type === 'text/plain' ? text : ''; } };
  ed.dispatchEvent(ev);
  return ev;
}

function types(ctx) {
  return Array.from(ctx.App.getDoc().blocks, function (b) { return b.type; });
}

function variants(ctx) {
  return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[b.activeVariant]; });
}

function working(ctx) {
  return ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc());
}

function shown(ctx, id) {
  var node = ctx.doc.getElementById(id);
  return Boolean(node) && !node.classList.contains('wo-hidden');
}

function markers(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('.wo-block'), function (b) {
    var m = b.querySelector('.wo-list-marker');
    return m ? m.textContent : '';
  });
}

function lastEditable(ctx) {
  var eds = editables(ctx);
  return eds[eds.length - 1];
}

/** Press Enter at the end of the last paragraph and return the new one. */
function enterAtEnd(ctx) {
  caretAtEnd(ctx, lastEditable(ctx));
  press(ctx, { key: 'Enter' });
  return lastEditable(ctx);
}

// ---------------------------------------------------------------------------------------------
// Lists

test('typing "- ", "* ", "1. " or "3. " starts a list; Enter continues it; Enter on an empty item ends it', async function () {
  var ctx = open();
  openDraft(ctx, '# Harbour\n\nStart.');
  typeInto(ctx, enterAtEnd(ctx), '- nets');
  assert.deepEqual(types(ctx), ['h1', 'p', 'ul']);
  assert.equal(variants(ctx)[2], 'nets', 'the "- " is the list, not the words');
  typeInto(ctx, enterAtEnd(ctx), 'floats');
  assert.deepEqual(types(ctx), ['h1', 'p', 'ul', 'ul'], 'Enter continues the list');
  enterAtEnd(ctx);
  assert.deepEqual(types(ctx), ['h1', 'p', 'ul', 'ul', 'ul']);
  press(ctx, { key: 'Enter' });
  assert.deepEqual(types(ctx), ['h1', 'p', 'ul', 'ul', 'p'], 'Enter on an empty item ends the list');

  typeInto(ctx, lastEditable(ctx), '* ropes');
  assert.equal(types(ctx)[4], 'ul', '"* " starts a bulleted list too');
  enterAtEnd(ctx);
  press(ctx, { key: 'Enter' });

  typeInto(ctx, lastEditable(ctx), '1. cast off');
  assert.equal(types(ctx)[5], 'ol');
  typeInto(ctx, enterAtEnd(ctx), 'haul in');
  enterAtEnd(ctx);
  press(ctx, { key: 'Enter' });
  typeInto(ctx, lastEditable(ctx), '3. come home');
  assert.equal(types(ctx)[7], 'ol', '"3. " starts a numbered list as well as "1. "');
  assert.equal(variants(ctx)[7], 'come home');
  assert.deepEqual(markers(ctx), ['', '', '•', '•', '•', '1.', '2.', '3.'], 'numbered straight after the list, it carries on its numbers');
  await appDom.closeApp(ctx.dom);
});

test('numbers follow the list: an item put in or taken out renumbers the rest, and the export agrees', async function () {
  var ctx = open();
  openDraft(ctx, '1. one\n\n2. two\n\n3. three');
  assert.deepEqual(markers(ctx), ['1.', '2.', '3.']);
  place(ctx, 'one');
  caretAtEnd(ctx, editableWith(ctx, 'one'));
  press(ctx, { key: 'Enter' });
  typeInto(ctx, editables(ctx)[1], 'one and a half');
  assert.deepEqual(markers(ctx), ['1.', '2.', '3.', '4.'], 'an item put in');
  assert.equal(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), '1. one\n2. one and a half\n3. two\n4. three\n');

  var two = editableWith(ctx, 'two');
  place(ctx, 'two');
  var r = ctx.doc.createRange();
  r.setStart(textNodeWith(two, 'two'), 0);
  r.collapse(true);
  selectRange(ctx, r);
  press(ctx, { key: 'Backspace' });
  assert.deepEqual(types(ctx), ['ol', 'ol', 'p', 'ol'], 'Backspace at an item\'s start makes it a paragraph');
  assert.deepEqual(markers(ctx), ['1.', '2.', '', '1.']);
  assert.equal(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), '1. one\n2. one and a half\n\ntwo\n\n1. three\n');
  await appDom.closeApp(ctx.dom);
});

test('the selection toolbar makes the paragraphs a bulleted or numbered list and back, with undo', async function () {
  var ctx = open();
  openDraft(ctx);
  place(ctx, 'gulls', true);
  assert.equal(shown(ctx, 'selectionToolbar'), true);
  ctx.doc.getElementById('selBulletBtn').click();
  assert.equal(types(ctx)[1], 'ul');
  place(ctx, 'gulls', true);
  ctx.doc.getElementById('selNumberBtn').click();
  assert.equal(types(ctx)[1], 'ol', 'a bulleted item becomes numbered');
  place(ctx, 'gulls', true);
  ctx.doc.getElementById('selNumberBtn').click();
  assert.equal(types(ctx)[1], 'p', 'and pressed again, a paragraph');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(types(ctx)[1], 'ol', 'Undo brings the list back');
  assert.equal(ctx.doc.getElementById('selBulletBtn').getAttribute('aria-label'), 'Bulleted list');
  assert.equal(ctx.doc.getElementById('selNumberBtn').getAttribute('aria-label'), 'Numbered list');
  await appDom.closeApp(ctx.dom);
});

// ---------------------------------------------------------------------------------------------
// Opening, exporting and the inline formats

test('a .md with every format opens into its blocks and runs, and exports as it came', async function () {
  var ctx = open();
  var md = [
    '# Harbour',
    '',
    '## Morning',
    '',
    'Plain **bold**, *italic*, ***both***, `code` and [a link](https://example.com/h).',
    '',
    '> The sea keeps no diary.',
    '',
    '- nets',
    '- floats',
    '',
    '1. cast off',
    '2. haul in',
    '',
    '---',
    '',
    'Done.',
    ''
  ].join('\n');
  var input = ctx.doc.getElementById('browserFileInput');
  var file = new ctx.win.File([md], 'formats.md', { type: 'text/markdown' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await new Promise(function (r) { setTimeout(r, 50); });

  assert.deepEqual(types(ctx), ['h1', 'h2', 'p', 'quote', 'ul', 'ul', 'ol', 'ol', 'hr', 'p']);
  var para = editableWith(ctx, 'Plain');
  assert.equal(para.querySelector('strong').textContent, 'bold');
  assert.equal(para.querySelector('em').textContent, 'italic');
  assert.equal(para.querySelector('strong em').textContent, 'both');
  assert.equal(para.querySelector('code').textContent, 'code');
  var a = para.querySelector('a.wo-link');
  assert.equal(a.textContent, 'a link');
  assert.equal(a.getAttribute('href'), 'https://example.com/h');
  assert.equal(a.getAttribute('target'), '_blank', 'a link opens in a new tab');
  assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
  assert.deepEqual(markers(ctx).filter(Boolean), ['•', '•', '1.', '2.']);
  assert.equal(await ctx.App.exportCleanMarkdown(), md, 'open, then export: the same Markdown');
  await appDom.closeApp(ctx.dom);
});

test('editing a paragraph that holds formats and a link stores the same Markdown', async function () {
  var ctx = open();
  openDraft(ctx, 'Plain **bold**, *italic* and [a link](https://example.com/h) here.');
  var ed = editableWith(ctx, 'Plain');
  textNodeWith(ed, ' here.').nodeValue = ' here, and more.';
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
  assert.equal(variants(ctx)[0], 'Plain **bold**, *italic* and [a link](https://example.com/h) here, and more.');
  await appDom.closeApp(ctx.dom);
});

test('an unsafe address is never put on the page, but the words and the Markdown are kept', async function () {
  var ctx = open();
  openDraft(ctx, 'Click [me](javascript:alert%281%29) now.');
  var a = editableWith(ctx, 'me').querySelector('a.wo-link');
  assert.equal(a.textContent, 'me');
  assert.equal(a.hasAttribute('href'), false);
  assert.match(working(ctx), /\nClick \[me\]\(javascript:alert%281%29\) now\.\n$/);
  await appDom.closeApp(ctx.dom);
});

test('pasting Markdown: one line renders in place, several lines become their own blocks', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = place(ctx, ' waited');
  var ev = paste(ctx, ed, ' **really**');
  assert.equal(ev.defaultPrevented, true, 'the app pastes it');
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls **really** waited.');
  assert.equal(editableWith(ctx, 'really').querySelector('strong').textContent, 'really', 'shown bold at once');

  ed = place(ctx, 'Nets');
  var r = ctx.doc.createRange();
  var node = textNodeWith(ed, 'Nets');
  r.setStart(node, node.nodeValue.length);
  r.collapse(true);
  selectRange(ctx, r);
  paste(ctx, ed, ' Then:\n\n- ropes\n- floats\n\n1. haul\n2. stow\n\n> Done, said the skipper.');
  assert.deepEqual(types(ctx), ['h1', 'p', 'p', 'ul', 'ul', 'ol', 'ol', 'quote']);
  assert.deepEqual(variants(ctx).slice(2), ['Nets dried in the sun. Then:', 'ropes', 'floats', 'haul', 'stow', 'Done, said the skipper.']);
  assert.deepEqual(markers(ctx).slice(3, 7), ['•', '•', '1.', '2.']);
  assert.equal(ctx.doc.activeElement, editableWith(ctx, 'skipper'), 'the caret ends in the last block pasted');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.deepEqual(types(ctx), ['h1', 'p', 'p'], 'one Undo takes the paste away');
  await appDom.closeApp(ctx.dom);
});

// ---------------------------------------------------------------------------------------------
// Links

test('Link on a selection: the toolbar asks for the address and links the words', async function () {
  var ctx = open();
  openDraft(ctx);
  place(ctx, 'gulls', true);
  var btn = ctx.doc.getElementById('selLinkBtn');
  assert.equal(btn.getAttribute('aria-label'), 'Link');
  btn.click();
  assert.equal(shown(ctx, 'linkPopover'), true, 'the link box opens');
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('linkUrlInput'), 'ready for the address');
  assert.equal(ctx.doc.getElementById('linkRemoveBtn').classList.contains('wo-hidden'), true, 'nothing to remove yet');
  ctx.doc.getElementById('linkUrlInput').value = 'example.com/gulls';
  ctx.doc.getElementById('linkForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(shown(ctx, 'linkPopover'), false);
  assert.equal(variants(ctx)[1], 'The boats came in late and the [gulls](https://example.com/gulls) waited.');
  var a = editableWith(ctx, 'gulls').querySelector('a.wo-link');
  assert.equal(a.textContent, 'gulls');
  assert.equal(a.getAttribute('href'), 'https://example.com/gulls');
  var sel = ctx.win.getSelection();
  assert.equal(a.parentNode.contains(sel.anchorNode) || a.parentNode === sel.anchorNode, true, 'the caret stays in the paragraph');
  assert.equal(ctx.doc.activeElement, editableWith(ctx, 'gulls'));
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls waited.', 'Undo takes the link away');
  await appDom.closeApp(ctx.dom);
});

test('Link refuses what is not an address, and Escape or × closes it changing nothing', async function () {
  var ctx = open();
  openDraft(ctx);
  place(ctx, 'gulls', true);
  ctx.doc.getElementById('selLinkBtn').click();
  ctx.doc.getElementById('linkUrlInput').value = 'not an address';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(shown(ctx, 'linkPopover'), true, 'still open');
  assert.match(ctx.doc.getElementById('linkStatus').textContent, /web address/);
  ctx.doc.getElementById('linkUrlInput').value = 'javascript:alert(1)';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(shown(ctx, 'linkPopover'), true);
  ctx.doc.getElementById('linkUrlInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(shown(ctx, 'linkPopover'), false);
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls waited.');
  await appDom.closeApp(ctx.dom);
});

test('Link (Ctrl+Shift+K) with no selection takes the word at the caret, or puts the address itself in', async function () {
  var ctx = open();
  openDraft(ctx, 'The boats came in late.\n\nNets dried.');
  place(ctx, 'boats');
  press(ctx, { key: 'K', ctrlKey: true, shiftKey: true });
  assert.equal(shown(ctx, 'linkPopover'), true, 'Ctrl+Shift+K opens the link box (Ctrl+K is the palette)');
  ctx.doc.getElementById('linkUrlInput').value = 'https://boats.example';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(variants(ctx)[0], 'The [boats](https://boats.example) came in late.');

  var nets = editableWith(ctx, 'Nets');
  var r = ctx.doc.createRange();
  var node = textNodeWith(nets, 'dried.');
  r.setStart(node, node.nodeValue.length);
  r.collapse(true);
  nets.focus();
  nets.dispatchEvent(new ctx.win.FocusEvent('focus'));
  selectRange(ctx, r);
  press(ctx, { key: 'K', ctrlKey: true, shiftKey: true });
  ctx.doc.getElementById('linkUrlInput').value = 'https://nets.example';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(variants(ctx)[1], 'Nets dried. [https://nets.example](https://nets.example)');
  await appDom.closeApp(ctx.dom);
});

test('clicking a link shows its address to open, change or remove; Ctrl+click opens it', async function () {
  var ctx = open();
  openDraft(ctx, 'See [the harbour](https://example.com/one) and [the wall](https://example.com/wall).');
  var link = function (words) {
    return Array.prototype.filter.call(ctx.doc.querySelectorAll('a.wo-link'), function (x) { return x.textContent === words; })[0];
  };
  var click = link('the wall').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(click, false, 'the editor does not follow the link on a plain click');
  assert.equal(shown(ctx, 'linkPopover'), true);
  assert.equal(ctx.doc.getElementById('linkUrlInput').value, 'https://example.com/wall');
  assert.equal(ctx.doc.getElementById('linkRemoveBtn').classList.contains('wo-hidden'), false);

  ctx.doc.getElementById('linkOpenBtn').click();
  assert.deepEqual(ctx.opened.map(function (o) { return o.url; }), ['https://example.com/wall'], 'Open opens it in a new tab');
  assert.equal(ctx.opened[0].name, '_blank');

  link('the wall').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  ctx.doc.getElementById('linkUrlInput').value = 'https://example.com/sea-wall';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(variants(ctx)[0], 'See [the harbour](https://example.com/one) and [the wall](https://example.com/sea-wall).', 'only that link changes');

  link('the harbour').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  ctx.doc.getElementById('linkRemoveBtn').click();
  assert.equal(variants(ctx)[0], 'See the harbour and [the wall](https://example.com/sea-wall).', 'Remove keeps the words');
  assert.equal(shown(ctx, 'linkPopover'), false);

  link('the wall').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  assert.equal(ctx.opened[ctx.opened.length - 1].url, 'https://example.com/sea-wall', 'Ctrl+click opens it at once');
  assert.equal(shown(ctx, 'linkPopover'), false);
  await appDom.closeApp(ctx.dom);
});

test('Link on the words of a link edits that link', async function () {
  var ctx = open();
  openDraft(ctx, 'See [the harbour](https://example.com/one) today.');
  place(ctx, 'harbour', true);
  ctx.doc.getElementById('selLinkBtn').click();
  assert.equal(ctx.doc.getElementById('linkUrlInput').value, 'https://example.com/one');
  ctx.doc.getElementById('linkUrlInput').value = 'https://example.com/two';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(variants(ctx)[0], 'See [the harbour](https://example.com/two) today.');
  await appDom.closeApp(ctx.dom);
});

test('pasting an address over a selection links it; pasted elsewhere it is plain text', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = place(ctx, 'gulls', true);
  paste(ctx, ed, 'https://example.com/gulls');
  assert.equal(variants(ctx)[1], 'The boats came in late and the [gulls](https://example.com/gulls) waited.');
  ed = place(ctx, 'Nets');
  paste(ctx, ed, 'https://example.com ');
  assert.equal(variants(ctx)[2], 'https://example.com Nets dried in the sun.');
  await appDom.closeApp(ctx.dom);
});

test('the right-click menu has Link beside the other formats', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = place(ctx, 'gulls', true);
  ed.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  var btn = ctx.doc.getElementById('ctxLinkBtn');
  assert.equal(btn.previousElementSibling.id, 'ctxQuoteBtn');
  btn.click();
  assert.equal(shown(ctx, 'contextMenu'), false);
  ctx.doc.getElementById('linkUrlInput').value = 'https://example.com/g';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(variants(ctx)[1], 'The boats came in late and the [gulls](https://example.com/g) waited.');
  await appDom.closeApp(ctx.dom);
});

test('a link inside bold or italic words keeps its Markdown when the paragraph is edited', async function () {
  var ctx = open();
  openDraft(ctx, '**go [here](https://x.example) now** and *see [there](https://y.example)* and ***[both](https://z.example)*** end');
  var ed = editableWith(ctx, 'go');
  assert.equal(ed.querySelector('strong a.wo-link').textContent, 'here');
  assert.equal(ed.querySelector('em a.wo-link').textContent, 'there');
  assert.equal(ed.querySelector('strong em a.wo-link').textContent, 'both');
  textNodeWith(ed, ' end').nodeValue = ' ends';
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 's' }));
  assert.equal(variants(ctx)[0], '**go [here](https://x.example) now** and *see [there](https://y.example)* and ***[both](https://z.example)*** ends');
  await appDom.closeApp(ctx.dom);
});

// ---------------------------------------------------------------------------------------------
// By touch (the owner's phone, 13 December): a long-press shows the compact toolbar, not the menu.

function pointer(ctx, type) {
  var ev = new ctx.win.Event('pointerdown', { bubbles: true });
  ev.pointerType = type;
  ctx.doc.body.dispatchEvent(ev);
}

test('by touch, a long-press on a selection shows the selection toolbar, not the full menu; ••• still opens the menu, without key hints', async function () {
  var ctx = open();
  openDraft(ctx);
  pointer(ctx, 'touch');
  var ed = place(ctx, 'gulls', true);
  var ev = new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  ed.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true, 'the browser\'s own menu stays shut too');
  assert.equal(shown(ctx, 'contextMenu'), false, 'no full menu over the words');
  assert.equal(shown(ctx, 'selectionToolbar'), true, 'the toolbar instead');
  var bar = ctx.doc.getElementById('selectionToolbar');
  assert.equal(bar.classList.contains('is-touch'), true, 'laid out for touch');
  ['selH1Btn', 'selH2Btn', 'selH3Btn'].forEach(function (id, i) {
    assert.equal(ctx.doc.getElementById(id).getAttribute('aria-label'), 'Heading ' + (i + 1));
  });
  ctx.doc.getElementById('selH2Btn').click();
  assert.equal(types(ctx)[1], 'h2', 'H2 makes the paragraph a heading');
  place(ctx, 'gulls', true);
  ctx.doc.getElementById('selH2Btn').click();
  assert.equal(types(ctx)[1], 'p', 'and back');

  place(ctx, 'gulls', true);
  ctx.doc.getElementById('selMoreBtn').click();
  assert.equal(shown(ctx, 'contextMenu'), true, '••• opens the full menu: nothing is out of reach');
  assert.equal(ctx.doc.getElementById('contextMenu').classList.contains('is-touch'), true, 'its key hints are hidden by touch');
  await appDom.closeApp(ctx.dom);
});

test('with a mouse, right-click opens the full menu as before, and the toolbar is the desktop one', async function () {
  var ctx = open();
  openDraft(ctx);
  pointer(ctx, 'touch');
  pointer(ctx, 'mouse');
  var ed = place(ctx, 'gulls', true);
  assert.equal(ctx.doc.getElementById('selectionToolbar').classList.contains('is-touch'), false);
  ed.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.equal(shown(ctx, 'contextMenu'), true);
  assert.equal(ctx.doc.getElementById('contextMenu').classList.contains('is-touch'), false);
  await appDom.closeApp(ctx.dom);
});
