'use strict';

// The policy the page carries (ADR 0084): what it may load, said in the page itself, so the page
// opened as a file, the desktop app and the iPad builds are held to it as the hosted app is.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var build = require('../scripts/build-single-html.js');
var Policy = require('../scripts/page-policy.js');

var HTML = fs.readFileSync(path.resolve(__dirname, '..', 'write_on.html'), 'utf8');

/** The page's policy as { directive: [sources] }. */
function policyOf(html) {
  var out = {};
  Policy.META.exec(html)[1].split('; ').forEach(function (part) {
    var words = part.split(' ');
    out[words[0]] = words.slice(1);
  });
  return out;
}

test('the built page says what it may load, and starts from nothing', function () {
  var policy = policyOf(HTML);
  assert.deepEqual(policy['default-src'], ["'none'"]);
  assert.deepEqual(policy['img-src'], ['data:', 'blob:'], 'a picture is data the page holds');
  assert.deepEqual(policy['font-src'], ['data:']);
  assert.deepEqual(policy['connect-src'], ['https:', 'http:'], 'the web, at an address the writer chooses, and no file');
  assert.deepEqual(policy['form-action'], ["'none'"]);
  assert.deepEqual(policy['base-uri'], ["'none'"]);
  assert.equal(policy['frame-src'], undefined, 'no frame may show another page');
  assert.equal(policy['media-src'], undefined, 'no sound or film is loaded');
});

test('a script is the page’s own or one beside it, never one from the web', function () {
  assert.deepEqual(policyOf(HTML)['script-src'], ["'self'", "'unsafe-inline'", 'file:']);
});

test('the policy stands before anything a draft is drawn in, and after the head’s end, where the Scriptable copy adds its own script', function () {
  var at = HTML.search(Policy.META);
  assert.ok(at > HTML.indexOf('</head>') && at < HTML.indexOf('<body>'));
  assert.equal(HTML.match(/http-equiv="Content-Security-Policy"/g).length, 1);
});

test('every build of the page carries it', function () {
  var homeScreen = build.buildHtmlString('<link rel="manifest" href="./manifest.webmanifest" />', { ownIcons: true });
  assert.deepEqual(policyOf(homeScreen)['img-src'], ["'self'", 'data:', 'blob:'], 'the home-screen app has icons beside it');
  assert.deepEqual(policyOf(homeScreen)['manifest-src'], ["'self'"]);
  assert.match(build.buildHtmlString(undefined, { omitScripts: true }), Policy.META);
});
