'use strict';

// A reviewer's CriticMarkup opened or pasted (stream #259, slice K7: EN-05; ADR 0079), in jsdom:
// the marks as takes, ghosts and margin notes, the notice with Take all and Refuse all, one undo
// step, and the reviewer's file never written over.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var REVIEWED = '# Report\n\nThe plan is {~~quick~>fast~~} and {--very--} cheap{>>Says who?<<}.\n\n{++A new end.++}\n';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 40); }); }

async function open(options) {
  var ctx = appDom.open(Object.assign({ width: 1400 }, options));
  await appDom.settle(ctx);
  return ctx;
}

async function openFile(ctx, text, name) {
  var input = ctx.doc.getElementById('browserFileInput');
  Object.defineProperty(input, 'files', { value: [new ctx.win.File([text], name || 'report.critic.md')], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await wait(100);
}

function variants(ctx) { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[0]; }); }
function box(ctx) { return ctx.doc.getElementById('fileAlert'); }
function labels(ctx) { return Array.from(box(ctx).querySelectorAll('button')).map(function (b) { return b.textContent; }); }
function said(ctx) { return box(ctx).classList.contains('wo-hidden') ? '' : box(ctx).querySelector('p').textContent; }
async function press(ctx, label) {
  Array.from(box(ctx).querySelectorAll('button')).filter(function (b) { return b.textContent === label; })[0].click();
  await wait();
}
/** A save, as any change asks for one. */
function save(ctx) {
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  return wait(260);
}
function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

/** Text pasted at the paragraph's end; `more` is what else is on the clipboard, { html, picture }. */
function paste(ctx, editable, text, more) {
  var r = ctx.doc.createRange();
  r.selectNodeContents(editable);
  r.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  var with_ = more || {};
  var files = with_.picture ? [new ctx.win.File(['x'], with_.picture, { type: 'image/png' })] : [];
  ev.clipboardData = {
    items: files.map(function (file) { return { kind: 'file', type: file.type, getAsFile: function () { return file; } }; }),
    files: files, getData: function (type) { return type === 'text/plain' ? text : type === 'text/html' ? with_.html || '' : ''; }
  };
  editable.dispatchEvent(ev);
  return wait();
}

test('a reviewed file opens as a draft of its own, its marks takes, ghosts and notes, and says so', async function () {
  var ctx = await open();
  await openFile(ctx, REVIEWED);
  assert.deepEqual(variants(ctx), ['Report', 'The plan is {quick || >fast} and {~~very~~} cheap[Says who?]{.marginnote}.', '{ || >A new end.}']);
  assert.equal(ctx.App.getDoc().filePath, null, 'kept in no file: Save would write over the reviewer\'s');
  assert.equal(ctx.doc.querySelectorAll('#pageView .wo-alt').length, 2);
  assert.equal(ctx.doc.querySelectorAll('#pageView .wo-ghost').length, 1);
  assert.equal(ctx.doc.querySelectorAll('#pageView .wo-note').length, 1);
  assert.match(said(ctx), /^Marks in this file: 3 changes and 1 comment\. .*Take all and Refuse all settle every change here, your own takes/);
  assert.deepEqual(labels(ctx), ['Take all', 'Refuse all', 'Close']);
  await press(ctx, 'Close');
  assert.equal(said(ctx), '');
  assert.equal(variants(ctx).length, 3);
  await appDom.closeApp(ctx.dom);
});

test('Take all and Refuse all settle what is left, each as one undo step', async function () {
  var ctx = await open();
  await openFile(ctx, REVIEWED);
  ctx.App.getDoc().blocks[0].variants[0] = 'Report {mine || >my own}';
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx), ['Report {mine || >my own}', 'The plan is fast and  cheap[Says who?]{.marginnote}.', 'A new end.']);
  assert.match(toasts(ctx), /Took 3 changes/);
  assert.equal(said(ctx), '');
  assert.equal(ctx.App.performUndo(), true);
  assert.equal(variants(ctx)[2], '{ || >A new end.}');

  await openFile(ctx, REVIEWED);
  await press(ctx, 'Refuse all');
  assert.deepEqual(variants(ctx), ['Report', 'The plan is quick and very cheap[Says who?]{.marginnote}.']);
  await appDom.closeApp(ctx.dom);
});

