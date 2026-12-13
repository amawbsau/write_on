'use strict';

// Slice M1 (issue #21): links in the working .md, [words](https://…), read, written and made safe.
var test = require('node:test');
var assert = require('node:assert/strict');
var Links = require('../src/links.js');

test('a typed address becomes a link the browser can open', function () {
  assert.equal(Links.normalizeUrl('https://example.com/a?b=1#c'), 'https://example.com/a?b=1#c');
  assert.equal(Links.normalizeUrl('  http://example.com  '), 'http://example.com');
  assert.equal(Links.normalizeUrl('example.com/page'), 'https://example.com/page', 'a bare host gets https');
  assert.equal(Links.normalizeUrl('www.example.com'), 'https://www.example.com');
  assert.equal(Links.normalizeUrl('ana@example.com'), 'mailto:ana@example.com', 'an email address mails');
  assert.equal(Links.normalizeUrl('mailto:ana@example.com'), 'mailto:ana@example.com');
  assert.equal(Links.normalizeUrl('tel:+441234'), 'tel:+441234');
  assert.equal(Links.normalizeUrl('#notes'), '#notes', 'a place in the page stays as it is');
});

test('spaces and brackets in an address are escaped, so the Markdown stays one link', function () {
  assert.equal(Links.normalizeUrl('https://example.com/a b'), 'https://example.com/a%20b');
  assert.equal(Links.normalizeUrl('https://en.wikipedia.org/wiki/Fish_(food)'), 'https://en.wikipedia.org/wiki/Fish_%28food%29');
});

test('nothing, words that are not an address, and script addresses are refused', function () {
  assert.equal(Links.normalizeUrl(''), '');
  assert.equal(Links.normalizeUrl(null), '');
  assert.equal(Links.normalizeUrl('just some words'), '');
  assert.equal(Links.normalizeUrl('javascript:alert(1)'), '');
  assert.equal(Links.normalizeUrl(' JavaScript:alert(1)'), '');
  assert.equal(Links.normalizeUrl('data:text/html,hi'), '');
  assert.equal(Links.normalizeUrl('vbscript:x'), '');
});

test('only web, mail, phone and in-page addresses are ever put on a page', function () {
  assert.equal(Links.safeHref('https://example.com'), 'https://example.com');
  assert.equal(Links.safeHref('mailto:a@b.co'), 'mailto:a@b.co');
  assert.equal(Links.safeHref('#top'), '#top');
  assert.equal(Links.safeHref('javascript:alert(1)'), '');
  assert.equal(Links.safeHref('  java\nscript:alert(1)'), '');
  assert.equal(Links.safeHref('file:///etc/passwd'), '');
  assert.equal(Links.safeHref(undefined), '');
});

test('looksLikeUrl: a pasted address, not a sentence', function () {
  assert.equal(Links.looksLikeUrl('https://example.com/x'), true);
  assert.equal(Links.looksLikeUrl('  www.example.com\n'), true);
  assert.equal(Links.looksLikeUrl('see https://example.com'), false);
  assert.equal(Links.looksLikeUrl('example'), false);
  assert.equal(Links.looksLikeUrl(''), false);
});

test('a link is written as [words](address), its brackets escaped', function () {
  assert.equal(Links.markdown('the harbour', 'https://example.com'), '[the harbour](https://example.com)');
  assert.equal(Links.markdown('see [1]', 'https://example.com'), '[see \\[1\\]](https://example.com)');
  assert.equal(Links.markdown('', 'https://example.com'), '[https://example.com](https://example.com)', 'no words: the address shows');
});

test('find lists each link with where it starts and ends, its words and its address', function () {
  var raw = 'Go to [the harbour](https://example.com) and [the wall](https://w.example/x_y).';
  var found = Links.find(raw);
  assert.equal(found.length, 2);
  assert.deepEqual(found[0], { start: 6, end: 40, label: 'the harbour', href: 'https://example.com' });
  assert.equal(raw.slice(found[1].start, found[1].end), '[the wall](https://w.example/x_y)');
  assert.equal(found[1].label, 'the wall');
});

