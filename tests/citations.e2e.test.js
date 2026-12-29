'use strict';

// Citations on the page (review of 23 December 2026, EN-04 C; ADR 0055), in jsdom: a citation shows
// as (Author, year); clicking it shows its reference and changes its key or locator, or removes
// it; Tools › Insert › Citation… and the palette put one at the caret from a search over the
// draft's references; References… holds the BibTeX and says what it could not read and which
// citations have no reference. Layout and real keys are in tests/citations.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var BIB = '@article{smith2020, author = {Smith, Jane and Jones, Bob}, title = {The Big Question}, journal = {Journal of Things}, year = 2020}\n\n' +
  '@book{doe2019, author = {Doe, John}, title = {A Book}, publisher = {Press}, year = 2019}';
var SECTION = '\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n';
var BODY = '# Study\n\nIt is settled [@smith2020, p. 12]. As @doe2019 says, not quite [see @doe2019; @nobody].\n\nA second paragraph.';

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md || BODY + SECTION, { title: 'Study' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await wait(20);
  return ctx;
}

function block(ctx, i) {
  return ctx.App.getDoc().blocks[i];
}

function raw(ctx, i) {
  var b = block(ctx, i);
  return b.variants[b.activeVariant];
}

function editable(ctx, i) {
  return ctx.doc.querySelector('.wo-block[data-block-id="' + block(ctx, i).id + '"] .wo-editable');
}

function chips(ctx, i) {
  return Array.from(editable(ctx, i).querySelectorAll('.wo-cite'));
}

function click(ctx, node) {
  node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
}

function setValue(ctx, id, value) {
  byId(ctx, id).value = value;
  byId(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function caretAtEnd(ctx, node) {
  node.focus();
  var r = ctx.doc.createRange();
  r.selectNodeContents(node);
  r.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function results(ctx) {
  return Array.from(byId(ctx, 'citeResults').querySelectorAll('button'));
}

test('a citation shows as (Author, year), one piece the caret steps over, and the draft keeps its syntax', async function () {
  var ctx = await open();
  var all = chips(ctx, 1);
  assert.deepEqual(all.map(function (c) { return c.textContent; }), ['(Smith & Jones, 2020, p. 12)', 'Doe (2019)', '(see Doe, 2019; nobody?)']);
  assert.equal(all[0].getAttribute('contenteditable'), 'false');
  assert.equal(editable(ctx, 1).textContent.replace(/\u200B/g, ''), 'It is settled (Smith & Jones, 2020, p. 12). As Doe (2019) says, not quite (see Doe, 2019; nobody?).');
  assert.equal(raw(ctx, 1), 'It is settled [@smith2020, p. 12]. As @doe2019 says, not quite [see @doe2019; @nobody].');
  editable(ctx, 1).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' }));
  assert.equal(raw(ctx, 1), 'It is settled [@smith2020, p. 12]. As @doe2019 says, not quite [see @doe2019; @nobody].', 'the page writes back what it read');
});

test('a key with no reference is marked, and named in its title', async function () {
  var ctx = await open();
  var all = chips(ctx, 1);
  assert.ok(!all[0].classList.contains('is-missing'));
  assert.ok(all[2].classList.contains('is-missing'));
  var items = all[2].querySelectorAll('.wo-cite-item');
  assert.ok(!items[0].classList.contains('is-missing'));
  assert.ok(items[1].classList.contains('is-missing'));
  assert.match(all[2].title, /No reference has the key nobody/);
  assert.match(all[0].title, /Smith & Jones \(2020\)\. The Big Question/);
});

test('an @name the draft has no reference for stays a name; code keeps its brackets', async function () {
  var ctx = await open('# T\n\nThanks @gwilym, see `[@smith2020]` and me@example.com.\n' + SECTION);
  assert.equal(chips(ctx, 1).length, 0);
  assert.equal(editable(ctx, 1).textContent.replace(/\u200B/g, ''), 'Thanks @gwilym, see [@smith2020] and me@example.com.');
});

test('clicking a citation shows its reference, with its key and locator to change', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[0]);
  assert.ok(shown(ctx, 'citePopover'));
  assert.equal(byId(ctx, 'citeKey').value, 'smith2020');
  assert.equal(byId(ctx, 'citeLocator').value, 'p. 12');
  assert.equal(byId(ctx, 'citeReference').textContent, 'Smith, J., & Jones, B. (2020). The Big Question. Journal of Things.');
  assert.ok(!byId(ctx, 'citeDeleteBtn').classList.contains('wo-hidden'));

  setValue(ctx, 'citeLocator', 'pp. 3-4');
  setValue(ctx, 'citeKey', 'doe2019');
  assert.equal(byId(ctx, 'citeReference').textContent, 'Doe, J. (2019). A Book. Press.');
  byId(ctx, 'citeApplyBtn').click();
  assert.ok(!shown(ctx, 'citePopover'));
  assert.equal(raw(ctx, 1), 'It is settled [@doe2019, pp. 3-4]. As @doe2019 says, not quite [see @doe2019; @nobody].');
  assert.equal(chips(ctx, 1)[0].textContent, '(Doe, 2019, pp. 3-4)');
});

test('Undo takes a changed citation back', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[0]);
  setValue(ctx, 'citeLocator', '');
  byId(ctx, 'citeApplyBtn').click();
  assert.match(raw(ctx, 1), /^It is settled \[@smith2020\]\./);
  ctx.App.runCommand({ run: 'undo' });
  assert.match(raw(ctx, 1), /^It is settled \[@smith2020, p\. 12\]\./);
});

