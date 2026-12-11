'use strict';

var fs = require('fs');
var path = require('path');
var cp = require('child_process');
var os = require('os');

var ROOT_DIR = path.resolve(__dirname, '..');
var PREFIX = path.join(os.homedir(), '.local', 'opt', 'browser-deps');
var TMP_DEBS = '/tmp/writeon-debs';
var DICT_DIR = path.join(PREFIX, 'Dictionaries');
var DICT_PATH = path.join(DICT_DIR, 'en-US-10-1.bdic');
var DICT_URL = 'https://redirector.gvt1.com/edgedl/chrome/dict/en-us-10-1.bdic';

var SEED_PACKAGES = [
  'libatk1.0-0t64',
  'libatk-bridge2.0-0t64',
  'libcups2t64',
  'libgtk-3-0t64',
  'libpango-1.0-0',
  'libpangocairo-1.0-0',
  'libpangoft2-1.0-0',
  'libcairo2',
  'libcairo-gobject2',
  'libxcomposite1',
  'libxdamage1',
  'libxfixes3',
  'libxrandr2',
  'libxrender1',
  'libxi6',
  'libxcursor1',
  'libxinerama1',
  'libx11-xcb1',
  'libxcb-shm0',
  'libxcb-render0',
  'libxcb-dri3-0',
  'libxcb-present0',
  'libxcb-sync1',
  'libxcb-xfixes0',
  'libxcb-randr0',
  'libxcb-glx0',
  'libxshmfence1',
  'libxxf86vm1',
  'libgbm1',
  'mesa-libgallium',
  'libgl1',
  'libglx0',
  'libglvnd0',
  'libglx-mesa0',
  'libdrm2',
  'libdrm-intel1',
  'libpciaccess0',
  'libllvm22',
  'libz3-4',
  'libvulkan1',
  'libasound2t64',
  'libatspi2.0-0t64',
  'libxkbcommon0',
  'libnss3',
  'libnspr4',
  'libepoxy0',
  'libgdk-pixbuf-2.0-0',
  'libharfbuzz0b',
  'libgraphite2-3',
  'libthai0',
  'libdatrie1',
  'libpixman-1-0',
  'libfontconfig1',
  'fontconfig-config',
  'fontconfig',
  'fonts-liberation',
  'libwayland-client0',
  'libwayland-cursor0',
  'libwayland-egl1',
  'libcolord2',
  'liblcms2-2',
  'libavahi-client3',
  'libavahi-common3',
  'xvfb',
  'xserver-common',
  'x11-xkb-utils',
  'libxfont2',
  'libfontenc1',
  'libxkbfile1',
  'libxaw7',
  'libxt6t64',
  'libxmu6',
  'libxpm4',
  'libice6',
  'libsm6',
  'libxres1',
  'gsettings-desktop-schemas',
  'libglib2.0-bin'
];

function getInstalledSet() {
  var out = cp.execFileSync('dpkg-query', ['-W', '-f=${Package}\n'], { encoding: 'utf8' });
  var set = new Set();
  out.split(/\r?\n/).forEach(function (line) {
    var trimmed = line.trim();
    if (trimmed) set.add(trimmed);
  });
  return set;
}

function resolveMissingPackages(seeds, installedSet, alreadyExtracted) {
  var seen = new Set();
  var queue = seeds.filter(function (s) {
    return s && !installedSet.has(s) && !alreadyExtracted.has(s);
  });
  var needed = [];

  while (queue.length > 0) {
    var pkg = queue.shift();
    if (seen.has(pkg) || installedSet.has(pkg) || alreadyExtracted.has(pkg)) continue;
    seen.add(pkg);
    needed.push(pkg);

    var out = '';
    try {
      out = cp.execFileSync('apt-cache', ['depends', pkg], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (_) {
      continue;
    }
    var lines = out.split(/\r?\n/);
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].trim();
      if (line.startsWith('|Depends:') || line.startsWith('Depends:')) {
        var group = [line.split(':').slice(1).join(':').trim()];
        while (line.startsWith('|Depends:') && i + 1 < lines.length) {
          var nxt = lines[i + 1].trim();
          if (nxt.startsWith('|Depends:') || nxt.startsWith('Depends:')) {
            i += 1;
            group.push(nxt.split(':').slice(1).join(':').trim());
            line = nxt;
          } else {
            break;
          }
        }
        group = group.filter(function (g) {
          return g && !g.startsWith('<') && g.indexOf(':') === -1;
        });
        if (group.length > 0 && !group.some(function (g) { return installedSet.has(g) || seen.has(g) || alreadyExtracted.has(g); })) {
          queue.push(group[0]);
        }
      }
    }
  }
  return needed;
}

