'use strict';

// Superscript and subscript (stream #420, brief S1; ADR 0096): m^2^ and H~2~O, Pandoc's marks, in the
// modules that read a line, find in it, count it, format it and write it.
var test = require('node:test');
var assert = require('node:assert/strict');
var Alternatives = require('../src/alternatives.js');
var Articles = require('../src/articles.js');
var Citations = require('../src/citations.js');
var Core = require('../src/core.js');
var Drafts = require('../src/drafts.js');
var Find = require('../src/find.js');
var FormatMarks = require('../src/format-marks.js');
var Notes = require('../src/notes.js');
var PartFormat = require('../src/part-format.js');
var Publish = require('../src/publishing.js');
var Runs = require('../src/inline-runs.js');
var Skim = require('../src/skim.js');
var SourceCards = require('../src/source-cards.js');
var Words = require('../src/words.js');

/** The line as [words, looks] pairs: 'm' plain, ['2', 'sup'] raised. */
function read(md) {
  return Runs.parseInlineRuns(md).map(function (r) {
    var looks = [r.script, r.bold && 'bold', r.italic && 'italic', r.strike && 'strike', r.code && 'code', r.link && 'link', r.escaped && 'escaped', r.math && 'math'].filter(Boolean);
    return looks.length ? [r.text].concat(looks) : r.text;
  });
}

function reads(cases) {
  Object.keys(cases).forEach(function (md) { assert.deepEqual(read(md), cases[md], md); });
}

function staysAsTyped(lines) {
  lines.forEach(function (md) { assert.deepEqual(read(md), [md], md); });
}

test('m^2^ is raised and H~2~O lowered, wherever they stand in a word', function () {
  reads({
    '15 kWh/m^2^a': ['15 kWh/m', ['2', 'sup'], 'a'],
    'CO~2~': ['CO', ['2', 'sub']],
    'H~2~O': ['H', ['2', 'sub'], 'O'],
    '10^-3^, Ca^2+^, 1^st^': ['10', ['-3', 'sup'], ', Ca', ['2+', 'sup'], ', 1', ['st', 'sup']],
    'SO~4~^2-^': ['SO', ['4', 'sub'], ['2-', 'sup']],
    '^14^C': [['14', 'sup'], 'C']
  });
});

test('no spaces inside a mark, as in Pandoc', function () {
  staysAsTyped(['^a b^', '~a b~', '~ a~', '^ b^', 'x^2 ^', 'about ~5 to ~6', '2^10 and 3^10', '^^', '~', 'a ~ b', '~user/a and ~user/b', 'x^2\n^']);
});

test('a backslash keeps a mark a mark, outside a pair and inside it', function () {
  assert.deepEqual(read('\\~a~ and \\^b^'), [['~', 'escaped'], 'a~ and ', ['^', 'escaped'], 'b^']);
  assert.deepEqual(read('x^a\\^^'), ['x', ['a', 'sup'], ['^', 'sup', 'escaped']]);
  assert.deepEqual(read('x~a\\~b~'), ['x', ['a', 'sub'], ['~', 'sub', 'escaped'], ['b', 'sub']]);
  assert.equal(Words.plainText('about \\~5-\\~6'), 'about ~5-~6');
});

test('~5-~6 is now lowered, and the smiley ^_^ is still a smiley', function () {
  reads({ '~5-~6': [['5-', 'sub'], '6'], '~user/a~ b': [['user/a', 'sub'], ' b'], '^o^': [['o', 'sup']] });
  staysAsTyped(['^_^', '^*^', '~_~', 'price^*^ and']);
});

test('one mark inside the other is not read, nor three of a kind', function () {
  staysAsTyped(['x~a^b~c^', '10^~5^', '~~~', '~~a~']);
});

