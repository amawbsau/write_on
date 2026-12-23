'use strict';

// A draft's references as BibTeX (ADR 0055): the common entries and fields read, what can't be read kept and said.
var test = require('node:test');
var assert = require('node:assert');
var Bibtex = require('../src/bibtex.js');

var SAMPLE = [
  '% a comment line',
  '@article{smith2020,',
  '  author = {Smith, Jane A. and Jones, Bob},',
  '  title = {The {B}ig Question},',
  '  journal = "Journal of Things",',
  '  year = 2020,',
  '  volume = {12},',
  '  number = {3},',
  '  pages = {45--67},',
  '  doi = {10.1000/xyz}',
  '}',
  '',
  '@book{doe2019,',
  '  author = {John Doe},',
  '  title = {A Book},',
  '  publisher = {Press \\& Co},',
  '  year = {2019}',
  '}'
].join('\n');

test('entries are read with their type, key and fields', function () {
  var read = Bibtex.parse(SAMPLE);
  assert.strictEqual(read.entries.length, 2);
  assert.deepStrictEqual(read.unread, []);
  var a = read.entries[0];
  assert.strictEqual(a.type, 'article');
  assert.strictEqual(a.key, 'smith2020');
  assert.strictEqual(a.fields.title, 'The Big Question');
  assert.strictEqual(a.fields.journal, 'Journal of Things');
  assert.strictEqual(a.fields.year, '2020');
  assert.strictEqual(a.fields.pages, '45\u201367');
  assert.deepStrictEqual(a.authors, [{ family: 'Smith', given: 'Jane A.' }, { family: 'Jones', given: 'Bob' }]);
  assert.strictEqual(read.entries[1].fields.publisher, 'Press & Co');
  assert.deepStrictEqual(read.entries[1].authors, [{ family: 'Doe', given: 'John' }]);
});

test('the common entry types are all read, their names in any case', function () {
  var types = ['article', 'book', 'incollection', 'inproceedings', 'techreport', 'report', 'phdthesis', 'mastersthesis', 'thesis', 'misc', 'online'];
  var text = types.map(function (t, i) { return '@' + t.toUpperCase() + '{k' + i + ', Title = {T' + i + '}}'; }).join('\n');
  var read = Bibtex.parse(text);
  assert.deepStrictEqual(read.entries.map(function (e) { return e.type; }), types);
  assert.strictEqual(read.entries[3].fields.title, 'T3');
});

test('names: first last, last-first, particles, organisations and "and others"', function () {
  function names(value) { return Bibtex.parse('@misc{k, author = {' + value + '}}').entries[0].authors; }
  assert.deepStrictEqual(names('Ludwig van Beethoven'), [{ family: 'van Beethoven', given: 'Ludwig' }]);
  assert.deepStrictEqual(names('de la Fontaine, Jean'), [{ family: 'de la Fontaine', given: 'Jean' }]);
  assert.deepStrictEqual(names('{World Health Organization}'), [{ family: 'World Health Organization', given: '' }]);
  assert.deepStrictEqual(names('King, Jr, Martin Luther'), [{ family: 'King', given: 'Martin Luther' }]);
  assert.deepStrictEqual(names('Plato'), [{ family: 'Plato', given: '' }]);
  assert.deepStrictEqual(names('Ann Lee and others'), [{ family: 'Lee', given: 'Ann' }, { others: true }]);
  assert.deepStrictEqual(names('Barnes and {Barnes and Noble}'), [{ family: 'Barnes', given: '' }, { family: 'Barnes and Noble', given: '' }]);
  assert.deepStrictEqual(names(''), []);
});

test('editors are read as authors are', function () {
  var e = Bibtex.parse('@book{k, editor = {Roe, Ann and Poe, Ed}, title = {T}}').entries[0];
  assert.deepStrictEqual(e.editors, [{ family: 'Roe', given: 'Ann' }, { family: 'Poe', given: 'Ed' }]);
  assert.deepStrictEqual(e.authors, []);
});

