'use strict';

// Which windows the desktop app closes: only its own, and only those another takes the place of
// (createWindow in electron/main.js). Run as tests/electron.journey.test.js is, with
// WRITE_ON_ELECTRON_APP naming a packaged app.asar to run against instead of the checkout.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var startApp = require('./helpers/start-app.js').startApp;

var APP = path.resolve(__dirname, '..', process.env.WRITE_ON_ELECTRON_APP || '.');
var ROOT_ARGS = process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : [];
var OPTIONS = { skip: process.platform === 'linux' && !process.env.DISPLAY && 'no display' };

function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

/** The app's own windows, and whether the one made outside it is still there. It may be asked while Electron is still making either. */
function windows(app) {
  return app.evaluate(function (electron) {
    if (!globalThis.woOutside) return { own: [], outside: 'not made yet' };
    var own = electron.BrowserWindow.getAllWindows().filter(function (w) { return w !== globalThis.woOutside; });
    return {
      own: own.map(function (w) { return w.isVisible() ? 'shown' : 'hidden'; }),
      outside: globalThis.woOutside.isDestroyed() ? 'closed' : 'there'
    };
  });
}

/** Waits until the app has one window, shown, then a moment more, in which any window it closed has gone. */
async function settled(app) {
  for (var i = 0; i < 400; i += 1) {
    if ((await windows(app)).own.join() === 'shown') break;
    await pause(50);
  }
  await pause(1000);
  return windows(app);
}

/** The app, started with a window that isn't its own made as its first one is (helpers/outside-window.js). */
function launch() {
  return startApp({
    args: ROOT_ARGS.concat(['-r', path.join(__dirname, 'helpers', 'outside-window.js'), APP]),
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-windows-')) })
  }, async function (app) {
    return { app: app, atStart: await settled(app) };
  });
}

test('a window the app didn\'t make, there before its own first shows, is not closed; nor when the frame is hidden and shown again quickly, which leaves one window of the app\'s, the last', OPTIONS, async function () {
  var s = await launch();
  try {
    assert.deepEqual(s.atStart, { own: ['shown'], outside: 'there' }, 'at the start');

    await s.app.evaluate(function (electron) {
      var own = electron.BrowserWindow.getAllWindows().filter(function (w) { return w !== globalThis.woOutside; })[0];
      globalThis.woSwap = [];
      electron.app.on('browser-window-created', function (_ev, w) {
        var name = 'window ' + (globalThis.woSwap.push('made') + 1);
        w.once('show', function () { globalThis.woSwap.push(name + ' shown'); });
      });
      own.webContents.executeJavaScript('[true, false].forEach(function (on) { window.electronAPI.windowAction("setFramelessWindow", { frameless: on }); }); 0');
    });
    for (var i = 0; i < 400; i += 1) {
      if (await s.app.evaluate(function () { return globalThis.woSwap.length === 3; })) break;
      await pause(50);
    }
    assert.deepEqual(await settled(s.app), { own: ['shown'], outside: 'there' }, 'after the frame was changed twice');
    assert.deepEqual(await s.app.evaluate(function () { return globalThis.woSwap; }), ['made', 'made', 'window 3 shown'], 'the one overtaken is never shown');
  } finally {
    await s.app.close();
  }
});
