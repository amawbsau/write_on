'use strict';

// The words around a picture or an equation stay as written when it is captioned, changed or removed,
// and a caption reads back as typed or is refused (stream #188, picture-words). With the other places
// that take a piece out of a paragraph, or put one in after a line break.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var PIC = '![a](https://a.test/p.png)';

function block(text, type) { return { id: 'b0', type: type || 'p', variants: [text], activeVariant: 0 }; }

async function withApp(first, act) {
  var second = { id: 'b1', type: 'p', variants: ['Last.'], activeVariant: 0 };
  var draft = { id: 'doc-a', title: 'Harbour', updatedAt: 2, overflow: [], meta: {}, blocks: [first, second] };
  var ctx = appDom.open({ drafts: [draft] });
  try {
    await appDom.settle(ctx);
    await act(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

/** Runs `act` for each case in one app: its words put on the page as the first paragraph, with nothing to undo. */
function eachCase(cases, textOf, act) {
  return withApp(block(''), function (ctx) {
    cases.forEach(function (one) {
      var doc = JSON.parse(JSON.stringify(ctx.App.getDoc()));
      doc.blocks[0].variants = [textOf(one)];
      ctx.App.getState().undoStack = [{ docId: doc.id, json: JSON.stringify(doc) }];
      ctx.App.performUndo();
      byId(ctx, 'toastContainer').textContent = '';
      act(ctx, one);
    });
  });
}

function words(ctx) { return ctx.App.getDoc().blocks[0].variants[0]; }

function click(ctx, node) { node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true })); }

/** The page's own pictures or equations: a click on one inside a take, a ghost or a note opens that instead. */
function shown(ctx, selector) {
  return Array.from(ctx.doc.querySelectorAll('[data-block-id="b0"] ' + selector)).filter(function (n) { return !n.closest('.wo-alt, .wo-ghost, .wo-note'); });
}

function openPicture(ctx, n) { click(ctx, shown(ctx, '.wo-inline-image')[n || 0]); }

