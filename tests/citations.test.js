'use strict';

// Pandoc citations in a line of the working .md (ADR 0055): read, written back, and as LaTeX.
var test = require('node:test');
var assert = require('node:assert');
var Citations = require('../src/citations.js');
var InlineRuns = require('../src/inline-runs.js');

function known(keys) {
  return function (key) { return keys.indexOf(key) !== -1; };
}

function cites(text, keys) {
  return Citations.split(text, known(keys || [])).filter(function (s) { return s.kind === 'cite'; });
}

test('a bracketed citation is read with its key', function () {
  var segs = Citations.split('As shown [@smith2020].', known([]));
  assert.deepStrictEqual(segs.map(function (s) { return s.kind; }), ['text', 'cite', 'text']);
  assert.strictEqual(segs[0].value, 'As shown ');
  assert.strictEqual(segs[1].raw, '[@smith2020]');
  assert.strictEqual(segs[1].inText, false);
  assert.deepStrictEqual(segs[1].items, [{ key: 'smith2020', prefix: '', locator: '', noAuthor: false }]);
  assert.strictEqual(segs[2].value, '.');
});

test('a locator, a prefix, several keys and a left-out author are read as Pandoc reads them', function () {
  assert.deepStrictEqual(cites('[@smith2020, p. 12]')[0].items, [{ key: 'smith2020', prefix: '', locator: 'p. 12', noAuthor: false }]);
  assert.deepStrictEqual(cites('[see @a; @b]')[0].items, [
    { key: 'a', prefix: 'see', locator: '', noAuthor: false },
    { key: 'b', prefix: '', locator: '', noAuthor: false }
  ]);
  assert.deepStrictEqual(cites('[-@smith2020]')[0].items, [{ key: 'smith2020', prefix: '', locator: '', noAuthor: true }]);
  assert.deepStrictEqual(cites('[see @a, pp. 3-4; also -@b, ch. 2]')[0].items, [
    { key: 'a', prefix: 'see', locator: 'pp. 3-4', noAuthor: false },
    { key: 'b', prefix: 'also', locator: 'ch. 2', noAuthor: true }
  ]);
});

test('a key keeps its inner punctuation and leaves the sentence its own', function () {
  assert.strictEqual(cites('[@smith:2020-a]')[0].items[0].key, 'smith:2020-a');
  assert.strictEqual(cites('[@doe_2019.b]')[0].items[0].key, 'doe_2019.b');
  var inText = Citations.split('So says @smith2020.', known(['smith2020']));
  assert.strictEqual(inText[1].items[0].key, 'smith2020');
  assert.strictEqual(inText[2].value, '.');
});

test('@key in running text is a citation only when the draft has that reference', function () {
  var hit = cites('As @smith2020 says', ['smith2020']);
  assert.strictEqual(hit.length, 1);
  assert.strictEqual(hit[0].inText, true);
  assert.strictEqual(hit[0].raw, '@smith2020');
  assert.strictEqual(cites('Thanks @gwilym for this', ['smith2020']).length, 0);
  assert.strictEqual(cites('Thanks @gwilym for this').length, 0);
  assert.strictEqual(Citations.split('@smith2020 says', undefined).length, 1);
});

test('@key in running text takes a locator in brackets after it', function () {
  var hit = cites('As @smith2020 [p. 33] says', ['smith2020'])[0];
  assert.strictEqual(hit.raw, '@smith2020 [p. 33]');
  assert.strictEqual(hit.items[0].locator, 'p. 33');
  assert.strictEqual(cites('See @smith2020 [the site](https://a.example)', ['smith2020'])[0].raw, '@smith2020');
});

test('what only looks like a citation stays text', function () {
  var none = [
    'mail me@example.com now',
    'write to [me@example.com] today',
    'a note^[see @smith2020] here',
    '[words @smith2020]{.marginnote}',
    '[see @smith2020](https://a.example)',
    'an escaped \\[@smith2020] and \\@smith2020',
    '[@]', '[no key here]', '[@a and @b]', '[@a; none]', '[see *also* @a]', '[@a',
    'line one [@a\nline two]'
  ];
  none.forEach(function (text) {
    assert.deepStrictEqual(cites(text), [], text);
    assert.strictEqual(Citations.split(text, known([])).map(function (s) { return s.value; }).join(''), text);
  });
});

