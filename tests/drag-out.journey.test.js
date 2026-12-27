'use strict';

// Words dragged out of the page with a real mouse in Chromium (stream #188, cut-keeps; docs/adr/0089):
// another page is given what shows, in every type a drag has. Drags within the page are drop-words.journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage({ routes: { '/taker': [
  '<body style="margin:0"><div id="taker" style="height:160px"></div><iframe src="/" style="width:1200px;height:700px;border:0"></iframe><script>',
  'var taker = document.getElementById("taker");',
  'taker.ondragover = function (ev) { ev.preventDefault(); };',
  'taker.ondrop = function (ev) { ev.preventDefault(); window.given = {}; Array.from(ev.dataTransfer.types).forEach(function (t) { window.given[t] = ev.dataTransfer.getData(t); }); };',
  '</script></body>'
].join('') } });

var ELSE = /UNSHOWN|GHOSTED|%7B|%22|data-|title=/;
var EDITABLE = '#editorContainer .wo-editable';

async function open() {
  var page = await (await app.browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(app.baseUrl + 'taker');
  var frame = page.frames()[1];
  await frame.waitForSelector('.wo-editable');
  await frame.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { page: page, frame: frame };
}

function show(at, md, view) {
  return at.frame.evaluate(function (a) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(a[0], { title: 'Harbour lights' });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
    window.WriteOnApp.setViewMode(a[1]);
  }, [md, view || 'write']);
}

/** Drag from a point of the frame to the other page: what that page is given, by type. */
async function dragOut(at, from) {
  await at.page.evaluate(function () { window.given = null; });
  var y = 160 + from.y;
  await at.page.mouse.move(from.x, y);
  await at.page.mouse.down();
  await at.page.mouse.move(from.x + 8, y + 2, { steps: 3 });
  await at.page.mouse.move(300, 80, { steps: 5 });
  await at.page.mouse.up();
  await at.page.waitForFunction(function () { return window.given; });
  return at.page.evaluate(function () { return window.given; });
}

/** All the words of an element of the page selected, and the point to press on: its first words. */
function selectAll(at, selector, n) {
  return at.frame.evaluate(function (a) {
    var box = document.querySelectorAll(a[0])[a[1]];
    box.focus();
    window.getSelection().selectAllChildren(box);
    var r = window.getSelection().getRangeAt(0).getClientRects()[0];
    return { x: r.left + 6, y: r.top + r.height / 2 };
  }, [selector, n || 0]);
}

test('another page is given the words that show, and only those', async function (t) {
  var at = await open();
  var MD = 'Say **bold** {one || UNSHOWN} and {two || UNSHOWN too} now {~~GHOSTED~~} side^[Aside.] [link](https://example.com/) end.';
  async function right(given) {
    assert.deepEqual(Object.keys(given).sort(), ['text/html', 'text/plain']);
    assert.match(given['text/plain'], /^Say bold one and two now +sideAside\. link end\.$/);
    assert.match(given['text/html'], /<strong[^>]*>bold<\/strong>/);
    assert.match(given['text/html'], /<a href="https:\/\/example.com\/"[^>]*>link<\/a>/);
    assert.doesNotMatch(JSON.stringify(given), ELSE);
  }
  await t.test('a paragraph with several takes', async function () {
    await show(at, MD);
    await right(await dragOut(at, await selectAll(at, EDITABLE)));
    assert.equal(await at.frame.evaluate(function () { return window.WriteOnApp.getDoc().blocks[0].variants[0]; }), MD, 'and the draft keeps its own');
  });
  await t.test('a finished draft', async function () {
    await show(at, MD);
    await at.frame.evaluate(function () { window.WriteOnApp.markDraftFinished(window.WriteOnApp.getDoc().id); });
    await right(await dragOut(at, await selectAll(at, EDITABLE)));
  });
  await t.test('a table\'s cell, which shows its Markdown while the caret is in it', async function () {
    await show(at, '| Boat {one || two} | Berth |\n|---|---|\n| Curlew | 4 |');
    var given = await dragOut(at, await selectAll(at, '#editorContainer .wo-cell'));
    assert.deepEqual(Object.keys(given).sort(), ['text/html', 'text/plain']);
    assert.equal(given['text/plain'].trim(), 'Boat {one || two}');
    assert.doesNotMatch(given['text/html'], ELSE);
  });
  await t.test('the title', async function () {
    await show(at, MD);
    var from = await at.frame.evaluate(function () {
      var field = document.getElementById('docTitleInput');
      field.focus();
      field.select();
      var r = field.getBoundingClientRect();
      return { x: r.left + 12, y: r.top + r.height / 2 };
    });
    assert.deepEqual(await dragOut(at, from), { 'text/plain': 'Harbour lights' });
  });
  await t.test('an Overflow card', async function () {
    await show(at, 'One.');
    await at.frame.evaluate(function () {
      var kept = window.WriteOnOverflowCards.write([window.WriteOnCore.createBlock('p', ['Spare {one || UNSHOWN} {~~GHOSTED~~} words', 'UNSHOWN'])]);
      window.WriteOnApp.getDoc().overflow.push({ id: 'card', text: kept, createdAt: 1 });
      window.WriteOnApp.toggleOverflowDrawer(true);
    });
    await at.page.waitForTimeout(400);
    var from = await at.frame.evaluate(function () {
      var r = document.querySelector('.wo-card-text').getBoundingClientRect();
      return { x: r.left + 20, y: r.top + r.height / 2 };
    });
    var given = await dragOut(at, from);
    assert.equal(given['text/plain'], 'Spare one words');
    assert.doesNotMatch(JSON.stringify(given), ELSE);
  });
  await at.page.context().close();
});
