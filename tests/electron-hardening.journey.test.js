'use strict';

// What the desktop app's window, bridge and executable refuse (docs/adr/0087), against the real
// Electron app: permissions, frames, downloads, who may call main and with what, LinkedIn's return,
// and the app started with the fuses it ships with. Run as tests/electron.journey.test.js is, with
// WRITE_ON_ELECTRON_APP naming a packaged app.asar to run against instead of the checkout.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var starting = require('./helpers/start-app.js');

var ROOT = path.resolve(__dirname, '..');
var APP = path.resolve(ROOT, process.env.WRITE_ON_ELECTRON_APP || '.');
var ROOT_ARGS = process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : [];
var OPTIONS = { skip: process.platform === 'linux' && !process.env.DISPLAY && 'no display' };

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-' + name + '-'));
}

/** The app started on a fresh profile, its default browser stood in for: what it is given is kept in `opened()`. */
async function launch(userData, args) {
  return starting.startApp({
    args: ROOT_ARGS.concat(args || [], [APP]),
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData || tempDir('hardening') })
  }, async function (app) {
    var win = await app.firstWindow();
    await win.waitForSelector('.wo-editable');
    await app.evaluate(function (electron) {
      globalThis.__opened = [];
      electron.shell.openExternal = function (url) { globalThis.__opened.push(url); return Promise.resolve(); };
    });
    return { app: app, win: win, opened: function () { return app.evaluate(function () { return globalThis.__opened; }); } };
  });
}

async function withServer(handler, run) {
  var server = http.createServer(handler);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  try {
    await run(server.address().port);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('the window is sandboxed, and has the permissions the app uses and no others', OPTIONS, async function () {
  var s = await launch(null, ['--use-fake-device-for-media-stream']); // a microphone there is, so a refusal is of the permission
  try {
    var prefs = await s.app.evaluate(function (electron) {
      var p = electron.BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
      return [p.sandbox, p.contextIsolation, p.nodeIntegration, p.webviewTag, p.webSecurity];
    });
    assert.deepEqual(prefs, [true, true, false, false, true]);
    var said = await s.win.evaluate(async function () {
      async function state(name) { return (await navigator.permissions.query({ name: name })).state; }
      function failed(promise) { return promise.then(function () { return 'given'; }, function (e) { return e.name || e.code; }); }
      return {
        kept: [await state('clipboard-read'), await state('clipboard-write'), await navigator.storage.persist()],
        refused: await Promise.all(['camera', 'microphone', 'geolocation', 'notifications', 'midi'].map(state)),
        microphone: await failed(navigator.mediaDevices.getUserMedia({ audio: true })),
        place: await new Promise(function (resolve) {
          navigator.geolocation.getCurrentPosition(function () { resolve('given'); }, function (e) { resolve(e.code === e.PERMISSION_DENIED ? 'denied' : e.code); });
        }),
        notification: await Notification.requestPermission()
      };
    });
    assert.deepEqual(said, {
      kept: ['granted', 'granted', true],
      refused: ['denied', 'denied', 'denied', 'denied', 'denied'],
      microphone: 'NotAllowedError', place: 'denied', notification: 'denied'
    });
  } finally {
    await s.app.close();
  }
});

test('a frame in the page goes nowhere, opens no window, and the page\'s own preview still shows; <webview> is not there', OPTIONS, async function () {
  var s = await launch();
  try {
    await withServer(function (_req, res) { res.end('<p id="elsewhere">elsewhere</p>'); }, async function (port) {
      var out = await s.win.evaluate(async function (address) {
        function frame(fill) {
          var f = document.createElement('iframe');
          fill(f);
          document.body.appendChild(f);
          return f;
        }
        var written = frame(function (f) { f.srcdoc = '<p>Written here</p>'; });
        var opener = frame(function () {});
        var opened = opener.contentWindow.open('https://example.com/from-a-frame');
        opener.contentWindow.location.href = address;
        var local = frame(function (f) { f.src = location.href.replace(/write_on\.html.*$/, 'package.json'); });
        var view = document.createElement('webview');
        view.src = address;
        document.body.appendChild(view);
        await new Promise(function (resolve) { setTimeout(resolve, 800); });
        function words(f) { try { return f.contentDocument.body.textContent; } catch (_) { return 'another origin'; } }
        return { opened: opened, written: words(written), opener: words(opener), local: words(local), view: view.constructor.name };
      }, 'http://127.0.0.1:' + port + '/');
      assert.deepEqual(out, { opened: null, written: 'Written here', opener: '', local: '', view: 'HTMLElement' });
      assert.deepEqual(await s.opened(), ['https://example.com/from-a-frame'], 'a window from a frame is a link like any other');
      assert.equal(s.app.windows().length, 1);
    });
  } finally {
    await s.app.close();
  }
});

test('a file the page made downloads; an address does not', OPTIONS, async function () {
  var s = await launch();
  try {
    await withServer(function (_req, res) {
      res.writeHead(200, { 'Content-Disposition': 'attachment; filename="a.txt"' });
      res.end('from an address');
    }, async function (port) {
      await s.app.evaluate(function (electron) {
        globalThis.__downloads = [];
        electron.session.defaultSession.on('will-download', function (ev, item) {
          globalThis.__downloads.push([item.getURL().split(':')[0], ev.defaultPrevented]);
          ev.preventDefault(); // nothing is written by this test
        });
      });
      await s.win.evaluate(function () {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['mine']));
        a.download = 'mine.txt';
        document.body.appendChild(a);
        a.click();
      });
      await s.app.evaluate(function (electron, address) {
        electron.BrowserWindow.getAllWindows()[0].webContents.downloadURL(address);
      }, 'http://127.0.0.1:' + port + '/a.txt');
      var seen;
      for (var i = 0; i < 50 && !(seen && seen.length === 2); i += 1) {
        await new Promise(function (resolve) { setTimeout(resolve, 100); });
        seen = await s.app.evaluate(function () { return globalThis.__downloads; });
      }
      assert.deepEqual(seen.sort(), [['blob', false], ['http', true]]);
    });
  } finally {
    await s.app.close();
  }
});

