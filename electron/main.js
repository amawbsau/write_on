'use strict';

var path = require('path');
var os = require('os');
var fs = require('fs');
var http = require('http');
var https = require('https');
var dns = require('dns');
var electron = require('electron');
var navigation = require('./navigation.js');
var windowOptions = require('./window-options.js');
var ipcGuard = require('./ipc-guard.js');
var bridgeCalls = require('./bridge-calls.js');
var netRequest = require('./net-request.js');
var oauthCallback = require('./oauth-callback.js');
var launch = require('./launch.js');
var spelling = require('./spelling.js');
var about = require('./about.js');
var recentFiles = require('./recent-files.js');
var diskCheck = require('./disk-check.js');
var appMenu = require('./app-menu.js');
var dictionaries = require('../dictionaries/manifest.json');

// The paths the open and save dialogs returned this session, and the ones a launch handed over
// (ADR 0043) or File › Open Recent opened (ADR 0057): the only ones saveFile writes to without asking.
var approvedPaths = ipcGuard.createApprovedPaths();
// The files main read or wrote this session, as it last had them (ADR 0057): the only ones it
// shows in their folder or looks at again when the window regains focus. With them, for reading
// only, a file still in Open Recent's stored list (the amendment of 25 December 2026).
var FOLDS_CASE = process.platform === 'win32';
var knownFiles = diskCheck.createKnownFiles(fs, function (filePath) {
  return recentFiles.entry(recentList(), filePath, FOLDS_CASE);
});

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
// The windows createWindow made that are still open: the only ones it closes, once a newer one shows.
var ownWindows = [];
var APP_ROOT = path.join(__dirname, '..');
var APP_PAGE = path.join(APP_ROOT, 'write_on.html');
var APP_URL = require('url').pathToFileURL(APP_PAGE).href;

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
// The page's menu bar, as it last described it and as app-menu.js kept it (EL-11, ADR 0060).
var pageMenu = null;
// Reload, Developer Tools and Inspect: outside the packaged app, or with --dev (EL-13).
var DEVELOPER_TOOLS = appMenu.developerTools(app.isPackaged, process.argv);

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

/** Open Recent's submenu where the page's File menu asks for it: `at` is in the page's pixels, which zoom scales. */
function popupRecent(at) {
  var zoom = mainWindow.webContents.getZoomFactor();
  Menu.buildFromTemplate(recentMenu()).popup({
    window: mainWindow,
    x: Math.round((Number(at.x) || 0) * zoom),
    y: Math.round((Number(at.y) || 0) * zoom)
  });
}

function sendMenuAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('writeon:menu-action', action);
  }
}

/**
 * The menu bar (EL-11, ADR 0060): the page's description of it, from the command registry, drawn
 * by app-menu.js; a command chosen is sent back to the page by its id. Open Recent, Quit, the
 * clipboard's items and the developer's are main's own.
 */