test('Take all goes back to the draft it is about; with none left, or the draft gone, it says so', async function () {
  var ctx = await open();
  var other = ctx.App.getDoc().id;
  await openFile(ctx, REVIEWED);
  var id = ctx.App.getDoc().id;
  ctx.App.switchDraft(other);
  await press(ctx, 'Take all');
  assert.equal(ctx.App.getDoc().id, id);
  assert.equal(variants(ctx)[2], 'A new end.');

  await openFile(ctx, REVIEWED);
  ctx.App.getDoc().blocks.forEach(function (b) { b.variants = ['Settled.']; });
  await press(ctx, 'Take all');
  assert.match(toasts(ctx), /No changes are left to choose/);

  await openFile(ctx, REVIEWED);
  ctx.App.getDoc().meta.deletedAt = Date.now();
  await press(ctx, 'Refuse all');
  assert.match(toasts(ctx), /no longer in the Library/);
  await appDom.closeApp(ctx.dom);
});

test('from Source, what was typed there is kept; a finished draft is left as it is', async function () {
  var ctx = await open();
  await openFile(ctx, REVIEWED);
  ctx.App.toggleSourceMode();
  await press(ctx, 'Take all');
  assert.equal(ctx.App.getState().sourceMode, false);
  assert.equal(variants(ctx)[2], 'A new end.');

  await openFile(ctx, REVIEWED);
  ctx.App.getDoc().meta.finished = true;
  var before = variants(ctx);
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx), before);
  assert.match(said(ctx), /3 changes/, 'and the notice stays');
  await appDom.closeApp(ctx.dom);
});

test('the writer\'s own takes and ghosts of the same words are never the reviewer\'s', async function () {
  var ctx = await open();
  await openFile(ctx, '# Notes\n\nA {~~very~~} long {a || >b} start.\n\nEnd {~~very~~}.\n', 'notes.md');
  await paste(ctx, ctx.doc.querySelectorAll('.wo-block[data-type="p"] .wo-editable')[1], ' Not {--very--} {~~a~>b~~} or {--so--}.');
  assert.match(said(ctx), /3 changes\./);
  var p = ctx.App.getDoc().blocks[2];
  p.variants[0] = 'The end' + p.variants[0].slice(3);
  await save(ctx);
  assert.match(said(ctx), /^Marks in what you pasted: 3 changes\. .* 1 can’t be told from your own marks now, so Take all and Refuse all leave it/);
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx).slice(1), ['A {~~very~~} long {a || >b} start.', 'The end {~~very~~}. Not {~~very~~} b or .']);
  assert.match(toasts(ctx), /Took 2 changes; 1 change is left for you to choose/);
  await appDom.closeApp(ctx.dom);
});

test('the writer\'s own ghost of the same words is not said to be left; it is, to the letter', async function () {
  var ctx = await open();
  await openFile(ctx, '{~~very~~} good and {--very--} bad.\n');
  assert.match(said(ctx), /: 1 change\./);
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx), ['{~~very~~} good and  bad.']);
  assert.equal(toasts(ctx).indexOf('left for you to choose'), -1);
  await openFile(ctx, '{~~very~~} good and {--very--} bad.\n');
  await press(ctx, 'Refuse all');
  assert.deepEqual(variants(ctx), ['{~~very~~} good and very bad.']);
  assert.equal(toasts(ctx).indexOf('left for you to choose'), -1);
  assert.match(toasts(ctx), /Refused 1 change/);
  await appDom.closeApp(ctx.dom);
});

