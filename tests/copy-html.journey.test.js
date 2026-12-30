'use strict';

// "Copy as HTML" (stream #420) in real Chromium: File copies the article's body and the clipboard is
// read back, formatted and as its source. Then it is pasted into an editor, which keeps what Ghost's
// needs: the mark round maths that tells it to keep that as HTML.
var test = require('node:test');
var assert = require('node:assert/strict');
var chromium = require('./helpers/chromium.js');

var app = chromium.staticPage();

var PIECE = '## Keel\n\nA **bold** [link](https://example.com/).\n\n- one\n- two\n\n> said\n\nArea $x^2$.^[a note]\n\n| A |\n| - |\n| c |\n';

test('File › Copy as HTML puts formatted HTML and its source on the clipboard', async function () {
  var person = await chromium.watched(app.browser, app.baseUrl.replace(/\/$/, ''), { context: { viewport: { width: 1280, height: 860 } } });
  var page = person.page;
  try {
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.evaluate(function (md) {
      var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Boats' });
      window.WriteOnApp.getState().docs.unshift(draft);
      window.WriteOnApp.switchDraft(draft.id);
    }, PIECE);
    await page.click('#fileMenuBtn');
    await page.click('#menuCopyHtml');
    await page.waitForSelector('text=Copied as HTML ·');
    var got = await page.evaluate(async function () {
      var item = (await navigator.clipboard.read())[0];
      async function read(type) { return (await item.getType(type)).text(); }
      return { html: await read('text/html'), text: await read('text/plain') };
    });
    assert.match(got.text, /^<h2>Keel<\/h2>\n<p>A <strong>bold<\/strong> <a href="https:\/\/example\.com\/">link<\/a>\.<\/p>\n<ul>/);
    assert.match(got.text, /<!--kg-card-begin: html-->\n<p>Area [\s\S]*<math[\s\S]*<sup>1<\/sup><\/p>\n<!--kg-card-end: html-->/);
    assert.match(got.text, /<table>[\s\S]*<hr \/>\n<ol>\n<li>a note<\/li>\n<\/ol>$/);
    var pasted = await page.evaluate(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
      var comments = [];
      while (walker.nextNode()) comments.push(walker.currentNode.nodeValue.trim());
      return {
        tags: ['h2', 'strong', 'a[href="https://example.com/"]', 'ul li', 'blockquote', 'math', 'sup', 'table td', 'ol li']
          .filter(function (selector) { return !doc.querySelector(selector); }),
        extra: doc.querySelectorAll('script, input, label').length,
        comments: comments
      };
    }, got.html);
    assert.deepEqual(pasted, { tags: [], extra: 0, comments: ['kg-card-begin: html', 'kg-card-end: html'] });
    assert.deepEqual(person.seen.problems, []);
    assert.deepEqual(person.seen.elsewhere, []);
  } finally {
    await person.context.close();
  }
});
