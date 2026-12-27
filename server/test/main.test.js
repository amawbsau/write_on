'use strict';

// The entry point: settings from the environment, the page read once, a clean stop on SIGTERM.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var net = require('node:net');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var pagePolicy = require('../lib/headers.js').pagePolicy;
var start = require('../main.js').start;

var MAIN = path.resolve(__dirname, '..', 'main.js');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-data-'));
}

function tempPage(text) {
  var file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-server-')), 'write_on.html');
  fs.writeFileSync(file, text);
  return file;
}

test('start serves the page it was given and reports where it listens', async function () {
  var lines = [];
  var running = await start(
    { PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_PAGE: tempPage('<p>the page</p>'), WRITE_ON_DATA_DIR: tempDir() },
    { log: { info: function (msg, f) { lines.push(Object.assign({ msg: msg }, f)); }, error: function () {} } }
  );
  try {
    assert.match(running.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    var page = await fetch(running.url + '/');
    assert.equal(await page.text(), '<p>the page</p>');
    var health = await (await fetch(running.url + '/api/health')).json();
    assert.equal(health.version, require('../package.json').version);
    assert.equal(lines[0].msg, 'listening');
    assert.equal(lines[0].origin, 'http://localhost');
    assert.equal(lines[0].provider, 'passkey');
    assert.equal(lines[0].drafts, 'sealed with local keys (not for production)', 'no WRITE_ON_DRAFT_KEYS: local keys');
    assert.equal(lines[0].pdf, 'off', 'no WRITE_ON_PDF_SOCKET: no PDF');
  } finally {
    await running.close();
  }
});

test('start serves the drawing bundle beside the page under the same headers, and says whether it has one', async function () {
  var dir = tempDir();
  var code = 'window.WriteOnDrawing={};';
  fs.writeFileSync(path.join(dir, 'write-on-drawing.js'), code);
  fs.writeFileSync(path.join(dir, 'THIRD-PARTY-LICENSES.txt'), 'MIT');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ sha256: require('node:crypto').createHash('sha256').update(code).digest('hex') }));
  async function listening(drawing) {
    var lines = [];
    var running = await start(
      { PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_PAGE: tempPage('x'), WRITE_ON_DATA_DIR: tempDir(), WRITE_ON_DRAWING: drawing },
      { log: { info: function (msg, f) { lines.push(Object.assign({ msg: msg }, f)); }, error: function () {} } }
    );
    var res = await fetch(running.url + '/drawing/write-on-drawing.js');
    var seen = { line: lines[0].drawing, status: res.status, type: res.headers.get('content-type'), csp: res.headers.get('content-security-policy'), body: await res.text() };
    await running.close();
    return seen;
  }
  var withBundle = await listening(dir);
  assert.deepEqual([withBundle.line, withBundle.status, withBundle.type, withBundle.body], ['on', 200, 'text/javascript; charset=utf-8', code]);
  assert.match(withBundle.csp, /script-src 'self' 'unsafe-inline'/);
  var without = await listening(path.join(dir, 'absent'));
  assert.deepEqual([without.line, without.status], ['off', 404]);
});

test('an upgrade that changes the page\'s file under a running server: the page and its policy stay a pair, before the restart and after', async function () {
  function page(n) { return '<p>the page</p><script>start(' + n + ')</script>'; }
  var file = tempPage(page(1));
  var env = { PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_PAGE: file, WRITE_ON_DATA_DIR: tempDir() };
  var quiet = { log: { info: function () {}, error: function () {} } };
  async function served(running, etag) {
    var res = await fetch(running.url + '/', { headers: etag ? { 'If-None-Match': etag } : {} });
    return { status: res.status, etag: res.headers.get('etag'), csp: res.headers.get('content-security-policy'), body: await res.text() };
  }
  var running = await start(env, quiet);
  var before = await served(running);
  fs.writeFileSync(file, page(2));
  var under = await served(running);
  await running.close();
  assert.deepEqual([before.body, before.csp], [page(1), pagePolicy(Buffer.from(page(1)))]);
  assert.deepEqual(under, before, 'the running server keeps the page it started with');
  running = await start(env, quiet);
  var after = await served(running, before.etag);
  await running.close();
  assert.deepEqual([after.status, after.body, after.csp], [200, page(2), pagePolicy(Buffer.from(page(2)))], 'a copy kept from before is replaced whole, its policy too');
  assert.notEqual(after.csp, before.csp);
});

/** A started server and a way to connect to it by hand: `ask` begins a request whose body is still to come. */
async function byHand(graceMs) { // signin/finish reads the body before it answers
  var running = await start({ PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_PAGE: tempPage('x'), WRITE_ON_DATA_DIR: tempDir() },
    { log: { info: function () {}, error: function () {} }, graceMs: graceMs });
  async function connect() {
    var socket = net.connect(new URL(running.url).port, '127.0.0.1');
    var peer = { socket: socket, heard: '' };
    peer.ended = new Promise(function (resolve) { socket.on('close', resolve); });
    socket.on('error', function (err) { peer.error = err.code; });
    socket.on('data', function (d) { peer.heard += d; });
    await new Promise(function (resolve) { socket.on('connect', resolve); });
    return peer;
  }
  async function ask(length) {
    var peer = await connect();
    var begun = new Promise(function (resolve) { running.server.once('request', resolve); });
    peer.socket.write('POST /api/auth/signin/finish HTTP/1.1\r\nHost: localhost\r\nOrigin: http://localhost\r\nX-Write-On: 1\r\nContent-Type: application/json\r\nContent-Length: ' + (length || 2) + '\r\n\r\n');
    await begun;
    return peer;
  }
  return { running: running, connect: connect, ask: ask };
}

