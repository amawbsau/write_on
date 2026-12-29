'use strict';

// The page before its script has run, and after (stream #21, slice loading). On a slow connection a
// browser draws the template long before the 5 MB script at its end arrives: until then the page
// says it is loading and has nothing else in it to press; once the app has started, the words are gone.
var test = require('node:test');
var assert = require('node:assert/strict');
var JSDOM = require('jsdom').JSDOM;
var VirtualConsole = require('jsdom').VirtualConsole;
var build = require('../scripts/build-single-html.js');
var appDom = require('./helpers/app-dom.js');

/** The page as a browser has it before the script arrives; `scripting` false is a browser with scripts off. */
function unstarted(scripting) {
  var html = build.buildHtmlString(undefined, { omitScripts: true }).replace(/<style>[\s\S]*?<\/style>/, '<style></style>');
  // A console of its own: jsdom can't read the page number's style element (tests/helpers/app-dom.js).
  var options = { virtualConsole: new VirtualConsole() };
  if (scripting) options.runScripts = 'outside-only';
  return new JSDOM(html, options).window.document;
}

test('before the script runs the page holds the loading words, first in the body, and has not started', function () {
  var doc = unstarted(true);
  var note = doc.getElementById('bootNote');
  assert.equal(doc.body.firstElementChild, note, 'the note comes before everything else');
  assert.equal(doc.documentElement.hasAttribute('data-boot'), false);
  assert.equal(note.getAttribute('role'), 'status');
  assert.equal(note.querySelector('.wo-boot-loading').textContent, 'Loading drafti.ng…');
  assert.match(note.querySelector('.wo-boot-late').textContent, /^Still loading\. .* reload the page\.$/);
  assert.match(note.querySelector('.wo-boot-failed').textContent, /^drafti.ng did not start\. Reload the page/);
  assert.equal(note.querySelector('button, a, input, select, textarea, [tabindex]'), null, 'nothing in the note to press');
});

test('with scripts off the note says what the page needs', function () {
  var line = unstarted(false).querySelector('#bootNote noscript .wo-boot-noscript');
  assert.match(line.textContent, /^drafti.ng needs JavaScript\./);
});

test('the stylesheet shows the note, and nothing else, until the page says it has started', function () {
  var css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'styles', 'boot.css'), 'utf8');
  assert.match(css, /html:not\(\[data-boot="started"\]\) body > :not\(\.wo-boot\) \{ display: none !important; \}/);
  assert.match(css, /\n\.wo-boot \{ display: none; \}/);
});

test('once the app has started the note is not shown', async function () {
  var ctx = appDom.open();
  assert.equal(ctx.doc.documentElement.getAttribute('data-boot'), 'started');
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true');
  assert.equal(ctx.win.getComputedStyle(ctx.doc.getElementById('bootNote')).display, 'none');
  assert.notEqual(ctx.win.getComputedStyle(ctx.doc.getElementById('appRoot')).display, 'none');
  await appDom.closeApp(ctx.dom);
});
