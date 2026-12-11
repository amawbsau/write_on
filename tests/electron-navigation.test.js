'use strict';

// Where the Electron window may go (Electron's security checklist: limit navigation and new windows).
var test = require('node:test');
var assert = require('node:assert/strict');

var Nav = require('../electron/navigation.js');

var APP = 'file:///opt/Write_On/resources/app.asar/write_on.html';

test('the app page itself, with any hash or query, stays in the window', function () {
  assert.equal(Nav.navigationAction(APP, APP), 'allow');
  assert.equal(Nav.navigationAction(APP + '#draft-2', APP), 'allow');
  assert.equal(Nav.navigationAction(APP + '?x=1', APP), 'allow');
});

test('web links open in the default browser, never in the window', function () {
  assert.equal(Nav.navigationAction('https://gwilym.blog/post', APP), 'external');
  assert.equal(Nav.navigationAction('http://localhost:11434/', APP), 'external');
  assert.equal(Nav.navigationAction('mailto:someone@example.com', APP), 'external');
});

test('anything else is refused: other local files, scripts, data and unknown schemes', function () {
  [
    'file:///etc/passwd',
    'file:///opt/Write_On/resources/app.asar/other.html',
    'javascript:alert(1)',
    'data:text/html,<p>x</p>',
    'chrome://settings',
    'not a url',
    '',
    null
  ].forEach(function (url) {
    assert.equal(Nav.navigationAction(url, APP), 'deny', String(url));
  });
});

test('isExternalUrl accepts only http, https and mailto', function () {
  assert.equal(Nav.isExternalUrl('HTTPS://EXAMPLE.COM'), true);
  assert.equal(Nav.isExternalUrl('ftp://example.com'), false);
  assert.equal(Nav.isExternalUrl(undefined), false);
});
