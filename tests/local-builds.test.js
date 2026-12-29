'use strict';

// The two local servers' relay, /__writeon_proxy (scripts/serve-ipad.js and Start_Write_On_Browser.bat):
// it answers only drafti.ng's own page, as plain text, from the address it checked. The page's side of it
// is in tests/transport.test.js, a real browser's in tests/local-builds.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var childProcess = require('node:child_process');
var dns = require('node:dns');
var fs = require('node:fs');
var http = require('node:http');
var https = require('node:https');
var os = require('node:os');
var path = require('node:path');
var vm = require('node:vm');
var { PassThrough } = require('node:stream');

var serveIpad = require('../scripts/serve-ipad.js');
var pwa = require('../scripts/build-ipad-pwa.js');

var ROOT = path.resolve(__dirname, '..');
var BAT = fs.readFileSync(path.join(ROOT, 'Start_Write_On_Browser.bat'), 'utf8');
var RELAY = '/__writeon_proxy?url=';
var PAGE = { 'X-WriteOn-Relay': '1' };
var SAFE = {
  'content-type': 'text/plain; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "sandbox; default-src 'none'",
  'cross-origin-resource-policy': 'same-origin'
};

/** A request to a local server with exactly these headers; answers { status, headers, text }. */
function ask(port, where, headers, method, body) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ host: '127.0.0.1', port: port, path: where, method: method || 'GET', headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function assertSafe(res, where) {
  Object.keys(SAFE).forEach(function (name) { assert.equal(res.headers[name], SAFE[name], where + ': ' + name); });
  assert.equal(res.headers['x-writeon-proxy'], '1', where);
}

/** What only another page, a navigation or a worker would send, by name; `port` is the server's. */
function refusals(port) {
  return {
    'no header of ours': { 'X-WriteOn-Relay': undefined },
    'another name for the server': { Host: 'elsewhere.example:' + port },
    'another port in Host': { Host: '127.0.0.1:1' },
    'another Origin': { Origin: 'https://elsewhere.example' },
    'an Origin of null': { Origin: 'null' },
    'a cross-site request': { 'Sec-Fetch-Site': 'cross-site' },
    'a same-site request': { 'Sec-Fetch-Site': 'same-site' },
    'a request with no site': { 'Sec-Fetch-Site': 'none' },
    'a document': { 'Sec-Fetch-Dest': 'document' },
    'an iframe': { 'Sec-Fetch-Dest': 'iframe' },
    'a script': { 'Sec-Fetch-Dest': 'script' },
    'a worker': { 'Sec-Fetch-Dest': 'worker' },
    'a serviceworker': { 'Sec-Fetch-Dest': 'serviceworker' },
    'a Service-Worker header that asks for no script': { 'Service-Worker': 'other' }
  };
}

async function assertRefusals(port) {
  var cases = refusals(port);
  for (var name of Object.keys(cases)) {
    var headers = Object.assign({ Host: '127.0.0.1:' + port }, PAGE, cases[name]);
    Object.keys(headers).forEach(function (k) { if (headers[k] === undefined) delete headers[k]; });
    var res = await ask(port, RELAY + encodeURIComponent('https://blog.example/'), headers);
    assert.equal(res.status, 403, name);
    assert.equal(res.text, 'The relay answers only drafti.ng', name);
    assertSafe(res, name);
  }
}

/** A browser asking again for a service worker's script gets the one that leaves, wherever it asks; under another name, nothing. */
async function assertLeavingWorker(port) {
  var worker = { 'Service-Worker': 'script', 'Sec-Fetch-Dest': 'serviceworker' };
  for (var where of [RELAY + encodeURIComponent('https://blog.example/a.js'), '/', '/other.js', '/__writeon_ping']) {
    var res = await ask(port, where, Object.assign({ Host: 'localhost:' + port }, worker));
    assert.equal(res.status, 200, where);
    assert.equal(res.text, serveIpad.LEAVING_WORKER, where);
    assert.equal(res.headers['content-type'], 'application/javascript; charset=utf-8', where);
    assert.equal(res.headers['x-content-type-options'], 'nosniff', where);
    assert.equal(res.headers['cache-control'], 'no-store', where);
    assert.equal((await ask(port, where, Object.assign({ Host: 'elsewhere.example:' + port }, worker))).status, 403, where);
  }
}

