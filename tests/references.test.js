'use strict';

// What a citation shows and the reference list (ADR 0055): one plain author-date style, after APA's.
var test = require('node:test');
var assert = require('node:assert');
var References = require('../src/references.js');
var Citations = require('../src/citations.js');

var BIB = [
  '@article{smith2020, author = {Smith, Jane A. and Jones, Bob}, title = {The Big Question}, journal = {Journal of Things}, year = 2020, volume = 12, number = 3, pages = {45--67}, doi = {10.1000/xyz}}',
  '@book{doe2019, author = {John Doe}, title = {A *Starred* Book}, publisher = {Press \\& Co}, year = {2019}, address = {London}}',
  '@incollection{lee2018, author = {Lee, Ann and Kim, Bo and Park, Cy}, title = {A Chapter}, booktitle = {The Collection}, editor = {Roe, Ed and Poe, Al}, pages = {1--20}, publisher = {House}, year = 2018}',
  '@inproceedings{ng2021, author = {Ng, Di}, title = {A Talk}, booktitle = {Proceedings of Things}, year = 2021}',
  '@techreport{who2022, author = {{World Health Organization}}, title = {A Report}, institution = {WHO}, number = {17}, year = 2022, url = {https://who.example/r_17}}',
  '@phdthesis{ray2017, author = {Ray, Eve}, title = {A Thesis}, school = {Uni of X}, year = 2017}',
  '@mastersthesis{may2016, author = {May, Flo}, title = {Shorter}, school = {Uni of Y}, year = 2016}',
  '@online{web2023, title = {A Web Page With a Long Name Indeed}, url = {https://a.example/page}, date = {2023-04-01}}',
  '@misc{anon, author = {Old, Al and others}, title = {Undated}, howpublished = {Pamphlet}}',
  '@article{smith2020b, author = {Smith, Jane A. and Jones, Bob}, title = {Another Question}, journal = {Journal of Things}, year = 2020}',
  '@book{eds2015, editor = {Fox, Gil}, title = {Edited Volume}, publisher = {House}, year = 2015}',
  '@book{bad one, title = {Unreadable}}'
].join('\n\n');

var index = References.index(BIB);

function cite(raw) {
  return Citations.split(raw, index.has).filter(function (s) { return s.kind === 'cite'; })[0];
}

function shown(raw) {
  return References.inText(cite(raw), index);
}

test('the index holds the readable entries by key, and says what it could not read', function () {
  assert.strictEqual(index.entries.length, 11);
  assert.strictEqual(index.has('doe2019'), true);
  assert.strictEqual(index.has('nobody'), false);
  assert.strictEqual(index.has('constructor'), false);
  assert.strictEqual(index.unread.length, 1);
  assert.strictEqual(References.index(BIB), index, 'the same text is read once');
  assert.deepStrictEqual(References.index('').entries, []);
  assert.strictEqual(References.of({ meta: { references: BIB } }), index);
  assert.deepStrictEqual(References.of(null).entries, []);
  assert.deepStrictEqual(References.of({ meta: { references: 7 } }).entries, []);
});

test('a citation shows as (Author, year)', function () {
  assert.strictEqual(shown('[@doe2019]'), '(Doe, 2019)');
  assert.strictEqual(shown('[@doe2019, p. 12]'), '(Doe, 2019, p. 12)');
  assert.strictEqual(shown('[see @doe2019; @ng2021]'), '(see Doe, 2019; Ng, 2021)');
  assert.strictEqual(shown('[-@doe2019]'), '(2019)');
  assert.strictEqual(shown('[@lee2018]'), '(Lee et al., 2018)');
  assert.strictEqual(shown('[@who2022]'), '(World Health Organization, 2022)');
  assert.strictEqual(shown('[@eds2015]'), '(Fox, 2015)');
  assert.strictEqual(shown('[@anon]'), '(Old et al., n.d.)');
  assert.strictEqual(shown('[@web2023]'), '(A Web Page With a Long Name\u2026, 2023)');
});

test('two works by the same authors in the same year are told apart by a letter', function () {
  assert.strictEqual(shown('[@smith2020b]'), '(Smith & Jones, 2020a)');
  assert.strictEqual(shown('[@smith2020]'), '(Smith & Jones, 2020b)');
});

