'use strict';

// Slice M1 (issue #21): every Markdown format drafti.ng supports, read from a .md file, written
// back to the working .md unchanged, and carried into the clean .md, Word, LaTeX and HTML exports.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Latex = require('../src/latex.js');
var Docx = require('../src/docx.js');

var FORMATS = [
  '# Harbour',
  '',
  '## Morning',
  '',
  '### Before dawn',
  '',
  'Plain words with **bold**, *italic*, ***both***, `code` and [a link](https://example.com/harbour).',
  '',
  '> The sea keeps no diary.',
  '',
  '- nets',
  '',
  '- floats',
  '',
  '1. cast off',
  '',
  '2. haul in',
  '',
  '3. come home',
  '',
  '---',
  '',
  'Euler wrote $e^{i\\pi} + 1 = 0$ once.',
  '',
  'A side note^[It was cold.] and a [margin note]{.marginnote}.'
].join('\n');

function runsOf(md) {
  return Core.parseInlineRuns(md);
}

test('every format opens as its own block type', function () {
  var doc = Core.parseWorkingMarkdown(FORMATS);
  assert.deepEqual(doc.blocks.map(function (b) { return b.type; }), ['h1', 'h2', 'h3', 'p', 'quote', 'ul', 'ul', 'ol', 'ol', 'ol', 'hr', 'p', 'p']);
});

test('opening a .md and saving it gives the same Markdown back', function () {
  var doc = Core.parseWorkingMarkdown(FORMATS);
  assert.equal(Core.serializeWorkingMarkdown(doc), FORMATS + '\n');
});

test('the clean .md export keeps every format, lists tight and numbered in order', function () {
  var clean = Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(FORMATS));
  assert.match(clean, /\[a link\]\(https:\/\/example\.com\/harbour\)/);
  assert.match(clean, /\n- nets\n- floats\n/);
  assert.match(clean, /\n1\. cast off\n2\. haul in\n3\. come home\n/);
  assert.match(clean, /\n> The sea keeps no diary\.\n/);
  assert.match(clean, /\*\*\*both\*\*\*/);
  assert.equal(Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(clean)), clean, 'and opening the export exports it unchanged');
});

test('a link is a run of its own words with its address, and keeps bold or italic around it', function () {
  assert.deepEqual(runsOf('see [the harbour](https://example.com) now'), [
    { text: 'see ' },
    { text: 'the harbour', link: true, href: 'https://example.com' },
    { text: ' now' }
  ]);
  assert.deepEqual(runsOf('**go [here](https://x.example)**'), [
    { text: 'go ', bold: true },
    { text: 'here', bold: true, link: true, href: 'https://x.example' }
  ]);
  assert.deepEqual(runsOf('[x_y_z](https://x.example/a_b_c)'), [{ text: 'x_y_z', link: true, href: 'https://x.example/a_b_c' }], 'underscores in a link are not italic');
  assert.equal(runsOf('![a cat](wo-img://c1)')[0].image, true, 'an image is still an image');
});

test('a link counts its words, not its address', function () {
  assert.equal(Core.stripMarkdownFormatting('see [the harbour](https://example.com/a/b)'), 'see the harbour');
  assert.equal(Core.countWords('see [the harbour](https://example.com/a/b)'), 3);
});