test('one key of several is changed or removed on its own; a key with no reference says so', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[2].querySelectorAll('.wo-cite-item')[1]);
  assert.equal(byId(ctx, 'citeKey').value, 'nobody');
  assert.equal(byId(ctx, 'citeReference').textContent, 'No reference has the key nobody.');
  byId(ctx, 'citeDeleteBtn').click();
  assert.match(raw(ctx, 1), /not quite \[see @doe2019\]\.$/);

  click(ctx, chips(ctx, 1)[2]);
  assert.equal(byId(ctx, 'citeKey').value, 'doe2019', 'a click on the brackets opens the first key');
  byId(ctx, 'citeDeleteBtn').click();
  assert.match(raw(ctx, 1), /says, not quite\.$/, 'the last key gone, the citation goes, with the space before it');
  assert.equal(chips(ctx, 1).length, 2);
});

test('a citation in running text keeps its form; given a key with no reference it becomes a bracketed one', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[1]);
  assert.equal(byId(ctx, 'citeKey').value, 'doe2019');
  setValue(ctx, 'citeLocator', 'ch. 2');
  byId(ctx, 'citeApplyBtn').click();
  assert.match(raw(ctx, 1), /As @doe2019 \[ch\. 2\] says/);
  assert.equal(chips(ctx, 1)[1].textContent, 'Doe (2019, ch. 2)');

  click(ctx, chips(ctx, 1)[1]);
  setValue(ctx, 'citeKey', 'someone');
  byId(ctx, 'citeApplyBtn').click();
  assert.match(raw(ctx, 1), /As \[@someone, ch\. 2\] says/);
});

test('Apply with the key emptied changes nothing and says why', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[0]);
  setValue(ctx, 'citeKey', '  ');
  byId(ctx, 'citeApplyBtn').click();
  assert.ok(shown(ctx, 'citePopover'));
  assert.equal(byId(ctx, 'citeReference').textContent, 'A citation needs a key.');
  assert.match(raw(ctx, 1), /\[@smith2020, p\. 12\]/);
  byId(ctx, 'citeCloseBtn').click();
  assert.ok(!shown(ctx, 'citePopover'));
});