test('@key in running text names the author, the year in brackets', function () {
  assert.strictEqual(shown('@doe2019'), 'Doe (2019)');
  assert.strictEqual(shown('@smith2020 [p. 3]'), 'Smith and Jones (2020b, p. 3)');
  assert.strictEqual(shown('@lee2018'), 'Lee et al. (2018)');
});

test('a key with no reference is shown as its key and marked', function () {
  assert.strictEqual(shown('[@nobody, p. 2]'), '(nobody?, p. 2)');
  var parts = References.parts(cite('[see @nobody; @doe2019]'), index);
  assert.deepStrictEqual(parts.items.map(function (p) { return p.missing; }), [true, false]);
  assert.strictEqual(parts.open + parts.items.map(function (p) { return p.text; }).join(parts.sep) + parts.close, '(see nobody?; Doe, 2019)');
});

test('in prose, for the counts and the Lab: a bracketed citation is nothing, one in running text is its author', function () {
  assert.strictEqual(References.prose(cite('[@doe2019, p. 12]'), index), '');
  assert.strictEqual(References.prose(cite('@smith2020 [p. 3]'), index), 'Smith and Jones');
});

test('a reference, by kind of entry', function () {
  function ref(key) { return References.entryText(index.entry(key)); }
  assert.strictEqual(ref('smith2020'), 'Smith, J. A., & Jones, B. (2020b). The Big Question. *Journal of Things*, 12(3), 45\u201367. <https://doi.org/10.1000/xyz>');
  assert.strictEqual(ref('doe2019'), 'Doe, J. (2019). *A \\*Starred\\* Book*. Press & Co.');
  assert.strictEqual(ref('lee2018'), 'Lee, A., Kim, B., & Park, C. (2018). A Chapter. In E. Roe & A. Poe (Eds.), *The Collection* (pp. 1\u201320). House.');
  assert.strictEqual(ref('ng2021'), 'Ng, D. (2021). A Talk. In *Proceedings of Things*.');
  assert.strictEqual(ref('who2022'), 'World Health Organization. (2022). *A Report* (No. 17). WHO. <https://who.example/r_17>');
  assert.strictEqual(ref('ray2017'), 'Ray, E. (2017). *A Thesis* \\[Doctoral thesis, Uni of X\\].');
  assert.strictEqual(ref('may2016'), 'May, F. (2016). *Shorter* \\[Master\u2019s thesis, Uni of Y\\].');
  assert.strictEqual(ref('web2023'), '*A Web Page With a Long Name Indeed*. (2023). <https://a.example/page>');
  assert.strictEqual(ref('anon'), 'Old, A., et al. (n.d.). *Undated*. Pamphlet.');
  assert.strictEqual(ref('eds2015'), 'Fox, G. (Ed.). (2015). *Edited Volume*. House.');
});

test('odd entries still give a reference', function () {
  var odd = References.index([
    '@article{a, author = {Jean-Paul Sartre}, title = {Is it so?}, year = 1950, volume = 2}',
    '@unknownkind{b, title = {Something}, organization = {Org}, year = {c. 1900}}',
    '@book{c, author = {Solo}}',
    '@incollection{d, author = {Em, Em}, title = {Part}, booktitle = {Whole}, editor = {One, Ed}, year = 2001, pages = {7}}',
    '@thesis{e, author = {Tee, Tee}, title = {T}, type = {Habilitation}, institution = {Uni}, year = 2000}',
    '@report{f, title = {R}, type = {Working paper}, year = 2010}'
  ].join('\n'));
  function ref(key) { return References.entryText(odd.entry(key)); }
  assert.strictEqual(ref('a'), 'Sartre, J.-P. (1950). Is it so? 2.');
  assert.strictEqual(ref('b'), '*Something*. (1900). Org.');
  assert.strictEqual(ref('c'), 'Solo. (n.d.).');
  assert.strictEqual(ref('d'), 'Em, E. (2001). Part. In E. One (Ed.), *Whole* (p. 7).');
  assert.strictEqual(ref('e'), 'Tee, T. (2000). *T* \\[Habilitation, Uni\\].');
  assert.strictEqual(ref('f'), '*R* (Working paper). (2010).');
  assert.strictEqual(References.inText(Citations.split('[@c]')[0], odd), '(Solo, n.d.)');
  assert.strictEqual(References.inText(Citations.split('[@f]')[0], odd), '(R, 2010)');
});

