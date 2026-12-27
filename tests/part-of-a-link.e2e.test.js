'use strict';

// Every command on part of a link, of struck words or of a new thought (stream #188, part-of-a-link):
// what is stored, that the page reads it back and draws it the same, that the same command takes it off,
// and that Undo puts the paragraph back. Before, a piece cut out of one of these lost it: the words left
// the link, and their address was gone.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Links = require('../src/links.js');
var Notes = require('../src/notes.js');

var U = 'https://e.com/';

async function open() {
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'one', type: 'p', variants: ['The boats came in.'], activeVariant: 0 }] }],
    width: 1400
  });
  ctx.state = ctx.App.getState();
  await appDom.settle(ctx);
  return ctx;
}

function block(ctx) { return ctx.App.getDoc().blocks[0]; }
function stored(ctx) { return ctx.App.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; }).join('\n'); }
/** The words on the page, without the places it makes for the caret. */
function words(ctx) { return editable(ctx).textContent.replace(/[\u200B\u2060]/g, ''); }
function editable(ctx) { return ctx.doc.querySelector('#editorContainer .wo-block .wo-editable'); }

function show(ctx, md, type) {
  var b = block(ctx);
  b.type = type || 'p';
  b.variants = ctx.win.JSON.parse(JSON.stringify([md]));
  b.activeVariant = 0;
  ctx.App.getDoc().blocks.length = 1;
  ctx.App.getDoc().overflow.length = 0;
  ctx.state.undoStack.length = 0;
  ctx.App.toggleSpineView(false); // draws the page
}

/** The place `n` letters into the paragraph's text; at a seam between two texts, in the one `after` it or before. */
function placeAt(ctx, n, after) {
  var walker = ctx.doc.createTreeWalker(editable(ctx), 4);
  var at = 0;
  for (var node = walker.nextNode(); node; node = walker.nextNode()) {
    var end = at + node.nodeValue.length;
    if (n < end || (n === end && !after)) return [node, n - at];
    at = end;
  }
  throw new Error('no place ' + n);
}

/** The words selected as a double click or a drag leaves them, inside the text they are in. */
function choose(ctx, words) {
  var text = editable(ctx).textContent;
  var from = text.indexOf(words);
  assert.notEqual(from, -1, words + ' is in ' + text);
  var range = ctx.doc.createRange();
  var start = placeAt(ctx, from, true);
  var end = placeAt(ctx, from + words.length, false);
  range.setStart(start[0], start[1]);
  range.setEnd(end[0], end[1]);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  ctx.state.selectionState = { blockId: block(ctx).id, text: range.toString(), range: range, editable: editable(ctx) };
}

function click(ctx, id) { appDom.byId(ctx, id).click(); }

var DO = {
  bold: function (ctx) { ctx.App.runCommand({ run: 'bold' }); },
  italic: function (ctx) { ctx.App.runCommand({ run: 'italic' }); },
  strike: function (ctx) { click(ctx, 'selStrikeBtn'); },
  ghost: function (ctx) { ctx.App.runCommand({ run: 'ghost' }); },
  take: function (ctx) { ctx.App.runCommand({ run: 'inlineAlt' }); }
};

