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
  var ctx = appDom.open({
    beforeParse: function (win) {
      win.open = function (url, name, features) { opened.push({ url: url, name: name, features: features }); return null; };
    }
  });
  ctx.opened = opened;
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
  assert.equal(appDom.shown(ctx, 'selectionToolbar'), true);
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
// Nested bold and italic (src/emphasis.js): **bold *and italic* words**, as CommonMark reads it

/** The words of a paragraph with their looks: b for bold, i for italic. */
function looks(ed) {
  var out = [];
  var walker = ed.ownerDocument.createTreeWalker(ed, 4);
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    var look = (n.parentElement.closest('strong') ? 'b' : '') + (n.parentElement.closest('em') ? 'i' : '');
    var last = out[out.length - 1];
    if (last && last[1] === look) last[0] += n.nodeValue;
    else out.push([n.nodeValue, look]);
  }
  return out;
}

var NESTED = [['A ', ''], ['bold and ', 'b'], ['italic', 'bi'], [' word', 'b'], [' here.', '']];

test('nested bold and italic: opened, shown with no marks, and exported as it came', async function () {
  var ctx = open();
  var md = '# Harbour\n\nA **bold and *italic* word** here.\n\nAn *italic and __bold__ phrase* too.\n';
  openDraft(ctx, md);
  assert.deepEqual(looks(editableWith(ctx, 'A bold')), NESTED);
  assert.deepEqual(looks(editableWith(ctx, 'An italic')), [['An ', ''], ['italic and ', 'i'], ['bold', 'bi'], [' phrase', 'i'], [' too.', '']]);
  assert.equal(await ctx.App.exportCleanMarkdown(), md, 'open, then export: the same Markdown');
  await appDom.closeApp(ctx.dom);
});

test('nested bold and italic: pasted Markdown is shown nested at once', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = place(ctx, ' waited');
  paste(ctx, ed, ' **really *very* much**');
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls **really *very* much** waited.');
  assert.deepEqual(looks(editableWith(ctx, 'really')).slice(1, 4), [['really ', 'b'], ['very', 'bi'], [' much', 'b']]);
  await appDom.closeApp(ctx.dom);
});

test('nested bold and italic: editing the paragraph, or italicising a word in bold, keeps how it looks', async function () {
  var ctx = open();
  openDraft(ctx, 'A **bold and *italic* word** here.\n\nA truly bold phrase.');
  var ed = editableWith(ctx, 'A bold');
  textNodeWith(ed, ' here.').nodeValue = ' here, and more.';
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
  var runs = ctx.Core.parseInlineRuns(variants(ctx)[0]);
  assert.equal(ctx.Core.stripMarkdownFormatting(variants(ctx)[0]), 'A bold and italic word here, and more.', 'no marks left showing');
  assert.deepEqual(Array.from(runs, function (r) { return (r.bold ? 'b' : '') + (r.italic ? 'i' : ''); }), ['', 'b', 'bi', 'b', '']);

  place(ctx, 'truly bold phrase', true);
  press(ctx, { key: 'b', ctrlKey: true });
  place(ctx, 'bold phrase', false);
  var node = textNodeWith(editableWith(ctx, 'truly'), 'bold');
  var r = ctx.doc.createRange();
  r.setStart(node, node.nodeValue.indexOf('bold'));
  r.setEnd(node, node.nodeValue.indexOf('bold') + 4);
  selectRange(ctx, r);
  press(ctx, { key: 'i', ctrlKey: true });
  assert.deepEqual(looks(editableWith(ctx, 'truly')), [['A ', ''], ['truly ', 'b'], ['bold', 'bi'], [' phrase', 'b'], ['.', '']]);
  await appDom.closeApp(ctx.dom);
});

