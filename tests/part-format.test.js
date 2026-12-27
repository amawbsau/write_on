'use strict';

// Formats on part of a line's links, struck words and new thoughts (src/part-format.js), and what puts
// their halves together again (Core.joinMarkdownSegments, serializeInlineTokens).
var test = require('node:test');
var assert = require('node:assert/strict');
var Part = require('../src/part-format.js');
var Core = require('../src/core.js');
var Links = require('../src/links.js');
var Notes = require('../src/notes.js');
var Alternatives = require('../src/alternatives.js');

var U = 'https://e.com/';
var LINK = { id: 1, href: U, bold: false, italic: false };
var THOUGHT = { id: 2 };

/** A leaf of words, or of `own.md`; a * before the words chooses it. */
function leaf(words, own) {
  var chosen = words[0] === '*';
  return Object.assign({ kind: '', text: chosen ? words.slice(1) : words, chosen: chosen, bold: false, italic: false, struck: false, link: null, thought: null, code: null }, own);
}

/** A leaf kept whole. */
function whole(kind, md, chosen, own) { return Object.assign(leaf(''), { kind: kind, md: md, text: undefined, chosen: Boolean(chosen) }, own); }

function on(format, leaves) { return Part.write(Part.put(leaves, format, !Part.holds(leaves, format))); }

test('a choice reaches a link, struck words or a new thought only by words of theirs', function () {
  assert.equal(Part.reaches([leaf('*go'), leaf(' link', { link: LINK })]), false);
  assert.equal(Part.reaches([leaf('*go'), leaf('* ', { link: LINK }), leaf('link', { link: LINK })]), false);
  assert.equal(Part.reaches([leaf('*long', { link: LINK })]), true);
  assert.equal(Part.reaches([leaf('*long', { struck: true })]), true);
  assert.equal(Part.reaches([leaf('*long', { thought: THOUGHT })]), true);
  assert.equal(Part.reaches([whole('token', '{a || b}', true, { thought: THOUGHT })]), false);
});

test('a format on part of a link goes inside it, on all of it round it, and off again', function () {
  var long = leaf('*long', { link: LINK });
  var rest = leaf(' link', { link: LINK });
  assert.equal(on('bold', [leaf('go '), long, rest]), 'go [**long** link](' + U + ')');
  assert.equal(on('italic', [leaf('*go '), leaf('*long link', { link: LINK })]), '*go [long link](' + U + ')*');
  assert.equal(on('bold', [leaf('*long', { link: LINK, bold: true }), rest]), '[long link](' + U + ')');
  // A link not chosen keeps its bold where it was.
  var other = { id: 3, href: U, bold: true };
  assert.equal(on('bold', [long, leaf(' and '), leaf('b', { link: LINK, bold: true }), leaf(' '), leaf('c', { link: other, bold: true })]),
    '**[long](' + U + ')** and [**b**](' + U + ') **[c](' + U + ')**');
  // Code and equations alone take a format; beside words, only the words say whether it is on.
  assert.equal(on('bold', [leaf('*x y', { kind: 'code', code: { id: 4 }, link: LINK })]), '**[`x y`](' + U + ')**');
  assert.equal(on('bold', [leaf('*a ', { link: LINK, bold: true }), whole('atom', '$x$', true, { link: LINK })]), '[a $x$](' + U + ')');
});

test('struck on part of a link cuts it in two, each part with the address, and off joins them', function () {
  assert.equal(on('struck', [leaf('*long', { link: LINK }), leaf(' link', { link: LINK })]), '~~[long](' + U + ')~~[ link](' + U + ')');
  var half = { id: 5, href: U };
  assert.equal(on('struck', [leaf('*long', { link: LINK, struck: true }), leaf(' link', { link: half }), leaf(' now', { link: half })]), '[long link now](' + U + ')');
  assert.equal(on('struck', [leaf('*struck', { struck: true }), leaf(' words', { struck: true })]), 'struck ~~words~~');
  // A ~ can't be struck: nor can a link whose address has one.
  assert.equal(on('struck', [leaf('*a~b')]), 'a~b');
  assert.equal(on('struck', [leaf('*a', { link: { id: 6, href: 'https://e.com/~b' } })]), '[a](https://e.com/~b)');
});

test('marks stop at takes, ghosts, notes and line breaks, and stay inside a new thought', function () {
  var take = whole('token', '{a || >b}', true);
  assert.equal(on('bold', [leaf('*go '), take, leaf('* on')]), '**go** {a || >b} **on**');
  assert.equal(on('struck', [leaf('*go'), whole('break', '\\\n', true), leaf('*on')]), '~~go~~\\\n~~on~~');
  assert.equal(on('bold', [leaf('new ', { thought: THOUGHT }), leaf('*thought', { thought: THOUGHT }), leaf('* on')]), '[new **thought**]{.newthought} **on**');
  assert.equal(on('bold', [leaf('*a ', { thought: THOUGHT }), leaf('b', { thought: { id: 7 } })]), '[**a** b]{.newthought}');
  assert.equal(on('bold', [leaf('**', { kind: 'mark', text: '*' }), leaf('* b')]), '**\\* b**');
});