test('bold, italic, code and links go round a mark and inside it', function () {
  reads({
    '**m^2^**': [['m', 'bold'], ['2', 'sup', 'bold']],
    '*H~2~O*': [['H', 'italic'], ['2', 'sub', 'italic'], ['O', 'italic']],
    'x^**2**^': ['x', ['2', 'sup', 'bold']],
    'x~`2`~': ['x', ['2', 'sub', 'code']],
    '`m^2^`': [['m^2^', 'code']],
    '$x^2$ and y^2^': [['x^2', 'math'], ' and y', ['2', 'sup']]
  });
  assert.deepEqual(Runs.parseInlineRuns('H~[2](https://x.y)~'), [{ text: 'H' }, { text: '2', link: true, href: 'https://x.y', script: 'sub' }]);
  var link = Runs.parseInlineRuns('[H~2~O](https://x.y)');
  assert.equal(link.length, 1, 'a link keeps its words whole');
  assert.deepEqual(Runs.linkRuns(link[0]).map(function (r) { return [r.text, r.script]; }), [['H', undefined], ['2', 'sub'], ['O', undefined]]);
});

test('the older flat reading of a line knows the marks too', function () {
  assert.equal(Runs.readInline('**a m^2^ **b').flat, true);
  assert.deepEqual(read('**a m^2^ **b'), [['a m', 'bold'], ['2', 'sup', 'bold'], [' ', 'bold'], 'b']);
  assert.deepEqual(read('**a **m^2^ H~2~O ~~x~~'), [['a ', 'bold'], 'm', ['2', 'sup'], ' H', ['2', 'sub'], 'O ', ['x', 'strike']]);
  assert.deepEqual(read('**a [H~2~O](https://x.y) **b'), [['a ', 'bold'], ['H~2~O', 'bold', 'link'], [' ', 'bold'], 'b']);
});

test('struck words can hold a superscript; a subscript in them leaves the whole as typed', function () {
  reads({ '~~x^2^~~': [['x', 'strike'], ['2', 'sup', 'strike']], '~~H~~~2~~~O~~': [['H', 'strike'], ['2', 'sub'], ['O', 'strike']] });
  staysAsTyped(['~~H~2~O~~', '~~CO~2~~~']);
  reads({ '~~~~x~~~~': ['~~', ['x', 'strike'], '~~'] });
  assert.equal(Words.plainText('was ~~*H*~2~O~~ now'), 'was ~~*H*~2~O~~ now');
  assert.equal(Words.plainText('**a ~~H~2~O~~ **b'), 'a ~~H~2~O~~ b');
  assert.deepEqual(read('*~~H~2~O~~*'), [['~~H~2~O~~', 'italic']]);
});

test('ghosts, takes and notes are read as before round the marks', function () {
  function kinds(md) { return Core.parseInlineTokens(md).map(function (t) { return t.kind + ':' + (t.value || t.text || t.options.join('|')); }); }
  assert.deepEqual(kinds('m^2^^[source]'), ['text:m^2^', 'note:source']);
  assert.deepEqual(kinds('x^2^[note]'), ['text:x^2', 'note:note'], 'a side note, as before the marks were read');
  assert.deepEqual(kinds('{~~H~2~~~}'), ['ghost:H~2~']);
  assert.deepEqual(kinds('{~~~2~~~}'), ['ghost:~2~']);
  assert.deepEqual(kinds('H{~2~ || >~3~}O'), ['text:H', 'alt:~2~|~3~', 'text:O']);
  ['m^2^^[source]', 'x^2^[note]', '{~~H~2~~~}', 'H{~2~ || >~3~}O'].forEach(function (md) {
    assert.equal(Core.serializeInlineTokens(Core.parseInlineTokens(md)), md);
  });
});

