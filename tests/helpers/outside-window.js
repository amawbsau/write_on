'use strict';

// Loaded into the desktop app's main process ahead of the app itself (Electron's -r): the moment
// the app makes its first window, a hidden one is made that createWindow didn't make, so it is
// always there before the app's own is ready to show. Kept as `woOutside`.
var electron = require('electron');

electron.app.once('browser-window-created', function () {
  globalThis.woOutside = new electron.BrowserWindow({ show: false });
  globalThis.woOutside.loadURL('data:text/html,<p>Not the app\'s</p>');
});