test('the reference list: a heading and the cited works once each, by author then year', function () {
  var blocks = References.listBlocks(['smith2020', 'doe2019', 'nobody', 'smith2020', 'smith2020b'], index);
  assert.deepStrictEqual(blocks.map(function (b) { return b.type; }), ['h2', 'p', 'p', 'p']);
  assert.strictEqual(blocks[0].text, 'References');
  assert.match(blocks[1].text, /^Doe, J\./);
  assert.match(blocks[2].text, /\(2020a\)\. Another Question/);
  assert.match(blocks[3].text, /\(2020b\)\. The Big Question/);
  assert.deepStrictEqual(References.listBlocks(['nobody'], index), []);
  assert.deepStrictEqual(References.listBlocks([], index), []);
});

test('which cited keys have a reference and which have none', function () {
  assert.deepStrictEqual(References.sort(['x', 'doe2019', 'x', 'y', 'doe2019'], index), { found: ['doe2019'], missing: ['x', 'y'] });
});

test('search by author, year, title or key, every word wanted', function () {
  function keys(q) { return References.search(index, q).map(function (e) { return e.key; }); }
  assert.deepStrictEqual(keys('smith'), ['smith2020b', 'smith2020']);
  assert.deepStrictEqual(keys('JONES big'), ['smith2020']);
  assert.deepStrictEqual(keys('2019'), ['doe2019']);
  assert.deepStrictEqual(keys('chapter'), ['lee2018']);
  assert.deepStrictEqual(keys('zzz'), []);
  assert.strictEqual(keys('').length, 11);
  assert.strictEqual(keys('  ')[0], 'web2023');
});

test('a line for a search result or a popover: who, when and what', function () {
  assert.strictEqual(References.summary(index.entry('doe2019')), 'Doe (2019). A *Starred* Book');
  assert.strictEqual(References.summary(index.entry('smith2020')), 'Smith & Jones (2020b). The Big Question');
});

test('what the status line says', function () {
  assert.strictEqual(References.status({ entries: 0, unread: 0, missing: [] }), 'No references yet.');
  assert.strictEqual(References.status({ entries: 1, unread: 0, missing: [] }), '1 reference.');
  assert.strictEqual(References.status({ entries: 12, unread: 1, missing: ['a'] }),
    '12 references. 1 entry could not be read and is kept as it is. 1 citation has no reference: a.');
  assert.strictEqual(References.status({ entries: 2, unread: 2, missing: ['a', 'b'] }),
    '2 references. 2 entries could not be read and are kept as they are. 2 citations have no reference: a, b.');
});

test('LaTeX: a bibliography written into the .tex, with natbib\'s labels', function () {
  var items = References.bibitems(['lee2018', 'doe2019', 'nobody'], index);
  assert.deepStrictEqual(items.map(function (i) { return i.key; }), ['doe2019', 'lee2018']);
  assert.strictEqual(items[0].label, 'Doe(2019)');
  assert.strictEqual(items[1].label, 'Lee et al.(2018)');
  assert.match(items[1].text, /^Lee, A\., Kim, B\., & Park, C\. \(2018\)/);
});

test('the section of a .md that holds the BibTeX, written and read back', function () {
  var section = References.section('@book{a, title = {T}}\n');
  assert.strictEqual(section, '<!-- references -->\n\n```bibtex\n@book{a, title = {T}}\n```');
  assert.strictEqual(References.fromSection('\n\n```bibtex\n@book{a, title = {T}}\n```\n'), '@book{a, title = {T}}');
  assert.strictEqual(References.fromSection('@book{a}\nplain, no fence'), '@book{a}\nplain, no fence');
  assert.strictEqual(References.fromSection(References.section('a ``` b\n````\nc').split('-->')[1]), 'a ``` b\n````\nc');
  assert.strictEqual(References.section('  \n'), '');
  assert.strictEqual(References.fromSection(''), '');
});