test('Tools › Insert › Citation… finds a reference by author, year or title and puts it at the caret', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, 2));
  byId(ctx, 'insertCitationBtn').click();
  assert.ok(shown(ctx, 'citePopover'));
  assert.equal(ctx.doc.activeElement, byId(ctx, 'citeSearch'));
  assert.ok(byId(ctx, 'citeDeleteBtn').classList.contains('wo-hidden'), 'nothing to remove yet');
  assert.deepEqual(results(ctx).map(function (b) { return b.textContent; }), ['Doe (2019). A Book', 'Smith & Jones (2020). The Big Question']);

  setValue(ctx, 'citeSearch', 'jones 2020');
  assert.deepEqual(results(ctx).map(function (b) { return b.textContent; }), ['Smith & Jones (2020). The Big Question']);
  setValue(ctx, 'citeSearch', 'zebra');
  assert.equal(results(ctx).length, 0);
  assert.equal(byId(ctx, 'citeResultsNote').textContent, 'No reference matches.');
  setValue(ctx, 'citeSearch', 'big');
  results(ctx)[0].click();
  assert.equal(byId(ctx, 'citeKey').value, 'smith2020');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'citeLocator'));
  setValue(ctx, 'citeLocator', 'p. 7');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 2), 'A second paragraph. [@smith2020, p. 7]');
  assert.equal(chips(ctx, 2)[0].textContent, '(Smith & Jones, 2020, p. 7)');
});

test('Enter in the search takes the first reference found; Enter in the locator applies', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, 2));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeSearch', 'doe');
  byId(ctx, 'citeSearch').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.equal(byId(ctx, 'citeKey').value, 'doe2019');
  byId(ctx, 'citeLocator').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.equal(raw(ctx, 2), 'A second paragraph. [@doe2019]');
});

test('the citation goes where the caret was, between the words', async function () {
  var ctx = await open('# T\n\nBefore after.\n' + SECTION);
  var node = editable(ctx, 1).firstChild;
  var r = ctx.doc.createRange();
  r.setStart(node, 6);
  r.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), 'Before [@doe2019] after.');
});

test('with the caret just after a citation, Citation… opens that one', async function () {
  var ctx = await open('# T\n\nSettled [@doe2019]\n' + SECTION);
  caretAtEnd(ctx, editable(ctx, 1));
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(byId(ctx, 'citeKey').value, 'doe2019');
  assert.ok(!byId(ctx, 'citeDeleteBtn').classList.contains('wo-hidden'));
});

test('the palette offers Insert citation and References', async function () {
  var ctx = await open();
  var labels = ctx.win.WriteOnCommands.paletteCommands(ctx.win.WriteOnCommands.COMMANDS, {}).map(function (c) { return c.label; });
  assert.ok(labels.indexOf('Insert citation…') !== -1);
  assert.ok(labels.indexOf('References…') !== -1);
});

test('a draft with no references says so in the picker, and still takes a key', async function () {
  var ctx = await open('# T\n\nWords.\n');
  caretAtEnd(ctx, editable(ctx, 1));
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(byId(ctx, 'citeResultsNote').textContent, 'This draft has no references yet. Add them in References…');
  setValue(ctx, 'citeKey', 'later2030');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), 'Words. [@later2030]');
  assert.ok(chips(ctx, 1)[0].classList.contains('is-missing'));
});

test('a citation typed by hand becomes its (Author, year) when the caret leaves the paragraph', async function () {
  var ctx = await open();
  var box = editable(ctx, 2);
  box.focus();
  box.textContent = 'Typed [@doe2019] here.';
  box.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ']' }));
  assert.equal(chips(ctx, 2).length, 0, 'not while typing');
  box.dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true }));
  assert.equal(chips(ctx, 2).length, 1);
  assert.equal(raw(ctx, 2), 'Typed [@doe2019] here.');
});

test('References…: the BibTeX, how many were read, and which citations have no reference', async function () {
  var ctx = await open();
  byId(ctx, 'menuReferences').click();
  assert.ok(shown(ctx, 'referencesModal'));
  assert.equal(byId(ctx, 'referencesInput').value, BIB);
  assert.equal(byId(ctx, 'referencesStatus').textContent, '2 references. 1 citation has no reference: nobody.');
  assert.equal(byId(ctx, 'referencesUnread').children.length, 0);
});

