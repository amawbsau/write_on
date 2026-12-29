'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var execFileSync = require('child_process').execFileSync;
var icons = require('./generate-icons.js');
var singleBuilder = require('./build-single-html.js');
var drawingBuilder = require('./build-drawing.js');
var pagePolicy = require('./page-policy.js');

/**
 * The offline cache's name, from the page it holds: a new build is a new cache, so an installed
 * home-screen app replaces the old one on its next launch (the worker serves from the cache first).
 */
function cacheName(pageHtml, drawingSha) {
  return 'write-on-ipad-' + crypto.createHash('sha256').update(pageHtml).update(drawingSha || '').digest('hex').slice(0, 12);
}

/**
 * The offline worker. `drawingSha` is the drawing bundle's (docs/adr/0044): the bundle is cached
 * with the page at install, so a drawing opens offline, and a new bundle is a new cache.
 */
function buildServiceWorkerSource(pageHtml, drawingSha) {
  return [
    "/* drafti.ng Offline Service Worker for iPadOS PWA */",
    "var CACHE_NAME = '" + cacheName(pageHtml || '', drawingSha) + "';",
    "var ASSETS = [",
    "  './',",
    "  './index.html',",
    "  './manifest.webmanifest',",
    "  './icons/apple-touch-icon.png',",
    "  './icons/icon-192.png',",
    "  './icons/icon-512.png'" + (drawingSha ? ',' : ''),
  ].concat(drawingSha ? ["  './drawing/write-on-drawing.js'"] : [], [
    "];",
    "",
    "self.addEventListener('install', function (event) {",
    "  event.waitUntil(",
    "    caches.open(CACHE_NAME).then(function (cache) {",
    "      return cache.addAll(ASSETS);",
    "    }).then(function () {",
    "      return self.skipWaiting();",
    "    })",
    "  );",
    "});",
    "",
    "self.addEventListener('activate', function (event) {",
    "  event.waitUntil(",
    "    caches.keys().then(function (keys) {",
    "      return Promise.all(",
    "        keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) {",
    "          return caches.delete(k);",
    "        })",
    "      );",
    "    }).then(function () {",
    "      return self.clients.claim();",
    "    })",
    "  );",
    "});",
    "",
    "self.addEventListener('fetch', function (event) {",
    "  if (event.request.method !== 'GET') return;",
    "  if (new URL(event.request.url).pathname === '/__writeon_proxy') return; // the local relay's answers are never kept",
    "  event.respondWith(",
    "    caches.match(event.request).then(function (cached) {",
    "      if (cached) return cached;",
    "      return fetch(event.request).then(function (resp) {",
    "        if (resp && resp.status === 200 && resp.type === 'basic') {",
    "          var copy = resp.clone();",
    "          caches.open(CACHE_NAME).then(function (cache) {",
    "            cache.put(event.request, copy);",
    "          });",
    "        }",
    "        return resp;",
    "      }).catch(function () {",
    "        return caches.match('./index.html');",
    "      });",
    "    })",
    "  );",
    "});",
    ""
  ]).join('\n');
}

function buildReadmeContent() {
  return [
    '# Opening & Installing drafti.ng on an iPad',
    '',
    'drafti.ng works on iPad with finger touch, **Apple Pencil**, and **Magic Keyboard**, including full offline support and native **Share Sheet -> Save to Files** export for `.md`, `.docx`, and `.tex`.',
    '',
    '---',
    '',
    '## Option 1 — Quickest Way Over Wi-Fi (Safari / Home Screen App)',
    '',
    '1. On this computer, inside the `write-on` folder, run:',
    '   ```bash',
    '   npm run serve:ipad',
    '   ```',
    '2. Note the local Wi-Fi address printed in the terminal (for example `http://192.168.1.42:8080`).',
    '3. Open **Safari** on your iPad and visit that address.',
    '4. Tap Safari\'s **Share** icon -> **Add to Home Screen** to launch drafti.ng full-screen without browser bars.',
    '',
    'Publishing goes through a relay on the computer that answers only drafti.ng opened at one of the addresses printed.',
    '',
    '---',
    '',
    '## Option 2 — Full Airplane-Mode Offline Install (Recommended for Travel)',
    '',
    'Apple\'s iPadOS requires **HTTPS** (not `http://` over LAN) for Safari\'s background Service Worker offline cache to persist across reboots:',
    '',
    '1. Drop this entire `Write_On-ipad-pwa/` folder onto any free static HTTPS host — e.g. **Netlify Drop** (`https://app.netlify.com/drop`), **Cloudflare Pages**, or **GitHub Pages**.',
    '2. Open your HTTPS URL once in iPad **Safari**, wait 2 seconds, then tap **Share -> Add to Home Screen**.',
    '3. From then on, drafti.ng launches offline in Airplane Mode with your drafts stored locally in both `localStorage` and `IndexedDB`.',
    '',
    '**Updating:** put the new `Write_On-ipad-pwa/` folder where the old one was (same address). With the iPad online, open drafti.ng from the Home Screen, close it and open it again: the second launch is the new build. Your drafts stay; there is no need to remove and re-add the icon.',
    '',
    '---',
    '',
    '## Option 3 — Opening `write_on.html` Directly Without Any Server',
    '',
    'On iPadOS, tapping an `.html` file inside Apple\'s **Files** app opens Quick Look preview with JavaScript disabled (this is an iPadOS security sandbox limit). To open the standalone `write_on.html` directly offline:',
    '',
    '- **Via an iPad HTML Runner / Code Editor App:** Open `write_on.html` in an iPad app such as **Koder**, **Textastic**, **Working Copy**, or **Kodex** and tap its built-in Live Preview button.',
    '- **Via a 3-Action Apple Shortcut ("Open drafti.ng"):**',
    '  1. *Get File from Folder* (select `write_on.html` in iCloud Drive)',
    '  2. *Make Rich Text from HTML* / or *Base64 Encode* -> URL `data:text/html;charset=utf-8;base64,...`',
    '  3. *Open URLs* in Safari.',
    ''
  ].join('\n');
}

