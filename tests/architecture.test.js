'use strict';

// Architecture rules (docs/QUALITY.md, "Architecture"; MUAM's architecture tests in spirit).
// Each rule says what it protects; an exception names its reason.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var Linter = require('eslint').Linter;
var build = require('../scripts/build-single-html.js');

var ROOT = path.resolve(__dirname, '..');
var read = function (rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); };

var BROWSER_GLOBALS = ['document', 'window', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'location'];

// The logic modules: pure, so they run and are tested in Node. Only app.js (the UI) and audio.js
// (Web Audio) work with the browser. The one exception is the network transport, which falls back to
// window.electronAPI / window.scriptableAPI / fetch when no transport is passed in (ADR 0040).
var LOGIC_MODULES = {
  'src/transport.js': ['window', 'fetch', 'location'], // AI providers, Ghost and LinkedIn (and its local relay)
  'src/core.js': [],
  'src/shown-images.js': [],
  'src/ai-providers.js': [], // the network is transport.js
  'src/publishing.js': [], // the network is transport.js
  'src/spellcheck.js': [],
  'src/storage-policy.js': [],
  'src/windows.js': [],
  'src/device-db.js': [], // the page passes in its IndexedDB
  'src/damaged.js': [],
  'src/file-status.js': [],
  'src/lab.js': [],
  'src/welcome.js': [],
  'src/docx.js': [],
  'src/latex.js': [],
  'src/offline-takes.js': [],
  'src/style-guides.js': [],
  'src/quotes.js': [],
  'src/words.js': [],
  'src/days.js': [],
  'src/inline-runs.js': [],
  'src/part-format.js': [],
  'src/format-marks.js': [],
  'src/phrase-pattern.js': [],
  'src/toolbar.js': [],
  'src/drafts.js': [],
  'src/draft-lists.js': [],
  'src/finish.js': [],
  'src/drops.js': [],
  'src/clips.js': [],
  'src/word-places.js': [], // the page's nodes are passed in
  'src/overflow-bin.js': [],
  'src/overflow-cards.js': [],
  'src/source-cards.js': [],
  'src/folders.js': [],
  'src/tags.js': [],
  'src/commands.js': [],
  'src/find.js': [],
  'src/alternatives.js': [],
  'src/settings-view.js': [],
  'src/settings.js': [],
  'src/consistency.js': [],
  'src/articles.js': [],
  'src/slips.js': [],
  'src/phrase-lists.js': [],
  'src/watch-list.js': [],
  'src/brief.js': [],
  'src/claims.js': [],
  'src/experiments.js': [],
  'src/estimates.js': [],
  'src/readers.js': [],
  'src/channels.js': [],
  'src/marketing-checks.js': [],
  'src/jargon.js': [],
  'src/channel-preview.js': [],
  'src/marketing-laws.js': [],
  'src/law-week.js': [],
  'src/prompt-cards.js': [],
  'src/piece-kinds.js': [],
  'src/strategy.js': [],
  'src/shelves.js': [],
  'src/problem-log.js': [],
  'src/positioning.js': [],
  'src/positioning-laws.js': [],
  'src/ladder.js': [],
  'src/skim.js': [],
  'src/review-ink.js': [],
  'src/show-words.js': [],
  'src/rhythm.js': [],
  'src/readability.js': [],
  'src/repeats.js': [],
  'src/read-aloud.js': [],
  'src/preflight.js': [],
  'src/notes.js': [],
  'src/critic-markup.js': [],
  'src/critic-plain.js': [], // the export with no tags, 1.0.1's code (ADR 0092)
  'src/critic-marks.js': [], // where a reviewer's marks are in a text (ADR 0079)
  'src/critic-tags.js': [], // the tags the export puts after the writer's own pieces (ADR 0092)
  'src/critic-tagged.js': [], // a tagged file read, and proved to be the draft (ADR 0092)
  'src/critic-file.js': [], // which way a file is read (ADR 0092)
  'src/critic-own.js': [], // those pieces found again in a file (ADR 0092)
  'src/critic-place.js': [], // where a mark that can't be read is left (ADR 0079)
  'src/critic-read.js': [], // a reviewer's CriticMarkup read back in (ADR 0079)
  'src/review-marks.js': [], // which takes and ghosts are the reviewer's, while the page is open (ADR 0079)
  'src/browser-files.js': [], // the browser's two pickers are passed in (ADR 0078)
  'src/lab-view.js': [],
  'src/focus-view.js': [],
  'src/line-nav.js': [],
  'src/focus-loop.js': [], // the place, its controls and the focus are passed in
  'src/page-keys.js': [],
  'src/thesaurus.js': [],
  'src/thesaurus-data.js': [],
  'src/links.js': [],
  'src/md-formats.js': [],
  'src/emphasis.js': [],
  'src/md-import.js': [],
  'src/md-sections.js': [],
  'src/view-mode.js': [],
  'src/writing-log.js': [],
  'src/writing-chain.js': [],
  'src/sprints.js': [],
  'src/milestones.js': [],
  'src/left-off.js': [],
  'src/starting.js': [],
  'src/todays-ink.js': [],
  'src/starter.js': [],
  'src/account-holds.js': [], // what the account holds, in words (HE-06); the names of keys only
  'src/account.js': [], // fetch and the browser's passkeys are passed in (the hosted app's sign-in, ADR 0006)
  'src/sync.js': [], // the API client is passed in (the hosted app's drafts sync, ADR 0006)
  'src/synced-lists.js': [], // the six synced lists, apart from their screens (the cut, P2; ADR 0094)
  'src/shelf-sync.js': [], // the API client is passed in (the shelves' sync, ADR 0015)
  'src/history.js': [], // the API client is passed in (the hosted app's history, ADR 0006)
  'src/source-text.js': [],
  'src/snapshots.js': [],
  'src/outline.js': [],
  'src/feedback-only.js': [],
  'src/readers-report.js': [],
  'src/ai-options.js': [],
  'src/readwise.js': [], // the API client is passed in (the hosted app's Readwise connection, ADR 0070)
  'src/ai-keys.js': [], // the API client is passed in (the hosted app's stored AI keys and relay, ADR 0006)
  'src/ai-choice.js': [], // the API client is passed in (the AI choice kept with the account, ADR 0016)
  'src/azure-openai.js': [], // Azure OpenAI's URLs and endpoint rule (W15); ai-providers.js and ai-keys.js call it
  'src/goals-sync.js': [], // the API client is passed in (Goals & habits kept with the account, ADR 0017)
  'src/whose.js': [], // whose the drafts on a device are, from the sync books (ADR 0086)
  'src/log-sync.js': [], // the API client is passed in (the writing log added up across devices, ADR 0017)
  'src/pages.js': [], // the API client is passed in (publishing a draft as a Write_On page, ADR 0023)
  'src/storage-words.js': [],
  'src/drawings.js': [],
  'src/board.js': [],
  'src/tour.js': [],
  'src/tutorial.js': [],
  'src/full-screen.js': [],
  'src/boot.js': [], // the document and the window are passed in (the page before its script, stream #21)
  'src/typing-pause.js': [], // setTimeout and clearTimeout are passed in (ED-03)
  'src/backups.js': [],
  'src/typewriter.js': [],
  'src/quiet-page.js': [], // the clock is passed in (ADR 0068)
  'src/arrival.js': [], // the address and the place are passed in (ADR 0072)
  'src/tables.js': [], // a pipe table read, written and exported (ADR 0053)
  'src/citations.js': [], // Pandoc's citations read and written (ADR 0055)
  'src/bibtex.js': [], // a draft's references read from BibTeX (ADR 0055)
  'src/references.js': [], // (Author, year), the reference list and the .md's section (ADR 0055)
  'src/bytes.js': [],
  'src/latex-bundle.js': [], // fetch and the API client are passed in (the hosted app's PDF, ADR 0006)
  'electron/navigation.js': [],
  'electron/window-options.js': [],
  'electron/ipc-guard.js': [],
  'electron/bridge-calls.js': [], // the calling frame is passed in (ADR 0087)
  'electron/net-request.js': [], // http, https and the look-up of names are passed in (ADR 0087)
  'electron/oauth-callback.js': [],
  'electron/launch.js': [], // a launch's arguments are passed in (ADR 0043)
  'electron/spelling.js': [], // the file system and the folders are passed in (ADR 0051)
  'electron/about.js': [], // the version and a reader of the shipped files are passed in (ADR 0051)
  'electron/recent-files.js': [], // the stored list is passed in (ADR 0057)
  'electron/disk-check.js': [], // the file system is passed in (ADR 0057)
  'electron/app-menu.js': [], // the page's menu, as data, and main's own items are passed in (ADR 0060)
  'src/menu-bar.js': [] // the desktop app's menu bar, described from the registry (ADR 0060)
};

