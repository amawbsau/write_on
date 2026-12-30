'use strict';

// The drawing bundle as committed (docs/adr/0044): drawing/ is a fresh build of drawing-src/
// from the pinned packages, holds only software and fonts whose licences allow shipping, and
// names no address on the network. The Chromium journey (tests/drawing.journey.test.js) runs it.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var builder = require('../scripts/build-drawing.js');

var ROOT = path.resolve(__dirname, '..');
var DRAWING = path.join(ROOT, 'drawing');
var manifest = JSON.parse(fs.readFileSync(path.join(DRAWING, 'manifest.json'), 'utf8'));
var bundle = fs.readFileSync(path.join(DRAWING, 'write-on-drawing.js'));
var code = bundle.toString('utf8');
var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('the committed drawing/ is a fresh build of drawing-src/ (run npm run build:drawing)', function () {
  assert.equal(manifest.inputs, builder.inputsHash(), 'drawing-src/, scripts/build-drawing.js or a pinned version changed since drawing/ was built');
  assert.equal(manifest.sha256, crypto.createHash('sha256').update(bundle).digest('hex'), 'write-on-drawing.js is the build its manifest names');
  assert.equal(manifest.bytes, bundle.length);
  assert.deepEqual(fs.readdirSync(DRAWING).sort(), builder.FILES.slice().sort(), 'drawing/ holds the bundle, its licences and its manifest, nothing else');
});

test('the committed drawing bundle is what a build from the pinned packages gives, byte for byte', async function () {
  var out = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-drawing-build-'));
  var built = await builder.buildDrawing(out);
  var committed = require('../drawing/manifest.json');
  assert.equal(built.sha256, committed.sha256, 'drawing/write-on-drawing.js is stale: run npm run build:drawing');
  ['write-on-drawing.js', 'THIRD-PARTY-LICENSES.txt', 'manifest.json'].forEach(function (name) {
    assert.ok(fs.readFileSync(path.join(out, name)).equals(fs.readFileSync(path.join(ROOT, 'drawing', name))), 'drawing/' + name + ' is a fresh build');
  });
});

test('Excalidraw, React and esbuild are pinned to exact versions, as devDependencies: the app still ships no runtime dependency', function () {
  assert.equal(pkg.dependencies, undefined, 'package.json has no dependencies: the bundle is built, not installed');
  ['@excalidraw/excalidraw', 'react', 'react-dom', 'esbuild'].forEach(function (name) {
    assert.match(pkg.devDependencies[name], /^\d+\.\d+\.\d+$/, name + ' is pinned exactly');
  });
  assert.equal(manifest.engine.version, pkg.devDependencies['@excalidraw/excalidraw']);
  assert.equal(manifest.react, pkg.devDependencies.react);
  assert.equal(pkg.devDependencies['react-dom'], pkg.devDependencies.react);
});

test('every package in the bundle has a licence the bundle may ship, and its text travels with it', function () {
  assert.ok(manifest.packages.length > 10);
  assert.deepEqual(builder.licenceProblems(manifest.packages), []);
  var texts = fs.readFileSync(path.join(DRAWING, 'THIRD-PARTY-LICENSES.txt'), 'utf8');
  manifest.packages.forEach(function (p) {
    assert.ok(texts.includes('-- ' + p.name + ' ' + p.version + ' (' + p.licence + ') --'), p.name + ' is in THIRD-PARTY-LICENSES.txt');
  });
  assert.match(texts, /Copyright \(c\) Meta Platforms, Inc\. and affiliates/, 'React\'s MIT text');
  assert.match(texts, /SIL OPEN FONT LICENSE Version 1\.1 - 26 February 2007[\s\S]+PERMISSION & CONDITIONS[\s\S]+TERMINATION/, 'the OFL travels with the fonts it covers');
  Object.keys(manifest.fonts).forEach(function (family) {
    assert.ok(texts.includes(family + ': ' + manifest.fonts[family].licence), family + '\'s licence is named');
  });
});

test('every package’s copyright line travels too, its own or the one its project publishes', function () {
  var texts = fs.readFileSync(path.join(DRAWING, 'THIRD-PARTY-LICENSES.txt'), 'utf8');
  assert.doesNotMatch(texts, /ships no licence file/);
  assert.match(texts, /-- @excalidraw\/excalidraw [^\n]+\n\nMIT License\n\nCopyright \(c\) 2020 Excalidraw\n/);
  assert.match(texts, /-- @radix-ui\/react-popover [^\n]+\n\nMIT License\n\nCopyright \(c\) 2022 WorkOS\n/);
});