test('LaTeX in a field is read as the words it sets', function () {
  function title(value) { return Bibtex.parse('@misc{k, title = {' + value + '}}').entries[0].fields.title; }
  assert.strictEqual(title('Schr{\\"o}dinger and Caf\\\'e'), 'Schr\u00f6dinger and Caf\u00e9');
  assert.strictEqual(title('{\\c{c}}a et l\\`a, \\v{S}koda, \\~n, \\^o, na\\"{\\i}ve'), '\u00e7a et l\u00e0, \u0160koda, \u00f1, \u00f4, na\u00efve');
  assert.strictEqual(title('Stra\\ss{}e, \\o re, \\AA ngstr\\"om, \\L\\\'od\\\'z, \\ae on'), 'Stra\u00dfe, \u00f8re, \u00c5ngstr\u00f6m, \u0141\u00f3d\u017a, \u00e6on');
  assert.strictEqual(title('\\emph{On} \\textbf{Things}: 50\\% of \\$5 \\#1 a\\_b'), 'On Things: 50% of $5 #1 a_b');
  assert.strictEqual(title('Tom~Jones --- a   life,\n 1900--1950'), 'Tom Jones \u2014 a life, 1900\u20131950');
  assert.strictEqual(title('The \\LaTeX\\ Book'), 'The LaTeX Book');
});

test('quoted values, bare numbers, month names and @string are read', function () {
  var text = '@string{jot = "Journal of " # {Things}}\n@article(k, journal = jot, month = mar, year = 1999, note = "a {quoted} word", title = "A" # " " # "B")';
  var e = Bibtex.parse(text).entries[0];
  assert.strictEqual(e.fields.journal, 'Journal of Things');
  assert.strictEqual(e.fields.month, 'March');
  assert.strictEqual(e.fields.year, '1999');
  assert.strictEqual(e.fields.title, 'A B');
  assert.strictEqual(e.fields.note, 'a quoted word');
});

test('@comment and @preamble are passed over, and words between entries', function () {
  var read = Bibtex.parse('Exported from a library.\n@comment{ignore me}\n@preamble{"\\newcommand{\\x}{y}"}\n@misc{k, title={T}}\ntrailing words');
  assert.deepStrictEqual(read.entries.map(function (e) { return e.key; }), ['k']);
  assert.deepStrictEqual(read.unread, []);
});

test('an entry that cannot be read is kept as it was and said, and the entries after it are still read', function () {
  var text = [
    '@article{good1, title = {One}}',
    '@article{bad one, title = {No}}',
    '@book{broken, title = {Never closed',
    '@misc{good2, title = {Two}}',
    '@misc{nofield, title}',
    '@misc{, title = {No key}}',
    '@misc{good1, title = {Again}}',
    '@misc{open, title = "never closed}',
    '@book oops'
  ].join('\n');
  var read = Bibtex.parse(text);
  assert.deepStrictEqual(read.entries.map(function (e) { return e.key; }), ['good1', 'good2']);
  assert.deepStrictEqual(read.unread.map(function (u) { return u.reason; }), [
    'its key has a space in it', 'it is never closed', 'a field has no value', 'it has no key', 'its key is used by an earlier entry',
    'a field has no value', 'it is never closed'
  ]);
  assert.strictEqual(read.unread[0].raw, '@article{bad one, title = {No}}');
  assert.strictEqual(read.unread[1].raw, '@book{broken, title = {Never closed');
  assert.strictEqual(read.unread[1].line, 3);
  assert.strictEqual(read.unread[4].line, 7);
});

test('nothing, and text with no entries, read as no entries', function () {
  assert.deepStrictEqual(Bibtex.parse(''), { entries: [], unread: [] });
  assert.deepStrictEqual(Bibtex.parse(null), { entries: [], unread: [] });
  assert.deepStrictEqual(Bibtex.parse('just words, an email a@b.example').entries, []);
});

test('a field given twice keeps its first value; a trailing comma and CRLF are fine', function () {
  var e = Bibtex.parse('@misc{k,\r\n  title = {First},\r\n  title = {Second},\r\n}').entries[0];
  assert.strictEqual(e.fields.title, 'First');
});