function downloadAndExtractPackages(pkgList, extractedSet) {
  if (!pkgList.length) return;
  fs.mkdirSync(TMP_DEBS, { recursive: true });
  fs.mkdirSync(PREFIX, { recursive: true });

  var chunkSize = 25;
  for (var i = 0; i < pkgList.length; i += chunkSize) {
    var chunk = pkgList.slice(i, i + chunkSize);
    try {
      cp.execFileSync('apt-get', ['download'].concat(chunk), { cwd: TMP_DEBS, stdio: 'pipe' });
    } catch (_) {
      chunk.forEach(function (singlePkg) {
        try {
          cp.execFileSync('apt-get', ['download', singlePkg], { cwd: TMP_DEBS, stdio: 'pipe' });
        } catch (err) {
          console.warn('Warning: could not download ' + singlePkg + ': ' + (err.message || err));
        }
      });
    }
  }

  var debs = fs.readdirSync(TMP_DEBS).filter(function (f) { return f.endsWith('.deb'); });
  debs.forEach(function (debFile) {
    var debPath = path.join(TMP_DEBS, debFile);
    cp.execFileSync('dpkg', ['-x', debPath, PREFIX], { stdio: 'pipe' });
    fs.unlinkSync(debPath);
  });
  pkgList.forEach(function (p) { extractedSet.add(p); });
}

function buildLibPath() {
  var dirs = [
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu'),
    path.join(PREFIX, 'lib', 'x86_64-linux-gnu'),
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu', 'mesa'),
    path.join(PREFIX, 'usr', 'lib', 'x86_64-linux-gnu', 'nss'),
    path.join(PREFIX, 'usr', 'lib'),
    path.join(PREFIX, 'lib')
  ];
  if (process.env.LD_LIBRARY_PATH) {
    dirs.push(process.env.LD_LIBRARY_PATH);
  }
  return dirs.filter(function (d) { return Boolean(d) && fs.existsSync(d); }).join(':');
}

function getMissingLibsForBinary(binPath, libPath) {
  if (!binPath || !fs.existsSync(binPath)) return [];
  var env = Object.assign({}, process.env, { LD_LIBRARY_PATH: libPath });
  var out = '';
  try {
    out = cp.execFileSync('ldd', [binPath], { env: env, encoding: 'utf8' });
  } catch (err) {
    out = (err && err.stdout ? err.stdout.toString() : '') || '';
  }
  var missing = [];
  out.split(/\r?\n/).forEach(function (line) {
    var m = line.match(/^\s*([^\s]+)\s*=>\s*not found/);
    if (m && missing.indexOf(m[1]) === -1) {
      missing.push(m[1]);
    }
  });
  return missing;
}

function findPackageForSoname(soname) {
  var base = soname.replace(/\.so.*$/, '').toLowerCase();
  var ver = '';
  var vm = soname.match(/\.so\.([0-9][0-9.\-]*)/);
  if (vm) ver = vm[1].split('.')[0];

  var candidates = [];
  if (ver) {
    candidates.push(base + ver + 't64');
    candidates.push(base + ver);
    candidates.push(base + '-' + ver + 't64');
    candidates.push(base + '-' + ver);
  }
  candidates.push(base + 't64');
  candidates.push(base);

  for (var i = 0; i < candidates.length; i += 1) {
    var c = candidates[i];
    try {
      var info = cp.execFileSync('apt-cache', ['show', c], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      if (info && info.includes('Package: ' + c)) {
        return c;
      }
    } catch (_) {
      // ignore
    }
  }

  try {
    var searchOut = cp.execFileSync('apt-cache', ['search', base], { encoding: 'utf8' });
    var lines = searchOut.split(/\r?\n/);
    for (var k = 0; k < lines.length; k += 1) {
      var pkgName = (lines[k].split(' - ')[0] || '').trim();
      if (pkgName && !/-dev$|-doc$|-dbg$|-dbgsym$/.test(pkgName) && pkgName.startsWith(base)) {
        return pkgName;
      }
    }
  } catch (_) {
    // ignore
  }
  return null;
}

async function ensureDictionary() {
  fs.mkdirSync(DICT_DIR, { recursive: true });
  if (fs.existsSync(DICT_PATH) && fs.statSync(DICT_PATH).size > 100000) {
    console.log('Dictionary already present:', DICT_PATH);
    return;
  }
  console.log('Downloading Chromium en-US spellcheck dictionary...');
  var res = await fetch(DICT_URL, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error('Failed to download Chromium en-US dictionary: HTTP ' + res.status);
  }
  var buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100000) {
    throw new Error('Downloaded dictionary unexpectedly small: ' + buf.length + ' bytes');
  }
  fs.writeFileSync(DICT_PATH, buf);
  console.log('Saved dictionary:', DICT_PATH, '(' + buf.length + ' bytes)');
}

