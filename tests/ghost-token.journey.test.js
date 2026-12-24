'use strict';

// Ghost's admin token, signed in the built page in Chromium, wherever the page runs (stream #187,
// slice bytes). Opened from a file, from localhost or over https the page is a secure context and
// signs with crypto.subtle. The iPad build served over the LAN (scripts/serve-ipad.js prints
// http://192.168.…) is not one: the browser gives it no crypto.subtle, and src/bytes.js signs by
// hand. Ghost must get the same token either way.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var url = require('node:url');
var nodeCrypto = require('node:crypto');
var chromiumKit = require('./helpers/chromium.js');
var sampleFirst = require('./helpers/sample-first.js').sampleFirst;

var KEY_ID = '65abcdef0123456789abcdef';
var SECRET = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
var INPUT = Buffer.from('{"alg":"HS256","typ":"JWT","kid":"' + KEY_ID + '"}').toString('base64url') + '.' +
  Buffer.from('{"iat":1700000000,"exp":1700000300,"aud":"/admin/"}').toString('base64url');
var TOKEN = INPUT + '.' + nodeCrypto.createHmac('sha256', Buffer.from(SECRET, 'hex')).update(INPUT).digest('base64url');

var LAN = 'http://192.168.1.50:8765/';

var browser = null;
test.before(async function () { browser = sampleFirst(await chromiumKit.launch()); });
test.after(async function () { if (browser) await browser.close(); });

/** The page at an address, and what it signs: whether it had crypto.subtle, and the token. */
async function signAt(address, serve) {
  var context = await browser.newContext();
  var page = await context.newPage();
  if (serve) {
    await page.route(LAN + '**', function (route) {
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(chromiumKit.HTML) });
    });
  }
  await page.goto(address);
  var signed = await page.evaluate(function (key) {
    return window.WriteOnPublish.createGhostAdminJwt(key, 1700000000).then(function (token) {
      return { subtle: Boolean(window.crypto && window.crypto.subtle), token: token };
    });
  }, KEY_ID + ':' + SECRET);
  await context.close();
  return signed;
}

test('the page opened from a file signs Ghost\'s token with crypto.subtle', async function () {
  var signed = await signAt(url.pathToFileURL(path.resolve(chromiumKit.HTML)).href, false);
  assert.deepEqual(signed, { subtle: true, token: TOKEN });
});

test('the iPad build served over the LAN has no crypto.subtle and signs the same token by hand', async function () {
  var signed = await signAt(LAN, true);
  assert.deepEqual(signed, { subtle: false, token: TOKEN });
});
