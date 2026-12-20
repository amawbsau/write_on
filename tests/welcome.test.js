'use strict';

// Stream #187, core-split: the Welcome draft is its own module, src/welcome.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Welcome = require('../src/welcome.js');

test('the Welcome draft is titled, with its headings in order', function () {
  var doc = Welcome.createWelcomeDocument();
  assert.equal(doc.title, 'Settling Into the Right Words');
  var headings = doc.blocks.filter(function (b) { return /^h[1-6]$/.test(b.type); }).map(function (b) { return b.type + ':' + Core.resolveCleanBlocks(Core.createDocument({ blocks: [b] }))[0].text; });
  assert.deepEqual(headings, ['h1:Settling Into the Right Words', 'h2:Places to Think Without Clutter']);
});

test('the Welcome draft shows the app’s own marks: three takes, a ghost, and two Overflow cards', function () {
  var md = Core.serializeWorkingMarkdown(Welcome.createWelcomeDocument());
  assert.equal((md.match(/\{[^{}]*\|\|[^{}]*\}/g) || []).length, 3, 'three inline alternatives');
  assert.equal((md.match(/\{~~/g) || []).length, 1, 'one inline ghost');
  var doc = Welcome.createWelcomeDocument();
  assert.equal(doc.overflow.length, 2);
});

test('each call gives a fresh draft with its own id', function () {
  assert.notEqual(Welcome.createWelcomeDocument().id, Welcome.createWelcomeDocument().id);
});

test('Core.createWelcomeDocument still answers for app.js, with the same words', function () {
  assert.equal(Core.serializeWorkingMarkdown(Core.createWelcomeDocument()).replace(/\s*<!--[^]*?-->/g, ''),
    Core.serializeWorkingMarkdown(Welcome.createWelcomeDocument()).replace(/\s*<!--[^]*?-->/g, ''));
});

test('in the page, welcome.js takes core.js from the global it loaded after', function () {
  var file = require.resolve('../src/welcome.js');
  var kept = require.cache[file];
  var parsed = [];
  var coreKept = globalThis.WriteOnCore;
  delete require.cache[file];
  delete globalThis.WriteOnCore;
  delete globalThis.WriteOnWelcome;
  assert.equal(require('../src/welcome.js').createWelcomeDocument().title, 'Settling Into the Right Words', 'in Node it requires core.js itself');
  delete require.cache[file];
  globalThis.WriteOnCore = { parseWorkingMarkdown: function (md, opts) { parsed.push(opts.title); return { md: md }; } };
  try {
    var page = require('../src/welcome.js');
    assert.ok(page.createWelcomeDocument().md.startsWith('# Settling Into the Right Words'));
    assert.deepEqual(parsed, ['Settling Into the Right Words']);
  } finally {
    globalThis.WriteOnCore = coreKept;
    delete globalThis.WriteOnWelcome;
    require.cache[file] = kept;
  }
});

test('opened as a page script, welcome.js reads core.js from the page and sets WriteOnWelcome', function () {
  var vm = require('node:vm');
  var fs = require('node:fs');
  var file = require.resolve('../src/welcome.js');
  var ctx = { WriteOnCore: { parseWorkingMarkdown: function (md, opts) { return { title: opts.title }; } } };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  assert.equal(ctx.WriteOnWelcome.createWelcomeDocument().title, 'Settling Into the Right Words');
});
