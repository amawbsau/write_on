'use strict';

var path = require('path');
var os = require('os');
var fs = require('fs');
var http = require('http');
var electron = require('electron');
var navigation = require('./navigation.js');
var windowOptions = require('./window-options.js');
var ipcGuard = require('./ipc-guard.js');
var launch = require('./launch.js');
var spelling = require('./spelling.js');
var about = require('./about.js');
var recentFiles = require('./recent-files.js');
var diskCheck = require('./disk-check.js');
var dictionaries = require('../dictionaries/manifest.json');

// The paths the open and save dialogs returned this session, and the ones a launch handed over
// (ADR 0043) or File › Open Recent opened (ADR 0057): the only ones saveFile writes to without asking.
var approvedPaths = ipcGuard.createApprovedPaths();
// The files main read or wrote this session, as it last had them (ADR 0057): the only ones it
// shows in their folder or looks at again when the window regains focus.
var knownFiles = diskCheck.createKnownFiles(fs);
var FOLDS_CASE = process.platform === 'win32';

var app = electron.app;
var BrowserWindow = electron.BrowserWindow;
var ipcMain = electron.ipcMain;
var dialog = electron.dialog;
var Menu = electron.Menu;
var clipboard = electron.clipboard;
var shell = electron.shell;
var systemPreferences = electron.systemPreferences;
var nativeTheme = electron.nativeTheme;

var mainWindow = null;
var APP_ROOT = path.join(__dirname, '..');
var APP_PAGE = path.join(APP_ROOT, 'write_on.html');

// Journeys against Electron (tests/electron.journey.test.js) keep their settings out of the user's.
if (process.env.WRITE_ON_USER_DATA) {
  app.setPath('userData', process.env.WRITE_ON_USER_DATA);
}
// The platform's look (slice 13). The journeys on Linux stand in for Windows by naming it.
var windowLook = windowOptions.windowLook(
  process.env.WRITE_ON_PLATFORM || process.platform,
  process.env.WRITE_ON_OS_RELEASE || os.release()
);
var mainWindowOptions = null;
var pendingOAuthServer = null;
var lastContextMenuParams = null;
// A file a launch handed over, read and waiting for the page to take it through openFile (ADR 0043).
var handedFile = null;

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'window-prefs.json');
}

function readWindowPrefs() {
  try {
    var raw = fs.readFileSync(getPrefsPath(), 'utf8');
    return JSON.parse(raw) || {};
  } catch (_) {
    return {};
  }
}

function writeWindowPrefs(nextPrefs) {
  try {
    var merged = Object.assign({}, readWindowPrefs(), nextPrefs || {});
    fs.writeFileSync(getPrefsPath(), JSON.stringify(merged), 'utf8');
  } catch (_) {
    // ignore preference write failure
  }
}

/**
 * The shipped dictionaries, put in the profile where Chromium's spellchecker looks (EL-18, ADR
 * 0051). Done before the app is ready, so the spellchecker never finds one missing and asks
 * Google's servers for it.
 */
function installDictionaries() {
  spelling.install(fs, path.join(APP_ROOT, 'dictionaries'), path.join(app.getPath('userData'), 'Dictionaries'), dictionaries);
}

/** Check spelling in the languages chosen (EE-04), only ever ones whose dictionary is shipped. */
function applySpellLanguages() {
  var chosen = spelling.chosen(readWindowPrefs(), app.getLocale(), dictionaries);
  var ses = electron.session.defaultSession;
  // macOS checks spelling itself, in the system's languages: there this call does nothing.
  if (chosen.length && typeof ses.setSpellCheckerLanguages === 'function') ses.setSpellCheckerLanguages(chosen);
  return chosen;
}

/** File › Open Recent's list (EE-01, ADR 0057): kept by main alone, in window-prefs.json. */
function recentList() {
  return recentFiles.list(readWindowPrefs(), FOLDS_CASE);
}

