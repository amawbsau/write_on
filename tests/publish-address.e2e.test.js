'use strict';

// Publish names the blog only from a valid address, and Test connection says the first thing
// wrong under its field, the address before the key (review of 23 December 2026, ED-06 A). The
// rules are Publish.ghostBlogName and Publish.ghostConnectionProblem (tests/core.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var KEY = 'abc123:00112233445566778899aabbccddeeff';

function openPublish(calls) {
  var ctx = appDom.open({
    beforeParse: function (win) {
      win.scriptableAPI = {
        httpRequest: async function (url) {
          calls.push(url);
          return { ok: true, status: 200, text: JSON.stringify({ site: { title: 'Notes', url: 'https://blog.example.com' } }) };
        }
      };
    }
  });
  ctx.App.openPublishModal('blog');
  return ctx;
}

function typeIn(ctx, id, value) {
  var input = ctx.doc.getElementById(id);
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function labels(ctx) {
  return [
    ctx.doc.getElementById('pubTabBlog').textContent,
    ctx.doc.querySelector('#blogStatusSelect option[value="draft"]').textContent,
    ctx.doc.getElementById('sendBlogBtn').textContent
  ];
}

function note(ctx, id) {
  var node = ctx.doc.getElementById(id);
  return node.classList.contains('wo-hidden') ? null : node.textContent;
}

function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

test('"not a url" in Blog URL leaves the tab, the list and the button saying "your blog"', async function () {
  var ctx = openPublish([]);
  typeIn(ctx, 'blogSiteUrlInput', 'not a url');
  assert.deepEqual(labels(ctx), ['Your blog (Ghost)', 'Draft on your blog', 'Send to your blog']);
  typeIn(ctx, 'blogSiteUrlInput', 'https://blog.example.com/');
  assert.deepEqual(labels(ctx), ['blog.example.com (Ghost)', 'Draft on blog.example.com', 'Send to blog.example.com']);
  typeIn(ctx, 'blogSiteUrlInput', 'https://blog.example.com/ and more');
  assert.deepEqual(labels(ctx), ['Your blog (Ghost)', 'Draft on your blog', 'Send to your blog']);
  await appDom.closeApp(ctx.dom);
});

test('Test connection on a bad address says so under Blog URL, goes there, and sends nothing', async function () {
  var calls = [];
  var ctx = openPublish(calls);
  typeIn(ctx, 'blogSiteUrlInput', 'not a url');
  typeIn(ctx, 'blogApiKeyInput', 'wrong');
  ctx.doc.getElementById('testBlogBtn').click();
  await tick();
  assert.deepEqual(calls, []);
  assert.match(note(ctx, 'blogSiteUrlError'), /doesn't look like a web address/);
  assert.equal(note(ctx, 'blogApiKeyError'), null, 'one thing at a time: the address first');
  assert.equal(ctx.doc.getElementById('blogConnStatus').textContent, '', 'nothing beside the button');
  var url = ctx.doc.getElementById('blogSiteUrlInput');
  assert.equal(ctx.doc.activeElement, url);
  assert.equal(url.getAttribute('aria-invalid'), 'true');
  assert.equal(url.getAttribute('aria-describedby'), 'blogSiteUrlHelp blogSiteUrlError', 'what it is for (ED-15), then what is wrong');
  assert.equal(ctx.doc.getElementById('blogSiteUrlError').getAttribute('role'), 'alert');
  assert.equal(ctx.doc.getElementById('blogSiteUrlError').previousElementSibling.contains(url), true, 'the message is under its field');
  await appDom.closeApp(ctx.dom);
});

test('typing in the field clears its message; with the address right, the key is next', async function () {
  var calls = [];
  var ctx = openPublish(calls);
  typeIn(ctx, 'blogSiteUrlInput', 'nope');
  ctx.doc.getElementById('testBlogBtn').click();
  await tick();
  assert.notEqual(note(ctx, 'blogSiteUrlError'), null);
  typeIn(ctx, 'blogSiteUrlInput', 'blog.example.com');
  assert.equal(note(ctx, 'blogSiteUrlError'), null);
  assert.equal(ctx.doc.getElementById('blogSiteUrlInput').hasAttribute('aria-invalid'), false);

  typeIn(ctx, 'blogApiKeyInput', 'one-part-only');
  ctx.doc.getElementById('testBlogBtn').click();
  await tick();
  assert.deepEqual(calls, []);
  assert.equal(note(ctx, 'blogSiteUrlError'), null);
  assert.match(note(ctx, 'blogApiKeyError'), /two parts joined by a colon/);
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('blogApiKeyInput'));
  assert.equal(ctx.doc.getElementById('blogApiKeyInput').getAttribute('aria-invalid'), 'true');
  await appDom.closeApp(ctx.dom);
});

test('with both right the connection is tried and its result is beside the button', async function () {
  var calls = [];
  var ctx = openPublish(calls);
  typeIn(ctx, 'blogSiteUrlInput', 'blog.example.com');
  typeIn(ctx, 'blogApiKeyInput', KEY);
  ctx.doc.getElementById('testBlogBtn').click();
  await tick();
  await tick();
  assert.equal(calls[0], 'https://blog.example.com/ghost/api/admin/site/');
  assert.equal(note(ctx, 'blogSiteUrlError'), null);
  assert.equal(note(ctx, 'blogApiKeyError'), null);
  assert.equal(ctx.doc.getElementById('blogConnStatus').textContent, 'Connected to Notes');
  await appDom.closeApp(ctx.dom);
});