/** Type at the end of the paragraph that shows `words`, as the browser would, and return what it stores. */
function editEnd(ctx, words, added) {
  var ed = editableWith(ctx, words);
  var walker = ctx.doc.createTreeWalker(ed, 4);
  var last = null;
  for (var n = walker.nextNode(); n; n = walker.nextNode()) last = n;
  last.nodeValue += added;
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
  return variants(ctx)[ctx.App.getDoc().blocks.findIndex(function (b) { return b.variants[0].indexOf(words.split(' ')[0]) !== -1; })];
}

test('slice M3: the editor writes nested bold and italic the standard way', async function () {
  var ctx = open();
  openDraft(ctx, 'A truly bold phrase.\n\nA gently italic phrase.\n\nOld **very **bold** phrase** kept.');
  place(ctx, 'truly bold phrase', true);
  press(ctx, { key: 'b', ctrlKey: true });
  var node = textNodeWith(editableWith(ctx, 'truly'), 'bold');
  var r = ctx.doc.createRange();
  r.setStart(node, node.nodeValue.indexOf('bold'));
  r.setEnd(node, node.nodeValue.indexOf('bold') + 4);
  selectRange(ctx, r);
  press(ctx, { key: 'i', ctrlKey: true });
  assert.equal(variants(ctx)[0], 'A **truly *bold* phrase**.');

  place(ctx, 'gently italic phrase', true);
  press(ctx, { key: 'i', ctrlKey: true });
  node = textNodeWith(editableWith(ctx, 'gently'), 'italic');
  r = ctx.doc.createRange();
  r.setStart(node, node.nodeValue.indexOf('italic'));
  r.setEnd(node, node.nodeValue.indexOf('italic') + 6);
  selectRange(ctx, r);
  press(ctx, { key: 'b', ctrlKey: true });
  assert.equal(variants(ctx)[1], 'A *gently **italic** phrase*.');

  assert.equal(editEnd(ctx, 'Old very', ' Yes.'), 'Old **very** bold **phrase** kept. Yes.', 'an old line is written the standard way once edited, looking the same');
  var stored = Array.from(ctx.Core.parseInlineRuns(variants(ctx)[2]), function (x) { return [x.text, x.bold ? 'b' : '']; });
  assert.deepEqual(stored, [['Old ', ''], ['very', 'b'], [' bold ', ''], ['phrase', 'b'], [' kept. Yes.', '']]);
  await appDom.closeApp(ctx.dom);
});

test('slice M3: escaped marks show as themselves and stay escaped when the paragraph is edited', async function () {
  var ctx = open();
  openDraft(ctx, 'Say \\*not italic\\* and 3 \\< 4.');
  var ed = editableWith(ctx, 'Say');
  assert.equal(ed.textContent, 'Say *not italic* and 3 < 4.');
  assert.equal(ed.querySelector('em'), null);
  assert.equal(editEnd(ctx, 'Say', ' Done.'), 'Say \\*not italic\\* and 3 \\< 4. Done.');
  await appDom.closeApp(ctx.dom);
});

test('slice M3: <address> links and code with backticks in it show, edit and export', async function () {
  var ctx = open();
  var md = '# Harbour\n\nSee <https://example.com/h> and ``a ` b`` here.\n';
  openDraft(ctx, md);
  var ed = editableWith(ctx, 'See');
  assert.equal(ed.querySelector('a.wo-link').getAttribute('href'), 'https://example.com/h');
  assert.equal(ed.querySelector('code').textContent, 'a ` b');
  assert.equal(await ctx.App.exportCleanMarkdown(), md, 'opened, then exported: the same Markdown');
  assert.equal(editEnd(ctx, 'See', ' Ok.'), 'See [https://example.com/h](https://example.com/h) and ``a ` b`` here. Ok.', 'edited, the link is written as links are');
  await appDom.closeApp(ctx.dom);
});