test('pasted BibTeX is kept with the draft, the page redrawn, and what could not be read is said and kept', async function () {
  var ctx = await open('# T\n\nSee [@new2024] and [@bad].\n');
  assert.ok(chips(ctx, 1)[0].classList.contains('is-missing'));
  byId(ctx, 'menuReferences').click();
  assert.equal(byId(ctx, 'referencesStatus').textContent, '0 references. 2 citations have no reference: new2024, bad.');
  var pasted = '@book{new2024, author = {New, Nia}, title = {Fresh}, year = 2024}\n@book{bad key, title = {Broken}}';
  setValue(ctx, 'referencesInput', pasted);
  assert.equal(byId(ctx, 'referencesStatus').textContent, '1 reference. 1 entry could not be read and is kept as it is. 1 citation has no reference: bad.');
  assert.equal(byId(ctx, 'referencesUnread').children.length, 1);
  assert.equal(byId(ctx, 'referencesUnread').children[0].textContent, 'Line 2: its key has a space in it. @book{bad key, title = {Broken}}');
  byId(ctx, 'referencesSaveBtn').click();
  assert.ok(!shown(ctx, 'referencesModal'));
  assert.equal(ctx.App.getDoc().meta.references, pasted);
  assert.equal(chips(ctx, 1)[0].textContent, '(New, 2024)');
  assert.match(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), /<!-- references -->\n\n```bibtex\n@book\{new2024[\s\S]*@book\{bad key, title = \{Broken\}\}\n```\n$/);
});

test('closing References without Save keeps what the draft had', async function () {
  var ctx = await open();
  byId(ctx, 'menuReferences').click();
  setValue(ctx, 'referencesInput', '');
  byId(ctx, 'closeReferencesBtn').click();
  assert.ok(!shown(ctx, 'referencesModal'));
  assert.equal(ctx.App.getDoc().meta.references, BIB);
});

test('a .bib file is added to what is there', async function () {
  var ctx = await open();
  byId(ctx, 'menuReferences').click();
  var input = byId(ctx, 'referencesFileInput');
  var file = new ctx.win.File(['@misc{filed2001, title = {From a file}, year = 2001}\n'], 'more.bib', { type: 'text/plain' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await wait(30);
  assert.equal(byId(ctx, 'referencesInput').value, BIB + '\n\n@misc{filed2001, title = {From a file}, year = 2001}');
  assert.equal(byId(ctx, 'referencesStatus').textContent, '3 references. 1 citation has no reference: nobody.');
});

test('the popover\'s References… opens the dialog', async function () {
  var ctx = await open();
  click(ctx, chips(ctx, 1)[0]);
  byId(ctx, 'citeReferencesBtn').click();
  assert.ok(!shown(ctx, 'citePopover'));
  assert.ok(shown(ctx, 'referencesModal'));
});

test('a citation in a table\'s cell reads as (Author, year) when the caret is elsewhere', async function () {
  var ctx = await open('| Claim | Source |\n|---|---|\n| Big | [@doe2019] |\n' + SECTION);
  var cell = ctx.doc.querySelector('.wo-cell[data-r="1"][data-c="1"]');
  assert.equal(cell.textContent, '(Doe, 2019)');
  cell.focus();
  assert.equal(cell.textContent, '[@doe2019]');
});

test('a draft with citations and its references is stored and read back', async function () {
  var ctx = await open();
  var stored = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  assert.equal(stored.meta.references, BIB);
  assert.equal(ctx.Core.storedDraft(stored).meta.references, BIB);
});

test('bold, italic and struck words keep a citation inside them, and are written back as they were', async function () {
  var md = 'It is **so see [@doe2019] there** and *as @doe2019 says* and ***both [@doe2019]*** and ~~not [@doe2019]~~ now.';
  var ctx = await open('# T\n\n' + md + '\n' + SECTION);
  assert.equal(chips(ctx, 1).length, 4);
  assert.equal(chips(ctx, 1)[0].parentNode.tagName, 'STRONG');
  assert.equal(chips(ctx, 1)[1].parentNode.tagName, 'EM');
  assert.equal(chips(ctx, 1)[2].parentNode.tagName + chips(ctx, 1)[2].parentNode.parentNode.tagName, 'EMSTRONG');
  editable(ctx, 1).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: '' }));
  assert.equal(raw(ctx, 1), md);
  click(ctx, chips(ctx, 1)[0]);
  setValue(ctx, 'citeLocator', 'p. 2');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), md.replace('[@doe2019] there', '[@doe2019, p. 2] there'));
});