/** The browser globals a module refers to (real references, not words in strings). */
function browserGlobalsUsed(rel) {
  var linter = new Linter({ configType: 'flat' });
  var messages = linter.verify(read(rel), [{
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs' },
    rules: { 'no-restricted-globals': ['error'].concat(BROWSER_GLOBALS) }
  }], rel);
  var found = new Set();
  messages.forEach(function (m) {
    if (m.fatal) throw new Error(rel + ':' + m.line + ' ' + m.message);
    var name = /'(\w+)'/.exec(m.message);
    if (name) found.add(name[1]);
  });
  return Array.from(found).sort();
}

test('logic modules use no browser globals beyond their listed transport exceptions', function () {
  Object.keys(LOGIC_MODULES).forEach(function (rel) {
    assert.deepEqual(browserGlobalsUsed(rel), LOGIC_MODULES[rel].slice().sort(), rel);
  });
});

test('every source module is in the build, in a load order that exists', function () {
  var onDisk = fs.readdirSync(path.join(ROOT, 'src')).filter(function (n) { return n.endsWith('.js'); }).sort();
  assert.deepEqual(build.SOURCE_SCRIPTS.slice().sort(), onDisk, 'scripts/build-single-html.js SOURCE_SCRIPTS');
  assert.equal(build.SOURCE_SCRIPTS[build.SOURCE_SCRIPTS.length - 1], 'app.js', 'the UI loads last, after what it uses');
});