test('marks that would run together are written apart', function () {
  // Bold up to a full stop inside a word has no Markdown: each run keeps its own marks, and so its own ~~.
  assert.equal(on('bold', [leaf('e', { struck: true }), leaf('*.g.', { struck: true })]), '~~e~~~~**.g.**~~');
  assert.equal(on('italic', [leaf('e'), leaf('*.g. ', {}), leaf(' ')]), 'e*.g.*  ');
});

test('a word that touches a link keeps the link’s bold inside it', function () {
  assert.equal(on('bold', [leaf('*long', { link: LINK }), leaf('er')]), '[**long**](' + U + ')er');
  assert.equal(on('bold', [leaf('*long', { link: LINK, struck: true }), leaf('er', { struck: true })]), '~~[**long**](' + U + ')er~~');
});

test('a new link goes on the words that can be one', function () {
  var new1 = 'https://new.example/';
  assert.equal(Part.write(Part.linked([leaf('*long', { link: LINK }), leaf(' link', { link: LINK })], new1)), '[long](' + new1 + ')[ link](' + U + ')');
  assert.equal(Part.write(Part.linked([leaf('*see '), whole('atom', '[@smith]', true), whole('atom', '$x$', true)], new1)), '[see ](' + new1 + ')[@smith][$x$](' + new1 + ')');
});

test('halves of a link, of struck words and of a new thought that touch again are one', function () {
  function both(a, b, want) { assert.equal(Core.joinMarkdownSegments(a, b), want); }
  both('go [long](' + U + ')', '[ link](' + U + ') on', 'go [long link](' + U + ') on');
  both('**[long](' + U + ')**', '**[ link](' + U + ')**', '**[long link](' + U + ')**');
  both('~~*[long](' + U + ')*~~', '~~*[ link](' + U + ')*~~', '~~*[long link](' + U + ')*~~');
  both('[**a**](' + U + ')', '[**b** c](' + U + ')', '[**ab** c](' + U + ')');
  both('~~*a*~~', '~~*b* c~~', '~~*ab* c~~');
  both('**[a ](' + U + ')**', '**[***b***](' + U + ')**', '**[a ***b***](' + U + ')**');
  // Left apart: other addresses, other marks, or marks that would run into the words.
  [['[a](' + U + ')', '[b](https://other.com/)'], ['**[a](' + U + ')**', '[b](' + U + ')'], ['[a](' + U + ')', '[@smith]'], ['f(x)', '[b](' + U + ')'],
    ['[***a***](' + U + ')', '[*b*](' + U + ')'], ['~~***a***~~', '~~*b*~~']].forEach(function (pair) { both(pair[0], pair[1], pair[0] + pair[1]); });

  function read(md) { return Core.serializeInlineTokens(Core.parseInlineTokens(md)); }
  assert.equal(read('[new]{.newthought}[ thought]{.newthought} on'), '[new thought]{.newthought} on');
  assert.equal(read('[***a***]{.newthought}[*b*]{.newthought}'), '[***a***]{.newthought}[*b*]{.newthought}');
  assert.equal(read('[*a* **link **]{.newthought}[**late**]{.newthought}'), '[*a* **link late**]{.newthought}'); // apart, its ** show
  assert.equal(read('[a]{.newthought}^[b]'), '[a]{.newthought}^[b]');
  // Words gone from the middle of a link leave one space.
  assert.equal(Core.closeGap('[long ](' + U + ')', '[ link](' + U + ')'), '[long link](' + U + ')');
  assert.equal(Core.closeGap('the ', '[ link](' + U + ') on'), 'the [link](' + U + ') on');
  assert.equal(Core.closeGap('', '**[ link](' + U + ')** on'), '**[link](' + U + ')** on');
  assert.equal(Core.closeGap('~~long ~~', '~~ words~~'), '~~long words~~');
  assert.equal(Core.closeGap('[A ]{.newthought}', '[ thought]{.newthought}'), '[A thought]{.newthought}');
  assert.equal(Core.closeGap('to do ', '[ ] later'), 'to do [ ] later');
});

test('the words of a link, and of a new thought, wherever only words go', function () {
  assert.equal(Links.wholeHref('**[long](' + U + ')**'), U);
  ['go [long](' + U + ')', '[a](' + U + ')[b](' + U + ')', 'long', null].forEach(function (md) { assert.equal(Links.wholeHref(md), ''); });
  assert.equal(Notes.withoutThoughts('a [b *c*]{.newthought} ^[d] [e]{.marginnote}'), 'a b *c* ^[d] [e]{.marginnote}');
  assert.equal(Alternatives.keepLabel('[long](' + U + ')'), 'Keep “long”');
  assert.equal(Alternatives.keepLabel('[New]{.newthought} day'), 'Keep “New day”');
  assert.equal(Core.resolveInlineClean('{[new]{.newthought} || a}'), 'new');
  assert.equal(Core.resolveInlineClean('{[new]{.newthought} || a}', { keepNotes: true }), '[new]{.newthought}');
});
