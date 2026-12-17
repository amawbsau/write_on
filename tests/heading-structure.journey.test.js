'use strict';

// Heading structure, "italic moves down" (slice U21, the owner, 15 December 2026), in real
// Chromium: outside Midnight blue, Heading 2 is upright and bold and Heading 3 italic and regular
// weight, so no smaller heading looks stronger than the one above it; sizes are unchanged, and the
// faces drawn are embedded ones (no faux italic or bold in Alegreya Sans). Midnight blue keeps its
// own headings (slice U10): H2 bold at text size, H3 italic regular.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** A draft with three heading levels and a paragraph, in a theme and typography chosen from Settings. */
async function headings(options) {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  var styles = await page.evaluate(function (o) {
    var C = window.WriteOnCore;
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'Headings';
    doc.blocks = [
      C.createBlock('h1', ['Headings']),
      C.createBlock('h2', ['A section']),
      C.createBlock('h3', ['A smaller section']),
      C.createBlock('h4', ['Heading four']),
      C.createBlock('h5', ['Heading five']),
      C.createBlock('h6', ['Heading six']),
      C.createBlock('p', ['Some text under it.'])
    ];
    window.WriteOnApp.switchDraft(doc.id);
    if (o.theme) document.querySelector('#settingTheme input[value="' + o.theme + '"]').click();
    if (o.font) {
      var select = document.querySelector('#settingFont');
      select.value = o.font;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return document.fonts.ready.then(function () {
      function read(type) {
        var s = getComputedStyle(document.querySelector('.wo-block[data-type="' + type + '"] .wo-editable'));
        return { style: s.fontStyle, weight: s.fontWeight, size: parseFloat(s.fontSize), color: s.color };
      }
      var loaded = Array.from(document.fonts).filter(function (f) { return f.status === 'loaded'; })
        .map(function (f) { return f.family.replace(/"/g, '') + ' ' + f.style + ' ' + f.weight; });
      return { font: document.documentElement.getAttribute('data-font'), h1: read('h1'), h2: read('h2'), h3: read('h3'), h4: read('h4'), h5: read('h5'), h6: read('h6'), p: read('p'), loaded: loaded };
    });
  }, options);
  assert.deepEqual(errors, []);
  await context.close();
  return styles;
}

test('in Alegreya Sans, H2 is upright and bold and H3 italic and regular, in embedded faces', async function () {
  var s = await headings({ font: 'alegreya' });
  assert.equal(s.font, 'alegreya');
  assert.deepEqual([s.h1.style, s.h1.weight], ['normal', '500'], 'H1 medium, unchanged');
  assert.deepEqual([s.h2.style, s.h2.weight], ['normal', '700'], 'H2 upright and bold');
  assert.deepEqual([s.h3.style, s.h3.weight], ['italic', '400'], 'H3 italic and regular');
  assert.ok(Math.abs(s.h1.size / s.p.size - 1.75) < 0.01, 'H1 1.75em');
  assert.ok(Math.abs(s.h2.size / s.p.size - 1.32) < 0.01, 'H2 1.32em');
  assert.ok(Math.abs(s.h3.size / s.p.size - 1.12) < 0.01, 'H3 1.12em');
  assert.ok(s.loaded.indexOf('Alegreya Sans normal 700') >= 0, 'the bold face is embedded and drawn: ' + s.loaded);
  assert.ok(s.loaded.indexOf('Alegreya Sans italic 400') >= 0, 'the italic face is embedded and drawn: ' + s.loaded);
});

test('in Source Sans, H2 is upright and bold and H3 italic and regular', async function () {
  var s = await headings({ font: 'source-sans' });
  assert.equal(s.font, 'source-sans');
  assert.deepEqual([s.h2.style, s.h2.weight], ['normal', '700']);
  assert.deepEqual([s.h3.style, s.h3.weight], ['italic', '400']);
});

test('in Inter, H2 keeps its 600 upright and H3 is italic and regular', async function () {
  var s = await headings({ font: 'inter-mono' });
  assert.equal(s.font, 'inter-mono');
  assert.deepEqual([s.h2.style, s.h2.weight], ['normal', '600']);
  assert.deepEqual([s.h3.style, s.h3.weight], ['italic', '400']);
});

test('Midnight blue keeps its own headings: H2 bold upright, H3 italic regular, both at text size', async function () {
  var s = await headings({ theme: 'jason-midnight' });
  assert.deepEqual([s.h2.style, s.h2.weight], ['normal', '700']);
  assert.deepEqual([s.h3.style, s.h3.weight], ['italic', '400']);
  assert.equal(s.h2.size, s.p.size);
  assert.equal(s.h3.size, s.p.size);
});

test('slice M4: headings 4 to 6 at text size, each quieter than the one above, in embedded faces', async function () {
  var s = await headings({ font: 'alegreya' });
  assert.deepEqual([s.h4.style, s.h4.weight, s.h4.size], ['normal', '700', s.p.size], 'H4 bold upright');
  assert.deepEqual([s.h5.style, s.h5.weight, s.h5.size], ['italic', '400', s.p.size], 'H5 italic regular');
  assert.deepEqual([s.h6.style, s.h6.weight, s.h6.size], ['normal', '400', s.p.size], 'H6 regular');
  assert.notEqual(s.h6.color, s.p.color, 'H6 in the softer ink');
  var m = await headings({ theme: 'jason-midnight' });
  assert.deepEqual([m.h4.style, m.h4.weight], ['normal', '700']);
  assert.deepEqual([m.h5.style, m.h5.weight], ['italic', '400']);
  assert.deepEqual([m.h6.style, m.h6.weight], ['normal', '400']);
});