test('marks that can\'t be read are as typed on the page, and the notice counts them, round code and at a block\'s mark', async function () {
  var ctx = await open();
  await openFile(ctx, '{>>c<<}# Title\n\nPlain {quick||{==fast==}}.\n\n```\nx\n```{>>why<<}');
  assert.deepEqual(variants(ctx), ['{>>c<<}# Title', 'Plain {quick||{==fast==}}.', 'x', '{>>why<<}']);
  assert.equal(said(ctx), 'This file has a reviewer’s kind of marks in it. 3 marks couldn’t be read, so they are in the text as typed. 1 of them was moved to lines of its own, so that what is around stays as it was.');
  assert.deepEqual(labels(ctx), ['Close']);
  await press(ctx, 'Close');
  await openFile(ctx, '# Title\n\n- {++new++}\n- b\n');
  await press(ctx, 'Refuse all');
  assert.deepEqual(variants(ctx), ['Title', '', 'b'], 'an item whose mark is the writer\'s stays');
  await appDom.closeApp(ctx.dom);
});

test('a fault in the review\'s notice never stops the draft being stored', async function () {
  var ctx = await open();
  await openFile(ctx, REVIEWED);
  var errors = [];
  ctx.win.console.error = function (words) { errors.push(words); };
  var follow = ctx.win.WriteOnReviewMarks.follow;
  ctx.win.WriteOnReviewMarks.follow = function () { throw new Error('made up'); };
  ctx.App.getDoc().blocks[0].variants[0] = 'Stored all the same';
  await save(ctx);
  assert.match(ctx.win.localStorage.getItem(appDom.KEYS.docs), /Stored all the same/);
  assert.match(ctx.doc.getElementById('saveStatus').textContent, /^Saved/);
  assert.match(errors[0], /review notice/);
  ctx.win.WriteOnReviewMarks.follow = follow;
  await appDom.closeApp(ctx.dom);
});

test('a change that would make another thing of the text once saved is not settled, alone or with all; the writer\'s own is', async function () {
  var ctx = await open();
  async function opened() {
    await openFile(ctx, '# Report\n\nx {--very--} cheap {~~one~>two~~} {a || >b}.\n\nAnd {--so--} on.\n');
    ctx.App.getDoc().blocks[1].variants[0] = ctx.App.getDoc().blocks[1].variants[0].replace(/^x /, '#');
    await save(ctx);
  }
  await opened();
  var given = variants(ctx)[1];
  assert.equal(given, '#{~~very~~} cheap {one || >two} {a || >b}.');
  // "#" and then nothing before a space would be a heading.
  ctx.doc.querySelector('#pageView .wo-ghost').click();
  ctx.doc.getElementById('ghostDeleteBtn').click();
  assert.equal(variants(ctx)[1], given);
  assert.match(toasts(ctx), /Left as it is: once saved, this would change the text round it/);
  ctx.doc.getElementById('ghostRestoreBtn').click();
  assert.equal(variants(ctx)[1], '#very cheap {one || >two} {a || >b}.', 'the other way it can be');

  await opened();
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx).slice(1), ['#{~~very~~} cheap two {a || >b}.', 'And  on.']);
  assert.match(toasts(ctx), /Took 2 changes; 1 change is left for you to do by hand, since once saved it would change the text round it/);
  await appDom.closeApp(ctx.dom);
});

test('a change last in its paragraph, item, quote or heading is chosen by hand, either way', async function () {
  var ctx = await open();
  async function choose(md, button) {
    await openFile(ctx, md);
    if (button) {
      ctx.doc.querySelector('#pageView .wo-ghost').click();
      ctx.doc.getElementById(button).click();
    } else {
      ctx.App.cycleInlineAlt(ctx.App.getDoc().blocks[0].id, Array.from(ctx.doc.querySelectorAll('#pageView .wo-alt'))[0].getAttribute('data-alt-id'), 1);
      ctx.doc.querySelector('#pageView .wo-alt').click();
      ctx.App.settleActiveAlt(false);
    }
    return variants(ctx)[0].trim();
  }
  for (var mark of ['', '- ', '> ', '# ']) {
    assert.equal(await choose(mark + 'It is cheap. {++And it is good.++}\n'), 'It is cheap.');
    assert.equal(await choose(mark + 'It is cheap. {--And it is good.--}\n', 'ghostDeleteBtn'), 'It is cheap.');
    assert.equal(await choose(mark + 'It is cheap. {--And it is good.--}\n', 'ghostToOverflowBtn'), 'It is cheap.');
  }
  assert.equal(toasts(ctx).indexOf('Left as it is'), -1);
  await appDom.closeApp(ctx.dom);
});