/** Keep the list and draw the menu again, when it is not the list there already is. */
function keepRecent(next) {
  if (JSON.stringify(next) === JSON.stringify(recentList())) return;
  writeWindowPrefs({ recentFiles: next });
  buildAppMenu();
}

/** The Open Recent submenu: a row for each file, read by main when chosen (never named by the page), then Clear. */
function recentMenu() {
  var rows = recentFiles.menuItems(recentList()).map(function (item) {
    return { label: item.label, click: function () { openHandedFile(item.filePath); } };
  });
  if (!rows.length) rows.push({ label: 'No Recent Files', enabled: false });
  return rows.concat([
    { type: 'separator' },
    { label: 'Clear Recent', enabled: recentList().length > 0, click: function () { keepRecent([]); } }
  ]);
}

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('writeon:menu-action', action);
  }
}

function buildAppMenu() {
  var template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Draft', accelerator: 'CmdOrCtrl+N', click: function () { sendMenuAction('new-draft'); } },
        { label: 'Open Working .md…', accelerator: 'CmdOrCtrl+O', click: function () { sendMenuAction('open-md'); } },
        { label: 'Open Recent', submenu: recentMenu() },
        { label: 'Save Working .md', accelerator: 'CmdOrCtrl+S', click: function () { sendMenuAction('save-md'); } },
        { label: 'Save Working .md As…', accelerator: 'CmdOrCtrl+Shift+S', click: function () { sendMenuAction('save-md-as'); } },
        { type: 'separator' },
        { label: 'Export Clean Markdown (.md)', accelerator: 'CmdOrCtrl+Shift+E', click: function () { sendMenuAction('export-clean-md'); } },
        { label: 'Export Microsoft Word (.docx)', click: function () { sendMenuAction('export-docx'); } },
        { label: 'Export LaTeX (.tex)', click: function () { sendMenuAction('export-tex'); } },
        { label: 'Export LaTeX, Tufte Book (.tex)', click: function () { sendMenuAction('export-tufte-book'); } },
        { label: 'Export LaTeX, Tufte Handout (.tex)', click: function () { sendMenuAction('export-tufte-handout'); } },
        { label: 'Export HTML with Margin Notes (.html)', click: function () { sendMenuAction('export-html'); } },
        { label: 'Export CriticMarkup for Review (.md)', click: function () { sendMenuAction('export-critic-md'); } },
        { type: 'separator' },
        { label: 'Publish to your blog / LinkedIn…', accelerator: 'CmdOrCtrl+Shift+B', click: function () { sendMenuAction('publish-modal'); } },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Bold', accelerator: 'CmdOrCtrl+B', click: function () { sendMenuAction('format-bold'); } },
        { label: 'Italic', accelerator: 'CmdOrCtrl+I', click: function () { sendMenuAction('format-italic'); } }
      ]
    },
    {
      label: 'Places',
      submenu: [
        { label: 'Toggle Raw Markdown Source', accelerator: 'CmdOrCtrl+U', click: function () { sendMenuAction('toggle-source'); } },
        { label: 'Toggle Overflow Stash', accelerator: 'CmdOrCtrl+Shift+D', click: function () { sendMenuAction('toggle-overflow'); } },
        { label: 'Toggle The Lab', accelerator: 'CmdOrCtrl+Shift+L', click: function () { sendMenuAction('toggle-lab'); } }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Minimal Chrome', accelerator: 'CmdOrCtrl+Shift+M', click: function () { sendMenuAction('toggle-minimal-chrome'); } },
        { label: 'Toggle Spine View', accelerator: 'CmdOrCtrl+Shift+X', click: function () { sendMenuAction('toggle-spine'); } },
        { type: 'separator' },
        // F11, or Ctrl+Cmd+F on macOS: the role's own accelerators.
        { label: 'Full Screen', role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'About Write_On', click: function () { sendMenuAction('about'); } }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** The work areas of the displays, for placing a window (window-options.js decides). */
function displayWorkAreas() {
  return {
    primary: electron.screen.getPrimaryDisplay().workArea,
    all: electron.screen.getAllDisplays().map(function (d) { return d.workArea; })
  };
}

function createWindow(explicitBounds) {
  var prefs = readWindowPrefs();
  var bounds = windowOptions.windowBounds(prefs, explicitBounds, displayWorkAreas());
  var winOpts = Object.assign(windowOptions.windowOptions(prefs, bounds, windowLook), {
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  var win = new BrowserWindow(winOpts);
  mainWindow = win;
  mainWindowOptions = winOpts;
  limitNavigation(win);
  if (mainWindow.webContents.session && typeof mainWindow.webContents.session.setSpellCheckerEnabled === 'function') {
    mainWindow.webContents.session.setSpellCheckerEnabled(prefs.spellcheck !== false);
  }
  // Without a frame, or under Windows' hidden title bar, there is no menu bar: Alt brings the menu.
  if (winOpts.autoHideMenuBar) {
    mainWindow.setMenuBarVisibility(false);
  }
  watchWindowKeys(win, winOpts.autoHideMenuBar);
  // Made hidden (window-options.js) and shown once the page has drawn (EL-19), so a light theme
  // does not open on the window's own dark colour. Maximising shows a window, so it waits too.
  win.once('ready-to-show', function () {
    if (!explicitBounds && prefs.maximized) win.maximize();
    win.show();
  });
  // The window's place is kept as it closes (EL-15, ADR 0043): its bounds when not maximised.
  win.on('close', function () {
    writeWindowPrefs(windowOptions.storedWindowState(win.getNormalBounds(), win.isMaximized()));
  });
  // Back at the window (EE-03, ADR 0057): has the shown draft's file changed outside Write_On? Only
  // a file main read or wrote this session is looked at, and the page is told only that it changed.
  win.on('focus', function () {
    var changed = knownFiles.check();
    if (changed && !win.isDestroyed()) win.webContents.send('writeon:file-changed', { filePath: changed });
  });

  mainWindow.loadFile(APP_PAGE);

  mainWindow.webContents.on('context-menu', function (_ev, params) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    lastContextMenuParams = params || null;
    mainWindow.webContents.send('writeon:spellcheck-context', {
      misspelledWord: (params && params.misspelledWord) || '',
      suggestions: params && Array.isArray(params.dictionarySuggestions)
        ? params.dictionarySuggestions.slice(0, 5)
        : [],
      x: params && params.x,
      y: params && params.y
    });
  });

  // When the frameless setting rebuilds the window, the old one closes after the new one is
  // made: only forget the window that actually closed.
  win.on('closed', function () {
    if (mainWindow === win) mainWindow = null;
  });
}

/** A second launch starts no second copy (EL-01): the window there is comes forward. */
function bringWindowForward() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/**
 * The openFile reply for a path a dialog, a launch or Open Recent gave: its text, the path approved
 * for Save; or, when it can't be read, the reason (EL-03), which the page says. A file that has
 * gone leaves Open Recent.
 */
function readForPage(filePath) {
  var content;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    var failure = ipcGuard.fileFailure(err, filePath);
    if (recentFiles.isGone(failure)) keepRecent(recentFiles.remove(recentList(), filePath, FOLDS_CASE));
    return failure;
  }
  approvedPaths.approve(filePath);
  noteFile(filePath, content);
  return { ok: true, canceled: false, filePath: filePath, content: content };
}

/** Main read or wrote a draft's file: it is known as it now is, and at the top of Open Recent. */
function noteFile(filePath, content) {
  knownFiles.note(filePath, content);
  keepRecent(recentFiles.add(recentList(), filePath, FOLDS_CASE));
}

/** Write a file the page asked for; null, or why it could not be written (EL-03). */
function writeForPage(filePath, data) {
  try {
    fs.writeFileSync(filePath, data, typeof data === 'string' ? 'utf8' : undefined);
    return null;
  } catch (err) {
    return ipcGuard.fileFailure(err, filePath);
  }
}

/**
 * Open a file a launch handed over (EL-06, ADR 0043) or File › Open Recent named (EE-01, ADR
 * 0057). Main reads it here, from a path only a launch's arguments (launch.js) or main's own
 * stored list gave, and the page takes it by the way it already opens files:
 * the File › Open action, whose openFile call is answered with this file in place of the dialog.
 * A file that can't be read travels the same way, as a refusal the page says (EL-03).
 */
function openHandedFile(filePath) {
  if (!filePath || !mainWindow || mainWindow.isDestroyed()) return;
  handedFile = readForPage(filePath);
  sendMenuAction('open-md');
}

// In a window without its frame, Alt on its own pops the app menu up where the menu bar would be.
// Esc is the page's (EL-09, ADR 0058): it closes what is open there, and asks to leave full screen
// (windowAction 'leaveFullScreen') only when it had no other use for the key.
function watchWindowKeys(win, noMenuBar) {
  if (!noMenuBar) return;
  var altArmed = false;
  win.webContents.on('before-input-event', function (_ev, input) {
    var step = windowOptions.altMenuStep(altArmed, input);
    altArmed = step.armed;
    if (step.show) Menu.getApplicationMenu().popup({ window: win, x: 0, y: 0 });
  });
}

// The window shows only the app's page; web links open in the default browser (navigation.js).
function limitNavigation(win) {
  var appUrl = require('url').pathToFileURL(APP_PAGE).href;
  win.webContents.setWindowOpenHandler(function (details) {
    if (navigation.navigationAction(details.url, appUrl) === 'external') shell.openExternal(details.url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', function (ev, url) {
    var action = navigation.navigationAction(url, appUrl);
    if (action === 'allow') return;
    ev.preventDefault();
    if (action === 'external') shell.openExternal(url);
  });
}

function buildNativeContextMenuTemplate(params) {
  var p = params || {};
  var template = [];

  if (Array.isArray(p.dictionarySuggestions) && p.dictionarySuggestions.length > 0) {
    p.dictionarySuggestions.slice(0, 5).forEach(function (suggestion) {
      template.push({
        label: suggestion,
        click: function () {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.replaceMisspelling(suggestion);
          }
        }
      });
    });
    if (p.misspelledWord) {
      template.push({
        label: 'Add "' + p.misspelledWord + '" to Dictionary',
        click: function () {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord);
          }
        }
      });
    }
    template.push({ type: 'separator' });
  }

  template.push(
    { role: 'undo' },
    { role: 'redo' },
    { type: 'separator' },
    { role: 'cut' },
    { role: 'copy' },
    { role: 'paste' },
    { role: 'pasteAndMatchStyle' },
    { role: 'delete' },
    { role: 'selectAll' },
    { type: 'separator' },
    { role: 'reload' },
    { role: 'togglefullscreen' },
    { type: 'separator' },
    {
      label: 'Inspect Element',
      click: function () {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.inspectElement(Math.round(p.x || 0), Math.round(p.y || 0));
        }
      }
    }
  );
  return template;
}

