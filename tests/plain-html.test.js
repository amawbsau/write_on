'use strict';

// "Copy as HTML" (stream #420, for pasting a draft into Ghost): the settled text as the article's
// body, in the plain HTML a blog editor takes. No page, styles or scripts; notes at the end.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');

function made(md, title, meta) {
  var doc = Core.parseWorkingMarkdown(md, { title: title || 'Boats' });
  if (meta) Object.assign(doc.meta, meta);
  return Notes.plainHtml(doc, Core, Publish.renderHtmlRuns);
}

test('headings, emphasis, lists, quotations, code and rules, with no page around them', function () {
  var html = made('## Keel\n\nA **bold**, *slanted*, ~~struck~~ `x < y` line.\n\n- one\n    - two\n\n3. three\n4. four\n\n> said\n\n```js\nif (a < b) {}\n```\n\n---\n');
  assert.equal(html, [
    '<h2>Keel</h2>',
    '<p>A <strong>bold</strong>, <em>slanted</em>, <s>struck</s> <code>x &lt; y</code> line.</p>',
    '<ul>', '<li>one', '<ul>', '<li>two</li>', '</ul></li>', '</ul>',
    '<ol start="3">', '<li>three</li>', '<li>four</li>', '</ol>',
    '<blockquote><p>said</p></blockquote>',
    '<pre><code class="language-js">if (a &lt; b) {}</code></pre>',
    '<hr />'
  ].join('\n'));
});

test('the title is left to the blog: a first heading that says it again is not repeated', function () {
  assert.equal(made('# Boats\n\nText.'), '<p>Text.</p>');
  assert.equal(made('# Other\n\nText.'), '<h1>Other</h1>\n<p>Text.</p>');
});

test('only the settled text: the chosen take, no ghosted words, Overflow or notes to self', function () {
  var doc = Core.parseWorkingMarkdown('A {word || >phrase} here {~~not this~~}.\n\nDimmed.\n\n<!-- overflow-notes -->\n\nSpare.', { title: 'Boats' });
  doc.blocks[1].ghosted = true;
  var html = Notes.plainHtml(doc, Core, Publish.renderHtmlRuns);
  assert.match(html, /^<p>A phrase here ?\.<\/p>$/);
});

test('a link keeps a safe address; an unsafe one keeps its words alone', function () {
  var html = made('[good](https://example.com/?a=1&b="2") [bad](javascript:alert(1)) [data](data:text/html,x) <b>raw</b>');
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=&quot;2&quot;">good<\/a>/);
  // The parser reads neither as a link but the last kind: nothing but the safe one is an anchor.
  assert.equal(html.match(/<a /g).length, 1);
  assert.doesNotMatch(html, /href="(javascript|data):|<b>/);
  assert.match(html, /bad.*data.*&lt;b&gt;raw&lt;\/b&gt;/);
  assert.doesNotMatch(made('[words]{.marginnote} [t](vbscript:x)^[[n](javascript:x)]'), /href=/);
});

test('side and margin notes are numbered in the text and listed at the end', function () {
  var html = made('One^[first *note*] two [aside]{.marginnote}.\n\n[Opening words]{.newthought} go on.\n\n::: {.fullwidth}\nWide^[third].\n:::\n\n| A | B |\n| - | - |\n| c | d |\n');
  assert.match(html, /<p>One<sup>1<\/sup> two <sup>2<\/sup>\.<\/p>/);
  assert.match(html, /<p>Opening words go on\.<\/p>/);
  assert.match(html, /<p>Wide<sup>3<\/sup>\.<\/p>/);
  assert.match(html, /<td>c<\/td>/);
  assert.ok(html.endsWith('<hr />\n<ol>\n<li>first <em>note</em></li>\n<li>aside</li>\n<li>third</li>\n</ol>'), html);
  assert.doesNotMatch(html, /<(input|label|span|div class="fullwidth"|style|script|html|body|article)/);
});

test('a picture the draft holds goes in the HTML itself', function () {
  var html = made('![A "boat"](wo-img://p1)', 'Boats', { images: { p1: { dataUri: 'data:image/png;base64,AAAA' } } });
  assert.equal(html, '<p><img src="data:image/png;base64,AAAA" alt="A &quot;boat&quot;" loading="lazy" /></p>');
});

// Ghost's editor takes a pasted table as an HTML card by itself, but drops MathML, so maths alone is
// marked to stay as it is.
test('what holds maths is marked for Ghost to keep as it is', function () {
  global.katex = require('katex');
  try {
    var html = made('Plain.\n\nArea $\\pi r^2$.\n\n- $x$\n\nNote^[$y$].');
    var cards = html.match(/<!--kg-card-begin: html-->\n[\s\S]*?\n<!--kg-card-end: html-->/g);
    assert.equal(cards.length, 3);
    assert.match(cards[0], /^<!--kg-card-begin: html-->\n<p>Area /);
    assert.match(cards[1], /<ul>/);
    assert.match(cards[2], /<ol>/);
    assert.match(html, /^<p>Plain\.<\/p>\n/);
  } finally {
    delete global.katex;
  }
});

test('an empty draft is empty', function () {
  assert.equal(made(''), '');
});