test('a link, a citation, a margin note or a new thought straight after a superscript is not a side note', function () {
  function kinds(md) { return Core.parseInlineTokens(md).map(function (t) { return t.kind + ' ' + (t.style || ''); }); }
  assert.deepEqual(read('m^2^[a](https://x.y)'), ['m', ['2', 'sup'], ['a', 'link']]);
  assert.deepEqual(kinds('m^2^[a](https://x.y)'), ['text ']);
  assert.deepEqual(kinds('m^2^[@smith, p. 4]'), ['text ']);
  assert.deepEqual(Citations.keys('m^2^[@smith, p. 4]', { atoms: Core.INLINE_ATOMS }), ['smith']);
  assert.deepEqual(kinds('m^2^[aside]{.marginnote}'), ['text ', 'note margin']);
  assert.deepEqual(kinds('m^2^[aside]{.newthought}'), ['text ', 'newthought ']);
  assert.deepEqual(Notes.split('m^2^[a](https://x.y)').length, 1);
  assert.deepEqual(kinds('as before^[a](b)'), ['text ', 'note side', 'text '], 'with no superscript, a note as ever');
  assert.deepEqual(kinds('see ^1 and^[a](b)'), ['text ', 'note side', 'text ']);
});

test('the marks a raised or lowered run is held in are its delimiter', function () {
  assert.equal(Runs.getInlineRunDelimiter('^2^'), '^');
  assert.equal(Runs.getInlineRunDelimiter('~2~'), '~');
  assert.equal(Runs.getInlineRunDelimiter('~~x^2^~~'), '~~');
  assert.equal(Runs.getInlineRunDelimiter('~~H~2~O~~'), '');
});

test('the plain text has the letters without the marks, and H~2~O is one word', function () {
  assert.equal(Words.plainText('H~2~O at 15 kWh/m^2^a'), 'H2O at 15 kWh/m2a');
  assert.equal(Words.countWords(Words.plainText('H~2~O')), 1);
  var doc = Core.parseWorkingMarkdown('H~2~O and CO~2~ rose by 10 kWh/m^2^.');
  var flat = Core.parseWorkingMarkdown('H2O and CO2 rose by 10 kWh/m2.');
  assert.deepEqual(Core.computeDocumentStats(doc).activeWords, Core.computeDocumentStats(flat).activeWords);
});

test('the .md is saved with the marks, and opens and saves the same', function () {
  var md = '# On CO~2~\n\n15 kWh/m^2^a^[Per m^2^.]\n\n- H~2~O\n\n> x^2^\n\n| m^2^ | CO~2~ |\n| --- | --- |\n| 1^st^ | {~3~ \\|\\| >~4~} |\n\n~5-\\~6 \\^\n';
  var once = Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(md));
  assert.equal(once, md);
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(once)), once);
});

test('clean Markdown carries the marks', function () {
  var doc = Core.parseWorkingMarkdown('A {flat || >H~2~O} roof, 15 kWh/m^2^a{~~, CO~2~~~}.');
  assert.equal(Core.serializeCleanMarkdown(doc), 'A H~2~O roof, 15 kWh/m^2^a.\n');
});

test('the halves of a mark cut in two are one again when they touch', function () {
  assert.equal(Core.joinMarkdownSegments('Ca^2^', '^+^ x'), 'Ca^2+^ x');
  assert.equal(Core.joinMarkdownSegments('C~1~', '~2~'), 'C~12~');
  assert.equal(Core.joinMarkdownSegments('m^2^', 'a'), 'm^2^a');
  assert.equal(Core.joinMarkdownSegments('~2~', '^+^'), '~2~^+^');
});

/* Find ------------------------------------------------------------------------------------- */

function found(md, query, opts) {
  return Find.findInText(md, query, opts).map(function (m) { return md.slice(m.start, m.end); });
}

function replaced(md, query, words) {
  var blocks = [{ id: 'a', type: 'p', variants: [md], activeVariant: 0 }];
  return Find.replace(blocks, Find.find(blocks, query), words)[0].variants[0];
}