/** serve-ipad.js on a free port, with `names` as what DNS says and `answer` as the other end; seen gets each request made. */
async function served(names, answer, run) {
  var real = { lookup: dns.promises.lookup, request: https.request };
  var seen = [];
  dns.promises.lookup = async function (host) {
    if (!names[host]) throw new Error('ENOTFOUND');
    return names[host].map(function (a) { return { address: a, family: a.indexOf(':') === -1 ? 4 : 6 }; });
  };
  https.request = function (options, onResponse) {
    var sent = [];
    var req = new PassThrough();
    req.on('data', function (c) { sent.push(c); });
    req.on('end', function () {
      options.lookup(options.hostname, {}, function (_, address) {
        options.lookup(options.hostname, { all: true }, function (_e, all) {
          seen.push({ options: options, body: Buffer.concat(sent).toString(), address: address, all: all });
          var res = new PassThrough();
          Object.assign(res, { statusCode: answer.status, headers: answer.headers });
          onResponse(res);
          res.end(answer.body);
        });
      });
    });
    return req;
  };
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-local-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>page</p>');
  var server = serveIpad.createIpadServer(dir);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  try {
    await run(server.address().port, seen, dir);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
    dns.promises.lookup = real.lookup;
    https.request = real.request;
  }
}

var HTML_ANSWER = { status: 201, headers: { 'content-type': 'text/html', 'x-restli-id': 'urn:li:share:1', 'set-cookie': ['a=b'], location: '/x' }, body: '<p>caf\u00e9</p>' };

test('serve-ipad’s relay refuses whatever drafti.ng’s own page doesn’t send', async function () {
  await served({ 'blog.example': ['93.184.216.34'] }, HTML_ANSWER, async function (port, seen) {
    await assertRefusals(port);
    assert.equal(seen.length, 0, 'nothing went out');
  });
});

test('serve-ipad answers a request for a service worker’s script with one that leaves, and its own sw.js as it is', async function () {
  await served({ 'blog.example': ['93.184.216.34'] }, HTML_ANSWER, async function (port, seen, dir) {
    await assertLeavingWorker(port);
    assert.equal(seen.length, 0, 'nothing went out');
    fs.writeFileSync(path.join(dir, 'sw.js'), '// its own');
    assert.equal((await ask(port, '/sw.js', { 'Service-Worker': 'script' })).text, '// its own');
  });
});

test('the worker that leaves takes over, unregisters itself and loads its windows again, and touches nothing stored', async function () {
  var listeners = {};
  var did = [];
  var windows = ['http://localhost:8765/#a', 'http://localhost:8765/write_on.html'].map(function (url) {
    return { url: url, navigate: async function (to) { did.push(to); throw new Error('closed'); } };
  });
  // Nothing else is given: a use of caches or of indexedDB would throw.
  vm.runInNewContext(serveIpad.LEAVING_WORKER, { self: {
    addEventListener: function (type, fn) { listeners[type] = fn; },
    skipWaiting: function () { did.push('takes over'); },
    registration: { unregister: async function () { did.push('unregisters'); return true; } },
    clients: { matchAll: async function (asked) { assert.equal(asked.type, 'window'); return windows; } }
  } });
  assert.deepEqual(Object.keys(listeners).sort(), ['activate', 'install'], 'it answers for no request');
  listeners.install({});
  var done;
  listeners.activate({ waitUntil: function (p) { done = p; } });
  await done;
  // Without its fragment, or the browser would only move within the page it already shows.
  assert.deepEqual(did, ['takes over', 'unregisters', 'http://localhost:8765/', 'http://localhost:8765/write_on.html']);
});