test('a package under a licence that is not on the list stops the build', function () {
  assert.deepEqual(builder.licenceProblems([{ name: 'ok', version: '1.0.0', licence: 'MIT' }]), []);
  assert.deepEqual(builder.licenceProblems([{ name: 'tldraw', version: '5.7.0', licence: 'SEE LICENSE IN LICENSE.md' }, { name: 'x', version: '1.0.0', licence: '' }]), [
    'tldraw@5.7.0 is licensed "SEE LICENSE IN LICENSE.md", which is not on the list the bundle may ship',
    'x@1.0.0 is licensed "", which is not on the list the bundle may ship'
  ]);
});

test('only fonts under the SIL OFL 1.1 or MIT are shipped; the rest are left out, each with its reason', function () {
  assert.deepEqual(Object.keys(manifest.fonts).sort(), ['Assistant', 'Cascadia', 'ComicShanns', 'Excalifont', 'Lilita', 'Nunito', 'Virgil']);
  Object.keys(manifest.fonts).forEach(function (family) {
    assert.match(manifest.fonts[family].licence, /^(SIL OFL 1\.1|MIT)$/, family);
    assert.ok(manifest.fonts[family].copyright && manifest.fonts[family].source, family + ' names its copyright and where its licence was read');
  });
  assert.deepEqual(Object.keys(manifest.fontsLeftOut).sort(), ['Liberation', 'Xiaolai']);
  var families = fs.readdirSync(path.join(ROOT, 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod', 'fonts')).sort();
  assert.deepEqual(families, Object.keys(manifest.fonts).concat(Object.keys(manifest.fontsLeftOut)).sort(), 'every font family in Excalidraw\'s package is either shipped or left out by name');
});

test('a shipped font\'s address becomes the font itself, a font left out becomes no font, and the CDN is pointed nowhere', function () {
  var shipped = builder.inlineFonts('url("./fonts/Virgil/Virgil-Regular.woff2")');
  assert.match(shipped, /^url\("data:font\/woff2;base64,[A-Za-z0-9+/]{1000,}=*"\)$/);
  assert.match(builder.inlineFonts('var a="./fonts/Excalifont/Excalifont-Regular-349fac6ca4700ffec595a7150a0d1e1d.woff2";'), /^var a="data:font\/woff2;base64,[A-Za-z0-9+/]{1000,}=*";$/);
  assert.equal(builder.inlineFonts('var a="./fonts/Liberation/anything.woff2";'), 'var a="data:font/woff2;base64,";');
  assert.equal(builder.inlineFonts('var a="./fonts/Xiaolai/anything.woff2";'), 'var a="data:font/woff2;base64,";');
});

test('Excalidraw\'s CDN, its subsetting worker, its unload listener and its embedded frames are changed as it is bundled, and a change that finds nothing stops the build', function () {
  var counts = {};
  assert.equal(builder.localise('x("https://esm.sh/"+y);var w=typeof Worker<"u";Ae(window,"unload",f);[a,this.renderEmbeddables()]', counts), 'x("https://fonts.invalid/"+y);var w=false;Ae(window,"pagehide",f);[a,null]');
  assert.deepEqual(builder.missingPatches(counts), []);
  var none = {};
  builder.localise('nothing to change here', none);
  assert.deepEqual(builder.missingPatches(none).map(function (line) { return line.replace(/ where.*$/, ''); }),
    ['Excalidraw no longer has the font CDN', 'Excalidraw no longer has the subsetting worker', 'Excalidraw no longer has the unload listener', 'Excalidraw no longer has the embedded frames']);
});

test('the bundle names no font file and no CDN, and stays within its size', function () {
  assert.doesNotMatch(code, /esm\.sh/);
  assert.doesNotMatch(code, /\.\/fonts\/[A-Za-z]+\//, 'no font is asked for by address');
  assert.match(code, /WriteOnDrawing/);
  assert.doesNotMatch(code, /new Function\(|WebAssembly\.instantiate/, 'nothing the hosted app\'s Content-Security-Policy refuses: no code from strings, no WebAssembly');
  assert.ok(bundle.length < 2.5 * 1024 * 1024, 'under 2.5 MiB (' + bundle.length + ' bytes): Mermaid, font subsetting and the other locales stay out');
});