/** The page's own reading of the paragraph, as typing a letter would store it. */
function typed(ctx) {
  editable(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
  return stored(ctx);
}

/** `words` of `md` selected and the command run: `want` is stored, read back, and undone. */
function does(ctx, md, picked, command, want, type) {
  var said = command + ' on "' + picked + '" of ' + md;
  show(ctx, md, type);
  var text = words(ctx);
  choose(ctx, picked);
  DO[command](ctx);
  assert.equal(stored(ctx), want, said);
  assert.equal(words(ctx), text, said + ' keeps every word on the page');
  assert.equal(typed(ctx), want, said + ' is read back as stored');
  ctx.App.performUndo();
  assert.equal(stored(ctx), md, said + ', undone');
}

/** The same, then the command again on the same words: `off` (else `md`) is stored. */
function onAndOff(ctx, md, words, command, want, off, type) {
  does(ctx, md, words, command, want, type);
  show(ctx, want, type);
  choose(ctx, words);
  DO[command](ctx);
  assert.equal(stored(ctx), off || md, command + ' again on "' + words + '" of ' + want);
}

var LINK = 'go [long link](' + U + ') on';
var STRUCK = 'go ~~struck words~~ on';
var THOUGHT = 'go [new thought]{.newthought} on';

test('bold, italic and struck on part of a link keep its address, in one link where Markdown can say so', async function () {
  var ctx = await open();
  onAndOff(ctx, LINK, 'long', 'bold', 'go [**long** link](' + U + ') on');
  onAndOff(ctx, LINK, 'link', 'italic', 'go [long *link*](' + U + ') on');
  onAndOff(ctx, LINK, 'long link', 'bold', 'go **[long link](' + U + ')** on');
  onAndOff(ctx, LINK, 'long link', 'italic', 'go *[long link](' + U + ')* on');
  onAndOff(ctx, LINK, 'go long', 'bold', '**go** [**long** link](' + U + ') on');
  onAndOff(ctx, LINK, 'link on', 'italic', 'go [long *link*](' + U + ') *on*');
  onAndOff(ctx, LINK, 'go long link on', 'bold', '**go [long link](' + U + ') on**');
  // The app reads no struck words inside a link's [words], so the link is in two, each with its address.
  onAndOff(ctx, LINK, 'long', 'strike', 'go ~~[long](' + U + ')~~[ link](' + U + ') on');
  onAndOff(ctx, LINK, 'long link', 'strike', 'go ~~[long link](' + U + ')~~ on');
  onAndOff(ctx, LINK, 'go long', 'strike', '~~go [long](' + U + ')~~[ link](' + U + ') on');
  await appDom.closeApp(ctx.dom);
});

test('the same on part of struck words and of a new thought', async function () {
  var ctx = await open();
  onAndOff(ctx, STRUCK, 'struck', 'bold', 'go ~~**struck** words~~ on');
  onAndOff(ctx, STRUCK, 'struck words', 'italic', 'go ~~*struck words*~~ on');
  onAndOff(ctx, STRUCK, 'go struck', 'bold', '**go** ~~**struck** words~~ on');
  does(ctx, STRUCK, 'struck', 'strike', 'go struck ~~words~~ on');
  does(ctx, STRUCK, 'struck words', 'strike', 'go struck words on');
  does(ctx, STRUCK, 'go struck', 'strike', '~~go struck words~~ on');
  onAndOff(ctx, THOUGHT, 'new', 'bold', 'go [**new** thought]{.newthought} on');
  onAndOff(ctx, THOUGHT, 'new thought', 'italic', 'go [*new thought*]{.newthought} on');
  onAndOff(ctx, THOUGHT, 'thought on', 'bold', 'go [new **thought**]{.newthought} **on**');
  onAndOff(ctx, THOUGHT, 'new', 'strike', 'go [~~new~~ thought]{.newthought} on');
  onAndOff(ctx, THOUGHT, 'thought on', 'strike', 'go [new ~~thought~~]{.newthought} ~~on~~');
  await appDom.closeApp(ctx.dom);
});

test('nested in bold, in struck words, in a new thought and in a quote', async function () {
  var ctx = await open();
  onAndOff(ctx, '**go [long link](' + U + ') on**', 'long', 'bold', '**go** [long **link**](' + U + ') **on**');
  onAndOff(ctx, '**go [long link](' + U + ') on**', 'long', 'italic', '**go [*long* link](' + U + ') on**');
  onAndOff(ctx, '**go ~~struck words~~ on**', 'struck', 'italic', '**go** ~~***struck* words**~~ **on**', '**go** ~~**struck words**~~ **on**');
  onAndOff(ctx, '~~go [long link](' + U + ') on~~', 'long', 'bold', '~~go [**long** link](' + U + ') on~~');
  onAndOff(ctx, '[go [long link](' + U + ')]{.newthought} on', 'long', 'bold', '[go [**long** link](' + U + ')]{.newthought} on');
  onAndOff(ctx, '\u201Cgo [long link](' + U + ')\u201D.', 'long', 'bold', '\u201Cgo [**long** link](' + U + ')\u201D.', null, 'quote');
  onAndOff(ctx, '\u201C[long link](' + U + ')\u201D', 'long', 'strike', '\u201C~~[long](' + U + ')~~[ link](' + U + ')\u201D', null, 'quote');
  // Struck, {~~word~~} would be a ghost and out of every export: it stays as it is, and the rest is struck.
  does(ctx, 'go [long](' + U + ') {word} on', 'long {word', 'strike', 'go ~~[long](' + U + ')~~ {word} on');
  // What a mark can't cross is left as it was, with its own words.
  onAndOff(ctx, 'go {now || >late} [long link](' + U + ') on', 'long', 'bold', 'go {now || >late} [**long** link](' + U + ') on');
  onAndOff(ctx, 'a `x` [b \\* c](' + U + ') d', 'x b', 'bold', 'a `x` [**b** \\* c](' + U + ') d');
  await appDom.closeApp(ctx.dom);
});

test('a ghost and a take made of part of a link keep its address, and so do the words brought back', async function () {
  var ctx = await open();
  var L = '[long](' + U + ')';
  var REST = '[ link](' + U + ')';
  does(ctx, LINK, 'long', 'ghost', 'go {~~' + L + '~~}' + REST + ' on');
  does(ctx, LINK, 'long link', 'ghost', 'go {~~[long link](' + U + ')~~} on');
  does(ctx, LINK, 'go long', 'ghost', '{~~go ' + L + '~~}' + REST + ' on');
  does(ctx, STRUCK, 'struck', 'ghost', 'go {~~~~struck~~~~}~~ words~~ on');
  does(ctx, THOUGHT, 'new', 'ghost', 'go {~~[new]{.newthought}~~}[ thought]{.newthought} on');
  [LINK, STRUCK].forEach(function (md) {
    show(ctx, md);
    choose(ctx, md === LINK ? 'long' : 'struck');
    DO.ghost(ctx);
    editable(ctx).querySelector('.wo-ghost').click();
    click(ctx, 'ghostRestoreBtn');
    assert.equal(stored(ctx), md, 'brought back as it was');
  });

  function takes(md, words, want) {
    show(ctx, md);
    choose(ctx, words);
    DO.take(ctx);
    assert.equal(stored(ctx), want);
    assert.equal(typed(ctx), want, 'read back as stored');
  }
  takes(LINK, 'long', 'go {' + L + ' || ' + L + '}' + REST + ' on');
  assert.equal(editable(ctx).querySelector('.wo-alt-label a').getAttribute('data-href'), U);
  takes(LINK, 'go long', '{go ' + L + ' || go ' + L + '}' + REST + ' on');
  takes(THOUGHT, 'new', 'go {[new]{.newthought} || [new]{.newthought}}[ thought]{.newthought} on');
  assert.equal(editable(ctx).querySelector('.wo-alt-label .wo-newthought').textContent, 'new');
  assert.equal(ctx.Core.resolveInlineClean(stored(ctx)), 'go new thought on');
  // {~~ opens a ghost, so a take can't begin with struck words: these are taken unstruck, as they were.
  takes(STRUCK, 'struck', 'go {struck || struck}~~ words~~ on');

  takes(STRUCK, ' words', 'go ~~struck~~ {words || words} on');

  // Another take of linked words is linked as they are, so choosing it keeps the address.
  takes(LINK, 'long', 'go {' + L + ' || ' + L + '}' + REST + ' on');
  appDom.byId(ctx, 'altNewInput').value = 'short';
  appDom.byId(ctx, 'altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(stored(ctx), 'go {' + L + ' || >[short](' + U + ')}' + REST + ' on');
  assert.equal(appDom.byId(ctx, 'altSettleBtn').textContent, 'Keep \u201Cshort\u201D');
  click(ctx, 'altSettleBtn');
  assert.equal(stored(ctx), 'go [short link](' + U + ') on');
  await appDom.closeApp(ctx.dom);
});

test('a paragraph with a comment in it, as a paste from Word leaves one, is read and formatted all the same', async function () {
  var ctx = await open();
  show(ctx, LINK);
  editable(ctx).appendChild(ctx.doc.createComment('StartFragment'));
  editable(ctx).querySelector('a').appendChild(ctx.doc.createComment('EndFragment'));
  assert.equal(typed(ctx), LINK);
  choose(ctx, 'long');
  DO.bold(ctx);
  assert.equal(stored(ctx), 'go [**long** link](' + U + ') on');
  await appDom.closeApp(ctx.dom);
});

test('a take of part of a link can still be suggested for', async function () {
  var ctx = await open();
  function suggested(md) {
    show(ctx, md);
    choose(ctx, 'big');
    DO.take(ctx);
    assert.ok(appDom.shown(ctx, 'altAiSuggestBtn'), 'Suggest is offered');
    click(ctx, 'altAiSuggestBtn');
    var takes = ctx.Core.parseInlineTokens(stored(ctx)).find(function (t) { return t.kind === 'alt'; }).options;
    return Array.from(takes);
  }
  var plain = suggested('a big boat');
  assert.ok(plain.length > 1);
  assert.deepEqual(suggested('a [big boat](' + U + ')'), plain.map(function (w) { return Links.markdown(w, U); }));
  await appDom.closeApp(ctx.dom);
});

test('a new link over part of one, and over its edge, has its own address and leaves the rest', async function () {
  var ctx = await open();
  var N = 'https://new.example/';
  function pasted(md, words, want) {
    show(ctx, md);
    choose(ctx, words);
    var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
    ev.clipboardData = { items: [], files: [], types: ['text/plain'], getData: function (t) { return t === 'text/plain' || t === 'text' ? N : ''; } };
    editable(ctx).dispatchEvent(ev);
    assert.equal(stored(ctx), want, N + ' over "' + words + '" of ' + md);
    assert.equal(typed(ctx), want, 'read back as stored');
    ctx.App.performUndo();
    assert.equal(stored(ctx), md);
  }
  pasted(LINK, 'long', 'go [long](' + N + ')[ link](' + U + ') on');
  pasted(LINK, 'long link', 'go [long link](' + N + ') on');
  pasted(LINK, 'go long', '[go long](' + N + ')[ link](' + U + ') on');
  pasted(STRUCK, 'struck', 'go ~~[struck](' + N + ') words~~ on');
  pasted(THOUGHT, 'thought on', 'go [new [thought](' + N + ')]{.newthought}[ on](' + N + ')');

  function boxed(md, words, want) {
    show(ctx, md);
    choose(ctx, words);
    ctx.App.runCommand({ run: 'link' });
    appDom.byId(ctx, 'linkUrlInput').value = N;
    click(ctx, 'linkApplyBtn');
    assert.equal(stored(ctx), want, 'the link box on "' + words + '" of ' + md);
  }
  boxed(LINK, 'long', 'go [long link](' + N + ') on'); // on a link's own words the box changes that link
  boxed(LINK, 'link on', 'go [long ](' + U + ')[link on](' + N + ')');
  boxed(STRUCK, 'words on', 'go ~~struck [words](' + N + ')~~[ on](' + N + ')');
  await appDom.closeApp(ctx.dom);
});

test('a note, an equation, a citation and Overflow on part of one', async function () {
  var ctx = await open();
  function note(command, words) {
    choose(ctx, words);
    ctx.state.activeBlockId = 'one';
    ctx.App.runCommand({ run: command });
  }
  show(ctx, LINK);
  note('sideNote', 'long');
  assert.equal(stored(ctx), 'go^[[long](' + U + ')][ link](' + U + ') on');
  show(ctx, THOUGHT);
  note('marginNote', 'new');
  assert.equal(stored(ctx), 'go[new]{.marginnote}[ thought]{.newthought} on');

  [[LINK, 'long'], [THOUGHT, 'new']].forEach(function (c) {
    show(ctx, c[0]);
    choose(ctx, c[1]);
    click(ctx, 'selMathBtn');
    assert.match(stored(ctx), new RegExp('\\$' + c[1] + '\\$'));
  });

  // Citation… with words selected goes after them, inside nothing it cuts: the link keeps its address on both sides.
  show(ctx, '**all bold** [long link](' + U + ') on');
  var box = editable(ctx);
  ctx.state.activeBlockId = 'one';
  choose(ctx, 'long');
  box.dispatchEvent(new ctx.win.Event('keyup', { bubbles: true }));
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  click(ctx, 'insertCitationBtn');
  appDom.byId(ctx, 'citeKey').value = 'smith2000';
  click(ctx, 'citeApplyBtn');
  assert.equal(stored(ctx), '**all bold** [long](' + U + ') [@smith2000] [ link](' + U + ') on');

  show(ctx, 'a b c [long blue link](' + U + ') on');
  choose(ctx, 'blue');
  ctx.App.runCommand({ run: 'sweep' });
  assert.equal(ctx.App.getDoc().overflow[0].text.trim(), '[blue](' + U + ')');
  assert.equal(stored(ctx), 'a b c [long link](' + U + ') on');
  ctx.App.performUndo();
  assert.equal(stored(ctx), 'a b c [long blue link](' + U + ') on');
  await appDom.closeApp(ctx.dom);
});

test('what formatting part of one stores is exported right', async function () {
  var ctx = await open();
  var win = ctx.win;
  function draft(md) { show(ctx, md); return ctx.App.getDoc(); }
  function html(md) { return Notes.article(draft(md), ctx.Core, win.WriteOnPublish.renderHtmlRuns).html; }
  function latex(md) { return ctx.Core.exportLatex ? ctx.Core.exportLatex(draft(md)) : win.WriteOnLatex.exportLatex(draft(md)); }
  var part = 'go [**long** link](' + U + ') and ~~**struck** words~~';
  assert.match(html(part), /<a href="https:\/\/e\.com\/"[^>]*><strong>long<\/strong> link<\/a>/);
  assert.match(latex(part), /\\href\{https:\/\/e\.com\/\}\{\\textbf\{long\} link\}/);
  assert.equal(ctx.Core.resolveInlineClean(part), part);
  var word = Buffer.from(win.WriteOnDocx.exportDocxBytes(draft(part))).toString('utf8'); // the parts in it aren't compressed
  assert.match(word, /<w:hyperlink [^>]*><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><w:b\/><\/w:rPr><w:t xml:space="preserve">long<\/w:t><\/w:r><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve"> link<\/w:t><\/w:r><\/w:hyperlink>/);
  // A take or a ghost brought away from beside the rest leaves one link and one run of struck words.
  assert.equal(ctx.Core.resolveInlineClean('go {[long](' + U + ') || [short](' + U + ')}[ link](' + U + ') on'), LINK);
  assert.equal(ctx.Core.joinMarkdownSegments('~~struck~~', '~~ words~~'), '~~struck words~~');
  assert.equal(ctx.Core.joinMarkdownSegments('[a](' + U + ')', '[b](https://other.com/)'), '[a](' + U + ')[b](https://other.com/)');
  await appDom.closeApp(ctx.dom);
});
