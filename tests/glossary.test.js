'use strict';

// Insert glossary (stream #420, brief T3; ADR 0097, decisions 13 and 14): which lines are added and where, that
// nothing the writer wrote is touched, which terms a writer's own section already has, which still have no
// definition, and how the section leaves the app.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Glossary = require('../src/glossary.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var OpenNotes = require('../src/open-notes.js');
var Preflight = require('../src/preflight.js');
var Publish = require('../src/publishing.js');

function doc(md) { return Core.parseWorkingMarkdown(md); }

/** The draft after a press: { lines (each paragraph as [type, text]), added, leftOut, first }. */
function pressed(d) {
  var got = Glossary.insert(d);
  var was = JSON.stringify(d.blocks);
  assert.equal(JSON.stringify(got.blocks.filter(function (b) { return d.blocks.indexOf(b) !== -1; })), was, 'every line there is as it was, in its order');
  d.blocks = got.blocks;
  var first = d.blocks.find(function (b) { return b.id === got.first; });
  return { lines: d.blocks.map(function (b) { return b.type + ' ' + b.variants[b.activeVariant]; }), added: got.added, leftOut: got.leftOut, isNew: got.isNew, first: first && first.variants[0] };
}

/** The lines a press adds to a draft with these terms and this section. */
function addedTo(terms, section) {
  var d = doc(terms + '\n\n' + section);
  var was = d.blocks.slice();
  return Glossary.insert(d).blocks.filter(function (b) { return was.indexOf(b) === -1; }).map(function (b) { return b.variants[0]; });
}

test('a heading at the end of the draft, and a line for each term in the list\'s order, each waiting for its definition', function () {
  assert.deepEqual(pressed(doc('A [= thermal bridge] at the [= Sill], the [= sill] of a [= jamb].')), {
    lines: ['p A [= thermal bridge] at the [= Sill], the [= sill] of a [= jamb].', 'h2 Glossary', 'p **jamb**: ', 'p **sill**: ', 'p **thermal bridge**: '],
    added: 3, leftOut: 0, isNew: true, first: '**jamb**: '
  });
});

test('the heading is at the level of the draft\'s own sections, and comes before an empty last paragraph', function () {
  assert.equal(pressed(doc('# One\n\nA [= sill]\n\n## Two\n\nx')).lines[4], 'h2 Glossary');
  assert.equal(pressed(doc('# One\n\nA [= sill]\n\n# Two\n\nx')).lines[4], 'h1 Glossary');
  var d = doc('A [= sill]');
  d.blocks.push(Core.createBlock('p', ['']));
  assert.deepEqual(pressed(d).lines, ['p A [= sill]', 'h2 Glossary', 'p **sill**: ', 'p ']);
});

test('pressed twice, the second press adds nothing, whether or not a definition is written', function () {
  var d = doc('A [= thermal bridge] and a [= H~2~O] [= U-value], [= "quoted" words] and [= a\\*b]');
  assert.equal(pressed(d).added, 5);
  var was = d.blocks;
  assert.deepEqual([pressed(d).added, d.blocks], [0, was]);
  d.blocks[3].variants[0] += 'a definition.';
  assert.equal(pressed(d).added, 0);
  assert.equal(pressed(doc(Core.serializeWorkingMarkdown(d))).added, 0, 'nor after a save and a reopen');
});

test('a term is written as it reads: raised and lowered words, equations and signs kept, its own bold left off', function () {
  var lines = pressed(doc('[= CO~2~ budget] [= m^2^] [= $\\lambda$-value] [= *wet* **bulb**] [= a\\*b\\*c] [= {plain || >lined} wall] [= `code`] [= the [site](https://example.com/a)]')).lines.slice(2);
  assert.deepEqual(lines.slice().sort(), [
    'p **$\\lambda$-value**: ', 'p **CO~2~ budget**: ', 'p **`code`**: ', 'p **a\\*b\\*c**: ', 'p **lined wall**: ', 'p **m^2^**: ', 'p **the site**: ', 'p **wet bulb**: '
  ].sort());
});

test('a term the reader never meets is left out and counted; one in a side note is met', function () {
  var got = pressed(doc('{the [= sill] || >it}, {~~[= jamb]~~}.^[The [= head].]\n\n:::ghost\n[= reveal]\n:::'));
  assert.deepEqual([got.lines.slice(-2), got.added, got.leftOut], [['h2 Glossary', 'p **head**: '], 1, 3]);
  assert.deepEqual(pressed(doc('{~~[= jamb]~~} and^[the [= jamb]]')).added, 1, 'ghosted in one place and in a side note in another');
  var none = doc('{~~[= jamb]~~}');
  var was = none.blocks;
  assert.deepEqual([pressed(none).added, none.blocks], [0, was], 'no heading with nothing under it');
});

