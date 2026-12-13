'use strict';

// The smoke set on the built write_on.html (docs/adr/0007-run-each-check-once.md). Every jsdom
// journey runs once, under coverage, on the source files (npm run coverage); this checks that the
// build put them together into a page that works: it boots with every module, a draft can be
// typed, saved and read back, and the Lab and Settings open.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var build = require('../scripts/build-single-html.js');

var ROOT = path.resolve(__dirname, '..');

function open(storage) {
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function shown(node) {
  return Boolean(node) && !node.closest('.wo-hidden');
}

/** The global each source module sets (`root.WriteOnX = ...` or `globalThis.WriteOnX = ...`). */
function globalsOf(file) {
  var text = fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');
  var re = /\b(?:root|globalThis)\.(WriteOn[A-Za-z]+)\s*=(?!=)/g;
  var names = [];
  var m;
  while ((m = re.exec(text))) if (names.indexOf(m[1]) === -1) names.push(m[1]);
  return names;
}

function snapshot(win) {
  var out = {};
  for (var i = 0; i < win.localStorage.length; i += 1) {
    var k = win.localStorage.key(i);
    out[k] = win.localStorage.getItem(k);
  }
  return out;
}

test('the smoke set opens the built page, not the source files', function () {
  assert.equal(appDom.sourceMode(), false, 'run it without WRITE_ON_SOURCE_SCRIPTS');
  var html = fs.readFileSync(appDom.HTML_PATH, 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src\s*=/i, 'its scripts are inline');
  assert.match(html, /@font-face/, 'its fonts are inline');
});

test('the built page boots with every module the build names on globalThis', async function () {
  var ctx = open();
  build.SOURCE_SCRIPTS.forEach(function (file) {
    var names = globalsOf(file);
    assert.ok(names.length > 0, file + ' sets a WriteOn global');
    names.forEach(function (name) {
      assert.ok(ctx.win[name], name + ' (from ' + file + ') is on globalThis');
    });
  });
  assert.ok(ctx.win.katex, 'KaTeX is bundled');
  assert.ok(ctx.doc.querySelectorAll('.wo-block .wo-editable').length > 0, 'the Welcome draft renders');
  await appDom.closeApp(ctx.dom);
});

test('a draft typed on the built page is saved and read back on reload', async function () {
  var ctx = open();
  var ed = ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
  ed.focus();
  ed.textContent = 'Smoke on the water, typed and kept.';
  ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  var id = ctx.App.getState().activeDocId;
  await ctx.App.getState().recoveryReady;
  await new Promise(function (resolve) { setTimeout(resolve, 300); }); // past the save's debounce
  var saved = snapshot(ctx.win);
  ctx.dom.window.close();
  assert.match(saved.writeon_docs_v1 || '', /Smoke on the water, typed and kept\./, 'the draft is saved');

  var again = open(saved);
  assert.equal(again.App.getState().activeDocId, id, 'the same draft opens');
  var texts = Array.prototype.map.call(again.doc.querySelectorAll('.wo-block .wo-editable'), function (n) { return n.textContent; });
  assert.ok(texts.indexOf('Smoke on the water, typed and kept.') !== -1, 'and shows the text');
  await appDom.closeApp(again.dom);
});

test('the Lab and Settings open on the built page', async function () {
  var ctx = open();
  ctx.doc.getElementById('labToggleBtn').click();
  assert.ok(shown(ctx.doc.getElementById('labDrawer')), 'the Lab opens');
  ctx.doc.getElementById('settingsBtn').click();
  assert.ok(shown(ctx.doc.getElementById('settingsModal')), 'Settings opens');
  await appDom.closeApp(ctx.dom);
});
