'use strict';

// Where the Electron window may go (Electron's security checklist: limit navigation and new windows).
var test = require('node:test');
var assert = require('node:assert/strict');

var Nav = require('../electron/navigation.js');

var APP = 'file:///opt/drafti.ng/resources/app.asar/write_on.html';

test('the app page itself, with any hash or query, stays in the window', function () {
  assert.equal(Nav.navigationAction(APP, APP), 'allow');
  assert.equal(Nav.navigationAction(APP + '#draft-2', APP), 'allow');
  assert.equal(Nav.navigationAction(APP + '?x=1', APP), 'allow');
});

test('the app page is known in a folder whose name is written differently in an address', function () {
  var page = 'file:///C:/Zo%C3%AB%27s%20100%25%20%5Bnew%5D%20%5Eb%20%231/write_on.html';
  assert.equal(Nav.navigationAction("file:///C:/Zoë's 100%25 [new] ^b %231/write_on.html", page), 'allow');
  assert.equal(Nav.navigationAction('file:///C:/100%/write_on.html', 'file:///C:/100%/write_on.html'), 'allow', 'an address that is not well encoded is compared as it is');
  assert.equal(Nav.navigationAction('file:///C:/a%2Fwrite_on.html', 'file:///C:/a/write_on.html'), 'deny');
});

test('web links open in the default browser, never in the window', function () {
  assert.equal(Nav.navigationAction('https://gwilym.blog/post', APP), 'external');
  assert.equal(Nav.navigationAction('http://localhost:11434/', APP), 'external');
  assert.equal(Nav.navigationAction('mailto:someone@example.com', APP), 'external');
});

test('anything else is refused: other local files, scripts, data and unknown schemes', function () {
  [
    'file:///etc/passwd',
    'file:///opt/drafti.ng/resources/app.asar/other.html',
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

test('the page has the permissions the app uses, and a frame in it has none (docs/adr/0087)', function () {
  ['clipboard-read', 'clipboard-sanitized-write', 'persistent-storage'].forEach(function (p) {
    assert.equal(Nav.permissionAllowed(p, true), true, p);
    assert.equal(Nav.permissionAllowed(p, false), false, p + ' in a frame');
  });
  ['media', 'geolocation', 'notifications', 'display-capture', 'midi', 'hid', 'usb', 'serial', 'pointerLock', 'fullscreen', 'openExternal', 'fileSystem', 'local-fonts', 'unknown', undefined].forEach(function (p) {
    assert.equal(Nav.permissionAllowed(p, true), false, String(p));
  });
});

test('only a file the page made is downloaded', function () {
  assert.equal(Nav.downloadAllowed('blob:file:///8d47ea71-2aba-40f7-b293-c272068f9b19'), true);
  ['https://example.com/a.exe', 'blob:https://example.com/8d47', 'blob:null/8d47', 'data:text/plain,x', 'file:///etc/hostname', '', undefined].forEach(function (u) {
    assert.equal(Nav.downloadAllowed(u), false, String(u));
  });
});