test('a section already there gets only the missing terms, each where its letter puts it while the lines are in order', function () {
  var d = doc('[= sill] [= jamb] [= weir] [= apse]\n\n# GLOSSARY:\n\n**Jamb**: the side.\n\nMore of the jamb.\n\n**Reveal**: a term nobody marked.\n\n# After\n\nx');
  assert.deepEqual(pressed(d).lines.slice(1), ['h1 GLOSSARY:', 'p **apse**: ', 'p **Jamb**: the side.', 'p More of the jamb.', 'p **Reveal**: a term nobody marked.', 'p **sill**: ', 'p **weir**: ', 'h1 After', 'p x']);
});

test('lines the writer has put in an order of their own, or under headings, keep it: the new ones follow them', function () {
  assert.deepEqual(pressed(doc('[= sill] [= jamb] [= apse]\n\n### *Glossary*\n\nsill: a ledge\n\njamb: a side')).lines.slice(1),
    ['h3 *Glossary*', 'p sill: a ledge', 'p jamb: a side', 'p **apse**: ']);
  assert.deepEqual(pressed(doc('[= sill] [= jamb] [= apse]\n\n## Glossary\n\n### J\n\njamb: a side\n\n### S\n\nsill: a ledge\n\n## After')).lines.slice(1),
    ['h2 Glossary', 'h3 J', 'p jamb: a side', 'h3 S', 'p sill: a ledge', 'p **apse**: ', 'h2 After']);
});

test('new lines are list items where the writer\'s are, and plain under a table', function () {
  assert.deepEqual(pressed(doc('[= sill] [= jamb]\n\n## Glossary\n\n- sill: a ledge')).lines.slice(2), ['ul **jamb**: ', 'ul sill: a ledge']);
  assert.deepEqual(pressed(doc('[= sill] [= jamb] [= apse]\n\n## Glossary\n\n| Term | Meaning |\n| --- | --- |\n| Sill | a ledge |\n| jamb |  |')).lines.slice(3), ['p **apse**: ']);
  var wide = pressed(doc('[= sill] [= jamb]\n\n## Glossary\n\n::: {.fullwidth}\njamb: a side\n:::'));
  assert.equal(wide.added, 1);
});

test('the section is found whatever its number, level, capitals or bold; words that only begin so are not it', function () {
  ['# Glossary', '###### **GLOSSARY**', '## 7. Glossary', '## Appendix B: Glossary', '## Glossary of terms', '## B Glossary'].forEach(function (heading) {
    assert.deepEqual(addedTo('[= sill]', heading + '\n\nsill: a ledge'), [], heading);
  });
  ['## Glossary design', '## A new glossary', '**Glossary**'].forEach(function (heading) {
    assert.deepEqual(addedTo('[= sill]', heading + '\n\nsill: a ledge'), ['Glossary', '**sill**: '], heading);
  });
  assert.deepEqual(addedTo('[= sill]', ':::ghost\n## Glossary\n:::\n\nsill: a ledge'), ['Glossary', '**sill**: '], 'one set aside is not in the piece');
});

test('a term the writer has a line for, however they wrote it, is not added again', function () {
  ['thermal bridge: x', 'Thermal  Bridge – x', 'THERMAL BRIDGE — x', 'Thermal bridge - x', '**Thermal bridge** a cold place', '*Thermal bridge*. A cold place', '**Thermal bridge:** x',
    'Thermal bridge (or cold bridge): x', 'Cold bridge, thermal bridge: x', 'Cold bridge (thermal bridge): x', 'A thermal bridge is a cold place', 'Thermal bridge means x', '“Thermal bridge”: x',
    '[= thermal bridge]: x', 'Thermal bridge', '- thermal bridge = x', '> Thermal bridge: x', '### Thermal bridge', 'jamb: a side\\\nthermal bridge: x', ':::ghost\nthermal bridge: x\n:::',
    ':::alt [2]\nthermal bridge: x\n---\nsomething else\n:::'].forEach(function (line) {
    assert.deepEqual(addedTo('[= thermal bridge]', '## Glossary\n\n' + line), [], line);
  });
  assert.deepEqual(addedTo('[= sill’s edge] [= U‑value]', '## Glossary\n\nsill\'s edge: x\n\nU-value: y'), [], 'whichever apostrophe or hyphen');
});

test('a longer term\'s line, or a term only spoken of in another\'s, is no line for it', function () {
  ['thermal bridge: x', '**Thermal bridge**: x', 'sill: beside the thermal: see there', 'The word thermal, used loosely in a long sentence about many other things: x', 'Thermally: x', 'Thermal-bridge: x'].forEach(function (line) {
    assert.deepEqual(addedTo('[= thermal]', '## Glossary\n\n' + line), ['**thermal**: '], line);
  });
  assert.deepEqual(addedTo('[= jamb]', '## Glossary\n\n```\njamb: x\n```\n\n---'), ['**jamb**: '], 'code is no line');
});