// The UI parts (docs/adr/0037-a-ui-part-per-place.md): one src/<place>-ui.js per place a writer
// sees, installed by app.js with the app context. They work with the page, as app.js does.
var UI_PARTS = fs.readdirSync(path.join(ROOT, 'src')).filter(function (n) { return /-ui\.js$/.test(n); });

test('each UI part registers WriteOn…Ui = { install } and loads before app.js, which installs it', function () {
  assert.ok(UI_PARTS.indexOf('keep-writing-ui.js') !== -1, 'the Keep-writing place is a UI part');
  var app = read('src/app.js');
  UI_PARTS.forEach(function (name) {
    var global = /root\.(WriteOn\w+Ui) = \{ install: install \};/.exec(read('src/' + name));
    assert.ok(global, name + ' registers root.WriteOn…Ui = { install: install }');
    assert.ok(build.SOURCE_SCRIPTS.indexOf(name) < build.SOURCE_SCRIPTS.indexOf('app.js'), name + ' loads before app.js');
    assert.match(app, new RegExp('globalThis\\.' + global[1] + '\\.install\\(appContext\\)'), 'app.js installs ' + name);
  });
});

test('the page\'s blocks are installed before every other part, which may keep renderPageBlocks and renderSingleBlock', function () {
  var first = /globalThis\.(WriteOn\w+Ui)\.install\(appContext\)/.exec(read('src/app.js'));
  assert.equal(first[1], 'WriteOnPageBlocksUi');
});

test('every logic module is listed above, so a new module gets a rule', function () {
  var ui = ['src/app.js', 'src/audio.js'].concat(UI_PARTS.map(function (n) { return 'src/' + n; }));
  var wiring = ['electron/main.js', 'electron/preload.js'];
  var all = ['src', 'electron'].reduce(function (acc, dir) {
    return acc.concat(fs.readdirSync(path.join(ROOT, dir)).filter(function (n) { return n.endsWith('.js'); }).map(function (n) { return dir + '/' + n; }));
  }, []);
  var unlisted = all.filter(function (rel) {
    return !(rel in LOGIC_MODULES) && ui.indexOf(rel) === -1 && wiring.indexOf(rel) === -1;
  });
  assert.deepEqual(unlisted, []);
});

test('the committed write_on.html is a fresh build of src/ (run npm run build:html)', function () {
  assert.ok(read('write_on.html') === build.buildHtmlString(), 'write_on.html is stale: run npm run build:html and commit it');
});

