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
  assert.equal(squiggleDecls.length, 9, 'Expected 9 --wo-squiggle-svg theme declarations');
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

test('Electron and build scripts pass Node syntax validation', function () {
  [
    'electron/main.js',
    'electron/preload.js',
    'src/spellcheck.js',
    'src/publishing.js',
    'scripts/generate-icons.js',
    'scripts/build-single-html.js',
    'scripts/build-win.js',
    'scripts/build-drawing.js',
    'scripts/setup-visual-env.js',
    'scripts/with-visual-env.js'
  ].forEach(function (relPath) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, relPath)]);
  });
});

test('the page the desktop build ships is the committed one with its script allowed by hash', function () {
  var shipped = Policy.byHash(fs.readFileSync(path.join(ROOT, 'write_on.html'), 'utf8'));
  var packed = require('@electron/asar').extractFile(path.join(ROOT, 'dist', 'Write_On-win32-x64', 'resources', 'app.asar'), 'write_on.html');
  assert.ok(packed.equals(Buffer.from(shipped)), 'app.asar');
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

test('Electron Option 2 icons are built and valid', function () {
  var icoPath = path.join(ROOT, 'electron', 'icon.ico');
  var pngPath = path.join(ROOT, 'electron', 'icon.png');
  assert.ok(fs.existsSync(icoPath), 'electron/icon.ico must exist');
  assert.ok(fs.existsSync(pngPath), 'electron/icon.png must exist');
  var icoBuf = fs.readFileSync(icoPath);
  assert.equal(icoBuf.readUInt16LE(0), 0);
  assert.equal(icoBuf.readUInt16LE(2), 1);
  assert.ok(icoBuf.readUInt16LE(4) >= 4, 'ICO should embed >= 4 icon sizes');
});