test('serve-ipad’s relay answers the page as plain text with only the headers it reads, from the address it checked', async function () {
  await served({ 'blog.example': ['93.184.216.34', '2606:4700::1'] }, HTML_ANSWER, async function (port, seen) {
    for (var host of ['127.0.0.1:' + port, 'localhost:' + port]) {
      var res = await ask(port, RELAY + encodeURIComponent('https://blog.example/ghost/?a=1'),
        Object.assign({ Host: host, Origin: 'http://' + host, 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', Authorization: 'Ghost t', Cookie: 'c=d' }, PAGE), 'POST', '{"a":1}');
      assert.equal(res.status, 201);
      assert.equal(res.text, HTML_ANSWER.body);
      assertSafe(res, host);
      assert.equal(res.headers['x-restli-id'], 'urn:li:share:1');
      assert.equal(res.headers['set-cookie'], undefined);
      assert.equal(res.headers.location, undefined);
    }
    assert.equal(seen[0].options.path, '/ghost/?a=1');
    assert.equal(seen[0].options.method, 'POST');
    assert.equal(seen[0].body, '{"a":1}');
    assert.equal(seen[0].options.headers.authorization, 'Ghost t');
    assert.equal(seen[0].options.headers.cookie, undefined);
    assert.equal(seen[0].options.headers['x-writeon-relay'], undefined, 'our header stops here');
    assert.equal(seen[0].address, '93.184.216.34', 'the address connected to is the one looked up');
    assert.deepEqual(seen[0].all.map(function (a) { return a.address; }), ['93.184.216.34', '2606:4700::1']);
  });
});

test('serve-ipad’s relay refuses an address in the URL, or behind its name, that isn’t public', async function () {
  var names = { 'mixed.example': ['93.184.216.34', '192.168.1.1'] };
  var inside = ['127.0.0.1', '10.1.1.1', '100.64.0.1', '169.254.169.254', '172.16.0.1', '192.168.0.1', '198.18.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::ffff:10.0.0.1', '::ffff:a9fe:a9fe', '64:ff9b::a9fe:a9fe', '2002:a00:1::', 'fd00::1', 'fe80::1', 'ff02::1'];
  inside.forEach(function (address, i) { names['n' + i + '.example'] = [address]; });
  await served(names, HTML_ANSWER, async function (port, seen) {
    var urls = Object.keys(names).map(function (n) { return 'https://' + n + '/'; })
      .concat(['https://[::ffff:127.0.0.1]/', 'https://2130706433/', 'https://user:pass@mixed.example/', 'https://printer.local/']);
    for (var url of urls) {
      var res = await ask(port, RELAY + encodeURIComponent(url), Object.assign({ Host: 'localhost:' + port }, PAGE));
      assert.equal(res.status, 403, url);
      assertSafe(res, url);
    }
    assert.equal(seen.length, 0);
  });
});

test('serve-ipad sends the page itself with its own security headers', async function () {
  await served({}, HTML_ANSWER, async function (port) {
    var res = await ask(port, '/', {});
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.match(res.headers['content-security-policy'], /script-src 'self' 'unsafe-inline'; worker-src 'self'; .*frame-ancestors 'none'/);
    assert.equal((await ask(port, '/..%2f..%2fpackage.json', {})).status, 403);
  });
});

test('the home-screen app’s offline worker leaves the relay alone: it neither answers for it nor keeps its answers', function () {
  var listeners = {};
  new Function('self', pwa.buildServiceWorkerSource('page'))({ addEventListener: function (type, fn) { listeners[type] = fn; } });
  listeners.fetch({
    request: { method: 'GET', url: 'http://localhost:8080' + RELAY + 'https%3A%2F%2Fblog.example%2F' },
    respondWith: function () { assert.fail('the worker answered for the relay'); }
  });
});

/* The Windows launcher: its rules in its text, and run where PowerShell is installed ------------- */

test('the Windows launcher’s relay has the same rules, and serves no worker', function () {
  var relay = BAT.slice(BAT.indexOf("if ($reqPath -eq '/__writeon_proxy')"));
  assert.ok(relay.indexOf('Test-FromWriteOn $reqHeaders') < relay.indexOf('Send-ToAddress'), 'who asks is checked first');
  ["-ne '1'", "'service-worker'", "'sec-fetch-site'", "'sec-fetch-dest'", "'origin'", '"localhost:$port", "127.0.0.1:$port"'].forEach(function (rule) {
    assert.ok(BAT.slice(BAT.indexOf('function Test-FromWriteOn'), BAT.indexOf('function Send-Relay')).includes(rule), rule);
  });
  Object.keys(SAFE).forEach(function (name) { assert.ok(BAT.toLowerCase().includes("'" + name + "' = "), name); });
  assert.ok(BAT.includes('"sandbox; default-src \'none\'"'));
  assert.doesNotMatch(relay, /ContentType|HttpClient|AllowAutoRedirect/, 'the other end’s type is never passed on, and nothing looks the name up again');
  assert.match(relay, /Send-ToAddress -Addresses \$addrs/, 'it connects to the addresses it checked');
  assert.match(BAT, /worker-src 'none'/);
  assert.match(BAT, /TcpListener\]::new\(\[System\.Net\.IPAddress\]::Loopback, \$port\)/, 'only this computer reaches it');
});

test('the Windows launcher sends the same leaving worker as serve-ipad, before it looks at the path', function () {
  var script = /\$leavingWorker = @'\r\n([\s\S]*?)\r\n'@/.exec(BAT);
  assert.equal(script[1].replace(/\r\n/g, '\n'), serveIpad.LEAVING_WORKER);
  assert.ok(BAT.indexOf("$reqHeaders['service-worker'] -eq 'script'") < BAT.indexOf("if ($reqPath -eq '/__writeon_ping')"));
});

var PWSH = process.env.WRITE_ON_PWSH || ['pwsh', 'powershell'].find(function (name) {
  return childProcess.spawnSync(name, ['-NoProfile', '-Command', 'exit 0']).status === 0;
});

test('the Windows launcher, run in PowerShell, refuses what the page doesn’t send and serves the page', { skip: PWSH ? false : 'PowerShell is not installed' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-bat-'));
  fs.writeFileSync(path.join(dir, 'write_on.html'), '<p>page</p>');
  // Started by the .bat's own command, with nothing changed but the port, and opening no browser.
  var port = 20000 + process.pid % 20000;
  var bat = path.join(dir, 'start.bat');
  fs.writeFileSync(bat, BAT.replace('$port = 8765', '$port = ' + port));
  var command = 'function Start-Process { }; ' + /-Command "(.*)"\r\n/.exec(BAT)[1];
  var run = childProcess.spawn(PWSH, ['-NoProfile', '-Command', command], { env: Object.assign({}, process.env, { WO_DIR: dir, WO_BAT: bat }), stdio: 'ignore' });
  try {
    for (var i = 0, up = null; !up && i < 100; i += 1) {
      up = await ask(port, '/__writeon_ping', {}).catch(function () { return new Promise(function (r) { setTimeout(r, 200, null); }); });
    }
    await assertRefusals(port);
    await assertLeavingWorker(port);
    for (var url of ['https://127.0.0.1/', 'https://[::ffff:10.0.0.1]/', 'https://[64:ff9b::a9fe:a9fe]/', 'https://[2002:a00:1::]/', 'https://localhost/', 'https://a:b@blog.example/', 'http://blog.example/']) {
      var res = await ask(port, RELAY + encodeURIComponent(url), Object.assign({ Host: 'localhost:' + port }, PAGE));
      assert.equal(res.status, 403, url);
      assertSafe(res, url);
    }
    var page = await ask(port, '/', {});
    assert.equal(page.text, '<p>page</p>');
    assert.match(page.headers['content-security-policy'], /worker-src 'none'/);
  } finally {
    run.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