test('one by one, a heading or item of the reviewer\'s refused is gone, and one of the writer\'s stays; one Undo brings it back', async function () {
  var ctx = await open();
  async function choose(md, way) {
    await openFile(ctx, 'One.\n\n' + md + '\n\nEnd.\n');
    var before = variants(ctx).length;
    if (way.indexOf('ghost') === 0) {
      ctx.doc.querySelector('#pageView .wo-ghost').click();
      ctx.doc.getElementById(way).click();
    } else {
      if (way === 'keep') ctx.App.cycleInlineAlt(ctx.App.getDoc().blocks[1].id, ctx.doc.querySelector('#pageView .wo-alt').getAttribute('data-alt-id'), 1);
      ctx.doc.querySelector('#pageView .wo-alt').click();
      if (way === 'keep') ctx.App.settleActiveAlt(false);
      else ctx.doc.querySelectorAll('#altPopover [title="Remove option"]')[1].click();
    }
    await wait(300);
    var left = Array.from(ctx.App.getDoc().blocks, function (b) { return b.type + ' ' + b.variants[0]; });
    assert.equal(ctx.doc.querySelectorAll('#pageView .wo-block').length, left.length, 'the page shows the same');
    ctx.App.performUndo();
    assert.equal(variants(ctx).length, before);
    return left;
  }
  for (var way of ['keep', 'remove']) {
    for (var mark of ['# ', '## ', '### ', '- ', '> ']) assert.deepEqual(await choose('{++' + mark + 'New++}', way), ['p One.', 'p End.'], mark + way);
    assert.deepEqual(await choose('- {++New++}', way), ['p One.', 'ul ', 'p End.']);
    assert.deepEqual(await choose('# {++New++}', way), ['p One.', 'h1 ', 'p End.']);
  }
  for (var button of ['ghostDeleteBtn', 'ghostToOverflowBtn']) assert.deepEqual(await choose('{--## Old--}', button), ['p One.', 'p End.']);
  await appDom.closeApp(ctx.dom);
});

test('the notice says what is so now: fewer as they are chosen, the same once it is back, and true when one can\'t be told', async function () {
  var ctx = await open();
  function start() { return said(ctx).split('. ')[0]; }
  async function settle(button) {
    ctx.doc.querySelector('#pageView .wo-ghost').click();
    ctx.doc.getElementById(button).click();
    await wait(300);
  }
  async function back() {
    await press(ctx, 'Close');
    ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.reviewMarks'; })[0]);
  }
  await openFile(ctx, 'A {--one--} b {--two--} c {++three++}{>>why<<}.\n');
  assert.equal(start(), 'Marks in this file: 3 changes and 1 comment');
  await back();
  assert.equal(start(), 'Marks in this file: 3 changes and 1 comment');
  await settle('ghostDeleteBtn');
  assert.equal(start(), 'Marks in this file: 2 changes left and 1 comment');
  await back();
  assert.equal(start(), 'Marks in this file: 2 changes left and 1 comment');
  ctx.App.performUndo();
  await wait(300);
  assert.equal(start(), 'Marks in this file: 3 changes and 1 comment', 'an Undo gives it back');
  await settle('ghostDeleteBtn');
  // The writer's own ghost of the same words, typed in the same go as the words round it change.
  var block = ctx.App.getDoc().blocks[0];
  block.variants[0] = 'So {~~two~~}, ' + block.variants[0].replace('[why]{.marginnote}', '') + ' End';
  await save(ctx);
  var words = said(ctx);
  assert.match(words, /^Marks in this file: 2 changes left\. .* 2 can’t be told from your own marks now, so Take all and Refuse all leave them for you to choose\.$/);
  await back();
  assert.equal(said(ctx), words, 'the same words, not the opening ones');
  await settle('ghostRestoreBtn');
  await settle('ghostRestoreBtn');
  assert.match(said(ctx), /^Marks in this file: 1 change left\. /);
  ctx.doc.querySelector('#pageView .wo-alt').click();
  ctx.App.settleActiveAlt(false);
  await wait(300);
  assert.equal(said(ctx), 'Marks in this file: no changes left.');
  await openFile(ctx, 'A{>>why<<} b{>>who<<}.\n');
  ctx.App.getDoc().blocks[0].variants[0] = 'A b[who]{.marginnote}.';
  await save(ctx);
  assert.equal(start(), 'Marks in this file: 1 comment');
  await appDom.closeApp(ctx.dom);
});