function registerIpcHandlers() {
  ipcMain.handle('writeon:openFile', async function () {
    if (handedFile) {
      var handed = handedFile;
      handedFile = null;
      return handed;
    }
    var result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Working Markdown File',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown Files', extensions: ['md', 'markdown', 'txt'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { canceled: true };
    }
    return readForPage(result.filePaths[0]);
  });

  ipcMain.handle('writeon:saveFile', async function (_ev, payload) {
    var p = payload || {};
    var targetPath = approvedPaths.allows(p.filePath) ? p.filePath : null;
    if (!targetPath) {
      var res = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Working Markdown File',
        // On the draft's own file when it has one (EL-04): the dialog still asks, once a session.
        defaultPath: ipcGuard.saveDialogPath(p),
        filters: [{ name: 'Markdown Files', extensions: ['md'] }]
      });
      if (res.canceled || !res.filePath) {
        return { canceled: true };
      }
      targetPath = res.filePath;
      approvedPaths.approve(targetPath);
    }
    var content = String(p.content || '');
    var failure = writeForPage(targetPath, content);
    if (failure) return failure;
    noteFile(targetPath, content);
    return { ok: true, canceled: false, filePath: targetPath, saved: true };
  });

  // The page says which file the draft shown is kept in (ADR 0057). Main keeps it only when it is a
  // file main read or wrote this session, and answers whether it is.
  ipcMain.handle('writeon:activeFile', function (_ev, filePath) {
    return { known: knownFiles.setActive(filePath) };
  });

  // Show in folder (EE-02): no path is taken from the page. The active file, or nothing.
  ipcMain.handle('writeon:showInFolder', function () {
    var filePath = knownFiles.active();
    if (!filePath) return false;
    shell.showItemInFolder(filePath);
    return true;
  });

  // Load (EE-03): the words of the file main itself noticed had changed, once; else nothing is read.
  ipcMain.handle('writeon:loadChangedFile', function () {
    var filePath = knownFiles.takeChanged();
    return filePath ? readForPage(filePath) : { canceled: true };
  });

  ipcMain.handle('writeon:exportFile', async function (_ev, payload) {
    var p = payload || {};
    var filters = [{ name: 'All Files', extensions: ['*'] }];
    if (p.format === 'docx') {
      filters = [{ name: 'Microsoft Word Document', extensions: ['docx'] }];
    } else if (p.format === 'tex') {
      filters = [{ name: 'LaTeX Document', extensions: ['tex'] }];
    } else if (p.format === 'md') {
      filters = [{ name: 'Markdown Document', extensions: ['md'] }];
    }

    var res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Clean Document',
      defaultPath: p.defaultName || 'export.' + (p.format || 'md'),
      filters: filters
    });

    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }

    var data = Array.isArray(p.bytes) ? Buffer.from(p.bytes) : String(p.content || '');
    return writeForPage(res.filePath, data) || { ok: true, canceled: false, filePath: res.filePath, exported: true };
  });

  ipcMain.handle('writeon:aiRequest', async function (_ev, payload) {
    var url = payload && payload.url;
    var options = (payload && payload.options) || {};
    var allowed = ipcGuard.checkFetchUrl(url);
    if (!allowed.ok) return { ok: false, status: 0, text: allowed.reason };
    var res = await fetch(url, ipcGuard.guardedOptions(options));
    var text = await res.text();
    return { ok: res.ok, status: res.status, text: text };
  });

  ipcMain.handle('writeon:httpRequest', async function (_ev, payload) {
    var url = payload && payload.url;
    var options = Object.assign({}, (payload && payload.options) || {});
    if (options.bodyBase64) {
      options.body = Buffer.from(options.bodyBase64, 'base64');
      delete options.bodyBase64;
    }
    var allowed = ipcGuard.checkFetchUrl(url);
    if (!allowed.ok) return { ok: false, status: 0, text: allowed.reason, headers: {} };
    var res = await fetch(url, ipcGuard.guardedOptions(options));
    var text = await res.text();
    var headersObj = {};
    if (res.headers && typeof res.headers.forEach === 'function') {
      res.headers.forEach(function (val, key) {
        headersObj[String(key).toLowerCase()] = String(val);
      });
    }
    return { ok: res.ok, status: res.status, text: text, headers: headersObj };
  });

  ipcMain.handle('writeon:openExternal', async function (_ev, url) {
    if (navigation.isExternalUrl(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('writeon:startLinkedinOAuth', function (_ev, payload) {
    var p = payload || {};
    var authUrl = String(p.authUrl || '');
    if (!/^https:\/\/www\.linkedin\.com\/oauth\//i.test(authUrl)) {
      return Promise.reject(new Error('Invalid LinkedIn authorization URL.'));
    }
    if (pendingOAuthServer) {
      try { pendingOAuthServer.close(); } catch (_) {}
      pendingOAuthServer = null;
    }

    return new Promise(function (resolve, reject) {
      var settled = false;
      var timerId = null;
      var server = http.createServer(function (req, res) {
        var reqUrl = new URL(req.url, 'http://127.0.0.1:43821');
        if (reqUrl.pathname !== '/linkedin/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }
        var code = reqUrl.searchParams.get('code') || '';
        var oauthState = reqUrl.searchParams.get('state') || '';
        var errParam = reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error') || '';

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<!doctype html><html><body style="font-family:Georgia,serif;background:#faf8f5;color:#1c1b18;padding:48px;text-align:center;">' +
          '<h2>' + (errParam ? 'LinkedIn Authorization Cancelled' : 'Write_On Connected to LinkedIn') + '</h2>' +
          '<p>' + (errParam ? String(errParam).replace(/</g, '&lt;') : 'You can close this browser tab and return to Write_On.') + '</p>' +
          '</body></html>'
        );

        settled = true;
        if (timerId) clearTimeout(timerId);
        pendingOAuthServer = null;
        try { server.close(); } catch (_) {}
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.focus();
        }
        if (errParam) {
          reject(new Error('LinkedIn OAuth error: ' + errParam));
        } else if (!code) {
          reject(new Error('LinkedIn callback did not contain an authorization code.'));
        } else {
          resolve({
            code: code,
            state: oauthState,
            redirectUri: 'http://127.0.0.1:43821/linkedin/callback'
          });
        }
      });

      pendingOAuthServer = server;
      server.on('error', function (err) {
        if (settled) return;
        settled = true;
        if (timerId) clearTimeout(timerId);
        pendingOAuthServer = null;
        reject(new Error('Could not open local OAuth callback port 43821: ' + (err && err.message ? err.message : 'busy')));
      });

      server.listen(43821, '127.0.0.1', function () {
        timerId = setTimeout(function () {
          if (settled) return;
          settled = true;
          pendingOAuthServer = null;
          try { server.close(); } catch (_) {}
          reject(new Error('Timed out waiting for LinkedIn authorization callback (180s).'));
        }, 180000);
        shell.openExternal(authUrl);
      });
    });
  });

  ipcMain.handle('writeon:readClipboardText', function () {
    return clipboard.readText();
  });

  ipcMain.handle('writeon:writeClipboardText', function (_ev, text) {
    clipboard.writeText(String(text == null ? '' : text));
    return true;
  });

  ipcMain.handle('writeon:showNativeContextMenu', function (_ev, payload) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var p = Object.assign({}, lastContextMenuParams || {}, payload || {});
    var menu = Menu.buildFromTemplate(buildNativeContextMenuTemplate(p));
    menu.popup({
      window: mainWindow,
      x: typeof p.x === 'number' ? Math.round(p.x) : undefined,
      y: typeof p.y === 'number' ? Math.round(p.y) : undefined
    });
    return true;
  });

  ipcMain.handle('writeon:addSpellWord', function (_ev, word) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var clean = String(word || '').trim();
    if (!clean || !mainWindow.webContents.session || typeof mainWindow.webContents.session.addWordToSpellCheckerDictionary !== 'function') {
      return false;
    }
    return mainWindow.webContents.session.addWordToSpellCheckerDictionary(clean);
  });

  ipcMain.handle('writeon:setSpellcheck', function (_ev, enabled) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var next = Boolean(enabled);
    writeWindowPrefs({ spellcheck: next });
    if (mainWindow.webContents.session && typeof mainWindow.webContents.session.setSpellCheckerEnabled === 'function') {
      mainWindow.webContents.session.setSpellCheckerEnabled(next);
    }
    return next;
  });

  // The languages offered are the shipped dictionaries'; the choice is kept in window-prefs.json (EE-04).
  ipcMain.handle('writeon:spelling', function () {
    return { offered: spelling.offered(dictionaries), chosen: spelling.chosen(readWindowPrefs(), app.getLocale(), dictionaries) };
  });

  ipcMain.handle('writeon:setSpellLanguages', function (_ev, codes) {
    var next = spelling.clean(codes, dictionaries);
    if (next.length) writeWindowPrefs({ spellLanguages: next });
    return applySpellLanguages();
  });

  // Help › About Write_On (EL-12): the version and the licences of the files shipped beside the page.
  ipcMain.handle('writeon:about', function () {
    return about.aboutInfo(app.getVersion(), function (file) {
      return fs.readFileSync(path.join(APP_ROOT, file), 'utf8');
    });
  });

  ipcMain.handle('writeon:windowAction', function (_ev, req) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var action = req && req.action;
    var p = (req && req.payload) || {};
    if (action === 'inspect') {
      mainWindow.webContents.inspectElement(Math.round(p.x || 0), Math.round(p.y || 0));
    } else if (action === 'print') {
      mainWindow.webContents.print();
    } else if (action === 'reload') {
      mainWindow.webContents.reload();
    } else if (action === 'toggleFullScreen') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (action === 'leaveFullScreen') {
      // Esc that the page had no use for (EL-09): out of full screen, and nothing otherwise.
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    } else if (action === 'setFramelessWindow') {
      var nextFrameless = Boolean(p.frameless);
      var prevFrameless = Boolean(readWindowPrefs().frameless);
      writeWindowPrefs({ frameless: nextFrameless });
      if (nextFrameless !== prevFrameless) {
        var oldBounds = mainWindow.getBounds();
        var prevWin = mainWindow;
        createWindow(oldBounds);
        if (prevWin && !prevWin.isDestroyed()) {
          prevWin.close();
        }
      }
    } else if (action === 'getWindowState') {
      var curPrefs = readWindowPrefs();
      return {
        frameless: windowOptions.menuBarHidden(curPrefs),
        isMaximized: mainWindow.isMaximized(),
        isFullScreen: mainWindow.isFullScreen(),
        look: windowOptions.pageLook(mainWindowOptions, windowLook),
        accent: windowLook.windows ? systemAccent() : null,
        systemDark: nativeTheme.shouldUseDarkColors
      };
    } else if (action === 'setTitleBarColors') {
      var colors = windowOptions.overlayColors(p);
      if (!colors || !mainWindowOptions.titleBarOverlay) return false;
      mainWindow.setTitleBarOverlay(colors);
    } else if (action === 'minimize') {
      mainWindow.minimize();
    } else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') {
      mainWindow.close();
    } else if (action === 'zoomIn') {
      mainWindow.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 0.5);
    } else if (action === 'zoomOut') {
      mainWindow.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() - 0.5);
    } else if (action === 'resetZoom') {
      mainWindow.webContents.setZoomLevel(0);
    }
    return true;
  });
}