function type(ctx, id, text) {
  byId(ctx, id).value = text;
  byId(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function selectText(ctx, text) {
  var editable = ctx.doc.querySelector('[data-block-id="b0"] .wo-editable');
  var walker = ctx.doc.createTreeWalker(editable, 4);
  var node = walker.nextNode();
  while (node.nodeValue.indexOf(text) === -1) node = walker.nextNode();
  var range = ctx.doc.createRange();
  range.setStart(node, node.nodeValue.indexOf(text));
  range.setEnd(node, node.nodeValue.indexOf(text) + text.length);
  return { blockId: 'b0', editable: editable, range: range, text: text };
}

function sweep(ctx, text) {
  ctx.App.getState().selectionState = selectText(ctx, text);
  click(ctx, byId(ctx, 'selOverflowBtn'));
}

/* Captions */

test('a caption is kept as typed, whatever marks are in it, and one Undo takes it back', async function () {
  var captions = ['costs $$5 $&', '$` and $\'', '$1 $<n>', 'a \\ b', 'a | b', 'a || b', '(one) *two*', '{a}', '“q” & <b>'];
  var before = 'one  \ntwo ' + PIC + '  `x  y`\\\nthree';
  await eachCase(captions, function () { return before; }, function (ctx, caption) {
    openPicture(ctx);
    type(ctx, 'imgCaptionInput', caption);
    assert.equal(words(ctx), before.replace('[a]', function () { return '[' + caption + ']'; }));
    assert.equal(shown(ctx, '.wo-inline-image-caption')[0].textContent, caption);
    openPicture(ctx);
    assert.equal(byId(ctx, 'imgCaptionInput').value, caption);
    assert.equal(ctx.App.performUndo(), true);
    assert.equal(words(ctx), before);
  });
});

test('a caption typed a letter at a time is one Undo; the next picture’s is another', async function () {
  var before = PIC + ' and ![b](https://a.test/q.png)';
  await withApp(block(before), function (ctx) {
    openPicture(ctx, 0);
    ['H', 'Ho', 'Hom', 'Home'].forEach(function (text) { type(ctx, 'imgCaptionInput', text); });
    openPicture(ctx, 1);
    ['Q', 'Qu'].forEach(function (text) { type(ctx, 'imgCaptionInput', text); });
    assert.equal(words(ctx), '![Home](https://a.test/p.png) and ![Qu](https://a.test/q.png)');
    ctx.App.performUndo();
    assert.equal(words(ctx), '![Home](https://a.test/p.png) and ![b](https://a.test/q.png)');
    ctx.App.performUndo();
    assert.equal(words(ctx), before);
    assert.equal(ctx.App.performUndo(), false);
  });
});

test('a caption that would not read back as typed is refused in words, and the draft keeps the last that did', async function () {
  var cases = [
    ['See ' + PIC + '.', 'the [last] boat'],
    ['See ' + PIC + '.', '{a || b}'],
    ['See ' + PIC + '.', '{~~x~~}'],
    ['Open { here || there ' + PIC, 'shut }'],
    ['A ` here ' + PIC, 'b `'],
    ['US$x ' + PIC, 'b$ c']
  ];
  await eachCase(cases, function (one) { return one[0]; }, function (ctx, one) {
    openPicture(ctx);
    type(ctx, 'imgCaptionInput', one[1]);
    assert.equal(words(ctx), one[0], one[1]);
    assert.equal(byId(ctx, 'imgCaptionInput').value, one[1], 'the field keeps what was typed');
    assert.equal(byId(ctx, 'imgCaptionInput').getAttribute('aria-invalid'), 'true');
    assert.match(byId(ctx, 'toastContainer').textContent, /can’t keep this caption\. It still has “a”\./);
    assert.equal(ctx.App.performUndo(), false, 'nothing to undo');
    openPicture(ctx);
    assert.equal(byId(ctx, 'imgCaptionInput').hasAttribute('aria-invalid'), false);
    type(ctx, 'imgCaptionInput', '[');
    type(ctx, 'imgCaptionInput', 'fine');
    assert.equal(words(ctx), one[0].replace('![a]', '![fine]'));
    assert.equal(byId(ctx, 'imgCaptionInput').hasAttribute('aria-invalid'), false);
  });
});

/* The picture meant */

test('of the same picture twice, the one clicked is captioned and removed', async function () {
  await withApp(block(PIC + ' and ' + PIC + ' end'), function (ctx) {
    openPicture(ctx, 1);
    type(ctx, 'imgCaptionInput', 'second');
    assert.equal(words(ctx), PIC + ' and ![second](https://a.test/p.png) end');
    ctx.App.performUndo();
    openPicture(ctx, 1);
    click(ctx, byId(ctx, 'imgDeleteBtn'));
    assert.equal(words(ctx), PIC + ' and end');
    ctx.App.performUndo();
    assert.equal(words(ctx), PIC + ' and ' + PIC + ' end');
  });
});

test('the same picture in code, a take, ghosted text or a note is left alone', async function () {
  var others = ['`' + PIC + '`', '{' + PIC + ' || two}', '{one || ' + PIC + '}', '{~~' + PIC + '  x~~}', '^[' + PIC + ']', '`![` ![z](https://a.test/z.png)'];
  await eachCase(others, function (other) { return other + '  so ' + PIC + ' it is'; }, function (ctx, other) {
    var pictures = shown(ctx, '.wo-inline-image').length;
    openPicture(ctx, pictures - 1);
    type(ctx, 'imgCaptionInput', 'c');
    assert.equal(words(ctx), other + '  so ![c](https://a.test/p.png) it is');
    click(ctx, byId(ctx, 'imgDeleteBtn'));
    assert.equal(words(ctx), other + '  so it is');
  });
});

test('a picture in a take, opened as a new drawing is, keeps the take’s other words', async function () {
  await withApp(block('Go {' + PIC + ' x || >two  ' + PIC + '} on'), function (ctx) {
    ctx.App.openImagePopover('b0', ctx.doc.querySelector('.wo-inline-image'));
    type(ctx, 'imgCaptionInput', 'b || c');
    assert.equal(words(ctx), 'Go {' + PIC + ' x || >two  ' + PIC + '} on');
    type(ctx, 'imgCaptionInput', 'b');
    assert.equal(words(ctx), 'Go {' + PIC + ' x || >two  ![b](https://a.test/p.png)} on');
  });
});

test('a picture in a table cell shows there and opens no card; one the draft does not hold is said in words (ADR 0084)', async function () {
  var cases = [['![a](data:image/png;base64,iVBORw0KGgo=)', 'img'], [PIC, '.wo-inline-image-missing']];
  for (var one of cases) {
    var table = '| a |\n| --- |\n| ' + one[0] + ' |';
    await withApp(block(table, 'table'), function (ctx) {
      click(ctx, ctx.doc.querySelector('[data-block-id="b0"] ' + one[1]));
      assert.ok(byId(ctx, 'imagePopover').classList.contains('wo-hidden'));
      assert.equal(words(ctx), table);
    });
  }
});

/* What is left when a piece goes */

var REMOVED = [
  ['one  \ntwo ' + PIC, 'one  \ntwo'],
  ['one  \ntwo ' + PIC + ' three', 'one  \ntwo three'],
  ['`a  b`  c ' + PIC + ' d  e', '`a  b`  c d  e'],
  ['one\\\n' + PIC + ' two', 'one\\\ntwo'],
  ['one ' + PIC + '\\\ntwo', 'one\\\ntwo'],
  ['one\\\n' + PIC + '\\\ntwo', 'one\\\ntwo'],
  ['one\\\n' + PIC, 'one'],
  ['**a**' + PIC + '**b**', '**ab**']
];

test('removing a picture changes only the place it was, and one Undo brings it back', async function () {
  await eachCase(REMOVED, function (one) { return one[0]; }, function (ctx, one) {
    openPicture(ctx);
    click(ctx, byId(ctx, 'imgDeleteBtn'));
    assert.equal(words(ctx), one[1]);
    ctx.App.performUndo();
    assert.equal(words(ctx), one[0]);
  });
});

function withEquation(one) { return one[0].replace(PIC, function () { return '$x$'; }); }

test('removing an equation changes only the place it was; changing one, only the equation', async function () {
  await eachCase(REMOVED, withEquation, function (ctx, one) {
    var before = withEquation(one);
    click(ctx, shown(ctx, '.wo-math')[0]);
    type(ctx, 'mathInput', 'y');
    click(ctx, byId(ctx, 'mathApplyBtn'));
    assert.equal(words(ctx), before.replace('$x$', function () { return '$y$'; }));
    click(ctx, shown(ctx, '.wo-math')[0]);
    click(ctx, byId(ctx, 'mathDeleteBtn'));
    assert.equal(words(ctx), one[1]);
  });
});

test('the equation clicked is the one changed, with others in code, takes and ghosted text before it', async function () {
  await eachCase(['`$x$`', '{$x$ || $z$}', '{~~$x$~~}'], function (other) { return other + ' then $x$ on'; }, function (ctx, other) {
    click(ctx, shown(ctx, '.wo-math')[0]);
    click(ctx, byId(ctx, 'mathDeleteBtn'));
    assert.equal(words(ctx), other + ' then on');
  });
});

test('an equation reads back as typed, or is refused in words and stays in its box with nothing changed', async function () {
  var typed = [
    ['a \\$5 b', false, true], ['\\text{if $y$}', true, true], ['a\nb', true, true], ['a $ b', false, false], ['a$$b', true, false],
    ['5\\$', true, false], ['{||x|| || y}', false, false], ['a\n\nb', true, false], ['a\n- b', true, false], ['a \n  = b', true, true], ['\\\\\nb', true, true], ['a\nb', false, false]
  ];
  await eachCase(typed, function () { return 'one  two $x$ on'; }, function (ctx, one) {
    click(ctx, shown(ctx, '.wo-math')[0]);
    assert.equal(byId(ctx, 'mathInput').hasAttribute('aria-invalid'), false);
    type(ctx, 'mathInput', one[0]);
    byId(ctx, 'mathDisplayCheck').checked = one[1];
    click(ctx, byId(ctx, 'mathApplyBtn'));
    var mark = one[1] ? '$$' : '$';
    assert.equal(words(ctx), one[2] ? 'one  two ' + mark + one[0] + mark + ' on' : 'one  two $x$ on', one[0]);
    assert.equal(appDom.shown(ctx, 'mathPopover'), !one[2]);
    if (one[2]) {
      click(ctx, shown(ctx, '.wo-math')[0]);
      assert.equal(byId(ctx, 'mathInput').value, one[0]);
      return;
    }
    assert.equal(byId(ctx, 'mathInput').value, one[0]);
    assert.equal(byId(ctx, 'mathInput').getAttribute('aria-invalid'), 'true');
    assert.match(byId(ctx, 'toastContainer').textContent, /can’t keep this equation as typed/);
    assert.equal(ctx.App.performUndo(), false, 'nothing to undo');
    type(ctx, 'mathInput', 'z');
    assert.equal(byId(ctx, 'mathInput').hasAttribute('aria-invalid'), false);
    click(ctx, byId(ctx, 'mathApplyBtn'));
    assert.equal(words(ctx), 'one  two $z$ on'.replace(/\$/g, function () { return mark; }));
  });
});

test('chosen words that can’t be an equation stay words, and the app says so', async function () {
  await eachCase(['costs a $5 b on', 'costs a b2 on'], function (text) { return text; }, function (ctx, text) {
    ctx.App.insertOrWrapMathSelection('b0', selectText(ctx, text.indexOf('$') === -1 ? 'b' : 'a $5 b'));
    assert.equal(words(ctx), text);
    assert.match(byId(ctx, 'toastContainer').textContent, /can’t keep this equation as typed/);
    assert.equal(ctx.App.performUndo(), false);
  });
});

test('sweeping words to Overflow keeps the line breaks and spaces of the rest', async function () {
  await withApp(block('`a  b` one\\\ntwo gone three  four'), function (ctx) {
    sweep(ctx, 'gone');
    assert.equal(words(ctx), '`a  b` one\\\ntwo three  four');
    ctx.App.performUndo();
    sweep(ctx, 'two gone three  four');
    assert.equal(words(ctx), '`a  b` one');
  });
});

/* A piece put in after a line break */

test('a note added at the start of a line leaves the line break before it', async function () {
  await withApp(block('one\\\ntwo'), function (ctx) {
    ctx.App.getState().contextTarget = { blockId: 'b0', caretRange: selectText(ctx, 'two').range };
    click(ctx, byId(ctx, 'ctxSideNoteBtn'));
    assert.equal(words(ctx), 'one\\\n^[two]');
  });
});