test('the notice is written again only when its words change, so a screen reader says it once', async function () {
  var ctx = await open();
  await openFile(ctx, 'A {~~very~~} good day.\n\nIt is {--very--} cheap{>>Is it?<<}.\n');
  var writes = 0;
  var seen = new ctx.win.MutationObserver(function (list) { writes += list.length; });
  seen.observe(box(ctx), { childList: true, characterData: true, subtree: true });
  for (var i = 0; i < 5; i += 1) {
    ctx.App.getDoc().blocks[0].variants[0] += ' More.';
    await save(ctx);
  }
  assert.equal(writes, 0);
  ctx.doc.querySelectorAll('#pageView .wo-ghost')[1].click();
  ctx.doc.getElementById('ghostDeleteBtn').click();
  await wait(300);
  assert.match(said(ctx), /^Marks in this file: no changes left and 1 comment\./, 'the writer\'s own alike is not counted');
  assert.ok(writes > 0);
  seen.disconnect();
  await appDom.closeApp(ctx.dom);
});

test('Close hides the notice and nothing else: a choice by hand is as it was, and the command brings the notice back', async function () {
  var ctx = await open();
  for (var button of ['ghostDeleteBtn', 'ghostToOverflowBtn']) {
    await openFile(ctx, 'One.\n\n{--## Old--}\n\nEnd {--so--}.\n');
    await press(ctx, 'Close');
    assert.match(toasts(ctx), /2 changes left to choose\. The command “Reviewer’s marks” brings this back/);
    await save(ctx);
    ctx.doc.querySelector('#pageView .wo-ghost').click();
    ctx.doc.getElementById(button).click();
    await wait(300);
    assert.deepEqual(variants(ctx), ['One.', 'End {~~so~~}.']);
  }
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.reviewMarks'; })[0]);
  assert.match(said(ctx), /^Marks in this file: 1 change left\./);
  await press(ctx, 'Refuse all');
  assert.deepEqual(variants(ctx), ['One.', 'End so.']);
  ctx.App.performUndo();
  await wait();
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.reviewMarks'; })[0]);
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx), ['One.', 'End .'], 'an Undo gives the change back, to choose again');
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.reviewMarks'; })[0]);
  assert.equal(said(ctx), '');
  assert.match(toasts(ctx), /No marks of a reviewer’s are left to choose in this draft/);
  await appDom.closeApp(ctx.dom);
});

test('"a" and "an" before a reviewer\'s change stay as the writer has them; before a take of the writer\'s they still match', async function () {
  var ctx = await open();
  function flip(n) {
    var alt = ctx.doc.querySelectorAll('#pageView .wo-alt')[n];
    ctx.App.cycleInlineAlt(ctx.App.getDoc().blocks[0].id, alt.getAttribute('data-alt-id'), 1);
  }
  for (var after of ['flipped', 'kept']) {
    await openFile(ctx, 'It is a {++old ++}boat and {~~wet~>dry~~}.\n');
    flip(1);
    flip(1);
    if (after === 'kept') {
      ctx.doc.querySelectorAll('#pageView .wo-alt')[1].click();
      ctx.App.settleActiveAlt(false);
    }
    await save(ctx);
    await press(ctx, 'Refuse all');
    assert.deepEqual(variants(ctx), ['It is a boat and ' + (after === 'kept' ? 'dry' : 'wet') + '.']);
  }
  await openFile(ctx, 'It is a {old || boat} and {~~wet~>dry~~}.\n');
  flip(1);
  assert.equal(variants(ctx)[0], 'It is an {old || boat} and {>wet || dry}.'.replace('{>wet', '{wet'));
  await appDom.closeApp(ctx.dom);
});

