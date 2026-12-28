'use strict';

// `npm run build:drawing` (docs/adr/0044): the drawing bundle, built from the pinned
// devDependencies (Excalidraw, React, esbuild) into drawing/, beside the page. One classic
// script, so it loads from file:// in the desktop app as it does from the hosted app and the
// iPad PWA. The fonts it ships are inside it as data, and its only `fetch` refuses anything
// else (drawing-src/fetch-shim.js), so it asks nothing of the network or of any other file.
// drawing/ is committed, like write_on.html; tests/drawing-bundle.test.js fails a stale one.
var fs = require('node:fs');
var path = require('node:path');
var crypto = require('node:crypto');

var ROOT = path.resolve(__dirname, '..');
var SRC_DIR = path.join(ROOT, 'drawing-src');
var OUT_DIR = path.join(ROOT, 'drawing');
var BUNDLE = 'write-on-drawing.js';
var LICENSES = 'THIRD-PARTY-LICENSES.txt';
var MANIFEST = 'manifest.json';
var PINNED = ['@excalidraw/excalidraw', 'react', 'react-dom', 'esbuild'];

// The fonts in Excalidraw's package that the bundle ships, each with the licence it is shipped
// under and where that was established (ADR 0044). A family not listed here is left out: its
// address becomes empty data, so nothing is requested for it.
var FONTS = {
  Assistant: { licence: 'SIL OFL 1.1', copyright: 'Copyright 2020 The Assistant Project Authors (https://github.com/hafontia/Assistant)', source: 'the font\'s own licence record; google/fonts ofl/assistant/OFL.txt' },
  Cascadia: { licence: 'SIL OFL 1.1', copyright: 'Copyright (c) 2019 - Present, Microsoft Corporation, with Reserved Font Name Cascadia Code', source: 'microsoft/cascadia-code LICENSE' },
  ComicShanns: { licence: 'MIT', copyright: 'Copyright (c) 2018 Shannon Miwa and contributors', source: 'the font\'s own copyright record; shannpersand/comic-shanns LICENSE' },
  Excalifont: { licence: 'SIL OFL 1.1', copyright: 'Copyright (c) 2024 by Excalidraw', source: 'https://plus.excalidraw.com/excalifont, read 27 December 2026' },
  Lilita: { licence: 'SIL OFL 1.1', copyright: 'Copyright (c) 2011 Juan Montoreano (juan@remolacha.biz), with Reserved Font Name Lilita', source: 'google/fonts ofl/lilitaone/OFL.txt' },
  Nunito: { licence: 'SIL OFL 1.1', copyright: 'Copyright 2014 The Nunito Project Authors (https://github.com/googlefonts/nunito)', source: 'google/fonts ofl/nunito/OFL.txt' },
  Virgil: { licence: 'SIL OFL 1.1', copyright: 'Copyright (c) 2021 - Present, Ellinor Rapp, with Reserved Font Name Virgil', source: 'the font\'s own licence record; excalidraw/virgil LICENSE.md' }
};
// Left out, and why (ADR 0044).
var FONTS_LEFT_OUT = {
  Liberation: 'the file is Liberation Sans 1.05, older than the OFL release, and says only "the license agreement under which you accepted" it',
  Xiaolai: '13 MB of CJK glyphs'
};
// Packages that declare the MIT licence and ship no copy of it: the copyright line of the LICENSE in
// each one's repository (github.com/excalidraw/excalidraw, github.com/radix-ui/primitives), read on
// 26 December 2026.
var COPYRIGHTS = { '@excalidraw': 'Copyright (c) 2020 Excalidraw', '@radix-ui': 'Copyright (c) 2022 WorkOS' };
var ALLOWED_LICENCES = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', '(MIT AND Zlib)'];

var FONT_URL = /\.\/fonts\/([A-Za-z]+)\/([A-Za-z0-9_.-]+\.woff2)/g;
var NO_FONT = 'data:font/woff2;base64,';