test('slice M4: typing "#### " makes heading 4, the menu makes heading 5, and both export', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = enterAtEnd(ctx);
  typeInto(ctx, ed, '#### ');
  assert.equal(ctx.App.getDoc().blocks[3].type, 'h4');
  typeInto(ctx, lastEditable(ctx), 'Small heading');
  assert.equal(variants(ctx)[3], 'Small heading');
  assert.equal(lastEditable(ctx).closest('.wo-block').getAttribute('data-type'), 'h4');

  place(ctx, 'Nets dried');
  ctx.App.getState().blockMenuId = ctx.App.getDoc().blocks[2].id;
  var chip = ctx.doc.querySelector('.js-blk-type[data-type="h5"]');
  assert.ok(chip, 'the paragraph menu offers H5');
  assert.ok(ctx.doc.querySelector('.js-blk-type[data-type="h6"]'), 'and H6');
  assert.equal(ctx.doc.querySelector('#contextMenu .wo-type-chip'), null, 'the right-click menu holds no types (ED-16)');
  chip.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true }));
  assert.equal(ctx.App.getDoc().blocks[2].type, 'h5');
  var md = await ctx.App.exportCleanMarkdown();
  assert.match(md, /\n##### Nets dried in the sun\.\n\n#### Small heading\n$/);
  await appDom.closeApp(ctx.dom);
});

/** A caret in a paragraph after `words`, in the text node that holds them. */
function caretAfter(ctx, words) {
  var ed = editableWith(ctx, words);
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focus'));
  var node = textNodeWith(ed, words);
  var r = ctx.doc.createRange();
  r.setStart(node, node.nodeValue.indexOf(words) + words.length);
  r.collapse(true);
  selectRange(ctx, r);
  return ed;
}