test('a citation in a note belongs to the note: clicking it opens the note, and Citation… after it adds a new one', async function () {
  var ctx = await open('# T\n\nWords^[see @doe2019] here.\n' + SECTION);
  var inNote = editable(ctx, 1).querySelector('.wo-note .wo-cite');
  assert.equal(inNote.textContent, 'Doe (2019)');
  click(ctx, inNote);
  assert.ok(!shown(ctx, 'citePopover'));
  assert.ok(shown(ctx, 'notePopover'));
});

test('an escaped @ is never a citation, nor one in a link\'s words', async function () {
  var linked = await open('# T\n\nRead [what @doe2019 said](https://a.example/x) today.\n' + SECTION);
  assert.equal(chips(linked, 1).length, 0);
  assert.equal(editable(linked, 1).querySelector('a').textContent, 'what @doe2019 said');
  var ctx = await open('# T\n\nAn escaped \\@doe2019 here.\n' + SECTION);
  assert.equal(chips(ctx, 1).length, 0);
  assert.equal(editable(ctx, 1).textContent.replace(/\u200B/g, ''), 'An escaped @doe2019 here.');
});

test('a citation at the very start of a paragraph is removed cleanly', async function () {
  var ctx = await open('# T\n\n[@doe2019] opens it.\n' + SECTION);
  click(ctx, chips(ctx, 1)[0]);
  byId(ctx, 'citeDeleteBtn').click();
  assert.equal(raw(ctx, 1), 'opens it.');
});

test('with the caret in the words straight after a citation, Citation… opens it; further on, it adds one', async function () {
  var ctx = await open('# T\n\nSettled [@doe2019] and more\n' + SECTION);
  var after = chips(ctx, 1)[0].nextSibling;
  function caretIn(node, offset) {
    var r = ctx.doc.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    ctx.win.getSelection().removeAllRanges();
    ctx.win.getSelection().addRange(r);
    ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  }
  caretIn(after, 0);
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(byId(ctx, 'citeKey').value, 'doe2019');
  byId(ctx, 'citeCloseBtn').click();
  caretIn(after, 4);
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(byId(ctx, 'citeKey').value, '');
  byId(ctx, 'citeCloseBtn').click();
  caretIn(editable(ctx, 1), 0);
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(byId(ctx, 'citeKey').value, '', 'at the start of the paragraph there is none before the caret');
});

test('with no caret in a paragraph, Citation… goes to the end of the paragraph last written in, or says where to put the caret', async function () {
  var ctx = await open();
  ctx.win.getSelection().removeAllRanges();
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  var r = ctx.doc.createRange();
  r.selectNodeContents(byId(ctx, 'editorContainer'));
  ctx.win.getSelection().addRange(r);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  ctx.App.getState().activeBlockId = block(ctx, 2).id;
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 2), 'A second paragraph. [@doe2019]');

  caretAtEnd(ctx, editable(ctx, 2));
  editable(ctx, 2).remove();
  ctx.App.getState().activeBlockId = 'no such block';
  byId(ctx, 'insertCitationBtn').click();
  assert.ok(!shown(ctx, 'citePopover'), 'the caret\'s old place is gone with the page that held it');
  assert.match(byId(ctx, 'toastContainer').textContent, /Put the caret in a paragraph first/);
});

test('a paragraph drawn again since the caret was in it: Citation… goes to its end, not to a place that is gone', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, 2));
  var node = editable(ctx, 2).closest('.wo-block');
  node.replaceWith(node.cloneNode(true));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 2), 'A second paragraph. [@doe2019]');
});

test('a table takes no citation from the menu: it is typed in the cell', async function () {
  var ctx = await open('| Claim | Source |\n|---|---|\n| Big | x |\n' + SECTION);
  ctx.App.getState().activeBlockId = block(ctx, 0).id;
  byId(ctx, 'insertCitationBtn').click();
  assert.ok(!shown(ctx, 'citePopover'));
  assert.match(byId(ctx, 'toastContainer').textContent, /Put the caret in a paragraph first/);
});