test('a draft with a take of the writer\'s that starts with >> opens as its own file, with no notice', async function () {
  var ctx = await open();
  await openFile(ctx, 'About {>>5% || about 5%} now.\n', 'mine.md');
  assert.equal(said(ctx), '');
  assert.deepEqual(variants(ctx), ['About {>>5% || about 5%} now.']);
  await appDom.closeApp(ctx.dom);
});

test('after two pastes a piece of either is looked at before it is chosen', async function () {
  var ctx = await open();
  await openFile(ctx, 'One.\n\nTwo.\n', 'notes.md');
  await paste(ctx, ctx.doc.querySelectorAll('.wo-block[data-type="p"] .wo-editable')[0], ' {--first--}.');
  await paste(ctx, ctx.doc.querySelectorAll('.wo-block[data-type="p"] .wo-editable')[1], ' x {--very--} cheap');
  var p = ctx.App.getDoc().blocks[1];
  assert.equal(p.variants[0], 'Two. x {~~very~~} cheap');
  p.variants[0] = '#{~~very~~} cheap';
  await save(ctx);
  ctx.doc.querySelectorAll('#pageView .wo-ghost')[1].click();
  ctx.doc.getElementById('ghostDeleteBtn').click();
  assert.equal(variants(ctx)[1], '#{~~very~~} cheap');
  assert.match(toasts(ctx), /Left as it is/);
  await appDom.closeApp(ctx.dom);
});

test('a take of the reviewer\'s that would make another thing of the text once saved is not kept by itself', async function () {
  var ctx = await open();
  await openFile(ctx, 'x {~~one~>two~~} end.\n');
  ctx.App.getDoc().blocks[0].variants[0] = '{one || >-} end.';
  var alt = ctx.doc.querySelector('#pageView .wo-alt');
  alt.click();
  ctx.App.settleActiveAlt(false);
  assert.equal(variants(ctx)[0], '- end.', 'the writer\'s own words since: no more the reviewer\'s');
  await openFile(ctx, 'x {~~one~>-~~} end.\n');
  assert.equal(variants(ctx)[0], 'x {one || >-} end.');
  ctx.App.getDoc().blocks[0].variants[0] = '{one || >-} end.';
  await save(ctx);
  ctx.doc.querySelector('#pageView .wo-alt').click();
  ctx.App.settleActiveAlt(false);
  assert.equal(variants(ctx)[0], '{one || >-} end.');
  assert.match(toasts(ctx), /Left as it is/);
  ctx.doc.querySelectorAll('#altPopover [title="Remove option"]')[0].click();
  assert.equal(variants(ctx)[0], '{one || >-} end.', 'nor by taking the other away');
  await appDom.closeApp(ctx.dom);
});

test('one settled by hand and undone is the reviewer\'s again', async function () {
  var ctx = await open();
  await openFile(ctx, '# Report\n\nIt is {--very--} cheap.\n');
  ctx.doc.querySelector('#pageView .wo-ghost').click();
  ctx.doc.getElementById('ghostRestoreBtn').click();
  await save(ctx);
  assert.equal(variants(ctx)[1], 'It is very cheap.');
  ctx.App.performUndo();
  await wait();
  await press(ctx, 'Take all');
  assert.equal(variants(ctx)[1], 'It is  cheap.');
  assert.match(toasts(ctx), /Took 1 change/);
  await appDom.closeApp(ctx.dom);
});

test('a save, a failed save and another notice leave the review\'s notice to come back', async function () {
  var answer = { ok: true, canceled: false, filePath: '/home/ann/kept.md' };
  var menu;
  var ctx = await open({
    beforeParse: function (win) {
      win.electronAPI = { onMenuAction: function (cb) { menu = cb; }, saveFile: function () { return Promise.resolve(answer); } };
    }
  });
  await openFile(ctx, REVIEWED);
  menu('save-md-as');
  await wait(80);
  assert.match(said(ctx), /3 changes/, 'after a save');
  answer = { ok: false, reason: 'ENOSPC', filePath: '/home/ann/kept.md' };
  menu('save-md');
  await wait(80);
  assert.match(said(ctx), /the disk is full/);
  assert.deepEqual(labels(ctx), ['Save as…', 'Dismiss']);
  await openFile(ctx, '# Second\n\nIt {++is++}.\n');
  assert.match(said(ctx), /the disk is full/, 'a failure unanswered stays in front');
  await press(ctx, 'Dismiss');
  assert.match(said(ctx), /1 change\./);
  await press(ctx, 'Close');
  assert.match(said(ctx), /3 changes/, 'the first review\'s is still there');
  await press(ctx, 'Refuse all');
  assert.equal(variants(ctx)[0], 'Report');
  assert.equal(said(ctx), '');
  await appDom.closeApp(ctx.dom);
});