// The published pages' shell (docs/adr/0054 as amended, stream #259 Q5): one source, the server's file. The build
// copies it whole, so the preview before publishing is made in the browser by the code the server makes pages with.
test('the built page carries the server\'s own pages shell, byte for byte, and nothing else of the server\'s', function () {
  var html = read('write_on.html');
  var shell = read('server/lib/page-shell.js');
  assert.equal(html.split(shell).length - 1, 1, 'server/lib/page-shell.js, whole, once: run npm run build:html after changing it');
  assert.doesNotMatch(shell, /\brequire\(/, 'it stands alone: a copy of it runs in the page');
  var build_ = read('scripts/build-single-html.js');
  assert.deepEqual(build_.match(/'server'[^)]*\)/g), ["'server', 'lib', 'page-shell.js')"], 'the build reads that one file of the server\'s');
  fs.readdirSync(path.join(ROOT, 'src')).filter(function (n) { return n.endsWith('.js'); }).forEach(function (name) {
    assert.doesNotMatch(read('src/' + name), /require\([^)]*server/, name + ' never requires the server: the shell is passed in');
  });
});

test('the built page loads nothing from the network', function () {
  var html = read('write_on.html');
  assert.doesNotMatch(html, /<script[^>]+src\s*=/i);
  assert.doesNotMatch(html, /<link[^>]+href\s*=\s*["']https?:/i);
});

// The drawing bundle (docs/adr/0044) is built apart from the page and loaded only when a drawing
// is opened. The page stays plain JavaScript: nothing it is built from, nor the desktop app, the
// server or the build of write_on.html, reaches React, Excalidraw or the bundle's sources.
test('the page, the desktop app and the server never import the drawing bundle or what it is built from', function () {
  var FORBIDDEN = /(?:require\(\s*|from\s+|import\s*\(?\s*)['"](?:react|react-dom|@excalidraw|esbuild|[^'"]*drawing-src|[^'"]*write-on-drawing)[/'"]/;
  var problems = [];
  ['src', 'electron', 'server', 'server/lib'].forEach(function (dir) {
    fs.readdirSync(path.join(ROOT, dir)).filter(function (name) { return /\.(js|html)$/.test(name); }).forEach(function (name) {
      if (FORBIDDEN.test(read(dir + '/' + name))) problems.push(dir + '/' + name);
    });
  });
  if (FORBIDDEN.test(read('scripts/build-single-html.js'))) problems.push('scripts/build-single-html.js');
  assert.deepEqual(problems, []);
  assert.match('var React = require("react");', FORBIDDEN, 'the rule catches a require');
  assert.match("import { Excalidraw } from '@excalidraw/excalidraw';", FORBIDDEN, 'and an import');
  var page = read('write_on.html');
  assert.ok(!page.includes(read('drawing/write-on-drawing.js').slice(0, 400)), 'the bundle is not inside write_on.html');
  assert.doesNotMatch(page, /<script[^>]+src=/i, 'the page names no script file in its markup: the bundle is asked for only when a drawing is opened');
});

test('the drawing bundle\'s sources import only React, Excalidraw and each other, never the page\'s modules', function () {
  var allowed = ['react', 'react-dom/client', '@excalidraw/excalidraw', '@excalidraw/excalidraw/index.css'];
  var problems = [];
  fs.readdirSync(path.join(ROOT, 'drawing-src')).filter(function (name) { return /\.js$/.test(name); }).forEach(function (name) {
    var source = read('drawing-src/' + name);
    assert.doesNotMatch(source, /require\(/, name + ' is an ES module');
    (source.match(/from\s+['"][^'"]+['"]/g) || []).forEach(function (spec) {
      var target = spec.replace(/from\s+['"]|['"]$/g, '');
      if (allowed.indexOf(target) === -1 && !/^\.\/[a-z-]+\.js$/.test(target)) problems.push(name + ': ' + target);
    });
  });
  assert.deepEqual(problems, []);
});

test('the Electron window keeps the renderer isolated and its navigation limited', function () {
  var main = read('electron/main.js');
  assert.match(main, /contextIsolation:\s*true/);
  assert.match(main, /nodeIntegration:\s*false/);
  assert.doesNotMatch(main, /sandbox:\s*false|webSecurity:\s*false|enableRemoteModule|allowRunningInsecureContent:\s*true/);
  assert.match(main, /setWindowOpenHandler\(/, 'new windows go through navigation.js');
  assert.match(main, /'will-navigate'/, 'navigation goes through navigation.js');
  // ADR 0087: the window's settings are stated, every call goes through bridge-calls.js, and every request through net-request.js.
  assert.match(main, /sandbox:\s*true/);
  assert.match(main, /webviewTag:\s*false/);
  assert.match(main, /'will-frame-navigate'/);
  assert.match(main, /setPermissionRequestHandler\(/);
  assert.match(main, /setPermissionCheckHandler\(/);
  assert.match(main, /'will-download'/);
  assert.equal(main.split(/ipcMain\.(?:handle|on)\w*\(/).length, 2, 'main takes calls in one place, answerPage');
  assert.match(main, /bridgeCalls\.refusal\(channel, ev\.senderFrame, payload, APP_URL\)/);
  assert.doesNotMatch(main, /\bfetch\(|https?\.(?:request|get)\(/, 'main sends requests only through net-request.js');
  assert.match(main, /app\.requestSingleInstanceLock\(\)/, 'one copy only (EL-01, ADR 0043)');
  // ADR 0057: the page names no path to be shown in its folder or read again, and never touches Open Recent.
  assert.match(main, /answerPage\('writeon:showInFolder', function \(\) \{/, 'Show in folder takes no path from the page');
  assert.match(main, /answerPage\('writeon:loadChangedFile', function \(\) \{/, 'Load takes no path from the page');
  assert.equal(main.split('shell.showItemInFolder(').length, 2, 'one place shows a file in its folder');
  assert.match(main, /shell\.showItemInFolder\(filePath\)/);
  assert.doesNotMatch(main, /answerPage\('writeon:[^']*[Rr]ecent/, 'no channel reads or changes Open Recent');
  // ADR 0057's amendment of 25 December 2026: a listed path is trusted for reading, by main's own list, and never approved for Save by being read.
  assert.match(main, /diskCheck\.createKnownFiles\(fs, function \(filePath\) \{\s*return recentFiles\.entry\(recentList\(\), filePath, FOLDS_CASE\);\s*\}\)/, 'what is listed is asked of main\'s own stored list');
  assert.match(main, /if \(!readingOnly\) \{\s*approvedPaths\.approve\(filePath\);\s*noteFile\(filePath, content\);\s*\}/, 'a file read for reading only is not approved, and not noted as given');
  assert.equal(main.split('approvedPaths.approve(').length, 3, 'a path is approved in two places: a read at the writer\'s choice, and the Save dialog');
  assert.match(main, /readForPage\(changed\.filePath, !changed\.given\)/, 'Load of a listed file is for reading only');
  assert.equal(main.split('readingOnly').length, 4, 'and nothing else decides it');
  // ADR 0060: the page's menu bar reaches main as data, checked before it is drawn; main runs nothing of the page's.
  assert.doesNotMatch(main, /require\(['"]\.\.\/src\//, 'main requires nothing from src/');
  assert.match(main, /answerPage\('writeon:setMenu', function \(_ev, menu\) \{\s*pageMenu = appMenu\.clean\(menu\);/, 'the page\'s menu is cleaned as it arrives');
  assert.equal(main.split('appMenu.template(').length, 2, 'one place draws the menu bar, from the cleaned menu');
  assert.match(main, /appMenu\.template\(pageMenu, \{/);
  assert.doesNotMatch(main, /role:\s*'(undo|redo|reload|toggleDevTools)'/, 'Undo and Redo are the app\'s (EL-10); Reload and Developer Tools are app-menu.js\'s to offer or not (EL-13)');
  assert.doesNotMatch(read('electron/app-menu.js'), /role:\s*'(undo|redo)'/);
  var preload = read('electron/preload.js');
  assert.match(preload, /contextBridge\.exposeInMainWorld\('electronAPI'/);
  assert.doesNotMatch(preload, /window\.\w+\s*=|globalThis\.\w+\s*=/, 'the preload exposes only through contextBridge');
  assert.doesNotMatch(preload, /recent/i, 'the bridge has no way to Open Recent');
  assert.match(preload, /invoke\('writeon:showInFolder'\)/, 'and passes no path to Show in folder');
});

test('Write_On\'s own packages grant no licence, and each lockfile says what its package file does', function () {
  ['', 'server/'].forEach(function (dir) {
    var own = JSON.parse(read(dir + 'package.json'));
    var locked = JSON.parse(read(dir + 'package-lock.json')).packages[''];
    assert.equal(own.license, 'UNLICENSED', dir + 'package.json');
    assert.equal(locked.license, own.license, dir + 'package-lock.json');
  });
});