test('Apply and Remove do nothing once the citation they were opened on has gone', async function () {
  var ctx = await open();
  byId(ctx, 'citeApplyBtn').click();
  byId(ctx, 'citeDeleteBtn').click();
  var before = raw(ctx, 1);
  click(ctx, chips(ctx, 1)[0]);
  setValue(ctx, 'citeLocator', 'p. 99');
  ctx.App.switchDraft(ctx.App.getDoc().id);
  await wait(20);
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), before, 'the page was drawn again: that citation is another node now');

  caretAtEnd(ctx, editable(ctx, 2));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  byId(ctx, 'citeDeleteBtn').click();
  assert.equal(raw(ctx, 2), 'A second paragraph.', 'Remove on a citation not yet made');
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  var other = ctx.Core.parseWorkingMarkdown('# Other\n\nElsewhere.\n', { title: 'Other' });
  ctx.App.getState().docs.unshift(other);
  ctx.App.switchDraft(other.id);
  await wait(20);
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), 'Elsewhere.');
});

test('keys in the popover: only Enter acts, and Enter with nothing found changes nothing', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, 2));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeSearch', 'zebra');
  byId(ctx, 'citeSearch').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.equal(byId(ctx, 'citeKey').value, '');
  var typed = new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
  byId(ctx, 'citeKey').dispatchEvent(typed);
  assert.equal(typed.defaultPrevented, false);
  assert.ok(shown(ctx, 'citePopover'));
});

test('more references than the list shows: the first eight, and a line saying so', async function () {
  var many = Array.from({ length: 10 }, function (_, i) { return '@book{k' + i + ', author = {Author' + i + ', A}, title = {Work ' + i + '}, year = 200' + i + '}'; }).join('\n');
  var ctx = await open('# T\n\nWords.\n\n<!-- references -->\n\n' + many + '\n');
  caretAtEnd(ctx, editable(ctx, 1));
  byId(ctx, 'insertCitationBtn').click();
  assert.equal(results(ctx).length, 8);
  assert.equal(byId(ctx, 'citeResultsNote').textContent, 'The first 8 of 10. Type more to narrow them.');
});

test('a popover taller than the room under its citation is moved up into the window', async function () {
  var ctx = await open();
  ctx.win.innerHeight = 0;
  click(ctx, chips(ctx, 1)[0]);
  assert.equal(byId(ctx, 'citePopover').style.top, '8px');
});

test('leaving a paragraph with an @ that is no citation draws nothing again; a file box emptied adds nothing', async function () {
  var ctx = await open('# T\n\nMail me@example.com or see `[@doe2019]`.\n' + SECTION);
  var box = editable(ctx, 1);
  var first = box.firstChild;
  box.dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true }));
  assert.equal(box.firstChild, first);
  byId(ctx, 'editorContainer').dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true }));
  byId(ctx, 'menuReferences').click();
  var input = byId(ctx, 'referencesFileInput');
  Object.defineProperty(input, 'files', { value: [], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await wait(20);
  assert.equal(byId(ctx, 'referencesInput').value, BIB);
});