function excalidrawDir() {
  return path.join(ROOT, 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod');
}

function pinnedVersion(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
}

/** A font address in Excalidraw's code or stylesheet, as the font itself (or as no font). */
function inlineFonts(text) {
  return text.replace(FONT_URL, function (whole, family, file) {
    if (!FONTS[family]) return NO_FONT;
    return 'data:font/woff2;base64,' + fs.readFileSync(path.join(excalidrawDir(), 'fonts', family, file)).toString('base64');
  });
}

// What is changed in Excalidraw's own code as it is bundled, besides its fonts. Each must be
// found, or the build stops: a new version of Excalidraw may have moved it.
var PATCHES = [
  // Its CDN fallback for fonts, pointed nowhere.
  { name: 'the font CDN', find: 'https://esm.sh/', put: 'https://fonts.invalid/' },
  // Font subsetting stays on the main thread (and is replaced by drawing-src/no-subset.js).
  { name: 'the subsetting worker', find: 'typeof Worker<"u"', put: 'false' },
  // Browsers are retiring `unload` and the hosted app's headers refuse it; `pagehide` is its successor.
  { name: 'the unload listener', find: 'window,"unload"', put: 'window,"pagehide"' },
  // A drawing shows no other page: the frames of embedded pages are never put up (docs/adr/0084).
  { name: 'the embedded frames', find: 'this.renderEmbeddables()', put: 'null' }
];

/** Excalidraw's code with its fonts inside it and the patches above; `counts` tallies each patch. */
function localise(text, counts) {
  return PATCHES.reduce(function (out, patch) {
    var parts = out.split(patch.find);
    if (counts) counts[patch.name] = (counts[patch.name] || 0) + parts.length - 1;
    return parts.join(patch.put);
  }, inlineFonts(text));
}

function missingPatches(counts) {
  return PATCHES.filter(function (patch) { return !counts[patch.name]; })
    .map(function (patch) { return 'Excalidraw no longer has ' + patch.name + ' where the build changes it (' + patch.find + ')'; });
}

function excalidrawPlugin(counts) {
  var empty = path.join(SRC_DIR, 'empty.js');
  var noSubset = path.join(SRC_DIR, 'no-subset.js');
  return {
    name: 'write-on-drawing',
    setup: function (build) {
      build.onResolve({ filter: /^\.\/locales\// }, function (args) {
        return /^\.\/locales\/(en|percentages)-/.test(args.path) ? null : { path: empty };
      });
      build.onResolve({ filter: /^\.\/subset-(shared|worker)\.chunk\.js$/ }, function () {
        return { path: noSubset };
      });
      build.onLoad({ filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/][^\\/]+\.js$/ }, function (args) {
        return { contents: localise(fs.readFileSync(args.path, 'utf8'), counts), loader: 'js' };
      });
      build.onLoad({ filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/]index\.css$/ }, function (args) {
        return { contents: inlineFonts(fs.readFileSync(args.path, 'utf8')), loader: 'text' };
      });
    }
  };
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** What the bundle is built from: its sources, this script and the pinned versions. */
function inputsHash() {
  var hash = crypto.createHash('sha256');
  fs.readdirSync(SRC_DIR).sort().forEach(function (name) {
    hash.update(name + '\0' + fs.readFileSync(path.join(SRC_DIR, name), 'utf8').replace(/\r\n/g, '\n') + '\0');
  });
  hash.update(fs.readFileSync(__filename, 'utf8').replace(/\r\n/g, '\n') + '\0');
  PINNED.forEach(function (name) { hash.update(name + '@' + pinnedVersion(name) + '\0'); });
  return hash.digest('hex');
}

/** The npm packages whose code is in the bundle, from esbuild's record of its inputs. */
function bundledPackages(metafile) {
  var seen = {};
  Object.keys(metafile.inputs).forEach(function (input) {
    var at = input.lastIndexOf('node_modules/');
    if (at === -1) return;
    var parts = input.slice(at + 'node_modules/'.length).split('/');
    var name = parts[0].charAt(0) === '@' ? parts[0] + '/' + parts[1] : parts[0];
    var dir = path.join(ROOT, input.slice(0, at), 'node_modules', name);
    if (!seen[dir]) seen[dir] = dir;
  });
  return Object.keys(seen).map(function (dir) {
    var pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    var file = fs.readdirSync(dir).filter(function (f) { return /^licen[cs]e/i.test(f); }).sort()[0];
    return {
      name: pkg.name,
      version: pkg.version,
      licence: declaredLicence(pkg),
      text: file ? fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim() : publishedLicence(pkg)
    };
  }).sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1; });
}