test('find skips images, code and escaped brackets, and reads escaped words', function () {
  assert.deepEqual(Links.find('![a cat](wo-img://x1)'), []);
  assert.deepEqual(Links.find('`[a](b)` in code'), []);
  assert.deepEqual(Links.find('\\[not](a link)'), []);
  assert.deepEqual(Links.find('[a] (b) apart'), []);
  assert.deepEqual(Links.find('[unclosed](https://x'), []);
  var esc = Links.find('[see \\[1\\]](https://example.com)');
  assert.equal(esc.length, 1);
  assert.equal(esc[0].label, 'see [1]');
});

test('split cuts text into words and links, in order', function () {
  assert.deepEqual(Links.split('a [b](https://c.example) d'), [
    { text: 'a ' },
    { text: 'b', href: 'https://c.example' },
    { text: ' d' }
  ]);
  assert.deepEqual(Links.split('no links here'), [{ text: 'no links here' }]);
  assert.deepEqual(Links.split(''), []);
});

test('replace and unlink change one link in the raw text', function () {
  var raw = 'A [b](https://one.example) and [c](https://two.example).';
  assert.equal(Links.replace(raw, 1, 'https://three.example'), 'A [b](https://one.example) and [c](https://three.example).');
  assert.equal(Links.unlink(raw, 0), 'A b and [c](https://two.example).');
  assert.equal(Links.replace(raw, 5, 'https://x.example'), raw, 'no such link: nothing changes');
  assert.equal(Links.unlink(raw, -1), raw);
});

test('pasteKind: an address over a selection links it, lines become paragraphs, else text', function () {
  assert.equal(Links.pasteKind('https://example.com', true), 'link');
  assert.equal(Links.pasteKind('https://example.com', false), 'text');
  assert.equal(Links.pasteKind('one\ntwo', false), 'blocks');
  assert.equal(Links.pasteKind('one\r\ntwo', true), 'blocks');
  assert.equal(Links.pasteKind('one line', true), 'text');
  assert.equal(Links.pasteKind('', true), 'none');
});

test('nth finds which link in the raw text is the kth on the page with those words and address', function () {
  var raw = '[a](https://x.example) [b](https://y.example) [a](https://x.example)';
  assert.equal(Links.nth(raw, 'a', 'https://x.example', 0), 0);
  assert.equal(Links.nth(raw, 'a', 'https://x.example', 1), 2);
  assert.equal(Links.nth(raw, 'b', 'https://y.example', 0), 1);
  assert.equal(Links.nth(raw, 'a', 'https://x.example', 2), -1);
  assert.equal(Links.nth(raw, 'c', 'https://x.example', 0), -1);
});

test('nothing given is nothing: empty text, no words, a broken or nested bracket', function () {
  assert.equal(Links.looksLikeUrl(null), false);
  assert.equal(Links.markdown(null, 'https://x.example'), '[https://x.example](https://x.example)');
  assert.deepEqual(Links.find(null), []);
  assert.deepEqual(Links.split(null), []);
  assert.equal(Links.replace(null, 0, 'https://x.example'), '');
  assert.equal(Links.pasteKind(null, true), 'none');
  assert.deepEqual(Links.find('[a\nb](https://x.example)'), [], 'a link stays on one line');
  assert.deepEqual(Links.find('[a [b](https://x.example)').map(function (l) { return l.label; }), ['b'], 'an unclosed [ before a link');
  assert.deepEqual(Links.find('[a](https://x.example'), [], 'no closing bracket on the address');
  assert.deepEqual(Links.find('[a](no address here)'), [], 'an address has no spaces');
  assert.deepEqual(Links.find('`unclosed [a](https://x.example)').length, 1, 'an unclosed backtick is just a backtick');
});
