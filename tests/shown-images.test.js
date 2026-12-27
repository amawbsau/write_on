'use strict';

// Which pictures of a draft the page draws (ADR 0084): the data the draft itself holds, and nothing
// that would have to be asked for. Anything else is said in words, with its address.
var test = require('node:test');
var assert = require('node:assert/strict');

var Shown = require('../src/shown-images.js');
var Publish = require('../src/publishing.js');
var Core = require('../src/core.js');
var Notes = require('../src/notes.js');

var PNG = 'data:image/png;base64,iVBORw0KGgo=';
var ELSEWHERE = [
  'https://pictures.example/a.png', 'http://pictures.example/a.png', 'HTTPS://pictures.example/a.png', '//pictures.example/a.png',
  'file:///home/me/a.png', 'a.png', './a.png', '/a.png', 'C:\\a.png', '\\\\host\\share\\a.png', 'blob:https://pictures.example/1',
  'data:text/html,hello', 'data:,hello', 'data:application/pdf;base64,AAAA', 'data:image/', 'ftp://pictures.example/a.png', 'javascript:0'
];

test('a picture is drawn only from data of an image type', function () {
  [PNG, 'data:image/jpeg;base64,/9j/', 'data:image/svg+xml,%3Csvg/%3E', 'data:image/webp;base64,AA', 'DATA:IMAGE/PNG;base64,AA', ' ' + PNG + '\n'].forEach(function (address) {
    assert.equal(Shown.drawable(address), true, address);
    assert.deepEqual(Shown.of(address), { uri: address.trim(), words: '' });
  });
  ELSEWHERE.concat(['', null, undefined, {}, 7]).forEach(function (address) {
    assert.equal(Shown.drawable(address), false, String(address));
    assert.equal(Shown.of(address).uri, '', String(address));
  });
});

test('one that is not drawn says where it is, with its address', function () {
  assert.equal(Shown.of('https://pictures.example/a.png').words, 'Picture on the web, not loaded here: https://pictures.example/a.png');
  assert.equal(Shown.of('//pictures.example/a.png').words, 'Picture on the web, not loaded here: //pictures.example/a.png');
  assert.equal(Shown.of('file:///home/me/a.png').words, 'Picture outside this draft, not loaded here: file:///home/me/a.png');
  assert.equal(Shown.of('photos/a.png').words, 'Picture outside this draft, not loaded here: photos/a.png');
  assert.equal(Shown.of('wo-img://img-1').words, 'Missing image (wo-img://img-1)');
  assert.equal(Shown.of('').words, 'Missing image ()');
});

test('a long address is cut short on the page', function () {
  var words = Shown.of('https://pictures.example/' + 'a'.repeat(5000)).words;
  assert.ok(words.length < 260);
  assert.match(words, /aaa…$/);
});

test('HTML made for the app’s own screen draws data and says the rest in words; an export keeps every address', function () {
  ELSEWHERE.filter(function (a) { return !/[\s()\\]/.test(a); }).forEach(function (address) {
    var md = 'Before ![A <cat>](' + address + ') after';
    var screen = Publish.renderHtmlRuns(md, { parseInlineRuns: Core.parseInlineRuns, onScreen: true }).html;
    assert.doesNotMatch(screen, /<img|src=/, address);
    assert.ok(screen.includes('not loaded here: ' + address.replace(/"/g, '&quot;')), screen);
    assert.ok(screen.includes('A &lt;cat&gt;'), 'its caption is still read');
    var sent = Publish.renderHtmlRuns(md, { parseInlineRuns: Core.parseInlineRuns }).html;
    assert.ok(sent.includes('<img src="' + address + '" alt="A &lt;cat&gt;" loading="lazy" />'), 'an export is as it was');
  });
  var held = Publish.renderHtmlRuns('![x](wo-img://i1)', { parseInlineRuns: Core.parseInlineRuns, onScreen: true, imageUrlMap: { 'wo-img://i1': PNG } }).html;
  assert.equal(held, '<img src="' + PNG + '" alt="x" loading="lazy" />');
  var stored = Publish.renderHtmlRuns('![x](wo-img://i1)', { parseInlineRuns: Core.parseInlineRuns, onScreen: true, imageUrlMap: { 'wo-img://i1': 'https://pictures.example/a.png' } }).html;
  assert.doesNotMatch(stored, /<img/, 'a stored picture is held to the same rule');
});

test('an address is written into the HTML as text', function () {
  var html = Publish.renderHtmlRuns('![x](a"b="c)', { parseInlineRuns: Core.parseInlineRuns, onScreen: true }).html;
  assert.match(html, /a&quot;b=&quot;c/);
});

test('the page’s preview is made for the screen, and the HTML export is not', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nOne ![x](https://pictures.example/a.png) two\n');
  assert.doesNotMatch(Notes.article(doc, Core, Publish.renderScreenRuns).html, /<img/);
  assert.match(Notes.article(doc, Core, Publish.renderHtmlRuns).html, /<img src="https:\/\/pictures\.example\/a\.png"/);
});