test('main answers the app\'s own page only: not a frame in it, nor another page with the same bridge (issue #129)', OPTIONS, async function () {
  var s = await launch();
  try {
    var other = path.join(tempDir('page'), 'other.html');
    fs.writeFileSync(other, '<p>Another page</p>');
    // Windows made here with the app's own preload, in frames too, as no window of the app's is: so main's own check is what refuses.
    var said = await s.app.evaluate(async function (electron, otherPage) {
      var own = electron.BrowserWindow.getAllWindows()[0].webContents;
      var preload = electron.app.getAppPath() + '/electron/preload.js';
      var ask = 'electronAPI.about().then(function (a) { return a.name; }, function (e) { return e.message; })';
      async function answers(load) {
        var win = new electron.BrowserWindow({ show: false, webPreferences: { preload: preload, contextIsolation: true, sandbox: true, nodeIntegrationInSubFrames: true } });
        await load(win);
        await win.webContents.executeJavaScript('new Promise(function (r) { var f = document.createElement("iframe"); f.srcdoc = "<p>in it</p>"; f.onload = function () { r(1); }; document.body.appendChild(f); })');
        var frames = win.webContents.mainFrame.framesInSubtree.filter(function (f) { return f.parent === null || f.url === 'about:srcdoc'; });
        var out = await Promise.all(frames.map(function (f) { return f.executeJavaScript(ask); }));
        win.destroy();
        return out;
      }
      return {
        app: await answers(function (w) { return w.loadURL(own.getURL()); }),
        other: await answers(function (w) { return w.loadFile(otherPage); })
      };
    }, other);
    assert.equal(said.app[0], 'Write_On');
    assert.match(said.app[1], /only to the app's own page/);
    said.other.forEach(function (answer) { assert.match(answer, /only to the app's own page/); });
    assert.equal(said.other.length, 2);
  } finally {
    await s.app.close();
  }
});

test('a call with something it doesn\'t take is refused; a request to this computer is sent, and its redirect handed back', OPTIONS, async function () {
  var s = await launch();
  try {
    await withServer(function (req, res) {
      if (req.url === '/moved') res.writeHead(302, { Location: '/api/tags' });
      res.end('{"models":[]}');
    }, async function (port) {
      var out = await s.win.evaluate(async function (base) {
        var api = window.electronAPI;
        function why(promise) { return promise.then(function () { return 'answered'; }, function (e) { return e.message; }); }
        return {
          refused: [
            await why(api.saveFile({ content: 7 })), await why(api.openExternal({})), await why(api.windowAction('openDevTools')),
            await why(api.httpRequest(base, { headers: { Host: 'example.com' } }))
          ],
          ollama: await api.aiRequest(base + '/api/tags', { method: 'GET', headers: {} }),
          moved: await api.httpRequest(base + '/moved', { method: 'GET' }),
          far: await api.aiRequest('http://192.168.1.5:11434/api/tags', { method: 'GET' })
        };
      }, 'http://localhost:' + port);
      out.refused.forEach(function (words) { assert.match(words, /was called with something it doesn't take/); });
      assert.deepEqual(out.ollama, { ok: true, status: 200, text: '{"models":[]}' });
      assert.deepEqual([out.moved.ok, out.moved.status, out.moved.headers.location], [false, 302, '/api/tags']);
      assert.equal(out.far.ok, false);
    });
  } finally {
    await s.app.close();
  }
});

test('LinkedIn\'s return is taken only in the sign-in\'s own state; without it the wait goes on', OPTIONS, async function () {
  var s = await launch();
  try {
    await s.win.evaluate(function () {
      window.__signedIn = null;
      window.electronAPI.startLinkedinOAuth({ authUrl: window.WriteOnPublish.buildLinkedinOAuthUrl({ clientId: 'client-1' }) })
        .then(function (r) { window.__signedIn = r; }, function (e) { window.__signedIn = e.message; });
    });
    for (var i = 0; i < 50 && !(await s.opened()).length; i += 1) await new Promise(function (resolve) { setTimeout(resolve, 100); });
    var state = new URL((await s.opened())[0]).searchParams.get('state');
    var back = 'http://127.0.0.1:43821/linkedin/callback?code=';
    assert.equal((await fetch(back + 'one')).status, 400);
    assert.equal((await fetch(back + 'two&state=' + 'b2'.repeat(32))).status, 400);
    assert.equal(await s.win.evaluate(function () { return window.__signedIn; }), null, 'still waiting');
    assert.equal((await fetch(back + 'three&state=' + state)).status, 200);
    await s.win.waitForFunction(function () { return window.__signedIn; });
    assert.deepEqual(await s.win.evaluate(function () { return window.__signedIn; }), { code: 'three', state: state, redirectUri: 'http://127.0.0.1:43821/linkedin/callback' });
    assert.match(await s.win.evaluate(function () {
      return window.electronAPI.startLinkedinOAuth({ authUrl: 'https://www.linkedin.com/oauth/v2/authorization?state=short' }).catch(function (e) { return e.message; });
    }), /Invalid LinkedIn authorization URL/);
  } finally {
    await s.app.close();
  }
});

/** This platform's Electron as it is shipped: its executable a copy with the package's fuses, the app its own app.asar. */
async function fusedApp() {
  var dist = path.dirname(require('electron'));
  // In a folder whose name Node and Chromium could write differently in an address: the page is still the app's own.
  var dir = path.join(tempDir('fused'), 'Zoë\'s 100% [new] {a} ^b #1');
  fs.mkdirSync(dir);
  fs.readdirSync(dist).forEach(function (name) {
    if (name !== 'resources' && name !== path.basename(require('electron'))) fs.symlinkSync(path.join(dist, name), path.join(dir, name));
  });
  var executable = path.join(dir, 'write-on');
  fs.copyFileSync(require('electron'), executable);
  fs.mkdirSync(path.join(dir, 'resources'));
  var archive = path.join(dir, 'resources', 'app.asar');
  if (/\.asar$/.test(APP)) {
    fs.copyFileSync(APP, archive);
  } else {
    var staged = tempDir('staged'); // the archiver reads brackets in a path as a pattern
    ['electron', 'drawing', 'dictionaries', 'write_on.html', 'package.json'].forEach(function (name) { fs.cpSync(path.join(ROOT, name), path.join(staged, name), { recursive: true }); });
    await require('@electron/asar').createPackage(staged, archive);
  }
  await require('../scripts/fuses.js').setFuses(executable);
  return { dir: dir, executable: executable };
}

/** Evaluates in the app's page over Chromium's own debugging port: Playwright needs --inspect, which a fuse turns off. */
async function inPage(address, expression) {
  var pages = await (await fetch('http://' + address + '/json/list')).json();
  var socket = new WebSocket(pages.filter(function (p) { return p.type === 'page'; })[0].webSocketDebuggerUrl);
  await new Promise(function (resolve, reject) { socket.onopen = resolve; socket.onerror = reject; });
  var reply = await new Promise(function (resolve) {
    socket.onmessage = function (m) { resolve(JSON.parse(m.data)); };
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expression, awaitPromise: true, returnByValue: true } }));
  });
  socket.close();
  if (reply.result.exceptionDetails) throw new Error(JSON.stringify(reply.result.exceptionDetails));
  return reply.result.result.value;
}

test('with the fuses it ships with, the app starts as itself, with its drafts, fonts and drawing bundle', Object.assign({}, OPTIONS, OPTIONS.skip || process.platform !== 'linux' ? { skip: 'Linux with a display' } : {}), async function () {
  // A draft kept by the app as it was before the fuses.
  var userData = tempDir('fused-profile');
  var before = await launch(userData);
  await before.win.evaluate(async function () {
    window.WriteOnApp.getDoc().title = 'Kept from before';
    await window.WriteOnApp.saveNow();
  });
  await before.app.close();

  var fused = await fusedApp();
  var marker = path.join(fused.dir, 'node-options-ran');
  var hook = path.join(tempDir('hook'), 'hook.js'); // NODE_OPTIONS splits at spaces
  fs.writeFileSync(hook, 'require("fs").writeFileSync(' + JSON.stringify(marker) + ', "")');
  var child = spawn(fused.executable, ROOT_ARGS.concat(['--inspect=127.0.0.1:43999', '--remote-debugging-port=0']), {
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--require ' + hook })
  });
  try {
    var said = '';
    var address = await starting.within(30000, 'the fused app\'s start', new Promise(function (resolve, reject) {
      child.on('exit', function (code) { reject(new Error('the app ended (' + code + '): ' + said)); });
      child.stderr.on('data', function (d) {
        said += d;
        var found = /DevTools listening on ws:\/\/([^/]+)\//.exec(said);
        if (found) resolve(found[1]);
      });
    }));
    var out;
    for (var i = 0; i < 100 && !out; i += 1) {
      await new Promise(function (resolve) { setTimeout(resolve, 100); });
      out = await inPage(address, '(' + async function () {
        if (!window.WriteOnApp || !document.querySelector('.wo-editable')) return null;
        var bundle = await new Promise(function (resolve) {
          var script = document.createElement('script');
          script.src = window.WriteOnDrawings.bundleUrl(document.baseURI);
          script.onload = function () { resolve(typeof window.WriteOnDrawing); };
          script.onerror = function () { resolve('not loaded'); };
          document.head.appendChild(script);
        });
        return {
          page: /\/resources\/app\.asar\/write_on\.html/.test(location.href),
          titles: window.WriteOnApp.getState().docs.map(function (d) { return d.title; }).indexOf('Kept from before') !== -1,
          fonts: (await document.fonts.load('16px "Alegreya Sans"')).length > 0,
          bundle: bundle,
          name: (await window.electronAPI.about()).name,
          developer: (await window.electronAPI.windowAction('getWindowState')).developer
        };
      } + ')()').catch(function () { return null; });
    }
    assert.deepEqual(out, { page: true, titles: true, fonts: true, bundle: 'object', name: 'Write_On', developer: false });
    assert.ok(!fs.existsSync(marker), 'NODE_OPTIONS is not read');
    await assert.rejects(fetch('http://127.0.0.1:43999/json/version'), 'nothing listens for --inspect');
  } finally {
    child.removeAllListeners('exit');
    if (child.exitCode === null && child.signalCode === null) {
      var ended = new Promise(function (resolve) { child.on('exit', resolve); });
      child.kill();
      await ended;
    }
    fs.rmSync(fused.dir, { recursive: true, force: true });
  }
});