test('a .bib file into an empty box is its entries alone', async function () {
  var ctx = await open('# T\n\nWords.\n');
  byId(ctx, 'menuReferences').click();
  var input = byId(ctx, 'referencesFileInput');
  var file = new ctx.win.File(['@misc{filed2001, title = {From a file}}\r\n'], 'more.bib', { type: 'text/plain' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  byId(ctx, 'referencesOpenBtn').click();
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  for (var tries = 0; tries < 200 && !byId(ctx, 'referencesInput').value; tries += 1) await wait(10); // a file takes as long to read as the machine is busy
  assert.equal(byId(ctx, 'referencesInput').value, '@misc{filed2001, title = {From a file}}');
});

test('Source shows the references in their section; a trip there and back keeps them, and editing them there changes them', async function () {
  var ctx = await open();
  byId(ctx, 'sourceToggleBtn').click();
  await wait(20);
  var box = byId(ctx, 'sourceTextarea');
  assert.match(box.value, /<!-- references -->\n\n```bibtex\n@article\{smith2020/);
  byId(ctx, 'sourceToggleBtn').click();
  await wait(20);
  assert.equal(ctx.App.getDoc().meta.references, BIB);
  assert.equal(chips(ctx, 1)[0].textContent, '(Smith & Jones, 2020, p. 12)');

  byId(ctx, 'sourceToggleBtn').click();
  await wait(20);
  box = byId(ctx, 'sourceTextarea');
  box.value = box.value.replace('Doe, John', 'Roe, John');
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  byId(ctx, 'sourceToggleBtn').click();
  await wait(20);
  assert.equal(chips(ctx, 1)[1].textContent, 'Roe (2019)');
});

/* LaTeX: references.bib beside the .tex, and the server's PDF from the .tex alone ---------------- */

var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

function bytesText(bytes) {
  return typeof bytes === 'string' ? bytes : Buffer.from(bytes).toString('latin1');
}

test('a LaTeX export of a draft that cites its references is a zip: the .tex and references.bib', async function () {
  var ctx = await open();
  for (var id of ['menuExportLatex', 'menuExportTufteBook', 'menuExportTufteHandout']) {
    byId(ctx, id).click();
    await wait(20);
    var made = ctx.App.getLastExport();
    assert.equal(made.filename, 'study.zip', id);
    var zip = bytesText(made.data);
    assert.equal(zip.slice(0, 4), 'PK\u0003\u0004', id);
    assert.ok(zip.indexOf('study.tex') !== -1 && zip.indexOf('references.bib') !== -1, id);
    assert.ok(zip.indexOf('\\bibliography{references}') !== -1, id);
    assert.ok(zip.indexOf('@book{doe2019, author = {Doe, John}') !== -1, id + ' holds the BibTeX itself');
  }
  assert.match(byId(ctx, 'toastContainer').textContent, /Saved study\.zip \(LaTeX, Tufte handout with references\)/);
});

test('a draft that cites nothing it has still gives the plain .tex', async function () {
  var ctx = await open('# Study\n\nNo citations, or only [@nobody].\n' + SECTION);
  byId(ctx, 'menuExportLatex').click();
  await wait(20);
  assert.equal(ctx.App.getLastExport().filename, 'study.tex');
  assert.doesNotMatch(ctx.App.getLastExport().data, /\\bibliography\{/);
});

test('the hosted app\'s PDF is sent the .tex alone, its bibliography written into it', async function () {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var ctx = appDom.open({
    url: 'http://localhost/',
    width: 1400,
    beforeParse: function (win) {
      win.fetch = function (route, init) {
        if (route !== '/api/pdf') return server.fetch(route, init);
        if (init.method === 'GET') return Promise.resolve({ status: 200, text: function () { return Promise.resolve('{"available":true}'); } });
        server.calls.push({ key: 'POST /api/pdf', body: JSON.parse(init.body) });
        return Promise.resolve({ status: 200, arrayBuffer: function () { return Promise.resolve(Uint8Array.from(Buffer.from('%PDF-1.5 made')).buffer); } });
      };
    }
  });
  await ctx.App.getState().accountReady;
  await ctx.App.getState().pdfReady;
  var piece = ctx.Core.parseWorkingMarkdown(BODY + SECTION, { title: 'Study' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await wait(20);
  byId(ctx, 'menuPdfArticle').click();
  await wait(40);
  var sent = server.calls.filter(function (c) { return c.key === 'POST /api/pdf'; })[0];
  assert.equal(sent.body.zip, undefined);
  assert.match(sent.body.tex, /\\begin\{thebibliography\}\{99\}\n\\bibitem\[Doe\(2019\)\]\{doe2019\}/);
  assert.doesNotMatch(sent.body.tex, /\\bibliography\{references\}/);
});

// OQ-17 (stream #259, the owner, 25 December 2026): a printed piece ends with its reference list,
// as the Word and HTML exports do. The list is drawn into the page when the page turns to paper
// (beforeprint, or the print media query where a browser has no such event), from the function the
// exports use. What paper makes of it is in tests/print.journey.test.js.
function printed(ctx) {
  return Array.from(byId(ctx, 'printReferences').children, function (node) { return node.tagName + ': ' + node.innerHTML; });
}

function print(ctx) {
  ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
}

test('going to paper draws the reference list the exports end with: only the works cited, in their order, none for a missing key', async function () {
  var ctx = await open();
  assert.deepEqual(printed(ctx), [], 'nothing is drawn until the page is printed');
  print(ctx);
  assert.deepEqual(printed(ctx), [
    'H2: References',
    'P: Doe, J. (2019). <em>A Book</em>. Press.',
    'P: Smith, J., &amp; Jones, B. (2020). The Big Question. <em>Journal of Things</em>.'
  ]);
  var exported = ctx.Core.resolveCleanBlocks(ctx.App.getDoc(), { keepNotes: true, citations: 'text' }).filter(function (b) { return /^reference/.test(b.id); });
  assert.deepEqual(Array.from(byId(ctx, 'printReferences').children, function (node) { return node.textContent; }),
    Array.from(exported, function (b) { return ctx.Core.stripMarkdownFormatting(b.text); }), 'the same lines as the exports\' blocks');
  assert.equal(byId(ctx, 'printReferences').closest('[contenteditable="true"]'), null, 'it is not part of what is typed');
  assert.equal(byId(ctx, 'editorContainer').contains(byId(ctx, 'printReferences')), false);
  assert.doesNotMatch(byId(ctx, 'printReferences').textContent, /nobody/, 'a key with no reference has no line, as in the exports');
});

test('the printed list is of the draft as it is at each printing: a citation removed, the references changed, another draft', async function () {
  var ctx = await open('# Study\n\nOne [@smith2020].\n\nTwo [@doe2019].' + SECTION);
  print(ctx);
  assert.equal(printed(ctx).length, 3);

  // A citation goes: its work leaves the list, though the draft still has its reference.
  var box = editable(ctx, 2);
  box.textContent = 'Two.';
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  print(ctx);
  assert.deepEqual(printed(ctx), ['H2: References', 'P: Smith, J., &amp; Jones, B. (2020). The Big Question. <em>Journal of Things</em>.']);

  // The references change in References…: the line follows.
  click(ctx, byId(ctx, 'menuReferences'));
  setValue(ctx, 'referencesInput', '@book{smith2020, author = {Smith, Jane}, title = {Another Title}, year = 2021, url = {https://example.org/a_b}}');
  click(ctx, byId(ctx, 'referencesSaveBtn'));
  print(ctx);
  assert.deepEqual(printed(ctx), ['H2: References', 'P: Smith, J. (2021). <em>Another Title</em>. <a href="https://example.org/a_b">https://example.org/a_b</a>']);

  // A draft that cites nothing prints no list, not even its heading.
  var plain = ctx.Core.parseWorkingMarkdown('# Plain\n\nNo sources here.', { title: 'Plain' });
  ctx.App.getState().docs.unshift(plain);
  ctx.App.switchDraft(plain.id);
  print(ctx);
  assert.deepEqual(printed(ctx), []);
});

test('where a browser says only that its media is now print, the list is drawn then too', async function () {
  var listeners = [];
  var paper = { matches: false, media: 'print', addEventListener: function (type, run) { listeners.push(run); } };
  var ctx = appDom.open({
    beforeParse: function (win) {
      win.matchMedia = function (query) {
        if (query === 'print') return paper;
        return { matches: false, media: query, addEventListener: function () {}, removeEventListener: function () {}, addListener: function () {}, removeListener: function () {} };
      };
    }
  });
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(BODY + SECTION, { title: 'Study' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  assert.equal(listeners.length, 1, 'one listener on the print query');
  listeners[0]();
  assert.deepEqual(printed(ctx), [], 'a change that is not to paper draws nothing');
  paper.matches = true;
  listeners[0]();
  assert.equal(printed(ctx).length, 3);
});

test('a citation put in at the start of a line leaves the line break before it', async function () {
  var ctx = await open('# T\n\nOne\\\ntwo.\n' + SECTION);
  var node = Array.from(editable(ctx, 1).childNodes).pop();
  ctx.win.getSelection().collapse(node, 0);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  byId(ctx, 'insertCitationBtn').click();
  setValue(ctx, 'citeKey', 'doe2019');
  byId(ctx, 'citeApplyBtn').click();
  assert.equal(raw(ctx, 1), 'One\\\n[@doe2019] two.');
});