test('Find finds H2O in H~2~O, and says where it shows', function () {
  assert.deepEqual(found('Some H~2~O here', 'H2O'), ['H~2~O']);
  assert.deepEqual(found('15 kWh/m^2^a', 'm2a', { wholeWord: false }), ['m^2^a']);
  assert.deepEqual(found('H~2~O', 'H2O', { wholeWord: true }), ['H~2~O']);
  assert.deepEqual(found('H~2~O', 'H', { wholeWord: true }), []);
  assert.deepEqual(found('[H~2~O](https://x.y) and **CO~2~** and ~~m^2^~~', '2'), ['2', '2', '2']);
  assert.deepEqual(found('[H~2~O](https://x.y)', 'H2O'), ['H~2~O']);
  var place = Find.pagePlace('H~2~O and H~2~O', Find.findInText('H~2~O and H~2~O', 'H2O')[1]);
  assert.deepEqual([place.start, place.end], [8, 11]);
  var linked = Find.pagePlace('[H~2~O](https://x.y) is', Find.findInText('[H~2~O](https://x.y) is', 'is')[0]);
  assert.deepEqual([linked.start, linked.end], [4, 6]);
});

test('Find reads a lone ~ or ^, and marks that are not read, as letters', function () {
  assert.deepEqual(found('a ~ b ^ c', '~'), ['~']);
  assert.deepEqual(found('a ~ b ^ c', '^'), ['^']);
  assert.deepEqual(found('~~H~2~O~~', 'H~2'), ['H~2']);
  assert.deepEqual(found('H~2~O', '~'), [], 'a mark is not a letter');
  assert.deepEqual(found('x^2^[note]', '^'), ['^'], 'the note takes the second');
  assert.deepEqual(found('m^2^^[source] a', 'm2'), ['m^2']);
  assert.deepEqual(found('**a H~2~O **b', 'H2O'), ['H~2~O'], 'in bold read the older way');
});

test('Replace leaves no half of a mark', function () {
  assert.equal(replaced('H~2~O', 'H2O', 'water'), 'water');
  assert.equal(replaced('m^2^ and m^2^', '2', '3'), 'm^3^ and m^3^');
  assert.equal(replaced('H~2~O', 'H2', 'D2'), 'D2O');
  assert.equal(replaced('C~12~H', 'C1', 'X'), 'X~2~H');
  assert.equal(replaced('C~12~H', '2H', 'X'), 'C~1~X');
  assert.equal(replaced('H~2~O', '2O', 'X'), 'HX');
  assert.equal(replaced('m^2^a', '2', 'two or so'), 'mtwo or soa');
  assert.equal(replaced('m^123^a', '2', 'x y'), 'm^1^x y^3^a');
  assert.equal(replaced('CO2 and CO2', 'CO2', 'CO~2~'), 'CO~2~ and CO~2~');
  assert.equal(replaced('m^2^a', '2', ''), 'ma');
});

/* What strips marks by itself --------------------------------------------------------------- */

test('every other place that takes marks off a line takes these off, and leaves a lone one', function () {
  assert.equal(Alternatives.keepLabel('CO~2~ per m^2^'), 'Keep “CO2 per m2”');
  assert.equal(Alternatives.keepLabel('about ~5'), 'Keep “about ~5”');
  assert.equal(Articles.matchArticle('I made an ', '^14^C sample'), 'I made a ');
  assert.equal(Drafts.firstLine('15 kWh/m^2^a of CO~2~', ''), '15 kWh/m2a of CO2');
  assert.equal(Drafts.firstLine('2^10 is 1024', ''), '2^10 is 1024');
  assert.equal(Skim.view([{ id: 'a', type: 'p', text: 'CO~2~ rose by ~5.' }]).items[0].text, 'CO2 rose by ~5.');
});