test('a note still holds the citations inside it', function () {
  assert.strictEqual(cites('a note^[see @smith2020 and [@b]] here', ['smith2020']).length, 2);
});

test('a citation is written back in Pandoc syntax', function () {
  ['[@smith2020]', '[@smith2020, p. 12]', '[see @a; @b]', '[-@smith2020]', '[see @a, pp. 3-4; also -@b, ch. 2]'].forEach(function (raw) {
    assert.strictEqual(Citations.write(cites(raw)[0]), raw);
  });
  assert.strictEqual(Citations.write(cites('@a [p. 3]', ['a'])[0]), '@a [p. 3]');
  assert.strictEqual(Citations.write(cites('@a', ['a'])[0]), '@a');
  assert.strictEqual(Citations.write(cites('[ see  @a ,p. 1 ]')[0]), '[see @a, p. 1]');
});

test('a new citation is made from a key and a locator, its odd characters taken out', function () {
  assert.strictEqual(Citations.write(Citations.make('smith2020', 'p. 12')), '[@smith2020, p. 12]');
  assert.strictEqual(Citations.write(Citations.make(' @smith 2020 ', ' p. [12]; @x ')), '[@smith2020, p. 12 x]');
  assert.strictEqual(Citations.make('', 'p. 1'), null);
  assert.strictEqual(Citations.cleanKey('@a b!c:d.'), 'abc:d');
});

test('replace rewrites each citation and leaves code, equations and links alone', function () {
  var opts = { known: known(['a']), atoms: InlineRuns.INLINE_ATOMS };
  var seen = [];
  var out = Citations.replace('Code `[@a]` and $x [@a]$ and [@a] and [w @a](https://x.example) and @a.', function (c) {
    seen.push(c.raw);
    return '<' + c.items[0].key + '>';
  }, opts);
  assert.strictEqual(out, 'Code `[@a]` and $x [@a]$ and <a> and [w @a](https://x.example) and <a>.');
  assert.deepStrictEqual(seen, ['[@a]', '@a']);
  assert.strictEqual(Citations.replace('no citations', function () { return 'x'; }, opts), 'no citations');
  assert.strictEqual(Citations.replace('plain [@a] words', function () { return '(A)'; }), 'plain (A) words');
});

test('a citation replaced by nothing takes the space before it', function () {
  var drop = function () { return ''; };
  assert.strictEqual(Citations.replace('As shown [@a]. Next [@b] one.', drop, {}), 'As shown. Next one.');
  assert.strictEqual(Citations.replace('[@a] Start', drop, {}), 'Start');
});

test('the keys cited in a line, in order', function () {
  assert.deepStrictEqual(Citations.keys('[@a; @b] then @c and @d', { known: known(['c']) }), ['a', 'b', 'c']);
});

test('LaTeX: natbib\'s commands, as fits each citation', function () {
  var esc = function (t) { return t.replace(/&/g, '\\&'); };
  function tex(raw, keys) { return Citations.latex(cites(raw, keys)[0], esc); }
  assert.strictEqual(tex('[@a]'), '\\citep{a}');
  assert.strictEqual(tex('[@a, p. 12]'), '\\citep[p. 12]{a}');
  assert.strictEqual(tex('[see @a]'), '\\citep[see][]{a}');
  assert.strictEqual(tex('[see @a, p. 1 & 2]'), '\\citep[see][p. 1 \\& 2]{a}');
  assert.strictEqual(tex('[-@a]'), '\\citeyearpar{a}');
  assert.strictEqual(tex('[-@a, p. 3]'), '\\citeyearpar[p. 3]{a}');
  assert.strictEqual(tex('[@a; @b]'), '\\citep{a,b}');
  assert.strictEqual(tex('[see @a, p. 1; -@b]'), '\\citetext{see \\citealp{a}, p. 1; \\citeyear{b}}');
  assert.strictEqual(tex('@a', ['a']), '\\citet{a}');
  assert.strictEqual(tex('@a [p. 3]', ['a']), '\\citet[p. 3]{a}');
});
