'use strict';

// Start_Write_On_Browser.bat on Windows itself, run by cmd.exe as a double click runs it, from the zip
// people download (.github/workflows/windows.yml). Its rules one by one, in Windows PowerShell, are in
// tests/local-builds.test.js. The relay's allowed request goes to a server in this test, at the address
// scripts/windows-relay-target.ps1 gives the runner: nothing leaves the computer.
var test = require('node:test');
var assert = require('node:assert/strict');
var childProcess = require('node:child_process');
var fs = require('node:fs');
var http = require('node:http');
var https = require('node:https');
var os = require('node:os');
var path = require('node:path');
var chromium = require('playwright').chromium;

var ROOT = path.resolve(__dirname, '..');
var PORT = 8765;
var TARGET = process.env.WRITE_ON_RELAY_TARGET;
var OPTIONS = { skip: process.platform !== 'win32' && 'Windows only', timeout: 240000 };
var SYSTEM = path.join(process.env.SystemRoot || '', 'System32');
var home;
var folder;
var launcher;
var said = '';

function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function ask(where, headers, method, body) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ host: '127.0.0.1', port: PORT, path: where, method: method || 'GET', headers: headers || {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function relay(url, method, body, headers) {
  return ask('/__writeon_proxy?url=' + encodeURIComponent(url), Object.assign({ Host: 'localhost:' + PORT, 'X-WriteOn-Relay': '1' }, headers), method, body);
}

/** What Explorer runs for a double click on a .bat, in the .bat's own folder. */
function doubleClick() {
  return childProcess.spawn(path.join(SYSTEM, 'cmd.exe'), ['/c', '""' + path.join(folder, 'Start_Write_On_Browser.bat') + '" "'], { cwd: folder, windowsVerbatimArguments: true });
}

test.before(async function () {
  if (OPTIONS.skip) return;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-launcher-'));
  var into = path.join(home, 'Zoë & co\'s [new] files');
  fs.mkdirSync(into);
  childProcess.execFileSync(path.join(SYSTEM, 'tar.exe'), ['-xf', path.join(ROOT, 'dist', 'Write_On-browser.zip'), '-C', into]);
  folder = path.join(into, 'Write_On-browser');
  launcher = doubleClick();
  [launcher.stdout, launcher.stderr].forEach(function (s) { s.on('data', function (d) { said += d; }); });
  for (var i = 0; i < 300; i += 1) {
    if (await ask('/__writeon_ping').then(function (r) { return r.status === 200; }, function () { return false; })) return;
    assert.equal(launcher.exitCode, null, 'the launcher ended: ' + said);
    await pause(200);
  }
  throw new Error('the launcher never answered: ' + said);
});

test.after(function () {
  if (launcher && launcher.exitCode === null) childProcess.spawnSync(path.join(SYSTEM, 'taskkill.exe'), ['/pid', String(launcher.pid), '/T', '/F']);
  if (home) fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

test('a double click on the launcher serves the page beside it; a second one finds the first and ends', OPTIONS, async function () {
  var page = await ask('/');
  assert.equal(page.status, 200);
  assert.ok(page.body.equals(fs.readFileSync(path.join(folder, 'write_on.html'))), 'write_on.html, byte for byte');
  assert.match(page.body.toString('utf8'), /<meta http-equiv="Content-Security-Policy" content="[^"]*script-src 'self' 'sha256-/);
  assert.match(page.headers['content-security-policy'], /worker-src 'none'/);
  assert.match(said, /running at http:\/\/localhost:8765\//);

  var second = doubleClick();
  assert.equal(await new Promise(function (resolve) { second.on('exit', resolve); second.stdout.resume(); second.stderr.resume(); }), 0);
  assert.equal((await ask('/__writeon_ping')).status, 200, 'the first goes on');
});

test('the relay refuses another page and any private address', OPTIONS, async function () {
  var stranger = await relay('https://relay.write-on.test/', 'GET', '', { Origin: 'https://elsewhere.example' });
  assert.deepEqual([stranger.status, stranger.body.toString()], [403, 'The relay answers only drafti.ng']);
  for (var url of ['https://127.0.0.1/', 'https://10.0.0.1/', 'https://[::1]/', 'https://localhost/', 'http://relay.write-on.test/']) {
    assert.equal((await relay(url)).status, 403, url);
  }
});

test('an allowed request goes through the relay\'s own TLS, whole, both ways; a certificate of another name is refused; the page itself is answered in Edge', OPTIONS, async function (t) {
  if (!TARGET) {
    assert.notEqual(process.env.GITHUB_ACTIONS, 'true', 'scripts/windows-relay-target.ps1 ran');
    return t.skip('scripts/windows-relay-target.ps1 has not prepared this computer, and only a runner should be');
  }
  var seen = [];
  var server = https.createServer({ pfx: fs.readFileSync(TARGET), passphrase: 'write-on' }, function (req, res) {
    var sent = [];
    req.on('data', function (d) { sent.push(d); });
    req.on('end', function () {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(sent).toString() });
      res.writeHead(201, { 'Content-Type': 'text/html', 'X-RestLi-Id': 'urn:li:share:1', Location: '/x', 'Set-Cookie': 'a=b' });
      res.write('<p>caf'); // in two pieces, so sent in chunks
      setTimeout(function () { res.end('é</p>'); }, 50);
    });
  });
  await new Promise(function (resolve, reject) { server.on('error', reject); server.listen(0, '203.0.113.10', resolve); });
  var browser;
  try {
    var base = ':' + server.address().port + '/ghost/?a=1';
    var sent = '{"title":"café"}';
    var res = await relay('https://relay.write-on.test' + base, 'POST', sent, { Authorization: 'Ghost t', Cookie: 'c=d', 'Content-Type': 'application/json' });
    assert.equal(res.body.toString(), '<p>café</p>');
    assert.equal(res.status, 201);
    assert.equal(res.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(res.headers['x-restli-id'], 'urn:li:share:1');
    assert.deepEqual([res.headers.location, res.headers['set-cookie']], [undefined, undefined]);
    assert.equal(seen.length, 1);
    assert.deepEqual([seen[0].method, seen[0].url, seen[0].body], ['POST', '/ghost/?a=1', sent]);
    assert.deepEqual([seen[0].headers.host, seen[0].headers.authorization, seen[0].headers.cookie, seen[0].headers['x-writeon-relay']],
      ['relay.write-on.test:' + server.address().port, 'Ghost t', undefined, undefined]);

    var other = await relay('https://elsewhere.write-on.test' + base);
    assert.equal(other.status, 502, 'the same server by a name its certificate hasn\'t');
    assert.match(other.body.toString(), /^Upstream relay failed: /);
    assert.equal(seen.length, 1, 'nothing was sent to it');

    browser = await chromium.launch({ channel: 'msedge' });
    var page = await browser.newPage();
    await page.goto('http://localhost:' + PORT + '/');
    await page.waitForSelector('html[data-booted]');
    await page.waitForSelector('.wo-editable');
    assert.equal(await page.evaluate(async function (url) {
      return (await fetch('/__writeon_proxy?url=' + encodeURIComponent(url), { headers: { 'X-WriteOn-Relay': '1' } })).text();
    }, 'https://relay.write-on.test' + base), '<p>café</p>');
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    server.close();
  }
});