test('comments alone have nothing to take; a file with no marks says nothing and is as it was', async function () {
  var ctx = await open();
  await openFile(ctx, '# Report\n\nCheap{>>Says who?<<}.\n');
  assert.deepEqual(labels(ctx), ['Close']);
  await press(ctx, 'Close');
  await openFile(ctx, '# Plain\n\nWords {a || >b} {~~c~~}.\n', 'plain.md');
  assert.equal(said(ctx), '');
  assert.equal(ctx.App.getDoc().filePath, 'plain.md');
  await appDom.closeApp(ctx.dom);
});

test('pasted into a draft, the marks come in the same way, and one Undo takes the paste away', async function () {
  var ctx = await open();
  await openFile(ctx, '# Notes\n\nStart.\n', 'notes.md');
  var id = ctx.App.getDoc().id;
  await paste(ctx, ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable'), ' It is {~~quick~>fast~~}.\n\n{--Gone.--}\n');
  assert.equal(ctx.App.getDoc().id, id);
  assert.deepEqual(variants(ctx), ['Notes', 'Start. It is {quick || >fast}.', '{~~Gone.~~}']);
  assert.match(said(ctx), /2 changes\./);
  await press(ctx, 'Take all');
  assert.deepEqual(variants(ctx), ['Notes', 'Start. It is fast.']);
  ctx.App.performUndo();
  ctx.App.performUndo();
  assert.deepEqual(variants(ctx), ['Notes', 'Start.']);
  await appDom.closeApp(ctx.dom);
});

test('marks copied from Word or a spreadsheet, with a picture of them on the clipboard, are read as any paste is', async function () {
  var ctx = await open();
  await openFile(ctx, '# Notes\n\nStart.\n', 'notes.md');
  var marks = ' It is {~~quick~>fast~~}{>>Is it?<<}.';
  await paste(ctx, ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable'), marks, {
    html: '<p>' + marks.replace('~>', '~&gt;').replace('{>>', '{&gt;&gt;').replace('<<}', '&lt;&lt;}') + '</p>', picture: 'image.png'
  });
  assert.deepEqual(variants(ctx), ['Notes', 'Start. It is {quick || >fast}[Is it?]{.marginnote}.']);
  assert.match(said(ctx), /^Marks in what you pasted: 1 change and 1 comment\./);
  ctx.App.performUndo();
  assert.deepEqual(variants(ctx), ['Notes', 'Start.']);
  await appDom.closeApp(ctx.dom);
});

test('an export of the writer\'s own from before there were tags says before a button is pressed that its takes and ghosts are among the changes', async function () {
  var ctx = await open();
  await openFile(ctx, 'A {~~quick~>fast~~}{>>Another take: rapid<<} plan, {--very--} big.\n');
  assert.deepEqual(variants(ctx), ['A {quick || >fast}[Another take: rapid]{.marginnote} plan, {~~very~~} big.']);
  assert.match(said(ctx), /2 changes and 1 comment\..*your own takes and ghosted words too if this came from your export\..*holds more wordings of the take before it\.$/);
  assert.equal(said(ctx).indexOf('delete'), -1);
  await appDom.closeApp(ctx.dom);
});

