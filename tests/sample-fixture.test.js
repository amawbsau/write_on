'use strict';

// The draft the tests open on is theirs (tests/fixtures/sample-draft.md), not the app's sample, so
// the app's sample can change without touching them (the cut, P4). The helpers hand it to the page
// in the app's place (tests/helpers/sample-first.js).

var test = require('node:test');
var assert = require('node:assert/strict');
var vm = require('node:vm');
var appDom = require('./helpers/app-dom.js');
var sample = require('./helpers/sample-first.js');

/** A page as far as the kit's script reads it: core.js's parser, and then an app's sample. */
function pageWithItsOwnSample(appSample) {
  var win = { WriteOnCore: { parseWorkingMarkdown: function (md, options) { return { md: md, title: options.title }; } } };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(sample.FLAG_SCRIPT, win);
  win.WriteOnWelcome = appSample;
  return win;
}

test('a page marked sample-first opens on the fixture, whatever the app’s sample says', function () {
  var win = pageWithItsOwnSample({ createWelcomeDocument: function () { return { md: '# Another sample' }; } });
  var doc = win.WriteOnWelcome.createWelcomeDocument();
  assert.equal(win.__WRITE_ON_SAMPLE_FIRST__, true);
  assert.equal(doc.title, 'Settling Into the Right Words');
  assert.equal(doc.md, sample.MARKDOWN);
});

test('the kit says so when the app no longer makes its sample the way it replaces', function () {
  assert.throws(function () { pageWithItsOwnSample({}); }, /createWelcomeDocument/);
});

test('the jsdom helper opens on the fixture, and a real first launch on the app’s own sample', async function () {
  var kit = appDom.open();
  var first = appDom.open({ firstRun: true });
  assert.equal(kit.win.WriteOnWelcome.createWelcomeDocument.name, 'fixtureSample');
  assert.equal(kit.App.getState().docs.length, 1);
  assert.equal(kit.App.getState().docs[0].title, 'Settling Into the Right Words');
  assert.equal(first.win.WriteOnWelcome.createWelcomeDocument.name, 'createWelcomeDocument');
  await appDom.closeApp(kit.dom);
  await appDom.closeApp(first.dom);
});

test('a test about the app’s own sample asks for it, and still opens sample-first', async function () {
  var ctx = appDom.open({ appSample: true });
  assert.equal(ctx.win.__WRITE_ON_SAMPLE_FIRST__, true);
  assert.equal(ctx.win.WriteOnWelcome.createWelcomeDocument.name, 'createWelcomeDocument');
  assert.equal(ctx.App.getState().docs.length, 1);
  await appDom.closeApp(ctx.dom);
});