/** Windows' accent colour, for focus rings and primary buttons; null where it can't be read. */
function systemAccent() {
  try {
    return windowOptions.accentHex(systemPreferences.getAccentColor());
  } catch (_) {
    return null;
  }
}

function start() {
  applySpellLanguages();
  buildAppMenu();
  registerIpcHandlers();
  createWindow();
  // The page listens for menu actions once it has loaded; a file handed over at the start waits for that.
  mainWindow.webContents.once('did-finish-load', function () {
    openHandedFile(launch.handedFile(process.argv, process.cwd()));
  });

  // The system's light or dark, for the "System" theme: told as it changes (prefers-color-scheme
  // does not follow nativeTheme everywhere, Linux among them).
  nativeTheme.on('updated', function () {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('writeon:system-scheme', { dark: nativeTheme.shouldUseDarkColors });
    }
  });

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

// One copy only (EL-01): two processes on one profile cannot both keep its storage, so a second
// launch hands its arguments to the first and quits. The profile is set above, before the lock.
if (app.requestSingleInstanceLock()) {
  installDictionaries();
  app.on('second-instance', function (_ev, argv, workingDirectory) {
    bringWindowForward();
    openHandedFile(launch.handedFile(argv, workingDirectory));
  });
  app.whenReady().then(start);
} else {
  app.quit();
}

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