test('a term with no definition is found until one is written', function () {
  function missing(md) { return Glossary.undefinedIn(doc(md)).map(function (u) { return u.words; }); }
  var d = doc('A [= thermal bridge], a [= CO~2~ budget] and a [= sill]');
  pressed(d);
  assert.deepEqual(Glossary.undefinedIn(d).map(function (u) { return [u.blockId === d.blocks[2].id, u.words]; }), [[true, 'CO2 budget'], [false, 'sill'], [false, 'thermal bridge']]);
  d.blocks[2].variants[0] += 'what is left.';
  assert.deepEqual(missing(Core.serializeWorkingMarkdown(d)), ['sill', 'thermal bridge'], 'and after a save and a reopen');
  assert.deepEqual(missing('x\n\n## Glossary\n\n**sill**:'), ['sill'], 'the mark in the text taken off since');
  assert.deepEqual(missing('[= sill]\n\n## Glossary\n\n**sill**: [? ask Ann] {~~a ledge~~}'), ['sill'], 'a note or ghosted words are no definition');
  assert.deepEqual(missing('[= sill]\n\n## Glossary\n\n| Term | Meaning |\n| --- | --- |\n| Sill |  |\n| jamb | x |'), ['Sill']);
  assert.deepEqual(missing('[= sill]\n\n## Glossary\n\n**sill**:\n\nA closing line.'), ['sill']);
});

test('a definition under its term counts, a line set aside isn\'t asked about, and nor is anything outside the section', function () {
  function missing(md) { return Glossary.undefinedIn(doc(md)).map(function (u) { return u.words; }); }
  assert.deepEqual(missing('[= sill] [= jamb]\n\n## Glossary\n\n### Jamb\n\nA side.\n\n### Sill'), ['Sill']);
  assert.deepEqual(missing('[= sill] [= jamb]\n\n## Glossary\n\nJamb\n\nA side.\n\nSill\n\n## After\n\nx'), ['Sill']);
  assert.deepEqual(missing('[= sill] [= jamb]\n\n## Glossary\n\nJamb\n\nSill: a ledge'), ['Jamb']);
  assert.deepEqual(missing('[= sill]\n\n## Glossary\n\nThe terms used here:\n\n:::ghost\n**sill**:\n:::'), []);
  assert.deepEqual(missing('**sill**:\n\n[= sill]'), []);
});

test('the check before an export names each term with no definition', function () {
  var d = doc('A [= sill] of a [= jamb].\n\n## Glossary\n\n**jamb**:\n\n**sill**: a ledge');
  var clean = Core.resolveCleanBlocks(d).map(function (b) { return { id: b.id, text: b.text }; });
  var items = Preflight.find({ blocks: d.blocks, clean: clean, undefinedTerms: Glossary.undefinedIn(d) });
  assert.deepEqual(items.map(function (i) { return Preflight.describe(i, Preflight.numbered(d.blocks)); }), ['¶ 2: “jamb” has no definition yet']);
  assert.equal(Preflight.summary(items), '1 thing is still open in this draft.');
});

test('the section leaves as ordinary text in every export, bold terms with their definitions', function () {
  var d = doc('A [= CO~2~ budget] at the [= sill].');
  pressed(d);
  d.blocks[2].variants[0] += 'what may still be burnt.';
  d.blocks[3].variants[0] += 'a ledge.';
  assert.equal(Core.serializeWorkingMarkdown(d), 'A [= CO~2~ budget] at the [= sill].\n\n## Glossary\n\n**CO~2~ budget**: what may still be burnt.\n\n**sill**: a ledge.\n');
  assert.equal(Core.serializeCleanMarkdown(d), 'A CO~2~ budget at the sill.\n\n## Glossary\n\n**CO~2~ budget**: what may still be burnt.\n\n**sill**: a ledge.\n');
  var tex = Latex.exportLatex(d, {});
  assert.match(tex, /section\*\{Glossary\}/);
  assert.match(tex, /\\textbf\{sill\}: a ledge\./);
  var html = Notes.plainHtml(d, Core, Publish.renderHtmlRuns);
  assert.match(html, /<h2[^>]*>Glossary<\/h2>/);
  assert.match(html, /<strong>sill<\/strong>: a ledge\./);
  assert.match(html, /CO<sub>2<\/sub>/);
});

test('what the press did, in words', function () {
  assert.equal(Glossary.said({ added: 1, leftOut: 0, isNew: true }), 'Glossary added at the end, with 1 term to define');
  assert.equal(Glossary.said({ added: 3, leftOut: 0, isNew: true }), 'Glossary added at the end, with 3 terms to define');
  assert.equal(Glossary.said({ added: 1, leftOut: 0, isNew: false }), '1 term added to your Glossary, to define');
  assert.equal(Glossary.said({ added: 2, leftOut: 1, isNew: false }), '2 terms added to your Glossary, to define. 1 term that doesn’t show in the text was left out');
  assert.equal(Glossary.said({ added: 0, leftOut: 0, isNew: false }), 'Nothing added: every term is in your Glossary already');
  assert.equal(Glossary.said({ added: 0, leftOut: 2, isNew: false }), 'Nothing added: 2 terms that don’t show in the text were left out');
});

test('the terms it reads carry their Markdown', function () {
  assert.deepEqual(OpenNotes.terms(doc('[= CO~2~ budget]')).map(function (t) { return [t.words, t.md]; }), [['CO2 budget', 'CO~2~ budget']]);
});
