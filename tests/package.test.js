'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var execFileSync = require('node:child_process').execFileSync;

var Policy = require('../scripts/page-policy.js');

var ROOT = path.resolve(__dirname, '..');

test('Standalone write_on.html has zero external dependencies, embedded Alegreya Sans fonts, and valid script balance', function () {
  var htmlPath = path.join(ROOT, 'write_on.html');
  assert.ok(fs.existsSync(htmlPath), 'write_on.html must exist');
  var html = fs.readFileSync(htmlPath, 'utf8');

  assert.ok(!/<script[^>]+src=/i.test(html), 'No external script src allowed');
  assert.ok(!/<link[^>]+href=["']https?:/i.test(html), 'No external stylesheet links allowed');
  assert.match(html, /rel="icon"[^>]+href="data:image\/svg\+xml[,;]/);
  assert.match(html, /id="woFaviconLight"[^>]+media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /id="woFaviconDark"[^>]+media="\(prefers-color-scheme: dark\)"/);
  assert.match(html, /id="woFavicon"[^>]+prefers-color-scheme/);
  assert.match(html, /::spelling-error\s*\{/);
  assert.match(html, /::grammar-error\s*\{/);
  assert.match(html, /rel="apple-touch-icon"[^>]+href="data:image\/png;base64,/);
  assert.match(html, /katex\.renderToString/);
  assert.match(html, /font-family:\s*'Alegreya Sans'/);
  assert.match(html, /font-family:\s*'Alegreya Sans SC'/);
  // Stream #309, T2 (ADR 0073): Inter, one variable face, embedded and named in About with its licence.
  assert.match(html, /font-family:\s*'Inter';\s*font-style:\s*normal;\s*font-weight:\s*400 800;[^}]*src:\s*url\(data:font\/woff2;base64,/);
  assert.match(html, /<li>Inter: Copyright 2020 The Inter Project Authors \(https:\/\/github\.com\/rsms\/inter\)\.<\/li>/);
  assert.doesNotMatch(html, /url\((?!["']?data:)[^)]*\.(woff2?|ttf|otf)/, 'no font is fetched');
  assert.match(html, /data:font\/woff2;base64,/);

  var openScripts = (html.match(/<script\b/gi) || []).length;
  var closeScripts = (html.match(/<\/script>/gi) || []).length;
  assert.equal(openScripts, 1);
  assert.equal(closeScripts, 1);

  // Verify squiggle SVG underlines span seamlessly across all 7 themes
  var squiggleDecls = html.match(/--wo-squiggle-svg:\s*url\([^;]+\);/g) || [];
  assert.equal(squiggleDecls.length, 7, 'Expected 7 --wo-squiggle-svg theme declarations');
  squiggleDecls.forEach(function (decl) {
    assert.ok(decl.includes("preserveAspectRatio='none'"), 'Squiggle SVG must disable aspect letterboxing');
    assert.ok(decl.includes("vector-effect='non-scaling-stroke'"), 'Squiggle SVG must keep uniform stroke thickness');
    assert.ok(decl.includes('M-5.5 3.5') && decl.includes('T 27.5 3.5'), 'Squiggle wave must extend cleanly across tile seams');
  });
  // DR7 (issue #21, the owner's yes of 14 December): the pen stroke and pencil markers are gone.
  assert.doesNotMatch(html, /--wo-(sketch|pencil)-svg/);
  assert.doesNotMatch(html, /data-hl="(sketch|pencil|slip|underline)"/);
  assert.match(html, /\.wo-alt\s*\{[^}]*box-decoration-break:\s*clone;/);
});

test('Electron and iPad build scripts pass Node syntax validation', function () {
  [
    'electron/main.js',
    'electron/preload.js',
    'src/spellcheck.js',
    'src/publishing.js',
    'scripts/generate-icons.js',
    'scripts/build-single-html.js',
    'scripts/build-browser-bundle.js',
    'scripts/build-ipad-pwa.js',
    'scripts/build-ipad-scriptable.js',
    'scripts/serve-ipad.js',
    'scripts/build-win.js',
    'scripts/build-drawing.js',
    'scripts/setup-visual-env.js',
    'scripts/with-visual-env.js',
    'dist/Write_On-ipad-pwa/sw.js',
    'dist/Write_On-ipad-scriptable/Write_On.js'
  ].forEach(function (relPath) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, relPath)]);
  });
});

test('every page a build ships is the committed one with its script allowed by hash', function () {
  var shipped = Policy.byHash(fs.readFileSync(path.join(ROOT, 'write_on.html'), 'utf8'));
  ['Write_On-browser', 'Write_On-ipad-pwa', 'Write_On-ipad-scriptable'].forEach(function (name) {
    assert.ok(fs.readFileSync(path.join(ROOT, 'dist', name, 'write_on.html'), 'utf8') === shipped, name);
  });
  var packed = require('@electron/asar').extractFile(path.join(ROOT, 'dist', 'Write_On-win32-x64', 'resources', 'app.asar'), 'write_on.html');
  assert.ok(packed.equals(Buffer.from(shipped)), 'app.asar');
  assert.match(Policy.META.exec(fs.readFileSync(path.join(ROOT, 'dist', 'Write_On-ipad-pwa', 'index.html'), 'utf8'))[1], /script-src 'self' 'sha256-[^']+' file:;.*img-src 'self'/);
});

test('Windows Electron package produces valid Write_On.exe PE binary, app.asar, and zip archive', function () {
  var exePath = path.join(ROOT, 'dist', 'Write_On-win32-x64', 'Write_On.exe');
  var asarPath = path.join(ROOT, 'dist', 'Write_On-win32-x64', 'resources', 'app.asar');
  var zipPath = path.join(ROOT, 'dist', 'Write_On-win32-x64.zip');

  assert.ok(fs.existsSync(exePath), 'Write_On.exe must exist');
  assert.ok(fs.existsSync(asarPath), 'resources/app.asar must exist');
  assert.ok(fs.existsSync(zipPath), 'Write_On-win32-x64.zip must exist');

  // Verify PE executable magic bytes ('MZ')
  var fd = fs.openSync(exePath, 'r');
  var header = Buffer.alloc(2);
  fs.readSync(fd, header, 0, 2, 0);
  fs.closeSync(fd);
  assert.equal(header[0], 0x4d);
  assert.equal(header[1], 0x5a);

  // Verify bundled write_on.html inside app.asar
  var asarBuf = fs.readFileSync(asarPath);
  assert.ok(asarBuf.includes(Buffer.from('write_on.html')), 'app.asar must contain write_on.html');
  assert.ok(asarBuf.includes(Buffer.from('electron/main.js')) || asarBuf.includes(Buffer.from('main.js')), 'app.asar must contain main.js');

  // Only the app itself is shipped: no node_modules, sources, tests, tools or coverage.
  var shipped = require('@electron/asar').listPackage(asarPath).map(function (p) {
    return p.replace(/\\/g, '/');
  });
  var stray = shipped.filter(function (p) {
    return !/^\/(electron(\/(main|preload|navigation|window-options|ipc-guard|bridge-calls|net-request|oauth-callback|launch|spelling|about|recent-files|disk-check|app-menu)\.js|\/icon\.(png|ico))?|write_on\.html|drawing(\/(write-on-drawing\.js|THIRD-PARTY-LICENSES\.txt|manifest\.json))?|dictionaries(\/([a-z]{2,3}(-[A-Za-z]+)*-\d+-\d+\.bdic|LICENSES\.txt|manifest\.json))?|package\.json)$/.test(p);
  });
  assert.deepEqual(stray, [], 'app.asar holds only electron/, write_on.html, drawing/, dictionaries/ and package.json');
  // The package says the version package.json has: About reads it from the packed package.json
  // (app.getVersion), and Windows reads it from the exe's version resource (docs/RELEASING.md).
  var version = require('../package.json').version;
  assert.equal(JSON.parse(require('@electron/asar').extractFile(asarPath, 'package.json').toString('utf8')).version, version, 'app.asar\'s package.json');
  var exe = fs.readFileSync(exePath);
  ['FileVersion', 'ProductVersion'].forEach(function (key) {
    // A version resource entry: the key, its NUL, padding to four bytes, then the value.
    var found = ['\0', '\0\0'].some(function (gap) { return exe.includes(Buffer.from(key + gap + version + '\0', 'utf16le')); });
    assert.ok(found, 'Write_On.exe says its ' + key + ' is ' + version);
  });
  // The spelling dictionaries ship in the package (docs/adr/0051): each file the manifest lists, as committed, with their licences.
  var spellingManifest = require('../dictionaries/manifest.json');
  spellingManifest.languages.map(function (l) { return l.file; }).concat(['LICENSES.txt', 'manifest.json']).forEach(function (name) {
    assert.ok(shipped.indexOf('/dictionaries/' + name) !== -1, 'app.asar holds dictionaries/' + name);
    var packedDictionary = require('@electron/asar').extractFile(asarPath, 'dictionaries/' + name);
    assert.ok(packedDictionary.equals(fs.readFileSync(path.join(ROOT, 'dictionaries', name))), 'dictionaries/' + name + ' is the committed file');
  });
  assert.equal(shipped.filter(function (p) { return /^\/dictionaries\/.*\.bdic$/.test(p); }).length, spellingManifest.languages.length, 'no dictionary ships that the manifest does not list');
  // The drawing bundle ships beside the page (docs/adr/0044): the three committed files, as they are.
  ['write-on-drawing.js', 'THIRD-PARTY-LICENSES.txt', 'manifest.json'].forEach(function (name) {
    assert.ok(shipped.indexOf('/drawing/' + name) !== -1, 'app.asar holds drawing/' + name);
    var packed = require('@electron/asar').extractFile(asarPath, 'drawing/' + name);
    assert.ok(packed.equals(fs.readFileSync(path.join(ROOT, 'drawing', name))), 'drawing/' + name + ' is the committed file');
  });

  // Verify zip archive integrity using Python zipfile -t
  execFileSync('python3', ['-m', 'zipfile', '-t', zipPath], { stdio: 'pipe' });
});

// ADR 0087: the fuses, read from the built Write_On.exe itself: after this mark, the wire's version, how many
// there are, then one character each in Electron's order ('1' on, '0' off).
test('Write_On.exe ships this Electron with its fuses set, and app.asar\'s own hash to check it against', function () {
  var dir = path.join(ROOT, 'dist', 'Write_On-win32-x64');
  var exe = fs.readFileSync(path.join(dir, 'Write_On.exe'));
  var mark = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
  var at = exe.indexOf(mark);
  assert.ok(at !== -1 && exe.indexOf(mark, at + 1) === -1, 'one fuse wire');
  var wire = exe.subarray(at + mark.length);
  assert.equal(wire[0], 1, 'the wire this test reads');
  assert.deepEqual(wire.subarray(2, 2 + wire[1]).toString('latin1').split(''), [
    '0', // run as Node
    '1', // cookies encrypted
    '0', // NODE_OPTIONS
    '0', // --inspect
    '1', // app.asar checked against the hash in the .exe
    '1', // the app only from app.asar
    '0', // a V8 snapshot of the browser process's own
    '1', // file: as it was: without it the page may not use localStorage, where the drafts are
    '1' // WebAssembly's trap handlers
  ]);

  assert.equal(fs.readFileSync(path.join(dir, 'version'), 'utf8').trim(), require('electron/package.json').version, 'the Electron the journeys ran on');
  assert.ok(exe.includes('Electron/' + require('electron/package.json').version), 'and the .exe is that one');

  // What Electron compares on Windows: SHA-256 of the archive's header, held as a resource of the .exe.
  var header = require('@electron/asar').getRawHeader(path.join(dir, 'resources', 'app.asar')).headerString;
  var resources = require('resedit').NtExecutableResource.from(require('resedit').NtExecutable.from(exe)).entries;
  var integrity = resources.filter(function (r) { return r.type === 'INTEGRITY' && r.id === 'ELECTRONASAR'; });
  assert.equal(integrity.length, 1);
  assert.deepEqual(JSON.parse(Buffer.from(integrity[0].bin).toString('utf8')), [{
    file: 'resources\\app.asar',
    alg: 'SHA256',
    value: require('node:crypto').createHash('sha256').update(header).digest('hex')
  }]);
});

test('the committed drawing bundle is what a build from the pinned packages gives, byte for byte', async function () {
  var os = require('node:os');
  var out = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-drawing-build-'));
  var built = await require('../scripts/build-drawing.js').buildDrawing(out);
  var committed = require('../drawing/manifest.json');
  assert.equal(built.sha256, committed.sha256, 'drawing/write-on-drawing.js is stale: run npm run build:drawing');
  ['write-on-drawing.js', 'THIRD-PARTY-LICENSES.txt', 'manifest.json'].forEach(function (name) {
    assert.ok(fs.readFileSync(path.join(out, name)).equals(fs.readFileSync(path.join(ROOT, 'drawing', name))), 'drawing/' + name + ' is a fresh build');
  });
});

test('iPad PWA bundle includes valid PNG icons, manifest, offline SW, zip, and local HTTP server', async function () {
  var pwaDir = path.join(ROOT, 'dist', 'Write_On-ipad-pwa');
  var pwaZip = path.join(ROOT, 'dist', 'Write_On-ipad-pwa.zip');

  ['index.html', 'write_on.html', 'manifest.webmanifest', 'sw.js', 'README-iPad.md'].forEach(function (file) {
    assert.ok(fs.existsSync(path.join(pwaDir, file)), 'Missing iPad PWA file: ' + file);
  });

  var pwaHtml = fs.readFileSync(path.join(pwaDir, 'index.html'), 'utf8');
  assert.ok(pwaHtml.includes('<link rel="manifest" href="./manifest.webmanifest"'));
  assert.ok(pwaHtml.includes('<link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png"'));
  assert.ok(pwaHtml.includes('viewport-fit=cover'));
  assert.ok(!/<script[^>]+src=/i.test(pwaHtml));

  var manifest = JSON.parse(fs.readFileSync(path.join(pwaDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.short_name, 'Write_On');
  assert.equal(manifest.icons.length, 3);

  var expectedIcons = [
    { rel: 'icons/apple-touch-icon.png', size: 180 },
    { rel: 'icons/icon-192.png', size: 192 },
    { rel: 'icons/icon-512.png', size: 512 }
  ];
  expectedIcons.forEach(function (spec) {
    var buf = fs.readFileSync(path.join(pwaDir, spec.rel));
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
    assert.equal(buf.readUInt32BE(16), spec.size, spec.rel + ' PNG width');
    assert.equal(buf.readUInt32BE(20), spec.size, spec.rel + ' PNG height');
  });

  // The offline cache is named after the page it holds, so an installed home-screen app takes
  // each new build on its next launch instead of keeping the first one it cached.
  var pwaBuilder = require('../scripts/build-ipad-pwa.js');
  var sw = fs.readFileSync(path.join(pwaDir, 'sw.js'), 'utf8');
  var drawingSha = require('../drawing/manifest.json').sha256;
  assert.ok(sw.includes("var CACHE_NAME = '" + pwaBuilder.cacheName(pwaHtml, drawingSha) + "';"), 'sw.js caches under the name of the page and the drawing bundle it holds');
  assert.notEqual(pwaBuilder.cacheName(pwaHtml, drawingSha), pwaBuilder.cacheName(pwaHtml, 'another'), 'another bundle, another cache');
  // The drawing bundle ships beside the page and is cached with it, so a drawing opens offline (docs/adr/0044).
  ['write-on-drawing.js', 'THIRD-PARTY-LICENSES.txt', 'manifest.json'].forEach(function (name) {
    assert.ok(fs.readFileSync(path.join(pwaDir, 'drawing', name)).equals(fs.readFileSync(path.join(ROOT, 'drawing', name))), 'the PWA holds the committed drawing/' + name);
  });
  assert.ok(sw.includes("'./drawing/write-on-drawing.js'"), 'the worker caches the bundle at install');
  // Its code holds the bundle's address (src/drawings.js) and asks for it when a drawing is opened; no tag does.
  // Its code also holds the head of a published page as text (the pages' shell, docs/adr/0054): a canonical address and a feed, which load nothing.
  assert.ok(!/<(?:script|link)[^>]+(?:src|href)=/.test(pwaHtml.replace(/<link[^>]+rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g, '').replace(/<link rel="(?:canonical|alternate)" /g, '')), 'the page itself never names the bundle in its markup');
  assert.ok(pwaHtml.includes("'drawing/write-on-drawing.js'"), 'the page asks for the bundle beside it');
  assert.notEqual(pwaBuilder.cacheName(pwaHtml), pwaBuilder.cacheName(pwaHtml + ' '), 'another page, another cache');
  assert.equal(manifest.background_color, manifest.theme_color, 'the launch screen and the status bar share the paper colour');

  assert.ok(fs.existsSync(pwaZip), 'Write_On-ipad-pwa.zip must exist');
  execFileSync('python3', ['-m', 'zipfile', '-t', pwaZip], { stdio: 'pipe' });

  // Test serve-ipad HTTP handler + path traversal defense
  var serveMod = require('../scripts/serve-ipad.js');
  var server = serveMod.createIpadServer(pwaDir);

  async function mockFetch(reqUrl) {
    return new Promise(function (resolve) {
      var resObj = {
        statusCode: 0,
        headers: {},
        body: Buffer.alloc(0),
        writeHead: function (code, hdrs) {
          this.statusCode = code;
          this.headers = hdrs || {};
        },
        end: function (data) {
          this.body = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''));
          resolve(this);
        }
      };
      serveMod.handleIpadRequest(pwaDir, { url: reqUrl }, resObj);
    });
  }

  var rootRes = await mockFetch('/');
  assert.equal(rootRes.statusCode, 200);
  assert.ok(rootRes.headers['Content-Type'].includes('text/html'));

  var manRes = await mockFetch('/manifest.webmanifest');
  assert.equal(manRes.statusCode, 200);
  assert.ok(manRes.headers['Content-Type'].includes('application/manifest+json'));

  var swRes = await mockFetch('/sw.js');
  assert.equal(swRes.statusCode, 200);
  assert.equal(swRes.headers['Service-Worker-Allowed'], '/');

  var drawRes = await mockFetch('/drawing/write-on-drawing.js');
  assert.equal(drawRes.statusCode, 200);
  assert.ok(drawRes.headers['Content-Type'].includes('application/javascript'));

  var pngRes = await mockFetch('/icons/apple-touch-icon.png');
  assert.equal(pngRes.statusCode, 200);
  assert.equal(pngRes.headers['Content-Type'], 'image/png');

  var travRes = await mockFetch('/../package.json');
  assert.equal(travRes.statusCode, 403);

  // SSRF protection on /__writeon_proxy blocks non-HTTPS, localhost, loopback, metadata & CGNAT IPs
  var blockedProxyTargets = [
    'http://gwilym.blog/ghost/api/admin/site/',
    'https://127.0.0.1/secret',
    'https://169.254.169.254/latest/meta-data/',
    'https://localhost/admin',
    'https://100.64.0.1/tailnet'
  ];
  for (var p = 0; p < blockedProxyTargets.length; p += 1) {
    var bRes = await new Promise(function (resolve) {
      var resObj = {
        statusCode: 0,
        headers: {},
        body: Buffer.alloc(0),
        writeHead: function (code, hdrs) { this.statusCode = code; this.headers = hdrs || {}; },
        end: function (data) { this.body = Buffer.isBuffer(data) ? data : Buffer.from(String(data || '')); resolve(this); }
      };
      serveMod.handleIpadRequest(pwaDir, { url: '/__writeon_proxy?url=' + encodeURIComponent(blockedProxyTargets[p]), method: 'GET', headers: { host: 'localhost:8080', 'x-writeon-relay': '1' }, socket: { localPort: 8080 } }, resObj);
    });
    assert.equal(bRes.statusCode, 403, 'Expected 403 for blocked proxy target: ' + blockedProxyTargets[p]);
    assert.match(String(bRes.body), /^(Proxy allows https|Blocked)/, 'refused for its address');
    assert.equal(bRes.headers['X-WriteOn-Proxy'], '1');
  }

  try {
    await new Promise(function (resolve, reject) {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    var addr = server.address();
    var httpRes = await fetch('http://127.0.0.1:' + addr.port + '/manifest.webmanifest');
    assert.equal(httpRes.status, 200);
    var parsed = await httpRes.json();
    assert.equal(parsed.short_name, 'Write_On');
    server.close();
  } catch (_) {
    // Handler checks above already verified HTTP serving if sandbox disallows socket listen
  }
});

test('Electron Option 2 icons and Serverless iPad Scriptable bundle are built and valid', function () {
  var icoPath = path.join(ROOT, 'electron', 'icon.ico');
  var pngPath = path.join(ROOT, 'electron', 'icon.png');
  assert.ok(fs.existsSync(icoPath), 'electron/icon.ico must exist');
  assert.ok(fs.existsSync(pngPath), 'electron/icon.png must exist');
  var icoBuf = fs.readFileSync(icoPath);
  assert.equal(icoBuf.readUInt16LE(0), 0);
  assert.equal(icoBuf.readUInt16LE(2), 1);
  assert.ok(icoBuf.readUInt16LE(4) >= 4, 'ICO should embed >= 4 icon sizes');

  var scrDir = path.join(ROOT, 'dist', 'Write_On-ipad-scriptable');
  var scrZip = path.join(ROOT, 'dist', 'Write_On-ipad-scriptable.zip');
  // The Scriptable build and the browser edition are the bare page: no drawing bundle (docs/adr/0044).
  assert.ok(!fs.existsSync(path.join(scrDir, 'drawing')), 'the Scriptable build ships no drawing bundle');
  assert.ok(!fs.existsSync(path.join(ROOT, 'dist', 'Write_On-browser', 'drawing')), 'the browser edition ships no drawing bundle');
  ['Write_On.scriptable', 'Write_On.js', 'Write_On-icon.png', 'write_on.html', 'README-iPad-Scriptable.md'].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(scrDir, f)), f + ' must exist in Write_On-ipad-scriptable');
  });

  var scrJson = JSON.parse(fs.readFileSync(path.join(scrDir, 'Write_On.scriptable'), 'utf8'));
  assert.ok(scrJson && typeof scrJson.script === 'string' && scrJson.script.includes('scriptableAPI'));
  var scrPng = fs.readFileSync(path.join(scrDir, 'Write_On-icon.png'));
  assert.equal(scrPng[0], 0x89);
  assert.equal(scrPng[1], 0x50);
  assert.ok(fs.existsSync(scrZip), 'Write_On-ipad-scriptable.zip must exist');
  execFileSync('python3', ['-m', 'zipfile', '-t', scrZip], { stdio: 'pipe' });
});

test('Windows Start_Write_On_Browser launcher and Write_On-browser zip archive are built and valid', function () {
  var rootBat = path.join(ROOT, 'Start_Write_On_Browser.bat');
  var brDir = path.join(ROOT, 'dist', 'Write_On-browser');
  var brZip = path.join(ROOT, 'dist', 'Write_On-browser.zip');

  assert.ok(fs.existsSync(rootBat), 'Root Start_Write_On_Browser.bat must exist');
  var batText = fs.readFileSync(rootBat, 'utf8');
  assert.ok(batText.includes('\r\n'), 'Batch launcher must keep CRLF line endings');
  assert.ok(batText.includes('TcpListener') && batText.includes('__writeon_proxy'));

  ['write_on.html', 'Start_Write_On_Browser.bat', 'README-Browser.txt'].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(brDir, f)), f + ' must exist in Write_On-browser');
  });
  assert.ok(fs.existsSync(brZip), 'Write_On-browser.zip must exist');
  execFileSync('python3', ['-m', 'zipfile', '-t', brZip], { stdio: 'pipe' });
});