/** The home-screen app's files (page, manifest, icons, offline worker, README) in `outDir`, from the built write_on.html. */
function writePwaFiles(outDir) {
  var rootDir = path.resolve(__dirname, '..');
  var iconsDir = path.join(outDir, 'icons');
  var standalonePath = path.join(rootDir, 'write_on.html');

  if (!fs.existsSync(standalonePath)) {
    throw new Error('write_on.html missing — run build:html first.');
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(iconsDir, { recursive: true });

  icons.writeIconsToDir(iconsDir);

  var pwaHeadHtml = [
    '<link rel="manifest" href="./manifest.webmanifest" />',
    '  <link id="woFaviconLight" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: light)" href="' + icons.getInlineSvgFaviconDataUri('light') + '" />',
    '  <link id="woFaviconDark" rel="icon" type="image/svg+xml" media="(prefers-color-scheme: dark)" href="' + icons.getInlineSvgFaviconDataUri('dark') + '" />',
    '  <link id="woFavicon" rel="icon" type="image/svg+xml" href="' + icons.getInlineSvgFaviconDataUri() + '" />',
    '  <link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png" />',
    '  <link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png" />'
  ].join('\n');

  var pwaHtml = pagePolicy.byHash(singleBuilder.buildHtmlString(pwaHeadHtml, { ownIcons: true }));
  fs.writeFileSync(path.join(outDir, 'index.html'), pwaHtml, 'utf8');
  pagePolicy.writeShipped(standalonePath, path.join(outDir, 'write_on.html'));

  var manifest = {
    name: 'Write_On — Alternative Control Writing Studio',
    short_name: 'Write_On',
    description: 'Alternative control, ghosting, overflow stashing, 7 editorial style guides, and clean .docx/.tex/.md export.',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    background_color: '#faf8f5',
    theme_color: '#faf8f5',
    icons: [
      { src: './icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
      { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
    ]
  };
  fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  // The drawing bundle beside the page, from the committed drawing/ (docs/adr/0044).
  drawingBuilder.copyDrawing(path.join(outDir, 'drawing'));
  var drawingSha = JSON.parse(fs.readFileSync(path.join(drawingBuilder.OUT_DIR, 'manifest.json'), 'utf8')).sha256;
  fs.writeFileSync(path.join(outDir, 'sw.js'), buildServiceWorkerSource(pwaHtml, drawingSha), 'utf8');
  fs.writeFileSync(path.join(outDir, 'README-iPad.md'), buildReadmeContent(), 'utf8');
}

function buildIpadPwa() {
  var distDir = path.join(path.resolve(__dirname, '..'), 'dist');
  var outDir = path.join(distDir, 'Write_On-ipad-pwa');
  writePwaFiles(outDir);

  var zipPath = path.join(distDir, 'Write_On-ipad-pwa.zip');
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }
  execFileSync('python3', ['-m', 'zipfile', '-c', 'Write_On-ipad-pwa.zip', 'Write_On-ipad-pwa'], {
    cwd: distDir,
    stdio: 'inherit'
  });

  console.log('Built iPad PWA bundle:', outDir);
  console.log('Created portable iPad archive:', zipPath);
}

if (require.main === module) {
  buildIpadPwa();
}

module.exports = {
  buildIpadPwa: buildIpadPwa,
  writePwaFiles: writePwaFiles,
  cacheName: cacheName,
  buildServiceWorkerSource: buildServiceWorkerSource
};