test('an export of the writer\'s own, opened again, is the draft it was, in that file, with no notice; marked up, only the reviewer\'s marks are settled', async function () {
  var ctx = await open();
  await openFile(ctx, 'One {quick || rapid || >fast} plan^[why], {~~very~~} big.\n\n:::ghost\n## Gone\n:::\n\n:::alt [2]\nThis.\n---\nThat.\n:::\n', 'mine.md');
  var mine = ctx.App.getDoc();
  function text() { return ctx.win.WriteOnCore.writeBlocks(ctx.App.getDoc().blocks); }
  var was = text();
  mine.meta.paragraphNotes = [{ blockId: mine.blocks[0].id, lead: '', note: 'its job' }];
  ctx.doc.getElementById('menuExportCritic').click();
  await wait(100);
  ctx.doc.getElementById('preflightGoBtn').click(); // the check lists what is still open first
  await wait(100);
  var file = ctx.App.getLastExport().data;
  assert.match(file, /\{>>its job<<\}\{>>wo:outline/);
  await openFile(ctx, file, 'mine.critic.md');
  assert.notEqual(ctx.App.getDoc().id, mine.id);
  assert.equal(text(), was);
  assert.equal(said(ctx), '');
  assert.equal(ctx.App.getDoc().filePath, 'mine.critic.md');
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.App.getDoc().meta.paragraphNotes)).map(function (n) { return [n.blockId === ctx.App.getDoc().blocks[0].id, n.note]; }), [[true, 'its job']]);

  for (var taken of [true, false]) {
    await openFile(ctx, file.replace('big', '{~~big~>small~~}'));
    assert.match(said(ctx), /: 1 change\. .*settle every change here\.$/);
    assert.equal(ctx.App.getDoc().filePath, null);
    await press(ctx, taken ? 'Take all' : 'Refuse all');
    assert.equal(text(), taken ? was.replace('big', 'small') : was);
  }
  await appDom.closeApp(ctx.dom);
});

test('a tagged paragraph pasted comes in as the writer\'s; one with a note of the outline as from a file with no tags, and that is said', async function () {
  var ctx = await open();
  var Core = ctx.win.WriteOnCore;
  var doc = Core.parseWorkingMarkdown('A {quick || >fast} plan.\n');
  await openFile(ctx, '# Notes\n\nStart.\n', 'notes.md');
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  await paste(ctx, p, ctx.win.WriteOnCritic.markdown(doc, Core).trim());
  assert.deepEqual(variants(ctx), ['Notes', 'Start.A {quick || >fast} plan.']);
  assert.equal(said(ctx), '');
  await paste(ctx, ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable'), ' ' + ctx.win.WriteOnCritic.markdown(doc, Core, { paragraphNotes: [{ blockId: doc.blocks[0].id, note: 'its job' }] }).trim());
  assert.match(variants(ctx)[1], /plan\. \[its job\]\{\.marginnote\}$/);
  assert.match(said(ctx), /^Marks in what you pasted: 1 change and 1 comment\..*couldn’t be told apart in it/);
  await appDom.closeApp(ctx.dom);
});

test('in the desktop app a draft\'s file that came back reviewed opens beside it, and the draft\'s own file is not written', async function () {
  var file = '/home/ann/report.md';
  var disk = { text: '# Report\n\nMine.\n', saves: [] };
  var ctx = await open({
    beforeParse: function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { disk.menu = cb; },
        openFile: function () { return Promise.resolve({ ok: true, canceled: false, filePath: file, content: disk.text }); },
        saveFile: function (p) { disk.saves.push(p); return Promise.resolve({ canceled: true }); }
      };
    }
  });
  disk.menu('open-md');
  await wait(80);
  var mine = ctx.App.getDoc();
  disk.text = '# Report\n\n{++Not ++}Mine.\n';
  disk.menu('open-md');
  await wait(80);
  await press(ctx, 'Load');
  assert.notEqual(ctx.App.getDoc().id, mine.id);
  assert.equal(variants(ctx)[1], '{Mine. || >Not Mine.}');
  assert.match(said(ctx), /1 change\./);
  disk.menu('save-md');
  await wait(80);
  assert.equal(disk.saves[0].filePath, null, 'Save asks where');
  assert.equal(ctx.App.getState().docs.filter(function (d) { return d.id === mine.id; })[0].blocks[1].variants[0], 'Mine.');
  await appDom.closeApp(ctx.dom);
});