function buildAppMenu() {
  var template = appMenu.template(pageMenu, {
    send: sendMenuAction,
    recent: recentMenu(),
    developer: DEVELOPER_TOOLS,
    quitLabel: process.platform === 'win32' ? 'Exit' : 'Quit'
  });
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
      sandbox: true,
      webviewTag: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  var win = new BrowserWindow(winOpts);
  mainWindow = win;
  ownWindows.push(win);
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
  // Rebuilt for the frameless setting, it takes the place of the old window only then (fq-07); one
  // that a newer window has overtaken meanwhile is never shown.
  win.once('ready-to-show', function () {
    if (win !== mainWindow) return;
    if (!explicitBounds && prefs.maximized) win.maximize();
    win.show();
    ownWindows.slice().forEach(function (other) { if (other !== win) other.close(); });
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

  mainWindow.loadURL(APP_URL); // the address navigation.js and bridge-calls.js know the page by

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
  // shown: only forget the window that actually closed. Closed by the writer before that, it takes
  // the one being made with it.
  win.on('closed', function () {
    ownWindows.splice(ownWindows.indexOf(win), 1);
    if (mainWindow === win) mainWindow = null;
    else if (mainWindow && !mainWindow.isVisible()) mainWindow.close();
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
 * gone leaves Open Recent. `readingOnly` is a file trusted only for reading (Load of a listed file,
 * ADR 0057's amendment): its text is given, and it is neither approved for Save nor noted as given.
 */
function readForPage(filePath, readingOnly) {
  var content;
  try {
    content = diskCheck.withoutMark(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    var failure = ipcGuard.fileFailure(err, filePath);
    if (recentFiles.isGone(failure)) keepRecent(recentFiles.remove(recentList(), filePath, FOLDS_CASE));
    return failure;
  }
  if (!readingOnly) {
    approvedPaths.approve(filePath);
    noteFile(filePath, content);
  }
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
  win.webContents.setWindowOpenHandler(function (details) { // from any frame in the page
    if (navigation.navigationAction(details.url, APP_URL) === 'external') shell.openExternal(details.url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', function (ev, url) {
    var action = navigation.navigationAction(url, APP_URL);
    if (action === 'allow') return;
    ev.preventDefault();
    if (action === 'external') shell.openExternal(url);
  });
  // The page's one frame is written into it (the preview of a published page), so no frame goes anywhere.
  win.webContents.on('will-frame-navigate', function (ev) {
    if (!ev.isMainFrame) ev.preventDefault();
  });
  win.webContents.on('will-attach-webview', function (ev) { ev.preventDefault(); });
}

/** The permissions the page has and the downloads it may start (navigation.js decides both, ADR 0087). */
function limitSession(ses) {
  ses.setPermissionRequestHandler(function (_wc, permission, done, details) {
    done(navigation.permissionAllowed(permission, details.isMainFrame));
  });
  ses.setPermissionCheckHandler(function (_wc, permission, _origin, details) {
    return navigation.permissionAllowed(permission, details.isMainFrame);
  });
  ses.on('will-download', function (ev, item) {
    if (!navigation.downloadAllowed(item.getURL())) ev.preventDefault();
  });
}

/** The native right-click menu (app-menu.js): Undo and Redo are the app's own (EL-10). */
function buildNativeContextMenuTemplate(params) {
  return appMenu.contextTemplate(params, {
    send: sendMenuAction,
    developer: DEVELOPER_TOOLS,
    replaceMisspelling: function (suggestion) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.replaceMisspelling(suggestion);
    },
    addWord: function (word) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.session.addWordToSpellCheckerDictionary(word);
    },
    inspect: function (x, y) {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.inspectElement(x, y);
    }
  });
}

/** Zoom a step (EL-16): the level reached, as a percentage the page says. */
function zoomBy(direction) {
  var percent = windowOptions.zoomStep(mainWindow.webContents.getZoomFactor(), direction);
  mainWindow.webContents.setZoomFactor(percent / 100);
  return { zoom: percent };
}

/** Answers a call the page makes, once bridge-calls.js has said who asks and with what. The one place main takes calls. */
function answerPage(channel, answer) {
  ipcMain.handle(channel, function (ev, payload) {
    var refused = bridgeCalls.refusal(channel, ev.senderFrame, payload, APP_URL);
    if (refused) throw new Error(refused);
    return answer(ev, payload);
  });
}

/** Sends a request the page asked for, if its URL is allowed: { ok, status, text, headers }. */
async function requestForPage(payload) {
  var options = Object.assign({}, payload.options);
  var allowed = ipcGuard.checkFetchUrl(payload.url);
  if (!allowed.ok) return { ok: false, status: 0, text: allowed.reason, headers: {} };
  if (options.bodyBase64) options.body = Buffer.from(options.bodyBase64, 'base64');
  return netRequest.send({ http: http, https: https, lookup: dns.lookup }, payload.url, options);
}

function registerIpcHandlers() {
  answerPage('writeon:openFile', async function () {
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

  answerPage('writeon:saveFile', async function (_ev, payload) {
    var p = payload || {};
    var targetPath = approvedPaths.allows(p.filePath) ? p.filePath : null;
    if (!targetPath) {
      var res = await dialog.showSaveDialog(mainWindow, {
        title: 'Save Working Markdown File',
        // On the draft's own file when it has one (EL-04): the dialog still asks, once a session.
        defaultPath: ipcGuard.saveDialogPath(p, function (filePath) { return recentFiles.entry(recentList(), filePath, FOLDS_CASE); }),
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
  // file main read or wrote this session, or one still in Open Recent's list, and answers whether it is.
  answerPage('writeon:activeFile', function (_ev, filePath) {
    return { known: knownFiles.setActive(filePath) };
  });

  // Show in folder (EE-02): no path is taken from the page. The active file, or nothing.
  answerPage('writeon:showInFolder', function () {
    var filePath = knownFiles.active();
    if (!filePath) return false;
    shell.showItemInFolder(filePath);
    return true;
  });

  // Load (EE-03): the words of the file main itself noticed had changed, once; else nothing is read.
  answerPage('writeon:loadChangedFile', function () {
    var changed = knownFiles.takeChanged();
    return changed ? readForPage(changed.filePath, !changed.given) : { canceled: true };
  });

  answerPage('writeon:exportFile', async function (_ev, payload) {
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
      defaultPath: ipcGuard.fileName(p.defaultName, 'export.' + (p.format || 'md')),
      filters: filters
    });

    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }

    var data = Array.isArray(p.bytes) ? Buffer.from(p.bytes) : String(p.content || '');
    return writeForPage(res.filePath, data) || { ok: true, canceled: false, filePath: res.filePath, exported: true };
  });

  answerPage('writeon:aiRequest', async function (_ev, payload) {
    var res = await requestForPage(payload);
    return { ok: res.ok, status: res.status, text: res.text };
  });

  answerPage('writeon:httpRequest', function (_ev, payload) {
    return requestForPage(payload);
  });

  answerPage('writeon:openExternal', async function (_ev, url) {
    if (navigation.isExternalUrl(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });

  answerPage('writeon:startLinkedinOAuth', function (_ev, payload) {
    var authUrl = payload.authUrl;
    var state = oauthCallback.stateOf(authUrl);
    if (!state) {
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
        var said = oauthCallback.answer(req.url, state);
        res.writeHead(said.status, { 'Content-Type': said.type });
        res.end(said.body);
        if (!said.result && !said.error) return; // not this sign-in's return: the wait goes on

        settled = true;
        if (timerId) clearTimeout(timerId);
        pendingOAuthServer = null;
        try { server.close(); } catch (_) {}
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.focus();
        }
        if (said.error) reject(new Error(said.error));
        else resolve(said.result);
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

  answerPage('writeon:readClipboardText', function () {
    return clipboard.readText();
  });

  answerPage('writeon:writeClipboardText', function (_ev, text) {
    clipboard.writeText(String(text == null ? '' : text));
    return true;
  });

  answerPage('writeon:showNativeContextMenu', function (_ev, payload) {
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

  answerPage('writeon:addSpellWord', function (_ev, word) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var clean = String(word || '').trim();
    if (!clean || !mainWindow.webContents.session || typeof mainWindow.webContents.session.addWordToSpellCheckerDictionary !== 'function') {
      return false;
    }
    return mainWindow.webContents.session.addWordToSpellCheckerDictionary(clean);
  });

  answerPage('writeon:setSpellcheck', function (_ev, enabled) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var next = Boolean(enabled);
    writeWindowPrefs({ spellcheck: next });
    if (mainWindow.webContents.session && typeof mainWindow.webContents.session.setSpellCheckerEnabled === 'function') {
      mainWindow.webContents.session.setSpellCheckerEnabled(next);
    }
    return next;
  });

  // The languages offered are the shipped dictionaries'; the choice is kept in window-prefs.json (EE-04).
  answerPage('writeon:spelling', function () {
    return { offered: spelling.offered(dictionaries), chosen: spelling.chosen(readWindowPrefs(), app.getLocale(), dictionaries) };
  });

  answerPage('writeon:setSpellLanguages', function (_ev, codes) {
    var next = spelling.clean(codes, dictionaries);
    if (next.length) writeWindowPrefs({ spellLanguages: next });
    return applySpellLanguages();
  });

  // Help › About Write_On (EL-12): the version and the licences of the files shipped beside the page.
  answerPage('writeon:about', function () {
    return about.aboutInfo(app.getVersion(), function (file) {
      return fs.readFileSync(path.join(APP_ROOT, file), 'utf8');
    });
  });

  // The page's menu bar (EL-11, ADR 0060): labels, shortcuts, command ids and ticks, kept only as
  // far as they are that (app-menu.js). Nothing in it is run: a command chosen goes back by its id.
  answerPage('writeon:setMenu', function (_ev, menu) {
    pageMenu = appMenu.clean(menu);
    buildAppMenu();
    return Boolean(pageMenu);
  });

  answerPage('writeon:windowAction', function (ev, req) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    var action = req && req.action;
    var p = (req && req.payload) || {};
    if (action === 'inspect' || action === 'reload') {
      // The developer's two (EL-13): the packaged app has neither.
      if (!DEVELOPER_TOOLS) return false;
      if (action === 'reload') mainWindow.webContents.reload();
      else mainWindow.webContents.inspectElement(Math.round(p.x || 0), Math.round(p.y || 0));
    } else if (action === 'print') {
      mainWindow.webContents.print();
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
        createWindow(mainWindow.getBounds()); // the old window closes when this one is shown
      }
    } else if (action === 'getWindowState') {
      var curPrefs = readWindowPrefs();
      return {
        frameless: windowOptions.menuBarHidden(curPrefs),
        isMaximized: mainWindow.isMaximized(),
        isFullScreen: mainWindow.isFullScreen(),
        look: windowOptions.pageLook(mainWindowOptions, windowLook),
        accent: windowLook.windows ? systemAccent() : null,
        systemDark: nativeTheme.shouldUseDarkColors,
        developer: DEVELOPER_TOOLS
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
      BrowserWindow.fromWebContents(ev.sender).close(); // the window asked in, while another takes its place
    } else if (action === 'openRecent') {
      // The page's File menu (fq-43): Open Recent's own menu, drawn and answered here. The page gives
      // only a place and is told nothing of the list (ADR 0057).
      popupRecent(p);
    } else if (action === 'zoomIn') {
      return zoomBy(1);
    } else if (action === 'zoomOut') {
      return zoomBy(-1);
    } else if (action === 'resetZoom') {
      return zoomBy(0);
    } else if (action === 'goalProgress') {
      // The day's goal on the taskbar icon (EE-05): a fraction is all the page says; anything
      // else (the goal met, the goal bar off) clears the bar.
      mainWindow.setProgressBar(windowOptions.progressValue(p.fraction));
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
  limitSession(electron.session.defaultSession);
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