function collectTargetBinaries() {
  var bins = [];
  try {
    var pw = require('playwright');
    if (pw && pw.chromium && typeof pw.chromium.executablePath === 'function') {
      var chromeBin = pw.chromium.executablePath();
      if (chromeBin && fs.existsSync(chromeBin)) bins.push(chromeBin);
      var shellBin = path.resolve(path.dirname(chromeBin), '..', '..', 'chromium_headless_shell-' + (chromeBin.match(/chromium-(\d+)/) ? chromeBin.match(/chromium-(\d+)/)[1] : ''), 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (fs.existsSync(shellBin)) bins.push(shellBin);
    }
  } catch (_) {
    // playwright may not be required yet if run standalone
  }
  var pwCacheDir = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(pwCacheDir)) {
    fs.readdirSync(pwCacheDir).forEach(function (entry) {
      if (entry.startsWith('chromium_headless_shell-')) {
        var hs = path.join(pwCacheDir, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(hs) && bins.indexOf(hs) === -1) bins.push(hs);
      }
    });
  }
  var electronBin = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist', 'electron');
  if (fs.existsSync(electronBin)) bins.push(electronBin);
  var xvfbBin = path.join(PREFIX, 'usr', 'bin', 'Xvfb');
  if (fs.existsSync(xvfbBin)) bins.push(xvfbBin);
  return bins;
}

async function main() {
  fs.rmSync(TMP_DEBS, { recursive: true, force: true });
  fs.mkdirSync(TMP_DEBS, { recursive: true });
  fs.mkdirSync(PREFIX, { recursive: true });

  var installedSet = getInstalledSet();
  var extractedSet = new Set();

  var initialMissing = resolveMissingPackages(SEED_PACKAGES, installedSet, extractedSet);
  console.log('Resolving & extracting ' + initialMissing.length + ' missing Ubuntu packages into ' + PREFIX + '...');
  downloadAndExtractPackages(initialMissing, extractedSet);

  for (var pass = 0; pass < 4; pass += 1) {
    var libPath = buildLibPath();
    var bins = collectTargetBinaries();
    var allMissingLibs = [];
    bins.forEach(function (bin) {
      getMissingLibsForBinary(bin, libPath).forEach(function (lib) {
        if (allMissingLibs.indexOf(lib) === -1) allMissingLibs.push(lib);
      });
    });
    if (allMissingLibs.length === 0) break;

    var extraSeeds = [];
    allMissingLibs.forEach(function (lib) {
      var pkg = findPackageForSoname(lib);
      if (pkg && !installedSet.has(pkg) && !extractedSet.has(pkg) && extraSeeds.indexOf(pkg) === -1) {
        extraSeeds.push(pkg);
      }
    });
    if (extraSeeds.length === 0) {
      console.warn('Unresolved libs after pass ' + (pass + 1) + ':', allMissingLibs.join(', '));
      break;
    }
    var extraAll = resolveMissingPackages(extraSeeds, installedSet, extractedSet);
    console.log('Pass ' + (pass + 2) + ': extracting ' + extraAll.length + ' additional packages...');
    downloadAndExtractPackages(extraAll, extractedSet);
  }

  fs.rmSync(TMP_DEBS, { recursive: true, force: true });
  await ensureDictionary();

  // Compile GTK / GNOME GSettings schemas in user space so Electron & GTK don't crash on missing schemas
  var schemaDir = path.join(PREFIX, 'usr', 'share', 'glib-2.0', 'schemas');
  var glibCompileBin = path.join(PREFIX, 'usr', 'bin', 'glib-compile-schemas');
  if (!fs.existsSync(glibCompileBin)) {
    glibCompileBin = '/usr/bin/glib-compile-schemas';
  }
  if (fs.existsSync(schemaDir) && fs.existsSync(glibCompileBin)) {
    var compEnv = Object.assign({}, process.env, { LD_LIBRARY_PATH: buildLibPath() });
    cp.execFileSync(glibCompileBin, [schemaDir], { env: compEnv, stdio: 'pipe' });
    console.log('Compiled GSettings schemas:', schemaDir);
  }

  // Link Chromium Dictionaries dir so Playwright Chrome can load en-US-10-1.bdic reliably
  try {
    var pwMod = require('playwright');
    if (pwMod && pwMod.chromium && typeof pwMod.chromium.executablePath === 'function') {
      var chromeDir = path.dirname(pwMod.chromium.executablePath());
      var chromeDictLink = path.join(chromeDir, 'Dictionaries');
      if (!fs.existsSync(chromeDictLink)) {
        fs.symlinkSync(DICT_DIR, chromeDictLink);
      }
    }
  } catch (_) {
    // ignore
  }

  var finalLibPath = buildLibPath();
  var finalBins = collectTargetBinaries();
  var remainingFailures = 0;
  finalBins.forEach(function (bin) {
    var miss = getMissingLibsForBinary(bin, finalLibPath);
    console.log('ldd check [' + path.basename(bin) + ']: ' + (miss.length === 0 ? 'OK (0 missing)' : 'MISSING: ' + miss.join(', ')));
    if (miss.length > 0) remainingFailures += miss.length;
  });

  if (remainingFailures > 0) {
    process.exitCode = 1;
  }
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