test('Word: a link is a hyperlink to its address', function () {
  var doc = Core.parseWorkingMarkdown('Read [the harbour](https://example.com/h?a=1&b=2) today.');
  var text = Buffer.from(Docx.exportDocxBytes(doc)).toString('latin1');
  assert.match(text, /<w:hyperlink r:id="(rIdLink1)"[^>]*><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/>/);
  assert.match(text, /<w:t xml:space="preserve">the harbour<\/w:t><\/w:r><\/w:hyperlink>/);
  assert.match(text, /<Relationship Id="rIdLink1" Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/hyperlink" Target="https:\/\/example\.com\/h\?a=1&amp;b=2" TargetMode="External"\/>/);
});

test('Word: a link to an unsafe address keeps its words and links nowhere', function () {
  var doc = Core.parseWorkingMarkdown('Click [me](javascript:alert%281%29) now.');
  var text = Buffer.from(Docx.exportDocxBytes(doc)).toString('latin1');
  assert.doesNotMatch(text, /javascript/);
  assert.doesNotMatch(text, /w:hyperlink/);
  assert.match(text, />me</);
});

test('LaTeX: a link is \\href, its address escaped', function () {
  var tex = Latex.exportLatex(Core.parseWorkingMarkdown('Read [the 50% harbour](https://example.com/a#b%20c) today.'));
  assert.match(tex, /\\href\{https:\/\/example\.com\/a\\#b\\%20c\}\{the 50\\% harbour\}/);
  assert.match(tex, /\\usepackage\[hidelinks\]\{hyperref\}/);
});

test('HTML for the blog: a link is an anchor; an unsafe one is its words alone', function () {
  var html = Publish.buildGhostPostHtml(Core.parseWorkingMarkdown('# T\n\nRead [the harbour](https://example.com/?a=1&b="2") and [me](javascript:x).'), {});
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=&quot;2&quot;">the harbour<\/a>/);
  assert.match(html, /and me\./);
  assert.doesNotMatch(html, /javascript/);
});

// ---------------------------------------------------------------------------------------------
// Slice M2 (issue #21): fenced code blocks, nested lists, a numbered list's own start number,
// strikethrough and bare addresses linked as they're typed. The pure rules are in
// src/md-formats.js (WriteOnFormats) and src/links.js; the parser and every export in core.js,
// notes.js and publishing.js.
var Formats = require('../src/md-formats.js');
var Links = require('../src/links.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');

function blk(type, indent, extra) {
  return Object.assign({ type: type, variants: ['x'], activeVariant: 0 }, indent ? { indent: indent } : {}, extra || {});
}

test('M2 formats: a list line is read with its indent, marker and number', function () {
  assert.deepEqual(Formats.listItem('- nets'), { lead: 0, type: 'ul', number: 0, text: 'nets' });
  assert.deepEqual(Formats.listItem('    7. haul'), { lead: 4, type: 'ol', number: 7, text: 'haul' });
  assert.deepEqual(Formats.listItem('\t* rope'), { lead: 4, type: 'ul', number: 0, text: 'rope' });
  assert.equal(Formats.listItem('plain words'), null);
  assert.equal(Formats.listItem('-nope'), null);
});

test('M2 formats: indents nest by their depth, two or four spaces alike, never past three levels', function () {
  function levels(leads) {
    var stack = [];
    return leads.map(function (lead) { return Formats.levelFor(stack, lead); });
  }
  assert.deepEqual(levels([0, 4, 8, 4, 0]), [0, 1, 2, 1, 0]);
  assert.deepEqual(levels([0, 2, 4, 2]), [0, 1, 2, 1], 'two-space nesting');
  assert.deepEqual(levels([0, 3, 6]), [0, 1, 2], 'three spaces under "1. "');
  assert.deepEqual(levels([0, 4, 8, 12, 16]), [0, 1, 2, 2, 2], 'three levels at most');
  assert.deepEqual(levels([0, 1]), [0, 0], 'one space is not a level');
  assert.deepEqual(levels([4, 4]), [0, 0], 'an indented first item is at the top');
});

test('M2 formats: numbered lists count per level, from their own start, and a paragraph ends them', function () {
  var blocks = [
    blk('ol', 0, { start: 3 }), blk('ol', 0), blk('ul', 1), blk('ol', 1), blk('ol', 1), blk('ol', 0),
    blk('p'), blk('ol', 0), blk('ol', 0, { start: 9 })
  ];
  assert.deepEqual(Formats.numbers(blocks), [3, 4, null, 1, 2, 5, null, 1, 2]);
  var marks = Formats.numbering(blocks).map(function (n) { return n && n.first; });
  assert.deepEqual(marks, [true, false, null, true, false, false, null, true, false]);
  assert.deepEqual(Formats.numbers([blk('ol', 0, { start: 0 }), blk('ol', 0)]), [0, 1], 'a list may start at 0');
  var wide = [blk('ol', 0), blk('ol', 0, { fullwidth: true })];
  assert.deepEqual(Formats.numbers(wide), [1, 1], 'a wide list is a list of its own');
});

test('M2 formats: a skipped item (ghosted) shows the number it would have, and the count goes on past it', function () {
  var blocks = [blk('ol'), blk('ol', 0, { ghosted: true }), blk('ol')];
  var skip = function (b) { return Boolean(b.ghosted); };
  assert.deepEqual(Formats.numbers(blocks, skip), [1, 2, 2]);
  assert.deepEqual(Formats.numbers([blk('ol', 0, { ghosted: true, start: 4 }), blk('ol')], skip), [4, 1]);
});

test('M2 formats: settling starts keeps a start only where a list begins', function () {
  var blocks = [blk('ol', 0, { start: 3 }), blk('ol', 0, { start: 8 }), blk('ul', 0, { start: 2 }), blk('p'), blk('ol', 0, { start: 1 })];
  Formats.settleStarts(blocks);
  assert.deepEqual(blocks.map(function (b) { return b.start; }), [3, undefined, undefined, undefined, undefined]);
});

test('M2 formats: Tab nests an item under the one before, at most one level deeper and three in all; Shift+Tab brings it back', function () {
  var blocks = [blk('ul', 0), blk('ul', 0), blk('ul', 0), blk('p')];
  assert.equal(Formats.indent(blocks, 0, 1), false, 'the first item has nothing to nest under');
  assert.equal(Formats.indent(blocks, 1, 1), true);
  assert.equal(Formats.indent(blocks, 1, 1), false, 'not deeper than one under the item before');
  assert.equal(Formats.indent(blocks, 2, 1), true);
  assert.equal(Formats.indent(blocks, 2, 1), true);
  assert.equal(Formats.indent(blocks, 2, 1), false, 'three levels at most');
  assert.deepEqual(blocks.map(Formats.levelOf), [0, 1, 2, 0]);
  assert.equal(Formats.indent(blocks, 3, 1), false, 'a paragraph does not nest');
  assert.equal(Formats.indent(blocks, 2, -1), true);
  assert.equal(Formats.indent(blocks, 0, -1), false, 'the top level stays');
  assert.deepEqual(blocks.map(Formats.levelOf), [0, 1, 1, 0]);
  assert.equal(blocks[0].indent, undefined, 'level 0 is stored as no indent');
});

test('M2 formats: nested lists render as a tree, each list with its own start', function () {
  var items = [
    { type: 'ol', text: 'a', start: 2 }, { type: 'ul', text: 'b', indent: 1 }, { type: 'ul', text: 'c', indent: 2 },
    { type: 'ol', text: 'd' }, { type: 'ol', text: 'e', indent: 2 }
  ];
  var out = Formats.renderList(items, 0, {
    list: function (type, start, level, inner) { return '<' + type + (start !== 1 ? ' start=' + start : '') + '>' + inner + '</' + type + '>'; },
    item: function (b, children) { return '<li>' + b.text + children + '</li>'; }
  });
  assert.equal(out.next, 5);
  assert.equal(out.text, '<ol start=2><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d<ol><li>e</li></ol></li></ol>', 'too deep an item hangs one level under its parent');
  var two = Formats.renderList([{ type: 'ul', text: 'a' }, { type: 'ol', text: 'b' }, { type: 'p', text: 'c' }], 0, {
    list: function (type, start, level, inner) { return type + '(' + inner + ')'; },
    item: function (b, children) { return b.text + children; }
  });
  assert.deepEqual(two, { text: 'ul(a)ol(b)', next: 2 }, 'a change of kind at the top is a new list');
});

test('M2 formats: a code fence opens and closes as CommonMark says, and the code keeps its lines', function () {
  assert.deepEqual(Formats.fenceOpen('```js'), { mark: '```', lang: 'js' });
  assert.deepEqual(Formats.fenceOpen('~~~~'), { mark: '~~~~', lang: '' });
  assert.equal(Formats.fenceOpen('``` a`b'), null, 'a backtick fence has no backtick in its language');
  assert.equal(Formats.fenceOpen('``not'), null);
  var lines = ['```py', 'def f():', '    return 1', '', '```', 'after'];
  assert.deepEqual(Formats.collectFence(lines, 0), { lang: 'py', text: 'def f():\n    return 1\n', next: 5 });
  assert.deepEqual(Formats.collectFence(['~~~~', '~~~', 'x', '~~~~~'], 0), { lang: '', text: '~~~\nx', next: 4 }, 'a shorter fence is code');
  assert.deepEqual(Formats.collectFence(['```', 'open to the end'], 0), { lang: '', text: 'open to the end', next: 2 });
  assert.equal(Formats.fence('a\nb', 'js'), '```js\na\nb\n```');
  assert.equal(Formats.fence('x ``` y', ''), '````\nx ``` y\n````', 'a longer fence when the code holds one');
});

test('M2 formats: "```" and a language, then Enter, starts a code block', function () {
  assert.deepEqual(Formats.codeTrigger('```'), { lang: '' });
  assert.deepEqual(Formats.codeTrigger('``` python '), { lang: 'python' });
  assert.equal(Formats.codeTrigger('```js and more'), null);
  assert.equal(Formats.codeTrigger('words'), null);
});

test('typedPrefix: what a paragraph\'s first letters make of it, and the words left after them', function () {
  assert.deepEqual(Formats.typedPrefix('# Harbour'), { type: 'h1', rest: 'Harbour' });
  assert.deepEqual(Formats.typedPrefix('###### '), { type: 'h6', rest: '' });
  assert.deepEqual(Formats.typedPrefix('>\u00A0said'), { type: 'quote', rest: 'said' }); // a browser's space at a line's end
  assert.deepEqual(Formats.typedPrefix('- one - two'), { type: 'ul', rest: 'one - two' });
  assert.deepEqual(Formats.typedPrefix('* one'), { type: 'ul', rest: 'one' });
  assert.deepEqual(Formats.typedPrefix('1. one'), { type: 'ol', rest: 'one', start: 1 });
  assert.deepEqual(Formats.typedPrefix('012. twelve'), { type: 'ol', rest: 'twelve', start: 12 });
  assert.deepEqual(Formats.typedPrefix('---'), { type: 'hr', rest: '---' });
  assert.deepEqual(Formats.typedPrefix('--- '), { type: 'hr', rest: '---' });
  ['', 'words', '#', '#words', ' # words', '####### ', '>words', '-', '+ one', '1.', '1) one', '1234567890. ', '--', '----', '--- words'].forEach(function (text) {
    assert.equal(Formats.typedPrefix(text), null, JSON.stringify(text));
  });
});

test('M2 formats: changing a block\'s kind keeps what still applies', function () {
  var code = { type: 'code', lang: 'js', variants: ['a\nb'], activeVariant: 0 };
  Formats.retype(code, 'p');
  assert.deepEqual(code, { type: 'p', variants: ['a b'], activeVariant: 0 }, 'code lines join into one paragraph');
  var item = { type: 'ol', indent: 2, start: 4, variants: ['x'], activeVariant: 0 };
  Formats.retype(item, 'ul');
  assert.deepEqual(item, { type: 'ul', indent: 2, variants: ['x'], activeVariant: 0 }, 'a bulleted item keeps its level, not a start');
  Formats.retype(item, 'quote');
  assert.deepEqual(item, { type: 'quote', variants: ['x'], activeVariant: 0 });
});

test('M2 formats: strikethrough on a selection, and off again', function () {
  assert.equal(Formats.toggleStrike('gone'), '~~gone~~');
  assert.equal(Formats.toggleStrike('~~gone~~'), 'gone');
  assert.equal(Formats.toggleStrike('a ~~b~~ c'), '~~a b c~~', 'part struck becomes all struck');
  assert.equal(Formats.toggleStrike('**~~bold~~**'), '**bold**', 'struck inside bold comes off too');
  assert.equal(Formats.toggleStrike('~~a~~ ~~b~~'), 'a b');
});

test('M2 links: a bare address just typed, before the space after it, and only then', function () {
  assert.deepEqual(Links.bareBefore('see https://example.com/a '), { start: 4, end: 25, href: 'https://example.com/a' });
  assert.deepEqual(Links.bareBefore('www.example.com. '), { start: 0, end: 15, href: 'https://www.example.com' }, 'the full stop is not the address');
  assert.deepEqual(Links.bareBefore('(at https://x.example) '), { start: 4, end: 21, href: 'https://x.example' });
  assert.equal(Links.bareBefore('https://example.com'), null, 'not until a space is typed');
  assert.equal(Links.bareBefore('example.com '), null, 'a bare host is too often not an address');
  assert.equal(Links.bareBefore('xhttps://example.com '), null);
  assert.equal(Links.bareBefore('https:// '), null);
});

var M2 = [
  '# Harbour',
  '',
  'Was ~~late~~ on time.',
  '',
  '```js',
  'if (a || b) { go(); }',
  '',
  '  x = `y`;',
  '```',
  '',
  '3. cast off',
  '',
  '4. haul in',
  '',
  '    - nets',
  '',
  '        - floats',
  '',
  '5. come home'
].join('\n');

test('M2: every new format opens as its blocks and saves as it came', function () {
  var doc = Core.parseWorkingMarkdown(M2);
  assert.deepEqual(doc.blocks.map(function (b) { return b.type + Formats.levelOf(b); }), ['h10', 'p0', 'code0', 'ol0', 'ol0', 'ul1', 'ul2', 'ol0']);
  var code = doc.blocks[2];
  assert.equal(code.lang, 'js');
  assert.equal(code.variants[0], 'if (a || b) { go(); }\n\n  x = `y`;', 'code is kept exactly, braces and all');
  assert.equal(doc.blocks[3].start, 3);
  assert.equal(doc.blocks[4].start, undefined);
  assert.equal(Core.serializeWorkingMarkdown(doc), M2 + '\n');
});

test('M2: other people\'s Markdown: two-space nesting, tight lists and a fence inside a paragraph run', function () {
  var doc = Core.parseWorkingMarkdown('- a\n  - b\n    - c\n- d\nWords\n```\ncode\n```');
  assert.deepEqual(doc.blocks.map(function (b) { return b.type + Formats.levelOf(b); }), ['ul0', 'ul1', 'ul2', 'ul0', 'p0', 'code0']);
});

test('M2: an ordered list keeps its start; a paragraph between starts the next list at its own number', function () {
  var doc = Core.parseWorkingMarkdown('3. three\n\n7. seven\n\nBetween.\n\n5. again');
  assert.equal(Core.serializeWorkingMarkdown(doc), '3. three\n\n4. seven\n\nBetween.\n\n5. again\n');
  assert.equal(Core.serializeCleanMarkdown(doc), '3. three\n4. seven\n\nBetween.\n\n5. again\n');
});

test('M2: strikethrough is a run of its own, inside or around bold, and never a ghost', function () {
  assert.deepEqual(runsOf('a ~~b~~ c'), [{ text: 'a ' }, { text: 'b', strike: true }, { text: ' c' }]);
  assert.deepEqual(runsOf('**x ~~y~~**'), [{ text: 'x ', bold: true }, { text: 'y', bold: true, strike: true }]);
  assert.deepEqual(runsOf('~~**y**~~'), [{ text: 'y', bold: true, strike: true }]);
  assert.equal(Core.stripMarkdownFormatting('a ~~b~~ c'), 'a b c');
  var tokens = Core.parseInlineTokens('keep {~~gone~~} and ~~struck~~');
  assert.deepEqual(tokens.map(function (t) { return t.kind; }), ['text', 'ghost', 'text']);
  assert.equal(Core.resolveInlineClean('keep {~~gone~~} and ~~struck~~'), 'keep and ~~struck~~');
  assert.equal(require('../src/find.js').INLINE_RUNS, Core.createInlineRunRegex().source);
});

test('M2: the clean .md export: fences, nested lists four spaces a level, tight, and strikethrough', function () {
  var clean = Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(M2));
  assert.equal(clean, '# Harbour\n\nWas ~~late~~ on time.\n\n```js\nif (a || b) { go(); }\n\n  x = `y`;\n```\n\n3. cast off\n4. haul in\n    - nets\n        - floats\n5. come home\n');
  assert.equal(Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(clean)), clean, 'and it opens and exports unchanged');
});

test('M2: Word: code in a code style line by line, nested items at their level, the start kept, strikethrough struck', function () {
  var text = Buffer.from(Docx.exportDocxBytes(Core.parseWorkingMarkdown(M2))).toString('utf8');
  assert.match(text, /<w:pStyle w:val="Code"\/><\/w:pPr><w:r><w:t xml:space="preserve">if \(a \|\| b\) \{ go\(\); \}<\/w:t><w:br\/><w:t xml:space="preserve"><\/w:t><w:br\/><w:t xml:space="preserve"> {2}x = `y`;<\/w:t><\/w:r>/);
  assert.match(text, /<w:style w:type="paragraph" w:styleId="Code">/);
  assert.match(text, /<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="1"\/><\/w:numPr><\/w:pPr><w:r><w:t xml:space="preserve">nets/);
  assert.match(text, /<w:numPr><w:ilvl w:val="2"\/><w:numId w:val="1"\/>/);
  assert.match(text, /<w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/><\/w:lvlOverride>/);
  assert.match(text, /<w:lvl w:ilvl="2">/, 'the numbering has three levels');
  assert.match(text, /<w:rPr><w:strike\/><\/w:rPr><w:t xml:space="preserve">late/);
});

test('M2: LaTeX: verbatim code, nested lists, \\setcounter for the start, \\sout with ulem', function () {
  var tex = Latex.exportLatex(Core.parseWorkingMarkdown(M2));
  assert.match(tex, /\\begin\{verbatim\}\nif \(a \|\| b\) \{ go\(\); \}\n\n {2}x = `y`;\n\\end\{verbatim\}/);
  assert.match(tex, /\\begin\{enumerate\}\n\\setcounter\{enumi\}\{2\}\n {2}\\item cast off\n {2}\\item haul in\n {2}\\begin\{itemize\}\n {4}\\item nets\n {4}\\begin\{itemize\}\n {6}\\item floats\n {4}\\end\{itemize\}\n {2}\\end\{itemize\}\n {2}\\item come home\n\\end\{enumerate\}/);
  assert.match(tex, /Was \\sout\{late\} on time\./);
  assert.match(tex, /\\usepackage\[normalem\]\{ulem\}/);
  assert.doesNotMatch(Latex.exportLatex(Core.parseWorkingMarkdown('Plain.')), /ulem/, 'only when struck words need it');
});

test('M2: Tufte LaTeX and the HTML page carry the same', function () {
  var doc = Core.parseWorkingMarkdown(M2);
  var tufte = Notes.tufteLatex(doc, Core, 'handout');
  assert.match(tufte, /\\begin\{verbatim\}\nif \(a \|\| b\)/);
  assert.match(tufte, /\\setcounter\{enumi\}\{2\}/);
  assert.match(tufte, /\\begin\{itemize\}\n {4}\\item nets/);
  assert.match(tufte, /\\usepackage\[normalem\]\{ulem\}/);
  var html = Notes.html(doc, Core, Publish.renderHtmlRuns);
  assert.match(html, /<pre><code class="language-js">if \(a \|\| b\) \{ go\(\); \}\n\n {2}x = `y`;<\/code><\/pre>/);
  assert.match(html, /<ol start="3">\n<li>cast off<\/li>\n<li>haul in\n<ul>\n<li>nets\n<ul>\n<li>floats<\/li>\n<\/ul><\/li>\n<\/ul><\/li>\n<li>come home<\/li>\n<\/ol>/);
  assert.match(html, /Was <s>late<\/s> on time\./);
});

test('M2: the blog\'s HTML (Ghost) carries code, nested lists with their start, and strikethrough', function () {
  var html = Publish.buildGhostPostHtml(Core.parseWorkingMarkdown(M2 + '\n\n```\n<b>&</b>\n```'), {});
  assert.match(html, /<pre><code class="language-js">if \(a \|\| b\) \{ go\(\); \}\n\n {2}x = `y`;<\/code><\/pre>/);
  assert.match(html, /<pre><code>&lt;b&gt;&amp;&lt;\/b&gt;<\/code><\/pre>/);
  assert.match(html, /<ol start="3"><li>cast off<\/li><li>haul in<ul><li>nets<ul><li>floats<\/li><\/ul><\/li><\/ul><\/li><li>come home<\/li><\/ol>/);
  assert.match(html, /<p>Was <s>late<\/s> on time\.<\/p>/);
});

test('M2: LinkedIn: code keeps its lines, numbered items their numbers, nested items indented; strikethrough is plain words', function () {
  var post = Publish.formatDraftForLinkedin(Core.parseWorkingMarkdown(M2)).text;
  assert.equal(post, 'Harbour\n\nWas late on time.\n\nif (a || b) { go(); }\n\n  x = `y`;\n\n3. cast off\n4. haul in\n   • nets\n      • floats\n5. come home');
});

// Slice U20 (the owner, 15 December 2026): a quote whose text starts with its own opening mark
// shows only the red mark the page draws; the typed one is kept in the text. Only a leading
// mark with words after it is set apart, so a quote that is only a mark still shows it.
test('U20: a quote\'s typed opening mark is set apart from the words after it', function () {
  [['“Gulls waited.”', '“', 'Gulls waited.”'],
    ['"Gulls"', '"', 'Gulls"'],
    ['‘Gulls’', '‘', 'Gulls’'],
    ["'Tis late", "'", 'Tis late'],
    ['« Mouettes »', '« ', 'Mouettes »'],
    ['„Möwen“', '„', 'Möwen“'],
    ['  “Gulls', '  “', 'Gulls']
  ].forEach(function (c) {
    assert.deepEqual(Formats.quoteOpening(c[0]), { mark: c[1], rest: c[2] }, c[0]);
  });
  ['Gulls “waited”', '“', '“  ', '*“Gulls*', '{“Gulls || Terns}', '', '” closing'].forEach(function (text) {
    assert.deepEqual(Formats.quoteOpening(text), { mark: '', rest: text }, JSON.stringify(text));
  });
  assert.deepEqual(Formats.quoteOpening(null), { mark: '', rest: '' });
});

// Slice U22 (the owner, 16 December 2026): the page draws a faint pair of marks round a quote, so
// the writer's typed closing mark is set apart too, like U20's opening one. Punctuation after the
// mark stays on screen, before the drawn mark. A closing mark that closes a quotation inside the
// quote (its opening mark is in the words) is not set apart.
test('U22: a quote\'s typed closing mark is set apart from the words before it and the punctuation after it', function () {
  [['Gulls waited.”', 'Gulls waited.', '”', ''],
    ['underpants”.', 'underpants', '”', '.'],
    ['Gulls"', 'Gulls', '"', ''],
    ['Gulls’ ', 'Gulls', '’', ' '],
    ['Mouettes »', 'Mouettes', ' »', ''],
    ['Gulls\'!? ', 'Gulls', '\'', '!? '],
    ['Gulls “waited”, he said.”', 'Gulls “waited”, he said.', '”', ''],
    ['*Gulls*”;', '*Gulls*', '”', ';'],
    ['Gulls ”', 'Gulls ', '”', '']
  ].forEach(function (c) {
    assert.deepEqual(Formats.quoteClosing(c[0]), { rest: c[1], mark: c[2], tail: c[3] }, c[0]);
  });
  ['Gulls waited', '”', '  ” .', 'Gulls ” waited', '*Gulls”*', '{Gulls || Terns”}', '', 'Gulls “waited”',
    'He said "no"', '‘Gulls’', '« Mouettes »', 'Gulls\\"'].forEach(function (text) {
    assert.deepEqual(Formats.quoteClosing(text), { rest: text, mark: '', tail: '' }, JSON.stringify(text));
  });
  assert.deepEqual(Formats.quoteClosing(null), { rest: '', mark: '', tail: '' });
});

test('U22: a quote\'s text is split into its two typed marks, its words and what follows the closing mark', function () {
  assert.deepEqual(Formats.quoteMarks('“Gulls waited.”'), { open: '“', words: 'Gulls waited.', close: '”', tail: '' });
  assert.deepEqual(Formats.quoteMarks('“underpants”.'), { open: '“', words: 'underpants', close: '”', tail: '.' });
  assert.deepEqual(Formats.quoteMarks('« Mouettes »'), { open: '« ', words: 'Mouettes', close: ' »', tail: '' });
  assert.deepEqual(Formats.quoteMarks('“”'), { open: '“', words: '”', close: '', tail: '' }, 'the opening mark keeps a word after it');
  assert.deepEqual(Formats.quoteMarks('Gulls'), { open: '', words: 'Gulls', close: '', tail: '' });
  assert.deepEqual(Formats.quoteMarks('“'), { open: '', words: '“', close: '', tail: '' });
});

test('a table stays a table whatever it is asked to become (ADR 0053)', function () {
  var table = { type: 'table', variants: ['| a |\n|---|'], activeVariant: 0 };
  assert.equal(Formats.retype(table, 'h1').type, 'table');
  assert.deepEqual(table.variants, ['| a |\n|---|']);
});