/** The licence of a package that ships no copy: the MIT text with its project's copyright line, or '' for one not looked up. */
function publishedLicence(pkg) {
  var copyright = COPYRIGHTS[pkg.name.split('/')[0]];
  if (!copyright || pkg.license !== 'MIT') return '';
  var react = fs.readFileSync(path.join(ROOT, 'node_modules', 'react', 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  return ['MIT License', copyright, react.slice(react.indexOf('Permission is hereby granted')).trim()].join('\n\n');
}

/** The licence a package.json declares: `license`, or the older `licenses` list. */
function declaredLicence(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  var listed = [].concat(pkg.license || pkg.licenses || []).map(function (l) { return l && l.type; }).filter(Boolean);
  return listed.join(' OR ');
}

function licenceProblems(packages) {
  return packages
    .filter(function (p) { return ALLOWED_LICENCES.indexOf(p.licence) === -1; })
    .map(function (p) { return p.name + '@' + p.version + ' is licensed "' + p.licence + '", which is not on the list the bundle may ship'; });
}

function licencesText(packages) {
  var out = [
    'Write_On: the drawing bundle (drawing/' + BUNDLE + ')',
    '',
    'This file holds the licences of the software and fonts inside the bundle. It is written by',
    'scripts/build-drawing.js; see docs/adr/0044.',
    '',
    '== Fonts ==',
    ''
  ];
  Object.keys(FONTS).forEach(function (family) {
    out.push(family + ': ' + FONTS[family].licence + '. ' + FONTS[family].copyright + '.');
  });
  out.push('', 'Comic Shanns is under the MIT licence: the MIT text below (under "react"), with the copyright', 'line above. The others are under the SIL Open Font License, Version 1.1:', '',
    fs.readFileSync(path.join(SRC_DIR, 'OFL-1.1.txt'), 'utf8').replace(/\r\n/g, '\n').trim(), '', '== Software ==', '');
  packages.forEach(function (p) {
    out.push('-- ' + p.name + ' ' + p.version + ' (' + p.licence + ') --', '', p.text || '(The package ships no licence file; its package.json declares ' + p.licence + '.)', '');
  });
  return out.join('\n');
}

async function buildDrawing(outDir) {
  outDir = outDir || OUT_DIR;
  var esbuild = require('esbuild');
  var counts = {};
  var result = await esbuild.build({
    entryPoints: [path.join(SRC_DIR, 'entry.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    write: false,
    metafile: true,
    legalComments: 'none',
    charset: 'ascii',
    conditions: ['production'],
    absWorkingDir: ROOT,
    outfile: path.join(outDir, BUNDLE),
    inject: [path.join(SRC_DIR, 'fetch-shim.js')],
    alias: { '@excalidraw/mermaid-to-excalidraw': path.join(SRC_DIR, 'empty.js') },
    define: {
      'process.env.NODE_ENV': '"production"',
      'process.env.WO_EXCALIDRAW_VERSION': JSON.stringify(pinnedVersion('@excalidraw/excalidraw')),
      'import.meta.env': '{"PROD":true,"DEV":false,"MODE":"production"}'
    },
    plugins: [excalidrawPlugin(counts)],
    logLevel: 'warning'
  });
  var code = result.outputFiles[0].contents;
  var packages = bundledPackages(result.metafile);
  var problems = licenceProblems(packages).concat(missingPatches(counts));
  if (problems.length) throw new Error(problems.join('\n'));

  var manifest = {
    bundle: BUNDLE,
    bytes: code.length,
    sha256: sha256(code),
    inputs: inputsHash(),
    engine: { name: '@excalidraw/excalidraw', version: pinnedVersion('@excalidraw/excalidraw') },
    react: pinnedVersion('react'),
    esbuild: pinnedVersion('esbuild'),
    fonts: FONTS,
    fontsLeftOut: FONTS_LEFT_OUT,
    packages: packages.map(function (p) { return { name: p.name, version: p.version, licence: p.licence }; })
  };
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, BUNDLE), code);
  fs.writeFileSync(path.join(outDir, LICENSES), licencesText(packages), 'utf8');
  fs.writeFileSync(path.join(outDir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

/** The bundle's files, as paths under drawing/: what every shape that ships it carries. */
var FILES = [BUNDLE, LICENSES, MANIFEST];

/** Copy the committed bundle beside a page (the iPad PWA does). */
function copyDrawing(toDir) {
  fs.mkdirSync(toDir, { recursive: true });
  FILES.forEach(function (name) { fs.copyFileSync(path.join(OUT_DIR, name), path.join(toDir, name)); });
}

if (require.main === module) {
  buildDrawing().then(function (manifest) {
    console.log('Built drawing/' + BUNDLE + ': ' + (manifest.bytes / 1048576).toFixed(2) + ' MiB, Excalidraw ' + manifest.engine.version + ', ' + manifest.packages.length + ' packages');
  }, function (err) {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = {
  buildDrawing: buildDrawing,
  copyDrawing: copyDrawing,
  inputsHash: inputsHash,
  inlineFonts: inlineFonts,
  localise: localise,
  licenceProblems: licenceProblems,
  missingPatches: missingPatches,
  FILES: FILES,
  FONTS: FONTS,
  FONTS_LEFT_OUT: FONTS_LEFT_OUT,
  ALLOWED_LICENCES: ALLOWED_LICENCES,
  OUT_DIR: OUT_DIR
};