test('slice M4: a hard line break shows as a line, is kept on edit, and Shift+Enter makes one', async function () {
  var ctx = open();
  openDraft(ctx, '# Poem\n\nRoses are red,\\\nviolets blue.\n\nSugar is sweet and so are you.');
  var ed = editableWith(ctx, 'Roses');
  assert.equal(ed.querySelectorAll('br.wo-br').length, 1, 'the break is a line on the page');
  assert.equal(editEnd(ctx, 'Roses', ' Yes.'), 'Roses are red,\\\nviolets blue. Yes.', 'edited, the break is kept');

  caretAfter(ctx, 'Sugar is sweet');
  var ev = press(ctx, { key: 'Enter', shiftKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(variants(ctx)[2], 'Sugar is sweet\\\n and so are you.');
  assert.equal(types(ctx).length, 3, 'no new paragraph');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(variants(ctx)[2], 'Sugar is sweet and so are you.', 'Undo takes the break away');

  caretAfter(ctx, 'Poem');
  press(ctx, { key: 'Enter', shiftKey: true });
  assert.equal(variants(ctx)[0], 'Poem', 'a heading takes no break');
  assert.equal(await ctx.App.exportCleanMarkdown(), '# Poem\n\nRoses are red,\\\nviolets blue. Yes.\n\nSugar is sweet and so are you.\n');
  await appDom.closeApp(ctx.dom);
});

test('slice M4: Shift+Enter at the end of a paragraph, then typing, puts the words on a new line', async function () {
  var ctx = open();
  openDraft(ctx, '> First line');
  var ed = caretAfter(ctx, 'First line');
  press(ctx, { key: 'Enter', shiftKey: true });
  assert.equal(variants(ctx)[0], 'First line', 'a break with nothing after it is not stored');
  var sel = ctx.win.getSelection();
  var at = sel.getRangeAt(0);
  var text = ctx.doc.createTextNode('second line');
  at.insertNode(text);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
  assert.equal(variants(ctx)[0], 'First line\\\nsecond line');
  assert.match(working(ctx), /\n> First line\\\n> second line\n/);

  openDraft(ctx, 'A **bold** end.');
  caretAfter(ctx, 'bold');
  press(ctx, { key: 'Enter', shiftKey: true });
  var bed = editableWith(ctx, 'end.');
  assert.equal(bed.querySelectorAll('br').length, 1, 'mid-paragraph, no extra line is added');
  assert.equal(variants(ctx)[0], 'A **bold**\\\n end.', 'the marks close before the break');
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
  assert.equal(appDom.shown(ctx, 'linkPopover'), true, 'the link box opens');
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('linkUrlInput'), 'ready for the address');
  assert.equal(ctx.doc.getElementById('linkRemoveBtn').classList.contains('wo-hidden'), true, 'nothing to remove yet');
  ctx.doc.getElementById('linkUrlInput').value = 'example.com/gulls';
  ctx.doc.getElementById('linkForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(appDom.shown(ctx, 'linkPopover'), false);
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
  assert.equal(appDom.shown(ctx, 'linkPopover'), true, 'still open');
  assert.match(ctx.doc.getElementById('linkStatus').textContent, /web address/);
  ctx.doc.getElementById('linkUrlInput').value = 'javascript:alert(1)';
  ctx.doc.getElementById('linkApplyBtn').click();
  assert.equal(appDom.shown(ctx, 'linkPopover'), true);
  ctx.doc.getElementById('linkUrlInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(appDom.shown(ctx, 'linkPopover'), false);
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls waited.');
  await appDom.closeApp(ctx.dom);
});

test('Link (Ctrl+Shift+K) with no selection takes the word at the caret, or puts the address itself in', async function () {
  var ctx = open();
  openDraft(ctx, 'The boats came in late.\n\nNets dried.');
  place(ctx, 'boats');
  press(ctx, { key: 'K', ctrlKey: true, shiftKey: true });
  assert.equal(appDom.shown(ctx, 'linkPopover'), true, 'Ctrl+Shift+K opens the link box (Ctrl+K is the palette)');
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
  assert.equal(appDom.shown(ctx, 'linkPopover'), true);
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
  assert.equal(appDom.shown(ctx, 'linkPopover'), false);

  link('the wall').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
  assert.equal(ctx.opened[ctx.opened.length - 1].url, 'https://example.com/sea-wall', 'Ctrl+click opens it at once');
  assert.equal(appDom.shown(ctx, 'linkPopover'), false);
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

test('the right-click menu holds no formats (ED-16): Link is on the selection toolbar, beside Quote', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = place(ctx, 'gulls', true);
  ed.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.equal(appDom.shown(ctx, 'contextMenu'), true);
  assert.equal(ctx.doc.getElementById('ctxLinkBtn'), null);
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  place(ctx, 'gulls', true);
  var btn = ctx.doc.getElementById('selLinkBtn');
  assert.equal(btn.previousElementSibling.id, 'selQuoteBtn');
  btn.click();
  assert.equal(appDom.shown(ctx, 'contextMenu'), false);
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
  assert.equal(appDom.shown(ctx, 'contextMenu'), false, 'no full menu over the words');
  assert.equal(appDom.shown(ctx, 'selectionToolbar'), true, 'the toolbar instead');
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
  assert.equal(appDom.shown(ctx, 'contextMenu'), true, '••• opens the full menu: nothing is out of reach');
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
  assert.equal(appDom.shown(ctx, 'contextMenu'), true);
  assert.equal(ctx.doc.getElementById('contextMenu').classList.contains('is-touch'), false);
  await appDom.closeApp(ctx.dom);
});

// ---------------------------------------------------------------------------------------------
// Slice M2: code blocks, nested lists, start numbers, strikethrough, addresses linked as typed

/** The working .md without the title line the draft opened with. */
function body(ctx) {
  return working(ctx).replace(/^<!-- title: .* -->\n\n/, '');
}

function levels(ctx) {
  return Array.from(ctx.App.getDoc().blocks, function (b) { return b.type + (b.indent || 0); });
}

/** Type the words and then a space, as the browser would: the input event carries just the space. */
function typeThenSpace(ctx, ed, text) {
  ed.textContent = text + ' ';
  caretAtEnd(ctx, ed);
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
}

function caretAt(ctx, ed, offset) {
  ed.focus();
  ed.dispatchEvent(new ctx.win.FocusEvent('focus'));
  var r = ctx.doc.createRange();
  r.setStart(ed.firstChild, offset);
  r.collapse(true);
  selectRange(ctx, r);
}

test('M2: "```js" then Enter starts a code block; Enter adds lines, twice at the end leaves it; it is stored and exported as a fence', async function () {
  var ctx = open();
  openDraft(ctx, '# Harbour\n\nStart.');
  typeInto(ctx, enterAtEnd(ctx), '```js');
  press(ctx, { key: 'Enter' });
  assert.deepEqual(types(ctx), ['h1', 'p', 'code']);
  var code = lastEditable(ctx);
  assert.ok(code.classList.contains('wo-code'), 'the block is a code block');
  assert.equal(code.getAttribute('data-lang'), 'js');
  assert.equal(code.getAttribute('spellcheck'), 'false');
  assert.match(code.getAttribute('aria-label'), /^Code /);

  typeInto(ctx, code, 'if (a || b) { go(); }');
  assert.equal(variants(ctx)[2], 'if (a || b) { go(); }', 'braces and bars are code, not an alternative');
  caretAt(ctx, code, 'if (a || b) { go(); }'.length);
  press(ctx, { key: 'Enter' });
  assert.equal(variants(ctx)[2], 'if (a || b) { go(); }\n', 'Enter is a new line in the code');
  assert.deepEqual(types(ctx), ['h1', 'p', 'code']);
  caretAt(ctx, lastEditable(ctx), variants(ctx)[2].length);
  press(ctx, { key: 'Enter' });
  assert.deepEqual(types(ctx), ['h1', 'p', 'code', 'p'], 'Enter on the empty last line leaves the code');
  assert.equal(variants(ctx)[2], 'if (a || b) { go(); }');
  assert.equal(ctx.doc.activeElement, lastEditable(ctx), 'the caret is in the paragraph after it');

  assert.match(working(ctx), /\n```js\nif \(a \|\| b\) \{ go\(\); \}\n```\n/);
  assert.match(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), /```js\nif \(a \|\| b\) \{ go\(\); \}\n```/);
  await appDom.closeApp(ctx.dom);
});

test('M2: in a code block, Markdown and typography stay as typed and no format applies; Backspace at its start makes it a paragraph', async function () {
  var ctx = open();
  openDraft(ctx, 'Intro.\n\n```\nx = "a" -- *b*\n```');
  var code = editableWith(ctx, 'x = ');
  assert.equal(code.textContent, 'x = "a" -- *b*\n', 'the code shows as it is, the last line break the page\'s own');
  assert.equal(code.querySelector('em'), null);
  typeInto(ctx, code, 'x = "a" -- *b* https://example.com ');
  assert.equal(variants(ctx)[1], 'x = "a" -- *b* https://example.com ', 'no curly quotes, dashes or links in code');
  place(ctx, 'example', true);
  assert.equal(appDom.shown(ctx, 'selectionToolbar'), false, 'no format toolbar inside code');
  caretAt(ctx, editables(ctx)[1], 0);
  press(ctx, { key: 'Backspace' });
  assert.deepEqual(types(ctx), ['p', 'p']);
  press(ctx, { key: 'z', ctrlKey: true });
  assert.deepEqual(types(ctx), ['p', 'code'], 'Undo brings the code back');
  await appDom.closeApp(ctx.dom);
});

test('M2: the paragraph menu makes a paragraph code and back, its lines joined', async function () {
  var ctx = open();
  openDraft(ctx, '```\none\ntwo\n```\n\nAfter.');
  var chip = ctx.doc.querySelector('.js-blk-type[data-type="code"]');
  assert.ok(chip, 'the paragraph menu has Code');
  place(ctx, 'After');
  ctx.App.getState().blockMenuId = ctx.App.getDoc().blocks[1].id;
  chip.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(types(ctx), ['code', 'code']);
  ctx.App.getState().blockMenuId = ctx.App.getDoc().blocks[0].id;
  ctx.doc.querySelector('.js-blk-type[data-type="p"]').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(types(ctx), ['p', 'code']);
  assert.equal(variants(ctx)[0], 'one two');
  await appDom.closeApp(ctx.dom);
});

test('M2: Tab nests a list item under the one above, up to three levels; Shift+Tab, Backspace and Enter on an empty item bring it back', async function () {
  var ctx = open();
  openDraft(ctx, '- nets\n\n- floats\n\n- ropes');
  place(ctx, 'nets');
  var first = press(ctx, { key: 'Tab' });
  assert.equal(first.defaultPrevented, false, 'the first item has nothing to nest under, so Tab moves on as usual');
  place(ctx, 'floats');
  assert.equal(press(ctx, { key: 'Tab' }).defaultPrevented, true);
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul0']);
  assert.equal(ctx.doc.activeElement.textContent, 'floats', 'the caret stays in the item');
  place(ctx, 'ropes');
  press(ctx, { key: 'Tab' });
  press(ctx, { key: 'Tab' });
  press(ctx, { key: 'Tab' });
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul2'], 'three levels at most');
  assert.deepEqual(markers(ctx), ['•', '◦', '▪']);
  assert.equal(ctx.doc.querySelectorAll('.wo-block')[2].getAttribute('data-indent'), '2');
  assert.equal(body(ctx), '- nets\n\n    - floats\n\n        - ropes\n');
  assert.equal(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), '- nets\n    - floats\n        - ropes\n');

  place(ctx, 'ropes');
  press(ctx, { key: 'Tab', shiftKey: true });
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul1'], 'Shift+Tab, a level back');
  caretAtEnd(ctx, editableWith(ctx, 'ropes'));
  press(ctx, { key: 'Enter' });
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul1', 'ul1'], 'Enter keeps the level');
  press(ctx, { key: 'Enter' });
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul1', 'ul0'], 'Enter on an empty nested item brings it back a level');
  caretAt(ctx, editableWith(ctx, 'floats'), 0);
  press(ctx, { key: 'Backspace' });
  assert.deepEqual(levels(ctx), ['ul0', 'ul0', 'ul1', 'ul0'], 'Backspace at a nested item\'s start brings it back a level');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.deepEqual(levels(ctx), ['ul0', 'ul1', 'ul1', 'ul0'], 'and Undo nests it again');
  await appDom.closeApp(ctx.dom);
});

test('M2: numbered items count per level, and a nested numbered list starts at 1', async function () {
  var ctx = open();
  openDraft(ctx, '1. cast off\n\n2. haul in\n\n3. come home');
  place(ctx, 'haul');
  press(ctx, { key: 'Tab' });
  assert.deepEqual(markers(ctx), ['1.', '1.', '2.']);
  assert.equal(body(ctx), '1. cast off\n\n    1. haul in\n\n2. come home\n');
  await appDom.closeApp(ctx.dom);
});

test('M2: a numbered list typed from "3. " starts at 3, on the page, in the .md and the exports', async function () {
  var ctx = open();
  openDraft(ctx, '# Harbour\n\nStart.');
  typeInto(ctx, enterAtEnd(ctx), '3. cast off');
  typeInto(ctx, enterAtEnd(ctx), 'haul in');
  assert.deepEqual(markers(ctx), ['', '', '3.', '4.']);
  assert.match(working(ctx), /\n3\. cast off\n\n4\. haul in\n$/);
  assert.match(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()), /\n3\. cast off\n4\. haul in\n$/);
  assert.match(ctx.win.WriteOnNotes.html(ctx.App.getDoc(), ctx.Core, ctx.win.WriteOnPublish.renderHtmlRuns), /<ol start="3">\s*<li>cast off<\/li>\s*<li>haul in<\/li>\s*<\/ol>/);
  var first = editableWith(ctx, 'cast off');
  caretAt(ctx, first, 0);
  press(ctx, { key: 'Backspace' });
  assert.deepEqual(markers(ctx), ['', '', '', '1.'], 'taken out of the list, the start goes with it');
  await appDom.closeApp(ctx.dom);
});

test('M2: Strikethrough on the selection toolbar strikes the words and takes it off again, with undo', async function () {
  var ctx = open();
  openDraft(ctx);
  place(ctx, 'gulls', true);
  var btn = ctx.doc.getElementById('selStrikeBtn');
  assert.equal(btn.getAttribute('aria-label'), 'Strikethrough');
  btn.click();
  assert.equal(variants(ctx)[1], 'The boats came in late and the ~~gulls~~ waited.');
  var struck = editableWith(ctx, 'gulls').querySelector('s');
  assert.equal(struck && struck.textContent, 'gulls', 'the page shows it struck through');
  assert.equal(ctx.win.getSelection().toString(), 'gulls', 'the words stay selected');
  btn.click();
  assert.equal(variants(ctx)[1], 'The boats came in late and the gulls waited.', 'pressed again, it comes off');
  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(variants(ctx)[1], 'The boats came in late and the ~~gulls~~ waited.');

  place(ctx, 'boats', true);
  btn.click();
  assert.equal(variants(ctx)[1], 'The ~~boats~~ came in late and the ~~gulls~~ waited.');

  var ed = editableWith(ctx, 'boats');
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' }));
  assert.equal(variants(ctx)[1], 'The ~~boats~~ came in late and the ~~gulls~~ waited.', 'editing keeps the Markdown');
  await appDom.closeApp(ctx.dom);
});

test('M2: a bare address becomes a link once the space after it is typed; Ctrl+Z straight after takes back only the link', async function () {
  var ctx = open();
  openDraft(ctx);
  var ed = editableWith(ctx, 'Nets dried');
  typeThenSpace(ctx, ed, 'Nets dried at https://example.com/harbour.');
  assert.equal(variants(ctx)[2], 'Nets dried at [https://example.com/harbour](https://example.com/harbour). ');
  var a = ed.querySelector('a.wo-link');
  assert.equal(a && a.getAttribute('data-href'), 'https://example.com/harbour');
  assert.equal(a.textContent, 'https://example.com/harbour', 'the full stop is not part of it');
  assert.equal(ctx.win.getSelection().anchorNode.nodeValue, '. ', 'the caret is after the space');

  press(ctx, { key: 'z', ctrlKey: true });
  assert.equal(variants(ctx)[2], 'Nets dried at https://example.com/harbour. ', 'Undo leaves the address as typed');
  assert.equal(editableWith(ctx, 'Nets dried').querySelector('a'), null);

  typeThenSpace(ctx, editableWith(ctx, 'Nets dried'), 'See www.example.com');
  assert.equal(variants(ctx)[2], 'See [www.example.com](https://www.example.com) ', 'www. addresses too, opened over https');
  typeThenSpace(ctx, editableWith(ctx, 'boats'), 'Mail me at example.com');
  assert.equal(variants(ctx)[1], 'Mail me at example.com ', 'a bare host is left alone');
  await appDom.closeApp(ctx.dom);
});

test('M2: a .md with every new format opens into its blocks and shows them', async function () {
  var ctx = open();
  openDraft(ctx, 'Was ~~late~~.\n\n```py\nprint(1)\n```\n\n5. five\n\n    - under');
  assert.deepEqual(levels(ctx), ['p0', 'code0', 'ol0', 'ul1']);
  assert.deepEqual(markers(ctx), ['', '', '5.', '◦']);
  assert.equal(editableWith(ctx, 'late').querySelector('s').textContent, 'late');
  assert.equal(editableWith(ctx, 'print').getAttribute('data-lang'), 'py');
  await appDom.closeApp(ctx.dom);
});