/** Whether a stop ended within `ms`. */
function endsWithin(stopping, ms) {
  var timer;
  return Promise.race([stopping.then(function () { return true; }), new Promise(function (resolve) { timer = setTimeout(resolve, ms, false); })])
    .finally(function () { clearTimeout(timer); });
}

test('a stop doesn\'t wait for a connection that asked nothing', async function () {
  var s = await byHand();
  var silent = await s.connect();
  var accepted = await endsWithin(s.running.close(), 2000);
  silent.socket.destroy();
  assert.equal(accepted, true);
});

test('a stop lets a request under way finish, a silent connection beside it, and then ends at once', async function () {
  var s = await byHand();
  var silent = await s.connect();
  var peer = await s.ask();
  var stopping = s.running.close();
  assert.equal(await endsWithin(stopping, 100), false, 'it waits for the answer');
  peer.socket.write('{}');
  var ended = await endsWithin(stopping, 2000);
  silent.socket.destroy();
  assert.equal(ended, true);
  await peer.ended;
  assert.match(peer.heard, /^HTTP\/1\.1 4\d\d [\s\S]*\{"error":"\w+"\}$/, 'answered whole');
});

test('a stop lets a body that was refused before it all came arrive, so its sender reads the refusal', async function () {
  var s = await byHand();
  var body = Buffer.alloc(8 * 1024 * 1024, ' ');
  var peer = await s.ask(body.length);
  while (!/too_large/.test(peer.heard)) await new Promise(function (resolve) { setTimeout(resolve, 5); });
  var stopping = s.running.close();
  assert.equal(await endsWithin(stopping, 100), false, 'it waits for the rest');
  peer.socket.write(body);
  assert.equal(await endsWithin(stopping, 3000), true);
  await peer.ended;
  assert.equal(peer.error, undefined, 'the sender is not cut off');
});

test('a request that never finishes holds a stop only for the grace', async function () {
  var s = await byHand(200);
  var peer = await s.ask();
  var stopping = s.running.close();
  assert.equal(await endsWithin(stopping, 100), false, 'it waits for the answer');
  var ended = await endsWithin(stopping, 2000);
  peer.socket.destroy();
  assert.equal(ended, true);
  assert.equal(peer.heard, '');
});

test('start refuses bad settings before it listens', async function () {
  await assert.rejects(start({ PORT: 'x' }, { log: { info: function () {}, error: function () {} } }), /PORT must be/);
});

test('start refuses a page that is not there, naming it', async function () {
  await assert.rejects(
    start({ PORT: '0', WRITE_ON_PAGE: '/nonexistent/write_on.html' }, { log: { info: function () {}, error: function () {} } }),
    /\/nonexistent\/write_on\.html/
  );
});

test('run as a program it logs JSON to stdout and stops cleanly on SIGTERM', async function () {
  var child = spawn(process.execPath, [MAIN], {
    env: Object.assign({}, process.env, { PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_PAGE: tempPage('x'), WRITE_ON_DATA_DIR: tempDir() }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  var out = '';
  var listening = await new Promise(function (resolve, reject) {
    child.stdout.on('data', function (chunk) {
      out += chunk;
      var first = out.split('\n')[0];
      if (out.indexOf('\n') !== -1) resolve(JSON.parse(first));
    });
    child.on('exit', function (code) { reject(new Error('exited early: ' + code)); });
  });
  assert.equal(listening.msg, 'listening');
  // Through the real logger, which redacts fields named like secrets: the field must survive it.
  assert.equal(listening.drafts, 'sealed with local keys (not for production)');
  assert.equal(listening.ai, 'sealed with local keys (not for production)', 'stored AI keys: local keys');
  var health = await fetch('http://127.0.0.1:' + listening.port + '/api/health');
  assert.equal(health.status, 200);
  var exit = new Promise(function (resolve) { child.on('exit', function (code) { resolve(code); }); });
  child.kill('SIGTERM');
  assert.equal(await exit, 0);
  assert.match(out, /"msg":"stopped"/);
});

test('run as a program with bad settings it says why and exits 1', async function () {
  var child = spawn(process.execPath, [MAIN], {
    env: Object.assign({}, process.env, { PORT: 'x' }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  var err = '';
  child.stderr.on('data', function (chunk) { err += chunk; });
  var code = await new Promise(function (resolve) { child.on('exit', resolve); });
  assert.equal(code, 1);
  assert.match(err, /PORT must be a whole number/);
});