test('an excerpt with ^ or ~ in it is quoted as it stands', function () {
  var doc = { meta: {} };
  var n = 0;
  var card = SourceCards.add(doc, { excerpt: 'x^2^ and ~5-~6', source: {} }, 1, function (p) { n += 1; return p + n; });
  var quote = SourceCards.quote(doc, card.id).quote;
  assert.equal(quote, 'x\\^2\\^ and \\~5-\\~6');
  assert.equal(Words.plainText(quote), 'x^2^ and ~5-~6');
  assert.equal(SourceCards.inEssay(doc, [quote])[card.id], true);
  assert.equal(SourceCards.inEssay(doc, ['x^2^ and ~5-~6'])[card.id], true, 'one quoted before the marks were read');
  assert.equal(FormatMarks.literal('x^2^'), 'x\\^2\\^');
});

/* Formats ---------------------------------------------------------------------------------- */

test('a format on words with the marks in them keeps the marks', function () {
  assert.equal(FormatMarks.toggled(FormatMarks.read('m^2^'), 'bold', null), '**m^2^**');
  assert.equal(FormatMarks.toggled(FormatMarks.read('**m^2^**'), 'bold', null), 'm^2^');
  assert.equal(FormatMarks.toggled(FormatMarks.read('m^2^'), 'struck', null), '~~m^2^~~');
  assert.equal(FormatMarks.toggled(FormatMarks.read('[H~2~O](https://x.y)'), 'italic', null), '*[H~2~O](https://x.y)*');
  var struck = FormatMarks.toggled(FormatMarks.read('drink H~2~O now'), 'struck', null);
  assert.equal(Words.plainText(struck), 'drink H2O now');
  assert.equal(struck, '~~drink H~~~2~~~O now~~');
  assert.equal(FormatMarks.sameLooks('m^2^', 'm2'), false);
  assert.equal(FormatMarks.unghosted('H~2~O {~~CO~2~~~}'), 'H~2~O CO~2~');
});

test('a superscript and a subscript side by side stay two, and an address goes round them', function () {
  assert.equal(FormatMarks.toggled(FormatMarks.read('SO~4~^2-^ is'), 'bold', null), '**SO~4~^2-^ is**');
  assert.equal(PartFormat.write(PartFormat.linked(FormatMarks.read('SO~4~^2-^'), 'https://x.y')), '[SO~4~^2-^](https://x.y)');
  assert.equal(PartFormat.write(FormatMarks.read('x^a**b**^')), 'x^a**b**^');
});

test('words are written raised or lowered as far as their first space', function () {
  var cases = [['sup', '2', '^2^'], ['sub', '2', '~2~'], ['sup', '2 per year', '^2^ per year'], ['sup', ' 2 ', ' ^2^ '], ['sup', '2\\\nnext', '^2^\\\nnext'],
    ['sup', 'a^b', '^a\\^b^'], ['sub', 'a~2~', '~a\\~2\\~~'], ['sup', '**2**', '^**2**^'], ['sup', '**2 a**', '**2 a**'], ['sup', '$a b$', '$a b$'], ['sup', '[1](https://x.y)', '[1](https://x.y)'],
    ['sub', '[1](https://x.y)', '~[1](https://x.y)~'], ['sup', '*', '*'], ['sup', '', ''], ['sup', ' ', ' ']];
  cases.forEach(function (c) { assert.equal(Runs.writeScript(c[0], c[1]), c[2], JSON.stringify(c)); });
});

/* The page's own HTML writer (a table's cell, and the HTML ways out that share it) ----------- */

test('the shared HTML writer sets them in sup and sub', function () {
  function html(md) { return Publish.renderScreenRuns(md, { parseInlineRuns: Core.parseInlineRuns }).html; }
  assert.equal(html('m^2^ CO~2~'), 'm<sup>2</sup> CO<sub>2</sub>');
  assert.equal(html('**m^2^** ~~x^a^~~'), '<strong>m</strong><sup><strong>2</strong></sup> <s>x</s><s><sup>a</sup></s>');
  assert.equal(html('[H~2~O](https://x.y)').replace(/<a [^>]*>/, '<a>'), '<a>H<sub>2</sub>O</a>');
});
